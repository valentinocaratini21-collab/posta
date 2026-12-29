// Suite JULI v1575 — INFINITIVO-IMPERATIVO (fixture real 951, cuenta 12)
// El draft 951 (casa) cerró: «¿Listo para que tu perfil brille?
// Comentar "Quiero mi coffee" y te cuento cómo.» El infinitivo como
// orden al lector es firma de plantilla peninsular; en rioplatense la
// orden es «Comentá». El 951 entero ya caía por NOMBRE-CRUZADO, pero
// su núcleo sin el nombre cruzado pasaba ok=true contra HEAD v1574
// (reproducido en la corrida del 2026-12-29).
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CORE951 = 'Tu Instagram puede ser un viaje, no un laberinto. ☕✨\nArmo tu semana de posteos con contenido real y a tu medida. Cada taza cuenta una historia y yo la cuento por vos.\n¿Listo para que tu perfil brille? Comentar "Quiero mi coffee" y te cuento cómo.';
const SOLO = 'Tu Instagram, vivo todos los días sin que muevas un dedo. 📲\nArmo tu semana de posteos: diseños y textos de tu negocio. Compartir este posteo y te mando el detalle.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const VOSEO = 'Tu Instagram puede ser un viaje, no un laberinto. ☕✨\nArmo tu semana de posteos con contenido real y a tu medida. Cada taza cuenta una historia y yo la cuento por vos.\n¿Listo para que tu perfil brille? Comentá "Quiero mi coffee" y te cuento cómo.';
const SUJETO = 'Comentar en redes lleva tiempo que no tenés. 📲\nPor eso Posty postea por vos todos los días, con tu producto real y tu onda.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const COMPRAR = 'Comprar es simple: elegís tus aceites en la web, cargás tus datos y pagás con tarjeta por Mercado Pago.\nGuardala y pedí en la web — link en bio.';
const CASA_OK = 'Mientras vos armás ramos, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés tu florería, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const EN_OK = 'While you arrange bouquets, your Instagram doesn\'t stand still. 📲 Posty posts your real work every day: you take care of your flower shop, we take care of publishing.\n🚀 We launch on February 1. Join the waitlist from the link.';
const VITA_OK = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nGuardala y pedí en la web — link en bio.';
{ const r = gen.captionPasses(CORE951, { business: 'Posty.' }); ok('núcleo 951 cae por INFINITIVO-IMPERATIVO', r.ok === false && /INFINITIVO-IMPERATIVO/.test(r.reason)); }
{ const r = gen.captionPasses(SOLO, { business: 'Posty.' }); ok('«Compartir … y te mando» abriendo oración cae', r.ok === false && /INFINITIVO-IMPERATIVO/.test(r.reason)); }
{ const r = gen.captionPasses(VOSEO, { business: 'Posty.' }); ok('el voseo «Comentá "…" y te cuento» pasa', r.ok === true); }
{ const r = gen.captionPasses(SUJETO, { business: 'Posty.' }); ok('infinitivo sujeto («Comentar en redes lleva tiempo») pasa', r.ok === true); }
{ const r = gen.captionPasses(COMPRAR, { business: 'La Vita é Bella' }); ok('«Comprar es simple» real (928/929/931) pasa', r.ok === true); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('990 real (casa, slot de hoy) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_OK, { business: 'Posty' }); ok('991 real EN pasa (la puerta EN no se toca)', r.ok === true); }
{ const r = gen.captionPasses(VITA_OK, { business: 'La Vita é Bella' }); ok('973 real (La Vita) pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem 54 INFINITIVO-IMPERATIVO presente', /INFINITIVO-IMPERATIVO/.test(items) && /951/.test(items) && /54\./.test(items)); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
