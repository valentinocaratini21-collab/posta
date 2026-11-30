// test-lotecarruselflechas.js — LOTE CARRUSEL-FLECHAS (reporte Valentino 2/11 ~06:43)
// Tras v543 (gesto propio), deslizar en iOS a veces agarra y a veces no.
// Propuesta aprobada de Valentino: flechitas ‹ › de los dos lados; al
// tocarlas, pasa a la siguiente/anterior imagen.
//
// (SUPERSEDIDA · LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: el dueño
// corrigió de frente — textual: «En un carrousel, para pasar de un
// posteo al otro se tendria que deslizar, como en instagram, en vez de
// tener las flechitas» + refuerzo «tiene que funcionar perfecto. Igual
// a instagram lo bien que funciona al deslizar». Las flechitas SALEN de
// todos los carruseles .hf-d-track (tarjeta, capa, detalle, pantalla
// propia y héroe de Inicio) y de la tarjeta de revisión; la navegación
// es el scroll nativo con scroll-snap. Esta suite pasa a afirmar la
// verdad NUEVA: cero flechas en código, CSS y render de los
// constructores; el comportamiento vivo (swipe real con snap exacto)
// lo verifica test-lote-carrusel-deslizar.js.)
// Uso: node test-lotecarruselflechas.js [dir]  (dir = raíz del árbol; default: __dirname)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = process.argv[2] || __dirname;
let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ FALLO: ' + label + (extra !== undefined ? ' :: ' + String(extra).slice(0, 300) : '')); } };
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('— 1. Estáticas: las flechas salieron de los carruseles —');
ok(app.includes('LOTE CARRUSEL-CON-DESLIZAR'), 'marca del lote que supersede en app.js');
ok(css.includes('LOTE CARRUSEL-CON-DESLIZAR'), 'marca del lote que supersede en styles.css');
ok(!app.includes('data-hf-car-arrow'), 'sin botones data-hf-car-arrow en ningún constructor');
ok(!app.includes('hf-d-arrow'), 'sin clase hf-d-arrow en app.js');
ok(!app.includes('pzCarArrow'), 'sin maquinaria pzCarArrow* (Idx/Target/Hidden/Sync/Step ni handler)');
ok(!app.includes('carArrowsHTML'), 'sin carArrowsHTML en la tarjeta');
ok(!app.includes('data-carprev') && !app.includes('data-csprev') && !app.includes('car-arrow'), 'tarjeta de revisión sin sus flechitas');
ok(!css.includes('.hf-d-arrow') && !css.includes('.car-arrow'), 'styles.css sin reglas de flechas');

console.log('— 2. CSS: la forma nativa que las reemplaza —');
ok(/\.hf-d-track\{[^}]*scroll-snap-type:x mandatory/.test(css), 'snap mandatory en .hf-d-track');
ok(/\.hf-d-track\{[^}]*overflow-y:hidden/.test(css), 'overflow-y hidden: el track no es scroller vertical');
ok(!/\.hf-d-track\{[^}]*touch-action/.test(css), 'sin touch-action restrictivo (la desambiguación la hace el navegador)');
ok(css.includes('.hf-d-dots i.on'), 'puntitos con activo, como siempre');

console.log('— 3. Intacto: puntitos, syncs, server —');
ok(app.includes("closest('.hf-d-dots i')"), 'puntitos clicables intactos');
ok(app.includes("classList.contains('hf-d-track')") && app.includes("t.closest('.igmock')"), 'sync por scroll de la tarjeta intacto');
ok(!srv.includes('CARRUSEL-CON-DESLIZAR'), 'server.js sin tocar por el lote (solo BUILD_ID)');
ok(cnt(srv, 'catsMatch') === 3 && cnt(srv, 'week-redo') === 16 && cnt(srv, 'first_week') === 3 && cnt(srv, '/aprobar') === 20, 'censo server 3/16/3/20');
ok(cnt(app, 'pzGoBack') === 9 && cnt(app, 'pz-detalle-setup') === 1 && cnt(app, '/aprobar') === 2 && cnt(app, 'autofetch') === 0 && cnt(app, 'pcDayKeyShift') === 9, 'censo app 9/1/2/0/9');

console.log('— 4. VM: el marco real compone sin flechas —');
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); } }
  throw new Error('sin cierre: ' + name);
}
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const sandbox = {
  esc: escFn, pzIc: (n) => `<i data-ic="${n}"></i>`, pzVozStripHTML: () => '', track: () => {}, humanError: () => '',
  PROFILE: { ig_username: 'malvonba', ig_connected: true }, ME: { lang: 'es' }, HF_ASK_POSTS: {},
  HF_CUR_PROF: { username: 'malvonba', pic: '/media/es-6.jpg', location: 'Palermo, Buenos Aires', name: 'Malvón' }, console,
};
vm.createContext(sandbox);
vm.runInContext('var PZ_PREV_VIEW = null; const PZ_IG_MAS_CORTE = 150;', sandbox);
for (const n of ['HF_D_HEART', 'HF_D_COMMENT', 'HF_D_SHARE', 'HF_D_SAVE']) {
  const m = app.match(new RegExp('const ' + n + " = '(?:[^'\\\\]|\\\\.)*';"));
  vm.runInContext(m[0], sandbox);
}
for (const n of ['mv', 'pcParseDate', 'pcDayKeyShift', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzIgFechaTxt', 'pzHoyMarcoIGHTML', 'pzHoyCardHTML', 'pzCurProfGet']) {
  vm.runInContext(extractFn(app, n), sandbox);
}
{
  const pzHoyMarcoIGHTML = vm.runInContext('pzHoyMarcoIGHTML', sandbox);
  const p = { id: 88, status: 'scheduled', media_type: 'carousel', image_path: '/media/es-1.jpg', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), caption: 'Tres fotos', scheduled_at: new Date(Date.now() + 3600e3).toISOString() };
  const h = pzHoyMarcoIGHTML(p, { en: false, tz: 'America/Los_Angeles' });
  ok(h.includes('hf-d-track') && cnt(h, 'hf-d-slide') === 3, 'el marco compone el track con sus 3 láminas');
  ok(!h.includes('hf-d-arrow') && !h.includes('data-hf-car-arrow'), 'el marco NO trae flechitas');
  ok(h.includes('hf-d-dots') && h.includes('hf-d-count') && h.includes('1/3'), 'puntitos y contador 1/3 presentes');
  ok(h.includes('@640'), 'láminas en @640');
}
console.log(`\ntest-lotecarruselflechas: ${pass} ok · ${fail} mal`);
process.exit(fail ? 1 : 0);
