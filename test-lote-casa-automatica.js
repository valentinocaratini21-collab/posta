'use strict';

// =====================================================================
// LOTE CASA-AUTOMATICA v1542 — la casa corre como cliente
// =====================================================================
// Decisión del dueño (2026-12-09, «que corra automatica»): las
// cuentas de la casa (12 ES por id · 138 EN por su @) dejan de estar
// frenadas por FRENO-CUENTA-PROPIA en los caminos de generación —
// el motor genera, arma la semana y publica solo, como en cualquier
// cuenta de cliente con autopiloto ON.
//
// El lote levanta el freno en TRES portones de server.js:
//   1 · ensureTodayPost (paso 3): ya no devuelve 'cuenta_propia'.
//   2 · makeIdeaDraft: ya no exige manualExpreso (la vía «Hacelo»
//       del dueño sigue andando, simplemente ya no es la única).
//   3 · La cadena semanal: nextWeekEligible + la guarda de entrada
//       de generateWeekDrafts + autoArmWeek (los barridos que
//       consultan nextWeekEligible — backfillThisWeek, nextWeekSweep,
//       retrySweepFailures — incluyen a la casa en cadena).
// Y deja VIVOS, a propósito, los demás usos de esCuentaPropia:
//   · maybeStartRebuild (rebuild tras vaciado manual),
//   · subirVozGuarda (la puerta de voz no se toca),
//   · serieFeedSweep (barrido de alertas, no generación),
//   · /api/posts/generate-extras (endpoint manual del browser),
//   · rescateSemanaSweep (rescate de semanas de INVITADOS),
//   · bandejaDeps.cuentaFrenada (la Bandeja no se toca),
//   · las puertas de identidad de la casa (Conserje / Venty).
// Los drafts 863/864 y su flag «frenada» no se tocan.
//
// La suite corre contra UN árbol (el del __dirname) y detecta el
// modo por el BUILD_ID: v1542 → expectativas CASA-AUTOMATICA;
// v1541 → expectativas FRENO (contraste: la suite distingue lote de
// base en cada punto [CAMBIA]; los controles de cliente y los usos
// que quedan vivos dan igual en los dos modos).
//   A · Estática: portones, usos vivos, sellos.
//   B · vm: identidad y elegibilidad reales contra DB en memoria.
//   C · Hijo (seed 'arm'): elegibilidad + autoArmWeek exportados.
//   D · Boot real + HTTP: ensure/admin/Hacelo sobre el server real.
//   E · Disciplina de diff (solo con CASA_BUILD_DIR y modo AUTO).
// Uso: node test-lote-casa-automatica.js   (desde la raíz del árbol)

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

delete process.env.HOUSE_USER_IDS; // la identidad de la casa se prueba con el default ('12')

let ok = 0, mal = 0;
function t(nombre, cond, extra) {
  if (cond) { ok++; console.log('  ok  ' + nombre); }
  else { mal++; console.log('  MAL ' + nombre + (extra ? ' — ' + extra : '')); }
}
function seccion(s) { console.log('\n== ' + s + ' =='); }
const ROOT = __dirname;
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };
const TZ = 'America/New_York';
const ADMIN = 'suite-casa';
const WK = '2026-12-14'; // el lunes que viene desde el 2026-12-09

function buscarPuertos(n) {
  let usados = new Set();
  try {
    const out = execFileSync('ss', ['-ltn'], { encoding: 'utf8' });
    for (const m of out.matchAll(/:(\d+)\s/g)) usados.add(Number(m[1]));
  } catch (e) {}
  const libres = [];
  for (let p = 18961; p < 19060 && libres.length < n; p++) if (!usados.has(p)) libres.push(p);
  return libres;
}

