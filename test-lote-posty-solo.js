// test-lote-posty-solo.js — Suite del LOTE POSTY-SOLO (orden del dueño
// 2/12/2026: «Esto de mostrar los otros dos agentes no puede estar en
// el producto» → Posty se presenta SOLO; ningún cliente de Posty ve ni
// le ofrecen a Gesty o Venty en ninguna superficie de la app).
//
//   A · Censo estático del bundle: las cargas transitorias de las rutas
//       de agente ya no nombran al agente (ES/EN), la identidad de
//       agente en la barra exige la puerta de la casa confirmada, y —
//       FOLLOW-UP del fallo del tablero (2026-12-02) — el cableado que
//       abre la hoja desde la barra está cortado para TODOS:
//       pzAgenteBarraAplicar retorna antes de cablear, así que ni la
//       casa gana conmutador dentro del producto. Sellos en
//       paridad (BUILD = PZ_BUILD = v1484 · app.js?v=1057).
//   B · Boot real: /api/version = v1484; la puerta de Venty sigue
//       siendo la identidad de casa (casa true / cliente false); los
//       endpoints de Gesty responden 403 a un cliente solo-Posty.
//   C · Chromium 390px con sesión de CLIENTE solo-Posty: Inicio,
//       Ajustes (caja Gesty vacía, plan único sin otros agentes),
//       Bandeja y Nivel sin una sola mención a Gesty/Venty; la barra
//       no tiene conmutador y tocar el nombre no abre hoja alguna; las
//       rutas #/app/venty, #/app/gesty, #/app/oficina y #/app/negocio
//       rebotan a Inicio sin mostrar el nombre ni un instante en el
//       estado estable; pzBarraTextoCarga('venty'/'gesty') es neutro.
//   D · Chromium con sesión de la CASA (control INVERTIDO por el
//       follow-up): la barra de la casa TAMPOCO gana el conmutador y
//       tocar el nombre NO abre la hoja; el modo Venty del operador
//       sigue entrando por la ruta directa y pintando (lo que sale es
//       la hoja, no los modos ni las herramientas fuera del producto).
//
//   CONTROL (POSTY_SOLO_CONTROL=1, corriendo la copia de la suite en el
//   árbol base v1478): A1/A2/A3 se invierten (la base SÍ nombra al
//   agente en las cargas y su pzBarraTextoCarga lo devuelve), A4 y
//   D1/D2/D3 reproducen el estado anterior (la base SÍ cableaba la
//   hoja para la casa y la abría desde la barra) y B1 espera el BUILD
//   v1478 — el control reproduce el estado anterior.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const CONTROL = process.env.POSTY_SOLO_CONTROL === '1';
const BUILD_ESPERADO = CONTROL ? '20261105-v1478' : '20261105-v1484';
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------ A
console.log('\nA · Censo estático del bundle servido');
{
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const nombran = ['Loading Venty…', 'Cargando a Venty…', 'Loading Gesty…', 'Cargando a Gesty…', "'cargando a venty…'", "'loading venty…'", "'cargando a Gesty…'", "'loading Gesty…'"];
  const presentes = nombran.filter((s) => app.includes(s));
  if (!CONTROL) {
    ok('A1 ninguna carga transitoria nombra a otro agente (ES/EN)', presentes.length === 0, presentes.join(' · '));
    ok('A2 pzBarraTextoCarga: venty/gesty neutros', /venty: \['cargando…', 'loading…'\]/.test(app) && /gesty: \['cargando…', 'loading…'\]/.test(app));
    ok('A3 la identidad de agente en la barra exige la puerta confirmada (pzVentyCasaCache() === true)',
      app.includes("&& pzVentyCasaCache() === true) ? pzAgenteMeta(tab) : null"));
  } else {
    ok('A1-control la base SÍ nombraba al agente en las cargas (el control reproduce el estado anterior)', presentes.length >= 6, presentes.join(' · '));
    ok('A3-control la base pintaba la identidad de agente sin puerta confirmada',
      app.includes("const agHead = (tab === 'venty' || tab === 'gesty') ? pzAgenteMeta(tab) : null;"));
  }
  const barraSpan = app.slice(app.indexOf('function pzAgenteBarraAplicar()'), app.indexOf('function pzAgenteFiltroAbrir()'));
  if (!CONTROL) {
    ok('A4 follow-up: el cableado de la hoja en la barra está cortado (pzAgenteBarraAplicar retorna antes de cablear, para todos)',
      /try \{\s*\n\s*return;/.test(barraSpan) && barraSpan.includes('btn.onclick'));
  } else {
    ok('A4-control la base SÍ cableaba la hoja en la barra para la casa (el onclick se alcanzaba tras la puerta, sin corte)',
      !/try \{\s*\n\s*return;/.test(barraSpan) && barraSpan.includes('btn.onclick = function () { pzAgenteFiltroAbrir(); };'));
  }
  ok('A5 sellos en paridad: BUILD server = ' + BUILD_ESPERADO, server.includes("const BUILD_ID = '" + BUILD_ESPERADO + "';"));
  if (!CONTROL) {
    ok('A6 sellos en paridad: PZ_BUILD app = v1484 y app.js?v=1057 en el index',
      app.includes("const PZ_BUILD = '20261105-v1484';") && index.includes('<script src="/app.js?v=1057"></script>'));
  }
}

// ------------------------------------------------------------ B/C/D
function freePort() {
  const out = execFileSync('ss', ['-ltnH'], { encoding: 'utf8' });
  for (let p = 20351; p < 20451; p++) { if (!out.includes(':' + p + ' ')) return p; }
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
    function formaReal(uid, email, ig) {
      db.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)").run(uid, email, hash);
      db.prepare("UPDATE users SET plan = 'trial', plan_status = 'trial', trial_ends_at = 1791299328075, trial_extended_until = 1801413964874 WHERE id = ?").run(uid);
      try { db.prepare("UPDATE users SET publishing_stopped = 1 WHERE id = ?").run(uid); } catch (e) {}
      db.prepare("INSERT INTO profiles (user_id, business_name, category, tone, ig_username, ig_connected) VALUES (?, 'Posty', 'community manager', 'amable', ?, 1)").run(uid, ig);
      db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, 'tok-falso')").run(uid, 'IG' + uid);
    }
    formaReal(12, 'casa@posty.example', 'posty.communitymanager');
    // EL CLIENTE solo-Posty, plan Total activo.
    db.prepare("INSERT INTO users (id, email, password_hash) VALUES (79, 'dueno@coffee.example', ?)").run(hash);
    db.prepare("UPDATE users SET plan = 'total', plan_status = 'active' WHERE id = 79").run();
    db.prepare("INSERT INTO profiles (user_id, business_name, category, tone, ig_username, ig_connected) VALUES (79, 'The Coffee Bar', 'cafe', 'amable', 'thecoffeebardc', 1)").run();
    db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (79, 'IG79', 'tok-falso')").run();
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

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posty-solo-'));
  seedBootDir(dir);
  const b = await boot(dir);
  try {
    ok('B0 el servidor bootea', b.up, b.bootLog().slice(-300));
    const ver = await (await fetch(b.base + '/api/version')).json();
    ok('B1 /api/version = ' + BUILD_ESPERADO, ver.build === BUILD_ESPERADO, ver.build);
    const lc = await login(b.base, 'casa@posty.example');
    const lk = await login(b.base, 'dueno@coffee.example');
    ok('B2 login casa y cliente', lc.status === 200 && lk.status === 200, lc.status + '/' + lk.status);
    const pCasa = await (await fetch(b.base + '/api/venty/puerta', H(lc.cookie))).json();
    const pCli = await (await fetch(b.base + '/api/venty/puerta', H(lk.cookie))).json();
    ok('B3 puerta: la casa = true · el cliente solo-Posty = false', pCasa.casa === true && pCli.casa === false, JSON.stringify([pCasa, pCli]));
    const gHoy = await fetch(b.base + '/api/gesty/vistas/hoy', H(lk.cookie));
    ok('B4 /api/gesty/vistas/hoy responde 403 al cliente solo-Posty', gHoy.status === 403, String(gHoy.status));
    const gBand = await fetch(b.base + '/api/gesty/bandeja', H(lk.cookie));
    ok('B5 /api/gesty/bandeja responde 403 al cliente solo-Posty', gBand.status === 403, String(gBand.status));
    const gHoyCasa = await fetch(b.base + '/api/gesty/vistas/hoy', H(lc.cookie));
    ok('B6 la casa tampoco tiene Gesty habilitado por esta vía (403: su consola es la puerta de la casa, no este pack)', gHoyCasa.status === 403, String(gHoyCasa.status));

    await chromiumSuite(b.base, lc.cookie, lk.cookie);
  } finally { await killBoot(b, 'B7'); }

  console.log(`\nRESULTADO: ${pass} ✓ · ${fail} ✗`);
  if (fails.length) { console.log('FALLAS:\n - ' + fails.join('\n - ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error('ERROR FATAL', e); process.exit(1); });

async function chromiumSuite(base, cookieCasa, cookieCliente) {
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
  const NOMBRA = /\bGesty\b|\bVenty\b/;
  try {
    // ---------------- EL CLIENTE SOLO-POSTY ----------------
    console.log('\nC · Chromium 390px: sesión de cliente solo-Posty');
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('posta_welcome_seen_79', '1'); localStorage.setItem('posta_welcome_seen_12', '1'); } catch (e) {} });
    const [n1, v1] = cookieCliente.split('=');
    await ctx.addCookies([{ name: n1, value: v1, url: base }]);
    const page = await ctx.newPage();
    const texto = () => page.evaluate(() => document.body ? document.body.innerText : '');
    await page.goto(base + '/#/app/inicio', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await sleep(2500);
    const tIni = await texto();
    ok('C1 Inicio del cliente: ninguna mención a Gesty/Venty en todo el texto visible', !NOMBRA.test(tIni), tIni.slice(0, 200));
    const chev = await page.evaluate(() => !!document.querySelector('.pz-shell-chev'));
    ok('C2 la barra del cliente NO tiene conmutador de agentes', chev === false);
    await page.click('.pz-shell-ident').catch(() => {});
    await sleep(1200);
    const hoja = await page.evaluate(() => !!document.getElementById('pzAgenteOv'));
    ok('C3 tocar el nombre en la barra NO abre la hoja de agentes', hoja === false);
    const cargaV = await page.evaluate(() => (typeof pzBarraTextoCarga === 'function') ? pzBarraTextoCarga('venty') : 'sin-funcion');
    const cargaG = await page.evaluate(() => (typeof pzBarraTextoCarga === 'function') ? pzBarraTextoCarga('gesty') : 'sin-funcion');
    if (!CONTROL) ok('C4 pzBarraTextoCarga(venty/gesty) es neutro en el cliente', (cargaV === 'loading…' || cargaV === 'cargando…') && (cargaG === 'loading…' || cargaG === 'cargando…'), cargaV + ' / ' + cargaG);
    else ok('C4-control en la base devolvía el nombre del agente', /venty/i.test(cargaV || '') && /gesty/i.test(cargaG || ''), cargaV + ' / ' + cargaG);
    for (const ruta of ['venty', 'gesty', 'oficina', 'negocio']) {
      await page.goto(base + '/#/app/' + ruta, { waitUntil: 'load', timeout: 60000 }).catch(() => {});
      await sleep(3500);
      const h = await page.evaluate(() => location.hash);
      const t = await texto();
      ok('C5 la ruta #/app/' + ruta + ' rebota a Inicio sin mostrar a otro agente', h.startsWith('#/app/inicio') && !NOMBRA.test(t), h + ' · ' + t.slice(0, 120));
    }
    await page.goto(base + '/#/app/ajustes', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await sleep(3000);
    const gzBox = await page.evaluate(() => { const el = document.getElementById('gzAjustesBox'); return el ? el.innerHTML.trim() : 'sin-caja'; });
    const tAj = await texto();
    ok('C6 Ajustes del cliente: la caja Gesty queda vacía', gzBox === '', String(gzBox).slice(0, 120));
    ok('C7 Ajustes del cliente: ninguna mención a Gesty/Venty (incluida la zona de plan)', !NOMBRA.test(tAj), tAj.slice(0, 200));
    await page.goto(base + '/#/app/bandeja', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await sleep(2500);
    const tB = await texto();
    ok('C8 Bandeja del cliente: ninguna mención a Gesty/Venty ni sección «De Gesty»', !NOMBRA.test(tB) && !/De Gesty|From Gesty/.test(tB), tB.slice(0, 200));
    await page.goto(base + '/#/app/jardin-posty', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await sleep(2500);
    const tJ = await texto();
    ok('C9 Nivel del cliente: la familia no muestra a otros agentes (solo poderes contratados)', !NOMBRA.test(tJ), tJ.slice(0, 200));
    await ctx.close();

    // ---------------- LA CASA (control invertido por el follow-up) ----------------
    console.log('\nD · Chromium 390px: sesión de la casa (la hoja sale también de su vista; los modos no se tocan)');
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx2.addInitScript(() => { try { localStorage.setItem('posta_welcome_seen_12', '1'); localStorage.setItem('posta_welcome_seen_79', '1'); } catch (e) {} });
    const [n2, v2] = cookieCasa.split('=');
    await ctx2.addCookies([{ name: n2, value: v2, url: base }]);
    const page2 = await ctx2.newPage();
    await page2.goto(base + '/#/app/inicio', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    if (!CONTROL) {
      await sleep(6000); // tiempo de sobra para que la sonda de la puerta resuelva y la barra (no) se aplique
      const chev2 = await page2.evaluate(() => !!document.querySelector('.pz-shell-chev'));
      ok('D1 follow-up: la barra de la casa tampoco gana el conmutador dentro del producto', chev2 === false);
      await page2.click('.pz-shell-ident').catch(() => {});
      await sleep(1200);
      const hoja2 = await page2.evaluate(() => !!document.getElementById('pzAgenteOv'));
      ok('D2 follow-up: tocar el nombre en la barra de la casa NO abre la hoja de agentes', hoja2 === false);
      await page2.goto(base + '/#/app/venty', { waitUntil: 'load', timeout: 60000 }).catch(() => {});
      await sleep(3500);
      const hV = await page2.evaluate(() => location.hash);
      const tV = await page2.evaluate(() => document.body ? document.body.innerText : '');
      ok('D3 la casa entra al modo Venty por la ruta directa y su consola pinta (el modo del operador no se tocó; lo que sale es la hoja)',
        hV.startsWith('#/app/venty') && /Venty|VENTY/.test(tV), hV + ' · ' + tV.slice(0, 200));
    } else {
      const chev2 = await page2.waitForSelector('.pz-shell-chev', { timeout: 30000 }).then(() => true).catch(() => false);
      ok('D1-control la base SÍ le daba el conmutador a la casa', chev2);
      await page2.click('.pz-shell-ident');
      const hoja2 = await page2.waitForSelector('#pzAgenteOv', { timeout: 10000 }).then(() => true).catch(() => false);
      const hojaTxt = hoja2 ? await page2.evaluate(() => document.getElementById('pzAgenteOv').innerText) : '';
      ok('D2-control la base SÍ le abría la hoja a la casa con los tres agentes y Posty «Estás acá»',
        hoja2 && /Posty/.test(hojaTxt) && /Gesty/.test(hojaTxt) && /Venty/.test(hojaTxt) && /Estás acá/.test(hojaTxt), hojaTxt.slice(0, 200));
      await page2.evaluate(() => { const rows = [...document.querySelectorAll('.pz-agente-row')]; const v = rows.find(r => /Venty/.test(r.textContent)); if (v) v.click(); });
      await page2.waitForFunction(() => location.hash.startsWith('#/app/venty'), { timeout: 15000 }).catch(() => {});
      await sleep(3000);
      const tV = await page2.evaluate(() => document.body ? document.body.innerText : '');
      ok('D3-control la casa entraba al modo Venty desde la hoja y su consola pintaba', /Venty|VENTY/.test(tV), tV.slice(0, 200));
    }
    await ctx2.close();
  } finally { await browser.close(); }
}
