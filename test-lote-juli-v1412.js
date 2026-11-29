// test-lote-juli-v1412.js — DUP-ENFASIS (Juli, 2026-11-29)
// La regla EN de palabra duplicada marcaba como empalme la repetición
// enfática TRIPLE de una palabra de contenido: el id real 805 (Gristle /
// Hafu Tattoo, cuenta 144, PUBLICADO 2026-11-27) abre «Sick sick sick
// Hanya knee tat…» — la voz verificada del tatuador — y la puerta viva
// v1411 lo rechazaba por «spliced opening» (reproducido pre-fix).
// Fix: en captionOpenIsGarbledEn, la duplicación se evalúa por clase —
// palabra FUNCIÓN duplicada = empalme siempre; contenido repetido TRES
// o más veces = énfasis (pasa); contenido duplicado DOBLE = empalme
// (la costura clásica duplica de a dos y el tartamudeo de a dos es
// ambiguo). Controles: «the the» y «and and» siguen frenados, el doble
// de contenido sigue frenado, y un caption sano sin duplicados no cambia.
const { captionPassesEn } = require('./generator.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const c805 = 'Sick sick sick Hanya knee tat Hafu got to do 🔥 Thank you Chris! Japanese traditional packed in red, built to move with the knee. Want your knee blasted?? Email hafutattoos@gmail.com 🗡️';
const c805conCta = 'Sick sick sick Hanya knee tat, packed in red and built to move with the knee 🔥\nThank you Chris!\nDM us to book yours.';
const tripleOtra = 'Fresh fresh fresh croissants out of the oven at seven, every single morning.\nDM us to order yours.';
const dobleContenido = 'Sick sick Hanya knee tat, packed in red and built to move with the knee.\nDM us to book yours.';
const dobleFuncion = 'The the classic cut, done right every single time at the shop.\nDM us to book yours.';
const dobleAnd = 'Blackwork and and grey, healed and fresh side by side on the arm.\nDM us to book yours.';
const sano = 'Big ole reaper for Steph, thank you!! 🖤 Blackwork skull and scythe, fresh next to healed.\nDM us to book yours.';

check('805 real ya NO cae por empalme (spliced opening)', !/spliced opening/.test(captionPassesEn(c805, {}).reason || ''));
check('805 con CTA pasa la puerta EN entera', captionPassesEn(c805conCta, {}).ok === true);
check('triple enfática de otro contenido pasa', captionPassesEn(tripleOtra, {}).ok === true);
check('doble de contenido sigue frenado por empalme', captionPassesEn(dobleContenido, {}).ok === false && /spliced opening/.test(captionPassesEn(dobleContenido, {}).reason));
check('«the the» sigue frenado por empalme', captionPassesEn(dobleFuncion, {}).ok === false && /spliced opening/.test(captionPassesEn(dobleFuncion, {}).reason));
check('«and and» sigue frenado por empalme', captionPassesEn(dobleAnd, {}).ok === false && /spliced opening/.test(captionPassesEn(dobleAnd, {}).reason));
check('caption sano sin duplicados pasa igual que antes', captionPassesEn(sano, {}).ok === true);
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
