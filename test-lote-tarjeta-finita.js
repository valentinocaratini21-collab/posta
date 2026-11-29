'use strict';
// test-lote-tarjeta-finita.js — TARJETA-FINITA (29/11): la tarjeta del día
// publicado en la tira de Inicio (pzHoyTiraDetalleHTML) era pesada: píldora
// verde «Publicado» + línea «Salió hoy 19:01» + botón «Impulsar» grande.
// Orden del dueño con captura del posteo 827: «saquemos el "publicado" y el
// "salió 19:01", dejemos el "impulsar" y hagamos todo eso más finito».
// El lote: SOLO el estado publicado-real de esa tarjeta pasa a una fila
// finita (miniatura + título + Impulsar compacto .pz-hoy-imp-mini, tarjeta
// con clase .pub-finita y CSS de fila baja en styles.css). El botón conserva
// EXACTO su cableado (data-pz-boost-post → pzHoyTiraBindDetalle →
// pzBoostOpenById). Programado, borrador, publicado-no-real y archivado
// conservan píldora, fecha y forma. Las funciones de fecha
// (pzHoyCuandoCorto/pzHoyCuandoPub) NO se tocan: siguen alimentando la
// compacta de Hoy y el detalle; lo que sale es su USO en esta tarjeta.
// Uso: node test-lote-tarjeta-finita.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TREE = __dirname;
let ok = 0, bad = 0;
const t = (cond, name, extra) => { if (cond) { ok++; } else { bad++; console.log('✗', name + (extra ? ' :: ' + String(extra).slice(0, 400) : '')); } };
const cnt = (s, sub) => (sub ? s.split(sub).length - 1 : 0);

const srv = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
const app = fs.readFileSync(path.join(TREE, 'public/app.js'), 'utf8');
const css = fs.readFileSync(path.join(TREE, 'public/styles.css'), 'utf8');
const idxES = fs.readFileSync(path.join(TREE, 'public/index.html'), 'utf8');
const idxEN = fs.readFileSync(path.join(TREE, 'public/en/index.html'), 'utf8');

function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0, j = src.indexOf('{', i);
  if (j === -1) return '';
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  return '';
}

// ---------- 1. Sellos del lote ----------
t(srv.includes("const BUILD_ID = '20261105-v1403';"), 'server: BUILD v1403');
t(cnt(srv, '20261105-v1403') === 1, 'server: BUILD v1403 ×1');
t(app.includes("const PZ_BUILD = '20261105-v1403';"), 'app: PZ_BUILD v1403 en paridad');
t(cnt(app, '20261105-v1403') === 1, 'app: PZ_BUILD v1403 ×1');
t(!app.includes('20261105-v1402') && !srv.includes('20261105-v1402'), 'sin restos de v1402');
t(idxES.includes('/app.js?v=989'), 'index ES: app.js?v=989');
t(cnt(idxES, 'app.js?v=989') === 1, 'index ES: app.js?v=989 ×1');
t(idxES.includes('/styles.css?v=20261403'), 'index ES: styles?v=20261403');
t(idxEN.includes('/styles.css?v=20261403'), 'index EN: styles?v=20261403 (mismo valor)');
t(!idxES.includes('20261402') && !idxEN.includes('20261402'), 'sin restos de styles 20261402');

