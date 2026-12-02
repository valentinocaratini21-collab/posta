#!/usr/bin/env node
// LOTE PUSH-HORA-ARGENTINA v1491 — orden del dueño 2026-12-02 11:22:
// «En argentina, la push tiene que ser 9am de argentina y 7pm de
// argentina» + «Asegurate de que funcionen las push notifications» +
// ampliación del mismo día: NO existe un control «Activar
// notificaciones» encontrable en Ajustes («En ningun lado aparece»
// → «Hay que agregar eso»).
//
// FRENTE 1 · RELOJ DESACOPLADO: users.push_tz manda SOLO sobre el
// reloj de la push de la mañana cuando trae una zona válida
// (userPushTz en server.js; el barrido de scheduler.js y el endpoint
// admin lo usan). La casa (12 ES · 138 EN) queda sembrada en
// America/Argentina/Buenos_Aires desde db.js, SIN tocar
// business_country (su país sigue US y su riel Stripe: el campo del
// riel no se escribe en ninguna parte del lote). Sin override, todo
// sigue como HORA-DEL-NEGOCIO (30/11): la push sigue al negocio.
// La push de «posteo subido» (19:00) NO usa zona: sale al momento de
// publicar en scheduler.js (evento, sin reloj propio) — el override
// no la toca y esta suite lo deja asentado (su hora la fija el
// scheduled_at del posteo, no un barrido).
//
// FRENTE 2 · NOTIFICACIONES ENCONTRABLES Y TOKEN VIVO:
// · Ajustes gana la fila «Notificaciones» en el menú (Cómo trabaja
//   Posty) con el estado REAL de este dispositivo (pzPushDeviceState
//   en app.js: permiso de este aparato + si ESTE aparato registró su
//   token), y el bloque de la sección usa ese mismo estado: permiso
//   dado sin registro muestra el botón «Registrar este teléfono» /
//   "Register this phone" (antes el servidor con una fila vieja
//   hacía decir «activadas» y no había botón: el hueco del dueño).
// · Auto-reparación: refreshSession llama pzPushRefreshOnOpen (con
//   sesión y permiso concedido, el dispositivo vuelve a presentar su
//   token al abrir) y POST /api/push/subscribe RETIRA las demás
//   filas nativas del mismo transporte del usuario al registrar:
//   la fila viva es la que el dispositivo presenta; borrar y
//   reinstalar nunca más deja al servidor apuntando a un token
//   muerto. Las webpush no se tocan.
//
// Control: PUSH_HORA_CONTROL=1 contra la base v1490 → reproduce el
// día del dueño: la casa sale 11:00 ART (9:00 NY), sin userPushTz,
// sin push_tz, sin fila «Notificaciones» y el subscribe deja las dos
// filas APNs conviviendo (la vieja nunca se retira).
// Uso: node test-lote-push-hora-argentina.js  (puerto: PUSH_HORA_PORT, def. 35997)
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.PUSH_HORA_CONTROL === '1';
const PORT = Number(process.env.PUSH_HORA_PORT || 35997);
const TREE = __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');
const ART = 'America/Argentina/Buenos_Aires';
const NY = 'America/New_York';
const TOK_A = 'a'.repeat(64); // token APNs «viejo» de la casa (instalación anterior)
const TOK_B = 'b'.repeat(64); // token APNs nuevo que presenta el dispositivo
const TOK_C = 'c'.repeat(64); // token APNs de un cliente (no se toca)
const FCM_OLD = 'fcm-old-token-900-aaaaaaaa';
const FCM_NEW = 'fcm-new-token-900-bbbbbbbb';

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srvJs = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const schJs = fs.readFileSync(path.join(TREE, 'scheduler.js'), 'utf8');
  const dbJs = fs.readFileSync(path.join(TREE, 'db.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
  const ajJs = fs.readFileSync(path.join(TREE, 'public', 'chunk-ajustes.js'), 'utf8');
  const idxEs = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

  if (!CONTROL) {
    ok('A1 · BUILD_ID v1491 en server.js', srvJs.includes("const BUILD_ID = '20261105-v1491';"));
    ok('A2 · PZ_BUILD v1491 en app.js (paridad)', appJs.includes("const PZ_BUILD = '20261105-v1491';"));
    ok('A3 · app.js?v=1064 en el index ES', idxEs.includes('app.js?v=1064'));
    ok('A4 · db.js suma la columna push_tz sin default de zona', dbJs.includes('ALTER TABLE users ADD COLUMN push_tz TEXT DEFAULT \'\''));
    ok('A5 · db.js siembra SOLO la casa (12, 138) en hora argentina y solo sobre el vacío',
      dbJs.includes("UPDATE users SET push_tz = 'America/Argentina/Buenos_Aires' WHERE id IN (12, 138) AND COALESCE(push_tz, '') = ''"));
    ok('A6 · server.js define userPushTz: el override válido manda, si no userTz',
      srvJs.includes('function userPushTz(uid)') && srvJs.includes('SELECT push_tz FROM users WHERE id = ?'));
    ok('A7 · server.js exporta userPushTz', srvJs.includes('userTz, userPushTz,'));
    ok('A8 · el endpoint admin de la mañana sirve la zona efectiva (tzOf: userPushTz)',
      srvJs.includes('morningPostPush.morningPushStatus(db, { tzOf: userPushTz })'));
    ok('A9 · el barrido matutino prefiere srv.userPushTz (typeof + asignación, solo en su línea)',
      schJs.includes("typeof srv.userPushTz === 'function'") && schJs.split('srv.userPushTz').length - 1 === 2);
    ok('A10 · el barrido semanal sigue con srv.userTz (fuera del alcance, intacto)',
      schJs.includes('wp.sendWeeklyPushes(db, { tzOf, mejorPosteoDe: mejorFn })'));
    ok('A11 · subscribe nativo retira las demás filas del mismo transporte del usuario',
      srvJs.includes("DELETE FROM push_subscriptions WHERE user_id = ? AND transport = ? AND endpoint != ?"));
    ok('A12 · app.js define el estado real del dispositivo y el refresco al abrir',
      appJs.includes('function pzPushDeviceState()') && appJs.includes('async function pzPushRefreshOnOpen()'));
    ok('A13 · refreshSession dispara el refresco del token con la sesión resuelta',
      appJs.includes('pzPushRefreshOnOpen(); } catch (e) {}'));
    ok('A14 · Ajustes: fila «Notificaciones» en el menú con su estado (rsNotifVal/rsNotifChip)',
      ajJs.includes('id="rsNotifVal"') && ajJs.includes('id="rsNotifChip"') && ajJs.includes("'Notifications' : 'Notificaciones'"));
    ok('A15 · Ajustes: el estado sale de pzPushDeviceState y el botón «Registrar este teléfono» existe ES+EN',
      ajJs.includes('pzPushDeviceState') && ajJs.includes('Registrar este teléfono') && ajJs.includes('Register this phone'));
    ok('A16 · Ajustes: «Registrar» registra directo (pzNativeSubscribe / pushDoSubscribe), sin tarjeta',
      ajJs.includes('pzNativeSubscribe()') && ajJs.includes('pushDoSubscribe()'));
    // Entorno APNs (evidencia 2026-12-02): el proyecto iOS declara
    // aps-environment=production, así que los tokens de TestFlight y
    // de la tienda son de PRODUCCIÓN y el host correcto es el de
    // producción. push.js lo mantiene: sandbox solo tras APNS_SANDBOX=1
    // (dev). Un flip global a sandbox rompería todos los tokens
    // reales: esta guarda lo frena. El registro no guarda entorno
    // porque no hay nada que distinguir en el canal de distribución.
    const pushJs = fs.readFileSync(path.join(TREE, 'push.js'), 'utf8');
    ok('A21 · APNs: el host es producción por default y sandbox solo con APNS_SANDBOX=1 (entorno correcto para TestFlight)',
      pushJs.includes("host: (process.env.APNS_SANDBOX === '1') ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'"));
    ok('A22 · APNs: el token muerto (410 / Unregistered / BadDeviceToken) se retira al enviar',
      pushJs.includes("r.status === 410 || /Unregistered|BadDeviceToken/i.test(r.body || '')"));
    // Identidad contra la base: lo que el lote NO toca queda byte a byte.
    const baseSrv = path.join(TREE, '..', 'base', 'server.js');
    if (fs.existsSync(baseSrv)) {
      const b = fs.readFileSync(baseSrv, 'utf8');
      const body = (src, fname) => { const i = src.indexOf('function ' + fname); if (i < 0) return ''; const j = src.indexOf('\n}\n', i); return j < 0 ? '' : src.slice(i, j + 3); };
      ok('A17 · zonaDelNegocio idéntica a la base (la zona del negocio no se tocó)', body(b, 'zonaDelNegocio') === body(srvJs, 'zonaDelNegocio'));
      ok('A18 · userTz idéntica a la base', body(b, 'userTz') === body(srvJs, 'userTz'));
      ok('A19 · businessCountryDe idéntica a la base (el riel no se tocó)', body(b, 'businessCountryDe') === body(srvJs, 'businessCountryDe'));
      const bMpp = fs.readFileSync(path.join(TREE, '..', 'base', 'morning-post-push.js'), 'utf8');
      const rMpp = fs.readFileSync(path.join(TREE, 'morning-post-push.js'), 'utf8');
      ok('A20 · morning-post-push.js intacto: el módulo ya recibía tzOf, no hizo falta tocarlo', bMpp === rMpp);
    }
  } else {
    ok('A1c · control: BUILD_ID v1490 en la base', srvJs.includes("const BUILD_ID = '20261105-v1490';"));
    ok('A2c · control: la base NO tiene userPushTz ni push_tz', !srvJs.includes('function userPushTz') && !dbJs.includes('push_tz'));
    ok('A3c · control: el endpoint usa tzOf: userTz (zona del negocio a secas)', srvJs.includes('morningPostPush.morningPushStatus(db, { tzOf: userTz })'));
    ok('A4c · control: sin fila «Notificaciones» ni estado del dispositivo', !ajJs.includes('id="rsNotifVal"') && !appJs.includes('function pzPushDeviceState'));
    ok('A5c · control: subscribe SIN retiro de filas viejas', !srvJs.includes('endpoint != ?'));
    const pushJsC = fs.readFileSync(path.join(TREE, 'push.js'), 'utf8');
    ok('A6c · control: el host APNs ya era producción por default en la base (el entorno nunca fue el problema)',
      pushJsC.includes("host: (process.env.APNS_SANDBOX === '1') ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'"));
  }
}

// ------------------------------------------------- B · barrido con reloj simulado
function extractResolver() {
  const src = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const start = src.indexOf('const PZ_PAIS_ZONA');
  assert(start >= 0, 'PZ_PAIS_ZONA no encontrado');
  const endF = CONTROL ? 'function userTz' : 'function userPushTz';
  const fi = src.indexOf(endF, start);
  assert(fi >= 0, endF + ' no encontrada');
  const end = src.indexOf('\n}\n', fi) + 3;
  const span = src.slice(start, end);
  return (db, businessCountryDe, getSettings) => new Function('db', 'businessCountryDe', 'getSettings',
    span + '\nreturn { userTz, zonaDelNegocio, userPushTz: (typeof userPushTz === "function" ? userPushTz : null) };')(db, businessCountryDe, getSettings);
}

async function parteB() {
  console.log('— B · barrido matutino con reloj simulado (resolutor real del árbol) —');
  const { DatabaseSync } = require('node:sqlite');
  const MPP = require(path.join(TREE, 'morning-post-push'));
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT DEFAULT 'es', publishing_stopped INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0, business_country TEXT DEFAULT '', push_tz TEXT DEFAULT '');
    CREATE TABLE settings (user_id INTEGER, timezone TEXT);
    CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, scheduled_at TEXT, status TEXT, image_path TEXT, media_type TEXT);
    CREATE TABLE push_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER, endpoint TEXT, keys_json TEXT DEFAULT '{}', transport TEXT DEFAULT 'webpush');`);
  const ins = (id, pais, pushTz, lang) => {
    db.prepare('INSERT INTO users (id, email, lang, business_country, push_tz) VALUES (?, ?, ?, ?, ?)').run(id, 'u' + id + '@t.dev', lang || 'es', pais, pushTz);
    db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?)').run(id, NY);
    db.prepare('INSERT INTO push_subscriptions (user_id, endpoint) VALUES (?, ?)').run(id, 'https://push.test/' + id);
    db.prepare('INSERT INTO posts (id, user_id, scheduled_at, status) VALUES (?, ?, ?, ?)').run(id * 10, id, '2026-12-02T22:00:00Z', 'scheduled'); // 19:00 ART · 17:00 NY
  };
  ins(12, 'US', CONTROL ? '' : ART, 'es');   // la casa ES: país US, override AR (solo release)
  ins(138, 'US', CONTROL ? '' : ART, 'en');  // la casa EN
  ins(900, 'US', '', 'es');                  // cliente US sin override
  ins(901, 'AR', '', 'es');                  // cliente AR sin override
  const businessCountryDe = (uid) => { const r = db.prepare('SELECT business_country FROM users WHERE id = ?').get(uid); const c = r && r.business_country; return ['US', 'AR', 'BR', 'MX', 'UY', 'ES', 'GB'].includes(c) ? c : ''; };
  const getSettings = (uid) => { const r = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(uid); return { timezone: (r && r.timezone) || '' }; };
  const R = extractResolver()(db, businessCountryDe, getSettings);
  const tzOf = R.userPushTz || R.userTz;

  ok('B1 · userTz(12) sigue America/New_York en ambos árboles (la zona del negocio y el riel no se tocaron)', R.userTz(12) === NY, R.userTz(12));
  if (!CONTROL) {
    ok('B2 · userPushTz(12) = hora argentina por el override', R.userPushTz(12) === ART, R.userPushTz(12));
    ok('B3 · userPushTz(138) = hora argentina por el override', R.userPushTz(138) === ART, R.userPushTz(138));
    ok('B4 · userPushTz(900) = la de su negocio (US → NY): sin override nada cambia', R.userPushTz(900) === NY, R.userPushTz(900));
    ok('B5 · userPushTz(901) = la de su negocio (AR): sin override nada cambia', R.userPushTz(901) === ART, R.userPushTz(901));
  } else {
    ok('B2c · control: no hay userPushTz — manda la zona del negocio', R.userPushTz === null);
  }

  const sent = [];
  const pushFn = async (uid, payload) => { sent.push({ uid, at: sent.at }); return { ok: true, sent: 1 }; };
  // 12:00 UTC = 9:00 ART = 7:00 NY — el momento que el dueño esperó el 2/12.
  let r = await MPP.sendMorningPostPush(db, { now: new Date('2026-12-02T12:00:00Z'), pushFn, tzOf });
  const uids1 = sent.map((s) => s.uid);
  if (!CONTROL) {
    ok('B6 · 9:00 ART: la casa (12 y 138) recibe su push de la mañana', uids1.includes(12) && uids1.includes(138), uids1);
    ok('B7 · 9:00 ART: el cliente de NY (900) todavía NO (allá son las 7:00)', !uids1.includes(900), uids1);
    ok('B8 · 9:00 ART: el cliente AR (901) recibe la suya (su negocio ya está en las 9:00)', uids1.includes(901), uids1);
  } else {
    ok('B6c · control 9:00 ART: la casa NO recibe nada (su reloj es NY, 7:00) — el caso del dueño', !uids1.includes(12) && !uids1.includes(138), uids1);
    ok('B7c · control 9:00 ART: el cliente AR sí (su zona manda)', uids1.includes(901), uids1);
  }
  // 14:00 UTC = 11:00 ART = 9:00 NY.
  sent.length = 0;
  r = await MPP.sendMorningPostPush(db, { now: new Date('2026-12-02T14:00:00Z'), pushFn, tzOf });
  const uids2 = sent.map((s) => s.uid);
  if (!CONTROL) {
    ok('B9 · 9:00 NY: el cliente 900 recibe la suya; la casa NO se duplica (dedup por su día ART)', uids2.includes(900) && !uids2.includes(12) && !uids2.includes(138), uids2);
  } else {
    ok('B9c · control: la casa recién recibe a las 11:00 ART (9:00 NY) — el diagnóstico del 2/12, reproducido', uids2.includes(12) && uids2.includes(138) && uids2.includes(900), uids2);
  }
  const st = MPP.morningPushStatus(db, { now: new Date('2026-12-02T12:30:00Z'), tzOf });
  const e12 = st.users.find((u) => u.user_id === 12);
  const e900 = st.users.find((u) => u.user_id === 900);
  ok('B10 · el estado consultable refleja la zona efectiva de cada cuenta',
    !!e12 && e12.tz === (CONTROL ? NY : ART) && !!e900 && e900.tz === NY, { e12: e12 && e12.tz, e900: e900 && e900.tz });
}

// ---------------------------------------------------------------- C · boot HTTP
function seedDir(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    try { db.exec("ALTER TABLE push_subscriptions ADD COLUMN transport TEXT NOT NULL DEFAULT 'webpush'"); } catch (e) {}
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id, email, pais, lang) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, business_country) VALUES (?, ?, ?, 'posty', 'trial', ?, 1, ?)").run(id, email, hash, lang, pais);
    ins(12, 'casa@t.dev', 'US', 'es');
    ins(138, 'casaen@t.dev', 'US', 'en');
    ins(900, 'clius@t.dev', 'US', 'es');
    ins(901, 'cliar@t.dev', 'AR', 'es');
    const st = (id, tz) => db.prepare("INSERT INTO settings (user_id, timezone) VALUES (?, ?)").run(id, tz);
    st(12, ${JSON.stringify(NY)}); st(138, ${JSON.stringify(NY)}); st(900, ${JSON.stringify(NY)}); st(901, ${JSON.stringify(ART)});
    const sub = (uid, endpoint, transport) => db.prepare("INSERT INTO push_subscriptions (user_id, endpoint, keys_json, transport) VALUES (?, ?, '{}', ?)").run(uid, endpoint, transport);
    sub(12, ${JSON.stringify(TOK_A)}, 'apns');
    sub(12, 'https://webpush.test/casa', 'webpush');
    sub(138, 'https://webpush.test/casaen', 'webpush');
    sub(900, ${JSON.stringify(TOK_C)}, 'apns');
    sub(900, ${JSON.stringify(FCM_OLD)}, 'fcm');
    sub(901, 'https://webpush.test/cliar', 'webpush');
    console.log('seed ok');
  `;
  fs.mkdirSync(dataDir, { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

async function parteC() {
  console.log('— C · boot real: semilla, endpoint admin, registro que retira la fila vieja —');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-hora-'));
  seedDir(dataDir);
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  const j = async (url, opts) => { const r = await fetch(base + url, opts); const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, body: b, headers: r.headers }; };
  try {
    let ver = null;
    for (let i = 0; i < 200 && !ver; i++) {
      try { const r = await j('/api/version'); if (r.status === 200 && r.body) ver = r.body; } catch (e) {}
      if (!ver) await new Promise((r) => setTimeout(r, 400));
    }
    ok('C1 · el servidor levanta y /api/version responde', !!ver, log.slice(-400));
    if (!ver) return;
    ok('C2 · BUILD servido = ' + (CONTROL ? 'v1490 (base)' : 'v1491'), ver.build === (CONTROL ? '20261105-v1490' : '20261105-v1491'), ver.build);

    const m = await j('/api/admin/push/morning?token=test-admin');
    ok('C3 · GET /api/admin/push/morning responde 200 con token admin', m.status === 200 && m.body && m.body.ok === true, m.status);
    const tzDe = (uid) => { const e = (m.body.users || []).find((u) => u.user_id === uid); return e ? e.tz : null; };
    ok('C4 · zona efectiva de la casa ES (12) = ' + (CONTROL ? 'NY (su negocio, el caso del dueño)' : 'ART (override)'), tzDe(12) === (CONTROL ? NY : ART), tzDe(12));
    ok('C5 · zona efectiva de la casa EN (138) = ' + (CONTROL ? 'NY' : 'ART'), tzDe(138) === (CONTROL ? NY : ART), tzDe(138));
    ok('C6 · cliente US (900): su zona sigue NY en ambos árboles', tzDe(900) === NY, tzDe(900));
    ok('C7 · cliente AR (901): su zona sigue ART en ambos árboles', tzDe(901) === ART, tzDe(901));

    const login = async (email) => {
      const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'clave-prueba-1' }) });
      const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
      return { status: r.status, cookie: sc.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ') };
    };
    const l12 = await login('casa@t.dev');
    ok('C8 · login de la casa (12) ok', l12.status === 200 && !!l12.cookie, l12.status);
    const s12 = await fetch(base + '/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: l12.cookie }, body: JSON.stringify({ transport: 'apns', token: TOK_B }) });
    ok('C9 · la instalación nueva presenta su token APNs (subscribe 200)', s12.status === 200, s12.status);
    const l900 = await login('clius@t.dev');
    const s900 = await fetch(base + '/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: l900.cookie }, body: JSON.stringify({ transport: 'fcm', token: FCM_NEW }) });
    ok('C10 · el cliente presenta su token FCM nuevo (subscribe 200)', s900.status === 200, s900.status);
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 1200));
    try { child.kill('SIGKILL'); } catch (e) {}
  }
  // Lectura de la DB ya con el servidor detenido: las filas son la verdad.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
  const rows = (uid, t) => db.prepare('SELECT endpoint FROM push_subscriptions WHERE user_id = ? AND transport = ? ORDER BY endpoint').all(uid, t).map((r) => r.endpoint);
  const u12 = db.prepare('SELECT business_country FROM users WHERE id = 12').get();
  ok('C11 · el país de negocio de la casa sigue US tras todo el lote (riel Stripe intacto)', !!u12 && u12.business_country === 'US', u12);
  if (!CONTROL) {
    const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    ok('C12 · la columna push_tz existe tras el boot', cols.includes('push_tz'));
    const p12 = db.prepare('SELECT push_tz FROM users WHERE id = 12').get();
    const p138 = db.prepare('SELECT push_tz FROM users WHERE id = 138').get();
    const p900 = db.prepare('SELECT push_tz FROM users WHERE id = 900').get();
    const p901 = db.prepare('SELECT push_tz FROM users WHERE id = 901').get();
    ok('C13 · la semilla quedó ACTIVA al aterrizar: 12 y 138 en hora argentina sin paso manual',
      !!p12 && p12.push_tz === ART && !!p138 && p138.push_tz === ART, { p12, p138 });
    ok('C14 · ningún cliente quedó sembrado: 900 y 901 sin override', !!p900 && (p900.push_tz || '') === '' && !!p901 && (p901.push_tz || '') === '', { p900, p901 });
    ok('C15 · auto-reparación: las APNs de la casa quedan SOLO con el token que el dispositivo presentó',
      JSON.stringify(rows(12, 'apns')) === JSON.stringify([TOK_B]), rows(12, 'apns'));
    ok('C16 · la webpush de la casa no se tocó', JSON.stringify(rows(12, 'webpush')) === JSON.stringify(['https://webpush.test/casa']), rows(12, 'webpush'));
    ok('C17 · el FCM viejo del cliente se retiró y su APNs quedó intacta',
      JSON.stringify(rows(900, 'fcm')) === JSON.stringify([FCM_NEW]) && JSON.stringify(rows(900, 'apns')) === JSON.stringify([TOK_C]),
      { fcm: rows(900, 'fcm'), apns: rows(900, 'apns') });
  } else {
    ok('C15c · control: las dos APNs conviven — la fila vieja nunca se retira (el hueco de hoy)',
      JSON.stringify(rows(12, 'apns')) === JSON.stringify([TOK_A, TOK_B]), rows(12, 'apns'));
    ok('C17c · control: el FCM viejo del cliente también convive con el nuevo',
      JSON.stringify(rows(900, 'fcm')) === JSON.stringify([FCM_NEW, FCM_OLD].sort()), rows(900, 'fcm'));
  }
  db.close();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
}

(async () => {
  console.log((CONTROL ? 'CONTROL (base v1490)' : 'RELEASE v1491') + ' · LOTE PUSH-HORA-ARGENTINA');
  parteA();
  await parteB();
  await parteC();
  console.log(`\nRESULTADO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE ERROR:', e); process.exit(2); });