// ---------------------------------------------------------------------
// Modo siembra: CASA_SEED=arm (hijo de elegibilidad/auto-armado) o
// CASA_SEED=main (boot HTTP). Cuentas espejo de producción: la casa
// ES es el user 12 (id en la lista) y la casa EN es el user 138 (su
// id NO está en HOUSE_USER_IDS: la cubre su @, como en producción).
// ---------------------------------------------------------------------
if (process.env.CASA_SEED) {
  const bcrypt = require('bcryptjs');
  const db = require('./db');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const ins = (sql, ...p) => db.prepare(sql).run(...p);
  const DESC = 'Posty es tu community manager: posteamos por tu negocio todos los días, con tu producto real.';
  const cuenta = (id, email, ig) => {
    ins(`INSERT INTO users (id, email, password_hash, plan, plan_status) VALUES (?, ?, ?, 'posty', 'active')`, id, email, hash);
    ins(`INSERT INTO profiles (user_id, business_name, ig_username, category, description) VALUES (?, 'Posty', ?, 'Marketing', ?)`, id, ig, DESC);
    ins(`INSERT INTO settings (user_id, timezone) VALUES (?, ?)`, id, TZ);
    ins(`INSERT INTO business_dna (user_id, dna_json) VALUES (?, ?)`, id, JSON.stringify({ producto_estrella: 'Posty, tu community manager' }));
  };
  const post = (id, uid, img, caption) =>
    ins(`INSERT INTO posts (id, user_id, status, media_type, image_path, caption, scheduled_at) VALUES (?, ?, 'draft', 'image', ?, ?, NULL)`, id, uid, img, caption);
  const media = (files) => {
    try {
      const mediaDir = path.join(process.env.DATA_DIR, 'media');
      fs.mkdirSync(mediaDir, { recursive: true });
      for (const f of files) {
        execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1350:duration=1:rate=1', '-frames:v', '1', path.join(mediaDir, f)], { stdio: 'ignore' });
      }
    } catch (e) { console.log('[seed] media:', e.message); }
  };
  if (process.env.CASA_SEED === 'arm') {
    cuenta(138, 'casa-en@posty.app', 'postycommunitymanager');
    cuenta(15, 'login@posty.app', 'cafe.login');
    post(7321, 138, '/media/casa-a.jpg', 'borrador de la casa EN (el auto-armado lo programa)');
    post(7315, 15, '/media/login-a.jpg', 'borrador del control de login (sí se arma)');
    media(['casa-a.jpg', 'login-a.jpg']);
    console.log('[seed] arm: cuentas 138/15 sembradas');
  } else {
    cuenta(12, 'dueno@posty.app', 'posty.communitymanager');
    cuenta(138, 'casa-en@posty.app', 'postycommunitymanager');
    cuenta(13, 'control@posty.app', 'cafe.control');
    cuenta(14, 'genera@posty.app', 'cafe.genera');
    post(7313, 13, '/media/hoy-d.jpg', 'borrador de hoy (control: el ensure lo programa)');
    media(['hoy-d.jpg']);
    console.log('[seed] main: cuentas 12/138/13/14 sembradas');
  }
  process.exit(0);
}

