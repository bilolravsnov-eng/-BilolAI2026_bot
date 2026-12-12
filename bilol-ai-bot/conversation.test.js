const test=require('node:test');
const assert=require('node:assert/strict');
const {respond,validate,memoryKey}=require('./conversation');
const {natural}=require('./natural');
const {readFileSync}=require('node:fs');
const examples=[
 ['Salom! Nima qilyapsiz?', ['Salom','salom!','SLM','salom bot','Salom Bilol AI','салом','Salooom 👋']],
 ['Va alaykum assalom! Yaxshimisiz?', ['Assalomu alaykum','Asalomu alaykum','Assalom alaykum','Ассалому алайкум']],
 ['Tinchlik, sizda nima gap?', ['Nima gap?','nma gap','nmagap','Nima gaplar','nma gapla','нима гап']],
 ['Xabarlarga javob beryapman. O‘zingiz-chi?', ['Nma qvosan?','nima qilyapsan','nma qvossan','nima qivossan','Nima bilan bandsan?','нима қиляпсан','nima qilyabsan']],
 ['Yaxshi, rahmat. O‘zingiz-chi?', ['Qalesan?','qalaysan','Qale san','yaxshimisan','Ishlaring qalay?','Qandaysan','Қалайсан','яхшимисан']],
 ['Arzimaydi!', ['Raxmat','rahmat','Katta raxmat','Tashakkur','раҳмат','рахмат','Senga rahmat','Rahmat sizga']],
 ['Hozircha yangilik yo‘q. Sizda-chi?', ['Nima yangilik?','nma yangilik','Qanday yangiliklar bor?','Nima yangiliklar','nma yangilikla']],
 ['Men Bilol AI, sun’iy intellekt yordamchisiman.', ['Sen kimsan?','Kimsan','San kimsan','Siz kimsiz','Isming nima?','Botmisan','Sen Bilolmisan?','Sen odammisan?','Сен кимсан','O‘zingni tanishtir']],
 ['Xayr, ko‘rishguncha!', ['Hayr','Xayr','Ko’rishguncha','Keyin gaplashamiz']],
 ['Xayrli tun! Yaxshi dam oling.', ['Hayrli tun','Yaxshi dam ol']],
 ['Xayrli tong! Kuningiz yaxshi o‘tsin.', ['Xayrli tong','hayrli tong']],
 ['Yaxshi, rahmat. O‘zingiz-chi?', ['Qalesiz','Ishlaringiz qalay?']],
 ['Salom! Yaxshiman, rahmat. O‘zingiz-chi?', ['Salom, qalesan?','Salom yaxshimisan']],
 ['Hechqisi yo‘q.', ['Uzr','Kechir']],
 ['Nima bo‘ldi? Xohlasangiz, gapirib bering.', ['Kayfiyatim yo‘q','Xafaman']]
];
const user=content=>({role:'user',content});
const noModel=()=>assert.fail('unexpected model call');
const inputs=new Set(examples.flatMap(([,list])=>list));
test(inputs.size+' Uzbek chat messages',async()=>{
  assert.ok(inputs.size>=50);
  for(const [expected,list] of examples) for(const input of list){
    assert.equal(natural(input),input);
    assert.equal(await respond({messages:[user(input)],generate:noModel}),expected,input);
  }
});
test('context, mixed requests and separate chat keys',async()=>{
  const messages=[user('Qalesiz'),{role:'assistant',content:'Yaxshi, rahmat. O‘zingiz-chi?'},user('O‘zingchi?')];
  assert.equal(await respond({messages,generate:noModel}),'Men ham yaxshiman, rahmat!');
  messages.push(user('Salom, muz nega suzadi?'));
  const answer='Muzning zichligi suvnikidan kichik.';
  assert.equal(await respond({messages,generate:async chat=>chat[0].content.startsWith('You check')?'OK':answer}),answer);
  assert.equal(new Set([memoryKey(1),memoryKey(2),memoryKey(1,'abc'),memoryKey(1,'def'),memoryKey(2,'abc')]).size,5);
});
test('unsafe, repeated and unverified output',async()=>{
  for(const text of ['Men Bilolman.','Men Bilol.','Men odamman.','Qanday yordam bera olaman?','<think>abc','Salom! Salom! Salom! Salom! Salom! Salom!','Nima gap?']){
    assert.equal(validate(text,'Nima gap?'),'',text);
  }
  assert.equal(validate('4. Qanday yordam bera olaman?','2+2'),'4.');
  assert.match(await respond({messages:[user('Nega?')],generate:async chat=>chat[0].content.startsWith('You check')?'REJECT':'Quyosh joyda yashaydi.'}),/aniq javob/);
});
test('all configured Business contacts',async t=>{
  const file=__dirname+'/.env.telegram-usernames';
  if (!require('fs').existsSync(file)) return t.skip('local contacts absent');
  const raw=readFileSync(file,'utf8');
  const filter=require('./business').businessFilter(raw);
  const names=new Set(raw.toLowerCase().trim().split(/\s+/));
  assert.equal(names.size,12);
  for (const username of names) assert.ok(await filter({business_connection_id:'a',text:'Salom',chat:{id:1,type:'private'},from:{id:1,is_bot:false,username}},()=>({id:'a',user:{id:2},is_enabled:true,rights:{can_reply:true}})));
});
test('latest Telegram examples including respectful forms',async()=>{
  const cases=[
    ['Salom','Salom! Nima qilyapsiz?'],
    ['Qalesiz?','Yaxshi, rahmat. O‘zingiz-chi?'],
    ['Nima gap?','Tinchlik, sizda nima gap?'],
    ['Nima qivosiz?','Xabarlarga javob beryapman. O‘zingiz-chi?'],
    ['Yaxshimisiz?','Yaxshiman, rahmat! Siz yaxshimisiz?'],
    ['Nma yangilik?','Hozircha yangilik yo‘q. Sizda-chi?'],
    ['Raxmat','Arzimaydi!'],
    ['Hop','Mayli! 👍'],
    ['Sen kimsan?','Men Bilol AI, sun’iy intellekt yordamchisiman.']
  ];
  for(const [input,expected] of cases) assert.equal(await respond({messages:[user(input)],generate:noModel}),expected);
});
test('reject informal address, dangling sentences and repeated phrases',()=>{
  for (const text of ['Sen nima qilyapsan?', 'Men sizga','Yordam uchun ro‘yxatimizga kiring.', 'Men yana shu gapni yozdim. Men yana shu gapni yozdim.']) assert.equal(validate(text,'Savol'),'',text);
  assert.equal(validate("Do'stingiz bilan gaplashib ko'ring.",'Savol'),'Do‘stingiz bilan gaplashib ko‘ring.');
});
test('same rejection for multiple apostrophe forms and verified arithmetic',async()=>{
  for(const mark of ["'",'ʻ','ʼ','‘','’']){
    assert.equal(validate('Yordam uchun ro'+mark+'yxatimizga kiring.','Savol'),'');
  }
  assert.equal(await respond({messages:[user('15 bilan 27 ning yig‘indisi qancha?')],generate:async()=> '43'}),'15 + 27 = 42');
});
test('greet once, follow the topic and keep history for longer questions',async()=>{
  const messages=[];
  async function turn(input,generate=noModel) {
    messages.push(user(input));
    const content=await respond({messages,generate});
    messages.push({role:'assistant',content});
    return content;
  }
  assert.equal(await turn('Salom'),'Salom! Nima qilyapsiz?');
  assert.equal(await turn('Dars qivomman'),'Qaysi fandan?');
  assert.equal(await turn('Matematikadan'),'Qaysi mavzuni o‘rganyapsiz?');
  assert.equal(await turn('Salom, kasrlarni tushuntiring',async chat=>{
    if(chat[0].content.startsWith('You check')) return 'OK';
    assert.equal(chat.at(-1).content,'Kasrlarni tushuntiring.');
    assert.ok(chat.some(m=>m.content==='Matematikadan'));
    return 'Salom! Kasr butunning bir qismini bildiradi.';
  }),'Kasr butunning bir qismini bildiradi.');
  assert.doesNotMatch(await turn('Salom!'),/salom/i);
  assert.equal(await turn('Salom, qalesiz?'),'Yaxshi, rahmat. O‘zingiz-chi?');
});
test('correct spelling in prose without rewriting links or code',()=>{
  const {polish}=require('./spelling');
  for(const [input,expected] of [
    ['Salam','Salom!'],['Qalesiz','Qalaysiz?'],['Nma qvosiz','Nima qilyapsiz?'],
    ['Raxmat','Rahmat!'],['Yahshimisiz','Yaxshimisiz?'],
    ["o'zbekcha so'zlarni to'g'ri yozing .",'O‘zbekcha so‘zlarni to‘g‘ri yozing.'],
    ["G'isht og'ir.",'G‘isht og‘ir.'],['SHahar va CHoy.','Shahar va Choy.'],
    ["ma'lumot uchun raxmat!",'Ma’lumot uchun rahmat!'],
    ['https://example.org/nma','https://example.org/nma'],
    ['const nma = {};','const nma = {};']]){
    assert.equal(polish(input),expected);
    assert.equal(polish(expected),expected);
  }
});
test('reply to the meaning of a misspelled greeting or question',async()=>{
  for(const [input,answer] of [
    ['Salam','Salom! Nima qilyapsiz?'],
    ['Qalesiz','Yaxshi, rahmat. O‘zingiz-chi?'],
    ['Nma qvosiz','Xabarlarga javob beryapman. O‘zingiz-chi?'],
    ['Raxmat','Arzimaydi!'],
    ['Yahshimisiz','Yaxshiman, rahmat! Siz yaxshimisiz?']
  ]) assert.equal(await respond({messages:[user(input)],generate:noModel}),answer);
});
test('reject model errors observed in live review',()=>{
  assert.equal(validate('Sizning xabarni ma‘nosiga qarab tushunaman. Siz nima deb o‘ylayilsang, doim javob beraman.', 'Maslahat bering.'),'');
  assert.equal(validate('Toshkent shahri O‘zbekiston imkoniyatida. Bu shahrin qo‘shimcha ismi Toshkent shahri.', 'Toshkent qaysi davlatda?'),'');
  assert.equal(validate('Siz kelsang, aytaman.', 'Qachon?'),'');
  assert.equal(validate('So‘zning ma‘nosi o‘zgardi.', 'Nima bo‘ldi?'),'So‘zning ma’nosi o‘zgardi.');
});

