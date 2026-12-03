// test-lote-bandeja-autor.js — LOTE BANDEJA-AUTOR (2026-12-03)
// v1512 curó el fetch y v1513 probó la verdad cruda en producción
// (POST /api/admin/bandeja/diagnostico, usuario 12): la unión trae
// el medio 846 primero y sin error, el borde /{media}/comments con
// el token de la casa DEVUELVE el comentario (id 18080861570454521,
// texto EN completo) — pero el objeto comentario trae SOLO id, text
// y timestamp, SIN campo username. El fetcher lo mapeaba con
// username:'' y el ítem nunca nacía. La muerte estaba aguas abajo
// del fetch, en el poll, bandeja.js línea 781 (numeración v1513):
//     if (!c.text || !c.username) continue;
// Un comentario sin username moría EN SILENCIO — sin ítem, sin
// contador, sin error — aunque fetch, tanda y datos estaban sanos.
//   El arreglo: (A) fetchComments pide la identidad como el borde
//   de Instagram-Login la expone — from{id,username} — y el mapeo
//   resuelve username = username suelto o from.username (también
//   en las respuestas, por su borde /{comment}/replies);
//   (B) AUN ASÍ, si el username no se resuelve, el ítem NACE igual
//   con el marcador honesto AUTOR_DESCONOCIDO ('sin-usuario') en
//   author_username — el descarte silencioso era el defecto de
//   fondo. El anti-spam NO se toca: clasificar() mira solo el
//   texto (SPAM_RE sobre el text), nunca el username, así que «sin
//   username» no abre ninguna puerta: el spam sin autor cae en
//   spam por su texto y nace oculto, como siempre. Intactas:
//   NO-RESUCITAR (frescura 60 min), dedup por id de comentario y
//   el freno de «el negocio ya respondió».
//   A · Estática: forma del arreglo + sellos.
//   B · Fetcher REAL contra la Graph a la forma EXACTA de
//       producción (el comentario vuelve sin username suelto):
//       resuelve desde from cuando el borde lo trae; queda '' sin
//       romper cuando ni eso viene.
//   C · pollBandeja extremo a extremo: con la forma de producción
//       pura (ni username ni from) el ítem NACE con su borrador y
//       el marcador; la tanda del 846 lo contiene; sin duplicados
//       al repollear; el DM de la misma pasada intacto; con from,
//       el ítem nace con el username real; con username suelto, el
//       camino de siempre; el spam sin autor nace OCULTO por su
//       texto (ni se pierde ni se responde).
//   D · Boot real: /api/version + censo admin.
// Uso: node test-lote-bandeja-autor.js
// Control: BANDEJA_AUTOR_CONTROL=1 node test-lote-bandeja-autor.js
//   (corre contra ../base v1513: el fetcher de la base no pide
//   from, mapea username:'' y la guarda de la línea 781 descarta
//   el comentario en silencio — la firma exacta de producción:
//   la tanda nace vacía y NINGÚN ítem de comentario existe).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.BANDEJA_AUTOR_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base') : __dirname;
const PORT = 35214;
const TOKEN = 'boot-test-token-bandeja-autor';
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
const COMENTARIO_ID = '18080861570454521';
const SPAM_TXT = 'Ganá dinero desde tu casa, entrá ya: https://spam.example/gana';
const DM_EN = "Hi! We're a padel club in Atlanta and we saw today's post. How does the 3-day free trial work? Does Posty post on our Instagram every day?";

// ------------------------------------------------------- Graph stub
// La forma EXACTA de producción probada por el diagnóstico v1513:
// /media vacío; /{media}/comments devuelve el comentario con SOLO
// id, text y timestamp — sin username suelto. La identidad solo
// aparece si el fetch pide from{id,username} Y el modo lo trae:
//   'produccion' → ni username ni from, aunque se pida from
//                  (el peor caso real: identidad irresoluble);
//   'con-from'   → from:{id,username} cuando fields lo pide;
//   'clasico'    → username suelto, como volvió siempre en otros
//                  lectores (el camino que nunca se rompió).
let graphMode = 'produccion';
let comentarioSpam = false;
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
    if (seg[1] !== MEDIA_846) return okJson({ data: [] });
    const c = comentarioSpam
      ? { id: 'spam-1', text: SPAM_TXT, timestamp: iso(Date.now() - 2 * 60 * 1000) }
      : { id: COMENTARIO_ID, text: COMENTARIO_EN, timestamp: iso(Date.now() - 2 * 60 * 1000) };
    if (graphMode === 'con-from' && fields.includes('from')) c.from = { id: 'U7', username: 'valentinocaratini' };
    if (graphMode === 'clasico') c.username = 'valentinocaratini';
    return okJson({ data: [c] });
  }
  if (seg[2] === 'replies') return okJson({ data: [] });
  return errJson('stub: ruta no contemplada ' + u.pathname, 404);
}
global.fetch = async (url, opts) => {
  if (String(url).includes('graph.instagram.com')) return graphStub(url);
  return fetchReal(url, opts);
};

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1513)' : ''));
{
  const bj = read('bandeja.js');
  const segFetch = bj.slice(bj.indexOf('async fetchComments'), bj.indexOf('async fetchConversations'));
  ok('A1 fetchComments pide la identidad: fields con from{id,username} en comments Y en replies',
    (segFetch.match(/from\{id,username\}/g) || []).length >= 2,
    segFetch.slice(0, 200));
  ok('A2 el mapeo resuelve username desde from cuando el suelto falta (autorDe)',
    segFetch.includes('autorDe') && segFetch.includes('n.from && n.from.username'));
  ok('A3 el poll ya no descarta por username: nace con el marcador AUTOR_DESCONOCIDO',
    bj.includes('if (!c.text) continue;') && bj.includes("const AUTOR_DESCONOCIDO = 'sin-usuario'") &&
    bj.includes('const autorVisible = String(c.username') && bj.includes('autorVisible, String(c.text)'),
    '');
  const segClasificar = bj.slice(bj.indexOf('function clasificar'), bj.indexOf('// ---------------------------------------------------------------------------\n// Errores de Meta'));
  ok('A4 clasificar() (el anti-spam) mira SOLO el texto: no menciona username — «sin username» no abre la puerta',
    !segClasificar.includes('username'), segClasificar.slice(0, 120));
  if (!CONTROL) {
    ok('A5 sellos: BUILD v1515 · PZ_BUILD v1515 · app.js?v=1083',
      read('server.js').includes("const BUILD_ID = '20261105-v1515'") &&
      read('public/app.js').includes("const PZ_BUILD = '20261105-v1515'") &&
      read('public/index.html').includes('app.js?v=1083'));
  }
}

