// test-lote-cambio-cuenta.js — Suite del LOTE CAMBIO-CUENTA-EN-EL-LUGAR
// (orden del dueño 2/12/2026, con grabación: «Mirá lo mal que está
// funcionando pasar de una cuenta a otra!!! Corregir»).
//
// El defecto: pzSpacesCambiar cambiaba la sesión y hacía
// location.reload() — el cambio de cuenta era un reinicio completo
// (pantalla azul de arranque ~2 s), con el Inicio pintándose dos
// veces (foto guardada + pintura fresca + la pintura tardía de la
// grilla con el veredicto de la cuenta ANTERIOR, que no estaba
// llaveado por cuenta) y tiles con el icono roto «?» cuando la
// imagen fallaba dos veces (__imgFb no tenía segundo escalón).
//
//   A · Censo estático: pzSpacesCambiar ya no recarga (sin
//       location.reload en su cuerpo), cierra la hoja en el toque,
//       HF_VERDICT llaveado por uid, la pintura tardía aborta si la
//       cuenta cambió, __imgFb con segundo escalón. Sellos v1485.
//   B · Boot real: /api/version, login, /api/spaces con 3 espacios.
//   C · Chromium: cambio A(12 ES) → B(138 EN) → A → C(139 Oppi) EN EL
//       LUGAR: (a) window sobrevive (marcador), (b) el encabezado
//       aparece exactamente 1 vez tras asentarse, (c) la grilla de la
//       cuenta destino pinta desde su foto local ANTES de que el
//       vivo responda (vivo demorado a propósito), (d) cero imágenes
//       rotas visibles tras asentarse, (e) la hoja se cierra en el
//       toque y el splash de arranque nunca aparece.
//
//   CONTROL (CAMBIO_CUENTA_CONTROL=1 sobre el árbol base v1484): el
//   cambio recarga (el marcador muere), el splash de arranque se ve
//   durante la recarga y __imgFb deja la imagen rota a la vista —
//   reproduce el comportamiento de la grabación.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const CONTROL = process.env.CAMBIO_CUENTA_CONTROL === '1';
const BUILD_ESPERADO = CONTROL ? '20261105-v1484' : '20261105-v1485';
const QA = path.join(ROOT, '..', 'qa');
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------ A
console.log('\nA · Censo estático del bundle');
{
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const ini = app.indexOf('async function pzSpacesCambiar(uid)');
  const fin = app.indexOf('function bindSubir()', ini);
  const cuerpo = app.slice(ini, fin);
  const verdict = app.slice(app.indexOf('function hfLiveGridVerdict()'), app.indexOf('function hfLiveAtStake'));
  const late = app.slice(app.indexOf('async function hfLiveGridLatePaint()'), app.indexOf('async function hfLiveRevalidateFeed()'));
  const imgFb = app.slice(app.indexOf('window.__imgFb = function'), app.indexOf('window.__imgFbAnchor'));
  if (!CONTROL) {
    ok('A1 pzSpacesCambiar NO recarga el documento (sin location.reload en su cuerpo)', ini > 0 && !cuerpo.includes('location.reload'));
    ok('A2 la hoja se cierra en el toque (pzSpacesCerrar() antes del viaje de switch)', cuerpo.indexOf('pzSpacesCerrar()') > -1 && cuerpo.indexOf('pzSpacesCerrar()') < cuerpo.indexOf("/api/spaces/switch"));
    ok('A3 el cambio refresca la sesión en el lugar (refreshSession(true) + render())', cuerpo.includes('refreshSession(true)') && cuerpo.includes('render()'));
    ok('A4 las fotos locales por cuenta NO se borran al cambiar (sin pzInicioSnapClear en el cambio)', !cuerpo.includes('pzInicioSnapClear'));
    ok('A5 HF_VERDICT llaveado por cuenta (uid en la entrada y en la reusa)', verdict.includes('HF_VERDICT.uid === uid') && verdict.includes('uid }'));
    ok('A6 la pintura tardía aborta si la cuenta cambió en el medio (uid0)', late.includes('uid0') && late.includes('!== uid0'));
    ok('A7 __imgFb con segundo escalón: la imagen que falla dos veces sale de la vista (display none + hf-img-rota)', imgFb.includes("el.style.display = 'none'") && imgFb.includes('hf-img-rota'));
    ok('A8 sellos en paridad: BUILD server = v1485', server.includes("const BUILD_ID = '20261105-v1485';"));
    ok('A9 sellos en paridad: PZ_BUILD = v1485 y app.js?v=1058', app.includes("const PZ_BUILD = '20261105-v1485';") && index.includes('<script src="/app.js?v=1058"></script>'));
    ok('A10 la caché GET sella la identidad AL PEDIR (userAlPedir): una respuesta en vuelo de la cuenta anterior no entra a la caché de la nueva', app.includes('const userAlPedir = PZ_CACHE_USER;') && app.includes('if (PZ_CACHE_USER === userAlPedir) pzCachePut(u, d, userAlPedir);'));
    ok('A11 inicioView aplica el perfil solo si la cuenta no cambió durante su corrida (pzUidInicio)', app.includes('let pzUidInicio = null;') && app.includes("String(pzProfUid() || '') === String(pzUidInicio || '')"));
    ok('A12 los setters de perfil rechazan payloads ajenos en el punto único (pzProfPayloadAjeno en pzHomeProfSet y pzCurProfSet)', app.includes('function pzProfPayloadAjeno(payload)') && app.includes('if (pzProfPayloadAjeno(payload)) return; HOME_PROF = payload') && app.includes('if (pzProfPayloadAjeno(payload)) return; HF_CUR_PROF = payload'));
    ok('A13 el ciclo vivo (hfLiveTick) aborta si la cuenta cambió durante su lectura (hfUidTick)', app.includes('let hfUidTick = null;') && app.includes("String(hfUidTick || '')"));
    ok('A14 el fill lateral (paintSidePosty) no guarda ni repinta un perfil si la cuenta cambió durante su pedido (uidSide)', app.includes('let uidSide = null;') && app.includes("String(uidSide || '')"));
    const srvSwitch = server.slice(server.indexOf("app.post('/api/spaces/switch'"), server.indexOf("app.get('/api/admin/spaces'"));
    ok('A15 el servidor responde el switch DESPUÉS de guardar la sesión (save con la respuesta adentro)', srvSwitch.includes("req.session.save(() => { res.json(") && !srvSwitch.includes("req.session.save(() => {});"));
    ok('A17 el cambio queda anotado en el registro por sesión y el middleware impone la cuenta del último cambio sobre copias viejas (PZ_SESSION_FLIPS + pzFlipAt)', server.includes('const PZ_SESSION_FLIPS = new Map();') && srvSwitch.includes('PZ_SESSION_FLIPS.set(req.sessionID') && server.includes('Number(req.session.pzFlipAt || 0) < f.at'));
    ok('A16 el cliente verifica la identidad tras el cambio y reintenta si todavía es la anterior', cuerpo.includes('Number(ME.id) === Number(uid)'));
  } else {
    ok('A1-control la base SÍ recargaba al cambiar de cuenta (location.reload en pzSpacesCambiar)', ini > 0 && cuerpo.includes('location.reload()'), '');
    ok('A5-control la base NO llaveaba el veredicto por cuenta', !verdict.includes('HF_VERDICT.uid === uid'));
    ok('A7-control la base NO tenía segundo escalón en __imgFb', !imgFb.includes('hf-img-rota'));
    ok('A10-control la base sellaba la caché al llegar la respuesta (sin userAlPedir)', !app.includes('const userAlPedir = PZ_CACHE_USER;'));
    ok('A8-control sellos de la base: BUILD = v1484', server.includes("const BUILD_ID = '20261105-v1484';"));
  }
}

