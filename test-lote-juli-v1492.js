// test-lote-juli-v1492.js — SOLUCION-PERFECTA (Juli, 2026-12-02)
// Id 848 real (cuenta 150, demo de Apple con la ficha de Café Aroma,
// draft 2026-12-02): «En Café Aroma tenemos la solución perfecta:
// nuestro combo para llevar a las oficinas» — lenguaje corporativo
// de folleto (el cerebro prohíbe «soluciones») que pasaba
// captionPasses limpio (ok=true verificado contra HEAD v1491).
// Fix: BANNED_PHRASES += 'solucion perfecta' (match NFD sin acentos)
// + caption-style ítem ES 36.
const { captionPasses } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const cap848 = '¿Cuántas veces te quedaste sin tiempo para el desayuno? ⏰\nEn Café Aroma tenemos la solución perfecta: nuestro combo para llevar a las oficinas. Medialunas recién horneadas y un café de especialidad que te despierta el día. \nPedí el tuyo por DM y hacé que tu mañana sea más rica.';
check('848 real: la puerta ahora lo rechaza por frase quemada', captionPasses(cap848, { business: 'Café Aroma', dna: null }).ok === false);
check('variante «una solución perfecta para vos» rechazada', captionPasses('¿Sin tiempo para el desayuno? ⏰\nTenemos una solución perfecta para vos: el combo para llevar, listo en minutos.\nPedí el tuyo por DM y arrancá el día con medialunas recién horneadas.', { business: 'Café Aroma', dna: null }).ok === false);
check('reescritura con el hecho concreto pasa', captionPasses('¿Cuántas veces te quedaste sin tiempo para el desayuno? ⏰\nEn Café Aroma el combo para llevar sale listo en minutos: medialunas recién horneadas y un café de especialidad.\nPedí el tuyo por DM y pasá a buscarlo de camino a la oficina.', { business: 'Café Aroma', dna: null }).ok === true);
check('«la solución» suelta (sin «perfecta») pasa', captionPasses('¿Se te rompió el cierre del local? La solución fue simple: lo cambiamos en el día y seguimos horneando.\nPasá por el local hoy y probá las medialunas recién horneadas.', { business: 'Café Aroma', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style ítem 36 presente (SOLUCION-PERFECTA)', /36\. LA SOLUCIÓN PERFECTA NO EXISTE/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
