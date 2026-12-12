'use strict';

const ollamaUrl = 'http://localhost:11434';
const ollamaModel = 'qwen2.5:3b';

async function checkOllama(model = ollamaModel) {
  const response = await fetch(ollamaUrl + '/api/tags', {
    redirect: 'error', signal: AbortSignal.timeout(4000)
  });
  if (!response.ok) throw Error('Ollama model ro‘yxatini qaytarmadi.');
  const {models} = await response.json();
  if (!models?.some(item => item.name === model || item.model === model)) {
    throw Error('Mahalliy model topilmadi.');
  }
}

async function localChat(messages, model = ollamaModel) {
  const response = await fetch(ollamaUrl + '/api/chat', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({
      model, stream:false, think:false, messages,
      options:{temperature:0.1, num_predict:320, seed:42}
    }),
    redirect:'error', signal:AbortSignal.timeout(45000)
  });
  if (!response.ok) throw Error('Ollama so‘rovni bajarmadi.');
  const data = await response.json();
  if (data.error || data.done === false || data.done_reason === 'length' ||
      typeof data.message?.content !== 'string') return '';
  return data.message.content.trim();
}

module.exports = {ollamaUrl, ollamaModel, checkOllama, localChat};