// ------------------------------------------------------------ B/C
function freePort() {
  const out = execFileSync('ss', ['-ltnH'], { encoding: 'utf8' });
  for (let p = 20451; p < 20551; p++) { if (!out.includes(':' + p + ' ')) return p; }
  throw new Error('sin puerto libre');
}
function portFree(p) {
  const out = execFileSync('ss', ['-ltnH'], { encoding: 'utf8' });
  return !out.includes(':' + p + ' ');
}
function seedBootDir(dir) {
  const seed = `
    process.env.DATA_DIR = ${JSON.stringify(dir)};
    const dbm = require(${JSON.stringify(path.join(ROOT, 'db.js'))});
    const db = dbm.db || dbm;
    const bcrypt = require('bcryptjs');
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    db.exec("CREATE TABLE IF NOT EXISTS login_spaces (login_user_id INTEGER NOT NULL, space_user_id INTEGER NOT NULL, kind TEXT DEFAULT 'negocio', created_at TEXT, PRIMARY KEY (login_user_id, space_user_id))");
    function forma(uid, email, ig, biz, lang) {
      db.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)").run(uid, email, hash);
      db.prepare("UPDATE users SET plan = 'trial', plan_status = 'trial', trial_ends_at = 1791299328075, trial_extended_until = 1801413964874, lang = ? WHERE id = ?").run(lang, uid);
      try { db.prepare("UPDATE users SET publishing_stopped = 1 WHERE id = ?").run(uid); } catch (e) {}
      db.prepare("INSERT INTO profiles (user_id, business_name, category, tone, ig_username, ig_connected) VALUES (?, ?, 'community manager', 'amable', ?, 1)").run(uid, biz, ig);
      db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, 'tok-falso')").run(uid, 'IG' + uid);
    }
    forma(12, 'casa@posty.example', 'posty.communitymanager', 'Posty', 'es');
    forma(138, 'en@posty.example', 'postycommunitymanager', 'Posty', 'en');
    forma(139, 'oppi@posty.example', 'oppiapp', 'Oppi', 'es');
    db.prepare("INSERT INTO login_spaces (login_user_id, space_user_id, kind) VALUES (12, 138, 'negocio'), (12, 139, 'negocio')").run();
    console.log('SEEDED');
  `;
  return execFileSync('node', ['-e', seed], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, DATA_DIR: dir } }).trim();
}
async function boot(dir) {
  const port = freePort();
  ok('el puerto del boot está libre antes de arrancar (' + port + ')', portFree(port));
  const proc = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, MEDIA_DIR: path.join(dir, 'media'), ADMIN_TOKEN: 'tok-admin-prueba' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let bootLog = '';
  proc.stdout.on('data', d => { bootLog += d; });
  proc.stderr.on('data', d => { bootLog += d; });
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(base + '/api/version'); up = r.ok; } catch (e) { await sleep(1000); } }
  return { proc, base, port, up, bootLog: () => bootLog };
}
async function killBoot(b, tag) {
  try { process.kill(b.proc.pid, 'SIGTERM'); } catch (e) {}
  await sleep(1500);
  ok(tag + ' el boot muere por PID exacto y el puerto queda libre', portFree(b.port));
}
async function login(base, email) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'clave-prueba-1' }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const H = (cookie) => ({ headers: { Cookie: cookie } });

