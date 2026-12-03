#!/usr/bin/env node
// LOTE TIKTOK-PREVIA — la pantalla previa a publicar en TikTok que la
// auditoría de Direct Post exige en su video demo (paquete 2026-12-02 §2/§3).
//
// EL HUECO (base v1500): «Compartir en TikTok» publicaba en UN toque y la
// privacidad la elegía el SERVIDOR desde creator_info (pickPrivacy en
// tiktok.js). No existía pantalla previa: ni nickname fresco, ni selector
// de privacidad sin default, ni toggles de interacción, ni disclosure
// comercial, ni declaración de consentimiento. La auditoría revisa esa
// UX punto por punto en el demo: sin pantalla, el envío se quema.
//
// EL ARREGLO:
// 1 · Pantalla previa (app.js, pcOpenTikTokSheet): creator_info FRESCO
//     (nickname), preview + título editable, selector de privacidad
//     construido SOLO con privacy_level_options y SIN default, toggles
//     comentario/dueto/stitch APAGADOS por defecto y grisados según el
//     creador, toggle comercial apagado por defecto con «Your brand» /
//     «Branded content» (mínimo una si está encendido; branded nunca
//     privado) y la declaración de consentimiento con el texto exacto
//     según el disclosure. Botón deshabilitado hasta elegir todo.
// 2 · El endpoint de publish EXIGE las elecciones y el módulo las valida
//     contra creator_info fresco (validateChoices): se publica EXACTAMENTE
//     lo elegido — ningún default del servidor. Las elecciones quedan
//     guardadas como preferencia del dueño (tiktok_prefs).
// 3 · El espejo semanal (tiktok-semanal) publica SOLO con las preferencias
//     guardadas: sin ellas salta 'sin_preferencias'. La PUERTA DURA no se
//     toca: sin TIKTOK_AUDITED=1 el automático no hace NADA hacia TikTok.
//
// Red: CERO red real a TikTok. El server bootea con un stub precargado
// (node -r) que intercepta open.tiktokapis.com, registra cada llamada en
// un log y responde con fixtures de la forma real de la API v2. Los
// módulos se prueban además en proceso con el fetch global stubbeado.
//
// Control: TTP_CONTROL=1 TTP_TREE=<árbol base v1500> → reproduce el hueco:
// el publish sin elecciones SALE (200) con la privacidad que elige el
// servidor (pickPrivacy) y la base no tiene pantalla ni validateChoices.
// Uso: node test-lote-tiktok-previa.js   (puerto: TTP_PORT, def. 36071)
'use strict';
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 320) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONTROL = process.env.TTP_CONTROL === '1';
const PORT = Number(process.env.TTP_PORT || 36071);
const TREE = process.env.TTP_TREE ? path.resolve(process.env.TTP_TREE) : __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');
const BASE = `http://127.0.0.1:${PORT}`;

const CONSENT_BASE = "By posting, you agree to TikTok's Music Usage Confirmation";
const CONSENT_BRAND = "By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation";
const BRANDED_NOT_PRIVATE = 'Branded content visibility cannot be set to private';

const CREATOR_FIXTURE = {
  creator_avatar_url: 'https://x/avatar.jpg',
  creator_username: 'cafearoma.tt',
  creator_nickname: 'Café Aroma TT',
  privacy_level_options: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'],
  comment_disabled: false,
  duet_disabled: true,
  stitch_disabled: false,
  max_video_post_duration_sec: 600,
};

