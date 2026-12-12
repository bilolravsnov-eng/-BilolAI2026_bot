'use strict';

const { join } = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFile, writeFile, rename, rm } = require('node:fs/promises');
const { StringDecoder } = require('node:string_decoder');
const { setTimeout: delay } = require('node:timers/promises');
const { parseEnv } = require('node:util');
const { readHostingConfig, createCloudStore, requestGroq, startWebhook } = require('./hosting');

const envPath = join(__dirname, '.env');
const historyPath = join(__dirname, '.env.telegram-history.json');
const tokenPattern = /^[0-9]+:[A-Za-z0-9_-]+$/;
const botUsername = 'BilolAI2026_bot';
const {ollamaUrl, ollamaModel, localChat, checkOllama} = require('./ollama');
const historyLimit = 12;
const {respond, memoryKey} = require('./conversation');

const {withTyping} = require('./typing');

async function readOptionalFile(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

async function writePrivateFile(path, contents) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

function readHiddenValue(prompt) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    const pasteStart = '\x1b[200~';
    const pasteEnd = '\x1b[201~';
    const decoder = new StringDecoder('utf8');
    const wasRaw = stdin.isRaw;
    let pending = '';
    let value = '';
    let pasting = false;

    function finish(value) {
      stdin.off('data', receive);
      stdin.off('end', cancel);
      stdin.off('error', cancel);
      stdin.pause();
      stdin.setRawMode(wasRaw);
      stdout.write('\x1b[?2004l\n');
      resolve(value.trim());
    }

    function cancel() {
      finish('');
    }

    function receive(chunk) {
      pending += decoder.write(chunk);
      while (pending.length) {
        const marker = pasting ? pasteEnd : pasteStart;
        if (pending.startsWith(marker)) {
          pasting = !pasting;
          pending = pending.slice(marker.length);
          continue;
        }
        if (marker.startsWith(pending)) return;

        const char = pending[0];
        pending = pending.slice(1);
        if (char === '\x03' || char === '\x04') return cancel();
        if (!pasting) {
          if (char === '\r' || char === '\n') return finish(value);
          if (char === '\x7f' || char === '\b') {
            value = value.slice(0, -1);
            continue;
          }
          if (char === '\x15') {
            value = '';
            continue;
          }
        }
        value += char;
      }
    }

    stdin.setRawMode(true);
    stdin.on('data', receive);
    stdin.once('end', cancel);
    stdin.once('error', cancel);
    stdout.write(`\x1b[?2004h${prompt} (belgilar ko‘rinmaydi): `);
    stdin.resume();
  });
}

async function checkTelegramToken(token) {
  const response = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401 || response.status === 404) {
    console.error(`Telegram tokenni qabul qilmadi (HTTP ${response.status}).`);
    return null;
  }
  if (!response.ok) {
    throw Object.assign(new Error('Telegram getMe xatosi'), { response: { error_code: response.status } });
  }
  const data = await response.json();
  if (data.ok !== true || data.result?.is_bot !== true) throw new Error('Telegram getMe javobi yaroqsiz');
  if (data.result.username?.toLowerCase() !== botUsername.toLowerCase()) {
    console.error(`Token @${botUsername} botiga tegishli emas.`);
    return null;
  }
  return data.result;
}

async function saveEnvSetting(key, value, aliases = []) {
  const previous = await readOptionalFile(envPath);
  const eol = previous.includes('\r\n') ? '\r\n' : '\n';
  const keys = [key, ...aliases];
  const assignment = new RegExp(`^[ \\t]*(?:export[ \\t]+)?(?:${keys.join('|')})[ \\t]*=[^\\r\\n]*(?:\\r?\\n|$)`, 'gm');
  const remaining = previous.replace(assignment, '');
  const updated = remaining + (remaining && !remaining.endsWith('\n') ? eol : '') + `${key}=${value}${eol}`;
  const settings = parseEnv(previous);
  for (const name of keys) delete settings[name];
  const { [key]: savedValue, ...savedSettings } = parseEnv(updated);
  if (savedValue !== value || JSON.stringify(settings) !== JSON.stringify(savedSettings)) {
    throw new Error('.env faylidagi boshqa sozlamalarni saqlab bo‘lmadi');
  }

  await writePrivateFile(envPath, updated);
}