const SNAP_B = '<div id="inicioView"><div class="hf-head"><div class="hf-who"><div class="hf-user"><span class="hf-user-name">postycommunitymanager</span></div><div class="hf-name">Posty</div></div><p class="hf-bio">Your community manager</p></div><div class="hf-grid" id="hfGridSlot"><span class="hf-cell"><button type="button" class="hf-tile pub" data-snap-b="1"><img src="/ai-avatar.png" data-full="/ai-avatar.png" onerror="__imgFb(this)" alt=""></button></span><span class="hf-cell"><button type="button" class="hf-tile pub" data-snap-b="2"><img src="/media/no-existe-cambio-cuenta.jpg" data-full="/media/no-existe-cambio-cuenta.jpg" onerror="__imgFb(this)" alt=""></button></span></div></div>';
const SNAP_C = '<div id="inicioView"><div class="hf-head"><div class="hf-who"><div class="hf-user"><span class="hf-user-name">oppiapp</span></div><div class="hf-name">Oppi</div></div><p class="hf-bio">Reservas sin comisiones</p></div><div class="hf-grid" id="hfGridSlot"><span class="hf-cell"><button type="button" class="hf-tile pub" data-snap-c="1"><img src="/ai-avatar.png" data-full="/ai-avatar.png" onerror="__imgFb(this)" alt=""></button></span></div></div>';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cambio-cuenta-'));
  seedBootDir(dir);
  const b = await boot(dir);
  try {
    ok('B0 el servidor bootea', b.up, b.bootLog().slice(-300));
    const ver = await (await fetch(b.base + '/api/version')).json();
    ok('B1 /api/version = ' + BUILD_ESPERADO, ver.build === BUILD_ESPERADO, ver.build);
    const lc = await login(b.base, 'casa@posty.example');
    ok('B2 login de la cuenta principal', lc.status === 200, String(lc.status));
    const sp = await (await fetch(b.base + '/api/spaces', H(lc.cookie))).json();
    ok('B3 /api/spaces: 3 espacios (12 actual + 138 + 139 vinculados)', sp.ok && Array.isArray(sp.spaces) && sp.spaces.length === 3 && sp.spaces.some(s => Number(s.user_id) === 12 && s.current) && sp.spaces.some(s => Number(s.user_id) === 138) && sp.spaces.some(s => Number(s.user_id) === 139), JSON.stringify(sp).slice(0, 200));

    await chromiumSuite(b.base, lc.cookie);
  } finally { await killBoot(b, 'B4'); }

  console.log(`\nRESULTADO: ${pass} ✓ · ${fail} ✗`);
  if (fails.length) { console.log('FALLAS:\n - ' + fails.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error('ERROR FATAL', e); process.exit(1); });

