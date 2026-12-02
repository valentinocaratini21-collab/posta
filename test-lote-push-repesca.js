// test-lote-push-repesca.js — LOTE PUSH-REPESCA v1467
// (orden Valentino 1/12 11:31 «Armalo así», sobre el diagnóstico
// verificado de la mañana: la push de las 9:00 no llegó porque
// morning-post-push.js solo intentaba dentro de la ventana
// 9:00–10:00 y, sin posteo armado a esa hora, el aviso se perdía
// sin repesca — el posteo de la casa se cargó 12:08.)
//
// §A · estáticos sobre el árbol: sellos del lote, la ruta admin
// nueva, el cableado tzOf en scheduler, los motivos del estado.
// §B · el módulo contra una DB sqlite temporal con pushFn espía:
// la línea de tiempo de un día real — ventana, carga tardía con
// repesca, publicación sin aviso, sin suscripción, dedup — y el
// estado consultable motivo por motivo; la zona del negocio manda
// sobre la del aparato.
// §C · boot real del árbol: /api/version con el sello nuevo y el
// endpoint GET /api/admin/push/morning vivo (403 sin token, 200
// con token, forma del estado).
//
// Uso: node test-lote-push-repesca.js — sale 0 si pasa.
'use strict';
process.env.TZ = 'UTC';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + String(extra).slice(0, 300) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ================= §A · estáticos =================
console.log('\n— A. Estáticos —');
const srvJs = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const schJs = fs.readFileSync(path.join(ROOT, 'scheduler.js'), 'utf8');
const mppJs = fs.readFileSync(path.join(ROOT, 'morning-post-push.js'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

ok(srvJs.includes("const BUILD_ID = '20261105-v1503';"), 'A1 · BUILD_ID v1497 en server.js (re-anclado por PUSH-VISIBILIDAD v1497)');
ok(appJs.includes("const PZ_BUILD = '20261105-v1503';"), 'A2 · PZ_BUILD v1497 en app.js (paridad, re-anclado)');
ok(idxEs.includes('app.js?v=1064'), 'A3 · app.js?v=1064 en el index ES (re-anclado)');
ok(idxEs.includes('styles.css?v=20261490'), 'A4 · styles.css no lo toca este lote (queda el ?v= del HEAD, 20261490 de FEED-COMO-INSTAGRAM v1490)');
ok(srvJs.includes("app.get('/api/admin/push/morning', requireAdminToken"), 'A5 · ruta GET /api/admin/push/morning tras requireAdminToken');
ok(srvJs.includes('morningPostPush.morningPushStatus(db, { tzOf: userPushTz })'), 'A6 · el endpoint sirve morningPushStatus con tzOf = userPushTz (zona efectiva de la push — re-pin PUSH-HORA-ARGENTINA v1491: antes userTz)');
ok(schJs.includes('tzOf: tzOfFn') && schJs.includes("typeof srv.userPushTz === 'function'"), 'A7 · el barrido matutino pasa tzOf (srv.userPushTz — re-pin PUSH-HORA-ARGENTINA v1491: antes srv.userTz) al módulo');
ok(mppJs.includes('function morningPushStatus') && mppJs.includes('function inCatchUpWindow') && mppJs.includes('function resolveTz'), 'A8 · el módulo define morningPushStatus, inCatchUpWindow y resolveTz');
for (const m of ['sin_post_hoy', 'sin_suscripcion', 'publicacion_detenida', 'no_enviada']) {
  ok(mppJs.includes("'" + m + "'"), 'A9 · motivo «' + m + '» presente en el módulo');
}
{
  const rz = mppJs.slice(mppJs.indexOf('function resolveTz'), mppJs.indexOf('function resolveTz') + 700);
  ok(rz.indexOf('o.tzOf') >= 0 && rz.indexOf('o.tzOf') < rz.indexOf('SELECT timezone FROM settings'), 'A10 · resolveTz: el resolutor del negocio va PRIMERO y settings es respaldo');
}
ok(srvJs.includes('elegirMejorPosteoSemana') && srvJs.includes('function zonaDelNegocio'), 'A11 · censo ajeno: la fuente única de recomendación y zonaDelNegocio siguen en server.js');
ok(appJs.includes('todos los meses') && appJs.includes('pzCuraEnSesion'), 'A12 · censo ajeno en app.js: referidos recurrente y la cura en sesión siguen vivos');

// ================= §B · módulo con DB temporal =================
console.log('\n— B. Módulo (línea de tiempo de un día) —');
const { DatabaseSync } = require('node:sqlite');
const MPP = require(path.join(ROOT, 'morning-post-push.js'));

const ART = 'America/Argentina/Buenos_Aires';
const DIA = '2026-12-01';
const T0905 = new Date(DIA + 'T12:05:00.000Z'); // 09:05 ART
const T1245 = new Date(DIA + 'T15:45:00.000Z'); // 12:45 ART
const T1330 = new Date(DIA + 'T16:30:00.000Z'); // 13:30 ART
const T1905 = new Date(DIA + 'T22:05:00.000Z'); // 19:05 ART
const SALE_19 = DIA + 'T22:00:00.000Z'; // 19:00 ART

const tmpB = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-repesca-b-'));
const db = new DatabaseSync(path.join(tmpB, 'test.db'));
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, lang TEXT, publishing_stopped INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0);
CREATE TABLE settings (user_id INTEGER, timezone TEXT);
CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, status TEXT, scheduled_at TEXT, image_path TEXT, media_type TEXT, approval TEXT);
CREATE TABLE push_subscriptions (user_id INTEGER, transport TEXT);`);
const insUser = db.prepare('INSERT INTO users (id, lang, publishing_stopped, is_guest) VALUES (?, ?, ?, ?)');
const insSub = db.prepare('INSERT INTO push_subscriptions (user_id, transport) VALUES (?, ?)');
const insPost = db.prepare('INSERT INTO posts (id, user_id, status, scheduled_at, image_path, media_type, approval) VALUES (?, ?, ?, ?, ?, ?, ?)');
// U1: suscripto + posteo armado antes de las 9:00 · U2: suscripto, su
// posteo se carga 12:30 · U3: posteo hoy SIN suscripción · U4:
// suscripto con publicación detenida · U6: suscripto sin posteo hoy
// · U7: suscripto con el posteo de hoy YA publicado a mano.
insUser.run(1, 'es', 0, 0); insSub.run(1, 'apns'); insPost.run(101, 1, 'scheduled', SALE_19, '/media/p101.jpg', 'image', 'pending');
insUser.run(2, 'es', 0, 0); insSub.run(2, 'apns');
insUser.run(3, 'es', 0, 0); insPost.run(103, 3, 'scheduled', SALE_19, '/media/p103.jpg', 'image', 'pending');
insUser.run(4, 'es', 1, 0); insSub.run(4, 'apns'); insPost.run(104, 4, 'scheduled', SALE_19, '/media/p104.jpg', 'image', 'pending');
insUser.run(6, 'es', 0, 0); insSub.run(6, 'webpush');
insUser.run(7, 'es', 0, 0); insSub.run(7, 'apns'); insPost.run(107, 7, 'published', SALE_19, '/media/p107.jpg', 'image', 'pending');
// U5: tiene posteo hoy pero su suscripción recién aparece a la
// tarde (nadie pudo avisarle a la mañana); U8: negocio en ART con
// el aparato en Nueva York (se suma para la prueba de zona).
insUser.run(5, 'es', 0, 0); insPost.run(105, 5, 'scheduled', SALE_19, '/media/p105.jpg', 'image', 'pending');
insUser.run(8, 'es', 0, 0);
db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?)').run(8, 'America/New_York');

const calls = [];
const pushFn = async (uid, payload) => { calls.push({ uid, payload }); return { ok: true, sent: 1 }; };
const tzOf = (uid) => (uid === 8 ? ART : ART); // todas las cuentas de la suite son negocios ART
const sentTo = (uid) => calls.filter((c) => c.uid === uid);
const rows = () => db.prepare('SELECT user_id, day_key, post_id FROM morning_post_push ORDER BY user_id').all();

async function main() {
  // B0 · la ventana de repesca, unidad por unidad
  const post19 = { scheduled_at: SALE_19 };
  ok(MPP.inCatchUpWindow(new Date(DIA + 'T13:30:00.000Z'), ART, post19) === true, 'B0a · 10:30 ART con posteo a las 19:00 → repesca corre');
  ok(MPP.inCatchUpWindow(T0905, ART, post19) === false, 'B0b · 09:05 ART es ventana, no repesca');
  ok(MPP.inCatchUpWindow(T1905, ART, post19) === false, 'B0c · 19:05 ART, pasada la publicación → repesca cerrada');
  ok(MPP.inCatchUpWindow(new Date(DIA + 'T11:00:00.000Z'), ART, post19) === false, 'B0d · 08:00 ART, antes de la ventana → sin repesca');
  ok(MPP.resolveTz(db, 8, { tzOf: () => ART }) === ART, 'B0e · resolveTz con resolutor: manda la zona del negocio');
  ok(MPP.resolveTz(db, 8, {}) === 'America/New_York', 'B0f · resolveTz sin resolutor: respaldo settings.timezone');

  // B1 · barrido 09:05 (ventana): solo U1 recibe; su texto y su
  // aterrizaje son los de siempre; la fila queda marcada.
  let r = await MPP.sendMorningPostPush(db, { now: T0905, pushFn, tzOf });
  ok(r.sent === 1 && r.catchup === 0, 'B1a · 09:05 → 1 envío, 0 por repesca', JSON.stringify(r));
  ok(sentTo(1).length === 1 && sentTo(2).length === 0 && sentTo(4).length === 0 && sentTo(7).length === 0, 'B1b · solo U1 (U2 sin posteo, U4 detenida, U7 ya publicado)');
  const p1 = sentTo(1)[0] && sentTo(1)[0].payload;
  ok(p1 && p1.body === 'Hoy sale este — sale a las 19:00' && p1.url === '/#/app/post/101', 'B1c · texto y aterrizaje de siempre (detalle del posteo, hora real)');
  ok(rows().length === 1 && Number(rows()[0].post_id) === 101 && rows()[0].day_key === DIA, 'B1d · fila durable marcada para U1');

  // B2 · el posteo de U2 se carga 12:30; el barrido 12:45 REPESCA.
  insPost.run(102, 2, 'scheduled', SALE_19, '/media/p102.jpg', 'image', 'pending');
  r = await MPP.sendMorningPostPush(db, { now: T1245, pushFn, tzOf });
  ok(r.sent === 1 && r.catchup === 1, 'B2a · 12:45 → la repesca manda el aviso de U2', JSON.stringify(r));
  const p2 = sentTo(2)[0] && sentTo(2)[0].payload;
  ok(p2 && p2.body === 'Hoy sale este — sale a las 19:00' && p2.url === '/#/app/post/102', 'B2b · la repesca usa el MISMO texto y el MISMO aterrizaje');
  ok(sentTo(1).length === 1, 'B2c · U1 no recibe duplicado en la repesca');

  // B3 · estado consultable a las 12:45, motivo por motivo.
  const st = MPP.morningPushStatus(db, { now: T1245, tzOf });
  const byId = {}; for (const e of st.users) byId[e.user_id] = e;
  ok(st.ok === true && byId[1] && byId[1].enviada === true && byId[1].post_id === 101 && byId[1].motivo === null, 'B3a · U1: enviada con su post_id');
  ok(byId[2] && byId[2].enviada === true && byId[2].post_id === 102, 'B3b · U2: enviada (por repesca, misma fila)');
  ok(byId[3] && byId[3].enviada === false && byId[3].motivo === 'sin_suscripcion', 'B3c · U3: sin_suscripcion (tiene posteo, ningún dispositivo)');
  ok(byId[4] && byId[4].motivo === 'publicacion_detenida', 'B3d · U4: publicacion_detenida');
  ok(byId[6] && byId[6].motivo === 'sin_post_hoy', 'B3e · U6: sin_post_hoy');
  ok(byId[5] && byId[5].motivo === 'sin_suscripcion' && byId[5].en_repesca === false, 'B3f · U5 (todavía sin suscripción): sin_suscripcion');

  // B4 · la zona del NEGOCIO manda: U8 entra con suscripción y
  // posteo; a las 13:30 UTC son 10:30 en ART (repesca) y 08:30 en
  // Nueva York (antes de la ventana): si manda el aparato, no sale.
  insSub.run(8, 'apns'); insPost.run(108, 8, 'scheduled', SALE_19, '/media/p108.jpg', 'image', 'pending');
  r = await MPP.sendMorningPostPush(db, { now: T1330, pushFn, tzOf });
  ok(sentTo(8).length === 1 && r.catchup === 1, 'B4 · con la zona del negocio (ART) la repesca sale; con la del aparato (NY) no saldría', JSON.stringify(r));

  // B5 · 19:05: la hora de publicación ya pasó. U5 recién ahora
  // tiene suscripción: su posteo nunca fue avisado y ya no se
  // avisa. Nadie recibe nada en este barrido.
  insSub.run(5, 'apns');
  const before = calls.length;
  r = await MPP.sendMorningPostPush(db, { now: T1905, pushFn, tzOf });
  ok(r.sent === 0 && calls.length === before && sentTo(5).length === 0, 'B5a · posteo ya publicado/pasada su hora sin aviso → el aviso NO sale');
  const st2 = MPP.morningPushStatus(db, { now: T1905, tzOf });
  const byId2 = {}; for (const e of st2.users) byId2[e.user_id] = e;
  ok(byId2[5] && byId2[5].enviada === false && byId2[5].motivo === 'no_enviada' && byId2[5].en_repesca === false, 'B5b · U5 queda registrado como no_enviada, repesca cerrada');
  ok(rows().length === 3, 'B5c · filas durables del día: exactamente 3 (U1, U2, U8) — ningún duplicado en todo el día');

  // ================= §C · boot real =================
  console.log('\n— C. Boot real del árbol —');
  const PORT = 34931;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-repesca-c-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  const srv = spawn('node', ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  try {
    let version = null;
    for (let i = 0; i < 60 && !version; i++) {
      try { const rr = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (rr.ok) version = await rr.json(); } catch (e) {}
      if (!version) await sleep(500);
    }
    ok(!!version && version.build === '20261105-v1503', 'C1 · el servidor del árbol bootea con BUILD 20261105-v1503 (re-anclado)', version ? String(version.build) : 'sin boot');
    if (version) {
      const noTok = await fetch(`http://127.0.0.1:${PORT}/api/admin/push/morning`);
      ok(noTok.status === 403, 'C2 · el endpoint sin token admin → 403');
      const conTok = await fetch(`http://127.0.0.1:${PORT}/api/admin/push/morning?token=suite-token`);
      const body = await conTok.json().catch(() => null);
      ok(conTok.status === 200 && body && body.ok === true && Array.isArray(body.users), 'C3 · el endpoint con token → 200 con el estado (ok + users[])');
      const health = await fetch(`http://127.0.0.1:${PORT}/api/admin/push/health?token=suite-token`);
      ok(health.status === 200, 'C4 · la ruta vecina /api/admin/push/health sigue viva');
    }
  } finally {
    try { srv.kill('SIGTERM'); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
    try { fs.rmSync(tmpB, { recursive: true, force: true }); } catch (e) {}
    try { db.close(); } catch (e) {}
  }

  console.log(`\n=== PUSH-REPESCA: ${pass} ok · ${fail} MAL ===`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.log('  MAL · excepción:', e && e.message); process.exit(1); });
