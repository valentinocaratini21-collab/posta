// test-lote-bandeja-al-tiempo.js — LOTE BANDEJA-AL-TIEMPO (2026-12-02)
// El incidente (captura del dueño, 2/12 09:31): en «Respuestas
// listas» de @confesionesdelagente1_ apareció un borrador para un
// DM que llegó el 1/12 a las 15:30 — un pitch que vendía
// publicidad en 3 páginas (700.000 seguidores) — que el dueño ya
// había leído y decidido NO responder. El borrador decía «Suena
// interesante tu propuesta, pero dejame confirmarte algunos
// detalles». Tres errores, tres reglas:
//   (1) TIEMPO: la ingesta corría 2 veces por día (9:00 y 18:00);
//       el ítem nació en la corrida del 2/12 9:00 (17,5 h tarde).
//       → la cadencia pasa a */5 y el borrador nace en la misma
//       pasada que detecta el mensaje.
//   (2) CLASIFICACIÓN: el pitch que VENDE un servicio al negocio
//       no es un cliente → clase 'oferta', cero borrador, jamás
//       una apertura con interés.
//   (3) NO RESUCITAR: lo detectado ya viejo (>1 h a la primera
//       detección) entra SIN borrador (sin_borrador='viejo'),
//       fuera de la cola, del aviso y de la campana.
//   + la vía que faltaba: POST /api/admin/bandeja/item/:id/descartar
//     (el descarte del ítem del incidente por admin no existía).
//   A · Estática: cadencia, clase, puerta de frescura, ruta admin,
//       sellos (v1488 / app.js?v=1061).
//   B · Clasificador puro: el texto exacto del incidente y sus
//       variantes → 'oferta'; los clientes de siempre intactos.
//   C · Módulo (fetchers y redactor inyectados): las tres reglas
//       en pollBandeja, escenario por escenario.
//   D · Boot real: la ruta admin de descarte (guardas, descarte
//       con resolución, idempotencia, registro del equipo) y
//       /api/version.
// Uso: node test-lote-bandeja-al-tiempo.js
// Control: BANDEJA_AL_TIEMPO_CONTROL=1 node test-lote-bandeja-al-tiempo.js
//   (corre contra ../base-v1485: los puntos del defecto caen ahí —
//   el incidente se reproduce: el pitch viejo nace 'normal' CON el
//   borrador de interés, un día tarde).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.BANDEJA_AL_TIEMPO_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base-v1485') : __dirname;
const PORT = 35107;
const TOKEN = 'boot-test-token-bandeja';
const H = 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString();

let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const TEXTO_INCIDENTE = 'Hola! Cómo estás? Necesitas difusión? Estoy ofreciendo publicidad en mis 3 páginas que en total suman más de 700.000 seguidores , te gustaría escuchar nuestra propuesta? La idea es llevarte nuevo publico que le interese tu perfil 🙌';

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1485)' : ''));
{
  const bj = read('bandeja.js');
  const srv = read('server.js');
  const sch = read('scheduler.js');
  const idxPoll = sch.indexOf("require('./bandeja').pollBandeja(db, proBandejaDeps(db))");
  ok('A1 la ingesta de la bandeja corre cada 5 minutos (no 2 veces por día)',
    idxPoll > 0 && sch.slice(Math.max(0, idxPoll - 2500), idxPoll).includes("cron.schedule('*/5 * * * *'") && !sch.includes("cron.schedule('0 9,18 * * *'"));
  ok('A2 bandeja.js: la clase oferta existe (esOfertaComercial + clasificar)',
    bj.includes('esOfertaComercial') && bj.includes("return 'oferta'"));
  ok('A3 bandeja.js: la puerta de frescura existe (FRESCURA_BORRADOR_MS + esTardioParaBorrador + sin_borrador)',
    bj.includes('FRESCURA_BORRADOR_MS') && bj.includes('esTardioParaBorrador') && bj.includes('sin_borrador'));
  ok('A4 server.js: la vía admin de descarte de ítems de bandeja existe tras requireAdminToken',
    srv.includes("app.post('/api/admin/bandeja/item/:id/descartar', requireAdminToken") && srv.includes('descartar_bandeja'));
  if (!CONTROL) {
    ok('A5 sellos: BUILD v1488 · PZ_BUILD v1488 · app.js?v=1061',
      srv.includes("const BUILD_ID = '20261105-v1488'") && read('public/app.js').includes("const PZ_BUILD = '20261105-v1488'") && read('public/index.html').includes('app.js?v=1061'));
  }
}