async function chromiumSuite(base, cookie) {
  let pw = null;
  for (const p of ['/tmp/pw-boot/node_modules/playwright-core', path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
    try { pw = require(p); break; } catch (e) {}
  }
  if (!pw) { ok('C0 playwright-core disponible', false, 'no se encontró el módulo'); return; }
  const fsx = fs.readdirSync(path.join(os.homedir(), '.cache/ms-playwright')).filter(d => d.startsWith('chromium') && !d.includes('headless'));
  let exe = '';
  for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
    const cand = path.join(os.homedir(), '.cache/ms-playwright', fsx[0], sub);
    if (fs.existsSync(cand)) { exe = cand; break; }
  }
  const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  try {
    fs.mkdirSync(QA, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('posta_welcome_seen_12', '1'); localStorage.setItem('posta_welcome_seen_138', '1'); localStorage.setItem('posta_welcome_seen_139', '1'); } catch (e) {} });
    const [n1, v1] = cookie.split('=');
    await ctx.addCookies([{ name: n1, value: v1, url: base }]);
    const page = await ctx.newPage();
    const splashVisible = () => page.evaluate(() => { const el = document.getElementById('posty-boot'); if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05 && r.height > 100; }).catch(() => false);
    const estado = () => page.evaluate(() => ({
      marker: (typeof window.__pzMarker !== 'undefined') ? window.__pzMarker : null,
      heads: document.querySelectorAll('#inicioView .hf-head').length,
      headName: (document.querySelector('#inicioView .hf-user-name') || {}).textContent || '',
      headText: (document.querySelector('#inicioView .hf-head') || {}).textContent || '',
      snapB: !!document.querySelector('[data-snap-b]'),
      snapC: !!document.querySelector('[data-snap-c]'),
      hoja: !!document.getElementById('pzSpacesBack'),
      rotasVisibles: [...document.querySelectorAll('#inicioView img')].filter(im => im.complete && im.naturalWidth === 0 && getComputedStyle(im).display !== 'none').length,
    }));

    await page.goto(base + '/#/app/inicio', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForSelector('#inicioView .hf-head', { timeout: 30000 }).catch(() => {});
    await sleep(2000);
    const eA = await estado();
    ok('C1 Inicio de A pinta (encabezado presente, una vez)', eA.heads === 1, JSON.stringify(eA));

    // Marcador de supervivencia del documento + fotos locales de B y C.
    await page.evaluate((snaps) => {
      window.__pzMarker = 'sobrevive';
      try {
        localStorage.setItem('pz_inicio_snap_v1:138|en|d|posts', snaps.b);
        localStorage.setItem('pz_inicio_snap_v1:139|es|d|posts', snaps.c);
      } catch (e) {}
    }, { b: SNAP_B, c: SNAP_C });

    // El vivo de la cuenta destino se demora a propósito: si la
    // pantalla pinta igual, pintó desde la foto local.
    await page.route('**/api/home/profile*', async (route) => { await sleep(2500); route.continue().catch(() => {}); });
    await page.route('**/api/posts*', async (route) => { await sleep(2500); route.continue().catch(() => {}); });
    await page.route('**/api/quota*', async (route) => { await sleep(2500); route.continue().catch(() => {}); });

    async function abrirHoja() {
      await page.click('#inicioView .hf-user').catch(() => {});
      await page.waitForSelector('#pzSpacesBack', { timeout: 10000 }).catch(() => {});
      return page.evaluate(() => !!document.getElementById('pzSpacesBack'));
    }
    async function tocarCuenta(uid) {
      await page.click('[data-space="' + uid + '"]').catch(() => {});
      await sleep(150);
      const alToque = await estado();
      const splashAlToque = await splashVisible();
      return { alToque, splashAlToque };
    }
    async function esperarFoto(pred, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const e = await estado();
        if (pred(e)) return { e, ms: Date.now() - t0 };
        await sleep(50);
      }
      return { e: await estado(), ms: -1 };
    }

    // ---------- A → B ----------
    console.log('\nC · Chromium: cambio A(12 ES) → B(138 EN)');
    const hoja1 = await abrirHoja();
    ok('C2 la hoja de cuentas abre', hoja1);
    const t1 = await tocarCuenta(138);
    if (!CONTROL) {
      ok('C3 la hoja se cierra en el toque (sin esperar el viaje)', t1.alToque.hoja === false);
      ok('C4 el splash de arranque NO aparece en el cambio', t1.splashAlToque === false);
      const foto = await esperarFoto(e => e.snapB, 2500);
      ok('C5 la grilla de B pinta desde su foto local antes de que responda el vivo (vivo demorado 2,5 s)', foto.ms > -1 && foto.ms < 2000, 'ms=' + foto.ms);
      ok('C6 el encabezado que pinta es el de B, una sola vez, ya en la foto', foto.e.heads === 1 && /postycommunitymanager/.test(foto.e.headName), JSON.stringify(foto.e));
      await page.screenshot({ path: path.join(QA, CONTROL ? 'control-cambio-b.png' : 'cambio-instante-b.png') }).catch(() => {});
      await sleep(8000);
      const eB = await estado();
      ok('C7 (a) el documento NO se recargó: el marcador de window sobrevive al cambio A→B', eB.marker === 'sobrevive', JSON.stringify(eB));
      ok('C8 (b) tras asentarse, el encabezado de B aparece exactamente 1 vez', eB.heads === 1, JSON.stringify(eB));
      ok('C9 (d) cero imágenes rotas visibles en el Inicio de B tras asentarse', eB.rotasVisibles === 0, JSON.stringify(eB));
      await page.screenshot({ path: path.join(QA, 'cambio-asentado-b.png') }).catch(() => {});
    } else {
      // CONTROL: la base recarga — el marcador muere y el splash se ve.
      let vioSplash = t1.splashAlToque;
      const t0 = Date.now();
      while (!vioSplash && Date.now() - t0 < 6000) { vioSplash = await splashVisible(); if (!vioSplash) await sleep(120); }
      ok('C3-control la base muestra el splash de arranque durante el cambio (el reinicio de la grabación)', vioSplash === true);
      await page.waitForSelector('#inicioView .hf-head', { timeout: 30000 }).catch(() => {});
      await sleep(4000);
      const eB = await estado();
      ok('C4-control la base RECARGA el documento: el marcador de window muere en el cambio', eB.marker === null, JSON.stringify(eB));
      await page.screenshot({ path: path.join(QA, 'control-cambio-b.png') }).catch(() => {});
    }

    if (!CONTROL) {
      // ---------- B → A ----------
      console.log('\nC · Chromium: cambio B(138 EN) → A(12 ES)');
      const hoja2 = await abrirHoja();
      ok('C10 la hoja abre también desde B (la lista ya refleja la cuenta actual)', hoja2);
      await tocarCuenta(12);
      const fotoA = await esperarFoto(e => /posty\.communitymanager/.test(e.headText) && e.heads === 1, 2500);
      ok('C11 A pinta desde su foto local al instante, encabezado una sola vez', fotoA.ms > -1, 'ms=' + fotoA.ms + ' ' + JSON.stringify(fotoA.e));
      await sleep(8000);
      const eA2 = await estado();
      ok('C12 (a) el marcador sobrevive también al cambio B→A', eA2.marker === 'sobrevive', JSON.stringify(eA2));
      ok('C13 (b) el encabezado de A aparece exactamente 1 vez tras asentarse', eA2.heads === 1 && /posty\.communitymanager/.test(eA2.headText), JSON.stringify(eA2));
      ok('C14 (d) cero imágenes rotas visibles en A tras asentarse', eA2.rotasVisibles === 0, JSON.stringify(eA2));
      await page.screenshot({ path: path.join(QA, 'cambio-asentado-a.png') }).catch(() => {});

      // ---------- A → C (Oppi) ----------
      console.log('\nC · Chromium: cambio A → C(139 Oppi)');
      await abrirHoja();
      await tocarCuenta(139);
      const fotoC = await esperarFoto(e => e.snapC, 2500);
      ok('C15 la tercera cuenta del selector (Oppi) también pinta desde su foto local, encabezado una vez', fotoC.ms > -1 && fotoC.e.heads === 1, 'ms=' + fotoC.ms + ' ' + JSON.stringify(fotoC.e));
      await sleep(8000);
      const eC = await estado();
      ok('C16 el marcador sobrevive al cambio A→C y el encabezado queda una sola vez', eC.marker === 'sobrevive' && eC.heads === 1, JSON.stringify(eC));
      await page.screenshot({ path: path.join(QA, 'cambio-asentado-c.png') }).catch(() => {});
    }

    // ---------- __imgFb: la imagen que falla dos veces ----------
    console.log('\nC · Chromium: imagen rota (segundo escalón)');
    const fb = await page.evaluate(() => new Promise((res) => {
      const img = document.createElement('img');
      img.setAttribute('onerror', '__imgFb(this)');
      img.setAttribute('data-full', '/media/no-existe-cambio-cuenta.jpg');
      img.src = '/media/no-existe-cambio-cuenta.jpg';
      document.body.appendChild(img);
      setTimeout(() => res({ disp: img.style.display, rota: img.classList.contains('hf-img-rota') }), 1500);
    }));
    if (!CONTROL) ok('C17 (d) la imagen que falla en sus dos URLs sale de la vista (nunca el «?» del navegador)', fb.disp === 'none' && fb.rota === true, JSON.stringify(fb));
    else ok('C17-control la base deja la imagen rota a la vista (el «?» de la grabación)', fb.disp !== 'none', JSON.stringify(fb));

    await ctx.close();
  } finally { await browser.close(); }
}
