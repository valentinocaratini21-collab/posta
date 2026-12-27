// Suite JULI v1573 — MERCHANDISE-LLEVALO (fixture real 989, cuenta 12)
// El draft 989 (nacido 2026-12-27 00:31 ART) escribió: «Dejá que Posty se
// encargue de tu merchandise y llévalo a otro nivel». El 989 completo solo
// caía por la frase quemada «a otro nivel»; su NÚCLEO (sin esa frase)
// pasaba captionPasses ok=true contra HEAD v1572 (reproducido en la
// corrida del 2026-12-27): ni el anglicismo «merchandise» ni el tuteo
// enclítico «llévalo» eran firma de la puerta.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP989 = 'Ese vacío en tu Instagram no tiene que seguir existiendo. 😅\nDejá que Posty se encargue de tu merchandise y llévalo a otro nivel. Diseño, texto y hashtags todos los días, y vos solo tenés que aprobar.\nProbalo gratis por 3 días y olvidate de pensar en qué postear. ¡Escribime y empecemos hoy!';
const CAP989_CORE = 'Ese vacío en tu Instagram no tiene que seguir existiendo. 😅\nDejá que Posty se encargue de tu merchandise y llévalo bien alto. Diseño, texto y hashtags todos los días, y vos solo tenés que aprobar.\nProbalo gratis por 3 días y olvidate de pensar en qué postear. ¡Escribime y empecemos hoy!';
const SOLO_MERCH = 'Tu negocio, en el feed todos los días. 📲\nPosty se encarga de tu merchandise: diseños, textos y hashtags con tus productos reales. Vos solo aprobás.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const SOLO_LLEVALA = 'El aceite de la casa, listo para la mesa. 🇮🇹\nPedí la botella de 900 ml y llévala hoy a tu cocina: Extra Virgen de verdad, sin vueltas.\nPedila en la web — link en bio.';
const VOSEO_OK = 'Ese vacío en tu Instagram no tiene que seguir existiendo. 😅\nDejá que Posty se encargue de tus productos y llevalo bien alto. Diseño, texto y hashtags todos los días, y vos solo tenés que aprobar.\nProbalo gratis por 3 días y olvidate de pensar en qué postear. ¡Escribime y empecemos hoy!';
const EN_MERCH_OK = 'Your real product, on your feed every day. Posty builds your week: designs, copy and hashtags with your merchandise front and center. You just approve.\n🚀 We launch on February 1. Join the waitlist from the link.';
const CASA_OK = 'Mientras vos cortás, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const VITA_OK = 'Domingo de asado, con el toque final que cambia todo. 🇮🇹\nUn buen Extra Virgen sobre las verduras, la carne o la ensalada — y la mesa lo nota.\nPedilo en la web — link en bio.';
{ const r = gen.captionPasses(CAP989, { business: 'Posty.' }); ok('989 completo cae (por merchandise/llevalo o la frase quemada)', r.ok === false); }
{ const r = gen.captionPasses(CAP989_CORE, { business: 'Posty.' }); ok('989 núcleo cae por ANGLICISMO-MERCHANDISE', r.ok === false && /ANGLICISMO-MERCHANDISE/.test(r.reason)); }
{ const r = gen.captionPasses(SOLO_MERCH, { business: 'Posty.' }); ok('solo «merchandise» cae por ANGLICISMO-MERCHANDISE', r.ok === false && /ANGLICISMO-MERCHANDISE/.test(r.reason)); }
{ const r = gen.captionPasses(SOLO_LLEVALA, { business: 'La Vita é Bella' }); ok('solo «llévala» cae por PENINSULAR-LLEVA', r.ok === false && /PENINSULAR-LLEVA/.test(r.reason)); }
{ const r = gen.captionPasses(VOSEO_OK, { business: 'Posty.' }); ok('el voseo «llevalo» (sin tilde) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_MERCH_OK, { business: 'Posty' }); ok('«merchandise» en inglés pasa la puerta EN (no se toca)', r.ok === true); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('987 real (casa, sale hoy) pasa', r.ok === true); }
{ const r = gen.captionPasses(VITA_OK, { business: 'La Vita é Bella' }); ok('979 real (La Vita, sale hoy) pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 52 MERCHANDISE-LLEVALO presente', /MERCHANDISE/.test(items) && /989/.test(items) && /52\./.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
