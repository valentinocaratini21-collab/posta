// Suite JULI v1571 — NOMBRE-CRUZADO (fixtures reales 935/951/971/977, cuenta 12)
// El material de «The Portrait Coffee Collection» se cruzó a la cuenta de
// la casa cuatro veces en una semana; el 977 (scheduled 27/12 00:00Z)
// abre «Con The Portrait Coffee Collection, Posty se encarga de postear
// diariamente por vos» y captionPasses lo dejaba pasar (ok=true contra
// HEAD v1570, reproducido en la corrida del 2026-12-25).
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP977 = 'Esa sensación de mirar tu Instagram y no encontrar nada... 😅 No dejes que el vacío se adueñe de tu cuenta. Con The Portrait Coffee Collection, Posty se encarga de postear diariamente por vos.';
const CAP935 = '¿Cuántas veces te pasó de ver tu Instagram vacío? 😅\nDejar que tus productos se queden sin brillar no es opción. Con The Portrait Coffee Collection, yo me encargo de postear por vos todos los días.';
const CASA_OK = 'Un toque, y sale. Con Posty, tu semana queda lista: posteos con tu producto real, todos los días. 🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const PROPIO_OK = 'Con Café Aroma, tu oficina arranca distinta: medialunas recién horneadas y café de especialidad para llevar. Pasá por el local o pedilo por DM.';
const SIN_NOMBRE = 'Tu Instagram, vivo todos los días sin que muevas un dedo. 📲\nArmo tu semana de posteos: diseños y textos de tu negocio. Vos solo aprobás.\n🚀 Arrancamos el 1° de febrero. Sumate desde el link.';
{ const r = gen.captionPasses(CAP977, { business: 'Posty.' }); ok('977 cae por NOMBRE-CRUZADO (cuenta 12, negocio Posty)', r.ok === false && /NOMBRE-CRUZADO/.test(r.reason) && /The Portrait Coffee Collection/.test(r.reason)); }
{ const r = gen.captionPasses(CAP935, { business: 'Posty.' }); ok('935 (mismo material cruzado) cae — por NOMBRE-CRUZADO o por su apertura ya rechazada', r.ok === false); }
{ const r = gen.captionPasses(CAP977, { business: 'The Portrait Coffee Collection' }); ok('el mismo texto en SU cuenta (negocio = The Portrait Coffee Collection) no cae por nombre cruzado', r.ok === true || !/NOMBRE-CRUZADO/.test(r.reason || '')); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('«Con Posty, …» en la casa pasa', r.ok === true); }
{ const r = gen.captionPasses(PROPIO_OK, { business: 'Café Aroma' }); ok('«Con Café Aroma, …» en Café Aroma pasa', r.ok === true); }
{ const r = gen.captionPasses(SIN_NOMBRE, { business: 'Posty.' }); ok('caption de la casa sin nombre propio pasa (970 real)', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 51 NOMBRE-CRUZADO presente', /NOMBRE-CRUZADO/.test(items) && /977/.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
