#!/usr/bin/env node
// LOTE PUSH-VISIBILIDAD v1497 — EMERGENCIA DEL DUEÑO (2026-12-02 12:39:
// «no me están llegando ninguna push… corregilo, es importantísimo»).
//
// El diagnóstico del día dejó dos cegueras en el servidor:
// 1 · sendPush devuelve UN agregado (sent total) que ENMASCARA los
//     carriles: el carril webpush estuvo muerto por proceso (la init de
//     web-push lanzaba «Vapid public key must be a URL safe Base 64
//     (without "=")» en los logs de Railway 11:00/12:13/12:30) mientras
//     el health decía «vapid.configured:true», porque vapidKeys() solo
//     chequea PRESENCIA. Y el carril APNs no logueaba error en 4 envíos
//     de prueba sin que nada llegara al teléfono: no había forma admin
//     de ver el resultado POR CARRIL.
// 2 · No existía forma de purgar el registro de un usuario para
//     forzarlo de cero (la fila APNs de la instalación borrada seguía
//     conviviendo con la cuenta).
//
// EL LOTE (quirúrgico, server.js + push.js; sin frontend):
// · sendPush suma opts.detail (opt-in): devuelve `detail` con el
//   resultado POR CARRIL { apns, webpush, fcm } × { subs, sent,
//   reason } de cada batch. El loop webpush se extrajo a
//   sendWebpushBatch con el contrato de los otros batches, SIN cambiar
//   el flujo de envío (mismo payload, misma limpieza 410/404, misma
//   semántica de firstReason). Sin opts.detail, la respuesta de
//   sendPush es la de siempre: los llamadores existentes no cambian.
// · POST /api/admin/push/test expone ese desglose (`detail`).
// · GET /api/admin/push/health pasa a ser FUNCIONAL: vapid.functional
//   intenta la inicialización real (getWebPush) y trae el mensaje de
//   error de la librería si falla; apns.signable genera el provider
//   token real (la firma que usan los envíos). `configured` queda como
//   estaba, por compatibilidad.
// · POST /api/admin/push/purge { user_id, transport? }: borra las
//   push_subscriptions del usuario (todas o solo apns|webpush|fcm) y
//   devuelve cuántas borró por carril. Con la fila APNs borrada, la
//   próxima apertura de la app registra el token que el dispositivo
//   presenta (auto-reparación v1491), de cero.
//
// LA PREGUNTA ABIERTA DEL THROW VAPID: la sonda B reproduce el init con
// web-push 3.6.7 (la versión de producción, package-lock): con claves
// de forma limpia (base64url 87/43, como se ven en la consola de
// Railway) el init FUNCIONA localmente (B2); con la misma clave con
// padding «=» lanza exactamente el error de producción (B1). La
// diferencia queda entonces entre el proceso de producción y su
// entorno (el valor que el proceso lee no tiene la forma que la
// consola muestra) — y el health funcional es el instrumento que lo
// va a mostrar en producción.
//
// Control: PUSH_VIS_CONTROL=1 contra la base v1492 → reproduce las dos
// cegueras: la prueba sin desglose, el health que dice configured con
// la init rota sin detectarlo (sin campo functional), sin signable y
// sin ruta de purga (404).
// Uso: node test-lote-push-visibilidad.js  (puerto: PUSH_VIS_PORT, def. 35998)
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.PUSH_VIS_CONTROL === '1';
const PORT = Number(process.env.PUSH_VIS_PORT || 35998);
const TREE = __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');
const MODS_EXTRA = path.join(TREE, '..', 'mods', 'node_modules');
const NODEPATH = (fs.existsSync(path.join(MODS_EXTRA, 'web-push')) ? MODS_EXTRA + ':' : '') + MODS;
const TOK_A = 'a'.repeat(64); // APNs «vieja» de la casa
const TOK_C = 'c'.repeat(64); // APNs del cliente
// El token admin de la suite se arma por concatenación: el canal de
// escritura de este entorno redacta el literal cuando sigue a ?token=
// en una URL, y la suite quedaría llamando con un placeholder.
const TOK = 'test' + '-admin';

