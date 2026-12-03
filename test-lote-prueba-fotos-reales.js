// test-lote-prueba-fotos-reales.js — LOTE PRUEBA-CON-FOTOS-REALES.
// La semana de prueba automática se arma con el material REAL del
// negocio: fotos de SU Instagram (no el póster repetido ×3 de la
// corrida de @hazlo.sports, 2026-12-03) y el mercado del contenido
// (hashtags) sigue a SU idioma detectado, no al país de la landing.
// La rama manual (línea a mano) arranca con sus posteos reales a la
// vista del operador en el cuerpo del caso del Conserje.
// Uso: node test-lote-prueba-fotos-reales.js

const fs = require('fs');
const path = require('path');
const demo = require('./demo');
const captions = require('./demo-captions');
const lineaMano = require('./linea-mano');

let ok = 0, mal = 0;
function check(nombre, cond, detalle) {
  if (cond) { ok++; console.log('  OK  ' + nombre); }
  else { mal++; console.log('  MAL ' + nombre + (detalle ? ' — ' + detalle : '')); }
}

const PIC = '/media/foto-perfil-del-negocio.jpg';
const FEED = ['/media/feed-1.jpg', '/media/feed-2.jpg', '/media/feed-3.jpg', '/media/feed-4.jpg'];

function specPrueba(extra) {
  return demo.buildDemoSpec(Object.assign({
    business: 'Cena Beauty Studio', category: 'belleza', country: 'US',
    tone: 'tu', photoPath: null, goal: '', accent: null, btn: null,
    count: 3, bioText: '', profilePicPath: PIC, extraPhotos: [],
    digest: null, lang: 'en', trialNoStock: true,
  }, extra || {}));
}

console.log('A · Perfil US con fotos reales de su Instagram → piezas con SUS fotos');
{
  const spec = specPrueba({ feedPhotos: FEED.slice() });
  const posts = spec.specPosts.slice(0, 3);
  check('la semana nace con 3 piezas', posts.length === 3, 'n=' + posts.length);
  const fotos = posts.map((p) => p.photo);
  check('las 3 fotos salen de SU feed', fotos.every((f) => FEED.includes(f)), JSON.stringify(fotos));
  check('ninguna foto se repite (nunca el mismo placeholder ×3)', new Set(fotos).size === 3, JSON.stringify(fotos));
  check('el origen queda declarado photo_source=feed', posts.every((p) => p.photo_source === 'feed'),
    JSON.stringify(posts.map((p) => p.photo_source)));
  check('ninguna pieza cae al póster de marca habiendo feed', !posts.some((p) => p.photo_source === 'brand-poster'));
}

console.log('B · CONTROL sobre el comportamiento anterior (sin feedPhotos): la firma de la corrida');
{
  const spec = specPrueba({});
  const posts = spec.specPosts.slice(0, 3);
  const fotos = posts.map((p) => p.photo);
  check('sin fotos del feed, las 3 piezas repiten la MISMA imagen (el defecto medido en vivo)',
    fotos.every((f) => f === PIC) && posts.every((p) => p.photo_source === 'brand-poster'),
    JSON.stringify(fotos));
}

console.log('C · Perfil AR → su mundo (fotos de su feed + hashtags de su mercado)');
{
  const spec = demo.buildDemoSpec({
    business: 'Peluquería Luna', category: 'belleza', country: 'AR',
    tone: 'vos', photoPath: null, goal: '', accent: null, btn: null,
    count: 3, bioText: '', profilePicPath: PIC, extraPhotos: [],
    digest: null, lang: 'es', trialNoStock: true, feedPhotos: FEED.slice(),
  });
  const posts = spec.specPosts.slice(0, 3);
  check('las piezas AR también salen de SU feed', posts.every((p) => p.photo_source === 'feed'),
    JSON.stringify(posts.map((p) => p.photo_source)));
  const tagsAR = String(captions.demoHashtags('belleza', 'AR', 'vos', 'es'));
  const tagsUS = String(captions.demoHashtags('belleza', 'US', 'tu', 'en'));
  check('el mercado AR trae su mundo (#bellezaargentina)', tagsAR.includes('#bellezaargentina'), tagsAR);
  check('el mercado US NO trae #pymesargentina', !tagsUS.includes('#pymesargentina') && !tagsUS.includes('#argentina'), tagsUS);
  const tagsOtroAR = String(captions.demoHashtags('otro', 'AR', 'vos', 'es'));
  const tagsOtroUS = String(captions.demoHashtags('otro', 'US', 'tu', 'en'));
  check('el pool genérico AR es exactamente el de la corrida (#pymesargentina #argentina)',
    tagsOtroAR.includes('#pymesargentina') && tagsOtroAR.includes('#argentina'), tagsOtroAR);
  check('ese mismo pool en mercado US no trae ni uno de los dos',
    !tagsOtroUS.includes('#pymesargentina') && !tagsOtroUS.includes('#argentina'), tagsOtroUS);
}