// ---------------------------------------------------------------- A · estática
function span(src, startNeedle, fname) {
  const i = src.indexOf(startNeedle);
  assert(i >= 0, fname + ': arranque no encontrado');
  const j = src.indexOf('\n}\n', i);
  assert(j >= 0, fname + ': cierre no encontrado');
  return src.slice(i, j + 3);
}
function parteA() {
  console.log('— A · fuentes —');
  const srv = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
  const tt = fs.readFileSync(path.join(TREE, 'tiktok.js'), 'utf8');
  const sem = fs.readFileSync(path.join(TREE, 'tiktok-semanal.js'), 'utf8');
  const idx = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');
  if (!CONTROL) {
    ok('A1 · BUILD_ID v1502 en server.js', srv.includes("const BUILD_ID = '20261105-v1504';"));
    ok('A2 · PZ_BUILD v1502 en app.js (paridad)', app.includes("const PZ_BUILD = '20261105-v1504';"));
    ok('A3 · app.js?v=1074 en el index ES', idx.includes('app.js?v=1074'));
    ok('A4 · rutas nuevas: GET /api/tiktok/creator y POST /api/tiktok/prefs',
      srv.includes("app.get('/api/tiktok/creator'") && srv.includes("app.post('/api/tiktok/prefs'"));
    const pubRoute = span(srv, "app.post('/api/tiktok/publish/:postId'", 'publish route');
    ok('A5 · el publish exige elecciones (sin privacy_level → 400, no publica)',
      pubRoute.includes('if (!choices.privacy_level)') && pubRoute.includes('choices }'));
    ok('A6 · el publish guarda las elecciones como preferencia semanal (setPrefs)',
      pubRoute.includes('tiktokSemanal.setPrefs'));
    ok('A7 · status expone semanal.prefs', srv.includes('prefs: tiktokSemanal.getPrefs'));
    const share = span(app, 'async function pcShareTikTok(', 'pcShareTikTok');
    ok('A8 · «Compartir en TikTok» abre la pantalla previa (ya no publica en un toque)',
      share.includes('pcOpenTikTokSheet(id)') && !share.includes("api.post('/api/tiktok/publish/'"), share.slice(0, 200));
    ok('A9 · la pantalla existe con los textos exactos de consentimiento',
      app.includes('function pcOpenTikTokSheet(') && app.includes(CONSENT_BASE) && app.includes(CONSENT_BRAND) && app.includes(BRANDED_NOT_PRIVATE));
    ok('A10 · tiktok.js valida elecciones contra creator_info (validateChoices)',
      tt.includes('function validateChoices(info, choices)') && tt.includes("e.code = 'tt_choices'"));
    ok('A11 · publishVideo con choices NO usa pickPrivacy para ese camino',
      span(tt, 'async function publishVideo(', 'publishVideo').includes('validateChoices(info, choices)'));
    ok('A12 · el semanal tiene puerta de preferencias y la puerta dura intacta',
      sem.includes("return { skipped: 'sin_preferencias' }") && sem.includes("if (!isAudited()) return { skipped: 'sin_auditoria' };")
      && sem.indexOf("skipped: 'sin_auditoria'") < sem.indexOf('getPrefs(db, uid)'));
    ok('A13 · el semanal pasa las preferencias guardadas al publish (choices: prefs)',
      sem.includes('choices: prefs'));
  } else {
    ok('A1c · control: BUILD_ID v1500 en la base', srv.includes("const BUILD_ID = '20261105-v1500';"));
    ok('A2c · control: la base NO tiene pantalla previa ni consentimientos',
      !app.includes('pcOpenTikTokSheet') && !app.includes('TT_CONSENT_BASE'));
    const share = span(app, 'async function pcShareTikTok(', 'pcShareTikTok');
    ok('A3c · control: la base publica en UN toque desde el botón',
      share.includes("api.post('/api/tiktok/publish/'"), share.slice(0, 200));
    ok('A4c · control: la base no valida elecciones ni conoce preferencias',
      !tt.includes('validateChoices') && !sem.includes('sin_preferencias') && !srv.includes("app.get('/api/tiktok/creator'"));
    ok('A5c · control: la privacidad la elegía el servidor (pickPrivacy en publishVideo)',
      span(tt, 'async function publishVideo(', 'publishVideo').includes('await pickPrivacy(accessToken)'));
  }
}

