const {createAssistant} = require('./assistant');

async function createPlanners(initial, save, notify, legacyOwner) {
  let data = new Map();
  if (initial?.items) {
    if (!legacyOwner) throw Error('Eski vazifalar egasi noma’lum');
    data.set(legacyOwner,initial);
  } else if (initial) data = new Map(initial);
  const assistants = new Map();
  let writes = Promise.resolve();
  function persist(id, state) {
    const job = writes.then(async () => {
      const next = new Map(data);
      if (state.items.length) next.set(id,state);
      else next.delete(id);
      await save([...next]);
      data = next;
    });
    writes = job.catch(()=>{});
    return job;
  }
  function get(id) {
    if (!assistants.has(id)) {
      const ready = createAssistant(data.get(id), state=>persist(id,state), text=>notify(id,text));
      assistants.set(id,ready);
      ready.catch(()=>assistants.delete(id));
    }
    return assistants.get(id);
  }
  async function tick() {
    for (const [id,state] of data) {
      if (!state.items.some(item=>item.at && item.at<=Date.now())) continue;
      try { await (await get(id)).tick(); }
      catch { console.warn('Eslatmani yuborib bo‘lmadi.'); }
    }
  }
  return {get,tick};
}
module.exports = {createPlanners};
