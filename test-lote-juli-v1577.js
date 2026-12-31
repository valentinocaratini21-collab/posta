// Suite JULI v1577 — LISTA-SENALES (fixture real 997, cuenta 12)
// El posteo 997 de la casa nació el 2026-12-31 (01:01 ART) y quedó
// SCHEDULED para el 2027-01-03 con la apertura «3 señales de que tu
// Merchandise ya está pidiendo cambio, según Posty»: promete TRES
// señales y el cuerpo no entrega NINGUNA. El sustantivo «señales» no
// estaba en la lista de sustantivos de lista anunciada, así que el
// anuncio escapaba: su núcleo limpio (sin «merchandise», dentro del
// largo) pasaba ok=true contra HEAD v1576 (reproducido en la corrida
// del 2026-12-31), mientras el mismo texto con «tips» caía por
// LISTA-ANUNCIADA-SIN-ITEMS. Espejo EN: «3 signs…» pasaba entero y
// «3 tips…» caía por LIST-ANNOUNCED-EN. La firma: «senales» entra a
// los sustantivos ES y «signs» a los EN.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CORE997 = '3 señales de que tu Instagram ya está pidiendo cambio, según Posty.\nEse vacío no tiene por qué existir. 😅 Posty postea por vos todos los días con tu producto real.\nEscribime y empecemos hoy.';
const CORE997_INCOMPLETA = '3 señales de que tu Instagram ya está pidiendo cambio, según Posty.\n1. Tu feed queda vacío por semanas.\nEscribime y empecemos hoy, sumate desde el link de mi perfil.';
const SENALES_COMPLETA = '3 señales de que tu Instagram ya está pidiendo cambio: primero, tu feed queda vacío; segundo, nadie comenta; tercero, no entra ni una consulta.\nEscribime y empecemos hoy.';
const SENALES_COMAS = '3 señales de que tu Instagram pide cambio: feed vacío, cero comentarios, ninguna consulta nueva esta semana.\nEscribime y empecemos hoy, sumate desde el link.';
const SIN_NUMERO = 'Tu Instagram ya está pidiendo cambio, según Posty.\nEse vacío no tiene por qué existir. 😅 Posty postea por vos todos los días con tu producto real.\nEscribime y empecemos hoy.';
const CASA_OK = 'Mientras vos armás ramos, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés tu florería, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const VITA_OK = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nGuardala y pedí en la web — link en bio.';
const EN_CORE = '3 signs your Instagram is asking for a change, according to Posty.\nThat empty feeling does not have to stay. Posty posts for you every day with your real product.\nJoin the waitlist from the link.';
const EN_COMPLETA = '3 signs your Instagram asks for a change: first, an empty feed; second, no comments; third, no new enquiries this week at all.\nJoin the waitlist from the link.';
const EN_OK = 'While you arrange bouquets, your Instagram doesn\'t stand still. 📲 Posty posts your real work every day: you take care of your flower shop, we take care of publishing.\n🚀 We launch on February 1. Join the waitlist from the link.';
{ const r = gen.captionPasses(CORE997, { business: 'Posty.' }); ok('núcleo limpio del 997 cae por LISTA-ANUNCIADA-SIN-ITEMS (señales)', r.ok === false && /LISTA-ANUNCIADA-SIN-ITEMS/.test(r.reason) && /senales/.test(r.reason)); }
{ const r = gen.captionPasses(CORE997_INCOMPLETA, { business: 'Posty.' }); ok('997 con 1 señal de 3 cae por LISTA-ANUNCIADA-INCOMPLETA', r.ok === false && /LISTA-ANUNCIADA-INCOMPLETA/.test(r.reason)); }
{ const r = gen.captionPasses(SENALES_COMPLETA, { business: 'Posty.' }); ok('3 señales entregadas en prosa ordinal pasan', r.ok === true); }
{ const r = gen.captionPasses(SENALES_COMAS, { business: 'Posty.' }); ok('3 señales enumeradas tras dos puntos con comas pasan', r.ok === true); }
{ const r = gen.captionPasses(SIN_NUMERO, { business: 'Posty.' }); ok('la misma idea sin número en el anuncio pasa', r.ok === true); }
{ const r = gen.captionPasses(CASA_OK, { business: 'Posty.' }); ok('990 real (casa) pasa', r.ok === true); }
{ const r = gen.captionPasses(VITA_OK, { business: 'La Vita é Bella' }); ok('973 real (La Vita) pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_CORE, { business: 'Posty' }); ok('espejo EN «3 signs» sin ítems cae por LIST-ANNOUNCED-EN', r.ok === false && /LIST-ANNOUNCED-EN/.test(r.reason)); }
{ const r = gen.captionPassesEn(EN_COMPLETA, { business: 'Posty' }); ok('espejo EN con las 3 signs en prosa pasa', r.ok === true); }
{ const r = gen.captionPassesEn(EN_OK, { business: 'Posty' }); ok('991 real EN pasa', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem ES 56 LISTA-SENALES presente', /LISTA-SENALES/.test(items) && /997/.test(items) && /56\./.test(items)); }
{ const items = JSON.stringify(cs); ok('caption-style ítem EN 50 LISTA-SENALES presente', /50\./.test(items) && /SIGNS/.test(items) && (items.match(/LISTA-SENALES/g) || []).length >= 2); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
