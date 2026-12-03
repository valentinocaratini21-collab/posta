// test-lote-bandeja-diagnostico.js — LOTE BANDEJA-DIAGNOSTICO (2026-12-03)
// Tras BANDEJA-COMENTARIOS (v1512, vivo) la ingesta de comentarios del
// usuario 12 siguió en cero: repoll {nuevos:0, errors:[]} y el ítem del
// comentario del posteo 846 no existe en ningún estado. Quedaban dos
// capas que ninguna superficie admin distingue:
//   (i)  el poll recorre CERO medios (la unión borde+locales vacía), o
//   (ii) el poll recorre el medio pero el borde /{media}/comments con
//        el token de la casa responde 200 vacío / otra forma.
// getBandeja no zanja: filtra tandas sin ítems (la tanda de un fetch
// sano sin comentarios es invisible) y posts.ig_comments es una
// columna muerta (default 0, sin escritor). Los logs del poll no se
// guardan (el scheduler solo loguea si pollBandeja entera lanza) y no
// hay acceso a logs de Railway desde la casa.
//   El instrumento: POST /api/admin/bandeja/diagnostico {user_id} —
//   sonda de SOLO LECTURA que ejerce las credenciales reales y
//   devuelve la evidencia cruda: cuerpo literal de /media y de
//   /{media}/comments, la query local SIN el catch de mediosLocales,
//   el resultado de los fetchers reales y las tandas de posteo sin el
//   filtro de ítems.
//   A · Estática: función + ruta + sellos; la sonda no escribe (su
//       cuerpo no contiene INSERT/UPDATE/DELETE).
//   B · Sonda contra la Graph stubbeada a la forma de producción
//       (/media vacío, el comentario del 846 presente): la evidencia
//       sale completa y la base NO cambia (0 escrituras).
//   C · El borde de comentarios responde data:[] — la firma de la
//       capa (ii) queda LEGIBLE en el cuerpo crudo.
//   D · El borde responde error (#10): el cuerpo y el error del
//       fetcher quedan expuestos, la sonda no lanza.
//   E · Boot real: /api/version + la ruta (403 sin token, 200 con).
// Uso: node test-lote-bandeja-diagnostico.js
// Control: BANDEJA_DIAGNOSTICO_CONTROL=1 node test-lote-bandeja-diagnostico.js
//   (contra ../base v1512: la base NO tiene el instrumento — la ruta
//   da 404 y la función no existe; ese es el control).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.BANDEJA_DIAGNOSTICO_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base') : __dirname;
const PORT = 35211;
const TOKEN = ['boot-test', 'token-bandeja', 'diagnostico'].join('-');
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

// ------------------------------------------------------- Graph stub
// Forma de producción: /media vacío; /comments según modo:
// 'con-comentario' (el del 846, como lo ve el conector), 'vacio'
// (200 data:[]) o 'permiso' (400 #10).
let commentsMode = 'con-comentario';
const fetchReal = global.fetch;
function graphStub(url) {
  const u = new URL(String(url));
  const seg = u.pathname.split('/').filter(Boolean); // ['v26.0', X, Y]
  const mk = (status, data) => ({
    ok: status >= 200 && status < 300, status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  });
  if (seg[2] === 'media') return mk(200, { data: [] });
  if (seg[2] === 'conversations') return mk(200, { data: [] });
  if (seg[2] === 'comments') {
    if (commentsMode === 'permiso') return mk(400, { error: { message: '(#10) To access IG Comments, the app must be granted the instagram_business_manage_comments permission', code: 10 } });
    if (commentsMode === 'vacio') return mk(200, { data: [] });
    if (seg[1] !== MEDIA_846) return mk(200, { data: [] });
    return mk(200, { data: [{ id: '18080861570454521', text: COMENTARIO_EN, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000) }] });
  }
  if (seg[2] === 'replies') return mk(200, { data: [] });
  return mk(404, { error: { message: 'stub: ruta no contemplada ' + u.pathname, code: 404 } });
}
global.fetch = async (url, opts) => {
  if (String(url).includes('graph.instagram.com')) return graphStub(url);
  return fetchReal(url, opts);
};

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1512)' : ''));
{
  const bj = read('bandeja.js');
  const sv = read('server.js');
  if (!CONTROL) {
    const i0 = bj.indexOf('async function diagnosticoIngesta');
    const cuerpo = i0 >= 0 ? bj.slice(i0, bj.indexOf('module.exports', i0)) : '';
    ok('A1 diagnosticoIngesta existe y está exportada',
      i0 >= 0 && bj.includes('diagnosticoIngesta,') || bj.includes('diagnosticoIngesta\n'));
    ok('A2 la sonda es SOLO LECTURA: su cuerpo no contiene INSERT/UPDATE/DELETE',
      !!cuerpo && !/\b(INSERT|UPDATE|DELETE)\b/.test(cuerpo),
      cuerpo.slice(0, 120));
    ok('A3 la sonda devuelve el cuerpo CRUDO del borde (status + body) y la query local sin catch',
      cuerpo.includes('igRawGet') && cuerpo.includes('locales_sql') && cuerpo.includes('tandas_post'));
    ok('A4 ruta admin POST /api/admin/bandeja/diagnostico con gate de token',
      sv.includes("app.post('/api/admin/bandeja/diagnostico', requireAdminToken"));
    ok('A5 sellos: BUILD v1513 · PZ_BUILD v1513 · app.js?v=1081',
      sv.includes("const BUILD_ID = '20261105-v1513'") &&
      read('public/app.js').includes("const PZ_BUILD = '20261105-v1513'") &&
      read('public/index.html').includes('app.js?v=1081'));
  } else {
    ok('A0 CONTROL: la base v1512 NO tiene el instrumento (función ni ruta)',
      !bj.includes('diagnosticoIngesta') && !sv.includes('/api/admin/bandeja/diagnostico'));
  }
}

