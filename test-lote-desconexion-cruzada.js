#!/usr/bin/env node
// LOTE DESCONEXION-CRUZADA v1496 — bug del dueño 2026-12-02 13:09
// (captura de la cuenta EN): en Ajustes → Conexiones tocó desconectar
// Ads y se desconectó Instagram; Ads siguió «Connected» e Instagram
// quedó «Not connected». «¿Podés corregir eso?»
//
// LA TRAZA (base v1492, por archivo y línea):
// · Cliente: la zona Ads de Conexiones (chunk-ajustes.js adsZoneLoad,
//   ~541) SOLO tiene Conectar/Cambiar conexión (#btnAdsConn) — no
//   existe botón de desconectar Ads en ninguna superficie (el tab Ads,
//   app.js pzAdsConexionHTML, tampoco: solo pzAdsCambiarConexion).
//   El único «Desconectar» del par Meta es el de Instagram
//   (#btnIgDisc, chunk-ajustes.js:86; handler :2330) →
//   POST /api/ig/disconnect.
// · Servidor: POST /api/ig/disconnect (server.js:31226) limpiaba
//   AMBAS credenciales: settings.ig_* + profiles.ig_connected Y la
//   fila ig_ads_connections (el SUAT de Ads, :31233). No existía
//   endpoint para desconectar Ads solo.
// · La lectura de Ads pasa por el TITULAR (GET /api/ads/config,
//   server.js:15430 → adsConexionDetalle(pzAdsTitularId(uid))): la
//   fila vive bajo el login (12) y el espacio EN (138) la lee desde
//   ahí. El DELETE de la desconexión usaba el user_id de la sesión
//   SIN resolver titular: en el espacio borraba la fila de un
//   user_id sin fila — la de Ads sobrevivía. Resultado exacto de la
//   captura: IG desconectado, Ads «Connected».
//
// EL ARREGLO:
// · POST /api/ads/disconnect (nuevo): borra SOLO la fila
//   ig_ads_connections del titular (pzAdsTitularId). No toca
//   settings, profiles, demo/real ni posteos. Idempotente.
// · POST /api/ig/disconnect: ya NO borra ig_ads_connections —
//   desconectar Instagram corta solo Instagram.
// · Cliente: botón «Desconectar» junto a Cambiar conexión en la
//   zona Ads de Conexiones (chunk-ajustes #btnAdsDisc) y en la
//   tarjeta de conexión del tab Ads (app.js pzAdsDesconectar),
//   ambos contra el endpoint nuevo, con confirmación ES+EN.
//
// Control: DESCONEXION_CONTROL=1 contra la base v1492 → reproduce
// el cruce entero (sin endpoint de Ads, IG arrastra a Ads en la
// cuenta simple, y en el espacio la fila del titular sobrevive:
// la pantalla del dueño).
// Uso: node test-lote-desconexion-cruzada.js (puerto: DESCONEXION_PORT, def. 35998)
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

const CONTROL = process.env.DESCONEXION_CONTROL === '1';
const PORT = Number(process.env.DESCONEXION_PORT || 35998);
const TREE = __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');

// ---------------------------------------------------------------- A · estática
function bodyOf(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const j = src.indexOf('\n});', i);
  return j < 0 ? '' : src.slice(i, j + 4);
}

