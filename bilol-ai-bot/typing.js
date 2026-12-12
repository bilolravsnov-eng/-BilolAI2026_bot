'use strict';
const {setTimeout: delay} = require('node:timers/promises');

async function withTyping(ctx, respond) {
  const payload = {chat_id: ctx.chat.id, action: 'typing'};
  if (ctx.message.business_connection_id) {
    payload.business_connection_id = ctx.message.business_connection_id;
  }
  async function showTyping() {
    try {
      return await ctx.telegram.callApi('sendChatAction', payload, {signal: AbortSignal.timeout(2500)});
    } catch (error) {
      console.warn('Telegram typing xatosi', error.response?.error_code ?? error.code ?? 'unknown');
      return false;
    }
  }

  // Generate the answer in parallel, but let Telegram display typing before sending.
  const visible = showTyping().then(ok => ok && delay(1300));
  let pending;
  const timer = setInterval(() => { pending = showTyping(); }, 3500);
  async function send(text) {
    await visible;
    clearInterval(timer);
    await pending;
    return ctx.reply(text);
  }
  try {
    return await respond(send);
  } finally {
    clearInterval(timer);
  }
}
module.exports = {withTyping};
