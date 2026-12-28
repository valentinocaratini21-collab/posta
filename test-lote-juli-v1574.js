// Suite JULI v1574 — PENINSULAR-COMENTA (fixture real 992, cuenta 12)
// El draft 992 (nacido 2026-12-28 00:45 ART) escribió: «Wholesale Coffee:
// por qué tu negocio necesita un community manager. ☕ / La presencia
// diaria en Instagram no es opcional. Te muestro todas las ventajas de
// tener contenido fresco y atractivo, con fotos editadas que atrapan
// miradas. Comenta y empecemos a charlar.» Pasaba captionPasses ok=true
// contra HEAD v1573 (reproducido en la corrida del 2026-12-28): la
// familia PENINSULAR cubría elige/deja/busca abriendo oración, pero no
// «comenta» — el cuarto verbo de la misma clase.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP992 = 'Wholesale Coffee: por qué tu negocio necesita un community manager. ☕\nLa presencia diaria en Instagram no es opcional. Te muestro todas las ventajas de tener contenido fresco y atractivo, con fotos editadas que atrapan miradas. Comenta y empecemos a charlar.';
const CAP992_CORE = 'Tu negocio necesita un community manager. ☕\nLa presencia diaria en Instagram no es opcional. Te muestro todas las ventajas de tener contenido fresco y atractivo. Comenta y empecemos a charlar.';
const SOLO_COMENTA = 'Tu Instagram, vivo todos los días sin que muevas un dedo. 📲\nArmo tu semana de posteos: diseños y textos de tu negocio. Comenta si querés que arranquemos la tuya.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const VOSEO_OK = 'Tu Instagram, vivo todos los días sin que muevas un dedo. 📲\nArmo tu semana de posteos: diseños y textos de tu negocio. Comentá si querés que arranquemos la tuya.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const TERCERA_OK = 'El cliente comenta siempre lo mismo: que no tiene tiempo para el Instagram de su negocio. 📲\nPor eso Posty postea por vos todos los días, con tu producto real.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const INFINITIVO_OK = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nCuando alguien comenta que lo probó en una ensalada, la mesa entera pide lo mismo.\nLa lista completa está en la web — link en bio.';
const CASA_OK = 'Mientras vos armás ramos, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés tu florería, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const EN_OK = 'While you arrange bouquets, your Instagram doesn\'t stand still. 📲 Posty posts your real work every day: you take care of your flower shop, we take care of publishing.\n🚀 We launch on February 1. Join the waitlist from the link.';
const VITA_OK = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nGuardala y pedí en la web — link en bio.';
{ const r = gen.captionPasses(CAP992, { business: 'Posty.' }); ok('992 completo cae por PENINSULAR (comenta)', r.ok === false && /PENINSULAR/.test(r.reason) && /comenta/.test(r.reason)); }
{ const r = gen.captionPasses(CAP992_CORE, { business: 'Posty.' }); ok('992 núcleo (sin el titular EN) cae por PENINSULAR-COMENTA', r.ok === false && /comenta/.test(r.reason)); }
{ const r = gen.captionPasses(SOLO_COMENTA, { business: 'Posty.' }); ok('solo «Comenta» abriendo oración cae', r.ok === false && /PENINSULAR/.test(r.reason)); }
{ const r = gen.captionPasses(VOSEO_OK, { business: 'Posty.' }); ok('el voseo «Comentá» pasa', r.ok === true); }
{ const r = gen.captionPasses(TERCERA_OK, { business: 'Posty.' }); ok('la tercera persona con sujeto («El cliente comenta») pasa', r.ok === true); }
{ const r = gen.captionPasses(INFINITIVO_OK, { business: 'La Vita é Bella' }); ok('la subordinada («cuando alguien comenta») pasa: no abre oración', r.ok === true); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('990 real (casa, sale hoy) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_OK, { business: 'Posty' }); ok('991 real EN pasa (la puerta EN no se toca)', r.ok === true); }
{ const r = gen.captionPasses(VITA_OK, { business: 'La Vita é Bella' }); ok('973 real (La Vita, sale hoy) pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 53 PENINSULAR-COMENTA presente', /PENINSULAR-COMENTA/.test(items) && /992/.test(items) && /53\./.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