// ---------- 2. Estáticos: el cambio y su alcance ----------
t(cnt(app, 'function pzHoyTiraDetalleHTML(') === 1, 'M78: pzHoyTiraDetalleHTML definida ×1');
t(app.includes('const esPubReal = (st === \'published\' && pzIsPubReal(p));'), '[FIX] esPubReal: la fila finita es solo del publicado real');
t(app.includes("const pill = esPubReal ? ''"), '[FIX] la píldora del publicado real sale (pill vacío)');
t(app.includes("esPubReal ? '' : `<small>${esc(cuando || '')}</small>`"), '[FIX] la línea «Salió…» del publicado real sale; los demás estados la conservan');
t(app.includes("pz-hoy-tira-detalle${esPubReal ? ' pub-finita' : ''}"), '[FIX] la tarjeta del publicado real lleva .pub-finita');
t(app.includes('btn btn-primary btn-sm pz-hoy-imp-mini" data-pz-boost-post='), '[FIX] Impulsar compacto con el MISMO data-pz-boost-post');
t(cnt(app, 'data-pz-boost-post') >= 2, 'el contrato data-pz-boost-post sigue (render + bind)');
t(app.includes("cont.querySelectorAll('[data-pz-boost-post]')"), 'bind intacto: pzHoyTiraBindDetalle sigue cableando [data-pz-boost-post]');
t(app.includes('function pzBoostOpenById('), 'M78: pzBoostOpenById existe (destino del botón)');
t(app.includes('function pzHoyCuandoPub(') && app.includes('function pzHoyCuandoCorto('), 'las funciones de fecha NO se tocan (otros usos vivos)');
// CSS de la fila finita
t(css.includes('.pz-hoy-tira-detalle.pub-finita{padding:6px 10px}'), '[FIX] CSS: .pub-finita baja el padding');
t(css.includes('.pz-hoy-tira-detalle.pub-finita img{width:40px;height:40px'), '[FIX] CSS: .pub-finita miniatura 40px');
t(css.includes('.pz-hoy-tira-detalle .pz-hoy-imp-mini{padding:8px 16px;font-size:13.5px}'), '[FIX] CSS: Impulsar compacto');
t(css.includes('#inicioView .pz-hoy-tira-detalle .pz-hoy-imp-mini{box-shadow:'), '[FIX] CSS: sin la sombra grande del glass en Inicio');
t(css.includes('.pz-hoy-tira-detalle{display:flex;gap:12px'), 'CSS: la forma base de los demás estados intacta');

