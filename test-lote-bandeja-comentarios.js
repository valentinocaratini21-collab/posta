// test-lote-bandeja-comentarios.js — LOTE BANDEJA-COMENTARIOS (2026-12-03)
// Tras v1509 la ingesta de comentarios SEGUÍA en cero en producción
// (repoll usuario 12 → {nuevos: 0}, cero tandas de posteo). El
// diagnóstico con evidencia descartó los datos (posts.ig_media_id del
// 846 = '18097639904507225', el mismo id que ve el conector; columnas
// y migraciones sanas) y la lista de medios (mediosLocales devuelve
// los publicados; el picker y los insights del MISMO media con el
// MISMO token funcionan): la capa que falla es la LLAMADA
// fetchComments — GET /{media}/comments con la expansión
// replies{...} — que lanza en el 100% de los casos y pollBandeja la
// tragaba con catch { continue } sin registrar nada (con la unión no
// vacía, el cero tandas es imposible si el fetch devolviera algo:
// hasta un [] crea la tanda).
//   El arreglo: (A) lectura en dos pasos con el set de campos PLANO
//   de los lectores probados (ig-comments.js / insights.js) y las
//   respuestas por su propio borde /{comment}/replies, best-effort;
//   (B) el error de fetchComments queda EXPUESTO en out.errors del
//   poll con el mensaje de Meta — nunca más un cero invisible.
//   A · Estática: sellos + forma del arreglo.
//   B · Fetcher REAL (defaultFetchers) contra una Graph stubbeada a
//       la forma de producción: el borde /media vacío, el borde
//       /comments CORTA si la fields trae la expansión replies{ y
//       responde con el set plano; las respuestas por /{comment}/replies.
//   C · pollBandeja extremo a extremo con el fetcher real: nace la
//       tanda del posteo 846 y el comentario EN entra con borrador;
//       el DM de la misma pasada no se rompe; sin duplicados.
//   D · Boot real: /api/version + censo admin.
// Uso: node test-lote-bandeja-comentarios.js
// Control: BANDEJA_COMENTARIOS_CONTROL=1 node test-lote-bandeja-comentarios.js
//   (corre contra ../base v1509: la MISMA Graph stubbeada reproduce
//   la firma exacta de producción — 0 tandas de posteo, 0 ítems y
//   errors: [] — porque el fetcher de la base manda la expansión y
//   su error se traga en silencio).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.BANDEJA_COMENTARIOS_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base') : __dirname;
const PORT = 35210;
const TOKEN = 'boot-test-token-bandeja-comentarios';
const iso = (ms) => new Date(ms).toISOString();

let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const MEDIA_846 = '18097639904507225';
const COMENTARIO_EN = 'Hi! I saw the post and loved it. How long does the free trial last? Does Posty post every day?';
const DM_EN = "Hi! We're a padel club in Atlanta and we saw today's post. How does the 3-day free trial work? Does Posty post on our Instagram every day?";