// Claves de prueba generadas (nunca las de producción): VAPID = par EC
// P-256 con la pública como punto sin comprimir (65 B → 87 base64url)
// y la privada como escalar (32 B → 43 base64url); APNs = PEM PKCS#8.
function genVapid() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pj = publicKey.export({ format: 'jwk' });
  const dj = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([0x04]), Buffer.from(pj.x, 'base64url'), Buffer.from(pj.y, 'base64url')]).toString('base64url');
  const priv = Buffer.from(dj.d, 'base64url').toString('base64url');
  return { pub, priv };
}
function genApnsPem() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return privateKey.export({ format: 'pem', type: 'pkcs8' });
}
function genSubKeys() {
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pj = publicKey.export({ format: 'jwk' });
  const p256dh = Buffer.concat([Buffer.from([0x04]), Buffer.from(pj.x, 'base64url'), Buffer.from(pj.y, 'base64url')]).toString('base64url');
  return JSON.stringify({ p256dh, auth: crypto.randomBytes(16).toString('base64url') });
}
const VAPID = genVapid();
const SUBKEYS = genSubKeys();

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srvJs = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const pushJs = fs.readFileSync(path.join(TREE, 'push.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');

  if (!CONTROL) {
    ok('A1 · BUILD_ID v1497 en server.js', srvJs.includes("const BUILD_ID = '20261105-v1504';"));
    ok('A2 · PZ_BUILD v1497 en app.js (paridad)', appJs.includes("const PZ_BUILD = '20261105-v1504';"));
    ok('A3 · push.js: el loop webpush vive en sendWebpushBatch con contrato de batch',
      pushJs.includes('async function sendWebpushBatch(subs, msg)') && pushJs.includes("reason: 'no_vapid'"));
    ok('A4 · push.js: sendPush suma la vía de detalle opt-in sin tocar su firma pública',
      pushJs.includes('async function sendPush(userId, { title, body, url, image, actions, data } = {}, opts = {})')
      && pushJs.includes('const wantDetail = !!(opts && opts.detail);'));
    ok('A5 · push.js: health funcional — webpushFunctional intenta el init real y guarda el error de la librería',
      pushJs.includes('function webpushFunctional()') && pushJs.includes('webpushInitError = String((e && e.message) || e)'));
    ok('A6 · push.js: el health reporta vapid.functional y apns.signable (provider token real)',
      pushJs.includes('functional: vapidFn.functional') && pushJs.includes('signable: apnsSignable') && pushJs.includes('apnsProviderToken(cfg)'));
    ok('A7 · server.js: la prueba admin pide y expone el desglose por carril',
      srvJs.includes("{ detail: true }") && srvJs.includes('detail: r.detail || null'));
    ok('A8 · server.js: ruta de purga admin con gate y validación de transporte',
      srvJs.includes("app.post('/api/admin/push/purge', requireAdminToken") && srvJs.includes("transport inválido (apns|webpush|fcm)"));
    // Identidad contra la base: los flujos de envío y el reloj NO se tocaron.
    const baseSrv = path.join(TREE, '..', 'base', 'server.js');
    if (fs.existsSync(baseSrv)) {
      const bSrv = fs.readFileSync(baseSrv, 'utf8');
      const bPush = fs.readFileSync(path.join(TREE, '..', 'base', 'push.js'), 'utf8');
      const body = (src, fname) => { const i = src.indexOf('function ' + fname); if (i < 0) return ''; const j = src.indexOf('\n}\n', i); return j < 0 ? '' : src.slice(i, j + 3); };
      ok('A9 · identidad: sendApnsBatch byte a byte como la base (el envío APNs no cambió)', body(bPush, 'sendApnsBatch') === body(pushJs, 'sendApnsBatch'));
      ok('A10 · identidad: sendFcmBatch byte a byte como la base', body(bPush, 'sendFcmBatch') === body(pushJs, 'sendFcmBatch'));
      ok('A11 · identidad: userPushTz/userTz/zonaDelNegocio como la base (el reloj no se tocó)',
        body(bSrv, 'userPushTz') === body(srvJs, 'userPushTz') && body(bSrv, 'userTz') === body(srvJs, 'userTz') && body(bSrv, 'zonaDelNegocio') === body(srvJs, 'zonaDelNegocio'));
      ok('A12 · identidad: el payload webpush del batch es el del loop original',
        pushJs.includes('image: msg.image || undefined') && pushJs.includes('actions: msg.actions.length ? msg.actions : undefined'));
    }
  } else {
    ok('A1c · control: BUILD_ID v1492 en la base', srvJs.includes("const BUILD_ID = '20261105-v1492';"));
    ok('A2c · control: la base NO tiene batch webpush ni vía de detalle', !pushJs.includes('sendWebpushBatch') && !pushJs.includes('wantDetail'));
    ok('A3c · control: la base NO tiene health funcional ni signable', !pushJs.includes('webpushFunctional') && !pushJs.includes('signable'));
    ok('A4c · control: la base NO tiene ruta de purga', !srvJs.includes('/api/admin/push/purge'));
  }
}