// ---------------------------------------------------------------- B + C (módulo)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-al-tiempo-'));
process.env.DATA_DIR = TMP;
const db = require(path.join(ROOT, 'db'));
const B = require(path.join(ROOT, 'bandeja'));

console.log('\nB · Clasificador');
{
  ok('B1 el texto EXACTO del incidente clasifica oferta', B.clasificar(TEXTO_INCIDENTE) === 'oferta', B.clasificar(TEXTO_INCIDENTE));
  ok('B2 variantes de pitch → oferta',
    B.clasificar('Hola, soy community manager y te ofrezco manejar tus redes sociales') === 'oferta' &&
    B.clasificar('Vendemos publicidad en historias para negocios de la zona, ¿te sumás?') === 'oferta' &&
    B.clasificar('¿Buscás clientes? Te paso nuestra propuesta comercial') === 'oferta');
  ok('B3 los clientes de siempre quedan intactos',
    B.clasificar('¿cuánto cuesta el flat white?') === 'normal' &&
    B.clasificar('ayer me cobraron dos veces el mismo café, ¿me lo devuelven?') === 'importante' &&
    B.clasificar('¿ofrecen clases de prueba?') === 'normal' &&
    B.clasificar('amo este lugar, ¡sigan así!') === 'normal' &&
    B.clasificar('¿hacen publicidad para eventos privados? quiero festejar mi cumple ahí') === 'normal');
  ok('B4 el spam clásico sigue spam', B.clasificar('seguidores gratis en www.promo.example entrá ya') === 'spam');
  ok('B5 la puerta de frescura: 2 h frena · 5 min no · sin fecha no frena',
    typeof B.esTardioParaBorrador === 'function' &&
    B.esTardioParaBorrador(Date.now() - 2 * H, Date.now()) === true &&
    B.esTardioParaBorrador(Date.now() - 5 * 60 * 1000, Date.now()) === false &&
    B.esTardioParaBorrador(0, Date.now()) === false);
}

function seedUser(email, handle, igId) {
  const r = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, 'x');
  const uid = Number(r.lastInsertRowid);
  db.prepare("UPDATE users SET plan = 'total', plan_status = 'active' WHERE id = ?").run(uid);
  db.prepare('INSERT INTO profiles (user_id, business_name, category, tone, ig_username) VALUES (?, ?, ?, ?, ?)').run(uid, 'El Negocio', 'cafe', 'amable', handle);
  db.prepare('INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, ?)').run(uid, igId, 'tok-falso');
  return uid;
}
function makeDeps(handle, igId, world) {
  const state = { suggestCalls: [], notifyCalls: [], hidden: [] };
  const fetchers = {
    fetchMedia: async () => world.media || [],
    fetchComments: async () => JSON.parse(JSON.stringify(world.comments || [])),
    fetchConversations: async () => JSON.parse(JSON.stringify(world.convs || [])),
    sendCommentReply: async () => ({ id: 'r1' }),
    sendDm: async () => ({ id: 'dm-out' }),
    hideComment: async (creds, commentId) => { state.hidden.push(commentId); return { ok: true }; },
  };
  const deps = {
    credsOf: () => ({ igUserId: igId, accessToken: 'tok-falso', igUsername: handle }),
    suggestFn: () => async (args) => { state.suggestCalls.push(args); return { reply: '¡Hola! Sí, tenemos opciones sin tacc. ¿Querés que te pase el menú?', needsHuman: false, reason: '' }; },
    apiKeyOf: () => '',
    notify: (uid, info) => state.notifyCalls.push({ uid, ...info }),
    fetchers,
  };
  return { state, deps };
}
const dmItem = (uid) => db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm' ORDER BY id DESC").get(uid);
const conv = (id, handleOtro, igOtro, msg) => ({
  id, participants: [{ id: 'IGBIZ', username: 'elnegocio' }, { id: igOtro, username: handleOtro }],
  messages: [msg],
});