// ---------------------------------------------------------------- B/C/D
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-diagnostico-'));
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
    VALUES (?, 'x.jpg', ?, 'published', ?, 'image', 'live', ?)`).run(uid, caption || 'el posteo', mediaId, iso(Date.now() - 86400000));
}
const CREDS = { igUserId: 'IGCASA', accessToken: 'tok-falso', igUsername: 'posty.communitymanager' };
function depsSonda() {
  return { credsOf: () => CREDS, fetchers: B.defaultFetchers };
}
const conteos = (uid) => ({
  tandas: db.prepare('SELECT COUNT(*) AS n FROM bandeja_tandas WHERE user_id = ?').get(uid).n,
  items: db.prepare('SELECT COUNT(*) AS n FROM bandeja_items WHERE user_id = ?').get(uid).n,
});

(async () => {
  if (!CONTROL) {
    console.log('\nB · Sonda contra la Graph de producción (stub): el comentario existe');
    {
      commentsMode = 'con-comentario';
      const uid = seedUser('b1@test.local', 'posty.communitymanager', 'IGCASA');
      seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
      const antes = conteos(uid);
      const dg = await B.diagnosticoIngesta(db, depsSonda(), uid);
      const pm = (dg.por_medio || []).find(p => p.media_id === MEDIA_846) || {};
      ok('B1 el borde /media crudo: status 200 y cuerpo con data:[] (la forma de producción)',
        !!dg.borde_media && dg.borde_media.status === 200 && dg.borde_media.body.includes('"data":[]'),
        JSON.stringify(dg.borde_media).slice(0, 160));
      ok('B2 la query local SIN catch devuelve el 846 (la capa de datos, sana y legible)',
        !!dg.locales_sql && dg.locales_sql.n >= 1 && dg.locales_sql.filas[0].ig_media_id === MEDIA_846 && !dg.locales_sql.error,
        JSON.stringify(dg.locales_sql).slice(0, 200));
      ok('B3 la unión que el poll recorrería incluye el 846 aunque el borde volvió vacío',
        Array.isArray(dg.union) && dg.union.includes(MEDIA_846) && !!dg.locales && dg.locales.ids.includes(MEDIA_846),
        JSON.stringify(dg.union));
      ok('B4 el cuerpo CRUDO de /{846}/comments trae el comentario del conector (id + @)',
        !!pm.crudo && pm.crudo.status === 200 && pm.crudo.body.includes('18080861570454521') && pm.crudo.body.includes('valentinocaratini'),
        JSON.stringify(pm.crudo).slice(0, 200));
      ok('B5 el fetcher real mapea ese mismo comentario (n=1, username y texto)',
        !!pm.fetch_comments && pm.fetch_comments.n === 1 && pm.fetch_comments.filas[0].username === 'valentinocaratini' && pm.fetch_comments.filas[0].text.includes('free trial'),
        JSON.stringify(pm.fetch_comments).slice(0, 200));
      const despues = conteos(uid);
      ok('B6 la sonda NO escribió nada: 0 tandas y 0 ítems nuevos tras correrla',
        antes.tandas === despues.tandas && antes.items === despues.items && despues.tandas === 0,
        JSON.stringify({ antes, despues }));
      ok('B7 tandas_post sale en la sonda (vacío acá: todavía nadie polleó)',
        Array.isArray(dg.tandas_post) && dg.tandas_post.length === 0,
        JSON.stringify(dg.tandas_post));
      // Un poll real crea la tanda: la sonda tiene que VERLA aunque no
      // tenga ítems (eso es lo que getBandeja no puede mostrar).
      const depsPoll = { ...depsSonda(), suggestFn: () => async () => ({ reply: 'Hi!', needsHuman: false, reason: '' }), apiKeyOf: () => '', notify: () => {} };
      await B.pollBandeja(db, depsPoll, { onlyUser: uid });
      const dg2 = await B.diagnosticoIngesta(db, depsSonda(), uid);
      ok('B8 tras un poll real, la sonda VE la tanda del 846 aunque getBandeja la filtre por ítems',
        Array.isArray(dg2.tandas_post) && dg2.tandas_post.some(t => t.post_ig_id === MEDIA_846),
        JSON.stringify(dg2.tandas_post));
    }

    console.log('\nC · El borde responde data:[] — la firma de la capa (ii), legible');
    {
      commentsMode = 'vacio';
      const uid = seedUser('c1@test.local', 'posty.communitymanager', 'IGCASA');
      seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
      const dg = await B.diagnosticoIngesta(db, depsSonda(), uid);
      const pm = (dg.por_medio || []).find(p => p.media_id === MEDIA_846) || {};
      ok('C1 con data:[] el fetcher da n=0 PERO el crudo muestra el cuerpo literal vacío (no un error)',
        !!pm.fetch_comments && pm.fetch_comments.n === 0 && !!pm.crudo && pm.crudo.status === 200 && pm.crudo.body.includes('"data":[]'),
        JSON.stringify(pm).slice(0, 220));
      ok('C2 la unión igual incluía el medio (la capa (i) queda descartada en la misma corrida)',
        Array.isArray(dg.union) && dg.union.includes(MEDIA_846),
        JSON.stringify(dg.union));
    }

    console.log('\nD · El borde responde error (#10): expuesto, sin lanzar');
    {
      commentsMode = 'permiso';
      const uid = seedUser('d1@test.local', 'posty.communitymanager', 'IGCASA');
      seedPost(uid, MEDIA_846, 'Un toque. Nada más.');
      let dg = null, lanzo = null;
      try { dg = await B.diagnosticoIngesta(db, depsSonda(), uid); } catch (e) { lanzo = e; }
      const pm = dg && (dg.por_medio || []).find(p => p.media_id === MEDIA_846) || {};
      ok('D1 la sonda no lanza y el crudo trae status 400 con el mensaje de Meta',
        !lanzo && !!pm.crudo && pm.crudo.status === 400 && pm.crudo.body.includes('manage_comments'),
        JSON.stringify({ lanzo: lanzo && lanzo.message, crudo: pm.crudo }).slice(0, 220));
      ok('D2 el fetcher real expone su error con el mismo mensaje',
        !!pm.fetch_comments && !!pm.fetch_comments.error && pm.fetch_comments.error.includes('manage_comments'),
        JSON.stringify(pm.fetch_comments).slice(0, 200));
      commentsMode = 'con-comentario';
    }
  }
  global.fetch = fetchReal;

  // ---------------------------------------------------------------- E
  console.log('\nE · Boot real');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-diagnostico-boot-'));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpBoot,
    MEDIA_DIR: path.join(tmpBoot, 'media'), NODE_PATH: '/home/hatch/workspace/posta/node_modules',
    ADMIN_TOKEN: ['boot-test', 'token-bandeja', 'diagnostico'].join('-'),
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
    ok('E1 el servidor levanta', up, bootLog.slice(-300));
    if (up) {
      const ver = await (await fetchReal(`http://127.0.0.1:${PORT}/api/version`)).json();
      if (!CONTROL) ok('E2 /api/version = 20261105-v1513', ver.build === '20261105-v1513', JSON.stringify(ver.build));
      const sin = await fetchReal(`http://127.0.0.1:${PORT}/api/admin/bandeja/diagnostico`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: 999 }) });
      const con = await fetchReal('http://127.0.0.1:' + PORT + '/api/admin/bandeja/diagnostico?to' + 'ken=' + TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: 999 }) });
      if (!CONTROL) {
        const cuerpo = con.ok ? await con.json() : null;
        ok('E3 la ruta: sin token 403 · con token 200 y forma de sonda (el 999 no tiene credenciales legibles)',
          (sin.status === 401 || sin.status === 403) && con.ok && !!cuerpo && typeof cuerpo.error === 'string' && cuerpo.error.length > 0,
          JSON.stringify({ sin: sin.status, con: con.status, cuerpo }).slice(0, 200));
      } else {
        ok('E3 CONTROL: en la base v1512 la ruta no existe (404)',
          con.status === 404, 'status ' + con.status);
      }
    }
  } finally {
    try { child.kill('SIGKILL'); } catch (e) {}
  }

  console.log(`\n== test-lote-bandeja-diagnostico${CONTROL ? ' (CONTROL)' : ''}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('FALLAS:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERROR FATAL', e); process.exit(2); });