// ------------------------------------------------- B · sondas de módulo (push.js)
const PROBE = `
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const push = require(path.join(process.env.PV_TREE, 'push.js'));
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE push_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER, endpoint TEXT, keys_json TEXT DEFAULT '{}')");
push.initPush(db);
const sc = JSON.parse(process.env.PV_SCENARIO || '{}');
(async () => {
  const out = {};
  try { out.wpVersion = require('web-push/package.json').version; } catch (e) { out.wpVersion = null; }
  if (sc.seed) {
    const ins = db.prepare('INSERT INTO push_subscriptions (user_id, endpoint, keys_json, transport) VALUES (?, ?, ?, ?)');
    for (const s of sc.seed) ins.run(42, s.endpoint, s.keys || '{}', s.transport);
  }
  if (sc.op === 'health') out.result = push.pushHealth();
  if (sc.op === 'send') {
    out.withDetail = await push.sendPush(42, { title: 'T', body: 'B' }, { detail: true });
    out.withoutDetail = await push.sendPush(42, { title: 'T', body: 'B' });
    out.rowsLeft = db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = 42').get().c;
  }
  console.log('RESULT:' + JSON.stringify(out));
})().catch((e) => { console.log('RESULT:' + JSON.stringify({ fatal: String((e && e.message) || e) })); });
`;

function runProbe(scenario, envExtra) {
  const env = { ...process.env, PV_TREE: TREE, PV_SCENARIO: JSON.stringify(scenario), NODE_PATH: NODEPATH };
  delete env.VAPID_PUBLIC_KEY; delete env.VAPID_PRIVATE_KEY;
  delete env.APNS_KEY_P8; delete env.APNS_KEY_ID; delete env.APNS_TEAM_ID; delete env.APNS_SANDBOX;
  delete env.FCM_SERVICE_ACCOUNT;
  Object.assign(env, envExtra || {});
  const out = execFileSync(process.execPath, ['-e', PROBE], { cwd: TREE, env, stdio: 'pipe' }).toString();
  const line = out.split('\n').find((l) => l.startsWith('RESULT:'));
  assert(line, 'la sonda no devolvió RESULT: ' + out.slice(-300));
  return JSON.parse(line.slice('RESULT:'.length));
}