(async () => {
  const SRV = read('server.js');
  const AUTO = SRV.includes("const BUILD_ID = '20261105-v1542';");
  const MODO = AUTO ? 'CASA-AUTOMATICA (v1542)' : 'FRENO (base v1541)';
  console.log('Modo detectado: ' + MODO);

  // -------------------------------------------------------------------
  seccion('A · estática: portones, usos vivos y sellos');
  const SCH = read('scheduler.js');
  const APP = read('public/app.js');
  const IDX = read('public/index.html');
  const IDXEN = read('public/en/index.html');
  t('A0 sellos del modo', AUTO
    ? (SRV.includes("const BUILD_ID = '20261105-v1542';") && APP.includes("const PZ_BUILD = '20261105-v1542';") && (IDX.match(/app\.js\?v=1102/g) || []).length === 2)
    : (SRV.includes("const BUILD_ID = '20261105-v1541';") && APP.includes("const PZ_BUILD = '20261105-v1541';") && (IDX.match(/app\.js\?v=1101/g) || []).length === 2));
  t('A0b styles?v=20261490 intacto en ambos index', IDX.includes('styles.css?v=20261490') && IDXEN.includes('styles.css?v=20261490'));
  t('A1 el helper esCuentaPropia sigue definido (identidad, no se borra)',
    SRV.includes('function esCuentaPropia(uid)') && SRV.includes('HOUSE_USER_IDS') && SRV.includes("'posty.communitymanager'") && SRV.includes("'postycommunitymanager'"));
  const iEnsure = SRV.indexOf('async function ensureTodayPost');
  const ensureSlice = iEnsure > 0 ? SRV.slice(iEnsure, iEnsure + 17000) : '';
  if (AUTO) {
    t('A2 [CAMBIA] ensureTodayPost: sin freno cuenta_propia en el paso de generación',
      !ensureSlice.includes("reason: 'cuenta_propia'") && ensureSlice.includes('await makeIdeaDraft(uid, idea)'));
  } else {
    const iG = ensureSlice.indexOf("reason: 'cuenta_propia'");
    t('A2 [CAMBIA] ensureTodayPost: frena la generación con cuenta_propia (base)',
      iG > 0 && iG < ensureSlice.indexOf('await makeIdeaDraft(uid, idea)'));
  }
  const iElig = SRV.indexOf('function nextWeekEligible');
  const eligSlice = iElig > 0 ? SRV.slice(iElig, iElig + 700) : '';
  t('A3 [CAMBIA] nextWeekEligible: ' + (AUTO ? 'sin gate de cuenta propia (primer gate = on_hold)' : 'cuenta_propia como primer gate (base)'),
    AUTO ? (!eligSlice.includes('cuenta_propia') && eligSlice.includes("'on_hold'"))
         : (eligSlice.indexOf("reason: 'cuenta_propia'") > 0 && eligSlice.indexOf("reason: 'cuenta_propia'") < eligSlice.indexOf("'on_hold'")));
  const iGen = SRV.indexOf('async function generateWeekDrafts');
  const genSlice = iGen > 0 ? SRV.slice(iGen, iGen + 2600) : '';
  t('A4 [CAMBIA] generateWeekDrafts: ' + (AUTO ? 'sin guarda de entrada cuenta_propia' : 'guarda de entrada cuenta_propia (base)'),
    AUTO ? !genSlice.includes("reason: 'cuenta_propia', created: 0") : genSlice.includes("reason: 'cuenta_propia', created: 0"));
  const iArm = SRV.indexOf('async function autoArmWeek');
  const armSlice = iArm > 0 ? SRV.slice(iArm, iArm + 700) : '';
  t('A5 [CAMBIA] autoArmWeek: ' + (AUTO ? 'sin freno de cuenta propia' : 'frena para la casa (base)'),
    AUTO ? !armSlice.includes('cuenta_propia') : armSlice.includes("reason: 'cuenta_propia'"));
  const iMake = SRV.indexOf('async function makeIdeaDraft');
  const makeSlice = iMake > 0 ? SRV.slice(iMake, iMake + 800) : '';
  t('A6 [CAMBIA] makeIdeaDraft: ' + (AUTO ? 'sin backstop; «Hacelo» sigue pasando manualExpreso' : 'backstop con exención manualExpreso (base)'),
    AUTO ? (!makeSlice.includes('esCuentaPropia(uid)') && SRV.includes('makeIdeaDraft(uid, idea, { manualExpreso: true })'))
         : (makeSlice.includes("if (!(opts && opts.manualExpreso) && esCuentaPropia(uid))") && SRV.includes('makeIdeaDraft(uid, idea, { manualExpreso: true })')));
  if (AUTO) t('A6b notas CASA-AUTOMATICA en los cinco puntos del lote', (SRV.match(/LOTE CASA-AUTOMATICA/g) || []).length >= 5,
    'conteo=' + (SRV.match(/LOTE CASA-AUTOMATICA/g) || []).length);
  // Usos que quedan vivos (idénticos en los dos modos):
  const iReb = SRV.indexOf('function maybeStartRebuild');
  t('A7 VIVO maybeStartRebuild: el rebuild tras vaciado manual sigue frenado para la casa',
    iReb > 0 && SRV.slice(iReb, iReb + 400).includes("reason: 'cuenta_propia'"));
  const iVoz = SRV.indexOf('function subirVozGuarda');
  t('A8 VIVO subirVozGuarda: la puerta de voz sigue sin mover el plan de la casa',
    iVoz > 0 && SRV.slice(iVoz, iVoz + 500).includes('esCuentaPropia(uid)'));
  const iSerie = SRV.indexOf('function serieFeedSweep');
  t('A9 VIVO serieFeedSweep: el barrido de alertas sigue excluyendo a la casa',
    iSerie > 0 && SRV.slice(iSerie, iSerie + 900).includes('esCuentaPropia(a.user_id)'));
  const iExt = SRV.indexOf("app.post('/api/posts/generate-extras'");
  t('A10 VIVO /api/posts/generate-extras (endpoint manual): sigue frenado para la casa',
    iExt > 0 && SRV.slice(iExt, iExt + 900).includes('esCuentaPropia(uid)'));
  const iResc = SRV.indexOf('async function rescateSemanaSweep');
  t('A11 VIVO rescateSemanaSweep: el rescate de invitados sigue sin re-enganchar a la casa',
    iResc > 0 && SRV.slice(iResc, iResc + 1200).includes('igEsDeLaCasa(ig)'));
  t('A12 VIVO Bandeja: bandejaDeps.cuentaFrenada sigue inyectando esCuentaPropia',
    SRV.includes('cuentaFrenada: (db2, uid) => esCuentaPropia(uid)'));
  t('A13 VIVO puertas de identidad: Conserje/Venty siguen reconociendo a la casa',
    SRV.includes("app.get('/api/venty/consola'") && SRV.includes("error: 'solo_casa'") && SRV.includes('puertaConserjeEsCasa'));
  t('A14 el publicador no se toca (scheduler.js sin esCuentaPropia)', !SCH.includes('esCuentaPropia'));
  const iPieza = SRV.indexOf("app.post('/api/admin/trial/pieza-mano'");
  t('A15 la puerta de la mano (pieza-mano) no ganó la guarda', iPieza > 0 && !SRV.slice(iPieza, iPieza + 6000).includes('esCuentaPropia'));

  // -------------------------------------------------------------------
  seccion('B · vm: identidad y elegibilidad reales');
  const { DatabaseSync } = require('node:sqlite');
  const vm = require('vm');
  try {
    const extraer = (nombre) => {
      const i = SRV.indexOf('function ' + nombre + '(');
      if (i < 0) return null;
      const j = SRV.indexOf('\n}', i);
      return j > i ? SRV.slice(i, j + 2) : null;
    };
    const fIg = extraer('igEsDeLaCasa');
    const fEs = extraer('esCuentaPropia');
    const fElig = extraer('nextWeekEligible');
    t('B0 las tres funciones se extraen del server real', !!(fIg && fEs && fElig));
    const d = new DatabaseSync(':memory:');
    d.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, ig_username TEXT DEFAULT '');
            CREATE TABLE profiles (user_id INTEGER, ig_username TEXT DEFAULT '');
            CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, week_key TEXT, status TEXT);
            INSERT INTO users (id, ig_username) VALUES (12, ''), (138, ''), (13, ''), (55, ''), (56, 'postycommunitymanager');
            INSERT INTO profiles (user_id, ig_username) VALUES (12, 'posty.communitymanager'), (138, 'postycommunitymanager'), (13, 'cafe.control'), (55, '');`);
    const ctx = {
      db: d, process, console,
      HOUSE_IGS: new Set(['posty.communitymanager', 'postycommunitymanager']),
      userOnHold: () => false, planOrTrialOk: () => true, activeRecently: () => true, pipelineAliveRecently: () => true,
    };
    vm.createContext(ctx);
    vm.runInContext(fIg + '\n' + fEs + '\n' + fElig + '\nthis.__x = { esCuentaPropia, nextWeekEligible, igEsDeLaCasa };', ctx);
    const X = ctx.__x;
    t('B1 identidad: la casa ES por id (12)', X.esCuentaPropia(12) === true);
    t('B2 identidad: la casa EN por su @ (138, id fuera de la lista)', X.esCuentaPropia(138) === true);
    t('B2b identidad: el @ también ata desde users.ig_username (56, sin fila en profiles)', X.esCuentaPropia(56) === true);
    t('B3 identidad: el cliente no es casa (13)', X.esCuentaPropia(13) === false);
    const e12 = X.nextWeekEligible(12, WK);
    const e138 = X.nextWeekEligible(138, WK);
    const e13 = X.nextWeekEligible(13, WK);
    if (AUTO) {
      t('B4 [CAMBIA] elegibilidad semanal: la casa (12 y 138) es elegible como cliente',
        e12.ok === true && e138.ok === true, JSON.stringify({ e12, e138 }));
    } else {
      t('B4 [CAMBIA] elegibilidad semanal: la casa queda fuera con cuenta_propia (base)',
        e12.ok === false && e12.reason === 'cuenta_propia' && e138.ok === false && e138.reason === 'cuenta_propia',
        JSON.stringify({ e12, e138 }));
    }
    t('B5 elegibilidad semanal: el cliente pasa como siempre', e13.ok === true, JSON.stringify(e13));
    const ctxRoto = { db: { prepare() { throw new Error('db caída'); } }, process, console, HOUSE_IGS: ctx.HOUSE_IGS, userOnHold: () => false, planOrTrialOk: () => true, activeRecently: () => true, pipelineAliveRecently: () => true };
    vm.createContext(ctxRoto);
    vm.runInContext(fIg + '\n' + fEs + '\nthis.__y = { esCuentaPropia };', ctxRoto);
    t('B6 fail-closed intacto: identidad ilegible → true', ctxRoto.__y.esCuentaPropia(55) === true);
  } catch (e) {
    t('B excepción: ' + e.message, false);
  }

  // -------------------------------------------------------------------
  seccion('C · hijo: elegibilidad, rebuild (vivo) y auto-armado exportados');
  const puertos = buscarPuertos(2);
  t('C0 hay dos puertos libres verificados con ss', puertos.length === 2, JSON.stringify(puertos));
  const PORT = puertos[0] || 18961;
  const PORT_HIJO = puertos[1] || 18962;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q1En = (dataDir, sql, ...p) => {
    const dd = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
    try { return dd.prepare(sql).get(...p); } finally { dd.close(); }
  };
  const nPostsEn = (dataDir, uid) => q1En(dataDir, 'SELECT COUNT(*) AS n FROM posts WHERE user_id = ?', uid).n;

  const DATA_ARM = fs.mkdtempSync(path.join(ROOT, '.tmp-casa-arm-'));
  try {
    execFileSync('node', [__filename], { cwd: ROOT, env: { ...process.env, CASA_SEED: 'arm', DATA_DIR: DATA_ARM }, stdio: 'pipe' });
    t('C0b la semilla arm cargó', true);
  } catch (e) { t('C0b la semilla arm cargó', false, String((e && (e.stdout || e.stderr)) || e).slice(-300)); }
  let hijoOut = '';
  try {
    hijoOut = execFileSync('node', ['-e', `
      const srv = require(process.env.SRV_PATH);
      (async () => {
        await new Promise((r) => setTimeout(r, 2500));
        console.log('ELIG138 ' + JSON.stringify(srv.nextWeekEligible(138, '${WK}')));
        console.log('ELIG15 ' + JSON.stringify(srv.nextWeekEligible(15, '${WK}')));
        console.log('REB138 ' + JSON.stringify(srv.maybeStartRebuild(138, '${WK}')));
        const a = await srv.autoArmWeek(138, 'suite-casa');
        const b = await srv.autoArmWeek(15, 'suite-casa');
        console.log('ARM138 ' + JSON.stringify(a && { ok: a.ok, reason: a.reason, n: (a.scheduled || []).length }));
        console.log('ARM15 ' + JSON.stringify(b && { ok: b.ok, reason: b.reason, n: (b.scheduled || []).length }));
        process.exit(0);
      })().catch((e) => { console.log('HIJO-ERROR ' + e.message); process.exit(0); });
    `], { cwd: ROOT, env: { ...process.env, DATA_DIR: DATA_ARM, PORT: String(PORT_HIJO), SRV_PATH: path.join(ROOT, 'server.js'), OPENAI_API_KEY: '' }, timeout: 280000, maxBuffer: 8 * 1024 * 1024 }).toString();
  } catch (e) { hijoOut = 'HIJO-SPAWN-ERROR ' + e.message + ' ' + (e.stdout || '').toString().slice(-300); }
  const linea = (tag) => { const m = hijoOut.split('\n').find((l) => l.startsWith(tag + ' ')); try { return m ? JSON.parse(m.slice(tag.length + 1)) : null; } catch (e) { return null; } };
  const elig138 = linea('ELIG138'), elig15 = linea('ELIG15'), reb138 = linea('REB138'), arm138 = linea('ARM138'), arm15 = linea('ARM15');
  if (AUTO) {
    t('C1 [CAMBIA] elegibilidad real (boot): la casa EN (138) es elegible para la semana',
      !!elig138 && elig138.ok === true, JSON.stringify(elig138));
  } else {
    t('C1 [CAMBIA] elegibilidad real (boot): la casa EN frena con cuenta_propia (base)',
      !!elig138 && elig138.ok === false && elig138.reason === 'cuenta_propia', JSON.stringify(elig138));
  }
  t('C2 elegibilidad real: el control (15) es elegible en los dos modos',
    !!elig15 && elig15.ok === true, JSON.stringify(elig15));
  t('C3 VIVO rebuild: maybeStartRebuild(138) sigue frenado con cuenta_propia en los dos modos',
    !!reb138 && reb138.rebuilding === false && reb138.reason === 'cuenta_propia', JSON.stringify(reb138));
  const p7321 = q1En(DATA_ARM, 'SELECT status FROM posts WHERE id = 7321');
  const p7315 = q1En(DATA_ARM, 'SELECT status FROM posts WHERE id = 7315');
  if (AUTO) {
    t('C4 [CAMBIA] autoArmWeek(138): la semana de la casa se arma sola (programa su borrador o crea extras)',
      !!arm138 && arm138.reason !== 'cuenta_propia' && ((p7321 && p7321.status === 'scheduled') || nPostsEn(DATA_ARM, 138) > 1),
      JSON.stringify({ arm138, post: p7321, n: nPostsEn(DATA_ARM, 138) }));
  } else {
    t('C4 [CAMBIA] autoArmWeek(138): frena con cuenta_propia y el borrador queda intacto (base)',
      !!arm138 && arm138.reason === 'cuenta_propia' && p7321 && p7321.status === 'draft',
      JSON.stringify({ arm138, post: p7321 }));
  }
  t('C5 autoArmWeek del control (15): se armó como siempre',
    !!arm15 && arm15.reason !== 'cuenta_propia' && ((p7315 && p7315.status === 'scheduled') || nPostsEn(DATA_ARM, 15) > 1),
    JSON.stringify({ arm15, post: p7315, n: nPostsEn(DATA_ARM, 15) }));
  try { fs.rmSync(DATA_ARM, { recursive: true, force: true }); } catch (e) {}

  // -------------------------------------------------------------------
  seccion('D · boot real + HTTP: el día de la casa se genera como el de un cliente');
  const DATA = fs.mkdtempSync(path.join(ROOT, '.tmp-casa-'));
  try {
    execFileSync('node', [__filename], { cwd: ROOT, env: { ...process.env, CASA_SEED: 'main', DATA_DIR: DATA }, stdio: 'pipe' });
    t('D0b la semilla main cargó', true);
  } catch (e) { t('D0b la semilla main cargó', false, String((e && (e.stdout || e.stderr)) || e).slice(-300)); }
  const srv = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: DATA, PORT: String(PORT), ADMIN_TOKEN: ADMIN, OPENAI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const BASE = `http://127.0.0.1:${PORT}`;
  const nPosts = (uid) => nPostsEn(DATA, uid);
  async function waitBoot(tries = 90) {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`${BASE}/api/version`); if (r.ok) return true; } catch (e) {}
      await sleep(500);
    }
    return false;
  }
  async function login(email) {
    const rr = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'suite-pass' }),
    });
    const cookie = (rr.headers.get('set-cookie') || '').split(';')[0];
    return { status: rr.status, cookie };
  }
  async function api(cookie, method, p, body) {
    const rr = await fetch(BASE + p, {
      method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await rr.json(); } catch (e) {}
    return { status: rr.status, data };
  }
  async function adminApi(method, p, body) {
    const rr = await fetch(`${BASE}${p}${p.includes('?') ? '&' : '?'}token=${ADMIN}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await rr.json(); } catch (e) {}
    return { status: rr.status, data };
  }
  async function lastResult(cookie, despuesDe) {
    for (let i = 0; i < 60; i++) {
      const r = await api(cookie, 'GET', '/api/week/last-result');
      if (r.data && r.data.has && r.data.result && (r.data.result.at || 0) >= despuesDe) return r.data.result;
      await sleep(400);
    }
    return null;
  }
  const wRun = (sql, ...p) => { const dd = new DatabaseSync(path.join(DATA, 'posta.db')); try { return dd.prepare(sql).run(...p); } finally { dd.close(); } };
  const q1 = (sql, ...p) => q1En(DATA, sql, ...p);
  try {
    t('D0 boot: el server levanta', await waitBoot(), srvLog.slice(-400));
    const ses12 = await login('dueno@posty.app');
    const ses138 = await login('casa-en@posty.app');
    const ses13 = await login('control@posty.app');
    const ses14 = await login('genera@posty.app');
    t('D0c login de las cuatro cuentas', !!(ses12.cookie && ses138.cookie && ses13.cookie && ses14.cookie),
      `12:${ses12.status} 138:${ses138.status} 13:${ses13.status} 14:${ses14.status}`);

    // D1 · la casa ES (12), día vacío: el asegurador intenta generar
    // como a un cliente — su corte es la falta de clave de IA
    // (no_key/ai_error), jamás el freno. En la base: cuenta_propia.
    let t0 = Date.now();
    await api(ses12.cookie, 'POST', '/api/week/ensure', {});
    const lr12 = await lastResult(ses12.cookie, t0);
    if (AUTO) {
      t('D1 [CAMBIA] ensure de la casa ES: genera (corta por la IA, no por el freno)',
        !!lr12 && lr12.reason !== 'cuenta_propia' && (lr12.reason === 'no_key' || lr12.reason === 'ai_error'),
        JSON.stringify(lr12));
    } else {
      t('D1 [CAMBIA] ensure de la casa ES: frena con cuenta_propia (base)',
        !!lr12 && lr12.reason === 'cuenta_propia', JSON.stringify(lr12));
    }
    t('D1b sin clave de IA no nace ningún posteo (12)', nPosts(12) === 0);

    // D2 · la casa EN (138, solo por su @): el mismo comportamiento.
    t0 = Date.now();
    await api(ses138.cookie, 'POST', '/api/week/ensure', {});
    const lr138 = await lastResult(ses138.cookie, t0);
    if (AUTO) {
      t('D2 [CAMBIA] ensure de la casa EN (por su @): genera como cliente',
        !!lr138 && lr138.reason !== 'cuenta_propia' && (lr138.reason === 'no_key' || lr138.reason === 'ai_error'),
        JSON.stringify(lr138));
    } else {
      t('D2 [CAMBIA] ensure de la casa EN: frena con cuenta_propia (base)',
        !!lr138 && lr138.reason === 'cuenta_propia', JSON.stringify(lr138));
    }
    t('D2b sin clave de IA no nace ningún posteo (138)', nPosts(138) === 0);

    // D3 · control con borrador: el ensure lo programa como siempre.
    t0 = Date.now();
    await api(ses13.cookie, 'POST', '/api/week/ensure', {});
    const lr13 = await lastResult(ses13.cookie, t0);
    const p7313 = q1('SELECT status FROM posts WHERE id = 7313');
    t('D3 control: el ensure programa el borrador de hoy, igual en los dos modos',
      !!lr13 && lr13.ok === true && p7313 && p7313.status === 'scheduled',
      JSON.stringify({ lr: lr13, post: p7313 }));

    // D4 · control sin borrador: intenta generar; su reason es la
    // referencia de «comportamiento de cliente» para D1/D2.
    t0 = Date.now();
    await api(ses14.cookie, 'POST', '/api/week/ensure', {});
    const lr14 = await lastResult(ses14.cookie, t0);
    t('D4 control: la generación no está frenada (reason ≠ cuenta_propia)',
      !!lr14 && lr14.reason !== 'cuenta_propia', JSON.stringify(lr14));
    if (AUTO) {
      t('D4b la casa se comporta EXACTAMENTE como el cliente control (mismo reason de corte)',
        !!lr12 && !!lr14 && lr12.reason === lr14.reason,
        JSON.stringify({ casa: lr12 && lr12.reason, control: lr14 && lr14.reason }));
    }

    // D5 · BACKSTOP por la puerta admin de ideas (sin manualExpreso):
    // la casa pasa la guarda y corta por la clave, como el control.
    wRun(`INSERT INTO posty_ideas (user_id, title, brief, status) VALUES (12, 'Idea de la casa', 'brief de prueba', 'pending')`);
    const idea12 = q1('SELECT id FROM posty_ideas WHERE user_id = 12 ORDER BY id DESC LIMIT 1');
    const rm12 = await adminApi('POST', '/api/admin/ideas/make', { idea_id: idea12.id });
    if (AUTO) {
      t('D5 [CAMBIA] backstop: /api/admin/ideas/make para la casa pasa la guarda (corta por la IA)',
        rm12.data && rm12.data.reason !== 'cuenta_propia' && nPosts(12) === 0,
        JSON.stringify(rm12.data).slice(0, 200));
    } else {
      t('D5 [CAMBIA] backstop: /api/admin/ideas/make para la casa devuelve cuenta_propia (base)',
        rm12.data && rm12.data.ok === false && rm12.data.reason === 'cuenta_propia' && nPosts(12) === 0,
        JSON.stringify(rm12.data).slice(0, 200));
    }
    wRun(`INSERT INTO posty_ideas (user_id, title, brief, status) VALUES (13, 'Idea del control', 'brief de prueba', 'pending')`);
    const idea13 = q1('SELECT id FROM posty_ideas WHERE user_id = 13 ORDER BY id DESC LIMIT 1');
    const rm13 = await adminApi('POST', '/api/admin/ideas/make', { idea_id: idea13.id });
    t('D5b backstop: el control pasa la guarda en los dos modos',
      rm13.data && rm13.data.reason !== 'cuenta_propia', JSON.stringify(rm13.data).slice(0, 200));

    // D6 · «Hacelo» del dueño (manualExpreso): la vía manual sigue
    // andando — llega a makeIdeaDraft y corta SOLO por la clave de
    // IA (502 genérico), idéntico en los dos modos.
    wRun(`INSERT INTO posty_ideas (user_id, title, brief, status) VALUES (12, 'Idea para Hacelo', 'brief de prueba', 'pending')`);
    const ideaH = q1(`SELECT id FROM posty_ideas WHERE user_id = 12 AND title = 'Idea para Hacelo' ORDER BY id DESC LIMIT 1`);
    const rh = await api(ses12.cookie, 'POST', `/api/ideas/${ideaH.id}/make`, {});
    t('D6 manualExpreso sigue vivo: «Hacelo» responde el 502 genérico de IA (sin freno nuevo ni viejo)',
      rh.status === 502 && rh.data && String(rh.data.error || '').includes('No pude armar el posteo') && nPosts(12) === 0,
      JSON.stringify({ status: rh.status, data: rh.data }).slice(0, 220));

    // D7 · MOTOR SEMANAL por la puerta admin: generate-week corre el
    // pipeline para la casa (su log ya no trae el freno); el control
    // corre como siempre.
    const logAntes = srvLog.length;
    await adminApi('POST', '/api/admin/generate-week', { user_id: 12 });
    let log12 = '';
    for (let i = 0; i < 90; i++) {
      log12 = srvLog.slice(logAntes);
      if (log12.includes('[admin-rescue] usuario 12:')) break;
      await sleep(700);
    }
    if (AUTO) {
      t('D7 [CAMBIA] generate-week admin: el pipeline corre para la casa (sin línea de freno)',
        log12.includes('[admin-rescue] usuario 12:') && !log12.includes('cuenta propia — no se genera') && !log12.includes('usuario 12: cuenta propia'),
        log12.slice(0, 300));
    } else {
      t('D7 [CAMBIA] generate-week admin: la casa frena en el pipeline (base)',
        log12.includes('[pipeline:admin-rescue] usuario 12: cuenta propia'), log12.slice(0, 300));
    }
    const logAntes14 = srvLog.length;
    await adminApi('POST', '/api/admin/generate-week', { user_id: 14 });
    await sleep(4000);
    const log14 = srvLog.slice(logAntes14);
    t('D7b generate-week admin: el control no frena por la guarda en los dos modos',
      log14.includes('[admin-rescue] usuario 14:') && !log14.includes('cuenta_propia'), log14.slice(0, 300));
  } catch (e) {
    t('D excepción: ' + e.message, false, srvLog.slice(-300));
  } finally {
    try { srv.kill('SIGTERM'); } catch (e) {}
    await sleep(600);
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
  }

  // -------------------------------------------------------------------
  const BUILD_DIR = process.env.CASA_BUILD_DIR || '';
  if (AUTO && BUILD_DIR) {
    seccion('E · disciplina de diff (base vs release del build)');
    const difflines = (a, b) => {
      try { execFileSync('diff', [a, b], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }); return ''; }
      catch (e) { return (e.stdout || '').toString(); }
    };
    const dSrv = difflines(path.join(BUILD_DIR, 'base', 'server.js'), path.join(BUILD_DIR, 'release', 'server.js'));
    const headers = [...dSrv.matchAll(/^(\d+)(?:,(\d+))?[acd]\d+(?:,\d+)?$/gm)].map((m) => Number(m[1]));
    const anchors = [4369, 25816, 27204, 27222, 27699, 29690, 52622];
    const fuera = headers.filter((h) => !anchors.some((a) => Math.abs(h - a) <= 45));
    t('E1 el diff de server.js: todos los hunks caen en las regiones del lote + sellos (7 zonas, 8 hunks)',
      headers.length >= 7 && headers.length <= 8 && fuera.length === 0, JSON.stringify({ headers, fuera }));
    const cambiadas = dSrv.split('\n').filter((l) => l.startsWith('<') || l.startsWith('>')).length;
    t('E2 el diff de server.js es acotado (≤ 90 líneas cambiadas)', cambiadas > 0 && cambiadas <= 90, 'cambiadas=' + cambiadas);
    const dApp = difflines(path.join(BUILD_DIR, 'base', 'public', 'app.js'), path.join(BUILD_DIR, 'release', 'public', 'app.js'));
    t('E3 el diff de app.js es SOLO el sello PZ_BUILD',
      dApp.includes("PZ_BUILD = '20261105-v1541'") && dApp.includes("PZ_BUILD = '20261105-v1542'")
      && dApp.split('\n').filter((l) => l.startsWith('<') || l.startsWith('>')).length === 2);
    const dIdx = difflines(path.join(BUILD_DIR, 'base', 'public', 'index.html'), path.join(BUILD_DIR, 'release', 'public', 'index.html'));
    t('E4 el diff de index.html es SOLO el ?v= (×2)',
      dIdx.split('\n').filter((l) => l.startsWith('<') || l.startsWith('>')).length === 4
      && (dIdx.match(/app\.js\?v=1102/g) || []).length === 2);
  }

  console.log(`\nTOTAL: ${ok} ok · ${mal} mal`);
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error('suite:', e); process.exit(1); });
