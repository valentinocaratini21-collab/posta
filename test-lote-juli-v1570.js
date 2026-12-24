// Suite JULI v1570 — APERTURA-VACIO (fixtures reales 970/971, cuenta 12)
// El 970 (scheduled 26/12) y el 971 (draft) abren con el mismo esqueleto
// «Ese vacío (de café) en tu Instagram no tiene por qué existir» y el
// M79 no los cruzaba: su clave son las primeras 3 palabras y la
// inserción del rubro las cambia («ese vacio en» vs «ese vacio de»).
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP970 = 'Ese vacío en tu Instagram no tiene por qué existir. 😅 \nYo me encargo de tu cuenta: armamos tu semana de posteos con contenido que brilla, diseños y textos que hablan de tu negocio. Vos solo aprobás, y listo. \nSi ya te olvidaste de qué postear, escribime y juntos le damos vida a tu cuenta. ¡Animate!';
const CAP971 = 'Ese vacío de café en tu Instagram no tiene por qué existir. 😅\nCon el servicio de café al por mayor, armamos tus posteos con productos reales. Dejá que yo me encargue de diseñar, redactar y publicar todo. Solo aprobás y listo.\n¿Listo para mostrar lo mejor de tu café? ¡Comentá abajo!';
const DISTINTO = 'Un toque, y sale. Posty arma tu semana con tu producto real y la deja lista: vos la mirás y, con un toque, sale publicada. 🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
{ const r = gen.captionWeekClash(CAP970, [CAP971]); ok('970 vs 971 choca por ese-vacio', r.ok === false && /M79/.test(r.reason) && /ese-vacio/.test(r.reason)); }
{ const r = gen.captionWeekClash(CAP971, [CAP970]); ok('971 vs 970 choca por ese-vacio', r.ok === false && /ese-vacio/.test(r.reason)); }
{ const r = gen.captionPasses(CAP970, { business: 'Posty', prevCaptions: [CAP971] }); ok('captionPasses 970 con previo 971 cae por M79', r.ok === false && /dispositivo de apertura repetido/.test(r.reason)); }
{ const r = gen.captionPasses(CAP970, { business: 'Posty' }); ok('un solo uso de ese-vacio pasa la puerta', r.ok === true); }
{ const r = gen.captionWeekClash(CAP970, [DISTINTO]); ok('ese-vacio vs apertura distinta no choca', r.ok === true); }
{ const r = gen.captionWeekClash(DISTINTO, [CAP970]); ok('apertura distinta vs ese-vacio no choca', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 50 APERTURA-VACIO presente', /APERTURA-VACIO/.test(items) && /971/.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