// ---------------------------------------------------------------- B/C
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-autor-'));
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
    graphMode = 'con-from'; graphCalls.length = 0;
    const rows = await B.defaultFetchers.fetchComments(CREDS, MEDIA_846);
    ok('B1 sin username suelto pero CON from: el fetcher resuelve el autor desde from.username',
      rows.length === 1 && rows[0].id === COMENTARIO_ID && rows[0].username === 'valentinocaratini',
      JSON.stringify(rows));
    const llamada = graphCalls.find(c => c.path.endsWith('/comments'));
    ok('B2 la llamada al borde pide from{id,username} en la fields',
      !!llamada && llamada.fields.includes('from{id,username}'), llamada && llamada.fields);
  }
  {
    graphMode = 'produccion';
    const rows = await B.defaultFetchers.fetchComments(CREDS, MEDIA_846);
    ok('B3 forma de producción pura (ni username ni from): el comentario vuelve igual, con username vacío y sin lanzar',
      rows.length === 1 && rows[0].id === COMENTARIO_ID && rows[0].text === COMENTARIO_EN && rows[0].username === '',
      JSON.stringify(rows));
  }

  console.log('\nC · pollBandeja extremo a extremo (fetcher real, Graph stub)');
  {
    // LA FORMA DE PRODUCCIÓN: el comentario sin identidad resoluble.
    graphMode = 'produccion'; comentarioSpam = false;
    const uid = seedUser('a1@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    const r = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const tanda = db.prepare("SELECT * FROM bandeja_tandas WHERE user_id = ? AND kind = 'post' AND post_ig_id = ?").get(uid, MEDIA_846);
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    const itemDm = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C1 EL ÍTEM NACE con la forma de producción: borrador listo, tanda del 846, marcador honesto de autor',
      !!tanda && !!item && item.tanda_id === tanda.id && item.estado === 'pendiente' &&
      /trial is free/.test(item.draft || '') && item.thread_key === COMENTARIO_ID &&
      item.author_username === 'sin-usuario' && r.nuevos >= 1 && r.errors.length === 0,
      JSON.stringify({ tanda: tanda && tanda.post_ig_id, item: item && { estado: item.estado, autor: item.author_username, draft: (item.draft || '').slice(0, 30) }, r }));
    ok('C2 el DM de la misma pasada entra como siempre (la vía sana no se rompió)',
      !!itemDm && itemDm.estado === 'pendiente' && /trial is free/.test(itemDm.draft || ''),
      JSON.stringify(itemDm && { estado: itemDm.estado }));
    const r2 = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const n = db.prepare("SELECT COUNT(*) AS n FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid).n;
    ok('C3 segundo poll: sin duplicados (dedup por id de comentario intacto)', n === 1 && r2.nuevos === 0,
      JSON.stringify({ n, nuevos: r2.nuevos }));
  }
  {
    // Con identidad por from: el ítem nace con el username real.
    graphMode = 'con-from';
    const uid = seedUser('a2@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C4 con from en el borde: el ítem nace con el username REAL del autor',
      !!item && item.author_username === 'valentinocaratini' && item.estado === 'pendiente',
      JSON.stringify(item && { autor: item.author_username, estado: item.estado }));
  }
  {
    // Con username suelto: el camino de siempre, intacto.
    graphMode = 'clasico';
    const uid = seedUser('a3@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C5 con username suelto: el camino de siempre (autor real, pendiente, con borrador)',
      !!item && item.author_username === 'valentinocaratini' && item.estado === 'pendiente' && /trial is free/.test(item.draft || ''),
      JSON.stringify(item && { autor: item.author_username, estado: item.estado }));
  }
  {
    // Spam SIN autor: cae por su texto — nace oculto, no se pierde ni se responde.
    graphMode = 'produccion'; comentarioSpam = true;
    const uid = seedUser('a4@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
    const r = await B.pollBandeja(db, depsReales(), { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C6 el spam sin username NO se pierde ni se responde: nace oculto por su texto, con el marcador',
      !!item && item.clase === 'spam' && item.estado === 'oculto' && item.author_username === 'sin-usuario' && r.spam >= 1,
      JSON.stringify({ item: item && { clase: item.clase, estado: item.estado, autor: item.author_username }, r }));
    comentarioSpam = false; graphMode = 'produccion';
  }
  global.fetch = fetchReal;

  // ---------------------------------------------------------------- D
  console.log('\nD · Boot real');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-autor-boot-'));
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
      ok('D2 /api/version = 20261105-v1515', ver.build === '20261105-v1515', JSON.stringify(ver.build));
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

  console.log(`\n== ${CONTROL ? 'CONTROL (base v1513)' : 'RELEASE v1515'}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('Fallos:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