(async () => {
  console.log('\nC · Módulo: las tres reglas en pollBandeja');
  // C1 — DM fresco de un cliente: borrador en la MISMA pasada (regla 1).
  {
    const uid = seedUser('c1@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c1', 'sofi.m', 'U1', { id: 'm-c1', text: 'hola, ¿tienen algo sin tacc?', fromId: 'U1', fromUsername: 'sofi.m', created_time: iso(Date.now() - 2 * 60 * 1000) })],
    });
    const r = await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = dmItem(uid);
    ok('C1 mensaje fresco → borrador en la misma pasada, con aviso y en la campana',
      !!it && it.estado === 'pendiente' && /sin tacc/.test(it.draft || '') && state.suggestCalls.length === 1 &&
      state.notifyCalls.length === 1 && B.countAcciones(db, uid) === 1 && r.nuevos >= 1,
      JSON.stringify({ draft: it && it.draft, suggest: state.suggestCalls.length, notify: state.notifyCalls.length, errores: r.errors }));
  }
  // C2 — DM fresco que es el pitch del incidente: cero borrador (regla 2).
  {
    const uid = seedUser('c2@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c2', 'confesionesdelagente1_', 'U2', { id: 'm-c2', text: TEXTO_INCIDENTE, fromId: 'U2', fromUsername: 'confesionesdelagente1_', created_time: iso(Date.now() - 2 * 60 * 1000) })],
    });
    const r = await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = dmItem(uid);
    ok('C2 pitch fresco → clase oferta, CERO borrador, redactor nunca llamado, sin aviso',
      !!it && it.clase === 'oferta' && it.draft === '' && state.suggestCalls.length === 0 &&
      state.notifyCalls.length === 0 && /Oferta comercial/.test(it.note || '') && r.oferta === 1,
      JSON.stringify({ clase: it && it.clase, draft: it && it.draft, suggest: state.suggestCalls.length }));
  }
  // C3 — DM de cliente detectado 20 h tarde: NO se resucita (regla 3).
  {
    const uid = seedUser('c3@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c3', 'martin.g', 'U3', { id: 'm-c3', text: 'hola, ¿tienen algo sin tacc?', fromId: 'U3', fromUsername: 'martin.g', created_time: iso(Date.now() - 20 * H) })],
    });
    const r = await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = dmItem(uid);
    const visible = B.getBandeja(db, uid).tandas.some(t => t.items.some(i => i.id === (it && it.id)));
    ok('C3 mensaje viejo a la primera detección → SIN borrador (sin_borrador=viejo), sin aviso, fuera de la campana, pero visible en la bandeja',
      !!it && it.draft === '' && it.sin_borrador === 'viejo' && state.suggestCalls.length === 0 &&
      state.notifyCalls.length === 0 && B.countAcciones(db, uid) === 0 && visible && r.sinBorrador === 1,
      JSON.stringify({ draft: it && it.draft, sin_borrador: it && it.sin_borrador, suggest: state.suggestCalls.length, notify: state.notifyCalls.length }));
    const cen = B.censoBandeja(db, {});
    const filaC3 = cen.usuarios.find(u => u.user_id === uid);
    ok('C3b el censo del operador cuenta el ítem fuera de la cola (sin_borrador=1)', !!filaC3 && filaC3.sin_borrador === 1, JSON.stringify(filaC3 && filaC3.sin_borrador));
  }
  // C4 — La réplica exacta del incidente: pitch + 17,5 h de antigüedad.
  {
    const uid = seedUser('c4@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c4', 'confesionesdelagente1_', 'U4', { id: 'm-c4', text: TEXTO_INCIDENTE, fromId: 'U4', fromUsername: 'confesionesdelagente1_', created_time: iso(Date.now() - 17.5 * H) })],
    });
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = dmItem(uid);
    ok('C4 réplica del incidente (pitch de ayer) → oferta y sin borrador: jamás «suena interesante»',
      !!it && it.clase === 'oferta' && it.draft === '' && state.suggestCalls.length === 0,
      JSON.stringify({ clase: it && it.clase, draft: it && it.draft }));
  }
  // C5 — Comentarios: el fresco se redacta; el viejo, no.
  {
    const uid = seedUser('c5@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      media: [{ id: 'POST1', caption: 'el posteo', thumb: '', timestamp: iso(Date.now()) }],
      comments: [
        { id: 'cm-fresco', text: '¿tienen algo sin tacc?', username: 'vale.r', timestamp: iso(Date.now() - 3 * 60 * 1000), replies: [] },
        { id: 'cm-viejo', text: '¿tienen algo sin tacc?', username: 'pablo.t', timestamp: iso(Date.now() - 5 * H), replies: [] },
      ],
    });
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const items = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").all(uid);
    const fresco = items.find(i => i.thread_key === 'cm-fresco');
    const viejo = items.find(i => i.thread_key === 'cm-viejo');
    ok('C5 comentario fresco → borrador; comentario viejo → sin borrador (sin_borrador=viejo)',
      !!fresco && /sin tacc/.test(fresco.draft || '') && !!viejo && viejo.draft === '' && viejo.sin_borrador === 'viejo' && state.suggestCalls.length === 1,
      JSON.stringify(items.map(i => ({ k: i.thread_key, d: i.draft, sb: i.sin_borrador }))));
  }
  // C6 — Pitch en un comentario: oculto, como el spam.
  {
    const uid = seedUser('c6@test.local', 'elnegocio', 'IGBIZ');
    const { state, deps } = makeDeps('elnegocio', 'IGBIZ', {
      media: [{ id: 'POST1', caption: 'el posteo', thumb: '', timestamp: iso(Date.now()) }],
      comments: [{ id: 'cm-pitch', text: TEXTO_INCIDENTE, username: 'confesionesdelagente1_', timestamp: iso(Date.now() - 3 * 60 * 1000), replies: [] }],
    });
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    const visible = B.getBandeja(db, uid).tandas.some(t => t.items.some(i => i.clase === 'oferta'));
    ok('C6 pitch en comentario → oculto (hide llamado), clase oferta, fuera de la revisión',
      !!it && it.estado === 'oculto' && it.clase === 'oferta' && it.draft === '' && state.hidden.includes('cm-pitch') && !visible && state.suggestCalls.length === 0,
      JSON.stringify({ estado: it && it.estado, clase: it && it.clase, hidden: state.hidden }));
  }
  // C7 — FRENO (3) con la puerta: lo nuevo-pero-viejo NO re-prepara; lo fresco SÍ.
  {
    const uid = seedUser('c7@test.local', 'elnegocio', 'IGBIZ');
    const tanda = db.prepare("INSERT INTO bandeja_tandas (user_id, group_key, kind, etiqueta) VALUES (?, 'dm:cv-c7', 'dm', '@leo.p')").run(uid);
    const tid = Number(tanda.lastInsertRowid);
    db.prepare(`INSERT INTO bandeja_items (tanda_id, user_id, source, thread_key, last_msg_id, author_username, text, draft, clase, estado)
      VALUES (?, ?, 'dm', 'cv-c7', 'm-c7-0', 'leo.p', 'hola', 'BORRADOR ORIGINAL', 'normal', 'pendiente')`).run(tid, uid);
    const w1 = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c7', 'leo.p', 'U7', { id: 'm-c7-1', text: '¿y a qué hora abren?', fromId: 'U7', fromUsername: 'leo.p', created_time: iso(Date.now() - 3 * H) })],
    });
    await B.pollBandeja(db, w1.deps, { onlyUser: uid });
    const tras1 = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C7 lo nuevo-pero-viejo NO re-prepara el borrador (queda el original, sin tocar)',
      tras1.draft === 'BORRADOR ORIGINAL' && tras1.last_msg_id === 'm-c7-0' && w1.state.suggestCalls.length === 0,
      JSON.stringify({ draft: tras1.draft, last: tras1.last_msg_id }));
    const w2 = makeDeps('elnegocio', 'IGBIZ', {
      convs: [conv('cv-c7', 'leo.p', 'U7', { id: 'm-c7-2', text: '¿tienen algo sin tacc?', fromId: 'U7', fromUsername: 'leo.p', created_time: iso(Date.now() - 60 * 1000) })],
    });
    await B.pollBandeja(db, w2.deps, { onlyUser: uid });
    const tras2 = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C7b lo nuevo-y-fresco SÍ re-prepara (el FRENO 3 sigue vivo)',
      /sin tacc/.test(tras2.draft || '') && tras2.last_msg_id === 'm-c7-2' && tras2.actualizado === 1 && w2.state.suggestCalls.length === 1,
      JSON.stringify({ draft: tras2.draft, last: tras2.last_msg_id }));
  }

  // ---------------------------------------------------------------- D
  console.log('\nD · Boot real: la vía admin de descarte');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-boot-'));
  const dbFile = path.join(tmpBoot, 'posta.db');
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpBoot,
    MEDIA_DIR: path.join(tmpBoot, 'media'), NODE_PATH: '/home/hatch/workspace/posta/node_modules',
    OPENAI_API_KEY: '', ADMIN_TOKEN: TOKEN,
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += String(d); });
  child.stderr.on('data', (d) => { bootLog += String(d); });
  async function reqJson(method, p, body) {
    const r = await fetch(`http://127.0.0.1:${PORT}${p}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json };
  }
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) up = true; } catch (e) {}
      if (!up) await sleep(1000);
    }
    ok('D0 el servidor levanta', up, bootLog.slice(-300));
    if (!CONTROL) {
      const ver = await reqJson('GET', '/api/version');
      ok('D0b /api/version = 20261105-v1488', !!ver.json && ver.json.build === '20261105-v1488', JSON.stringify(ver.json));
    }
    const reg = await reqJson('POST', '/api/auth/register', { email: 'bandeja-boot@test.local', password: 'secreta123' });
    ok('D1 registro del usuario de prueba', reg.status < 300, String(reg.status));
    const { DatabaseSync } = require('node:sqlite');
    const dbB = new DatabaseSync(dbFile);
    const uidB = dbB.prepare('SELECT id FROM users WHERE email = ?').get('bandeja-boot@test.local').id;
    const tB = dbB.prepare("INSERT INTO bandeja_tandas (user_id, group_key, kind, etiqueta) VALUES (?, 'dm:cv-boot', 'dm', '@confesionesdelagente1_')").run(uidB);
    const tidB = Number(tB.lastInsertRowid);
    const insIt = dbB.prepare(`INSERT INTO bandeja_items (tanda_id, user_id, source, thread_key, author_username, text, draft, clase, estado)
      VALUES (?, ?, 'dm', 'cv-boot', ?, ?, ?, 'normal', 'pendiente')`);
    const itemPend = Number(insIt.run(tidB, uidB, 'confesionesdelagente1_', TEXTO_INCIDENTE, 'Hola! Todo bien, ¿y vos? Suena interesante tu propuesta, pero dejame confirmarte algunos detalles. Te escribo por acá.').lastInsertRowid);
    const itemCerrado = Number(dbB.prepare(`INSERT INTO bandeja_items (tanda_id, user_id, source, thread_key, author_username, text, draft, clase, estado)
      VALUES (?, ?, 'dm', 'cv-boot-2', 'otro', 'hola', '', 'normal', 'ya_respondido')`).run(tidB, uidB).lastInsertRowid);
    const fila = (id) => dbB.prepare('SELECT * FROM bandeja_items WHERE id = ?').get(id);
    // La tabla del log nace con el primer logTeamAction (ensureSchema):
    // en la base, donde la ruta no existe, nunca nace — se lee tolerante.
    const logN = () => { try { return dbB.prepare("SELECT COUNT(*) AS n FROM support_team_log WHERE action = 'descartar_bandeja'").get().n; } catch (e) { return -1; } };

    const sinToken = await reqJson('POST', `/api/admin/bandeja/item/${itemPend}/descartar`, { motivo: 'x' });
    ok('D2 sin token admin: 403 y el ítem intacto', sinToken.status === 403 && fila(itemPend).estado === 'pendiente', String(sinToken.status));
    const tokenMalo = await reqJson('POST', `/api/admin/bandeja/item/${itemPend}/descartar?token=incorrecto`, { motivo: 'x' });
    ok('D3 token incorrecto: 403 y el ítem intacto', tokenMalo.status === 403 && fila(itemPend).estado === 'pendiente', String(tokenMalo.status));
    const r1 = await reqJson('POST', `/api/admin/bandeja/item/${itemPend}/descartar?token=${TOKEN}`, { motivo: 'incidente 2/12: pitch de spam con borrador de interés, el dueño ya decidió no responder', actor: 'bamboo' });
    ok('D4 el descarte admin cierra el ítem con su resolución registrada',
      r1.status === 200 && !!r1.json && r1.json.descartado === true && fila(itemPend).estado === 'descartado' && fila(itemPend).resolucion === 'descartado',
      JSON.stringify(r1.json));
    ok('D5 el descarte queda en el log del equipo (1 registro)', logN() === 1, String(logN()));
    const r2 = await reqJson('POST', `/api/admin/bandeja/item/${itemPend}/descartar?token=${TOKEN}`, { motivo: 'otra vez' });
    ok('D6 idempotente: repetir no duplica el registro', r2.status === 200 && !!r2.json && r2.json.ya_descartado === true && logN() === 1, JSON.stringify(r2.json));
    const r3 = await reqJson('POST', `/api/admin/bandeja/item/${itemCerrado}/descartar?token=${TOKEN}`, {});
    ok('D7 un ítem cerrado (ya_respondido) no se toca: 400', r3.status === 400 && fila(itemCerrado).estado === 'ya_respondido', String(r3.status));
    const r4 = await reqJson('POST', `/api/admin/bandeja/item/999999/descartar?token=${TOKEN}`, {});
    ok('D8 ítem inexistente: 404', r4.status === 404, String(r4.status));
    dbB.close();
  } catch (e) {
    ok('D* sin excepción en el boot', false, e.message);
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(500);
  }

  console.log(`\n== ${CONTROL ? 'CONTROL (base v1485)' : 'RELEASE v1488'}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('Fallos:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
