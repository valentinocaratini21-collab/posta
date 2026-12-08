// test-lote-juli-v1538.js — LIST-ANNOUNCED-EN (Juli, 2026-12-08)
// Espejo EN de LISTA-ANUNCIADA-INCOMPLETA (v2026-10-27, id ES 520) y
// LISTA-ANUNCIADA-SIN-ITEMS (v1524, id ES 856): la puerta ES rechaza el
// caption que anuncia «3 tips» y entrega uno solo o ninguno, pero
// captionPassesEn dejaba pasar su traducción literal entera (verificado
// pre-fix contra HEAD v1537: ok=true en los dos). Fix: captionPassesEn
// rechaza el anuncio N≥2 + sustantivo de lista con menos ítems numerados
// que N, y con cero ítems sin prosa ordinal ni enumeración con comas +
// caption-style EN ítem 40. La lista completa, la prosa ordinal y la
// enumeración con comas pasan; el número suelto sin sustantivo no dispara.
const { captionPassesEn } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const en856 = '3 tips that actually work 👇\nThe ones we always give at Hazlo, straight to the point.\nSave this post 🔖';
const en520 = 'Here are 3 tips for your hashtags: 1️⃣ Do not overuse generic hashtags, use the ones from your niche.\nDM us and we will set it up together.';
const enFull = 'Here are 3 tips for your hashtags:\n1. Use 5 to 10 relevant ones, no more. 2. Mix your brand with your niche. 3. Do not repeat the same ones every time.\nDM us and we will set it up together.';
const enProse = '3 tips for your feed:\nFirst, show the real product. Second, post every day. Third, answer every comment.\nSave this post 🔖';
const enCommas = '3 keys to a feed that sells: consistency, closeness and a fair price.\nDM us and we will set it up together.';
check('EN 856 traducido rechazado por LIST-ANNOUNCED-EN (sin ítems)', /LIST-ANNOUNCED-EN/i.test(captionPassesEn(en856, { business: 'Hazlo', dna: null }).reason || ''));
check('EN 520 traducido rechazado por LIST-ANNOUNCED-EN (incompleta)', /LIST-ANNOUNCED-EN/i.test(captionPassesEn(en520, { business: 'Test', dna: null }).reason || ''));
check('EN lista completa pasa', captionPassesEn(enFull, { business: 'Test', dna: null }).ok === true);
check('EN prosa ordinal pasa', captionPassesEn(enProse, { business: 'Test', dna: null }).ok === true);
check('EN enumeración con comas pasa', captionPassesEn(enCommas, { business: 'Test', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style EN ítem 40 (LIST-ANNOUNCED-EN + ids 520/856)', /LIST-ANNOUNCED-EN/.test(checklist) && /520/.test(checklist) && /856/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
