// test-lote-juli-v1548.js — NO-ES-UNO-MAS / NOT-JUST-ANOTHER (Juli, 2026-12-11)
// «Esto no es un aceite más. Es Sicilia en tu mesa.» (ids reales 878/881,
// cuenta 161 La Vita) pasaba captionPasses entero (ok=true contra HEAD
// v1547): el dispositivo de folleto que niega la categoría para inflar
// sin decir ningún dato no vivía en ninguna puerta, ni en ES ni en EN
// («not just another» / «not your average»). Fix: guarda regex en
// captionPasses + espejo en captionPassesEn + caption-style ES ítem 40 /
// EN ítem 43. Corpus listado 2026-12-10 (389 posteos): 0 hits previos
// fuera de 878/881 — cero colateral.
const gen = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const CTA_ES = ' Pedilo hoy y recibilo en tu casa.';
const CTA_EN = ' Message us on WhatsApp and order yours today right now.';
check('ES 881 real rechazado por NO-ES-UNO-MAS', (() => {
  const r = gen.captionPasses('Esto no es un aceite más. Es Sicilia en tu mesa. Extra virgen, prensado en frío, baja acidez.' + CTA_ES, { business: 'La Vita è Bella' });
  return !r.ok && r.reason.includes('NO-ES-UNO-MAS');
})());
check('ES variante femenina rechazada', !gen.captionPasses('No es una crema más: es la que tu piel esperaba. Probala hoy, escribinos por WhatsApp y pedí la tuya.', { business: 'X' }).ok);
check('ES sin acento en «mas» rechazado', !gen.captionPasses('Esto no es un cafe mas. Es el de la esquina, recien molido.' + CTA_ES, { business: 'X' }).ok);
check('ES negación con dato pasa (control)', gen.captionPasses('No es un aceite de mezcla: es extra virgen de Sicilia, prensado en frío.' + CTA_ES, { business: 'X' }).ok);
check('ES hecho concreto pasa (reescritura 881)', gen.captionPasses('Extra virgen de Sicilia, prensado en frío y de baja acidez. Ya llegó a la Argentina.' + CTA_ES, { business: 'La Vita è Bella' }).ok);
check('ES casa 882 sigue pasando', gen.captionPasses('Cada posteo, un paso. De lunes a domingo, tu Instagram sale solo — con tu producto real y a la misma hora. La constancia es lo que hace crecer un negocio; Posty se encarga de sostenerla.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.', { business: 'Posty' }).ok);
check('EN not just another rechazado', (() => {
  const r = gen.captionPassesEn('This is not just another olive oil. It is Sicily on your table.' + CTA_EN, { business: 'X' });
  return !r.ok && r.reason.includes('NOT-JUST-ANOTHER');
})());
check('EN isn\'t just another rechazado', !gen.captionPassesEn("This isn't just another coffee shop. It is the corner ritual." + CTA_EN, { business: 'X' }).ok);
check('EN not your average rechazado', !gen.captionPassesEn('Not your average bakery: sourdough out of the oven at seven.' + CTA_EN, { business: 'X' }).ok);
check('EN negación con dato pasa (control)', gen.captionPassesEn('This is not a blended oil: it is extra virgin from Sicily, cold pressed.' + CTA_EN, { business: 'X' }).ok);
check('EN casa 883 sigue pasando', gen.captionPassesEn('Every post, one step. Monday to Sunday, your Instagram goes out on its own — with your real product, at the same time. Consistency is what grows a business; Posty takes care of keeping it.\n🚀 We launch on February 1. Join the waitlist from the link.', { business: 'Posty' }).ok);
check('caption-style ES ítem 40 presente', style.CAPTION_CHECKLIST.includes('40. NO ES UNO MÁS (NO-ES-UNO-MAS)'));
check('caption-style EN ítem 43 presente', style.CAPTION_CHECKLIST_EN.includes('43. NOT JUST ANOTHER (NOT-JUST-ANOTHER)'));
console.log(`\n${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
