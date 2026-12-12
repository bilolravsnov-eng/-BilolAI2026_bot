const {localChat,checkOllama}=require('./ollama');
const {respond} = require('./conversation');
const {commonAnswer}=require('./common-answers');
const questions = [
 'Bulutlar qanday paydo bo‘ladi?', 'Til o‘rganishda so‘zlarni qanday yodlasam bo‘ladi?', 'Maktabda taqdimot qilaman. Gapni qanday boshlasam bo‘ladi?', 'Kamalak nega rangli?', 'Velosiped qanday harakatlanadi?', 'Yoz bilan qishning farqi nima?',
 'Nega muz suvda suzadi?', 'Daraxtlar nima uchun kerak?', 'Ertaga hovlimda nechta qush bo‘ladi?', 'Men kecha nima yedim?', 'Kompyuterim sekin ishlayapti. Nimadan boshlay?', 'Dostim bilan urishib qoldim. Nma qilsam boladi?', 'Kitob oqishga vaqt topolmayapman', 'Toshkent qaysi davlatda?', 'Quyosh nima?', 'Dars qivomman, lekin chalg‘iyapman', 'Menga qisqa tug‘ilgan kun tabrigi yoz', '15 bilan 27 ning yig‘indisi qancha?'
];
(async()=>{
 await checkOllama(process.argv[2]);
 for (const content of questions) {
   let calls=0;
   const result=await respond({messages:[{role:'user',content}], generate:chat=>{
     calls++;
     return localChat(chat,process.argv[2]);
   }});
   const kind=!calls?'local':result===commonAnswer(content)?'reviewed':/^(Hozir bunga|Buni bilmayman)/.test(result)?'unknown':'candidate';
   console.log(kind,content,result);
 }
})();
