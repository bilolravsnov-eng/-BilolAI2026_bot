'use strict';

const { join } = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFile, writeFile, rename, rm } = require('node:fs/promises');
const { StringDecoder } = require('node:string_decoder');
const { setTimeout: delay } = require('node:timers/promises');
const { parseEnv } = require('node:util');
const { readHostingConfig, createCloudStore, requestGroq, startWebhook } = require('./hosting');

const envPath = join(__dirname, '.env');
const contactsPath = join(__dirname, '.env.telegram-approved.json');
const historyPath = join(__dirname, '.env.telegram-history.json');
const usernamesPath = join(__dirname, '.env.telegram-usernames');
const tokenPattern = /^[0-9]+:[A-Za-z0-9_-]+$/;
const botUsername = 'BilolAI2026_bot';
const ollamaUrl = 'http://localhost:11434';
const ollamaModel = 'qwen2.5:3b';
const usernamePattern = /^[a-z0-9_]{5,32}$/;
const historyLimit = 12;
const clarification = 'Xabaringizni tushunmadim. Boshqacharoq qilib yozib bera olasizmi?';
const smartReplies = [
  [/^(?:salom|salam|slom|salomlar|салом)$/, 'Salom, qalaysan?'],
  [/^(?:(?:assalomu|asalomu|assalom|asalom|salom) ?(?:alaykum|aleykum|alekum|aleykom)|ассалому алайкум)$/, 'Va alaykum assalom!'],
  [/^(?:qalaysan|qalesan|qaleysan|qalasan|qalesiz|qalaysiz|qalay san|қалайсан|қалесан)$/, 'Yaxshi, rahmat. O‘zingchi?'],
  [/^(?:nima|nma|nim|nme) ?(?:qilyapsan|qilayapsan|qilyabsan|qilyapsiz|qilasan|qilvossan|qilvosan|qivossan|qivosan|qivotsan|qivossiz|qivosiz|qvossan|qvosan)$/, 'Xabarlarga javob beryapman. O‘zingchi?'],
  [/^(?:(?:nima|nma|nim|nme) ?gap|nima gaplar|нима гап)$/, 'Tinchlik, o‘zingda nima gap?'],
  [/^(?:yaxshi|yahshi|yaxwi|yashi) ?(?:misan|msan|misiz|misen)$/, 'Yaxshi, rahmat.'],
  [/^(?:(?:katta )?(?:rahmat|raxmat|rahmad|raxmad|rakhmat)|(?:rahmat|raxmat) katta|раҳмат|рахмат)$/, 'Arzimaydi.'],
  [/^(?:xayr|hayr|xayir|hayir|xayr yaxshi qol|хайр)$/, 'Xayr, yaxshi qol!'],
  [/^(?:(?:sen|san|siz) ?(?:kimsan|kim san|kimsiz|kim)|kimsan|kimsiz|сен кимсан)$/, 'Men Bilol AI yordamchisiman.'],
];
const assistantInstructions = [
  'Sen Bilol AI nomli sun’iy intellekt yordamchisisan. O‘zingni Bilol yoki boshqa odam deb ko‘rsatma.',
  'Kimligingni so‘rashsa, Bilol AI yordamchisi ekaningni ochiq ayt.',
  'Oddiy, tabiiy va samimiy o‘zbek tilida javob ber. O‘zbekcha va ruscha yozilgan xabarlarni tushunishga harakat qil.',
  `Imlo xatolari yoki og‘zaki yozuv bo‘lsa, ma’noni suhbatdan anglashga harakat qil. Xabarni tushunmasang yoki ma’no noaniq bo‘lsa, taxminiy javob o‘ylab topma. Faqat shunday yoz: ${clarification}`,
  'Suhbat tarixidan foydalanib mavzuga mos javob ber. Javobni odatda bir necha qisqa gap bilan chekla.',
].join(' ');