function parteA() {
  console.log('— A · fuentes —');
  const srvJs = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
  const ajJs = fs.readFileSync(path.join(TREE, 'public', 'chunk-ajustes.js'), 'utf8');
  const idxEs = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

  const igDisc = bodyOf(srvJs, "app.post('/api/ig/disconnect'");
  ok('A0 · el cuerpo de /api/ig/disconnect se pudo extraer', igDisc.length > 50);
  ok('A0b · desconectar IG sigue limpiando SOLO su credencial: settings.ig_* + profiles.ig_connected=0 (identidad en ambos árboles)',
    igDisc.includes("ig_access_token=''") && igDisc.includes('UPDATE profiles SET ig_connected=0'));
  ok('A0c · el descarte de la conexión publicitaria al CAMBIAR de cuenta de IG (callback) queda intacto en ambos árboles',
    srvJs.includes('Si cambió la cuenta de IG, la conexión') && srvJs.includes('DELETE FROM ig_ads_connections WHERE user_id=?'));

  if (!CONTROL) {
    ok('A1 · BUILD_ID v1496 en server.js', srvJs.includes("const BUILD_ID = '20261105-v1496';"));
    ok('A2 · PZ_BUILD v1496 en app.js (paridad; CHUNK_V = PZ_BUILD re-versiona los chunks)', appJs.includes("const PZ_BUILD = '20261105-v1496';"));
    ok('A3 · app.js?v=1079 en el index ES', idxEs.includes('app.js?v=1079'));
    ok('A4 · existe POST /api/ads/disconnect y borra la fila del TITULAR (pzAdsTitularId)',
      srvJs.includes("app.post('/api/ads/disconnect', requireAuth") &&
      srvJs.includes("DELETE FROM ig_ads_connections WHERE user_id = ?').run(pzAdsTitularId(req.session.userId))"));
    ok('A5 · /api/ig/disconnect ya NO toca ig_ads_connections (el cruce, cortado)',
      !igDisc.includes('ig_ads_connections'));
    ok('A6 · Conexiones: el botón #btnAdsDisc existe y su handler llama SOLO a /api/ads/disconnect',
      ajJs.includes('id="btnAdsDisc"') && ajJs.includes("await api.post('/api/ads/disconnect');") &&
      !ajJs.slice(ajJs.indexOf("const bdAds = $('#btnAdsDisc');"), ajJs.indexOf("const bdAds = $('#btnAdsDisc');") + 1600).includes('/api/ig/disconnect'));
    ok('A7 · el handler de Instagram sigue llamando SOLO a /api/ig/disconnect',
      ajJs.includes("await api.post('/api/ig/disconnect');"));
    ok('A8 · tab Ads: pzAdsDesconectar definida UNA vez y el botón de la tarjeta la invoca',
      (appJs.split('async function pzAdsDesconectar(').length - 1) === 1 &&
      appJs.includes('onclick="pzAdsDesconectar(this)"') && appJs.includes("await api.post('/api/ads/disconnect');"));
  } else {
    ok('A1c · control: BUILD_ID v1492 en la base', srvJs.includes("const BUILD_ID = '20261105-v1492';"));
    ok('A2c · control: la base NO tiene endpoint de desconexión de Ads', !srvJs.includes("app.post('/api/ads/disconnect'"));
    ok('A3c · control: /api/ig/disconnect SÍ borra ig_ads_connections — el cruce, en la fuente',
      igDisc.includes('DELETE FROM ig_ads_connections'));
    ok('A4c · control: sin botón de desconectar Ads en Conexiones ni en el tab Ads',
      !ajJs.includes('btnAdsDisc') && !appJs.includes('pzAdsDesconectar'));
  }
}