// ------------------------------------------------- B · módulo tiktok.js (fetch stub)
async function parteB() {
  console.log('— B · módulo tiktok.js con la red stubbeada —');
  if (CONTROL) { console.log('  (control: la parte B no corre — la base no tiene validateChoices)'); return; }
  const calls = [];
  let fixture = JSON.parse(JSON.stringify(CREATOR_FIXTURE));
  const fetchReal = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    let body = null;
    try { body = opts.body ? JSON.parse(opts.body) : null; } catch (e) {}
    calls.push({ url: u, body });
    const reply = (data) => ({ ok: true, status: 200, json: async () => ({ data, error: { code: 'ok' } }) });
    if (u.includes('/creator_info/query/')) return reply(fixture);
    if (u.includes('/video/init/') || u.includes('/content/init/')) return reply({ publish_id: 'pub_b' });
    throw new Error('fetch no previsto: ' + u);
  };
  const tt = require(path.join(TREE, 'tiktok.js'));
  const inits = () => calls.filter((c) => c.url.includes('/init/'));
  try {
    // B1: lo elegido manda — pickPrivacy daría PUBLIC, el dueño eligió SELF_ONLY.
    calls.length = 0;
    let out = await tt.publishVideo({ accessToken: 'AT', videoUrl: 'https://x/v.mp4', title: 'Mi reel', choices: { privacy_level: 'SELF_ONLY', allow_comment: true, allow_duet: false, allow_stitch: true, brand_organic: false, brand_content: false } });
    let pi = inits()[0] && inits()[0].body.post_info;
    ok('B1 · publishVideo con choices publica la privacidad ELEGIDA (SELF_ONLY, no el default del servidor)',
      out.privacyLevel === 'SELF_ONLY' && pi && pi.privacy_level === 'SELF_ONLY', pi);
    ok('B2 · flags exactos: disable_comment=false (permitido), disable_duet=true, disable_stitch=false, brand toggles en false',
      pi && pi.disable_comment === false && pi.disable_duet === true && pi.disable_stitch === false && pi.brand_content_toggle === false && pi.brand_organic_toggle === false, pi);
    // B2b: disclosure comercial encendido.
    calls.length = 0;
    out = await tt.publishVideo({ accessToken: 'AT', videoUrl: 'https://x/v.mp4', title: 'Promo', choices: { privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: false, allow_duet: false, allow_stitch: false, brand_organic: true, brand_content: true } });
    pi = inits()[0] && inits()[0].body.post_info;
    ok('B3 · disclosure: brand_content_toggle y brand_organic_toggle viajan en true',
      pi && pi.brand_content_toggle === true && pi.brand_organic_toggle === true && pi.disable_comment === true, pi);
    // B3: validaciones.
    const throwsCode = async (choices, fx) => {
      if (fx) fixture = fx;
      calls.length = 0;
      try { await tt.publishVideo({ accessToken: 'AT', videoUrl: 'https://x/v.mp4', title: 'x', choices }); return null; }
      catch (e) { return e; }
      finally { fixture = JSON.parse(JSON.stringify(CREATOR_FIXTURE)); }
    };
    let e = await throwsCode({ privacy_level: 'FOLLOWER_OF_CREATOR' });
    ok('B4 · privacidad fuera de privacy_level_options → error tt_choices y CERO init',
      e && e.code === 'tt_choices' && inits().length === 0, e && e.message);
    e = await throwsCode({ privacy_level: 'SELF_ONLY', brand_content: true });
    ok('B5 · branded + SELF_ONLY → error tt_choices (branded nunca privado)', e && e.code === 'tt_choices', e && e.message);
    e = await throwsCode({ privacy_level: 'PUBLIC_TO_EVERYONE', allow_duet: true });
    ok('B6 · dueto elegido pero deshabilitado por el creador (duet_disabled) → error tt_choices', e && e.code === 'tt_choices', e && e.message);
    e = await throwsCode({ privacy_level: '' });
    ok('B7 · sin privacidad elegida → error tt_choices (nada de default)', e && e.code === 'tt_choices', e && e.message);
    e = await throwsCode({ privacy_level: 'PUBLIC_TO_EVERYONE' }, { ...CREATOR_FIXTURE, privacy_level_options: [] });
    ok('B8 · creator_info sin opciones (no puede postear ahora) → error tt_choices', e && e.code === 'tt_choices', e && e.message);
    // B4: el camino legado sin choices sigue con pickPrivacy (vecina test-tiktok).
    calls.length = 0;
    out = await tt.publishVideo({ accessToken: 'AT', videoUrl: 'https://x/v.mp4', title: 'Legado' });
    ok('B9 · sin choices, el camino legado sigue eligiendo con pickPrivacy (PUBLIC ofrecido)',
      out.privacyLevel === 'PUBLIC_TO_EVERYONE', out);
    // B5: foto con choices.
    calls.length = 0;
    out = await tt.publishPhoto({ accessToken: 'AT', imageUrls: ['https://x/f.jpg'], title: 'Foto', description: 'd', choices: { privacy_level: 'MUTUAL_FOLLOW_FRIENDS', allow_comment: false, brand_organic: true, brand_content: false } });
    pi = inits()[0] && inits()[0].body.post_info;
    ok('B10 · publishPhoto con choices: privacidad elegida + disable_comment=true + brand_organic_toggle',
      out.privacyLevel === 'MUTUAL_FOLLOW_FRIENDS' && pi && pi.privacy_level === 'MUTUAL_FOLLOW_FRIENDS' && pi.disable_comment === true && pi.brand_organic_toggle === true, pi);
  } finally {
    global.fetch = fetchReal;
  }
}