async function configureTelegram(fileEnv, { replace = false, allowPrompt = true } = {}) {
  const fileHasToken = fileEnv.BOT_TOKEN?.trim() || fileEnv.TELEGRAM_BOT_TOKEN?.trim();
  const source = fileHasToken ? fileEnv : process.env;
  const primary = source.BOT_TOKEN?.trim();
  const alias = source.TELEGRAM_BOT_TOKEN?.trim();
  let token = primary || alias || '';
  if (!replace && primary && alias && primary !== alias) {
    console.error('BOT_TOKEN va TELEGRAM_BOT_TOKEN qiymatlari farq qiladi.');
    token = '';
  }
  if (!replace) {
    if (tokenPattern.test(token)) {
      const botInfo = await checkTelegramToken(token);
      if (botInfo) return { token, botInfo };
    } else {
      console.error('Telegram tokeni kiritilmagan yoki formati noto‘g‘ri.');
    }
  }

  if (!allowPrompt) {
    console.error('Avval npm run setup:token orqali bot tokenini sozlang.');
    return null;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('Yashirin token kiritish uchun Mac’dagi Terminal ilovasida npm run setup:token komandasini bajaring.');
    return null;
  }

  while (true) {
    token = await readHiddenValue('BotFather tokenini joylashtiring, keyin Enter bosing');
    if (!token) return null;
    if (!tokenPattern.test(token)) {
      console.error('Token formati noto‘g‘ri. BotFather bergan tokenni to‘liq kiriting.');
      continue;
    }
    const botInfo = await checkTelegramToken(token);
    if (!botInfo) continue;
    try {
      await saveEnvSetting('BOT_TOKEN', token, ['TELEGRAM_BOT_TOKEN']);
    } catch {
      console.error('Tokenni .env fayliga xavfsiz saqlab bo‘lmadi.');
      return null;
    }
    console.log('Telegram tokeni tasdiqlandi va .env fayliga saqlandi.');
    return { token, botInfo };
  }
}

function isTelegramId(id) {
  return typeof id === 'string' && /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id));
}

