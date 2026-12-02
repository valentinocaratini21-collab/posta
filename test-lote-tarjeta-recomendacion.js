'use strict';
/* test-lote-tarjeta-recomendacion.js — LOTE TARJETA-RECOMENDACION (29/11).
 * Decisión del dueño sobre la tarjeta finita de la tira de Inicio
 * (pzHoyTiraDetalleHTML, v1403): «en vez de poner el caption, conviene
 * poner "Recomendación de Posty", como que recomendamos impulsar ese
 * posteo» — con la condición de bamboo que él aprobó: la etiqueta solo
 * donde la recomendación es VERDADERA. La regla acordada de medición:
 *  · candidatos: publicados en los últimos 7 días con ≥48 h de vida;
 *  · puntaje: lo que un impulso amplifica — alcance potenciado por la
 *    tasa de guardados+compartidos sobre alcance (= reach + saved +
 *    shares); los likes NO puntúan;
 *  · destaque: el ganador supera el promedio de la propia cuenta
 *    (medidos de 30 días) por ≥1,5×; si no, NO hay recomendado;
 *  · UNA sola fuente: elegirMejorPosteoSemana alimenta el endpoint
 *    /api/estrategia/mejor-posteo (Inicio + carta + tab Ads) y el
 *    picker de elegibles — el mismo post_id en todas las superficies.
 * Y el gate v858 se invierte a propósito: la tarjeta del recomendado
 * MUESTRA su botón con la etiqueta (es la superficie de la
 * recomendación); la vieja sección de Inicio ya no se rinde, así que
 * en la pantalla no queda ningún bloque grande duplicado.
 *
 * §A estáticos · §B la función pura en VM (regla completa con reloj
 * fijo) · §C la tarjeta real en VM (etiqueta/botón/título) · §D boot
 * aislado con siembra relativa a «ahora» (endpoint + elegibles: la
 * misma elección en las dos superficies del servidor).
 * En la base prístina v1405 los casos [FIX] fallan.
 * Uso: node test-lote-tarjeta-recomendacion.js — sale 0 si todo pasa.
 *   TR_TREE=<dir>  árbol a probar (por defecto, este directorio)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');

const TREE = path.resolve(process.env.TR_TREE || __dirname);
const SRV = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
const CHUNK = fs.readFileSync(path.join(TREE, 'public', 'chunk-analisis.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

let okN = 0, badN = 0;
const t = (cond, name, extra) => {
  if (cond) { okN++; console.log('ok  -', name); }
  else { badN++; console.log('✗', name, extra ? String(extra).slice(0, 300) : ''); }
};
const count = (s, sub) => (s.split(sub).length - 1);
function extraer(src, nombre) {
  let i = src.indexOf('function ' + nombre + '(');
  if (i < 0) return null;
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  if (j < 0) return null;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  return null;
}
const bloque = (src, desde, hasta) => {
  const i0 = src.indexOf(desde); if (i0 < 0) return '';
  const i1 = src.indexOf(hasta, i0 + desde.length);
  return src.slice(i0, i1 > i0 ? i1 : i0 + 6000);
};

// ---------- §A: estáticos ----------
console.log('— §A: estáticos');
t(SRV.includes("const BUILD_ID = '20261105-v1406'"), '§A: BUILD_ID v1406 en server.js');
t(APP.includes("const PZ_BUILD = '20261105-v1406'"), '§A: PZ_BUILD v1406 en paridad en app.js');
t(INDEX.includes('/app.js?v=990'), '§A [FIX]: index ES sirve app.js?v=990');
// La regla en el servidor.
t(SRV.includes('const REC_DESTAQUE = 1.5;'), '§A [FIX]: factor de destaque 1,5 presente');
t(SRV.includes('Number(r.reach || 0) + Number(r.saved || 0) + Number(r.shares || 0)'),
  '§A [FIX]: el puntaje es reach + saved + shares (los likes no puntúan)');
{
  const ep = bloque(SRV, "app.get('/api/estrategia/mejor-posteo'", "app.get('/api/ads/config'");
  t(ep.includes('COALESCE(m.shares,0) AS shares'), '§A [FIX]: mejor-posteo lee shares de post_metrics');
  t(!ep.includes('p.week_key = ?'), '§A [FIX]: mejor-posteo ya no filtra por week_key (ventana rodante)');
  t(ep.includes("datetime('now', '-30 days')"), '§A [FIX]: mejor-posteo trae la ventana de 30 días del promedio');
  t(ep.includes('shares: Number(mejor.shares || 0)'), '§A [FIX]: la respuesta del endpoint lleva shares');
  t(ep.includes('elegirMejorPosteoSemana(filtrarPosteosVivos(rows, vivo))'),
    '§A: el recomendado sigue saliendo solo de lo vivo en el feed (v867)');
}
{
  const el = bloque(SRV, "app.get('/api/ads/billetera/elegibles'", "app.get('/api/ads/billetera/buscar'");
  t(el.includes('COALESCE(m.shares,0) AS shares'), '§A [FIX]: elegibles lee shares (misma regla, mismo puntaje)');
  t(el.includes('const mejor = elegirMejorPosteoSemana(rows);'), '§A [FIX]: elegibles elige con la regla única, sin pre-filtro week_key');
  t(!el.includes('elegirMejorPosteoSemana(rows.filter'), '§A [FIX]: elegibles ya no pre-filtra por week_key');
}
// La tarjeta.
t(APP.includes("'Posty recomienda impulsar este posteo'"), '§A [FIX]: etiqueta ES «Posty recomienda impulsar este posteo» en app.js (copy COPY-IMPULSAR v1480)');
t(APP.includes("'Posty recommends boosting this post'"), '§A [FIX]: etiqueta EN "Posty recommends boosting this post" en app.js (copy COPY-IMPULSAR v1480)');
t(APP.includes('Number(PZ_HOY_MEJOR.shares || 0)'), '§A [FIX]: la vara de dato real de la tarjeta suma shares');
{
  const fn = extraer(APP, 'pzHoyTiraDetalleHTML') || '';
  t(fn.includes("const imp = (st === 'published' && !archivadoIg)"), '§A [FIX]: el gate v858 se invirtió — el recomendado conserva su botón');
  t(!fn.includes('!esRecomendado && !archivadoIg'), '§A [FIX]: fuera el !esRecomendado del gate del botón');
  t(fn.includes('const titulo = esRecomendado ?'), '§A [FIX]: el título de la tarjeta sale de esRecomendado');
}
// La carta del tab Ads dice la verdad de la regla nueva.
t(count(CHUNK, 'Fue el posteo que más rindió esta semana: ') === 2 && count(CHUNK, 'Fue el posteo que más rindió esta semana.') === 2 && !CHUNK.includes('más interacción esta semana'),
  '§A [FIX]: la carta ya no afirma «más interacción» (la regla no elige por interacción): dice «más rindió» en sus 2 superficies');
t(CHUNK.includes("Number(m.shares || 0) + ' compartidos'"), '§A [FIX]: los números de la carta incluyen compartidos');

// ---------- §B: la regla pura (VM, reloj fijo) ----------
console.log('— §B: elegirMejorPosteoSemana en VM');
const AHORA = Date.parse('2026-11-29T15:00:00.000Z');
const hace = (dias, horas) => new Date(AHORA - dias * 86400 * 1000 - (horas || 0) * 3600 * 1000).toISOString();
const fila = (id, dias, m, horas) => ({ id, published_at: hace(dias, horas), reach: m.reach || 0, likes: m.likes || 0, comments: m.comments || 0, saved: m.saved || 0, shares: m.shares || 0 });
let elegir = null;
{
  const srcFn = extraer(SRV, 'elegirMejorPosteoSemana');
  const ctx = vm.createContext({ console });
  vm.runInContext('const REC_DESTAQUE = 1.5;\n' + srcFn, ctx);
  elegir = ctx.elegirMejorPosteoSemana || null;
}
t(typeof elegir === 'function', '§B: la función se extrae y evalúa');
if (elegir) {
  // B1: el destacado gana (base ~200, candidato de 3 días ~1000).
  const b1 = elegir([
    fila(11, 12, { reach: 200, likes: 10, comments: 2, saved: 8, shares: 2 }),
    fila(12, 15, { reach: 180, likes: 9, comments: 1, saved: 6, shares: 4 }),
    fila(13, 20, { reach: 220, likes: 12, comments: 3, saved: 10, shares: 0 }),
    fila(14, 3, { reach: 900, likes: 30, comments: 6, saved: 80, shares: 20 }),
  ], AHORA);
  t(b1 && b1.id === 14, '§B [FIX]: destaca el de 3 días con alcance+guardados+compartidos muy sobre el promedio', b1 && b1.id);
  // B2: los likes solos NO ganan: A (5000 likes, score 100) pierde con B (score 800).
  const b2 = elegir([
    fila(21, 10, { reach: 300, likes: 40, saved: 10 }),
    fila(22, 15, { reach: 300, likes: 35, saved: 10 }),
    fila(23, 20, { reach: 300, likes: 38, saved: 10 }),
    fila(24, 3, { reach: 100, likes: 5000, comments: 300, saved: 0, shares: 0 }),
    fila(25, 4, { reach: 700, likes: 20, saved: 60, shares: 40 }),
  ], AHORA);
  t(b2 && b2.id === 25, '§B [FIX]: gana el de alcance+guardados+compartidos, no el de 5000 likes', b2 && b2.id);
  // B3: el posteo de hoy (2 h) jamás es candidato ni contamina el promedio.
  const b3 = elegir([
    fila(31, 10, { reach: 95, likes: 5, saved: 5 }),
    fila(32, 15, { reach: 95, likes: 5, saved: 5 }),
    fila(33, 20, { reach: 95, likes: 5, saved: 5 }),
    fila(34, 3, { reach: 130, likes: 8, saved: 10 }),
    fila(35, 0, { reach: 1, likes: 1 }, 2),
  ], AHORA);
  t(b3 === null, '§B [FIX]: posteo de 2 h fuera (ni candidato ni promedio): el de 140 no llega al destaque real', String(b3 && b3.id));
  const b3b = elegir([
    fila(31, 10, { reach: 95, likes: 5, saved: 5 }),
    fila(32, 15, { reach: 95, likes: 5, saved: 5 }),
    fila(33, 20, { reach: 95, likes: 5, saved: 5 }),
    fila(36, 0, { reach: 9000, likes: 900, saved: 800, shares: 200 }, 5),
  ], AHORA);
  t(b3b === null, '§B [FIX]: ni con números enormes se recomienda un posteo de 5 h', String(b3b && b3b.id));
  // B4: nadie destaca → no hay recomendado.
  const b4 = elegir([
    fila(41, 10, { reach: 100, likes: 6, saved: 5 }),
    fila(42, 12, { reach: 110, likes: 7, saved: 5 }),
    fila(43, 3, { reach: 105, likes: 6, saved: 8 }),
    fila(44, 5, { reach: 98, likes: 5, saved: 4 }),
  ], AHORA);
  t(b4 === null, '§B [FIX]: semana pareja → sin recomendado (la etiqueta no aparece en ningún lado)');
  // B5: sin promedio (menos de 3 medidos) no hay recomendado, ni con un gigante.
  const b5 = elegir([
    fila(51, 10, { reach: 100, likes: 5, saved: 5 }),
    fila(52, 3, { reach: 5000, likes: 100, saved: 400, shares: 100 }),
  ], AHORA);
  t(b5 === null, '§B [FIX]: con 2 medidos no hay promedio: no se recomienda');
  // B6: el de 10 días puntúa para el promedio pero NO es candidato; el de 6 días sí.
  const base6 = [
    fila(61, 12, { reach: 95, likes: 5, saved: 5 }),
    fila(62, 15, { reach: 95, likes: 5, saved: 5 }),
    fila(63, 20, { reach: 95, likes: 5, saved: 5 }),
    fila(64, 4, { reach: 380, likes: 10, saved: 20 }),
  ];
  const b6 = elegir(base6.concat([fila(65, 10, { reach: 4800, likes: 200, saved: 200 })]), AHORA);
  t(b6 === null, '§B [FIX]: la estrella de 10 días no es candidata (y su puntaje sube el promedio: el de 4 días no destaca)');
  const b6b = elegir(base6.concat([fila(66, 6, { reach: 4800, likes: 200, saved: 200 })]), AHORA);
  t(b6b && b6b.id === 66, '§B [FIX]: la misma estrella a los 6 días sí es candidata y gana', b6b && b6b.id);
  // B7: los compartidos solos cargan la diferencia.
  const base7 = [
    fila(71, 10, { reach: 90, likes: 5, saved: 10 }),
    fila(72, 12, { reach: 90, likes: 5, saved: 10 }),
    fila(73, 15, { reach: 90, likes: 5, saved: 10 }),
    fila(74, 18, { reach: 90, likes: 5, saved: 10 }),
  ];
  const b7a = elegir(base7.concat([fila(75, 3, { reach: 150, likes: 4, saved: 0, shares: 150 })]), AHORA);
  t(b7a && b7a.id === 75, '§B [FIX]: con compartidos el posteo destaca (reach 150 + 150 shares)', b7a && b7a.id);
  const b7b = elegir(base7.concat([fila(75, 3, { reach: 150, likes: 4, saved: 0, shares: 0 })]), AHORA);
  t(b7b === null, '§B [FIX]: el mismo posteo sin compartidos no destaca');
  // B8: alcance 0 no es dato (aunque tenga guardados sueltos).
  const b8 = elegir([
    fila(81, 10, { reach: 95, likes: 5, saved: 5 }),
    fila(82, 15, { reach: 95, likes: 5, saved: 5 }),
    fila(83, 20, { reach: 95, likes: 5, saved: 5 }),
    fila(84, 12, { reach: 0, likes: 0, saved: 500 }),
    fila(85, 3, { reach: 300, likes: 9, saved: 20 }),
  ], AHORA);
  t(b8 && b8.id === 85, '§B [FIX]: la fila sin alcance no entra al promedio (si entrara, el destacado quedaría bajo la vara)', b8 && b8.id);
}

// ---------- §C: la tarjeta real (VM) ----------
console.log('— §C: pzHoyTiraDetalleHTML en VM');
{
  const deps = ['pzIsPubReal', 'pcParseDate', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyCuandoPub', 'pzHoyCuandoCorto', 'pzHoyPillSalida', 'pzHoyTiraDetalleHTML']
    .map((n) => extraer(APP, n)).filter(Boolean).join('\n');
  const sandbox = {
    console, Intl, Date, Math, Number, String, Array, Object,
    ME: { lang: 'es' },
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    mv: (s) => String(s || ''),
    pzHoyCuentaSaleTxt: () => '',
    PZ_HOY_POST_ID: null,
    PZ_HOY_MEJOR: null,
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(deps, ctx);
  const sqlHace = (dias) => new Date(Date.now() - dias * 86400 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  const post = (id, cap) => ({
    id, status: 'published', media_type: 'image', caption: cap,
    image_path: '/media/p' + id + '.jpg', published_at: sqlHace(3), scheduled_at: sqlHace(3),
    ig_media_id: 'ig' + id, ig_permalink: 'https://www.instagram.com/p/X' + id + '/', ig_state: 'live',
  });
  const dia = (p) => ({ key: 'k' + p.id, idx: 2, estado: '', post: p, revelado: true, esHoy: false, esManana: false, esPasado: true });
  const render = (p, mejor, lang) => {
    sandbox.ME = { lang: lang || 'es' };
    sandbox.PZ_HOY_MEJOR = mejor;
    return vm.runInContext('pzHoyTiraDetalleHTML', ctx)(dia(p), { en: (lang === 'en'), tz: 'America/New_York', hoyKey: '' });
  };
  const mejor900 = { post_id: 900, reach: 800, likes: 40, comments: 5, saved: 12, shares: 3 };
  const c1 = render(post(900, 'Pan dulce de la casa'), mejor900);
  t(c1.includes('Posty recomienda impulsar este posteo'), '§C [FIX]: el recomendado muestra «Posty recomienda impulsar este posteo» como título (copy v1480)', c1.slice(0, 200));
  t(c1.includes('data-pz-boost-post="900"'), '§C [FIX]: el recomendado CONSERVA su botón Impulsar (gate v858 invertido)');
  t(c1.includes('pub-finita'), '§C: la tarjeta del recomendado sigue finita (54px de v1403)');
  t(!c1.includes('Pan dulce de la casa'), '§C [FIX]: el caption ya no es el título del recomendado');
  const c2 = render(post(901, 'Torta de pera del domingo'), mejor900);
  t(c2.includes('Torta de pera del domingo') && !c2.includes('Posty recomienda impulsar este posteo') && c2.includes('data-pz-boost-post="901"'),
    '§C [FIX]: otro publicado conserva su título y su botón, sin etiqueta');
  const c3 = render(post(900, 'Pan dulce de la casa'), null);
  t(c3.includes('Pan dulce de la casa') && !c3.includes('Posty recomienda impulsar este posteo') && c3.includes('data-pz-boost-post="900"'),
    '§C [FIX]: sin recomendado (PZ_HOY_MEJOR null) ningún posteo lleva la etiqueta');
  const c4 = render(post(900, 'Pan dulce de la casa'), mejor900, 'en');
  t(c4.includes('Posty recommends boosting this post') && c4.includes('>Boost<'), '§C [FIX]: EN — "Posty recommends boosting this post" + Boost (copy v1480)', c4.slice(0, 200));
  const c5 = render(post(900, 'Pan dulce de la casa'), { post_id: 900, reach: 300, likes: 0, comments: 0, saved: 0, shares: 7 });
  t(c5.includes('Posty recomienda impulsar este posteo'), '§C [FIX]: un recomendado sostenido solo por compartidos también se etiqueta (vara con shares)');
}

// ---------- §D: boot (la verdad del servidor) ----------
console.log('— §D: boot');
const PORT = 34711;
const SECRET = 'lote-tarjeta-recomendacion-secret';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarjeta-recomendacion-'));
function signSid(sid) { return sid + '.' + crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, ''); }
function cookieFor(sid) { return 'connect.sid=' + encodeURIComponent('s:' + signSid(sid)); }
async function api(sid, p) {
  const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { headers: { Cookie: cookieFor(sid) } });
  let j = null; try { j = await r.json(); } catch (e) { j = null; }
  return { status: r.status, json: j };
}
async function runBoot() {
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), ADMIN_TOKEN: 'boot-admin-tr',
    SESSION_SECRET: SECRET, NODE_PATH: '/home/hatch/workspace/posta/node_modules',
    OPENAI_API_KEY: 'test-no-real-key',
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += String(d); });
  child.stderr.on('data', (d) => { out += String(d); });
  const kill = () => { try { child.kill('SIGTERM'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 45; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) { up = true; break; } } catch (e) {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    t(up, '§D: el servidor levanta con el lote (puerto ' + PORT + ')');
    if (!up) { console.log(out.split('\n').slice(-30).join('\n')); throw new Error('no levanta'); }
    const v = await (await fetch(`http://127.0.0.1:${PORT}/api/version`)).json();
    t(v.build === '20261105-v1406', '§D [FIX]: /api/version del boot = v1406', v.build);
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const iso = (dias, horas) => new Date(Date.now() - dias * 86400 * 1000 - (horas || 0) * 3600 * 1000).toISOString();
    const insUser = db.prepare(`INSERT INTO users (id, email, password_hash) VALUES (?, ?, 'x')`);
    const insSet = db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (?, 'America/New_York')`);
    const insPost = db.prepare(`INSERT INTO posts (id, user_id, image_path, caption, status, published_at, ig_media_id, week_key, media_type, ig_state)
      VALUES (?, ?, ?, ?, 'published', ?, ?, '2026-11-23', 'image', 'live')`);
    const insMet = db.prepare(`INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)`);
    const P = (id, uid, dias, m, horas) => {
      insPost.run(id, uid, '/media/p' + id + '.jpg', 'posteo ' + id, iso(dias, horas), 'ig' + id);
      insMet.run(id, m.reach || 0, m.likes || 0, m.comments || 0, m.saved || 0, m.shares || 0);
    };
    // Usuario 1: promedio ~210 + destacado de 3 días (1000) + un bebé enorme que no cuenta.
    insUser.run(1, 'tr-1@example.com'); insSet.run(1);
    P(11, 1, 12, { reach: 200, likes: 10, comments: 2, saved: 8, shares: 2 });
    P(12, 1, 15, { reach: 180, likes: 9, comments: 1, saved: 6, shares: 4 });
    P(13, 1, 20, { reach: 220, likes: 12, comments: 3, saved: 10, shares: 0 });
    P(14, 1, 3, { reach: 900, likes: 30, comments: 6, saved: 80, shares: 20 });
    P(15, 1, 0, { reach: 5000, likes: 900, saved: 400, shares: 100 }, 3);
    // Usuario 2: semana pareja — nadie destaca.
    insUser.run(2, 'tr-2@example.com'); insSet.run(2);
    P(21, 2, 10, { reach: 195, likes: 8, saved: 5 });
    P(22, 2, 14, { reach: 190, likes: 7, saved: 5 });
    P(23, 2, 18, { reach: 205, likes: 9, saved: 5 });
    P(24, 2, 3, { reach: 200, likes: 8, saved: 10 });
    P(25, 2, 5, { reach: 185, likes: 7, saved: 5 });
    // Usuario 3: el de los 5000 likes NO gana; gana el de alcance+guardados+compartidos.
    insUser.run(3, 'tr-3@example.com'); insSet.run(3);
    P(31, 3, 10, { reach: 300, likes: 40, saved: 10 });
    P(32, 3, 15, { reach: 300, likes: 35, saved: 10 });
    P(33, 3, 20, { reach: 300, likes: 38, saved: 10 });
    P(34, 3, 3, { reach: 100, likes: 5000, comments: 300, saved: 0, shares: 0 });
    P(35, 3, 4, { reach: 700, likes: 20, saved: 60, shares: 40 });
    const insSes = db.prepare(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)`);
    for (const [sid, uid] of [['tr-sid-1', 1], ['tr-sid-2', 2], ['tr-sid-3', 3]]) {
      insSes.run(sid, JSON.stringify({ cookie: { originalMaxAge: 7 * 24 * 3600 * 1000, httpOnly: true, path: '/' }, userId: uid }), Date.now() + 7 * 24 * 3600 * 1000);
    }
    db.close();
    const m1 = await api('tr-sid-1', '/api/estrategia/mejor-posteo');
    t(m1.status === 200 && m1.json && m1.json.mejor && m1.json.mejor.post_id === 14,
      '§D [FIX]: mejor-posteo elige el destacado de 3 días (14), no el bebé de 3 h (15)', JSON.stringify(m1.json && m1.json.mejor));
    t(m1.json && m1.json.mejor && m1.json.mejor.shares === 20, '§D [FIX]: el recomendado viaja con sus shares (20)');
    const e1 = await api('tr-sid-1', '/api/ads/billetera/elegibles?incluir_impulsados=1');
    const rec1 = ((e1.json || {}).elegibles || []).find((e) => e.recomendado === true);
    t(!!rec1 && rec1.post_id === 14, '§D [FIX]: elegibles marca recomendado al MISMO posteo (14) — una sola fuente', JSON.stringify(rec1 || null));
    const m2 = await api('tr-sid-2', '/api/estrategia/mejor-posteo');
    t(m2.status === 200 && m2.json && m2.json.mejor === null,
      '§D [FIX]: semana pareja → mejor null (sin recomendado en ninguna superficie)', JSON.stringify(m2.json && m2.json.mejor));
    const e2 = await api('tr-sid-2', '/api/ads/billetera/elegibles?incluir_impulsados=1');
    t(!((e2.json || {}).elegibles || []).some((e) => e.recomendado === true),
      '§D [FIX]: elegibles de la semana pareja no marca a nadie');
    const m3 = await api('tr-sid-3', '/api/estrategia/mejor-posteo');
    t(m3.status === 200 && m3.json && m3.json.mejor && m3.json.mejor.post_id === 35,
      '§D [FIX]: mejor-posteo NO elige al de 5000 likes (34): elige alcance+guardados+compartidos (35)', JSON.stringify(m3.json && m3.json.mejor));
    const errLines = out.split('\n').filter((l) => /^(Error|TypeError|ReferenceError)|Uncaught/i.test(l.trim()));
    t(errLines.length === 0, '§D: 0 errores en la salida del boot', errLines.slice(0, 3).join(' | '));
  } catch (e) {
    t(false, '§D: boot', e.message);
  } finally {
    kill();
    await new Promise((r) => setTimeout(r, 600));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

(async () => {
  await runBoot();
  console.log(`\n== tarjeta-recomendacion: ${okN} ok · ${badN} mal ==`);
  process.exit(badN ? 1 : 0);
})();
