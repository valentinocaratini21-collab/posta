'use strict';
/*
 * LOTE INICIO-SIN-CUELGUE (v1539) — la grilla de Inicio no puede
 * quedar en «loading your home...» para siempre.
 *
 * Caso real (1/12, 23:59): la cuenta del dueño (user 138) quedó 10+
 * minutos con el esqueleto de carga. La grilla espera el veredicto de
 * GET /api/home/live-grid, que NO leía el snapshot guardado: dispara
 * una lectura fresca completa contra un tope de 8 s (Promise.race) y
 * la lectura completa (media oficial + perfil + localizar miniaturas
 * + reconciliación) no entra confiablemente en 8 s. El cliente
 * reintenta 10×8 s y abandona en silencio — esqueleto eterno por
 * diseño («jamás se planta la grilla vencida», INICIO-GRILLA-REAL).
 * El snapshot del 138 estaba completo y fresco (10/10, guardado
 * durante el cuelgue) y no destrababa nada: live-grid lo ignoraba.
 *
 * El arreglo (server.js, conservador):
 *  · homeLiveGridVerdictFrom(payload): el veredicto (cobertura
 *    completa → {shortcodes, window_oldest}; si no, null) sale de una
 *    función pura compartida, con las MISMAS guardas fail-closed.
 *  · Si la lectura fresca no llega a veredicto completo y el
 *    snapshot guardado pasa el mismo veredicto y es fresco
 *    (≤30 min, HOME_LIVE_GRID_SNAPSHOT_MAX_AGE_MS), el endpoint
 *    responde complete:true con verdict_source:'snapshot' y la
 *    lectura de fondo sigue corriendo (el próximo veredicto es
 *    vivo). Sin snapshot completo/fresco: complete:false, como hoy.
 *  · El cliente NO cambia (salvo el sello PZ_BUILD por paridad): un
 *    veredicto completo pinta igual venga de donde venga.
 *
 * Qué afirma esta suite:
 *  A · estática: sintaxis, helper definido 1 vez y usado en las dos
 *      vías, constante de 30 min, marcas verdict_source, sellos.
 *  B · VM: homeLiveGridVerdictFrom REAL — completo, parcial, ventana
 *      vacía, cuenta vacía, sin fechas, sin conteo, payload nulo.
 *  C · VM: el endpoint REAL extraído, con la lectura y el snapshot
 *      controlados — lectura rápida → 'live'; lectura lenta (9,5 s)
 *      + snapshot fresco completo → 'snapshot' a los ~8 s y el
 *      próximo veredicto vuelve a ser 'live' cuando la lectura de
 *      fondo completa; snapshot viejo o incompleto → complete:false;
 *      lectura parcial + snapshot completo fresco → 'snapshot';
 *      sin @ → complete:false.
 *  D · boot real + Chromium: cuenta semilla con snapshot completo
 *      sembrado fresco y lectura viva imposible (handle sin cuenta
 *      real) — /api/home/live-grid responde verdict_source:'snapshot'
 *      y el Inicio pinta la grilla real (no el esqueleto eterno).
 *
 * Control contra la base v1478: A/B/C fallan (el helper y el respaldo
 * no existen; el endpoint extraído no conoce verdict_source y ante la
 * lectura lenta responde complete:false) y en D el endpoint real
 * responde complete:false y la grilla queda en carga.
 *
 * Uso: node test-lote-inicio-sin-cuelgue.js [árbol]
 *   La sección D bootea el árbol dado (necesita node_modules
 *   alcanzable: el árbol de corrida o NODE_PATH).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync, spawn } = require('child_process');

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : __dirname;
let ok = 0, mal = 0;
function t(nombre, cond, extra) {
  if (cond) { ok++; console.log('  ✓ ' + nombre); }
  else { mal++; console.log('  ✗ ' + nombre + (extra ? ' — ' + extra : '')); }
}
function seccion(s) { console.log('\n== ' + s + ' =='); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function buscarPuerto() {
  for (let p = 37180; p < 37300; p++) {
    try {
      const out = execFileSync('ss', ['-ltn'], { encoding: 'utf8' });
      if (!out.includes(':' + p + ' ')) return p;
    } catch (e) { return p; }
  }
  return 0;
}
function extraerFn(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  if (i < 0) return null;
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(i, j + 1); }
  }
  return null;
}
function extraerRuta(src, ruta) {
  const i = src.indexOf("app.get('" + ruta + "'");
  if (i < 0) return null;
  let depth = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(i, j + 2); } // incluye el «;»
  }
  return null;
}

const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ---------------------------------------------------------------------
function seccionA() {
  seccion('A · estática');
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, 'server.js')]); t('A1 node --check server.js', true); }
  catch (e) { t('A1 node --check server.js', false, String(e.message).slice(-200)); }
  const defs = (srvSrc.match(/function homeLiveGridVerdictFrom\b/g) || []).length;
  const calls = (srvSrc.match(/homeLiveGridVerdictFrom\(/g) || []).length;
  t('A2 homeLiveGridVerdictFrom: definida 1 vez, usada en las 2 vías (vivo + snapshot)', defs === 1 && calls >= 3, 'defs=' + defs + ' calls=' + calls);
  t('A3 la constante de frescura es 30 min', /const HOME_LIVE_GRID_SNAPSHOT_MAX_AGE_MS = 30 \* 60 \* 1000;/.test(srvSrc));
  t('A4 el endpoint marca la fuente del veredicto', srvSrc.includes("verdict_source: 'live'") && srvSrc.includes("verdict_source: 'snapshot'"));
  t('A5 el respaldo re-dispara la lectura de fondo', /snapVerdict\) \{\s*\n\s*try \{ homeProfileRefreshOnce\(uid, handle\);/.test(srvSrc));
  t('A6 sellos v1539 (BUILD + PZ_BUILD + ?v=1100)',
    srvSrc.includes("const BUILD_ID = '20261105-v1539';")
    && appSrc.includes("const PZ_BUILD = '20261105-v1539';")
    && fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8').includes('/app.js?v=1100'));
  t('A7 el helper está exportado (module.exports)', srvSrc.includes('homeLiveGridComplete, homeLiveGridVerdictFrom,'));
  t('A8 la carrera de 8 s y el fail-closed siguen intactos',
    srvSrc.includes('new Promise((r) => setTimeout(() => r(null), 8000))')
    && srvSrc.includes("return res.json({ ok: true, complete: false });"));
}

// ---------------------------------------------------------------------
function cargarHelper() {
  const partes = ['homeLiveGridComplete', 'homeLiveGridVerdictFrom'].map((n) => extraerFn(srvSrc, n));
  if (!partes.every(Boolean)) return null;
  const ctx = { Date, Number, String, Array, Object, isFinite, NumberIsFinite: Number.isFinite };
  vm.createContext(ctx);
  vm.runInContext(partes.join('\n'), ctx);
  return ctx;
}
function seccionB() {
  seccion('B · VM: homeLiveGridVerdictFrom (real)');
  const ctx = cargarHelper();
  t('B0 el helper y homeLiveGridComplete se extraen', !!ctx);
  if (!ctx) return;
  const ahoraS = Math.floor(Date.now() / 1000);
  const rec = (code, haceS) => ({ shortcode: code, taken_at: ahoraS - haceS, img: '/media/x.jpg' });
  const completo = { posts_count: 3, recents: [rec('AAA', 3600), rec('BBB', 7200), rec('CCC', 10800)] };
  const v = ctx.homeLiveGridVerdictFrom(completo);
  t('B1 lectura completa → veredicto con los 3 códigos', !!v && v.shortcodes.join(',') === 'AAA,BBB,CCC', JSON.stringify(v));
  t('B2 window_oldest = el taken_at más viejo', !!v && v.window_oldest === new Date((ahoraS - 10800) * 1000).toISOString(), v && v.window_oldest);
  t('B3 ventana parcial (2 de 3) → null', ctx.homeLiveGridVerdictFrom({ posts_count: 3, recents: completo.recents.slice(0, 2) }) === null);
  t('B4 ventana vacía con cuenta no vacía → null', ctx.homeLiveGridVerdictFrom({ posts_count: 3, recents: [] }) === null);
  const v0 = ctx.homeLiveGridVerdictFrom({ posts_count: 0, recents: [] });
  t('B5 cuenta vacía (total 0) → veredicto válido, ventana total', !!v0 && v0.shortcodes.length === 0 && v0.window_oldest === new Date(0).toISOString(), JSON.stringify(v0));
  t('B6 sin fechas en la ventana → null (sin piso no se filtra)', ctx.homeLiveGridVerdictFrom({ posts_count: 1, recents: [{ shortcode: 'AAA', taken_at: null }] }) === null);
  const vNc = ctx.homeLiveGridVerdictFrom({ posts_count: null, recents: [rec('AAA', 3600)] });
  t('B7 sin conteo real → veredicto (no se puede probar parcialidad)', !!vNc && vNc.shortcodes.join(',') === 'AAA');
  t('B8 payload nulo o sin recents → null', ctx.homeLiveGridVerdictFrom(null) === null && ctx.homeLiveGridVerdictFrom({}) === null);
}

// ---------------------------------------------------------------------
async function seccionC() {
  seccion('C · VM: el endpoint real, lectura y snapshot controlados');
  const ruta = extraerRuta(srvSrc, '/api/home/live-grid');
  const helper = ['homeLiveGridComplete', 'homeLiveGridVerdictFrom'].map((n) => extraerFn(srvSrc, n));
  const cte = (srvSrc.match(/const HOME_LIVE_GRID_SNAPSHOT_MAX_AGE_MS = [^;]+;/) || [])[0];
  t('C0 ruta, helper y constante se extraen del server real', !!ruta && helper.every(Boolean) && !!cte);
  if (!ruta || !helper.every(Boolean) || !cte) return;

  const ahoraS = Math.floor(Date.now() / 1000);
  const rec = (code, haceS) => ({ shortcode: code, taken_at: ahoraS - haceS, img: '/media/x.jpg' });
  const payloadVivo = { posts_count: 2, recents: [rec('VIVO1', 3600), rec('VIVO2', 7200)] };
  const payloadSnap = { posts_count: 2, recents: [rec('SNAP1', 3600), rec('SNAP2', 7200)] };
  const payloadParcial = { posts_count: 3, recents: [rec('VIVO1', 3600)] };

  // Estado controlable por escenario.
  let estado = null;
  let handler = null;
  const ctx = {
    Date, Promise, Set, Map, Array, Object, String, Number, isFinite, setTimeout, clearTimeout, console,
    requireAuth: (req, res, next) => {},
    app: { get: (p, ...fns) => { handler = fns[fns.length - 1]; } },
    getProfile: () => estado.profile,
    homeSnapshotGet: () => estado.snap,
    homeProfileRefreshOnce: () => estado.refresh(),
  };
  vm.createContext(ctx);
  vm.runInContext(helper.join('\n') + '\n' + cte + '\n' + ruta, ctx);
  t('C0b el endpoint se registra en el VM', typeof handler === 'function');
  if (typeof handler !== 'function') return;

  async function invocar() {
    let respuesta = null;
    const res = { json: (o) => { respuesta = o; } };
    await handler({ session: { userId: 999 } }, res);
    return respuesta;
  }
  const snapFresco = (payload) => ({ payload, fetched_at: Date.now() - 60 * 1000 });

  // C1 · lectura rápida y completa → vivo, con SUS códigos.
  estado = { profile: { ig_username: 'cuelgaqa' }, snap: snapFresco(payloadSnap), refresh: () => Promise.resolve(payloadVivo) };
  const r1 = await invocar();
  t('C1 lectura rápida completa → complete, fuente live', !!r1 && r1.complete === true && r1.verdict_source === 'live', JSON.stringify(r1));
  t('C1b los códigos son los de la lectura, no los del snapshot', !!r1 && (r1.shortcodes || []).join(',') === 'VIVO1,VIVO2');

  // C2 · lectura LENTA (9,5 s) + snapshot fresco completo → snapshot a
  // los ~8 s; la lectura de fondo completa después y el próximo
  // veredicto vuelve a ser vivo.
  let fondoResuelta = false;
  estado = {
    profile: { ig_username: 'cuelgaqa' }, snap: snapFresco(payloadSnap),
    refresh: () => new Promise((res) => setTimeout(() => { fondoResuelta = true; res(payloadVivo); }, 9500)),
  };
  const t0 = Date.now();
  const r2 = await invocar();
  const dt2 = Date.now() - t0;
  t('C2 lectura lenta + snapshot fresco completo → complete, fuente snapshot', !!r2 && r2.complete === true && r2.verdict_source === 'snapshot', JSON.stringify(r2));
  t('C2b los códigos son los del snapshot', !!r2 && (r2.shortcodes || []).join(',') === 'SNAP1,SNAP2');
  t('C2c la respuesta llega por la carrera (~8 s), sin esperar la lectura', dt2 >= 7000 && dt2 < 9400, dt2 + ' ms');
  t('C2d la lectura de fondo seguía corriendo al responder', fondoResuelta === false);
  await sleep(2200); // la lectura de fondo completa (9,5 s)
  t('C2e la lectura de fondo completó en segundo plano', fondoResuelta === true);
  estado.refresh = () => Promise.resolve(payloadVivo); // el snapshot nuevo ya guardado: la próxima lectura es la fresca
  const r2b = await invocar();
  t('C2f el próximo veredicto vuelve a ser vivo', !!r2b && r2b.complete === true && r2b.verdict_source === 'live', JSON.stringify(r2b));

  // C3 · lectura lenta + snapshot VIEJO (31 min) → complete:false.
  estado = {
    profile: { ig_username: 'cuelgaqa' },
    snap: { payload: payloadSnap, fetched_at: Date.now() - 31 * 60 * 1000 },
    refresh: () => new Promise((res) => setTimeout(() => res(payloadVivo), 9500)),
  };
  const r3 = await invocar();
  t('C3 snapshot viejo (>30 min) → complete:false (carga honesta)', !!r3 && r3.complete === false && !r3.verdict_source, JSON.stringify(r3));

  // C4 · lectura lenta + snapshot fresco INCOMPLETO → complete:false.
  estado = {
    profile: { ig_username: 'cuelgaqa' }, snap: snapFresco(payloadParcial),
    refresh: () => new Promise((res) => setTimeout(() => res(payloadVivo), 9500)),
  };
  const r4 = await invocar();
  t('C4 snapshot fresco pero incompleto → complete:false', !!r4 && r4.complete === false, JSON.stringify(r4));

  // C5 · lectura rápida PARCIAL + snapshot completo fresco → snapshot.
  estado = { profile: { ig_username: 'cuelgaqa' }, snap: snapFresco(payloadSnap), refresh: () => Promise.resolve(payloadParcial) };
  const r5 = await invocar();
  t('C5 lectura parcial + snapshot completo fresco → complete, fuente snapshot', !!r5 && r5.complete === true && r5.verdict_source === 'snapshot', JSON.stringify(r5));

  // C6 · lectura que falla (null) y sin snapshot → complete:false.
  estado = { profile: { ig_username: 'cuelgaqa' }, snap: null, refresh: () => Promise.resolve(null) };
  const r6 = await invocar();
  t('C6 sin lectura y sin snapshot → complete:false', !!r6 && r6.complete === false, JSON.stringify(r6));

  // C7 · sin @ → complete:false con motivo, como hoy.
  estado = { profile: { ig_username: '' }, snap: snapFresco(payloadSnap), refresh: () => Promise.resolve(payloadVivo) };
  const r7 = await invocar();
  t('C7 sin @ → complete:false (no_handle)', !!r7 && r7.complete === false && r7.reason === 'no_handle', JSON.stringify(r7));
}

// ---------------------------------------------------------------------
const SEED_D = `
process.env.DATA_DIR = process.argv[2];
const path = require('path');
const ROOT = process.argv[3];
const db = require(path.join(ROOT, 'db'));
try { db.exec('ALTER TABLE users ADD COLUMN bambooty_shell INTEGER DEFAULT 0'); } catch (e) {}
require(path.join(ROOT, 'guest-trial')).ensureSchema(db);
let bcrypt = null;
for (const cand of [path.join(ROOT, 'node_modules/bcryptjs'), path.join(process.env.HOME, 'workspace/posta/node_modules/bcryptjs')]) {
  try { bcrypt = require(cand); break; } catch (e) {}
}
if (!bcrypt) { console.error('sin bcryptjs'); process.exit(2); }
// La tabla del snapshot la crea server.js al bootear: la semilla
// corre antes, así que la crea con el mismo DDL.
try { db.exec(\`CREATE TABLE IF NOT EXISTS ig_home_snapshot (
  user_id INTEGER PRIMARY KEY, username TEXT DEFAULT '', payload TEXT DEFAULT '', fetched_at INTEGER DEFAULT 0)\`); } catch (e) {}
const hash = bcrypt.hashSync('ClaveQA123', 10);
db.prepare(\`INSERT INTO users (id, email, password_hash, plan, plan_status, is_guest, concierge, publishing_stopped, trial_started_at, trial_ends_at, bambooty_shell, lang, email_verified, created_at)
  VALUES (602, 'dueno@cuelgaqa.test', ?, 'posty', 'active', 0, 0, 0, NULL, NULL, 1, 'es', 1, '2026-09-01 10:00:00')\`).run(hash);
db.prepare('INSERT INTO profiles (user_id, business_name, ig_username, category, ig_connected) VALUES (602, ?, ?, ?, 1)')
  .run('Negocio Cuelga QA', 'cuelgaqa', 'café');
db.prepare("INSERT INTO settings (user_id, timezone, ig_page_id) VALUES (602, 'America/New_York', '')").run();
const iso = (ms) => new Date(ms).toISOString();
db.prepare(\`INSERT INTO posts (id, user_id, image_path, caption, status, media_type, scheduled_at, published_at, ig_permalink, created_at)
  VALUES (6021, 602, '/media/semilla.jpg', 'POSTEO UNO QA', 'published', 'image', ?, ?, 'https://www.instagram.com/p/VIVO1/', ?)\`)
  .run(iso(Date.now() - 7200000), iso(Date.now() - 7200000), iso(Date.now() - 7200000));
db.prepare(\`INSERT INTO posts (id, user_id, image_path, caption, status, media_type, scheduled_at, published_at, ig_permalink, created_at)
  VALUES (6022, 602, '/media/semilla.jpg', 'POSTEO DOS QA', 'published', 'image', ?, ?, 'https://www.instagram.com/p/VIVO2/', ?)\`)
  .run(iso(Date.now() - 10800000), iso(Date.now() - 10800000), iso(Date.now() - 10800000));
const ahoraS = Math.floor(Date.now() / 1000);
const payload = {
  source: 'read', username: 'cuelgaqa', name: 'Negocio Cuelga QA', pic: '', bio: '', link: '',
  followers: 10, following: 5, posts_count: 2, highlights: [],
  recents: [
    { img: '/media/semilla.jpg', src: null, type: 'image', taken_at: ahoraS - 7200, shortcode: 'VIVO1', likes: 1, comments: 0, pinned: null },
    { img: '/media/semilla.jpg', src: null, type: 'image', taken_at: ahoraS - 10800, shortcode: 'VIVO2', likes: 1, comments: 0, pinned: null },
  ],
  captured_at: Date.now(),
};
db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (602, ?, ?, ?)')
  .run('cuelgaqa', JSON.stringify(payload), Date.now());
console.log('semilla D ok');
`;

async function seccionD() {
  seccion('D · boot real + Chromium: el Inicio pinta con el respaldo');
  const PORT = buscarPuerto();
  t('D0 hay un puerto libre verificado con ss', PORT > 0);
  if (!PORT) return;
  const tmpD = fs.mkdtempSync(path.join(os.tmpdir(), 'isc-boot-'));
  fs.mkdirSync(path.join(tmpD, 'media'), { recursive: true });
  // JPEG 1×1 válido para que las celdas tengan imagen real.
  fs.writeFileSync(path.join(tmpD, 'media', 'semilla.jpg'), Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwEf/9k=', 'base64'));
  const seedFile = path.join(tmpD, 'seed.js');
  fs.writeFileSync(seedFile, SEED_D);
  const nodePath = [path.join(ROOT, 'node_modules'), path.join(os.homedir(), 'workspace/posta/node_modules')].join(path.delimiter);
  try {
    execFileSync(process.execPath, [seedFile, tmpD, ROOT], { encoding: 'utf8', timeout: 120000, env: { ...process.env, NODE_PATH: nodePath } });
    t('D0b la semilla cargó (usuario + 2 publicados + snapshot completo fresco)', true);
  } catch (e) { t('D0b la semilla cargó', false, String((e && (e.stdout || e.stderr)) || e).slice(-300)); return; }

  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, NODE_PATH: nodePath, PORT: String(PORT), DATA_DIR: tmpD, MEDIA_DIR: path.join(tmpD, 'media'), ADMIN_TOKEN: 'boot-test-token-cuelgue', DEMO_AI_DAILY_CAP_USD: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });
  const base = 'http://127.0.0.1:' + PORT;
  let browser = null;
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await fetch(base + '/api/version'); up = r.status === 200; } catch (e) {}
      if (!up) await sleep(500);
    }
    t('D1 el servidor levanta y sirve el BUILD del árbol', up, serverLog.slice(-200));
    if (!up) return;

    const lr = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'dueno@cuelgaqa.test', password: 'ClaveQA123' }),
    });
    const setCookie = lr.headers.get('set-cookie') || '';
    const m = setCookie.match(/^([^=]+)=([^;]+)/);
    t('D1b login de la cuenta semilla', lr.status === 200 && !!m);
    if (!m) return;
    const cookieHeader = m[1] + '=' + m[2];

    // El endpoint REAL: la lectura viva de «cuelgaqa» no puede
    // completar (no es una cuenta real) — el veredicto tiene que
    // salir del snapshot sembrado.
    const t0 = Date.now();
    const lg = await fetch(base + '/api/home/live-grid', { headers: { Cookie: cookieHeader } });
    const lgj = await lg.json().catch(() => null);
    const dt = Date.now() - t0;
    t('D2 live-grid real → complete:true', !!lgj && lgj.complete === true, JSON.stringify(lgj));
    t('D2b la fuente es el snapshot', !!lgj && lgj.verdict_source === 'snapshot', JSON.stringify(lgj));
    t('D2c los códigos son los del snapshot sembrado', !!lgj && (lgj.shortcodes || []).join(',') === 'VIVO1,VIVO2', JSON.stringify(lgj && lgj.shortcodes));
    console.log('    · live-grid respondió en ' + dt + ' ms');

    let pw = null;
    for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
      path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
      try { pw = require(cand); break; } catch (e) {}
    }
    t('D3 playwright-core disponible', !!pw);
    if (!pw) return;
    let exe;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    try {
      for (const dir of fs.readdirSync(basePw)) {
        const p = path.join(basePw, dir, 'chrome-linux', 'chrome');
        const p64 = path.join(basePw, dir, 'chrome-linux64', 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
        if (dir.startsWith('chromium') && fs.existsSync(p64)) { exe = p64; break; }
      }
    } catch (e) {}
    browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctxB.addCookies([{ name: m[1], value: m[2], url: base }]);
    const page = await ctxB.newPage();
    await page.goto(base + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
    // Sondas: la grilla real tiene que aparecer y el estado de carga
    // eterno no puede ser el estado final.
    let finalState = null;
    const t1 = Date.now();
    while (Date.now() - t1 < 45000) {
      try {
        const s = await page.evaluate(() => ({
          celdas: document.querySelectorAll('#inicioView .hf-grid .hf-cell').length,
          p1: !!document.querySelector('#inicioView .hf-grid [data-post-id="6021"]'),
          p2: !!document.querySelector('#inicioView .hf-grid [data-post-id="6022"]'),
          slot: !!document.getElementById('hfGridSlot'),
          cargando: /loading your home/i.test(document.body.innerText || ''),
        }));
        finalState = s;
        if (s.p1 && s.p2 && !s.slot) break;
      } catch (e) {}
      await sleep(500);
    }
    t('D4 el Inicio pinta la grilla real (los 2 posteos del snapshot)', !!finalState && finalState.p1 && finalState.p2, JSON.stringify(finalState));
    t('D5 nada de esqueleto eterno: el slot de carga desapareció', !!finalState && !finalState.slot && !finalState.cargando, JSON.stringify(finalState));
    console.log('    · grilla pintada a los ' + (Date.now() - t1) + ' ms de sondeo · estado final: ' + JSON.stringify(finalState));
    try {
      // La intro de bienvenida («Hola, soy Posty») tapa la vista en la
      // captura aunque la grilla ya pintó debajo: se salta para que la
      // evidencia visual muestre el Inicio real.
      const skip = page.getByText('Saltar', { exact: true }).first();
      if (await skip.count()) { await skip.click().catch(() => {}); await sleep(1200); }
    } catch (e) {}
    try {
      const shot = path.join(__dirname, 'qa-inicio-sin-cuelgue.png');
      await page.screenshot({ path: shot });
      console.log('    · captura: ' + shot);
    } catch (e) {}
    await ctxB.close();
  } catch (e) {
    t('D* la corrida de boot/Chromium completó', false, String(e && e.message).slice(-300));
  } finally {
    if (browser) { try { await browser.close(); } catch (e) {} }
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(300);
    try { if (child.exitCode === null) child.kill('SIGKILL'); } catch (e) {}
  }
}

// ---------------------------------------------------------------------
(async () => {
  seccionA();
  seccionB();
  await seccionC();
  await seccionD();
  console.log('\nTOTAL: ' + ok + ' ok · ' + mal + ' MAL');
  process.exit(mal ? 1 : 0);
})();
