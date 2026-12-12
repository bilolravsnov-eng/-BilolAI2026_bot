'use strict';

const { timingSafeEqual } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');

const webhookPath = '/telegram/webhook';
const defaultGroqModel = 'qwen/qwen3.8-27b';

function httpsOrigin(value, name) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password &&
        url.pathname === '/' && !url.search && !url.hash) return url.origin;
  } catch {
    // Report the variable name without its value.
  }
  throw new Error(`${name} uchun HTTPS manzil kiriting.`);
}

function readHostingConfig(env) {
  const mode = env.BOT_MODE || (env.RENDER === 'true' ? 'webhook' : 'polling');
  if (mode !== 'polling' && mode !== 'webhook') throw new Error('BOT_MODE qiymati polling yoki webhook bo‘lishi kerak.');
  const apiKey = env.GROQ_API_KEY;
  const model = env.GROQ_MODEL || defaultGroqModel;
  if (mode === 'polling') return { mode, apiKey, model };

  const required = ['GROQ_API_KEY', 'TELEGRAM_WEBHOOK_SECRET', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Render sozlamalari yetishmayapti: ${missing.join(', ')}.`);
  const origin = httpsOrigin(env.PUBLIC_BASE_URL || env.RENDER_EXTERNAL_URL, 'PUBLIC_BASE_URL yoki RENDER_EXTERNAL_URL');
  const port = Number(env.PORT || 10000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT qiymati yaroqsiz.');
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(secret)) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET uchun 32–256 ta harf, raqam, chiziqcha yoki pastki chiziq ishlating.');
  }
  return {
    mode,
    apiKey,
    model,
    port,
    secret,
    webhookUrl: origin + webhookPath,
    redisUrl: httpsOrigin(env.UPSTASH_REDIS_REST_URL, 'UPSTASH_REDIS_REST_URL'),
    redisToken: env.UPSTASH_REDIS_REST_TOKEN,
  };
}

function createCloudStore(config, botId) {
  async function command(...args) {
    const response = await fetch(config.redisUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.redisToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Redis so‘rovi bajarilmadi.');
    const data = await response.json();
    if (!data || !Object.hasOwn(data, 'result') || data.error) throw new Error('Redis javobi yaroqsiz.');
    return data.result;
  }
  const prefix = `bilol-ai:${botId}:`;
  return {
    async read(key) {
      const value = await command('GET', prefix + key);
      if (value === null) return '';
      if (typeof value !== 'string') throw new Error('Redis qiymati yaroqsiz.');
      return value;
    },
    async write(key, contents) {
      if (await command('SET', prefix + key, contents) !== 'OK') throw new Error('Redis qiymatni saqlamadi.');
    },
  };
}

async function requestGroq(config, messages) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: 0.2,
      max_completion_tokens: 500,
      ...(config.model === defaultGroqModel ? { reasoning_effort: 'none' } : {}),
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(config.mode === 'webhook' ? 12_000 : 25_000),
  });
  if (!response.ok) throw new Error('Cloud AI so‘rovi bajarilmadi.');
  return (await response.json())?.choices?.[0]?.message?.content;
}

async function startWebhook(bot, config) {
  const expected = Buffer.from(config.secret);
  const updates = new Map();
  const server = createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('OK');
      return;
    }
    if (req.url !== webhookPath || req.method !== 'POST') {
      res.writeHead(404).end();
      return;
    }
    const header = req.headers['x-telegram-bot-api-secret-token'];
    const supplied = Buffer.from(typeof header === 'string' ? header : '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.writeHead(403).end();
      return;
    }

    let update;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 128 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      update = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!Number.isSafeInteger(update?.update_id)) throw new Error('Update yaroqsiz.');
    } catch {
      res.writeHead(400).end();
      return;
    }

    const id = update.update_id;
    try {
      if (!updates.has(id)) {
        const handled = bot.handleUpdate(update);
        updates.set(id, handled);
        if (updates.size > 1000) updates.delete(updates.keys().next().value);
      }
      await updates.get(id);
      res.writeHead(200).end();
    } catch {
      updates.delete(id);
      console.error('Webhook xabariga ishlov berib bo‘lmadi.');
      res.writeHead(500).end();
    }
  });

  server.listen(config.port, '0.0.0.0');
  await once(server, 'listening');
  let closing = false;
  function close() {
    if (closing) return;
    closing = true;
    server.close();
  }
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
  server.once('close', () => {
    process.off('SIGTERM', close);
    process.off('SIGINT', close);
  });
  try {
    await bot.telegram.setWebhook(config.webhookUrl, {
      secret_token: config.secret,
      allowed_updates: ['message', 'business_message'],
    });
  } catch (error) {
    close();
    throw error;
  }
  console.log('BOT ISHLAYAPTI · Telegram webhook');
  return server;
}

module.exports = { readHostingConfig, createCloudStore, requestGroq, startWebhook };