// ------------------------------------------- C · espejo semanal: puerta dura + prefs
async function parteC() {
  console.log('— C · tiktok-semanal: puerta dura y preferencias —');
  if (CONTROL) { console.log('  (control: la parte C no corre — la base no tiene preferencias)'); return; }
  const { DatabaseSync } = require('node:sqlite');
  const sem = require(path.join(TREE, 'tiktok-semanal.js'));
  const ttReal = require(path.join(TREE, 'tiktok.js'));
  const savedAudit = process.env.TIKTOK_AUDITED;
  const freshDb = () => { const db = new DatabaseSync(':memory:'); sem.ensureTables(db); return db; };
  try {
    // C1 · puerta dura con el módulo REAL y la red interceptada: cero fetch, cero filas.
    delete process.env.TIKTOK_AUDITED;
    {
      const db = freshDb();
      db.exec(`CREATE TABLE tiktok_accounts (user_id INTEGER PRIMARY KEY, tiktok_user_id TEXT DEFAULT '', username TEXT DEFAULT '', access_token TEXT DEFAULT '', refresh_token TEXT DEFAULT '', expires_at INTEGER DEFAULT 0, scope TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));`);
      ttReal.saveAccount(db, 1, { open_id: 'oid', access_token: 'AT', refresh_token: 'RT', expires_in: 86400, scope: ttReal.SCOPES }, 'tt.user');
      sem.setOptin(db, 1, true);
      sem.setPrefs(db, 1, { privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: true });
      let ttCalls = 0;
      const fetchReal = global.fetch;
      global.fetch = async (url) => { if (String(url).includes('open.tiktokapis.com')) { ttCalls++; throw new Error('red interceptada'); } return fetchReal(url); };
      try {
        const r = await sem.publishWeeklyBestEffort(db, { userId: 1, postId: 10, videoUrl: 'https://x/v.mp4', title: 't' }, { tiktok: ttReal });
        ok('C1 · sin TIKTOK_AUDITED: skipped sin_auditoria, CERO llamadas a TikTok y CERO filas',
          r.skipped === 'sin_auditoria' && ttCalls === 0 && db.prepare('SELECT COUNT(*) c FROM tiktok_publishes').get().c === 0, r);
      } finally { global.fetch = fetchReal; }
    }
    // C2/C3 · con auditoría: sin prefs no publica; con prefs publica CON ellas.
    process.env.TIKTOK_AUDITED = '1';
    const mkFake = (sink) => ({
      getAccount: () => ({ access_token: 'x' }),
      getValidToken: async () => 'tok',
      publishVideo: async (a) => { sink.push(a); return { publishId: 'pub_c', privacyLevel: a.choices.privacy_level }; },
    });
    {
      const db = freshDb();
      sem.setOptin(db, 1, true);
      const sink = [];
      const r = await sem.publishWeeklyBestEffort(db, { userId: 1, postId: 10, videoUrl: 'https://x/v.mp4', title: 't' }, { tiktok: mkFake(sink) });
      const row = db.prepare('SELECT * FROM tiktok_publishes').get();
      ok('C2 · auditado + optin + conexión, SIN preferencias: skipped sin_preferencias y publishVideo jamás llamado',
        r.skipped === 'sin_preferencias' && sink.length === 0 && row && row.error === 'sin_preferencias', r);
    }
    {
      const db = freshDb();
      sem.setOptin(db, 1, true);
      const prefs = { privacy_level: 'MUTUAL_FOLLOW_FRIENDS', allow_comment: true, allow_duet: false, allow_stitch: true, brand_organic: true, brand_content: false };
      sem.setPrefs(db, 1, prefs);
      const sink = [];
      const r = await sem.publishWeeklyBestEffort(db, { userId: 1, postId: 10, videoUrl: 'https://x/v.mp4', title: 't' }, { tiktok: mkFake(sink) });
      ok('C3 · con preferencias guardadas: el automático publica pasándole EXACTAMENTE esas elecciones',
        r.ok === true && sink.length === 1 && JSON.stringify(sink[0].choices) === JSON.stringify(prefs), sink[0] && sink[0].choices);
      const got = sem.getPrefs(db, 1);
      ok('C4 · getPrefs/setPrefs roundtrip fiel', JSON.stringify(got) === JSON.stringify(prefs), got);
    }
    {
      const db = freshDb();
      let threw = false;
      try { sem.setPrefs(db, 1, { privacy_level: 'SELF_ONLY', brand_content: true }); } catch (e) { threw = true; }
      ok('C5 · setPrefs rechaza branded + SELF_ONLY al guardar', threw && sem.getPrefs(db, 1) === null);
    }
  } finally {
    if (savedAudit === undefined) delete process.env.TIKTOK_AUDITED; else process.env.TIKTOK_AUDITED = savedAudit;
  }
}

// ------------------------------------------------- D/E · boot real (+ stub de red)
const STUB_SRC = `'use strict';
// Precargado con node -r: intercepta open.tiktokapis.com, registra cada
// llamada (JSON lines en TT_STUB_LOG) y responde con el fixture de
// TT_STUB_FIXTURE (forma real de la API v2). El resto pasa a la red real.
const fs = require('fs');
const realFetch = global.fetch;
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.includes('open.tiktokapis.com')) return realFetch(url, opts);
  let body = null;
  try { body = opts.body ? JSON.parse(opts.body) : null; } catch (e) {}
  if (process.env.TT_STUB_LOG) fs.appendFileSync(process.env.TT_STUB_LOG, JSON.stringify({ url: u, body }) + '\\n');
  const fx = JSON.parse(fs.readFileSync(process.env.TT_STUB_FIXTURE, 'utf8'));
  const reply = (data) => ({ ok: true, status: 200, json: async () => ({ data, error: { code: 'ok' } }) });
  if (u.includes('/creator_info/query/')) return reply(fx.creator_info);
  if (u.includes('/video/init/')) return reply({ publish_id: fx.publish_id || 'pub_stub_1' });
  if (u.includes('/content/init/')) return reply({ publish_id: fx.publish_id || 'pub_stub_1' });
  if (u.includes('/status/fetch/')) return reply({ status: 'PUBLISH_COMPLETE', publicaly_available_post_id: ['post_stub_1'] });
  if (u.includes('/oauth/token/')) return { ok: true, status: 200, json: async () => ({ access_token: 'AT_stub', refresh_token: 'RT_stub', open_id: 'oid_stub', expires_in: 86400, scope: 'user.info.basic,video.publish,video.upload' }) };
  throw new Error('tt-stub: endpoint no previsto ' + u);
};
`;

