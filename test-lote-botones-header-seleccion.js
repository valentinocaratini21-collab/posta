#!/usr/bin/env node
/* LOTE BOTONES-HEADER-SELECCION (dueño 30/11 ~11:42, chat Posty CM,
   sobre su captura de Ajustes de las 11:41: la ruedita del header no
   se ve seleccionada estando en Ajustes — los tres botones se ven
   idénticos. Él generalizó la regla: «si tocas alguno de esos 3
   botones, tiene que notarse que esta seleccionado»).
   EL CAMBIO:
   - Los tres botones de ícono del encabezado (campana, compartir,
     ruedita) ganan ESTADO SELECCIONADO visible: círculo RELLENO
     celeste #2793C8 e ícono BLANCO (la lengua del botón «Cargar»);
     los inactivos quedan como hoy (círculo claro, ícono celeste).
   - UN SOLO DECIDER: pzShellSelSync lee las fuentes de verdad —
     la ruta actual (campana = Notificaciones, ruedita = Ajustes)
     y la hoja de compartir abierta — y marca con .pz-ic-sel. El
     encabezado nace pintado desde el tab (pzShellHeadHTML), la
     hoja avisa al abrir/cerrar y hashchange re-sincroniza. Al
     salir de la pantalla/panel la marca cae sola.
   §A estáticos · §C boot real + API · §D Chromium (los tres
   estados ejercidos de verdad + la vuelta a inactivo, ES y EN,
   capturas revisadas a ojo).
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-botones-header');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('\n— A. Estáticos: sellos, forma y censos —');
ok(SRV.includes("const BUILD_ID = '20261105-v1443'"), 'A1 · BUILD de server.js en v1443');
ok(APP.includes("const PZ_BUILD = '20261105-v1443'"), 'A2 · PZ_BUILD de app.js en v1443 (paridad)');
ok(IDX.includes('app.js?v=1023'), 'A3 · index ES sirve app.js?v=1023');
ok(IDX.includes('styles.css?v=20261440') && IDXEN.includes('styles.css?v=20261440'), 'A4 · styles?v=20261440 en AMBOS index (el vigente; este lote no toca styles.css)');
ok(cnt(APP, 'function pzShellSelSync(') === 1, 'A5 · pzShellSelSync definido UNA sola vez (el decider único)');
ok(APP.includes("window.addEventListener('hashchange', pzShellSelSync)"), 'A6 · hashchange re-sincroniza el estado (un solo enganche)');
{
  const io = APP.indexOf('async function rsShareOpen()');
  const ic = APP.indexOf('function rsShareClose()');
  const open = io > -1 ? APP.slice(io, io + 400) : '';
  const close = ic > -1 ? APP.slice(ic, ic + 300) : '';
  ok(open.includes('sheet.hidden = false') && open.includes('pzShellSelSync()'), 'A7 · rsShareOpen avisa al decider al abrir la hoja');
  ok(close.includes('sheet.hidden = true') && close.includes('pzShellSelSync()'), 'A8 · rsShareClose avisa al decider al cerrar la hoja');
}
ok(cnt(APP, 'id="pzShellBell"') === 1 && cnt(APP, 'id="pzShellShare"') === 1 && cnt(APP, 'id="pzShellGear"') === 1, 'A9 · los tres botones llevan su id en el ÚNICO render del encabezado (pzShellHeadHTML)');
ok(APP.includes("tab === 'notificaciones' ? 'bell' : tab === 'ajustes' ? 'gear'") && cnt(APP, 'pz-ic-sel') >= 4, 'A10 · el encabezado nace pintado desde el tab (campana en Notificaciones, ruedita en Ajustes)');
{
  const i = CSS.indexOf('.pz-shell-ic.pz-ic-sel{');
  const regla = i > -1 ? CSS.slice(i, CSS.indexOf('}', i)) : '';
  ok(regla.includes('background:#2793C8') && regla.includes('border-color:#2793C8') && regla.includes('color:#fff'), 'A11 · CSS: el seleccionado es relleno celeste exacto #2793C8 con ícono blanco');
  ok(CSS.includes('.pz-shell-ic.pz-ic-sel svg{stroke:#fff}'), 'A12 · CSS: el trazo del ícono pasa a blanco (pzIc lo pinta como atributo; la regla lo pisa)');
  const iViva = CSS.indexOf('.pz-shell-bell.tiene-nuevas{');
  ok(i > -1 && iViva > -1 && i > iViva, 'A13 · la regla del seleccionado va DESPUÉS de la campana viva: estando en Notificaciones manda el celeste sobre el tinte amarillo');
}
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1829, 'A14 · censo de funciones de app.js: 1829 (1828 de la base v1436 + pzShellSelSync) (M78)', 'conteo=' + fns.size);
}
ok(cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'scroll-snap-type') === 3, 'A15 · frente CARRUSEL intacto en app.js (flecha 14 · pzCar 5 · scroll-snap-type 3)');
ok(cnt(APP, 'ritmo_dias') === 2 && cnt(SRV, 'ritmo_dias') === 6, 'A16 · frente RITMO intacto (ritmo_dias 2 en app.js · 6 en server.js)');
ok(cnt(APP, 'pzInicio') === 28, 'A17 · frente INICIO intacto (pzInicio 28 en app.js)');
ok(cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'creado_en_revision') === 4, 'A18 · frente ADS intacto en server.js (pausar-impulso 3 · creado_en_revision 4)');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35931;
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = 'America/Argentina/Buenos_Aires';

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-botones-header-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  child.stdout.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    if (!up) throw new Error('sin boot: ' + srvLog.slice(-400));
    const ver = await (await fetch(`${BASE}/api/version`)).json();
    ok(ver.build === '20261105-v1443', 'C1 · /api/version sirve v1443', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const mkCuenta = async (email) => {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const cab = String(reg.setCookie).split(';')[0];
      const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
      return { cname, cvalue };
    };
    const c1 = await mkCuenta('botones@test.local');
    ok(!!c1.cvalue, 'C2 · registro de la cuenta ES');
    const c2 = await mkCuenta('buttons@test.local');
    ok(!!c2.cvalue, 'C3 · registro de la cuenta EN');
    {
      const db = new DatabaseSync(dbPath);
      const seedUser = (em, lang) => {
        const u = db.prepare('SELECT id FROM users WHERE email = ?').get(em);
        const uid = Number(u.id);
        db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
        if (lang) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, uid);
        try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
        catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
        db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
        db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
        const payload = { username: 'malvonba', name: 'Malvón', pic: '', bio: 'Café de especialidad en Palermo', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
        return uid;
      };
      seedUser('botones@test.local');
      seedUser('buttons@test.local', 'en');
      db.close();
    }
    const bundle = await (await fetch(`${BASE}/app.js?v=1023`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1443'") && bundle.includes('function pzShellSelSync('), 'C4 · el bundle servido es el del lote (PZ_BUILD v1443 + el decider)');
    const cssTxt = await (await fetch(`${BASE}/styles.css?v=20261440`)).text();
    ok(cssTxt.includes('.pz-shell-ic.pz-ic-sel{background:#2793C8'), 'C5 · el styles servido trae la regla del seleccionado');

    console.log('\n— D. Chromium: los tres estados, ejercidos —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      if (!dir.startsWith('chromium')) continue;
      for (const sub of ['chrome-linux64', 'chrome-linux']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
    if (!exe) throw new Error('sin chromium');
    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    const ctxOpts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
    async function despedirBienvenida(pg) {
      for (let i = 0; i < 10; i++) {
        const abierta = await pg.evaluate(() => !!document.getElementById('pzWelcomeOv')).catch(() => false);
        if (!abierta) return;
        await pg.evaluate(() => { const b = document.getElementById('pzWelcomeSkip') || document.getElementById('pzWelcomeGo'); if (b) b.click(); }).catch(() => {});
        await pg.waitForTimeout(500);
      }
    }
    async function esperarEval(pg, fn, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }
    const medir = (pg) => pg.evaluate(() => {
      const uno = (id) => {
        const b = document.getElementById(id);
        if (!b) return null;
        const cs = getComputedStyle(b);
        const svg = b.querySelector('svg');
        return {
          sel: b.classList.contains('pz-ic-sel'),
          bg: cs.backgroundColor,
          trazo: svg ? getComputedStyle(svg).stroke : '',
          etiqueta: b.getAttribute('aria-label') || '',
        };
      };
      const sheet = document.getElementById('rsShareSheet');
      return {
        bell: uno('pzShellBell'), share: uno('pzShellShare'), gear: uno('pzShellGear'),
        hojaAbierta: !!(sheet && !sheet.hidden),
        hash: location.hash,
      };
    });
    const CELESTE = 'rgb(39, 147, 200)', BLANCO = 'rgb(255, 255, 255)';

    // (1) ES · Ajustes directo: la ruedita nace seleccionada.
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addCookies([{ name: c1.cname, value: c1.cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page.goto(`${BASE}/#/app/ajustes`, { waitUntil: 'load' });
    await esperarEval(page, () => !!document.getElementById('pzShellGear'), 25000);
    await despedirBienvenida(page);
    await page.waitForTimeout(900);
    let m = await medir(page);
    ok(m.gear && m.gear.sel && m.gear.bg === CELESTE && m.gear.trazo === BLANCO, 'D1 · en Ajustes la ruedita está seleccionada: relleno celeste #2793C8 e ícono blanco', JSON.stringify(m.gear));
    ok(m.bell && !m.bell.sel && m.bell.bg !== CELESTE && m.share && !m.share.sel && m.share.bg !== CELESTE, 'D2 · en Ajustes la campana y el compartir quedan inactivos (círculo claro)', JSON.stringify({ bell: m.bell, share: m.share }));
    await page.screenshot({ path: path.join(QA, 'ajustes-es.png') });

    // (2) ES · toque real en la campana: abre Notificaciones y se marca.
    await page.click('#pzShellBell');
    await esperarEval(page, () => location.hash.includes('notificaciones') && !!document.querySelector('.pz-shell-bell.pz-ic-sel'), 20000);
    await page.waitForTimeout(900);
    m = await medir(page);
    ok(m.bell && m.bell.sel && m.bell.bg === CELESTE && m.bell.trazo === BLANCO, 'D3 · con Notificaciones abierto la campana está seleccionada (celeste, ícono blanco)', JSON.stringify(m.bell));
    ok(m.gear && !m.gear.sel && m.share && !m.share.sel, 'D4 · la ruedita volvió a inactivo al salir de Ajustes', JSON.stringify({ gear: m.gear, share: m.share }));
    await page.screenshot({ path: path.join(QA, 'notificaciones-es.png') });

    // (3) ES · toque real en compartir: la hoja abre y su botón se marca.
    await page.click('#pzShellShare');
    await esperarEval(page, () => { const s = document.getElementById('rsShareSheet'); return !!(s && !s.hidden); }, 15000);
    await page.waitForTimeout(700);
    m = await medir(page);
    ok(m.hojaAbierta && m.share && m.share.sel && m.share.bg === CELESTE && m.share.trazo === BLANCO, 'D5 · con la hoja de compartir abierta, su botón está seleccionado', JSON.stringify(m.share));
    ok(m.bell && !m.bell.sel, 'D6 · la hoja manda sobre la ruta: la campana se desmarca mientras compartir está abierto', JSON.stringify(m.bell));
    await page.screenshot({ path: path.join(QA, 'compartir-es.png') });

    // (4) ES · cerrar la hoja: compartir se desmarca y vuelve la marca de la pantalla (campana).
    await page.click('.rs-sheet-x');
    await esperarEval(page, () => { const s = document.getElementById('rsShareSheet'); return !!(s && s.hidden); }, 15000);
    await page.waitForTimeout(600);
    m = await medir(page);
    ok(!m.hojaAbierta && m.share && !m.share.sel && m.bell && m.bell.sel, 'D7 · al cerrar la hoja, compartir se desmarca y la campana (la pantalla de abajo) recupera su marca', JSON.stringify({ share: m.share, bell: m.bell }));

    // (5) ES · toque real en la ruedita y después al Inicio: ningún botón marcado.
    await page.click('#pzShellGear');
    await esperarEval(page, () => location.hash.includes('ajustes') && !!document.querySelector('#pzShellGear.pz-ic-sel'), 20000);
    await page.waitForTimeout(700);
    m = await medir(page);
    ok(m.gear && m.gear.sel && m.bell && !m.bell.sel, 'D8 · el toque en la ruedita navega a Ajustes y la marca la sigue', JSON.stringify(m));
    await page.evaluate(() => { location.hash = '#/app/inicio'; });
    await esperarEval(page, () => !!document.getElementById('inicioView'), 25000);
    await despedirBienvenida(page);
    await page.waitForTimeout(1000);
    m = await medir(page);
    ok(m.bell && !m.bell.sel && m.share && !m.share.sel && m.gear && !m.gear.sel, 'D9 · de vuelta en el Inicio, ningún botón queda marcado', JSON.stringify(m));
    await page.screenshot({ path: path.join(QA, 'inicio-es.png') });
    await ctx.close();

    // (6) EN · Ajustes: la ruedita seleccionada, etiquetas en inglés.
    const ctx2 = await browser.newContext(ctxOpts);
    await ctx2.addCookies([{ name: c2.cname, value: c2.cvalue, url: BASE }]);
    const page2 = await ctx2.newPage();
    page2.on('pageerror', (e) => pageErrors.push('EN: ' + String(e).slice(0, 140)));
    // La app EN entra por el mismo index que ES: el idioma lo manda
    // la cuenta (ME.lang), no la ruta — /en/ es el sitio, no la app.
    await page2.goto(`${BASE}/#/app/ajustes`, { waitUntil: 'load' });
    await esperarEval(page2, () => !!document.getElementById('pzShellGear'), 25000);
    await despedirBienvenida(page2);
    await page2.waitForTimeout(900);
    m = await medir(page2);
    ok(m.gear && m.gear.sel && m.gear.bg === CELESTE && m.gear.trazo === BLANCO && m.gear.etiqueta === 'Settings', 'D10 · EN: en Settings la ruedita está seleccionada igual (celeste, ícono blanco)', JSON.stringify(m.gear));
    ok(m.bell && !m.bell.sel && m.share && !m.share.sel, 'D11 · EN: campana y compartir inactivos en Settings', JSON.stringify({ bell: m.bell, share: m.share }));
    await page2.screenshot({ path: path.join(QA, 'ajustes-en.png') });
    await ctx2.close();
    await browser.close();
    ok(pageErrors.length === 0, 'D12 · sin errores de página en toda la corrida', pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  MAL · excepción:', e && e.message);
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})();
