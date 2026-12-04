// test-lote-juli-v1524.js — LISTA-ANUNCIADA-SIN-ITEMS (Juli, 2026-12-04)
// Id real 856 (cuenta 152, Hazlo, programado 2026-12-05):
// «3 consejos que sirven 👇 / Los que damos siempre en Hazlo, directo
// al grano. / Guardá este post 🔖» — anuncia 3 consejos y entrega
// CERO. El gate LISTA-ANUNCIADA-INCOMPLETA (v2026-10-27, id 520)
// exigía ≥1 ítem numerado para disparar, así que el caso extremo
// pasaba limpio (verificado pre-fix contra HEAD v1523: ok=true).
// Fix: dentro del mismo bloque de generator.js, si el anuncio trae
// CERO ítems numerados y tampoco hay prosa ordinal ni enumeración
// con comas tras dos puntos, se rechaza con su propio motivo +
// caption-style ítem 18 extendido.
const { captionPasses } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const cap856 = '3 consejos que sirven 👇\n\nLos que damos siempre en Hazlo, directo al grano.\n\nGuardá este post 🔖';
check('856 real: la puerta lo rechaza por lista sin ítems', /sin ítems|SIN-ITEMS/i.test(captionPasses(cap856, { business: 'Hazlo', dna: null }).reason || ''));
check('856 reescrito con los 3 consejos numerados pasa', captionPasses('3 consejos que sirven 👇\n\n1. Anotá cada partido apenas se confirma.\n2. Avisá el cambio el mismo día.\n3. Cerrá la semana con un recordatorio.\n\nGuardá este post 🔖', { business: 'Hazlo', dna: null }).ok === true);
check('control: prosa ordinal pasa', captionPasses('3 consejos que sirven 👇\n\nPrimero anotá cada partido apenas se confirma. Después avisá el cambio el mismo día. Por último, cerrá la semana con un recordatorio.\n\nGuardá este post 🔖', { business: 'Hazlo', dna: null }).ok === true);
check('control: enumeración con comas tras dos puntos pasa', captionPasses('3 claves para vender más: constancia, cercanía y precio justo.\n\nGuardá este post y aplicalas esta semana 🔖', { business: 'Hazlo', dna: null }).ok === true);
check('control: el 520 histórico sigue cayendo por incompleta (≥1 ítem)', /incompleta/i.test(captionPasses('Acá van 3 tips para tu feed 👇\n\n1️⃣ Publicá siempre con la misma hora.\n\nEscribinos por DM y te contamos el resto.', { business: 'Posty', dna: null }).reason || ''));
const checklist = JSON.stringify(style);
check('caption-style ítem 18 extendido (SIN-ITEMS + id 856)', /LISTA-ANUNCIADA-SIN-ITEMS/.test(checklist) && /856/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