function seedDir(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id, lang) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, business_country) VALUES (?, ?, ?, 'posty', 'trial', ?, 1, 'AR')").run(id, 'tt' + id + '@t.dev', hash, lang);
    ins(920, 'es'); ins(921, 'en');
    const exp = Date.now() + 86400000;
    const acc = (uid) => db.prepare("INSERT INTO tiktok_accounts (user_id, tiktok_user_id, username, access_token, refresh_token, expires_at, scope) VALUES (?, 'oid_tt', 'cafearoma.tt', 'AT_stub', 'RT_stub', ?, 'user.info.basic,video.publish,video.upload')").run(uid, exp);
    acc(920); acc(921);
    const post = (id, uid, pathP, mt, cap) => db.prepare("INSERT INTO posts (id, user_id, image_path, caption, hashtags, status, media_type, published_at) VALUES (?, ?, ?, ?, '#cafe', 'published', ?, datetime('now'))").run(id, uid, pathP, cap, mt);
    post(5001, 920, '/media/reel-5001.mp4', 'video', 'Reel de prueba');
    post(5002, 920, '/media/foto-5002.jpg', 'image', 'Foto de prueba');
    post(5004, 920, '/media/reel-5004.mp4', 'video', 'Reel branded');
    post(5005, 920, '/media/reel-5005.mp4', 'video', 'Reel opciones');
    post(5003, 921, '/media/reel-5003.mp4', 'video', 'Test reel');
    console.log('seed ok');
  `;
  fs.mkdirSync(dataDir, { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

async function bootServer(extraEnv) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ttp-'));
  seedDir(dataDir);
  const stubPath = path.join(dataDir, 'tt-stub.js');
  const fixPath = path.join(dataDir, 'tt-fixture.json');
  const logPath = path.join(dataDir, 'tt-log.jsonl');
  fs.writeFileSync(stubPath, STUB_SRC);
  fs.writeFileSync(fixPath, JSON.stringify({ creator_info: CREATOR_FIXTURE, publish_id: 'pub_stub_1' }));
  fs.writeFileSync(logPath, '');
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS,
    TIKTOK_CLIENT_KEY: 'ck_test', TIKTOK_CLIENT_SECRET: 'cs_test',
    TT_STUB_LOG: logPath, TT_STUB_FIXTURE: fixPath,
    ...(extraEnv || {}),
  };
  delete env.TIKTOK_AUDITED;
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  const child = spawn(process.execPath, ['-r', stubPath, 'server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const j = async (url, opts) => {
    const r = await fetch(BASE + url, opts);
    const t = await r.text();
    let b = null; try { b = JSON.parse(t); } catch (e) {}
    return { status: r.status, body: b, headers: r.headers };
  };
  let ver = null;
  for (let i = 0; i < 200 && !ver; i++) {
    try { const r = await j('/api/version'); if (r.status === 200 && r.body) ver = r.body; } catch (e) {}
    if (!ver) await sleep(400);
  }
  const readLog = () => fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const resetLog = () => fs.writeFileSync(logPath, '');
  return { child, ver, log: () => log, j, readLog, resetLog, dataDir };
}

async function login(j, uid) {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'tt' + uid + '@t.dev', password: 'clave-prueba-1' }) });
  const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
  const pairs = sc.map((c) => String(c).split(';')[0]).filter(Boolean);
  return { status: r.status, cookie: pairs.join('; '), pairs };
}

async function parteD() {
  console.log('— D · boot real: endpoints con creator_info simulado —');
  const S = await bootServer();
  try {
    ok('D0 · el servidor levanta y /api/version responde', !!S.ver, S.log().slice(-300));
    if (!S.ver) return;
    ok('D0b · BUILD servido = ' + (CONTROL ? 'v1500 (base)' : 'v1502'), S.ver.build === (CONTROL ? '20261105-v1500' : '20261105-v1504'), S.ver.build);
    const li = await login(S.j, 920);
    assert(li.status === 200 && li.pairs.length, 'login 920 → ' + li.status);
    const H = { Cookie: li.cookie, 'Content-Type': 'application/json' };
    const post = (url, body) => S.j(url, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });

    if (CONTROL) {
      // El hueco, reproducido a nivel HTTP: sin elecciones, publica igual
      // y la privacidad la pone el servidor (pickPrivacy → PUBLIC, la
      // primera opción «segura» que ofrece el fixture tras su criterio).
      S.resetLog();
      const r = await post('/api/tiktok/publish/5001', {});
      const inits = S.readLog().filter((c) => c.url.includes('/video/init/'));
      ok('D-C1 · control: la base publica en un toque SIN elecciones (200)',
        r.status === 200 && r.body && r.body.ok === true, r.status);
      ok('D-C2 · control: la privacidad salió del servidor (PUBLIC_TO_EVERYONE por pickPrivacy)',
        inits.length === 1 && inits[0].body.post_info.privacy_level === 'PUBLIC_TO_EVERYONE', inits[0] && inits[0].body.post_info);
      return;
    }

    // D1 · creator_info fresco servido a la pantalla.
    const cr = await S.j('/api/tiktok/creator', { headers: H });
    ok('D1 · GET /api/tiktok/creator trae el nickname FRESCO de creator_info',
      cr.status === 200 && cr.body.creator && cr.body.creator.nickname === 'Café Aroma TT', cr.body && cr.body.creator);
    ok('D2 · creator trae las privacy_level_options del fixture y can_post',
      cr.body.creator && JSON.stringify(cr.body.creator.privacy_level_options) === JSON.stringify(CREATOR_FIXTURE.privacy_level_options) && cr.body.creator.can_post === true && cr.body.creator.duet_disabled === true, cr.body.creator);
    ok('D3 · sin preferencias todavía: prefs = null', cr.body.prefs === null, cr.body.prefs);

    // D2 · publish sin elecciones: 400 y ni una llamada a TikTok.
    S.resetLog();
    let r = await post('/api/tiktok/publish/5001', {});
    ok('D4 · publish SIN elecciones → 400 y CERO llamadas a la API de TikTok',
      r.status === 400 && S.readLog().length === 0, { status: r.status, calls: S.readLog().length });

    // D3 · publish con elecciones: sale EXACTAMENTE lo elegido.
    S.resetLog();
    r = await post('/api/tiktok/publish/5001', { title: 'Mi título editado', privacy_level: 'SELF_ONLY', allow_comment: true, allow_duet: false, allow_stitch: true, brand_organic: false, brand_content: false });
    let calls = S.readLog();
    let init = calls.filter((c) => c.url.includes('/video/init/'))[0];
    ok('D5 · publish con elecciones → 200', r.status === 200 && r.body && r.body.ok === true, r.status);
    ok('D6 · el init a TikTok lleva la privacidad ELEGIDA (SELF_ONLY) aunque creator_info ofrece PUBLIC primero',
      !!init && init.body.post_info.privacy_level === 'SELF_ONLY', init && init.body.post_info);
    ok('D7 · el init lleva título editado y flags exactos (comment permitido, duet no, stitch sí, sin disclosure)',
      !!init && init.body.post_info.title === 'Mi título editado' && init.body.post_info.disable_comment === false && init.body.post_info.disable_duet === true && init.body.post_info.disable_stitch === false && init.body.post_info.brand_content_toggle === false, init && init.body.post_info);
    ok('D8 · la respuesta declara la privacidad elegida', r.body.privacy_level === 'SELF_ONLY', r.body);
    const st = await S.j('/api/tiktok/status', { headers: H });
    ok('D9 · las elecciones quedaron GUARDADAS como preferencia semanal (status.semanal.prefs)',
      st.body && st.body.semanal && st.body.semanal.prefs && st.body.semanal.prefs.privacy_level === 'SELF_ONLY' && st.body.semanal.prefs.allow_comment === true, st.body && st.body.semanal);

    // D4 · branded + privado: 400 y ningún init.
    S.resetLog();
    r = await post('/api/tiktok/publish/5004', { privacy_level: 'SELF_ONLY', brand_content: true });
    calls = S.readLog();
    ok('D10 · branded + SELF_ONLY → 400 y ningún /video/init/ (solo la validación contra creator_info)',
      r.status === 400 && calls.filter((c) => c.url.includes('/init/')).length === 0, { status: r.status });

    // D5 · privacidad fuera de las opciones: 400.
    S.resetLog();
    r = await post('/api/tiktok/publish/5005', { privacy_level: 'FOLLOWER_OF_CREATOR' });
    ok('D11 · privacidad fuera de privacy_level_options → 400 y ningún init',
      r.status === 400 && S.readLog().filter((c) => c.url.includes('/init/')).length === 0, { status: r.status });

    // D6 · foto con elecciones: content/init con lo elegido.
    S.resetLog();
    r = await post('/api/tiktok/publish/5002', { privacy_level: 'MUTUAL_FOLLOW_FRIENDS', allow_comment: false, brand_organic: true });
    init = S.readLog().filter((c) => c.url.includes('/content/init/'))[0];
    ok('D12 · foto con elecciones → content/init con privacidad elegida, disable_comment=true y brand_organic_toggle',
      r.status === 200 && !!init && init.body.post_info.privacy_level === 'MUTUAL_FOLLOW_FRIENDS' && init.body.post_info.disable_comment === true && init.body.post_info.brand_organic_toggle === true, init && init.body.post_info);

    // D7 · prefs explícitas: guardar y leer; branded+privado rechazado.
    r = await post('/api/tiktok/prefs', { privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: true, allow_duet: false, allow_stitch: false, brand_organic: false, brand_content: false });
    ok('D13 · POST /api/tiktok/prefs guarda las elecciones declaradas', r.status === 200 && r.body.prefs && r.body.prefs.privacy_level === 'PUBLIC_TO_EVERYONE', r.body);
    const cr2 = await S.j('/api/tiktok/creator', { headers: H });
    ok('D14 · GET /api/tiktok/creator devuelve las preferencias guardadas',
      cr2.body.prefs && cr2.body.prefs.privacy_level === 'PUBLIC_TO_EVERYONE', cr2.body.prefs);
    r = await post('/api/tiktok/prefs', { privacy_level: 'SELF_ONLY', brand_content: true });
    ok('D15 · POST /api/tiktok/prefs con branded + privado → 400', r.status === 400, r.status);
  } finally {
    try { S.child.kill('SIGKILL'); } catch (e) {}
  }
}

// ------------------------------------------------- E · la pantalla en Chromium
async function parteE() {
  console.log('— E · Chromium real: la pantalla previa, ES y EN —');
  if (CONTROL) { console.log('  (control: la parte E no corre — la base no tiene pantalla)'); return; }
  let pw = null;
  for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
    path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
    try { pw = require(cand); break; } catch (e) { /* siguiente */ }
  }
  ok('E0 · playwright-core disponible', !!pw);
  if (!pw) return;
  let exe = '';
  const basePw = path.join(os.homedir(), '.cache/ms-playwright');
  for (const dir of fs.readdirSync(basePw)) {
    if (!dir.startsWith('chromium')) continue;
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const p = path.join(basePw, dir, sub);
      if (fs.existsSync(p)) { exe = p; break; }
    }
    if (exe) break;
  }
  const S = await bootServer();
  let browser = null;
  try {
    if (!S.ver) { ok('E1 · el servidor levanta para Chromium', false, S.log().slice(-300)); return; }
    browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });
    const openSheet = async (uid, postId) => {
      const li = await login(S.j, uid);
      assert(li.status === 200 && li.pairs.length, 'login ' + uid);
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addCookies(li.pairs.map((pr) => {
        const k = pr.indexOf('=');
        return { name: pr.slice(0, k), value: pr.slice(k + 1), url: BASE + '/' };
      }));
      const page = await ctx.newPage();
      await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof pcOpenTikTokSheet === 'function', null, { timeout: 30000 });
      // La bienvenida de cuentas nuevas tapa la pantalla: se retira del DOM.
      await page.evaluate(() => { document.querySelectorAll('#pzWelcomeOv, .pz-welcome-ov').forEach((e) => e.remove()); });
      await page.evaluate((pid) => { pcOpenTikTokSheet(pid); }, postId);
      await page.waitForSelector('.pctt-sheet .pctt-privacy', { timeout: 30000 });
      await page.evaluate(() => { document.querySelectorAll('#pzWelcomeOv, .pz-welcome-ov').forEach((e) => e.remove()); });
      return { ctx, page };
    };
    const setCheck = (page, sel) => page.evaluate((s2) => {
      const el = document.querySelector(s2);
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, sel);
    const sheetState = (page) => page.evaluate(() => {
      const sh = document.querySelector('.pctt-sheet');
      const q = (s) => sh.querySelector(s);
      const qa = (s) => Array.from(sh.querySelectorAll(s));
      return {
        text: sh.textContent || '',
        title: (q('.pcsheet-title') || {}).textContent || '',
        selValue: q('.pctt-privacy').value,
        selOptions: qa('.pctt-privacy option').map((o) => ({ v: o.value, label: o.textContent, disabled: o.disabled })),
        tgl: qa('.pctt-tgl').map((t) => ({ k: t.dataset.k, checked: t.checked, disabled: t.disabled })),
        commercial: q('.pctt-commercial').checked,
        brandHidden: q('.pctt-brandbox').hidden,
        consent: q('.pctt-consent').textContent,
        pubDisabled: q('.pctt-publish').disabled,
        titleVal: q('.pctt-title').value,
      };
    });

    // ---- ES (usuario 920, posteo video 5001) ----
    {
      const { ctx, page } = await openSheet(920, 5001);
      let st = await sheetState(page);
      ok('E1 · ES: la pantalla rinde el nickname FRESCO de creator_info', st.text.includes('Café Aroma TT'), st.text.slice(0, 160));
      ok('E2 · ES: el selector lista SOLO privacy_level_options, con placeholder vacío y SIN default elegido',
        st.selValue === '' && JSON.stringify(st.selOptions.map((o) => o.v)) === JSON.stringify(['', 'PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY']), st.selOptions);
      ok('E3 · ES: etiquetas de privacidad en español (Todos / Solo yo)', st.selOptions.some((o) => o.label === 'Todos') && st.selOptions.some((o) => o.label === 'Solo yo'), st.selOptions);
      ok('E4 · ES: toggles de interacción APAGADOS por defecto; duet GRISADO (el creador lo tiene deshabilitado)',
        st.tgl.length === 3 && st.tgl.every((t) => !t.checked) && st.tgl.find((t) => t.k === 'duet').disabled === true && st.tgl.find((t) => t.k === 'comment').disabled === false, st.tgl);
      ok('E5 · ES: toggle comercial apagado, caja de marcas oculta y Publicar DESHABILITADO hasta elegir',
        st.commercial === false && st.brandHidden === true && st.pubDisabled === true, { commercial: st.commercial, brandHidden: st.brandHidden });
      ok('E6 · ES: la declaración es el texto EXACTO de la guía (sin disclosure)',
        st.consent === CONSENT_BASE, st.consent);
      ok('E7 · ES: el título nace precargado con el caption y es editable', st.titleVal.includes('Reel de prueba'), st.titleVal);
      // Elegir privacidad habilita; branded saca el privado y cambia la declaración.
      await page.selectOption('.pctt-privacy', 'SELF_ONLY');
      st = await sheetState(page);
      ok('E8 · ES: al elegir privacidad a mano, Publicar se habilita', st.pubDisabled === false, st);
      await setCheck(page, '.pctt-commercial');
      st = await sheetState(page);
      ok('E9 · ES: comercial encendido sin ninguna marca → Publicar se deshabilita (mínimo una)',
        st.brandHidden === false && st.pubDisabled === true, st);
      await setCheck(page, '.pctt-brand[data-k="content"]');
      st = await sheetState(page);
      const selfOpt = st.selOptions.find((o) => o.v === 'SELF_ONLY');
      ok('E10 · ES: con Branded content, la opción privada queda DESHABILITADA y la elegida se limpia',
        selfOpt.disabled === true && st.selValue === '', st.selOptions);
      ok('E11 · ES: la declaración cambia al texto EXACTO con Branded Content Policy',
        st.consent === CONSENT_BRAND, st.consent);
      const note = await page.evaluate(() => {
        const n = document.querySelector('.pctt-sheet .pctt-brandnote');
        return n ? { hidden: n.hidden, text: n.textContent } : null;
      });
      ok('E12 · ES: el aviso de branded-no-privado está visible', !!note && note.hidden === false && note.text.length > 10, note);
      // Publicar de verdad desde la pantalla: PUBLIC + branded.
      await page.selectOption('.pctt-privacy', 'PUBLIC_TO_EVERYONE');
      await page.fill('.pctt-title', 'Título desde la pantalla');
      S.resetLog();
      await page.evaluate(() => { document.querySelector('.pctt-publish').click(); });
      await page.waitForFunction(() => !document.querySelector('.pctt-sheet'), null, { timeout: 30000 });
      const init = S.readLog().filter((c) => c.url.includes('/video/init/'))[0];
      ok('E13 · ES: publicar desde la pantalla manda a TikTok EXACTAMENTE lo elegido (PUBLIC + branded + título editado)',
        !!init && init.body.post_info.privacy_level === 'PUBLIC_TO_EVERYONE' && init.body.post_info.brand_content_toggle === true && init.body.post_info.title === 'Título desde la pantalla', init && init.body.post_info);
      await ctx.close();
    }

    // ---- EN (usuario 921, posteo video 5003) ----
    {
      const { ctx, page } = await openSheet(921, 5003);
      const st = await sheetState(page);
      ok('E14 · EN: la pantalla entera sale en inglés (título, placeholder, etiquetas)',
        st.title.includes('Share on TikTok') && st.selOptions[0].label.includes('Choose who can see') && st.selOptions.some((o) => o.label === 'Everyone') && st.selOptions.some((o) => o.label === 'Only me'), st.selOptions);
      ok('E15 · EN: cero español en la pantalla (sin Privacidad/Comentarios/Elegí/Publicás/Título)',
        !/Privacidad|Comentarios|Elegí|Publicás|Contenido comercial|Título/.test(st.text), st.text.slice(0, 200));
      ok('E16 · EN: consentimiento exacto y nickname fresco también en inglés',
        st.consent === CONSENT_BASE && st.text.includes('Café Aroma TT'), st.consent);
      await setCheck(page, '.pctt-commercial');
      await setCheck(page, '.pctt-brand[data-k="content"]');
      const note = await page.evaluate(() => {
        const n = document.querySelector('.pctt-sheet .pctt-brandnote');
        return n ? { hidden: n.hidden, text: n.textContent } : null;
      });
      ok('E17 · EN: el aviso branded-no-privado es el texto EXACTO de la guía',
        !!note && note.hidden === false && note.text === BRANDED_NOT_PRIVATE, note);
      await ctx.close();
    }
  } finally {
    if (browser) try { await browser.close(); } catch (e) {}
    try { S.child.kill('SIGKILL'); } catch (e) {}
  }
}

(async () => {
  console.log((CONTROL ? 'CONTROL (base)' : 'RELEASE') + ' · árbol: ' + TREE);
  parteA();
  await parteB();
  await parteC();
  await parteD();
  await parteE();
  console.log(`\n${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
