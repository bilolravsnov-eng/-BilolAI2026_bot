'use strict';

const corrections = new Map(Object.entries({
  salam:'salom', qalesiz:'qalaysiz', qalezis:'qalaysiz', nma:'nima',
  qvosiz:'qilyapsiz', qivosiz:'qilyapsiz', qivossiz:'qilyapsiz',
  qilyabsiz:'qilyapsiz', raxmat:'rahmat', yahshimisiz:'yaxshimisiz',
  yahshi:'yaxshi', yaxshimisz:'yaxshimisiz', ozim:'o‘zim', ozingiz:'o‘zingiz',
  ozingizchi:'o‘zingiz-chi', sizchi:'siz-chi', malumot:'ma’lumot',
  ozbek:'o‘zbek', ozbekcha:'o‘zbekcha', xop:'xo‘p', togri:'to‘g‘ri',
  boladi:'bo‘ladi', yoq:'yo‘q'
}));

function fixWord(word) {
  const replacement=corrections.get(word.toLowerCase());
  if (!replacement) return word;
  return /^[A-Z]/.test(word) ? replacement[0].toUpperCase()+replacement.slice(1) : replacement;
}

function polish(text) {
  // Leave quoted data, user handles, links and code untouched.
  if (text.includes('~~~') || text.includes(String.fromCharCode(96)) ||
      /https?:\/\/|@\w|\w+@\w+|[{}]|«|“/.test(text)) return text;
  let result=text.normalize('NFC')
    .replace(/([oOgG])['ʻʼ’](?=[a-z]|$|[\s.,!?])/gi,'$1‘')
    .replace(/([a-fh-np-z])['ʻʼ‘](?=[a-z])/gi,'$1’')
    .replace(/\b[oO]‘zingizchi\b/g,word=>word.slice(0,-3)+'-chi')
    .replace(/\b[a-z]+\b/gi,fixWord)
    .replace(/\b([Ss])H(?=[a-z])/g,'$1h')
    .replace(/\b([Cc])H(?=[a-z])/g,'$1h')
    .replace(/[ \t]+([,!?;.])/g,'$1')
    .replace(/([,!?])(?=[a-z])/gi,'$1 ')
    .replace(/(^|[.!?]\s+)([a-z])/g,(_,start,c)=>start+c.toUpperCase())
    .replace(/^(salom|rahmat)[.!]?$/i,'$1!');

  if (/^(?:qalaysiz|yaxshimisiz|nima qilyapsiz|o‘zingiz-chi|siz-chi)[.!]?$/i.test(result)) {
    return result.replace(/[.!]$/,'')+'?';
  }
  if (/^(?:nima|qanday|qaysi|nega|qachon|kim|qayerda)\b.*[a-z]$/i.test(result)) return result+'?';
  if (/^[A-Z][a-z‘’ -]*$/i.test(result) && result.split(' ').length<=5) return result+'.';
  return result;
}
module.exports={polish};