function getSmartReply(input) {
  const text = input.normalize('NFKC').toLowerCase()
    .replace(/['‘’ʻʼ`]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(\p{L})\1{2,}/gu, '$1')
    .trim();
  return text ? smartReplies.find(([pattern]) => pattern.test(text))?.[1] : clarification;
}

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

function parseContacts(contents) {
  const { bindings, blocked } = contents === '' ? { bindings: [], blocked: [] } : JSON.parse(contents);
  if (!Array.isArray(bindings) || !Array.isArray(blocked) || !blocked.every(isTelegramId) ||
      !bindings.every((entry) => Array.isArray(entry) && entry.length === 2 &&
        typeof entry[0] === 'string' && usernamePattern.test(entry[0]) && isTelegramId(entry[1]))) {
    throw new Error('Telegram ID ro‘yxati yaroqsiz');
  }
  return { bindings: new Map(bindings), blocked: new Set(blocked) };
}

function parseHistory(contents) {
  const histories = contents === '' ? [] : JSON.parse(contents);
  if (!Array.isArray(histories) || !histories.every((entry) => Array.isArray(entry) && entry.length === 2 &&
    isTelegramId(entry[0]) && Array.isArray(entry[1]) && entry[1].every((message) =>
      ['user', 'assistant'].includes(message?.role) && typeof message.content === 'string'))) {
    throw new Error('Telegram suhbat tarixi yaroqsiz');
  }
  return new Map(histories.map(([id, messages]) => [id, messages.slice(-historyLimit)]));
}

async function readApprovedUsernames(env, webhook) {
  const raw = env.APPROVED_TELEGRAM_USERNAMES?.trim() || (webhook ? '' : await readOptionalFile(usernamesPath));
  const usernames = raw.split(/[\s,]+/u).filter(Boolean).map((name) => name.replace(/^@/, '').toLowerCase());
  if ((webhook && !usernames.length) || usernames.some((name) => !usernamePattern.test(name))) {
    throw new Error('APPROVED_TELEGRAM_USERNAMES qiymatiga ruxsat etilgan username’larni vergul bilan yozing.');
  }
  return new Set(usernames);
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
  if (!isTelegramId(ownerId)) {
    console.error('OWNER_ID yoki TELEGRAM_OWNER_ID sozlanmagan yoki noto‘g‘ri.');
    process.exitCode = 1;
    return;
  }

  let hosting;
  let approvedUsernames;
  try {
    hosting = readHostingConfig(env);
    approvedUsernames = await readApprovedUsernames(env, hosting.mode === 'webhook');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  const webhook = hosting.mode === 'webhook';
  console.log(hosting.apiKey ? 'Bilol AI · Groq cloud AI' : `Bilol AI · Ollama ${ollamaModel} · ${ollamaUrl}`);
  const telegram = await configureTelegram(fileEnv, { allowPrompt: !webhook });
  if (!telegram) {
    process.exitCode = 1;
    return;
  }
  const store = webhook ? createCloudStore(hosting, telegram.botInfo.id) : null;
  let contacts;
  let history;
  try {
    if (store) {
      let rawContacts = await store.read('contacts');
      if (!rawContacts && env.TELEGRAM_CONTACTS_JSON) {
        parseContacts(env.TELEGRAM_CONTACTS_JSON);
        await store.write('contacts', env.TELEGRAM_CONTACTS_JSON);
        rawContacts = env.TELEGRAM_CONTACTS_JSON;
      }
      contacts = parseContacts(rawContacts);
      let rawHistory = await store.read('history');
      if (!rawHistory && env.TELEGRAM_HISTORY_JSON) {
        parseHistory(env.TELEGRAM_HISTORY_JSON);
        await store.write('history', env.TELEGRAM_HISTORY_JSON);
        rawHistory = env.TELEGRAM_HISTORY_JSON;
      }
      history = parseHistory(rawHistory);
    } else {
      contacts = parseContacts(await readOptionalFile(contactsPath));
      history = parseHistory(await readOptionalFile(historyPath));
    }
  } catch {
    console.error('Tasdiqlangan Telegram ID ro‘yxati yoki suhbat tarixini o‘qib bo‘lmadi.');
    process.exitCode = 1;
    return;
  }
  const { Telegraf } = require('telegraf');
  const { message } = require('telegraf/filters');
  const bot = new Telegraf(telegram.token);
  bot.botInfo = telegram.botInfo;
  const activeChats = new Set();
  let pendingContactChange = Promise.resolve();
  let pendingHistoryWrite = Promise.resolve();

  function updateContacts(edit) {
    const change = pendingContactChange.then(async () => {
      const next = { bindings: new Map(contacts.bindings), blocked: new Set(contacts.blocked) };
      if (!edit(next)) return;
      const contents = JSON.stringify({
        bindings: [...next.bindings],
        blocked: [...next.blocked],
      }, null, 2) + '\n';
      if (store) await store.write('contacts', contents);
      else await writePrivateFile(contactsPath, contents);
      contacts = next;
    });
    pendingContactChange = change.catch(() => {});
    return change;
  }

  function isApproved(from) {
    const id = String(from?.id);
    const username = from?.username?.toLowerCase();
    return id === ownerId || (approvedUsernames.has(username) &&
      contacts.bindings.get(username) === id && !contacts.blocked.has(id));
  }

  bot.use(async (ctx, next) => {
    if (ctx.chat?.type !== 'private' || ctx.from?.is_bot !== false) return;
    if (isApproved(ctx.from)) return next();

    const username = ctx.from.username?.toLowerCase();
    const id = String(ctx.from.id);
    if (!approvedUsernames.has(username) || !isTelegramId(id)) return;
    if (contacts.bindings.has(username) || contacts.blocked.has(id)) return;
    await updateContacts((state) => {
      if (state.bindings.has(username) || state.blocked.has(id)) return false;
      state.bindings.set(username, id);
      return true;
    });
    if (isApproved(ctx.from)) return next();
  });

  async function changeContact(ctx, allow) {
    if (String(ctx.from.id) !== ownerId) return;
    const id = ctx.payload.trim();
    if (!isTelegramId(id) || id === ownerId) {
      await ctx.reply(`Boshqa odamning raqamli Telegram ID’sini kiriting. Masalan, /${allow ? 'allow' : 'deny'} 123456789`);
      return;
    }

    try {
      await updateContacts(({ blocked }) => {
        if (allow) return blocked.delete(id);
        if (blocked.has(id)) return false;
        blocked.add(id);
        return true;
      });
    } catch {
      await ctx.reply('Ro‘yxatni saqlab bo‘lmadi.');
      return;
    }
    await ctx.reply(allow ? 'ID bo‘yicha taqiq olib tashlandi. Kirish uchun username tasdiqlangan bo‘lishi kerak.' : 'Bu Telegram ID uchun ruxsat bekor qilindi.');
  }

  bot.command('allow', (ctx) => changeContact(ctx, true));
  bot.command('deny', (ctx) => changeContact(ctx, false));
  bot.command('known', async (ctx) => {
    if (String(ctx.from.id) !== ownerId) return;
    await pendingContactChange;
    const lines = [...approvedUsernames].map((username) => {
      const id = contacts.bindings.get(username);
      if (!id) return `@${username} — hali bog‘lanmagan`;
      return `@${username} — ${id}${contacts.blocked.has(id) ? ' (ruxsat bekor qilingan)' : ''}`;
    });
    return ctx.reply(lines.join('\n'));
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

  bot.start(async (ctx) => {
    await ctx.reply('Salom! Men Bilol AI, sun’iy intellekt yordamchisiman. Savolingizni matn shaklida yuboring.');
    console.log('Telegram /start komandasiga javob yuborildi.');
  });
  bot.help(async (ctx) => {
    const ownerHelp = String(ctx.from.id) === ownerId ? '\n/allow ID — taqiqni olib tashlash\n/deny ID — ruxsatni bekor qilish\n/known — ro‘yxatni ko‘rish' : '';
    await ctx.reply('AI javobini olish uchun menga shaxsiy chatda savol yozing.' + ownerHelp);
    console.log('Telegram /help komandasiga javob yuborildi.');
  });
  bot.on(message('text'), async (ctx) => {
    const input = ctx.message.text.trim();
    if (!input || input.startsWith('/')) return;
    const senderId = String(ctx.from.id);
    const chatId = ctx.chat.id;
    if (activeChats.has(chatId)) {
      await ctx.reply('Oldingi savolingizga javob tayyorlanmoqda.');
      return;
    }

    activeChats.add(chatId);
    try {
      const messages = [...(history.get(senderId) ?? []), { role: 'user', content: input }];
      let answer = getSmartReply(input);
      if (!answer) {
        try {
          const chat = [{ role: 'system', content: assistantInstructions }, ...messages];
          let content;
          if (hosting.apiKey) {
            content = await requestGroq(hosting, chat);
          } else {
            const response = await fetch(`${ollamaUrl}/api/chat`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: ollamaModel,
                stream: false,
                messages: chat,
                options: { temperature: 0.2, num_predict: 240 },
              }),
              redirect: 'error',
              signal: AbortSignal.timeout(75_000),
            });
            if (!response.ok) throw new Error('Ollama so‘rovi bajarilmadi');
            content = (await response.json())?.message?.content;
          }
          answer = (typeof content === 'string' && content.trim()) || clarification;
        } catch {
          console.error('AI xizmatiga so‘rov bajarilmadi.');
          if (isApproved(ctx.from)) await ctx.reply('Hozir javob bera olmadim. Birozdan keyin yana yozib ko‘ring.');
          return;
        }
      }

      const fullAnswer = answer;
      while (answer.length > 4000) {
        if (!isApproved(ctx.from)) return;
        let end = 4000;
        if (/^[\uDC00-\uDFFF]$/u.test(answer[end])) end -= 1;
        await ctx.reply(answer.slice(0, end));
        answer = answer.slice(end);
      }
      if (!isApproved(ctx.from)) return;
      await ctx.reply(answer);
      await remember(senderId, [...messages, { role: 'assistant', content: fullAnswer }]);
      console.log('Telegram chatiga javob yuborildi.');
    } finally {
      activeChats.delete(chatId);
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
    await bot.launch({ allowedUpdates: ['message'] });
  } finally {
    process.off('SIGINT', stopOnInterrupt);
    process.off('SIGTERM', stopOnTerminate);
  }
}

main().catch((error) => {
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
