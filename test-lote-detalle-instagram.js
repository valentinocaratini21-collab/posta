#!/usr/bin/env node
/* LOTE DETALLE-INSTAGRAM (dueño 29/11 · opción 5 de los mocks «el
   posteo como se ve en Instagram», con su principio textual:
   «Primero ver como queda en el feed. Si queda bien, ahi voy al
   detalle de la publicacion. Porque si el posteo no queda bien
   visualmente en el feed, aunque el posteo este buenisimo, no me
   gusta»): el detalle del posteo (el héroe de pzHoyCardHTML) muestra
   el posteo DENTRO del marco completo de Instagram, tal cual se ve
   abierto en la app — encabezado con avatar y @ reales, media
   (foto / carrusel con puntos y contador / reel con su ícono de
   volumen), barra de acciones de Instagram, caption con @ en
   negrita y «… más» que expande, y la fecha en formato Instagram.
   VERDAD: programado sin NINGÚN número inventado (ni Me gusta ni
   comentarios) y con su fecha programada; publicado con números
   SOLO de post_metrics (p.likes / p.comments_count vía /api/posts).
   Las capas de Posty quedan debajo del marco, en el orden de v1400:
   editor en el lugar · píldora de la salida · tira de voz · fila
   compacta Editar/Frenar/Eliminar/Rehacer con sus handlers.
   §A estáticos · §B VM con las funciones reales · §C Chromium
   (interacciones reales + capturas) · §D boot real (versión, bundle
   y la fuente de los números por /api/posts).    (RE-PIN + ACTUALIZACIÓN · LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11:
   el carrusel del marco pierde las flechitas y el gesto casero por JS;
   se desliza nativo con snap. C2/C6 afirman la verdad nueva y los
   pins de sello van a v1433 / app.js?v=1014 / styles?v=20261433.)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');
const crypto = require('crypto');

const ROOT = __dirname;
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos y forma del marco —');
ok(SRV.includes("const BUILD_ID = '20261105-v1433'"), 'A1 · BUILD de server.js en v1433');
ok(APP.includes("const PZ_BUILD = '20261105-v1433'"), 'A2 · PZ_BUILD de app.js en v1433 (paridad)');
ok(IDX.includes('app.js?v=1014'), 'A3 · index ES sirve app.js?v=1014');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261408 en AMBOS index');
ok(APP.includes('function pzHoyMarcoIGHTML('), 'A5 · el marco vive en pzHoyMarcoIGHTML');
ok(APP.includes('function pzIgFechaTxt(') && APP.includes('function pzIgMasExpandir('), 'A6 · fecha Instagram y expansión del «… más» existen');
ok(APP.includes('const marcoIG') && APP.includes('marcoIG || (heroMedia'), 'A7 · el héroe usa el marco con caída al bloque de siempre');
ok(APP.includes("t.closest('.igmock') || t.closest('.pz-ig')") && APP.includes("dot.closest('.igmock') || dot.closest('.pz-ig')"), 'A8 · el sync de puntos/contador y el toque en puntos cubren el marco (.pz-ig)');
ok(CSS.includes('.pz-ig{') && CSS.includes('.pz-ig-head{') && CSS.includes('.pz-ig-bar{') && CSS.includes('.pz-ig-cap{') && CSS.includes('.pz-ig-when{') && CSS.includes('.pz-ig-mute{'), 'A9 · los estilos del marco viven en styles.css');
ok(APP.includes('HF_D_HEART') && APP.includes('pz-ig-likes'), 'A10 · la barra usa los SVG de la casa y la fila de Me gusta tiene su clase');

// ---------- §B: VM con las funciones reales ----------
console.log('\n— B. VM: el marco por estado, con las funciones reales —');
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('sin cierre: ' + name);
}
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const sandbox = {
  esc: escFn,
  pzIc: (n) => `<i data-ic="${n}"></i>`,
  pzVozStripHTML: (p) => '<section class="pz-voz" data-pz-voz-stub="' + (p && p.id) + '"></section>',
  pzCurProfGet: () => sandbox.__prof,
  PROFILE: { ig_username: 'malvonba', ig_connected: true },
  ME: { lang: 'es' },
  __prof: { username: 'malvonba', pic: '/media/ava-malvon.jpg', location: 'Palermo, Buenos Aires', name: 'Malvón' },
  console,
};
vm.createContext(sandbox);
vm.runInContext('const PZ_IG_MAS_CORTE = 150;', sandbox);
// Los SVG reales de la barra (las constantes de la casa, tal cual app.js).
for (const n of ['HF_D_HEART', 'HF_D_COMMENT', 'HF_D_SHARE', 'HF_D_SAVE']) {
  const m = APP.match(new RegExp('const ' + n + " = '(?:[^'\\\\]|\\\\.)*';"));
  if (!m) throw new Error('sin const ' + n);
  vm.runInContext(m[0], sandbox);
}
for (const n of ['mv', 'pcParseDate', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzIgFechaTxt', 'pzHoyMarcoIGHTML', 'pzHoyCardHTML']) {
  vm.runInContext(extractFn(APP, n), sandbox);
}
const pzHoyCardHTML = vm.runInContext('pzHoyCardHTML', sandbox);
const TZ = 'America/Argentina/Buenos_Aires';
const HERO = { hero: true, sinCuando: true, tz: TZ };
const CAP_LARGO = 'Esto es una semana de Malvón: el pan dulce de la casa, la torta de pera del domingo y el salón de siempre con la luz de la tarde entrando por la ventana grande de la esquina.';
const carrusel = (over) => Object.assign({
  id: 830, status: 'scheduled', approval: 'auto', media_type: 'carousel',
  image_path: '/media/semana-1.jpg',
  carousel_paths: JSON.stringify(['/media/semana-1.jpg', '/media/semana-2.jpg', '/media/semana-3.jpg']),
  caption: CAP_LARGO, hashtags: '#malvon #palermo', scheduled_at: '2026-11-30 22:00:00', redo_left: 2,
}, over);

// B1 · carrusel PROGRAMADO (mañana): marco completo, cero números, orden v1400
const hCar = pzHoyCardHTML(carrusel({}), Object.assign({ en: false }, HERO));
ok(hCar.includes('class="pz-ig"'), 'B1.1 · el héroe es el marco de Instagram (.pz-ig)');
ok(hCar.includes('pz-ig-head') && hCar.includes('src="/media/ava-malvon.jpg"') && hCar.includes('>malvonba<'), 'B1.2 · encabezado con el avatar y el @ reales de la cuenta');
ok(hCar.includes('Palermo, Buenos Aires'), 'B1.3 · la línea secundaria es la ubicación real del perfil');
ok(hCar.includes('hf-d-track') && hCar.includes('hf-d-count') && hCar.includes('1/3'), 'B1.4 · carrusel deslizable con su contador «1/3»');
ok((hCar.match(/hf-d-slide/g) || []).length === 3, 'B1.5 · el track trae los 3 slides');
ok(hCar.includes('hf-d-dots') && (hCar.match(/<i class=/g) || []).length >= 3, 'B1.6 · los puntos de Instagram están (3)');
ok(hCar.includes('M12 20.5C6.4') && hCar.includes('M12 4c4.7 0 8.2') && hCar.includes('M21 3.5 4 10.6') && hCar.includes('M6.8 3.8h10.4'), 'B1.7 · barra de acciones de Instagram completa (corazón · comentario · compartir · guardar, los SVG reales)');
ok(!hCar.includes('pz-ig-likes') && !hCar.includes('Me gusta') && !hCar.includes('comentario'), 'B1.8 · programado SIN números: ni fila de Me gusta ni conteo de comentarios');
ok(hCar.includes('data-pz-ig-more') && hCar.includes('… más') && hCar.includes('data-pz-ig-full hidden'), 'B1.9 · caption largo con «… más» y el texto completo plegado');
ok(hCar.includes('<b>malvonba</b>'), 'B1.10 · el caption abre con el @ en negrita, como Instagram');
ok(hCar.includes('pz-ig-when') && hCar.includes('30 de noviembre'), 'B1.11 · la fecha al pie es la PROGRAMADA, en formato Instagram («30 de noviembre»)');
ok(hCar.includes('data-pz-hoy-editbox') && hCar.includes('data-pz-voz-stub="830"') && hCar.includes('pz-hoy-acts-min'), 'B1.12 · debajo del marco: editor en el lugar, tira de voz y fila compacta');
ok(hCar.includes('data-pz-hoy-editar="830"') && hCar.includes('data-pz-hoy-frenar="830"') && hCar.includes('data-pz-hoy-eliminar="830"') && hCar.includes('data-pz-hoy-rehacer="830"'), 'B1.13 · Editar/Frenar/Eliminar/Rehacer con sus data-* de siempre');
ok(hCar.indexOf('class="pz-ig"') < hCar.indexOf('pz-hoy-sale-ok') && hCar.indexOf('pz-hoy-sale-ok') < hCar.indexOf('data-pz-voz-stub') && hCar.indexOf('data-pz-voz-stub') < hCar.indexOf('pz-hoy-acts-min'), 'B1.14 · orden de v1400: marco · píldora de mañana · voz · acciones');
ok(hCar.includes('Sale mañana · 19:00 ✓'), 'B1.15 · la píldora «Sale mañana» sigue en su lugar (solo cayó la de hoy, v1409)');

// B2 · foto PROGRAMADA hoy, caption corto
const hFoto = pzHoyCardHTML(carrusel({ id: 831, media_type: 'image', carousel_paths: '[]', caption: 'La torta de pera del domingo', hashtags: '', scheduled_at: '2026-11-29 22:00:00' }), Object.assign({ en: false }, HERO));
ok(hFoto.includes('class="pz-ig"') && hFoto.includes('pz-hoy-hero-img') && !hFoto.includes('hf-d-track'), 'B2.1 · foto programada: marco con la foto a ancho completo, sin track');
ok(!hFoto.includes('data-pz-ig-more') && hFoto.includes('La torta de pera del domingo'), 'B2.2 · caption corto entero, sin «… más»');
ok(hFoto.includes('29 de noviembre') && !hFoto.includes('pz-hoy-sale-ok') && !hFoto.includes('Sale hoy'), 'B2.3 · fecha de hoy en formato Instagram y SIN píldora verde (v1409 intacta)');
ok(!hFoto.includes('pz-ig-likes'), 'B2.4 · programada hoy tampoco muestra números');

// B3 · PUBLICADO con métricas reales
const hPub = pzHoyCardHTML(carrusel({ id: 827, status: 'published', media_type: 'image', carousel_paths: '[]', caption: 'Las dos notificaciones', hashtags: '', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: 128, comments_count: 6 }), Object.assign({ en: false }, HERO));
ok(hPub.includes('pz-ig-likes') && hPub.includes('128 Me gusta'), 'B3.1 · publicado con métricas: la fila dice «128 Me gusta» (el número real)');
ok(hPub.includes('pz-ig-comments') && hPub.includes('Ver los 6 comentarios'), 'B3.2 · y «Ver los 6 comentarios» (el conteo real)');
ok(hPub.includes('28 de noviembre'), 'B3.3 · la fecha es la de publicación real');
ok(hPub.includes('data-pz-hoy-cambiar="827"') && !hPub.includes('data-pz-hoy-editbox'), 'B3.4 · el publicado conserva su Editar al chat y no tiene editor en el lugar');

// B4 · PUBLICADO sin métricas (null) y con 0 real
const hPubSin = pzHoyCardHTML(carrusel({ id: 828, status: 'published', media_type: 'image', carousel_paths: '[]', caption: 'Sin métricas todavía', hashtags: '', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: null, comments_count: null }), Object.assign({ en: false }, HERO));
ok(hPubSin.includes('class="pz-ig"') && !hPubSin.includes('pz-ig-likes') && !hPubSin.includes('pz-ig-comments'), 'B4.1 · publicado SIN métricas: marco completo y ninguna fila de números');
const hPubCero = pzHoyCardHTML(carrusel({ id: 829, status: 'published', media_type: 'image', carousel_paths: '[]', caption: 'Cero real', hashtags: '', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: 0, comments_count: 0 }), Object.assign({ en: false }, HERO));
ok(!hPubCero.includes('pz-ig-likes') && !hPubCero.includes('pz-ig-comments'), 'B4.2 · con 0 real tampoco hay filas (la regla de hfDetailHTML)');

// B5 · espejo EN
const hEn = pzHoyCardHTML(carrusel({ id: 832, status: 'published', media_type: 'image', carousel_paths: '[]', caption: 'A week at Black Star Bakery, baked fresh every morning', hashtags: '', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: 128, comments_count: 6 }), Object.assign({ en: true }, HERO));
ok(hEn.includes('128 likes') && hEn.includes('View all 6 comments') && hEn.includes('November 28'), 'B5.1 · EN: «128 likes», «View all 6 comments», «November 28»');
const hEnCar = pzHoyCardHTML(carrusel({}), Object.assign({ en: true }, HERO));
ok(hEnCar.includes('… more') && hEnCar.includes('November 30'), 'B5.2 · EN programado: «… more» y su fecha «November 30», sin números', hEnCar.includes('pz-ig-likes') ? 'trajo likes' : '');

// B6 · REEL programado
const hReel = pzHoyCardHTML(carrusel({ id: 833, media_type: 'video', carousel_paths: '[]', image_path: '/media/reel.mp4', cover_path: '/media/reel-cover.jpg', caption: 'El reel de hoy', hashtags: '', scheduled_at: '2026-11-29 22:00:00' }), Object.assign({ en: false }, HERO));
ok(hReel.includes('pz-ig-mute') && hReel.includes('Audio original'), 'B6.1 · el reel lleva su presentación de Instagram: ícono de volumen y «Audio original»');
ok(hReel.includes('data-pz-video-vivo="hero"') && !hReel.includes('pz-hoy-hero-reel'), 'B6.2 · el video corre solo como siempre y la píldora «▶ Reel» de Posty sale del marco');
ok(!hReel.includes('Palermo, Buenos Aires'), 'B6.3 · en el reel la línea secundaria es el audio, no la ubicación (como Instagram)');

// B7 · sin perfil cargado: el marco no se cae
sandbox.__prof = null; sandbox.PROFILE = { ig_username: '', ig_connected: false };
const hSinProf = pzHoyCardHTML(carrusel({ id: 834, media_type: 'image', carousel_paths: '[]', caption: 'Sin perfil a mano', hashtags: '', scheduled_at: '2026-11-29 22:00:00' }), Object.assign({ en: false }, HERO));
ok(hSinProf.includes('class="pz-ig"') && hSinProf.includes('hf-d-ava-l') && hSinProf.includes('Sin perfil a mano'), 'B7.1 · sin perfil: avatar de letra, marco completo, caption sin @');
sandbox.__prof = { username: 'malvonba', pic: '/media/ava-malvon.jpg', location: 'Palermo, Buenos Aires', name: 'Malvón' }; sandbox.PROFILE = { ig_username: 'malvonba', ig_connected: true };

// B8 · la COMPACTA no se toca
const hComp = pzHoyCardHTML(carrusel({ id: 835, scheduled_at: '2026-11-29 22:00:00' }), { sinCuando: true, tz: TZ, en: false });
ok(!hComp.includes('class="pz-ig"') && hComp.includes('pz-hoy-thumb'), 'B8.1 · la compacta sigue como siempre (el marco es solo del detalle)');

// ---------- §D + §C: boot real y Chromium sobre el origen real ----------
const PORT = 35731;
const BASE = `http://127.0.0.1:${PORT}`;
const SECRET = 'lote-detalle-instagram-secret';
const QA_DIR = process.env.QA_DIR || path.join(__dirname, '..', 'qa-detalle-instagram');
function signSid(sid) { return sid + '.' + crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, ''); }

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-detalle-ig-'));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), ADMIN_TOKEN: 'boot-admin-di',
    SESSION_SECRET: SECRET,
    NODE_PATH: '/home/hatch/workspace/posta/node_modules',
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stdout.on('data', (d) => { srvLog += d; });
  child.stderr.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 700)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    console.log('\n— D. Boot real: versión, bundle y la fuente de los números —');
    ok(up, 'D0 · el servidor del lote levanta', srvLog.slice(-200));
    if (!up) { await kill(); console.log(`\nDETALLE-INSTAGRAM: ${pass} ok · ${fail} mal`); process.exit(1); }
    const ver = await (await fetch(`${BASE}/api/version`)).json().catch(() => ({}));
    ok(String(ver.build || ver.version || '').includes('v1433') || JSON.stringify(ver).includes('20261105-v1433'), 'D1 · /api/version sirve v1433', JSON.stringify(ver).slice(0, 120));
    const appSrv = await (await fetch(`${BASE}/app.js`)).text();
    ok(appSrv.includes('function pzHoyMarcoIGHTML(') && appSrv.includes('20261105-v1433'), 'D2 · el bundle servido trae el marco y el sello v1433');

    // Siembra: usuaria con sesión + un publicado con métricas reales
    // y un programado sin métricas (patrón de la casa, suite volver).
    const { DatabaseSync } = require('node:sqlite');
    const dbPath = path.join(tmpDir, 'posta.db');
    let pubId = 0, schId = 0;
    try {
      const db = new DatabaseSync(dbPath);
      db.prepare(`INSERT INTO users (id, email, password_hash) VALUES (1, 'detalle@example.com', 'x')`).run();
      db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (1, 'America/Argentina/Buenos_Aires')`).run();
      db.prepare(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)`)
        .run('detalle-sid-1', JSON.stringify({ cookie: { originalMaxAge: 7 * 24 * 3600 * 1000, httpOnly: true, path: '/' }, userId: 1 }), Date.now() + 7 * 24 * 3600 * 1000);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      pubId = ins({ user_id: 1, image_path: '/media/qa-pub.jpg', caption: 'Las dos notificaciones', status: 'published', media_type: 'image', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', approval: 'approved' });
      schId = ins({ user_id: 1, image_path: '/media/qa-1.jpg', caption: CAP_LARGO, hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/qa-1.jpg', '/media/qa-2.jpg', '/media/qa-3.jpg']), scheduled_at: '2026-11-30 22:00:00', approval: 'auto' });
      db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)').run(pubId, 900, 128, 6, 10, 2);
      db.close();
      ok(pubId > 0 && schId > 0, 'D3 · siembra: publicado con métricas + carrusel programado');
    } catch (e) { ok(false, 'D3 · siembra: publicado con métricas + carrusel programado', e && e.message); }
    const cookie = 'connect.sid=' + encodeURIComponent('s:' + signSid('detalle-sid-1'));
    const postsR = await fetch(`${BASE}/api/posts`, { headers: { Cookie: cookie } }).then((r) => r.json()).catch(() => null);
    const rows = (postsR && (postsR.posts || postsR.rows || postsR)) || [];
    const pubRow = Array.isArray(rows) ? rows.find((r) => Number(r.id) === pubId) : null;
    const schRow = Array.isArray(rows) ? rows.find((r) => Number(r.id) === schId) : null;
    ok(!!pubRow && Number(pubRow.likes) === 128 && Number(pubRow.comments_count) === 6, 'D4 · /api/posts trae likes=128 y comments_count=6 del publicado (post_metrics, la fuente del marco)', pubRow ? JSON.stringify({ likes: pubRow.likes, cc: pubRow.comments_count }) : 'sin fila');
    ok(!!schRow && (schRow.likes === null || schRow.likes === undefined) && (schRow.comments_count === null || schRow.comments_count === undefined), 'D5 · el programado llega SIN números (null): el marco no tiene nada que inventar');

    // ---------- §C: Chromium — interacciones reales sobre el héroe ----------
    console.log('\n— C. Chromium: «… más», carrusel y handlers del detalle —');
    const { chromium } = require('/home/hatch/workspace/posty-stores/tools/node_modules/playwright-core');
    // Fotos reales del repo para las capturas (cualquier .jpg de public/).
    let jpgBytes = null;
    try {
      const cands = [];
      const walk = (d, dep) => { if (dep > 3) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), dep + 1); else if (/\.jpe?g$/i.test(e.name)) cands.push(path.join(d, e.name)); } };
      walk(path.join(ROOT, 'public'), 0);
      const big = cands.map((f) => [f, fs.statSync(f).size]).filter(([, s]) => s > 20000).sort((a, b) => b[1] - a[1])[0];
      if (big) jpgBytes = fs.readFileSync(big[0]);
    } catch (e) {}
    ok(!!jpgBytes, 'C0 · foto real del repo para servir en las capturas');

    // Héroes rendidos con las funciones REALES (§B) y fotos del origen.
    const heroCar = pzHoyCardHTML(carrusel({ id: schId || 830, image_path: '/media/qa-1.jpg', carousel_paths: JSON.stringify(['/media/qa-1.jpg', '/media/qa-2.jpg', '/media/qa-3.jpg']) }), Object.assign({ en: false }, HERO));
    const heroPub = pzHoyCardHTML(carrusel({ id: pubId || 827, status: 'published', media_type: 'image', carousel_paths: '[]', image_path: '/media/qa-pub.jpg', caption: 'Las dos notificaciones', hashtags: '', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: 128, comments_count: 6 }), Object.assign({ en: false }, HERO));
    const sliceIG = APP.slice(APP.indexOf('const PZ_IG_MAS_CORTE'), APP.indexOf('function pzHoyCardHTML'));
    const sliceCar = APP.slice(APP.indexOf('// (FIX tarjeta rota 1/11 · carrusel) Puntitos y contador de la tarjeta'), APP.indexOf('// (LOTE CARRUSEL-CON-DESLIZAR'));
    ok(sliceIG.includes('pzIgMasExpandir') && sliceIG.includes("data-pz-ig-more"), 'C1 · slice del marco extraído (expansión del «… más»)');
    ok(!sliceCar.includes('pzCarArrow') && sliceCar.includes("addEventListener('scroll'"), 'C2 · slice del carrusel extraído (SIN flechas desde CARRUSEL-CON-DESLIZAR: puntos y sync por scroll)');
    const editSlice = extractFn(APP, 'pzHoyEditarAbrir') + '\n' + extractFn(APP, 'pzHoyEditarCerrar') + '\n' + extractFn(APP, 'pzHoyBind');
    const prelude = `
      window.__calls = [];
      window.__imgFb = function () {};
      window.esc = ${escFn.toString()};
      window.pzHoyTiraBind = function () {}; window.pzPostWowEmailBind = function () {};
      window.pzTrialAvisoBind = function () {}; window.pzWowConnectBind = function () {}; window.mnPlanBind = function () {};
      window.pcHold = function (id) { window.__calls.push(['frenar', String(id)]); };
      window.pzHoyEliminar = function (id) { window.__calls.push(['eliminar', String(id)]); };
      window.pzHoyRehacer = function (b) { window.__calls.push(['rehacer', String(b.getAttribute('data-pz-hoy-rehacer'))]); };
      window.pzHoyCambiar = function (id) { window.__calls.push(['cambiar', String(id)]); };
      window.pzHoyEditarGuardar = function () {};
      window.pzHoySetView = function () {}; window.pzHoyArmarHoy = function () {}; window.pzHoyAprobarUno = function () {};
    `;
    const browser = await chromium.launch({ args: ['--no-sandbox'] });
    try {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.route('**/media/**', (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpgBytes || Buffer.alloc(0) }));
      const htmlDoc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/styles.css"><style>body{margin:0;background:#f4f7fa;padding:10px}</style></head><body><div id="qa">${heroCar}${heroPub}</div><script>${prelude}</script><script>${sliceIG}</script><script>${sliceCar}</script><script>${editSlice}</script><script>pzHoyBind(document.getElementById('qa'));</script></body></html>`;
      await page.route('**/qa-detalle', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: htmlDoc }));
      await page.goto(`${BASE}/qa-detalle`, { waitUntil: 'networkidle' });
      const igCount = await page.locator('.pz-ig').count();
      ok(igCount === 2, 'C3 · los dos héroes se pintan como marcos de Instagram', 'count=' + igCount);
      const iconBox = await page.evaluate(() => { const s = document.querySelector('.pz-ig-bar svg'); if (!s) return null; const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
      ok(!!iconBox && iconBox[0] >= 20 && iconBox[0] <= 28 && iconBox[1] >= 20 && iconBox[1] <= 28, 'C3b · los íconos de la barra se pintan a 24px (ni gigantes ni invisibles)', JSON.stringify(iconBox));
      // «… más»: el caption completo nace plegado y se expande al tocar.
      const antes = await page.evaluate(() => {
        const full = document.querySelector('[data-pz-ig-full]');
        const corto = document.querySelector('[data-pz-ig-short]');
        return { fullHidden: !full || full.hidden, cortoVisible: !!corto && !corto.hidden };
      });
      ok(antes.fullHidden && antes.cortoVisible, 'C4 · el caption largo nace plegado tras el «… más»');
      await page.click('[data-pz-ig-more]');
      const despues = await page.evaluate(() => {
        const full = document.querySelector('[data-pz-ig-full]');
        const corto = document.querySelector('[data-pz-ig-short]');
        return { fullVisible: !!full && !full.hidden, cortoHidden: !!corto && corto.hidden, texto: full ? full.textContent : '' };
      });
      ok(despues.fullVisible && despues.cortoHidden && despues.texto.includes('ventana grande de la esquina'), 'C5 · tocar «… más» expande el caption entero');
      // Carrusel: se DESLIZA (scroll nativo) y el contador/puntos acompañan.
      // (CARRUSEL-CON-DESLIZAR v1433: la flecha que esta suite tocaba ya no existe.)
      const cAntes = await page.evaluate(() => document.querySelector('.pz-ig .hf-d-count').textContent);
      await page.evaluate(() => { const t = document.querySelector('.pz-ig .hf-d-track'); t.scrollTo({ left: t.clientWidth, behavior: 'smooth' }); });
      let cDespues = '', dotOn = -1;
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 150));
        cDespues = await page.evaluate(() => document.querySelector('.pz-ig .hf-d-count').textContent);
        if (cDespues === '2/3') break;
      }
      dotOn = await page.evaluate(() => { const ds = document.querySelectorAll('.pz-ig .hf-d-dots i'); let k = -1; ds.forEach((d, j) => { if (d.classList.contains('on')) k = j; }); return k; });
      ok(cAntes === '1/3' && cDespues === '2/3' && dotOn === 1, 'C6 · deslizar el carrusel avanza: contador «2/3» y el segundo punto activo', `antes=${cAntes} despues=${cDespues} punto=${dotOn}`);
      // Handlers del detalle, con el marco en su lugar.
      await page.click(`[data-pz-hoy-editar="${schId || 830}"]`);
      const ed = await page.evaluate((id) => {
        const card = document.querySelector(`article[data-post-id="${id}"]`);
        const box = card.querySelector('[data-pz-hoy-editbox]');
        const cap = card.querySelector('.pz-hoy-hero-caption');
        return { boxOpen: !!box && !box.hidden, capHidden: !!cap && cap.style.display === 'none' };
      }, String(schId || 830));
      ok(ed.boxOpen && ed.capHidden, 'C7 · Editar abre el editor en el lugar y oculta el caption del marco');
      await page.click(`[data-pz-hoy-edit-cancel="${schId || 830}"]`);
      await page.click(`[data-pz-hoy-frenar="${schId || 830}"]`);
      await page.click(`[data-pz-hoy-rehacer="${schId || 830}"]`);
      const calls = await page.evaluate(() => window.__calls);
      ok(calls.some((c) => c[0] === 'frenar' && c[1] === String(schId || 830)) && calls.some((c) => c[0] === 'rehacer' && c[1] === String(schId || 830)), 'C8 · Frenar y Rehacer disparan sus handlers de siempre (pcHold / pzHoyRehacer)', JSON.stringify(calls));
      // Capturas QA (teléfono): el detalle programado y el publicado.
      try {
        fs.mkdirSync(QA_DIR, { recursive: true });
        const elCar = page.locator('article.pz-hoy-hero').first();
        await elCar.scrollIntoViewIfNeeded();
        await elCar.screenshot({ path: path.join(QA_DIR, 'detalle-programado-carrusel.png') });
        const elPub = page.locator('article.pz-hoy-hero').nth(1);
        await elPub.scrollIntoViewIfNeeded();
        await elPub.screenshot({ path: path.join(QA_DIR, 'detalle-publicado-metricas.png') });
        ok(fs.existsSync(path.join(QA_DIR, 'detalle-programado-carrusel.png')) && fs.existsSync(path.join(QA_DIR, 'detalle-publicado-metricas.png')), 'C9 · capturas QA guardadas en ' + QA_DIR);
      } catch (e) { ok(false, 'C9 · capturas QA', e && e.message); }
    } finally {
      await browser.close();
    }
  } catch (e) {
    ok(false, 'boot/Chromium sin excepciones', (e && e.stack || e) && String(e.stack || e).slice(0, 300));
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nDETALLE-INSTAGRAM: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})();