// ------------------------------------------------------- Graph stub
// La forma de producción, reconstruida del diagnóstico: /media vacío,
// /conversations sano, /comments corta SOLO si la fields trae la
// expansión replies{...} (modo 'expansion'), o corta siempre (modo
// 'permiso', para probar la observabilidad del error).
let graphMode = 'expansion';
let repliesMode = 'con-hilo'; // 'con-hilo' | 'vacio' | 'error'
const graphCalls = [];
const fetchReal = global.fetch;
function graphStub(url) {
  const u = new URL(String(url));
  const seg = u.pathname.split('/').filter(Boolean); // ['v26.0', X, Y]
  const fields = u.searchParams.get('fields') || '';
  graphCalls.push({ path: u.pathname, fields });
  const okJson = (data) => ({ ok: true, status: 200, json: async () => data });
  const errJson = (message, code) => ({ ok: false, status: 400, json: async () => ({ error: { message, code } }) });
  if (seg[2] === 'media') return okJson({ data: [] });
  if (seg[2] === 'conversations') {
    return okJson({ data: [{
      id: 'cv-hazlo',
      participants: { data: [{ id: 'IGCASA', username: 'posty.communitymanager' }, { id: 'U9', username: 'hazlo.sports' }] },
      messages: { data: [{ id: 'm-en', message: DM_EN, from: { id: 'U9', username: 'hazlo.sports' }, created_time: iso(Date.now() - 60 * 1000) }] },
    }] });
  }
  if (seg[2] === 'comments') {
    if (graphMode === 'permiso') return errJson('(#10) To access IG Comments, the app must be granted the instagram_business_manage_comments permission', 10);
    if (fields.includes('replies')) return errJson('(#100) Tried accessing nonexisting field (replies) on node type (InstagramMediaComments)', 100);
    if (seg[1] !== MEDIA_846) return okJson({ data: [] });
    return okJson({ data: [{ id: '18080861570454521', text: COMENTARIO_EN, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000) }] });
  }
  if (seg[2] === 'replies') {
    if (repliesMode === 'error') return errJson('(#100) replies caído', 100);
    if (repliesMode === 'vacio') return okJson({ data: [] });
    return okJson({ data: [{ id: 'r-1', text: '¡Gracias por comentar!', username: 'ana.p', timestamp: iso(Date.now() - 60 * 1000) }] });
  }
  return errJson('stub: ruta no contemplada ' + u.pathname, 404);
}
global.fetch = async (url, opts) => {
  if (String(url).includes('graph.instagram.com')) return graphStub(url);
  return fetchReal(url, opts);
};

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1509)' : ''));
{
  const bj = read('bandeja.js');
  const segFetch = bj.slice(bj.indexOf('async fetchComments'), bj.indexOf('async fetchConversations'));
  ok('A1 fetchComments: el borde /{media}/comments va con el set PLANO, sin la expansión replies{...}',
    segFetch.includes("fields: 'id,text,username,timestamp'") && !segFetch.includes('replies{id'),
    segFetch.slice(0, 200));
  ok('A2 fetchComments: las respuestas se leen por su propio borde /{comment}/replies',
    segFetch.includes('/replies') && segFetch.includes('best-effort'));
  ok('A3 pollBandeja: el error de fetchComments queda EXPUESTO en out.errors (no se traga)',
    bj.includes('comments ${m.id}:') && bj.includes('NUNCA más se traga en silencio'));
  if (!CONTROL) {
    ok('A4 sellos: BUILD v1512 · PZ_BUILD v1512 · app.js?v=1080',
      read('server.js').includes("const BUILD_ID = '20261105-v1512'") &&
      read('public/app.js').includes("const PZ_BUILD = '20261105-v1512'") &&
      read('public/index.html').includes('app.js?v=1080'));
  }
}

// ---------------------------------------------------------------- B/C
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-comentarios-'));
process.env.DATA_DIR = TMP;
const db = require(path.join(ROOT, 'db'));
const B = require(path.join(ROOT, 'bandeja'));

