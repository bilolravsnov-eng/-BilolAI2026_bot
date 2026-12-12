// Only explicit requests may change personal data.
function natural(input) {
  if (input.startsWith('/')) return input;
  const line = input.replace(/[‘’ʻʼ\`]/g,"'").replace(/\s+/g,' ').trim()
    .replace(/^(?:(?:iltimos|menga|manga|bilol|bot)[, ]+)+/i,'')
    .replace(/[.!?]+$/,'').replace(/,? iltimos$/i,'');
  const s = line.toLowerCase().replace(/'/g,'');
  const url = line.match(/https:\/\/[^\s]+/i)?.[0];
  if (url) {
    if (line===url || /\b(oqi|tushuntir|qisqartir|xulosa|mazmun|korib ber|tahlil)/.test(s.replace(url.toLowerCase().replace(/'/g,''),''))) return '/oqi '+url;
    return input;
  }
  if (/^(yordam|nima(lar)? qila olasan|qanaqa imkoniyatlaring bor)$/.test(s)) return '/yordam';
  if (/^(bugun(gi)? )?(vazifalar|ishlar|eslatmalar|rejalar|royxat)(im)?(ni|imda)?( qanday| nimalar| nima bor| bor| qanaqa| chiqar(ib ber)?| korsat(ib ber)?| ayt(ib ber)?| royxati)?$/.test(s) ||
      /^(bugun )?(nima ishlarim bor|nima qilishim kerak|nimalar qilishim kerak|qanday vazifalarim bor|nima rejalarim bor)$/.test(s)) return '/royxat';
  if (/^(kunimni|kunni|bugun(gi kunimni)?|kunlik|bugungi|bugun uchun|vazifalarimni|menga)?\s*(rejalashtir|reja (tuz|qil)|plan (tuz|qil))(ib)?( ber)?(chi)?$/.test(s)) return '/reja';
  const done = s.match(/^(?:vazifa |eslatma |№)?(\d+)(?:-?(?:chi|inchi))?(?:[ -](?:vazifa|ish|eslatma)(?:ni)?)? (?:bajardim|bajarildi|tugatdim|bitdi|yakunla|bekor qil|ochir)(?:ib ber)?$/);
  if (done) return '/bajar '+done[1];
  if (/\beslat(?:ib (?:qoy|tur|ber)|vor|gin|chi)?\b/.test(s) &&
      !/\b(qanday|qanaqa|nima degani|har kuni|har hafta|har oy|indin|kerak emas)\b/.test(s)) {
    let task = line.replace(/\beslat(?:ib (?:qo'?y|tur|ber)|vor|gin|chi)?\b/i,' ');
    const delay = task.match(/\b(\d+|bir|ikki|yarim)\s*(daqiqa|minut|min|soat|m)(?:dan)?\b(?:\s*(?:keyin|song|so'?ng|ichida))?/i);
    let time;
    if (delay) {
      const n = ({bir:1,ikki:2,yarim:0.5})[delay[1].toLowerCase()] ?? Number(delay[1]);
      time = n*(delay[2].toLowerCase()==='soat'?60:1)+'m';
      task = task.replace(delay[0],' ');
    } else {
      const clock = task.match(/\b(?:soat\s*)?(\d{1,2})(?:[:.](\d\d))?\s*(?:da|ga)\b|\bsoat\s*(\d{1,2})(?::(\d\d))?\b|\b(\d{1,2}):(\d\d)\b/i);
      if (clock) {
        let hour = Number(clock[1]??clock[3]??clock[5]);
        if (hour<12 && /\b(kechqurun|kechki|kechga)\b/.test(s)) hour+=12;
        time = hour+':'+(clock[2]??clock[4]??clock[6]??'00');
        if (/\bertaga\b/.test(s)) time='tomorrow-'+time;
        else if (/\bbugun\b/.test(s)) time='today-'+time;
        task = task.replace(clock[0],' ').replace(/\b(ertaga|bugun|ertalab|kechqurun|kechki|kechga)\b/gi,' ');
      }
    }
    task = task.replace(/\b(menga|manga|meni)\b/gi,' ').replace(/\s+/g,' ').replace(/^[ ,:]+|[ ,:]+$/g,'');
    return '/eslat '+(time||'?')+' '+task;
  }
  if (!/\b(qosh|yoz|saqla)(ib)?\b/.test(s) && !/^(yangi vazifa |vazifa:)/.test(s)) return input;
  const add = line.match(/^(?:vazifa(?:larim|lar)?ga|ro'?yxat(?:im)?ga|yangi vazifa|vazifa)[ :,-]+(?:qo'?sh(?:ib qo'?y)?[ :,]+)?(.+?)\s*$/i)
    || line.match(/^(.+?)(?:ni)? (?:vazifa(?:larim|lar)?ga|ro'?yxat(?:im)?ga|vazifa sifatida) (?:qo'?sh|yoz|saqla)(?:ib (?:qo'?y|ber))?$/i);
  if (add && !/\b(qanday|nima|nega|qanaqa|qoshma|kerak emas)\b/.test(s) && !input.endsWith('?')) {
    return '/vazifa '+add[1].replace(/(?:ni)? (?:qo'?sh|yoz|saqla)(?:ib (?:qo'?y|ber))?$/i,'');
  }
  return input;
}
module.exports = {natural};
