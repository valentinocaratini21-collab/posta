// Suite JULI v1578 — HASHTAGS-NOMBRE-CRUZADO (fixture real 995, cuenta 12)
// El cuerpo del 995 fue editado y quedó limpio, pero su campo hashtags
// conservó «#ThePortraitCollection» (la marca ajena «The Portrait
// Coffee Collection» truncada). NOMBRE-CRUZADO mira el cuerpo y
// hashtagsPass no conocía marcas: el 995 con su campo pasaba
// captionPasses entero (ok=true reproducido contra HEAD v1577 en la
// corrida del 2027-01-02), programado para hoy en la pila de la casa.
// La firma: hashtagsPass rechaza un hashtag CamelCase de >=3 segmentos
// con forma «The <...> Collection» cuyas palabras del medio no están
// en el contexto (negocio/rubro/caption). La marca propia pasa.
const gen = require('./generator');
const cs = require('./caption-style');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }
const CAP995 = 'Tu Instagram no tiene que quedar vacío ni un día. 😅 Posty arma tu semana de posteos con tu producto real, los publica por vos y vos solo aprobás. Escribime y arrancamos.';
const HT995 = '#Posty #CommunityManager #InstagramContent #CoffeeLovers #ThePortraitCollection';
const HT996 = '#ThePortraitCoffeeCollection #CommunityManager #Posty #ContenidoCreativo #Café';
const CAP_CASA_OK = 'Mientras vos armás ramos, tu Instagram no se queda quieto. 📲 Posty postea tu trabajo real todos los días: vos atendés tu florería, nosotros publicamos.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.';
const HT_VITA = '#AceiteDeOliva #Sicilia #ExtraVirgen #Cocinar #LaVitaEBella #PrensadoEnFrio #Saludable';
const CAP_VITA = 'Para cerrar el año, la lista que más nos piden. 🇮🇹\nBidón 5 L $87.000 · Bidoncito 2 L $42.000 · Botella 900 ml $21.000 · Vidrio ½ L $14.000 · Botellita ½ L $13.000.\nGuardala y pedí en la web — link en bio.';
{ const r = gen.hashtagsPass(HT995, { business: 'Posty.', caption: CAP995 }); ok('995 real: #ThePortraitCollection cae por HASHTAGS-NOMBRE-CRUZADO', r.ok === false && /HASHTAGS-NOMBRE-CRUZADO/.test(r.reason)); }
{ const r = gen.captionPasses(CAP995, { business: 'Posty.', hashtags: HT995 }); ok('995 real completo (cuerpo+hashtags) cae por captionPasses', r.ok === false && /HASHTAGS-NOMBRE-CRUZADO/.test(r.reason)); }
{ const r = gen.hashtagsPass(HT996, { business: 'Posty.', caption: CAP995 }); ok('996: #ThePortraitCoffeeCollection entero cae', r.ok === false && /HASHTAGS-NOMBRE-CRUZADO/.test(r.reason)); }
{ const r = gen.hashtagsPass('#ThePortraitCollection #Posty', { business: 'The Portrait Collection', caption: 'Our new portrait collection is here. Message us to book your session today.' }); ok('la marca propia «The Portrait Collection» en su cuenta pasa', r.ok === true); }
{ const r = gen.hashtagsPass('#Collection #TheCollection #Posty', { business: 'Posty.', caption: CAP995 }); ok('hashtags genéricos #Collection / #TheCollection pasan', r.ok === true); }
{ const r = gen.hashtagsPass(HT_VITA, { business: 'La Vita é Bella', caption: CAP_VITA }); ok('set real de La Vita (973) pasa', r.ok === true); }
{ const r = gen.captionPasses(CAP_VITA, { business: 'La Vita é Bella', hashtags: HT_VITA }); ok('973 real completo pasa captionPasses', r.ok === true); }
{ const r = gen.captionPasses(CAP_CASA_OK, { business: 'Posty.', hashtags: '#Posty #CommunityManager #InstagramContent' }); ok('990 real con hashtags sanos pasa', r.ok === true); }
{ const r = gen.hashtagsPass('#AceiteDeOliva #LaVitaEBella', { business: 'La Vita é Bella', caption: CAP_VITA }); ok('hashtags sin forma de marca ajena pasan', r.ok === true); }
{ const items = JSON.stringify(cs); ok('caption-style ítem ES 57 HASHTAGS-NOMBRE-CRUZADO presente', /57\./.test(items) && /HASHTAGS-NOMBRE-CRUZADO/.test(items) && /995/.test(items)); }
{ const items = JSON.stringify(cs); ok('caption-style ítem EN 51 HASHTAGS-NOMBRE-CRUZADO presente', /51\./.test(items) && (items.match(/HASHTAGS-NOMBRE-CRUZADO/g) || []).length >= 2); }
console.log(`\n${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