async function findOwnerId(fileEnv) {
  const telegram = await configureTelegram(fileEnv, { allowPrompt: false });
  if (!telegram) return '';

  const code = `/owner_${randomBytes(12).toString('hex')}`;
  console.log(`Quyidagi bir martalik kodni @${botUsername} bilan shaxsiy chatga yuboring:`);
  console.log(code);
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const response = await fetch(`https://api.telegram.org/bot${telegram.token}/getUpdates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeout: 5, limit: 100 }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 409) {
      console.error('Telegram polling band. Botning boshqa nusxasini to‘xtatib, owner sozlashni qayta boshlang. Webhook faol bo‘lsa, ID’ni qo‘lda kiriting.');
      return '';
    }
    if (!response.ok) {
      console.error(`Telegram ID’ni aniqlash so‘rovi bajarilmadi (HTTP ${response.status}).`);
      return '';
    }
    const data = await response.json();
    if (data.ok !== true || !Array.isArray(data.result)) {
      console.error('Telegram’dan ID’ni tekshirish uchun yaroqli javob kelmadi.');
      return '';
    }
    for (const { message } of data.result) {
      if (message?.chat?.type !== 'private' || message.from?.is_bot !== false || message.forward_origin) continue;
      if (message.chat.id !== message.from.id || message.text?.trim() !== code) continue;
      const id = String(message.from.id);
      if (isTelegramId(id)) return id;
    }
    if (data.result.length === 100) {
      console.error('Telegram xabarlar navbati to‘la. ID’ni qo‘lda kiriting.');
      return '';
    }
    await delay(1000);
  }
  console.error('Bir martalik kod kelmadi. Sozlashni qayta boshlang.');
  return '';
}

async function configureOwner() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('Telegram ID kiritish uchun Mac’dagi Terminal ilovasida npm run setup:owner komandasini bajaring.');
    return false;
  }
  while (true) {
    const input = await readHiddenValue('Telegram ID’ingizni kiriting yoki aniqlash uchun auto deb yozing va Enter bosing');
    if (!input) return false;
    const id = input.toLowerCase() === 'auto'
      ? await findOwnerId(parseEnv(await readOptionalFile(envPath)))
      : input;
    if (!id) return false;
    if (!isTelegramId(id)) {
      console.error('Telegram ID sifatida raqam kiriting yoki auto deb yozing.');
      continue;
    }
    console.log(`Telegram ID: ${id}`);
    const confirmation = await readHiddenValue('Shu ID’ni bot egasi sifatida saqlash uchun ha deb yozing va Enter bosing');
    if (confirmation.toLowerCase() !== 'ha') {
      console.log('Tasdiq berilmadi. Egasi sozlamasi saqlanmadi.');
      return false;
    }
    try {
      await saveEnvSetting('OWNER_ID', id, ['TELEGRAM_OWNER_ID']);
    } catch {
      console.error('Telegram egasining ID’sini .env fayliga saqlab bo‘lmadi.');
      return false;
    }
    console.log('OWNER_ID .env fayliga saqlandi.');
    return true;
  }
}

function parseHistory(contents) {
  const histories = contents === '' ? [] : JSON.parse(contents);
  if (!Array.isArray(histories) || !histories.every((entry) => Array.isArray(entry) && entry.length === 2 &&
    (isTelegramId(entry[0]) || /^business:[a-f0-9]{64}$/.test(entry[0])) && Array.isArray(entry[1]) && entry[1].every((message) =>
      ['user', 'assistant'].includes(message?.role) && typeof message.content === 'string'))) {
    throw new Error('Telegram suhbat tarixi yaroqsiz');
  }
  return new Map(histories.map(([id, messages]) => [id, messages.slice(-historyLimit)]));
}

async function main() {
  if (process.argv[2] === '--setup-owner') {
    if (!await configureOwner()) process.exitCode = 1;
    return;
  }
  const fileEnv = parseEnv(await readOptionalFile(envPath));
  if (process.argv[2] === '--setup-token') {
    if (!await configureTelegram(fileEnv, { replace: true })) process.exitCode = 1;
    return;
  }

  const env = { ...fileEnv, ...process.env };
  const ownerId = env.OWNER_ID?.trim() || fileEnv.TELEGRAM_OWNER_ID?.trim() || process.env.TELEGRAM_OWNER_ID?.trim();
  let hosting;
  try {
    hosting = readHostingConfig(env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const webhook = hosting.mode === 'webhook';
  if (!hosting.apiKey) {
    try {
      await checkOllama();
      console.log('Ollama API ulandi. Mahalliy model mavjud.');
    } catch {
      console.warn('Ollama yoki model topilmadi. Oddiy suhbatlar ishlashda davom etadi.');
    }
  }
  console.log(hosting.apiKey ? 'Bilol AI · Groq cloud AI' : `Bilol AI · Ollama ${ollamaModel} · ${ollamaUrl}`);
  const telegram = await configureTelegram(fileEnv, { allowPrompt: !webhook });
  if (!telegram) {
    process.exitCode = 1;
    return;
  }
  const store = webhook ? createCloudStore(hosting, telegram.botInfo.id) : null;
  let history;
  try {
    if (store) {
      let rawHistory = await store.read('history');
      if (!rawHistory && env.TELEGRAM_HISTORY_JSON) {
        parseHistory(env.TELEGRAM_HISTORY_JSON);
        await store.write('history', env.TELEGRAM_HISTORY_JSON);
        rawHistory = env.TELEGRAM_HISTORY_JSON;
      }
      history = parseHistory(rawHistory);
    } else {
      history = parseHistory(await readOptionalFile(historyPath));
    }
  } catch {
    console.error('Suhbat tarixini o‘qib bo‘lmadi.');
    process.exitCode = 1;
    return;
  }
  const { Telegraf } = require('telegraf');
  const { message } = require('telegraf/filters');
  const bot = new Telegraf(telegram.token);
  bot.botInfo = telegram.botInfo;
  // Business messages arrive as a separate update type, not as ordinary bot chats.
  const acceptsBusiness = require('./business').businessFilter(
    env.BUSINESS_USERNAMES || await readOptionalFile(join(__dirname, '.env.telegram-usernames'))
  );
  const handleUpdate = bot.handleUpdate.bind(bot);
  bot.handleUpdate = async (update, ...args) => {
    const incoming = update.business_message;
    if (!incoming) return handleUpdate(update, ...args);
    if (!await acceptsBusiness(incoming, id =>
      bot.telegram.callApi('getBusinessConnection', {business_connection_id:id}))) return;
    const { business_message, ...rest } = update;
    return handleUpdate({ ...rest, message: business_message }, ...args);
  };
  bot.use((ctx, next) => {
    const connectionId = ctx.message?.business_connection_id;
    if (connectionId) {
      const reply = ctx.reply.bind(ctx);
      ctx.reply = (text, extra = {}) => reply(text, { ...extra, business_connection_id: connectionId });
    }
    return next();
  });
  const chatQueues = new Map();
  let pendingHistoryWrite = Promise.resolve();

  function isHuman(from) {
    return from?.is_bot === false;
  }

  bot.use((ctx, next) => {
    if (ctx.chat?.type !== "private" || !isHuman(ctx.from)) return;
    return next();
  });

  async function remember(id, messages) {
    const write = pendingHistoryWrite.then(async () => {
      const next = new Map(history);
      next.set(id, messages.slice(-historyLimit));
      const contents = JSON.stringify([...next]) + '\n';
      if (store) await store.write('history', contents);
      else await writePrivateFile(historyPath, contents);
      history = next;
    });
    pendingHistoryWrite = write.catch(() => {});
    try {
      await write;
    } catch {
      console.error('Suhbat tarixini saqlab bo‘lmadi.');
    }
  }

  const path = join(__dirname, '.env.planner.json');
  const planners = await require('./planners').createPlanners(
    JSON.parse((store ? await store.read('planner') : await readOptionalFile(path)) || 'null'),
    data => store ? store.write('planner', JSON.stringify(data)) : writePrivateFile(path, JSON.stringify(data)),
    (id, text) => bot.telegram.sendMessage(id, text),
    ownerId
  );
  let checking = false;
  async function checkReminders() {
    if (checking) return;
    checking = true;
    try { await planners.tick(); }
    catch { console.warn('Eslatmani yuborib bo‘lmadi.'); }
    finally { checking = false; }
  }
  setInterval(checkReminders, 10000).unref();
  void checkReminders();

  bot.on(message('text'), async (ctx) => {
    const input = ctx.message.text.trim();
    if (!input) return;
    const senderId = String(ctx.from.id);
    const connectionId = ctx.message.business_connection_id;
    const historyKey = memoryKey(senderId,connectionId);
    const previous = chatQueues.get(historyKey) ?? Promise.resolve();
    const current = previous.catch(() => {}).then(() => withTyping(ctx, async send => {
      const messages = [...(history.get(historyKey) ?? []), { role: 'user', content: input }];
      let answer;
      try {
        const personal = String(ctx.chat.id) === senderId && !ctx.message.business_connection_id;
        const skill = personal ? await (await planners.get(senderId)).handle(input) : null;
        if (skill?.reply) {
          for (let i = 0; i < skill.reply.length; i += 4000) await send(skill.reply.slice(i, i+4000));
          return;
        }
        answer = await respond({
          messages, prompt: skill?.prompt,
          generate: chat => hosting.apiKey ? requestGroq(hosting,chat) : localChat(chat,ollamaModel)
        });
      } catch {
        console.error('AI xizmatiga so‘rov bajarilmadi.');
        if (isHuman(ctx.from)) await send('Hozir javob bera olmadim. Birozdan keyin yana yozib ko‘ring.');
        return;
      }

      const fullAnswer = answer;
      while (answer.length > 4000) {
        if (!isHuman(ctx.from)) return;
        let end = 4000;
        if (/^[\uDC00-\uDFFF]$/u.test(answer[end])) end -= 1;
        await send(answer.slice(0, end));
        answer = answer.slice(end);
      }
      if (!isHuman(ctx.from)) return;
      await send(answer);
      return [...messages, { role: 'assistant', content: fullAnswer }];
    })).then(async messages => {
      if (!messages) return;
      await remember(historyKey, messages);
      console.log('Telegram chatiga javob yuborildi.');
    });
    chatQueues.set(historyKey, current);
    try {
      await current;
    } finally {
      if (chatQueues.get(historyKey) === current) chatQueues.delete(historyKey);
    }
  });

  bot.catch(() => {
    console.error('Telegram xabariga ishlov berishda xatolik yuz berdi.');
  });

  if (webhook) {
    await startWebhook(bot, hosting);
    return;
  }

  const callApi = bot.telegram.callApi;
  let pollingStarted = false;
  bot.telegram.callApi = async function (method, ...args) {
    if (method === 'getUpdates') pollingStarted = true;
    const result = await callApi.call(this, method, ...args);
    if (method === 'getUpdates') {
      this.callApi = callApi;
      console.log('BOT ISHLAYAPTI');
    }
    return result;
  };
  console.log('Telegram tokeni tasdiqlandi. Telegram’dan xabarlar kutilmoqda.');
  const stopOnInterrupt = () => stop('SIGINT');
  const stopOnTerminate = () => stop('SIGTERM');
  function stop(signal) {
    if (pollingStarted) bot.stop(signal);
    else process.exit(signal === 'SIGINT' ? 130 : 143);
  }
  process.once('SIGINT', stopOnInterrupt);
  process.once('SIGTERM', stopOnTerminate);
  try {
    await bot.launch({ allowedUpdates: ['message', 'business_message'] });
  } finally {
    process.off('SIGINT', stopOnInterrupt);
    process.off('SIGTERM', stopOnTerminate);
  }
}

main().catch((error) => {
  const location = error.stack?.match(/index\.js:\d+:\d+/)?.[0];
  const reason = error.cause?.code || error.code || error.name;
  console.error("Ishga tushirish xatosi", location, /^[A-Za-z_0-9]{1,30}$/.test(reason) ? reason : "unknown");
  const code = error.response?.error_code;
  if (code === 401) {
    console.error('Telegram 401 (Unauthorized) qaytardi. BotFather bergan amaldagi tokenni tekshiring.');
  } else if (code === 404) {
    console.error('Telegram 404 (Not Found) qaytardi. BotFather bergan token to‘liq ko‘chirilganini tekshiring.');
  } else if (code === 409) {
    console.error('Telegram polling to‘qnashuvi. Shu token bilan ishlayotgan boshqa bot jarayonini tekshiring.');
  } else if (error.code === 'ENOTFOUND' || error.cause?.code === 'ENOTFOUND') {
    console.error('Telegram manzili topilmadi (ENOTFOUND). DNS va tarmoq ulanishini tekshiring.');
  } else {
    console.error('Botni ishga tushirib bo‘lmadi. Node.js, paketlar va Telegram ulanishini tekshiring.');
  }
  process.exitCode = 1;
});