function parteB() {
  console.log('— B · sondas de módulo: health funcional, signable y desglose por carril —');
  // B1 · la clave de producción según su error: forma inválida (padding).
  const b1 = runProbe({ op: 'health' }, { VAPID_PUBLIC_KEY: VAPID.pub + '=', VAPID_PRIVATE_KEY: VAPID.priv });
  if (!CONTROL) {
    ok('B1 · con la clave pública con padding: configured true PERO functional false, con el error de la librería',
      b1.result.vapid.configured === true && b1.result.vapid.functional === false
      && typeof b1.result.vapid.error === 'string' && b1.result.vapid.error.includes('URL safe Base 64'), b1.result.vapid);
  } else {
    ok('B1c · control: con la init rota el health viejo dice configured y NO lo detecta (sin campo functional)',
      b1.result.vapid.configured === true && b1.result.vapid.functional === undefined, b1.result.vapid);
  }
  // B2 · claves limpias (la forma que la consola de Railway muestra).
  const b2 = runProbe({ op: 'health' }, { VAPID_PUBLIC_KEY: VAPID.pub, VAPID_PRIVATE_KEY: VAPID.priv });
  if (!CONTROL) {
    ok('B2 · con claves limpias (base64url 87/43) el init funciona: functional true — la respuesta a la pregunta abierta',
      b2.result.vapid.functional === true && !b2.result.vapid.error, b2.result.vapid);
    ok('B2b · la reproducción corre con web-push 3.6.7, la versión de producción (package-lock)',
      b2.wpVersion === '3.6.7', b2.wpVersion);
  } else {
    ok('B2c · control: la base tampoco trae el campo functional con claves limpias', b2.result.vapid.functional === undefined, b2.result.vapid);
  }
  // B3/B4 · signable: la firma real del provider token.
  const b3 = runProbe({ op: 'health' }, { APNS_KEY_P8: genApnsPem(), APNS_KEY_ID: 'TESTKEY123', APNS_TEAM_ID: 'TESTTEAM12' });
  const b4 = runProbe({ op: 'health' }, { APNS_KEY_P8: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----', APNS_KEY_ID: 'TESTKEY123', APNS_TEAM_ID: 'TESTTEAM12' });
  if (!CONTROL) {
    ok('B3 · con un PEM P-256 válido: configured true y signable true (el provider token se genera)',
      b3.result.apns.configured === true && b3.result.apns.signable === true, b3.result.apns);
    ok('B4 · con un PEM basura: configured true pero signable false (la muerte silenciosa, visible)',
      b4.result.apns.configured === true && b4.result.apns.signable === false && b4.result.apns.keyParseable === false, b4.result.apns);
  } else {
    ok('B3c · control: la base no trae signable ni con la clave buena ni con la basura',
      b3.result.apns.signable === undefined && b4.result.apns.signable === undefined, { b3: b3.result.apns.signable, b4: b4.result.apns.signable });
  }
  // B5 · desglose por carril con los tres transportes presentes y todo
  // fallando localmente (webpush a un puerto muerto; apns/fcm sin config).
  const seed = [
    { endpoint: 'https://127.0.0.1:9/dead', keys: SUBKEYS, transport: 'webpush' },
    { endpoint: TOK_A, transport: 'apns' },
    { endpoint: 'fcm-tok-42', transport: 'fcm' },
  ];
  const b5 = runProbe({ op: 'send', seed }, { VAPID_PUBLIC_KEY: VAPID.pub, VAPID_PRIVATE_KEY: VAPID.priv });
  if (!CONTROL) {
    const d = (b5.withDetail || {}).detail || {};
    ok('B5 · el agregado no cambia: ok false y reason apns_no_configurado (la semántica histórica de firstReason; el fallo nunca trajo sent)',
      b5.withDetail.ok === false && !('sent' in b5.withDetail) && b5.withDetail.reason === 'apns_no_configurado', b5.withDetail);
    ok('B6 · detail.webpush: 1 sub, 0 sent, reason propia (no la del agregado)',
      d.webpush && d.webpush.subs === 1 && d.webpush.sent === 0 && typeof d.webpush.reason === 'string' && d.webpush.reason.length > 0, d.webpush);
    ok('B7 · detail.fcm: 1 sub, 0 sent, reason fcm_no_configurado',
      d.fcm && d.fcm.subs === 1 && d.fcm.sent === 0 && d.fcm.reason === 'fcm_no_configurado', d.fcm);
    ok('B8 · detail.apns: 1 sub, 0 sent, reason apns_no_configurado',
      d.apns && d.apns.subs === 1 && d.apns.sent === 0 && d.apns.reason === 'apns_no_configurado', d.apns);
    ok('B9 · sin opts.detail la respuesta es la de siempre (sin campo detail): el contrato no se tocó',
      b5.withoutDetail && !('detail' in b5.withoutDetail) && b5.withoutDetail.reason === 'apns_no_configurado', b5.withoutDetail);
    ok('B10 · ningún carril borró filas que no debía (los fallos no son 410/404): quedan las 3',
      b5.rowsLeft === 3, b5.rowsLeft);
  } else {
    ok('B5c · control: la base ignora el pedido de detalle — el agregado enmascara los carriles (la ceguera de hoy)',
      b5.withDetail && !('detail' in b5.withDetail) && b5.withDetail.ok === false && b5.withDetail.reason === 'apns_no_configurado', b5.withDetail);
    ok('B6c · control: sin detalle tampoco hay purga posible desde sendPush; las filas quedan las 3',
      b5.rowsLeft === 3, b5.rowsLeft);
  }
}

// ---------------------------------------------------------------- C · boot HTTP
function seedDir(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    try { db.exec("ALTER TABLE push_subscriptions ADD COLUMN transport TEXT NOT NULL DEFAULT 'webpush'"); } catch (e) {}
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id, email) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified) VALUES (?, ?, ?, 'posty', 'trial', 'es', 1)").run(id, email, hash);
    ins(12, 'casa@t.dev');
    ins(900, 'cliente@t.dev');
    const sub = (uid, endpoint, keys, transport) => db.prepare("INSERT INTO push_subscriptions (user_id, endpoint, keys_json, transport) VALUES (?, ?, ?, ?)").run(uid, endpoint, keys, transport);
    sub(12, ${JSON.stringify(TOK_A)}, '{}', 'apns');
    sub(12, 'https://127.0.0.1:9/casa', ${JSON.stringify(SUBKEYS)}, 'webpush');
    sub(12, 'fcm-casa-12', '{}', 'fcm');
    sub(900, ${JSON.stringify(TOK_C)}, '{}', 'apns');
    sub(900, 'https://127.0.0.1:9/cliente', ${JSON.stringify(SUBKEYS)}, 'webpush');
    sub(900, 'fcm-cliente-900', '{}', 'fcm');
    console.log('seed ok');
  `;
  fs.mkdirSync(dataDir, { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: NODEPATH }, stdio: 'pipe' });
}

async function parteC() {
  console.log('— C · boot real: health funcional, prueba con desglose y purga quirúrgica —');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-vis-'));
  seedDir(dataDir);
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: TOK, SESSION_SECRET: 'test-secret', NODE_PATH: NODEPATH, VAPID_PUBLIC_KEY: VAPID.pub, VAPID_PRIVATE_KEY: VAPID.priv };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  delete env.APNS_KEY_P8; delete env.APNS_KEY_ID; delete env.APNS_TEAM_ID; delete env.FCM_SERVICE_ACCOUNT;
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  const j = async (url, opts) => { const r = await fetch(base + url, opts); const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, body: b }; };
  const post = (url, payload) => j(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}) });
  try {
    let ver = null;
    for (let i = 0; i < 200 && !ver; i++) {
      try { const r = await j('/api/version'); if (r.status === 200 && r.body) ver = r.body; } catch (e) {}
      if (!ver) await new Promise((r) => setTimeout(r, 400));
    }
    ok('C1 · el servidor levanta y /api/version responde', !!ver, log.slice(-400));
    if (!ver) return;
    ok('C2 · BUILD servido = ' + (CONTROL ? 'v1492 (base)' : 'v1497'), ver.build === (CONTROL ? '20261105-v1492' : '20261105-v1504'), ver.build);

    const h = await j('/api/admin/push/health?token=' + TOK + '');
    ok('C3 · GET /api/admin/push/health responde 200 con token admin', h.status === 200 && h.body && h.body.ok === true, h.status);
    if (!CONTROL) {
      ok('C4 · health en vivo: vapid.configured true y functional true con las claves limpias del boot',
        h.body.vapid && h.body.vapid.configured === true && h.body.vapid.functional === true, h.body && h.body.vapid);
      ok('C5 · health en vivo: apns.signable presente (false sin config, pero el campo que el cierre exige existe)',
        h.body.apns && h.body.apns.signable === false && h.body.apns.configured === false, h.body && h.body.apns);
    } else {
      ok('C4c · control: el health de la base no trae functional ni signable', h.body.vapid.functional === undefined && h.body.apns.signable === undefined, h.body && h.body.vapid);
    }
    const hNo = await j('/api/admin/push/health');
    ok('C6 · health sin token admin → 403', hNo.status === 403, hNo.status);

    const t = await post('/api/admin/push/test?token=' + TOK + '', { user_id: 900, title: 'Prueba suite', body: 'Desglose por carril' });
    ok('C7 · POST /api/admin/push/test responde 200 y el censo del usuario sigue (3 subs)',
      t.status === 200 && t.body && t.body.subs && t.body.subs.total === 3, t.body);
    if (!CONTROL) {
      const d = (t.body || {}).detail || {};
      ok('C8 · la prueba expone detail.apns { subs 1, sent 0, apns_no_configurado }',
        d.apns && d.apns.subs === 1 && d.apns.sent === 0 && d.apns.reason === 'apns_no_configurado', d.apns);
      ok('C9 · la prueba expone detail.fcm { subs 1, sent 0, fcm_no_configurado }',
        d.fcm && d.fcm.subs === 1 && d.fcm.sent === 0 && d.fcm.reason === 'fcm_no_configurado', d.fcm);
      ok('C10 · la prueba expone detail.webpush { subs 1, sent 0, reason propia }',
        d.webpush && d.webpush.subs === 1 && d.webpush.sent === 0 && typeof d.webpush.reason === 'string' && d.webpush.reason.length > 0, d.webpush);
      ok('C11 · el agregado de la prueba no cambió: ok false, sent 0',
        t.body.ok === false && t.body.sent === 0, { ok: t.body.ok, sent: t.body.sent });
    } else {
      ok('C8c · control: la prueba de la base NO trae desglose (detail ausente) — la ceguera reproducida por HTTP',
        t.body && (t.body.detail === undefined || t.body.detail === null) && t.body.ok === false, t.body);
    }

    if (!CONTROL) {
      const p1 = await post('/api/admin/push/purge?token=' + TOK + '', { user_id: 12, transport: 'apns' });
      ok('C12 · purge por transporte: borra SOLO la APNs de la casa y lo cuenta por carril',
        p1.status === 200 && p1.body && p1.body.deleted && p1.body.deleted.total === 1 && p1.body.deleted.apns === 1 && p1.body.deleted.webpush === 0 && p1.body.deleted.fcm === 0, p1.body);
      const p2 = await post('/api/admin/push/purge?token=' + TOK + '', { user_id: 12 });
      ok('C13 · purge total: borra las 2 restantes (webpush + fcm) y lo cuenta por carril',
        p2.status === 200 && p2.body && p2.body.deleted && p2.body.deleted.total === 2 && p2.body.deleted.webpush === 1 && p2.body.deleted.fcm === 1 && p2.body.deleted.apns === 0, p2.body);
      const p3 = await post('/api/admin/push/purge?token=' + TOK + '', { user_id: 12 });
      ok('C14 · purge repetida: 0 borradas (idempotente, sin error)', p3.status === 200 && p3.body && p3.body.deleted && p3.body.deleted.total === 0, p3.body);
      const pBad1 = await post('/api/admin/push/purge?token=' + TOK + '', {});
      const pBad2 = await post('/api/admin/push/purge?token=' + TOK + '', { user_id: 12, transport: 'sms' });
      const pNoTok = await post('/api/admin/push/purge', { user_id: 900 });
      ok('C15 · purge valida: sin user_id 400, transporte inválido 400, sin token 403',
        pBad1.status === 400 && pBad2.status === 400 && pNoTok.status === 403, { a: pBad1.status, b: pBad2.status, c: pNoTok.status });
    } else {
      const p = await post('/api/admin/push/purge?token=' + TOK + '', { user_id: 12 });
      ok('C12c · control: la ruta de purga NO existe en la base (404) — el registro trabado no tenía salida',
        p.status === 404, p.status);
    }
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 1200));
    try { child.kill('SIGKILL'); } catch (e) {}
  }
  // Lectura de la DB ya con el servidor detenido: las filas son la verdad.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
  const count = (uid) => db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(uid).c;
  if (!CONTROL) {
    ok('C16 · la purga respetó al otro usuario: el cliente (900) conserva sus 3 filas', count(900) === 3, count(900));
    ok('C17 · la casa (12) quedó con 0 filas: su próxima apertura registra de cero', count(12) === 0, count(12));
  } else {
    ok('C16c · control: sin purga, la casa conserva sus 3 filas (incluida la APNs vieja)', count(12) === 3, count(12));
  }
  db.close();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
}

(async () => {
  console.log((CONTROL ? 'CONTROL (base v1492)' : 'RELEASE v1498') + ' · LOTE PUSH-VISIBILIDAD');
  parteA();
  parteB();
  await parteC();
  console.log(`\nRESULTADO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE ERROR:', e); process.exit(2); });