function seedUser(email, handle, igId) {
  const r = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, 'x');
  const uid = Number(r.lastInsertRowid);
  db.prepare("UPDATE users SET plan = 'total', plan_status = 'active' WHERE id = ?").run(uid);
  db.prepare('INSERT INTO profiles (user_id, business_name, category, tone, ig_username) VALUES (?, ?, ?, ?, ?)').run(uid, 'Posty', 'cm', 'amable', handle);
  db.prepare('INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, ?)').run(uid, igId, 'tok-falso');
  return uid;
}
function seedPost(uid, mediaId, caption) {
  db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, ig_media_id, media_type, ig_state, published_at)
    VALUES (?, 'x.jpg', ?, 'published', ?, 'feed', 'live', ?)`).run(uid, caption || 'el posteo', mediaId, iso(Date.now() - 86400000));
}
const CREDS = { igUserId: 'IGCASA', accessToken: 'tok-falso', igUsername: 'posty.communitymanager' };
const suggestSimple = async () => ({ reply: 'Hi! The trial is free for 3 days, and yes — Posty posts every day.', needsHuman: false, reason: '' });
function depsReales() {
  return {
    credsOf: () => CREDS,
    suggestFn: () => suggestSimple,
    apiKeyOf: () => '',
    notify: () => {},
    fetchers: B.defaultFetchers,
  };
}

(async () => {
  console.log('\nB · Fetcher real contra la Graph de producción (stub)');
  {
    graphMode = 'expansion'; repliesMode = 'con-hilo'; graphCalls.length = 0;
    let rows = null, lanzo = null;
    try { rows = await B.defaultFetchers.fetchComments(CREDS, MEDIA_846); } catch (e) { lanzo = e; }
    ok('B1 fetchComments REAL: con el borde cortando la expansión, el comentario del 846 vuelve igual',
      !lanzo && Array.isArray(rows) && rows.length === 1 && rows[0].id === '18080861570454521' &&
      rows[0].text === COMENTARIO_EN && rows[0].username === 'valentinocaratini',
      JSON.stringify({ lanzo: lanzo && lanzo.message, rows: rows && rows.length }));
    ok('B2 las respuestas llegan por /{comment}/replies y quedan mapeadas en el hilo',
      !!rows && rows.length === 1 && Array.isArray(rows[0].replies) && rows[0].replies.length === 1 && rows[0].replies[0].username === 'ana.p',
      JSON.stringify(rows && rows[0] && rows[0].replies));
    const llamadaComments = graphCalls.find(c => c.path.endsWith('/comments'));
    ok('B3 la llamada al borde de comentarios NO lleva la expansión en la fields',
      !!llamadaComments && !llamadaComments.fields.includes('replies'),
      llamadaComments && llamadaComments.fields);
  }
  {
    graphMode = 'expansion'; repliesMode = 'error';
    let rows = null, lanzo = null;
    try { rows = await B.defaultFetchers.fetchComments(CREDS, MEDIA_846); } catch (e) { lanzo = e; }
    ok('B4 si el borde de respuestas cae, el comentario entra igual, sin hilo (best-effort)',
      !lanzo && Array.isArray(rows) && rows.length === 1 && rows[0].replies.length === 0,
      JSON.stringify({ lanzo: lanzo && lanzo.message, rows: rows && rows.length }));
    repliesMode = 'con-hilo';
  }

  console.log('\nC · pollBandeja extremo a extremo (fetcher real, Graph stub)');
  {
    graphMode = 'expansion'; repliesMode = 'vacio';
    const uid = seedUser('c1@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    seedPost(uid, '17979108966169619', 'el reel de ayer');
    const r = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const tanda = db.prepare("SELECT * FROM bandeja_tandas WHERE user_id = ? AND kind = 'post' AND post_ig_id = ?").get(uid, MEDIA_846);
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    const itemDm = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C1 LA TANDA DE POSTEO NACE y el comentario EN del 846 entra con borrador (fresco, <1 h)',
      !!tanda && !!item && item.tanda_id === tanda.id && item.estado === 'pendiente' &&
      /trial is free/.test(item.draft || '') && item.thread_key === '18080861570454521' && r.nuevos >= 1 && r.errors.length === 0,
      JSON.stringify({ tanda: tanda && tanda.post_ig_id, item: item && { estado: item.estado, draft: (item.draft || '').slice(0, 30) }, r }));
    ok('C2 el DM de la misma pasada entra como siempre (la vía sana no se rompió)',
      !!itemDm && itemDm.estado === 'pendiente' && /trial is free/.test(itemDm.draft || ''),
      JSON.stringify(itemDm && { estado: itemDm.estado }));
    const r2 = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const n = db.prepare("SELECT COUNT(*) AS n FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid).n;
    ok('C3 segundo poll: sin duplicados', n === 1 && r2.nuevos === 0, JSON.stringify({ n, nuevos: r2.nuevos }));
  }
  {
    // El borde corta SIEMPRE (forma permiso): el poll tiene que DECIRLO.
    graphMode = 'permiso'; repliesMode = 'vacio';
    const uid = seedUser('c4@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    const r = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const tanda = db.prepare("SELECT * FROM bandeja_tandas WHERE user_id = ? AND kind = 'post'").get(uid);
    ok('C4 si el borde corta siempre, el error queda EXPUESTO en el resultado (con el mensaje de Meta)',
      !tanda && r.errors.some(e => e.includes('comments ' + MEDIA_846) && e.includes('manage_comments')),
      JSON.stringify({ tanda: !!tanda, errors: r.errors }));
    graphMode = 'expansion';
  }
  global.fetch = fetchReal;

  // ---------------------------------------------------------------- D
  console.log('\nD · Boot real');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-comentarios-boot-'));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpBoot,
    MEDIA_DIR: path.join(tmpBoot, 'media'), NODE_PATH: '/home/hatch/workspace/posta/node_modules',
    OPENAI_API_KEY: '', ADMIN_TOKEN: TOKEN,
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += String(d); });
  child.stderr.on('data', (d) => { bootLog += String(d); });
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await fetchReal(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) up = true; } catch (e) {}
      if (!up) await sleep(1000);
    }
    ok('D1 el servidor levanta', up, bootLog.slice(-300));
    if (up && !CONTROL) {
      const ver = await (await fetchReal(`http://127.0.0.1:${PORT}/api/version`)).json();
      ok('D2 /api/version = 20261105-v1512', ver.build === '20261105-v1512', JSON.stringify(ver.build));
    }
    if (up) {
      const sin = await fetchReal(`http://127.0.0.1:${PORT}/api/admin/bandeja/censo`);
      const con = await fetchReal(`http://127.0.0.1:${PORT}/api/admin/bandeja/censo?token=${TOKEN}`);
      const censo = con.ok ? await con.json() : null;
      ok('D3 censo admin de la bandeja: sin token 403 · con token 200 y forma sana',
        (sin.status === 401 || sin.status === 403) && con.status === 200 && !!censo && typeof censo === 'object',
        JSON.stringify({ sin: sin.status, con: con.status }));
    }
  } catch (e) {
    ok('D* sin excepción en el boot', false, e.message);
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(500);
  }

  console.log(`\n== ${CONTROL ? 'CONTROL (base v1509)' : 'RELEASE v1512'}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('Fallos:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
