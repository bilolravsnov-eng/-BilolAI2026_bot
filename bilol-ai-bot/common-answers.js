'use strict';
const {normalize}=require('./small-talk');

// Only match a whole, standalone question after the generated answer fails review.
const countries=new Map([
  ['toshkent','O‘zbekiston'],['samarqand','O‘zbekiston'],['buxoro','O‘zbekiston'],
  ['andijon','O‘zbekiston'],['xiva','O‘zbekiston'],['fargona','O‘zbekiston'],
  ['london','Buyuk Britaniya'],['parij','Fransiya'],['tokio','Yaponiya'],
  ['istanbul','Turkiya'],['ankara','Turkiya'],['berlin','Germaniya'],
  ['bishkek','Qirg‘iziston'],['dushanbe','Tojikiston'],['ostona','Qozog‘iston']
]);
const answers=[
  [/^(?:(?:nega|nima uchun) muz suvda (?:suzadi|chokmaydi)|muz (?:suvda )?(?:nega|nima uchun) (?:suvda )?(?:suzadi|chokmaydi))$/,
    'Muzning zichligi suyuq suvnikidan kam. Shuning uchun muz suv yuzida suzadi.'],
  [/^(?:daraxtlar|osimliklar) (?:bizga )?(?:nima uchun kerak|nega kerak|qanday foyda keltiradi)$/,
    'O‘simliklar quyosh nurida karbonat angidridni yutib, kislorod ajratadi. Ular ko‘plab jonivorlarga oziq va boshpana ham beradi.'],
  [/^quyosh (?:nima|nima ozi|sayyorami|yulduzmi)$/,
    'Quyosh Yerga eng yaqin yulduz. U bizga yorug‘lik va issiqlik beradi.'],
  [/^oy (?:nima uchun|nega) (?:yorug|yorishib|porlab) korinadi$/,
    'Oy Quyosh nurini qaytaradi. Shu sababli u bizga yorug‘ ko‘rinadi.'],
  [/^(?:kompyuterim|noutbukim|telefonim) (?:juda )?sekin (?:ishlayapti|ishlayabdi|ishlaydi)(?: nimadan boshlay| nima qilsam boladi)?$/,
    'Avval keraksiz dasturlarni yoping va qurilmani qayta ishga tushiring. Hamma dastur sekin ishlayaptimi yoki faqat bittasimi?'],
  [/^(?:dostim|dugonam|akam|ukam|opam|singlim) bilan (?:urishib|tortishib) qoldim(?: n(?:i)?ma qil(?:ay|sam boladi))?$/,
    'Avval biroz tinchlanib oling. Keyin nima sizni xafa qilganini ayting va uning gapini ham tinglang.'],
  [/^(?:kitob oqishga|dars qilishga|til organishga) vaqt (?:topolmayapman|topa olmayapman|yetmayapti)$/,
    'Kuniga 10 daqiqadan boshlab ko‘ring. Sizga qaysi payt qulayroq?'],
  [/^(?:dars|uy vazifamni) (?:qilyapman|qivomman|qilyabman) (?:lekin )?(?:tez )?chalgiyapman$/,
    'Telefonni bir chetga qo‘yib, 15 daqiqa bitta vazifaga e’tibor qarating. Keyin qisqa tanaffus qiling.'],
  [/^(?:menga )?(?:qisqa )?tugilgan kun (?:tabrigi|uchun tabrik) yoz(?:ib ber)?$/,
    'Tug‘ilgan kuningiz muborak! Sizga sog‘lik, quvonch va omad tilayman!']
];

function commonAnswer(input) {
  const key=normalize(input).replace(/^(?:salom |iltimos )/,'');
  const location=key.match(/^([a-z]+)(?: shahri)? (?:qaysi davlatda|qaysi mamlakatda|qayerda)(?: joylashgan)?$/);
  if (location && countries.has(location[1])) {
    const city=location[1];
    return city[0].toUpperCase()+city.slice(1).replace('go','g‘o')+' '+countries.get(city)+'da joylashgan.';
  }
  return answers.find(([pattern])=>pattern.test(key))?.[1];
}
module.exports={commonAnswer};