test('local Ollama calls use the specified model, reject missing or truncated responses',async t=>{
  const {localChat,checkOllama}=require('./ollama');
  const messages=[user('Test')];
  let listed=true;
  let payload={done:true,message:{content:' Javob. '}};
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error');
    if(url==='http://localhost:11434/api/tags'){
      return Response.json({models:listed ? [{name:'qwen2.5:3b'}] : []});
    }
    assert.equal(url,'http://localhost:11434/api/chat');
    assert.equal(options.method,'POST');
    const body=JSON.parse(options.body);
    assert.equal(body.model,'qwen2.5:3b');
    assert.equal(body.stream,false);
    assert.deepEqual(body.messages,messages);
    return Response.json(payload);
  });
  await checkOllama();
  listed=false;
  await assert.rejects(checkOllama(),/topilmadi/);
  assert.equal(await localChat(messages),'Javob.');
  for (const bad of [{done:false},{done_reason:'length'},{error:'failed'},{message:{}}]) {
    payload={message:{content:'Chala'},...bad};
    assert.equal(await localChat(messages),'');
  }
});

test('requested four messages in one chat without Ollama',async()=>{
  const messages=[];
  for(const [input,expected] of [
    ['Salom','Salom! Nima qilyapsiz?'],
    ['Qalesiz','Yaxshi, rahmat. O‘zingiz-chi?'],
    ['Nima gap','Tinchlik, sizda nima gap?'],
    ['Raxmat','Arzimaydi!']
  ]){
    messages.push(user(input));
    const content=await respond({messages,generate:noModel});
    assert.equal(content,expected);
    messages.push({role:'assistant',content});
  }
});

test('reviewed fallback is limited to standalone questions',async()=>{
  const {commonAnswer}=require('./common-answers');
  assert.equal(commonAnswer('Samarqand qaysi mamlakatda?'),'Samarqand O‘zbekistonda joylashgan.');
  assert.equal(commonAnswer('Toshkent qaysi davlatda va aholisi qancha?'),undefined);
  assert.equal(commonAnswer('Quyosh nima degan she’rni toping'),undefined);
  const messages=[user('Noutbukim juda sekin ishlayapti')];
  const answer=await respond({messages,generate:async()=>''});
  assert.match(answer,/qayta ishga tushiring/);
});

test('reject informal commands in generated advice',()=>{
  assert.equal(validate('Buni so‘rama va menga aytma.', 'Nima qilay?'),'');
  assert.equal(validate('Ismingizni aytishni unutmang.', 'Nima qilay?'),'Ismingizni aytishni unutmang.');
});
