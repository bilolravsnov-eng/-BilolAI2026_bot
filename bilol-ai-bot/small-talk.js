'use strict';
function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘ʻʼ'`]/g,'')
    .replace(/[!?.,…\s\p{Extended_Pictographic}\uFE0F]+/gu,' ').trim()
    .replace(/([a-z])\1{2,}/g,'$1');
}
const phrases = new Map();
function add(variants, reply) {
  for (const phrase of variants.split('|')) phrases.set(normalize(phrase),reply);
}
add('salom|salam|salomlar|slm|salom bot|salom bilol|salom bilol ai|salom do‘stim|салом','Salom! Nima qilyapsiz?');
add('salom aleykum|assalomu alaykum|assalom alaykum|assalomu alaykum va rahmatulloh|asalomu alaykum|assalomu aleykum|ассалому алайкум','Va alaykum assalom! Yaxshimisiz?');
add('nima gap|nma gap|nmagap|nima gaplar|nma gapla|nima gap o‘zi|нима гап','Tinchlik. O‘zingizda nima gap?');
add('nima qilyapsan|nma qilyapsan|nma qvosan|nima qvosan|nma qvossan|nima qivossan|nima qilyabsan|nima qilyapsan o‘zi|nima bilan bandsan|nima qilyapsan hozir|нима қиляпсан','Xabarlarga javob beryapman. O‘zingiz-chi?');
add('nima qilyapsiz|nma qvosiz|nima qivosiz|nma qivosiz|nima qvosiz|nma qivossiz|nima qivossiz|nima qilyapsiz hozir|nma qilyapsiz|nima qilyapsizlar|нима қиляпсиз|nima bilan bandsiz','Xabarlarga javob beryapman. O‘zingiz-chi?');
add('qalesan|qalaysan|qalay san|qale san|yaxshimisan|yaxshimisan o‘zing|yaxshimisan bot|ishlaring qalay|kayfiyating qalay|qandaysan|қалайсан|яхшимисан','Yaxshi, rahmat! O‘zingiz-chi?');
add('salom qalesan|salom qalaysan|salom yaxshimisan','Salom! Yaxshiman, rahmat. O‘zingiz-chi?');
add('qalesiz|qalaysiz|qale siz|қалейсиз|ishlaringiz qalay|qandaysiz','Yaxshi, rahmat! O‘zingiz-chi?');
add('rahmat|raxmat|rakhmat|katta rahmat|katta raxmat|rahmat katta|raxmat kattakon|rahmat senga|senga rahmat|rahmat sizga|tashakkur|рахмат|раҳмат','Arzimaydi! 😊');
add('nima yangilik|nma yangilik|qanday yangiliklar bor|nima yangiliklar|nma yangilikla|o‘zingda nima yangilik','Hozircha yangilik yo‘q. Sizda-chi?');
add('sen kimsan|kimsan|san kimsan|siz kimsiz|kimsiz|isming nima|isming nma|ismingiz nima|sen botsanmi|sen botmisan|botmisan|odammisan|sen odammisan|sen bilolmisan|bilolmisan|o‘zingni tanishtir|сен кимсан','Men Bilol AI, sun’iy intellekt yordamchisiman.');
add('bilol qayerda|bilol qani|bilol qayerda hozir','Bilolning qayerdaligini bilmayman. Men uning AI yordamchisiman.');
add('xayr|hayr|ko‘rishguncha|keyin gaplashamiz|yaxshi qol','Xayr, ko‘rishguncha!');
add('xayrli tun|hayrli tun|yaxshi dam ol','Xayrli tun! Yaxshi dam oling.');
add('xayrli tong|hayrli tong','Xayrli tong! Kuningiz yaxshi o‘tsin.');
add('uzr|kechir|kechirasan','Hechqisi yo‘q.');
add('bitta savolim bor|salom bitta savolim bor|savol bersam bo‘ladimi|bir narsa so‘rasam maylimi','Albatta, so‘rayvering.');
add('kayfiyatim yo‘q|kayfiyatim yomon|xafaman','Nima bo‘ldi? Xohlasangiz, gapirib bering.');
add('charchadim|juda charchadim','Biroz dam oling. Bugun ishlaringiz ko‘p bo‘ldimi?');
add('men yaxshiman|yaxshiman|yaxshi rahmat|yaxshiman rahmat','Yaxshi ekan, xursandman!');
add('yaxshimisiz|yaxshimisz|yahshimisiz|yaxshimisila|яхшимисиз','Yaxshiman, rahmat! Siz yaxshimisiz?');
add('hop|xo‘p|xop|ho‘p|ok|oke|mayli|хоп|хўп','Mayli! 👍');
add('salom yaxshimisiz|salom qalesiz|salom qalaysiz','Salom! Yaxshiman, rahmat. Siz-chi?');
add('uydaman','Uyda nima qilyapsiz?');
add('dars qilyapman|dars qivomman|dars qilyapman hozir','Qaysi fandan?');
add('ishdaman|ishlayapman','Ishlaringiz yaxshi ketyaptimi?');
add('hech narsa|hech nima|hich nma|hechnima','Dam olyapsizmi?');
add('tinchlik|tinch|hammasi yaxshi','Yaxshi-ku! 😊');
add('bor misiz|bormisiz|shu yerdamisiz','Ha, shu yerdaman.');
add('bilolmisiz|siz bilolmisiz|siz odammisiz|ai misiz|botmisiz|robotmisiz','Men Bilol AI, sun’iy intellekt yordamchisiman.');

function smallTalk(input,previous='') {
  const key=normalize(input);
  if (['ozingchi','ozing','senchi','ozingizchi','sizchi','ozingiz chi','siz chi'].includes(key)) {
    if (/nima qi(?:lyapsan|vosiz|lyapsiz)/i.test(previous)) return 'Men xabarlarga javob beryapman.';
    if (/qalaysan|yaxshimis(?:an|iz)|yaxshi(?:man)?, rahmat/i.test(previous)) return 'Men ham yaxshiman, rahmat!';
  }
  if (previous==='Qaysi fandan?' && /^(matematika|algebra|geometriya|fizika|kimyo|tarix|ingliz tili|ona tili|biologiya)(dan)?$/.test(key)) {
    return 'Qaysi mavzuni o‘rganyapsiz?';
  }
  if (/ishlaringiz yaxshi ketyaptimi/i.test(previous)) {
    if (['ha','xa','yaxshi','zor'].includes(key)) return 'Zo‘r! Ishlaringizga omad! 😊';
    if (['yoq','uncha emas'].includes(key)) return 'Nima bo‘ldi, biror muammo chiqdimi?';
  }
  if (key==='mayli') return 'Xo‘p! 👍';
  if (key==='yaxshi' && /qalaysiz|yaxshimisiz|yaxshi(?:man)?, rahmat/i.test(previous)) return 'Yaxshi-ku! 😊';
  return phrases.get(key);
}

module.exports={smallTalk, normalize};
