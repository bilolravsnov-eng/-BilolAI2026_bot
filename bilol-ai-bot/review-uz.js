const {respond,localChat} = require('./conversation');
const questions = [
 'Nega muz suvda suzadi?', 'Daraxtlar nima uchun kerak?', 'Ertaga hovlimda nechta qush bo‘ladi?', 'Men kecha nima yedim?', 'Kompyuterim sekin ishlayapti. Nimadan boshlay?', 'Dostim bilan urishib qoldim. Nma qilsam boladi?', 'Kitob oqishga vaqt topolmayapman', 'Toshkent qaysi davlatda?', 'Quyosh nima?', 'Dars qivomman, lekin chalg‘iyapman', 'Menga qisqa tug‘ilgan kun tabrigi yoz', '15 bilan 27 ning yig‘indisi qancha?'
];
(async()=>{
 for (const content of questions) {
   const result=await respond({messages:[{role:'user',content}], generate:chat=>localChat(chat,process.argv[2])});
   console.log(content,result);
 }
})();