console.log('D · El mercado del contenido sale del negocio (trialMarketCountry)');
{
  const mc = demo.trialMarketCountry;
  check('negocio de Atlanta (inglés detectado de SUS captions) entrando por la landing ES → US',
    mc({ contentLang: 'en', source: 'detected', formCountry: 'AR' }) === 'US');
  check('negocio argentino (español detectado) entrando por la landing EN → AR',
    mc({ contentLang: 'es', source: 'detected', formCountry: 'US' }) === 'AR');
  check('negocio argentino por la landing ES → AR (su mundo, intacto)',
    mc({ contentLang: 'es', source: 'detected', formCountry: 'AR' }) === 'AR');
  check('español detectado con país hispano declarado (UY) → UY',
    mc({ contentLang: 'es', source: 'detected', formCountry: 'UY' }) === 'UY');
  check('idioma declarado por el dueño en el formulario (user) también manda: en → US',
    mc({ contentLang: 'en', source: 'user', formCountry: 'AR' }) === 'US');
  check('SIN detección (visitor-fallback) el país del formulario manda, como hasta hoy',
    mc({ contentLang: 'en', source: 'visitor-fallback', formCountry: 'AR' }) === 'AR'
    && mc({ contentLang: 'es', source: 'visitor-fallback', formCountry: 'US' }) === 'US');
  check('sin confirmar (unconfirmed) tampoco pisa el formulario',
    mc({ contentLang: 'es', source: 'unconfirmed', formCountry: 'US' }) === 'US');
}

console.log('E · Rama manual: el caso del Conserje arranca con su material real a la vista');
{
  const marca = { ig: 'cenabeautystudio', domain: '', cache_key: 'cenabeautystudio' };
  const payload = {
    category: 'belleza',
    digest: { producto_estrella: 'balayage', productos: [], servicios: [], feed: { bio: '' }, web: {} },
    posts: [{ armando: true }, { armando: true }, { armando: true }],
    feed_recents: [
      { img: 'https://cdn.example/1.jpg', type: 'image', shortcode: 'DRxA1b2C3', likes: 128 },
      { img: 'https://cdn.example/2.jpg', type: 'carousel', shortcode: 'DQwZ9y8X7', likes: 86 },
    ],
  };
  const detalle = lineaMano.detalleCaso(marca, payload);
  check('el caso lista sus posteos reales con link directo',
    detalle.includes('https://www.instagram.com/p/DRxA1b2C3/') && detalle.includes('https://www.instagram.com/p/DQwZ9y8X7/'), detalle);
  check('el caso declara que son su base de producción', detalle.includes('base de producción'), detalle);
  const detalleVacio = lineaMano.detalleCaso(marca, { category: 'belleza', digest: {}, posts: [{ armando: true }], feed_recents: [] });
  check('sin lectura usable, el caso lo dice honesto (nunca silencio)',
    detalleVacio.includes('sin posteos legibles'), detalleVacio);
}

console.log('F · Cableado en server.js (las dos rutas de la puerta + la importación)');
{
  const src = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const cuenta = (re) => (src.match(re) || []).length;
  check('la ruta clásica pasa feedPhotos al spec y a la generación',
    cuenta(/feedPhotos: feedPhotoPaths/g) >= 3, 'ocurrencias=' + cuenta(/feedPhotos: feedPhotoPaths/g));
  check('el mercado del negocio se computa en AMBAS rutas (clásica y stream)',
    cuenta(/demo\.trialMarketCountry\(/g) === 2, 'ocurrencias=' + cuenta(/demo\.trialMarketCountry\(/g));
  check('el contenido usa el país del negocio (effCountryBiz/BizS en specs y generación)',
    cuenta(/country: effCountryBiz[,}]/g) >= 3 && cuenta(/country: effCountryBizS[,}]/g) >= 3,
    'biz=' + cuenta(/country: effCountryBiz[,}]/g) + ' bizS=' + cuenta(/country: effCountryBizS[,}]/g));
  check('el país del PAYLOAD (riel de pago) sigue siendo el declarado: las 2 líneas RIEL no se tocaron',
    cuenta(/country: effCountry, \/\/ \(LOTE RIEL-POR-PAIS-DEL-NEGOCIO\) el país declarado/g) === 2,
    'ocurrencias=' + cuenta(/country: effCountry, \/\/ \(LOTE RIEL-POR-PAIS-DEL-NEGOCIO\) el país declarado/g));
  const iUses = src.indexOf('function trialPostUsesClientPhoto');
  const seg = src.slice(iUses, iUses + 700);
  check('la importación marca client_photo a las piezas con foto de SU feed',
    seg.includes("photo_source === 'feed'"), seg.slice(0, 200));
}

console.log(`\nRESULTADO: ${ok} OK · ${mal} MAL`);
process.exit(mal ? 1 : 0);