// ---------------------------------------------------------------- B · boot HTTP
function seedDir(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    db.exec("CREATE TABLE IF NOT EXISTS login_spaces (login_user_id INTEGER NOT NULL, space_user_id INTEGER NOT NULL, kind TEXT DEFAULT 'negocio', created_at TEXT, PRIMARY KEY (login_user_id, space_user_id))");
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id, email, lang) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified) VALUES (?, ?, ?, 'posty', 'trial', ?, 1)").run(id, email, hash, lang);
    ins(700, 'u700@t.dev', 'es');   // cuenta simple: IG + Ads propios
    ins(701, 'u701@t.dev', 'es');   // cuenta simple: dirección inversa
    ins(800, 'titular@t.dev', 'es'); // login titular (la fila de Ads vive acá)
    ins(801, 'espacio@t.dev', 'en'); // espacio del titular, con su propio IG
    db.prepare("INSERT INTO login_spaces (login_user_id, space_user_id, kind, created_at) VALUES (800, 801, 'negocio', '2026-12-01 00:00:00')").run();
    const st = (id) => db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_page_id, ig_access_token, demo_mode) VALUES (?, ?, ?, ?, 0)")
      .run(id, 'IG' + id, 'PAGE' + id, 'tok-ig-' + id);
    [700, 701, 800, 801].forEach(st);
    const pf = (id, user) => db.prepare("INSERT INTO profiles (user_id, ig_username, ig_connected) VALUES (?, ?, 1)").run(id, user);
    pf(700, 'negocio700'); pf(701, 'negocio701'); pf(800, 'casaes'); pf(801, 'casaen');
    const ads = (id, user) => db.prepare(\`INSERT INTO ig_ads_connections
      (user_id, suat, client_business_id, config_id, ig_account_ids, ig_accounts, fb_page_id, fb_page_name, ad_accounts, primary_ad_account_id, ad_currency, status, connected_at)
      VALUES (?, ?, 'BIZ', 'CFG', ?, ?, ?, ?, ?, ?, 'USD', 'ok', '2026-12-01 00:00:00')\`)
      .run(id, 'SUAT' + id, JSON.stringify(['IGB' + id]),
        JSON.stringify([{ id: 'IGB' + id, username: user, page_id: 'PAGE' + id }]),
        'PAGE' + id, 'Página ' + id,
        JSON.stringify([{ account_id: 'act_' + id, name: 'Cuenta ' + id, account_status: 1 }]),
        'act_' + id);
    ads(700, 'negocio700'); ads(701, 'negocio701'); ads(800, 'casaes');
    console.log('seed ok');
  `;
  fs.mkdirSync(dataDir, { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

async function parteB() {
  console.log('— B · boot real: ambas conexiones sembradas, cada desconexión corta solo la suya —');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'desconexion-'));
  seedDir(dataDir);
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  const j = async (url, opts) => { const r = await fetch(base + url, opts); const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, body: b }; };
  const login = async (email) => {
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'clave-prueba-1' }) });
    const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
    return { status: r.status, cookie: sc.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ') };
  };
  const cfgDe = async (cookie) => (await j('/api/ads/config', { headers: { Cookie: cookie } })).body;
  const profDe = async (cookie) => (await j('/api/profile', { headers: { Cookie: cookie } })).body;
  const post = async (url, cookie) => j(url, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
  try {
    let ver = null;
    for (let i = 0; i < 200 && !ver; i++) {
      try { const r = await j('/api/version'); if (r.status === 200 && r.body) ver = r.body; } catch (e) {}
      if (!ver) await new Promise((r) => setTimeout(r, 400));
    }
    ok('B1 · el servidor levanta y /api/version responde ' + (CONTROL ? 'v1492' : 'v1496'),
      !!ver && ver.build === (CONTROL ? '20261105-v1492' : '20261105-v1496'), ver ? ver.build : log.slice(-300));
    if (!ver) return;

    const l700 = await login('u700@t.dev');
    const l701 = await login('u701@t.dev');
    const l801 = await login('espacio@t.dev');
    ok('B2 · login de las tres cuentas ok', l700.status === 200 && l701.status === 200 && l801.status === 200,
      { a: l700.status, b: l701.status, c: l801.status });

    const cfg700 = await cfgDe(l700.cookie);
    const prof700 = await profDe(l700.cookie);
    ok('B3 · estado inicial (700): la pantalla leería Ads conectado (act_700) e Instagram conectado',
      !!cfg700 && !!cfg700.conexion && cfg700.conexion.ad_account_id === 'act_700' && !!prof700 && !!prof700.ig_connected,
      { cfg: cfg700 && cfg700.conexion, ig: prof700 && prof700.ig_connected });
    const cfg801 = await cfgDe(l801.cookie);
    ok('B4 · estado inicial (espacio 801): Ads se lee del titular — conectado (act_800)',
      !!cfg801 && !!cfg801.conexion && cfg801.conexion.ad_account_id === 'act_800', cfg801 && cfg801.conexion);

    if (!CONTROL) {
      // — Dirección 1: desconectar Ads corta SOLO Ads —
      const d700 = await post('/api/ads/disconnect', l700.cookie);
      ok('B5 · POST /api/ads/disconnect (700) responde 200 ok', d700.status === 200 && !!d700.body && d700.body.ok === true, d700.status);
      const cfg700b = await cfgDe(l700.cookie);
      const prof700b = await profDe(l700.cookie);
      ok('B6 · tras desconectar Ads, la pantalla de Conexiones lee Ads SIN conectar (conexion null)',
        !!cfg700b && cfg700b.conexion === null, cfg700b && cfg700b.conexion);
      ok('B7 · y Instagram sigue conectado (ig_connected = 1): la otra conexión no se tocó',
        !!prof700b && !!prof700b.ig_connected, prof700b && prof700b.ig_connected);
      const d700b = await post('/api/ads/disconnect', l700.cookie);
      ok('B8 · desconectar Ads de nuevo es idempotente (200, sin fila que borrar)', d700b.status === 200, d700b.status);

      // — Dirección 2: desconectar Instagram corta SOLO Instagram —
      const d701 = await post('/api/ig/disconnect', l701.cookie);
      ok('B9 · POST /api/ig/disconnect (701) responde 200 ok', d701.status === 200, d701.status);
      const prof701 = await profDe(l701.cookie);
      const cfg701 = await cfgDe(l701.cookie);
      ok('B10 · tras desconectar Instagram, el perfil lee ig_connected = 0',
        !!prof701 && !prof701.ig_connected, prof701 && prof701.ig_connected);
      ok('B11 · y Ads sigue conectado (act_701): la conexión publicitaria NO se arrastró',
        !!cfg701 && !!cfg701.conexion && cfg701.conexion.ad_account_id === 'act_701', cfg701 && cfg701.conexion);

      // — El caso del dueño: el espacio EN —
      const d801 = await post('/api/ads/disconnect', l801.cookie);
      ok('B12 · POST /api/ads/disconnect desde el espacio (801) responde 200', d801.status === 200, d801.status);
      const cfg801b = await cfgDe(l801.cookie);
      const prof801b = await profDe(l801.cookie);
      ok('B13 · el espacio ahora lee Ads SIN conectar: se borró la fila del titular, la que todas las superficies leen',
        !!cfg801b && cfg801b.conexion === null, cfg801b && cfg801b.conexion);
      ok('B14 · el Instagram PROPIO del espacio sigue conectado (no se tocó)',
        !!prof801b && !!prof801b.ig_connected, prof801b && prof801b.ig_connected);
    } else {
      // — CONTROL: la base reproduce el bug entero —
      const d700 = await post('/api/ads/disconnect', l700.cookie);
      ok('B5c · control: POST /api/ads/disconnect NO existe en la base (404) — no hay forma de desconectar Ads solo',
        d700.status === 404, d700.status);
      const d700ig = await post('/api/ig/disconnect', l700.cookie);
      ok('B6c · control: POST /api/ig/disconnect (700) responde 200', d700ig.status === 200, d700ig.status);
      const cfg700c = await cfgDe(l700.cookie);
      ok('B7c · control: desconectar Instagram TAMBIÉN mató Ads (conexion null) — el cruce, reproducido',
        !!cfg700c && cfg700c.conexion === null, cfg700c && cfg700c.conexion);
      const d801ig = await post('/api/ig/disconnect', l801.cookie);
      const prof801c = await profDe(l801.cookie);
      const cfg801c = await cfgDe(l801.cookie);
      ok('B8c · control: en el espacio, IG quedó desconectado pero Ads sigue «Connected» (act_800) — la captura exacta del dueño',
        d801ig.status === 200 && !!prof801c && !prof801c.ig_connected &&
        !!cfg801c && !!cfg801c.conexion && cfg801c.conexion.ad_account_id === 'act_800',
        { ig: prof801c && prof801c.ig_connected, ads: cfg801c && cfg801c.conexion });
    }
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 1200));
    try { child.kill('SIGKILL'); } catch (e) {}
  }
  // La verdad final en la base: credenciales por fila.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
  const adsRow = (uid) => db.prepare('SELECT suat FROM ig_ads_connections WHERE user_id = ?').get(uid);
  const setRow = (uid) => db.prepare('SELECT ig_access_token, demo_mode FROM settings WHERE user_id = ?').get(uid);
  const profRow = (uid) => db.prepare('SELECT ig_connected FROM profiles WHERE user_id = ?').get(uid);
  if (!CONTROL) {
    ok('B15 · DB: la credencial de Instagram de 700 quedó intacta (token y modo demo sin tocar)',
      !!setRow(700) && setRow(700).ig_access_token === 'tok-ig-700' && Number(setRow(700).demo_mode) === 0, setRow(700));
    ok('B16 · DB: la fila de Ads de 700 no existe; la de 701 sigue con su SUAT (la inversa no la arrastró)',
      !adsRow(700) && !!adsRow(701) && adsRow(701).suat === 'SUAT701', { a700: adsRow(700), a701: adsRow(701) });
    ok('B17 · DB: la fila de Ads del titular (800) se borró desde el espacio; los IG de 800 y 801, intactos',
      !adsRow(800) && !!setRow(800) && setRow(800).ig_access_token === 'tok-ig-800' &&
      !!setRow(801) && setRow(801).ig_access_token === 'tok-ig-801', { a800: adsRow(800) });
    ok('B18 · DB: profiles — 700 conectado, 701 desconectado, 801 conectado (cada IG siguió su propio destino)',
      !!profRow(700) && !!profRow(700).ig_connected && !!profRow(701) && !profRow(701).ig_connected &&
      !!profRow(801) && !!profRow(801).ig_connected,
      { p700: profRow(700), p701: profRow(701), p801: profRow(801) });
  } else {
    ok('B15c · DB control: la fila de Ads de 700 murió con su Instagram (quedó solo el settings limpio)',
      !adsRow(700) && !!setRow(700) && setRow(700).ig_access_token === '', { a700: adsRow(700) });
    ok('B16c · DB control: la fila del titular (800) sobrevivió a la desconexión del espacio — por eso Ads seguía «Connected»',
      !!adsRow(800) && adsRow(800).suat === 'SUAT800', adsRow(800));
  }
  db.close();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
}

(async () => {
  console.log((CONTROL ? 'CONTROL (base v1492)' : 'RELEASE v1496') + ' · LOTE DESCONEXION-CRUZADA');
  parteA();
  await parteB();
  console.log(`\nRESULTADO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE ERROR:', e); process.exit(2); });