// ---------- 3. VM: la tarjeta en cada estado ----------
const TZ = 'America/New_York';
const RealDate = Date;
const FIXED = Date.parse('2026-11-29T00:40:00Z'); // 28/11 19:40 EST
const clock = { now: FIXED };
class FixedDate extends RealDate {
  constructor(...a) { super(...(a.length ? a : [clock.now])); }
  static now() { return clock.now; }
}
const tiraSrc = ['pzIsPubReal', 'pcParseDate', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyCuandoPub', 'pzHoyCuandoCorto', 'pzHoyPillSalida', 'pzHoyTiraDetalleHTML'].map((n) => extractFn(app, n)).join('\n');
t(tiraSrc.includes('function pzHoyTiraDetalleHTML('), 'VM: pzHoyTiraDetalleHTML extraída');
const ctx = {
  Date: FixedDate, ME: { lang: 'es' }, pcTz: () => TZ,
  esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  mv: (s) => String(s || ''),
  pzIc: (n) => '[' + n + ']',
  pzHoyCuentaSaleTxt: () => '',
};
vm.createContext(ctx);
vm.runInContext(tiraSrc + '\nthis.__t = { pzHoyTiraDetalleHTML };', ctx);
const detalle = ctx.__t.pzHoyTiraDetalleHTML;

// Publicado REAL de hoy (como el 827: video, salió 19:01, vivo en IG).
const pPub = { id: 827, status: 'published', media_type: 'video', scheduled_at: '2026-11-29T00:00:00.000Z', published_at: '2026-11-29 00:01:35', ig_permalink: 'https://www.instagram.com/reel/DgTfm3jMZix/', ig_media_id: '18164190202453509', ig_state: 'live', caption: 'Tu día con Posty se ve así 📲\n\nPosty se encargó de todo.', image_path: '/media/film.mp4', cover_path: '/media/cover.jpg' };
const diaPub = { esHoy: true, esManana: false, esPasado: false, revelado: true, idx: 5, key: '2026-11-28', post: pPub };
let h = detalle(diaPub, { en: false, tz: TZ });
t(h.includes('pub-finita'), '[FIX] publicado ES: tarjeta .pub-finita', h.slice(0, 300));
t(!h.includes('pz-hoy-hoy-pill'), '[FIX] publicado ES: sin píldora «Publicado»', h.slice(0, 300));
t(!h.includes('Publicado'), '[FIX] publicado ES: la palabra «Publicado» no aparece', h.slice(0, 300));
t(!h.includes('Salió'), '[FIX] publicado ES: sin línea «Salió hoy…»', h.slice(0, 300));
t(h.includes('<small>') === false, '[FIX] publicado ES: sin <small> de fecha', h.slice(0, 300));
t(h.includes('Tu día con Posty se ve así'), 'publicado ES: el título (1ª línea del caption) queda', h.slice(0, 300));
t(h.includes('data-pz-boost-post="827"') && h.includes('pz-hoy-imp-mini') && h.includes('Impulsar'), '[FIX] publicado ES: Impulsar compacto con su id', h.slice(0, 300));
t(h.includes('data-pz-hoy-detalle="827"'), 'publicado ES: la tarjeta sigue abriendo su detalle', h.slice(0, 300));
// EN espejo
ctx.ME.lang = 'en';
h = detalle(diaPub, { en: true, tz: TZ });
t(h.includes('pub-finita') && !h.includes('Published') && !h.includes('Posted'), '[FIX] publicado EN: finita, sin «Published» ni «Posted…»', h.slice(0, 300));
t(h.includes('data-pz-boost-post="827"') && h.includes('Boost'), '[FIX] publicado EN: «Boost» compacto con su id', h.slice(0, 300));
ctx.ME.lang = 'es';
// Publicado ARCHIVADO: conserva su estado honesto (y también va finito, sin píldora ni fecha).
const pArch = { ...pPub, id: 610, ig_state: 'archived_ext' };
h = detalle({ ...diaPub, post: pArch }, { en: false, tz: TZ });
t(h.includes('No disponible en Instagram mientras esté archivado') && !h.includes('data-pz-boost-post'), 'archivado: estado honesto, sin Impulsar (como antes)', h.slice(0, 300));
t(!h.includes('pz-hoy-hoy-pill') && !h.includes('Salió'), 'archivado: también finito (sin píldora ni «Salió»)', h.slice(0, 300));
// Publicado que ES el recomendado de la sección: sin botón acá (v858 intacto).
ctx.PZ_HOY_MEJOR = { post_id: 827, likes: 10, comments: 2, saved: 1 };
h = detalle(diaPub, { en: false, tz: TZ });
t(!h.includes('data-pz-boost-post'), 'recomendado: el detalle NO duplica el Impulsar (v858)', h.slice(0, 300));
delete ctx.PZ_HOY_MEJOR;
// Programado pendiente: NADA cambia (píldora de salida + fecha + sin Impulsar).
const pSched = { id: 830, status: 'scheduled', approval: 'pending', media_type: 'image', scheduled_at: '2026-11-30T00:00:00.000Z', published_at: null, ig_state: 'live', caption: 'Una semana de Malvón.', image_path: '/media/slide1.jpg' };
h = detalle({ esHoy: false, esManana: true, esPasado: false, revelado: true, idx: 6, key: '2026-11-29', post: pSched }, { en: false, tz: TZ });
t(!h.includes('pub-finita'), 'programado: sin .pub-finita', h.slice(0, 300));
t(h.includes('pz-hoy-hoy-pill') && h.includes('Se postea'), 'programado: su píldora de salida queda', h.slice(0, 300));
t(h.includes('<small>'), 'programado: su línea de fecha queda', h.slice(0, 300));
t(!h.includes('data-pz-boost-post'), 'programado: sin Impulsar (como antes)', h.slice(0, 300));
// Borrador: NADA cambia.
const pDraft = { id: 831, status: 'draft', media_type: 'image', scheduled_at: '2026-11-30T00:00:00.000Z', caption: 'Borrador de prueba.', image_path: '/media/draft.jpg' };
h = detalle({ esHoy: false, esManana: true, esPasado: false, revelado: true, idx: 6, key: '2026-11-29', post: pDraft }, { en: false, tz: TZ });
t(!h.includes('pub-finita') && h.includes('Borrador · para revisar'), 'borrador: su píldora queda, sin .pub-finita', h.slice(0, 300));
// Publicado NO real (demo): cae al camino de siempre, con su «cuando».
const pDemo = { ...pPub, id: 900, ig_media_id: 'demo_123', ig_permalink: '' };
h = detalle({ ...diaPub, post: pDemo }, { en: false, tz: TZ });
t(!h.includes('pub-finita'), 'publicado no-real (demo): sin .pub-finita, camino de siempre', h.slice(0, 300));

console.log(`\nTARJETA-FINITA: ${ok} ok / ${bad} mal`);
process.exit(bad ? 1 : 0);
