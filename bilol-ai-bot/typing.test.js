const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {withTyping}=require('./typing');

test('fast private replies wait for typing, slow Business replies refresh it',async()=>{
  async function run(business) {
    const events=[];
    const ctx={
      chat:{id:123}, message:business?{business_connection_id:'abc'}:{},
      telegram:{callApi:async(method,data)=>{
        events.push([method,data]);
        await delay(100);
        events.push(Date.now());
        return true;
      }},
      reply:async text=>events.push([text,Date.now()])
    };
    await withTyping(ctx,async send=>{
      if(business) await delay(3800);
      await send('Salom');
    });
    const expected=['sendChatAction',{chat_id:123,action:'typing',...ctx.message}];
    assert.deepEqual(events[0],expected);
    if(business) assert.deepEqual(events[2],expected);
    assert.equal(events.length,business?5:3);
    assert.equal(events.at(-1)[0],'Salom');
    assert.ok(events.at(-1)[1]-events[1]>=1250);
  }
  await Promise.all([run(false),run(true)]);
});
