// test-lote-juli-v1537.js — MOMENT-OPENING-EN (Juli, 2026-12-07)
// Espejo EN de APERTURA-MOMENTO (v1535): la puerta ES rechaza desde el
// 2026-12-06 la apertura «momento» (ids reales 866/869/870/871), pero
// captionPassesEn dejaba pasar su traducción literal entera (verificado
// pre-fix contra HEAD v1535: ok=true en las tres). Fix: captionPassesEn
// rechaza la apertura that/the/this + moment o there is/are + moment(s)
// + caption-style EN ítem 39. La palabra en el cuerpo no se toca y
// «How about a sweet moment…» (687/709) no es esta firma.
const { captionPassesEn } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const en871 = 'That moment when you look in the mirror and the color already changed your day ✨\nColor with light, waves with movement and that fresh shine, at Gustavo\'s chair.\nWant yours? DM us and book your spot 📲';
const en870 = 'The moment is this one: you already left, and the nails go with you everywhere 💙\nThat metallic blue was made for your hands, with your rings and in your world.\nWant yours like this? DM us and book your spot 📲';
const en869 = 'There are little moments that change your day 🌸\nFreshly done, something pretty in your hands and five minutes just for you.\nBook your moment by DM 📲';
const en868body = 'That smile is not an act 😄\nIt\'s the exact moment you look in the mirror and the cut came out just as you pictured it.\nWant to leave this chair like that? DM us and book your spot ✂️';
check('EN «that moment when…» rechazado por MOMENT-OPENING-EN', /MOMENT-OPENING-EN/i.test(captionPassesEn(en871, { business: 'Test', dna: null }).reason || ''));
check('EN «the moment is this one» rechazado por MOMENT-OPENING-EN', /MOMENT-OPENING-EN/i.test(captionPassesEn(en870, { business: 'Test', dna: null }).reason || ''));
check('EN «there are little moments» rechazado por MOMENT-OPENING-EN', /MOMENT-OPENING-EN/i.test(captionPassesEn(en869, { business: 'Test', dna: null }).reason || ''));
check('EN 868 traducido pasa («moment» en el cuerpo)', captionPassesEn(en868body, { business: 'Test', dna: null }).ok === true);
check('reescritura EN con dato concreto pasa', captionPassesEn('Color with light and waves that move ✨\nThat is how color leaves Gustavo\'s chair: fresh shine and the movement you wanted.\nWant yours? DM us and book your spot 📲', { business: 'Test', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style EN ítem 39 (MOMENT-OPENING-EN + ids 866/869/870/871)', /MOMENT-OPENING-EN/.test(checklist) && /866\/869\/870\/871/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
