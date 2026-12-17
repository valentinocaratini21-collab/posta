// test-lote-juli-v1562.js — HASHTAGS-DUPLICADOS (Juli, 2026-12-17)
// Ids reales 881/888/893/905 publicados y 928 programado hoy (cuenta
// 161 La Vita): el caption trae su bloque de hashtags pegado al final
// Y el campo hashtags trae otro set; al publicar, el scheduler une
// caption + hashtags y el posteo sale con 10 hashtags y repetidos.
// Ninguna puerta lo veía (928 pasaba captionPasses ok=true contra
// HEAD v1561). Fix: guarda en hashtagsPass (bloque de >=2 hashtags
// dentro del caption + campo poblado = rechazo) + caption-style
// ES ítem 45 / EN ítem 45.
const gen = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const real928 = 'Comprar es simple: elegís tus aceites en la web, cargás tus datos y tu provincia, y pagás con tarjeta por Mercado Pago.\nSin vueltas — link en bio.\n\n#AceiteDeOliva #LaVitaEBella #CompraOnline #ExtraVirgen #EnviosATodoElPais';
const campo928 = '#AceiteDeOliva #Sicilia #CocinaArgentina #ExtraVirgen #LaVitaEBella';
check('928 real rechazado por HASHTAGS-DUPLICADOS (hashtagsPass)', gen.hashtagsPass(campo928, { caption: real928, business: 'La Vita é Bella', category: 'otro' }).ok === false && gen.hashtagsPass(campo928, { caption: real928 }).reason.includes('HASHTAGS-DUPLICADOS'));
check('928 real rechazado vía captionPasses con hashtags', gen.captionPasses(real928, { business: 'La Vita é Bella', category: 'otro', hashtags: campo928 }).ok === false);
check('905 real (publicado así) rechazado', gen.hashtagsPass('#AceiteDeOliva #Sicilia #GastronomíaArgentina #CocinaSaludable #LaVitaÉBella', { caption: 'Dos caracteres, el mismo origen.\nEl intenso, con un toque picante, para carnes y pastas. El suave, delicado, para ensaladas y pescados.\nLos dos están en la web — link en bio.\n\n#AceiteDeOliva #ExtraVirgen #LaVitaEBella #Sicilia #CocinaCasera' }).ok === false);
check('control: 928 limpio (sin bloque en caption) pasa', gen.captionPasses('Comprar es simple: elegís tus aceites en la web, cargás tus datos y tu provincia, y pagás con tarjeta por Mercado Pago.\nSin vueltas — link en bio.', { business: 'La Vita é Bella', category: 'otro', hashtags: campo928 }).ok === true);
check('control: bloque en caption con campo vacío pasa (id 713)', gen.hashtagsPass('', { caption: real928 }).ok === true);
check('control: un hashtag suelto en prosa + campo pasa', gen.hashtagsPass('#Posty #CommunityManager', { caption: 'Esto es #Posty trabajando por vos todos los días, con tu producto real.\nSumate a la lista desde el link.' }).ok === true);
check('control: 919 Marian (campo solo) pasa', gen.hashtagsPass('#infoproductos #lanzamientos #mentora #emprendedoras #negociosdigitales', { caption: 'Este año me enseñó que los sueños también se cumplen a mi ritmo 💚\n\nCreé desde mi energía y acompañé a infoproductoras a lanzar sin agotarse, diversificando desde lo que ya dominan.\n\nGracias por estar y cuéntame en comentarios qué agradeces tú de este año ✨' }).ok === true);
check('EN mirror duplicado rechazado vía captionPassesEn', gen.captionPassesEn('Buying is simple: pick your oils on the web and pay by card.\nNo fuss — link in bio.\n\n#OliveOil #Sicily #ExtraVirgin', { hashtags: '#OliveOil #Sicily #Cooking' }).ok === false);
check('925 casa ES sigue pasando', gen.captionPasses('Así se llena tu mes. Un posteo por día, con tu producto real, sin que hagas nada. Posty estudia tu negocio, arma tu semana y postea por vos. Vos solo mirás cómo se llena.\n🚀 Arrancamos el 1° de febrero. Sumate a la lista desde el link.', { business: 'Posty.', category: 'profesionales', hashtags: '' }).ok === true);
check('927 casa EN sigue pasando', gen.captionPassesEn('This is how your month fills up. One post a day, with your real product, without you doing a thing. Posty studies your business, builds your week and posts for you. You just watch it fill up.\n🚀 We launch on February 1. Join the waitlist from the link.', { business: 'Posty', category: 'otro', hashtags: '' }).ok === true);
check('checklist ES ítem 45 presente', JSON.stringify(style).includes('HASHTAGS-DUPLICADOS'));
console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
