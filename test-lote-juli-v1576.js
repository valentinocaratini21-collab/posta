// Suite JULI v1576 — NOMBRE-CRUZADO-THE (fixtures reales 995/996, cuenta 12)
// Los posteos 995/996 de la casa nacieron el 2026-12-30 (01:15/01:30) y
// quedaron SCHEDULED para el 1° y 2 de enero con el material de «The
// Portrait Coffee Collection» otra vez. El 996 cae por NOMBRE-CRUZADO
// (la construcción «Con <Nombre>,»), pero el 995 trae el nombre cruzado
// SIN esa construcción («con los mejores productos de The Portrait
// Coffee Collection» en el cuerpo): su núcleo limpio, sin el superlativo,
// pasaba ok=true contra HEAD v1575 (reproducido en la corrida del
// 2026-12-30). La firma nueva: una marca en inglés con forma
// «The <Palabra> <Palabra> [Palabra]» dentro de un caption ES es nombre
// propio ajeno, salvo que sea el negocio dueño de la cuenta. Barrido del
// corpus completo de las cuentas auditadas: la forma solo aparece en el
// material cruzado (935/951/985/986/993/995/996 y el histórico
// «The Coffee Bar» de 741/743, también cruzado en la casa).
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CORE995 = 'Tu Instagram, vivo todos los días. 😅\nLos productos de The Portrait Coffee Collection, todos los días en tu feed.\nEscribime y empecemos hoy.';
const CON730 = 'Yo te armo todas las semanas con The Portrait Coffee Collection: diseños, textos y hashtags de tu negocio, todos los días.\nEscribime y empecemos hoy.';
const REAL996 = 'Ese vacío de contenido en tu Instagram no tiene por qué existir. 😅\nCon The Portrait Coffee Collection, yo me hago cargo de postear por vos: fotos editadas, textos y hashtags alineados a tu negocio, y vos solo aprobás. \n¿Te animás a probarlo? Contame qué café querés mostrar y empecemos a llenar tu feed. ☕\n\nPasá por el local hoy';
const REAL995 = 'Ese vacío de contenido en tu Instagram no tiene por qué existir. 😅\n\nCon Posty, armo tu semana de posteos con los mejores productos de The Portrait Coffee Collection.\n\nEscribime y dejá que yo me encargue de tu Instagram: ¡es tiempo de llenar ese vacío!';
const PROPIO = 'Tu Instagram, vivo todos los días. 😅\nLos productos de The Coffee Bar, todos los días en tu feed.\nEscribime y empecemos hoy.';
const CASA_OK = 'Mientras vos armás ramos, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés tu florería, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const EN_OK = 'While you arrange bouquets, your Instagram doesn\'t stand still. 📲 Posty posts your real work every day: you take care of your flower shop, we take care of publishing.\n🚀 We launch on February 1. Join the waitlist from the link.';
const VITA_OK = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nGuardala y pedí en la web — link en bio.';
const SIN_THE = 'Tu Instagram, vivo todos los días. 😅\nEl detrás de escena de tu negocio, todos los días en tu feed, con tu producto real.\nEscribime y empecemos hoy.';
{ const r = gen.captionPasses(CORE995, { business: 'Posty.' }); ok('núcleo limpio del 995 cae por NOMBRE-CRUZADO-THE', r.ok === false && /NOMBRE-CRUZADO-THE/.test(r.reason)); }
{ const r = gen.captionPasses(CON730, { business: 'Posty.' }); ok('«con The Portrait Coffee Collection:» sin coma (forma del 730) cae', r.ok === false && /NOMBRE-CRUZADO-THE/.test(r.reason)); }
{ const r = gen.captionPasses(REAL996, { business: 'Posty.' }); ok('996 real cae por NOMBRE-CRUZADO', r.ok === false && /NOMBRE-CRUZADO/.test(r.reason)); }
{ const r = gen.captionPasses(REAL995, { business: 'Posty.' }); ok('995 real cae por NOMBRE-CRUZADO-THE', r.ok === false && /NOMBRE-CRUZADO-THE/.test(r.reason)); }
{ const r = gen.captionPasses(PROPIO, { business: 'The Coffee Bar' }); ok('la marca propia «The Coffee Bar» en SU cuenta pasa', r.ok === true); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('990 real (casa, slot de hoy) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_OK, { business: 'Posty' }); ok('991 real EN pasa (la puerta EN no se toca)', r.ok === true); }
{ const r = gen.captionPasses(VITA_OK, { business: 'La Vita é Bella' }); ok('973 real (La Vita) pasa', r.ok === true); }
{ const r = gen.captionPasses(SIN_THE, { business: 'Posty.' }); ok('caption ES sin marca «The …» pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 55 NOMBRE-CRUZADO-THE presente', /NOMBRE-CRUZADO-THE/.test(items) && /995/.test(items) && /55\./.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
