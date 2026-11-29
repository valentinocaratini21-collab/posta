#!/usr/bin/env node
/* LOTE BIENVENIDA-PRIMERA-ENTRADA (v1418 · paquete ARMA TODO, lote 2)
   La presentación de primera entrada, una sola vez por cuenta:
   degradé splash, wordmark «Posty.», video /posty-working.mp4 (cara
   real), burbuja de 6 líneas con puntos, «Saltar» siempre y «Empezar»
   amarillo al final. Se sella en el servidor (welcome_seen_at) al
   mostrarse: jamás reaparece. Si el video falla, la entrada no se
   bloquea. La línea 5 dice la verdad de SIN-VERIFICACIÓN.
   §A estáticos · §B boot real (me/seen idempotente) · §C Chromium
   (aparece sola, rota, sella, no vuelve; caída del video; EN). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-bienvenida');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const DBJ = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos, puerta de datos y forma —');
ok(SRV.includes("const BUILD_ID = '20261105-v1418'"), 'A1 · BUILD de server.js en v1418');
ok(APP.includes("const PZ_BUILD = '20261105-v1418'"), 'A2 · PZ_BUILD de app.js en v1418 (paridad)');
ok(IDX.includes('app.js?v=1001'), 'A3 · index ES sirve app.js?v=1001');
ok(IDX.includes('styles.css?v=20261409') && IDXEN.includes('styles.css?v=20261409'), 'A4 · styles?v=20261409 en AMBOS index');
ok(DBJ.includes('ALTER TABLE users ADD COLUMN welcome_seen_at INTEGER DEFAULT 0'), 'A5 · columna welcome_seen_at con el patrón de la casa');
ok(SRV.includes("app.post('/api/welcome/seen', requireAuth"), 'A6 · ruta POST /api/welcome/seen con requireAuth');
ok(SRV.includes('welcome_seen: !!user.welcome_seen_at'), 'A7 · /api/auth/me expone welcome_seen');
ok(APP.includes('function maybeShowWelcome(tab)'), 'A8 · maybeShowWelcome existe');
ok(APP.includes("src=\"/posty-working.mp4\""), 'A9 · el video es /posty-working.mp4 (cara real actual)');
{
  const i = APP.indexOf('PZ_WELCOME_LINEAS');
  const seg = APP.slice(i, i + 2400);
  ok(!seg.includes('posty-trabajando') && !seg.includes('ai-avatar-working'), 'A10 · la bienvenida NO usa la cara vieja (posty-trabajando / ai-avatar-working)');
  ok(seg.includes('Cada posteo te llega listo y sale solo, todos los días.'), 'A11 · línea 5 ES verdadera (SIN-VERIFICACIÓN): sale solo, sin aprobación');
  ok(!seg.includes('aprobás cada posteo'), 'A12 · la línea vieja de aprobación NO está');
  ok(seg.includes("Hi, I'm Posty.") && seg.includes('Every post reaches you ready and goes out on its own, every day.'), 'A13 · espejo EN completo de las líneas');
  ok(seg.includes('Hola, soy Posty.') && seg.includes('Y si querés cambiar algo, me lo pedís por el chat.'), 'A14 · líneas 1 y 6 ES exactas');
}
ok(APP.includes("try { maybeShowWelcome(tab); } catch (e) {}"), 'A15 · el router la ofrece en el render');
ok(APP.indexOf('maybeShowWelcome(tab)') < APP.indexOf('maybeShowIgPopup(tab);'), 'A16 · la bienvenida va ANTES que el popup de IG en el router');
ok(CSS.includes('.pz-welcome-ov') && CSS.includes('linear-gradient(168deg,#3EA6DB 0%,#2793C8 34%,#1B6FA0 68%,#0A1E33 100%)'), 'A17 · CSS de la presentación con el degradé splash');
ok(APP.includes("api.post('/api/welcome/seen', {})"), 'A18 · el cliente sella en el servidor');
ok(APP.includes('pzWelcomeSellar(); // se sella AL MOSTRAR'), 'A19 · el sello es AL MOSTRAR (ni un cierre a mitad la repite)');
ok(APP.includes("poster=\"/posty-splash-cara.webp\"") && APP.includes("id=\"pzWelcomeFace\""), 'A20 · caída a la cara si el video falla');

(async () => {
  console.log('\n— B. Boot real: /me y el sello, idempotente —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35782;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-bienvenida-'));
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
    ok(ver.build === '20261105-v1418', 'B1 · /api/version sirve v1418', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const sinSesion = await req('POST', '/api/welcome/seen', {});
    ok(sinsesionSesionCheck(sinSesion), 'B2 · sin sesión no sella (401/403 o user null)', String(sinSesion.status));
    function sinsesionSesionCheck(r) { return r.status === 401 || r.status === 403 || (r.json && r.json.ok === false) || (r.json && r.json.user === null); }
    const reg = await req('POST', '/api/auth/register', { email: 'welcome@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'B3 · registro de la cuenta de prueba');
    const me1 = await req('GET', '/api/auth/me', null, cab);
    ok(me1.json && me1.json.user && me1.json.user.welcome_seen === false, 'B4 · cuenta nueva: welcome_seen=false', JSON.stringify(me1.json && me1.json.user && me1.json.user.welcome_seen));
    const seen1 = await req('POST', '/api/welcome/seen', {}, cab);
    ok(seen1.json && seen1.json.ok === true, 'B5 · POST /api/welcome/seen responde ok');
    const me2 = await req('GET', '/api/auth/me', null, cab);
    ok(me2.json && me2.json.user && me2.json.user.welcome_seen === true, 'B6 · tras sellar: welcome_seen=true');
    const seen2 = await req('POST', '/api/welcome/seen', {}, cab);
    ok(seen2.json && seen2.json.ok === true, 'B7 · sellar de nuevo es idempotente');
    const bundle = await (await fetch(`${BASE}/app.js?v=1001`)).text();
    ok(bundle.includes('pz-welcome-ov') && bundle.includes('20261105-v1418'), 'B8 · el bundle servido trae la bienvenida y el sello v1418');
    const cssR = await (await fetch(`${BASE}/styles.css?v=20261409`)).text();
    ok(cssR.includes('.pz-welcome-ov'), 'B9 · el CSS servido trae la presentación');

    console.log('\n— C. Chromium: aparece sola, rota, sella y no vuelve —');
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
    async function sesionDeRegistro(email) {
      const r = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const c = String(r.setCookie).split(';')[0];
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addCookies([{ name: c.split('=')[0], value: c.slice(c.split('=')[0].length + 1), url: BASE }]);
      const page = await ctx.newPage();
      return { ctx, page };
    }
    { // cuenta fresca 2: la bienvenida aparece SOLA al entrar a Inicio
      const { ctx, page } = await sesionDeRegistro('welcome2@test.local');
      await page.goto(BASE + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      const estado = await page.evaluate(() => {
        const ov = document.getElementById('pzWelcomeOv');
        return { hay: !!ov, linea: ov ? (document.getElementById('pzWelcomeBub') || {}).textContent : '', saltar: !!document.getElementById('pzWelcomeSkip'), empezarOn: document.getElementById('pzWelcomeGo') ? document.getElementById('pzWelcomeGo').classList.contains('on') : null };
      });
      ok(estado.hay, 'C1 · la bienvenida aparece sola en la primera entrada', JSON.stringify(estado));
      ok(estado.linea === 'Hola, soy Posty.', 'C2 · abre con la línea 1', estado.linea);
      ok(estado.saltar === true, 'C3 · «Saltar» está desde el inicio');
      ok(estado.empezarOn === false, 'C4 · «Empezar» todavía no (llega al final)');
      await page.screenshot({ path: path.join(QA, 'bienvenida-es.png') });
      // el sello ya corrió al mostrarse:
      const meSellado = await page.evaluate(async () => { const r = await fetch('/api/auth/me'); const j = await r.json(); return j.user && j.user.welcome_seen; });
      ok(meSellado === true, 'C5 · al mostrarse, el servidor ya la selló');
      // saltar a la última línea por los puntos → Empezar aparece
      await page.click('.pz-welcome-dot[data-pzwd="5"]');
      await page.waitForTimeout(250);
      const fin = await page.evaluate(() => ({ linea: (document.getElementById('pzWelcomeBub') || {}).textContent, on: document.getElementById('pzWelcomeGo').classList.contains('on') }));
      ok(fin.linea === 'Y si querés cambiar algo, me lo pedís por el chat.' && fin.on === true, 'C6 · última línea por los puntos + «Empezar» visible', JSON.stringify(fin));
      await page.click('#pzWelcomeGo');
      await page.waitForTimeout(300);
      ok(await page.evaluate(() => !document.getElementById('pzWelcomeOv')), 'C7 · «Empezar» cierra la bienvenida');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3000);
      ok(await page.evaluate(() => !document.getElementById('pzWelcomeOv')), 'C8 · tras recargar NO vuelve (sellada)');
      await ctx.close();
    }
    { // caída del video: sin mp4, la entrada no se bloquea
      const r3 = await req('POST', '/api/auth/register', { email: 'welcome3@test.local', password: 'secreta123' });
      const c3 = String(r3.setCookie).split(';')[0];
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addCookies([{ name: c3.split('=')[0], value: c3.slice(c3.split('=')[0].length + 1), url: BASE }]);
      await ctx.route('**/posty-working.mp4', (route) => route.abort());
      const page = await ctx.newPage();
      await page.goto(BASE + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      const estado = await page.evaluate(() => {
        const ov = document.getElementById('pzWelcomeOv');
        const face = document.getElementById('pzWelcomeFace');
        return { hay: !!ov, caraVisible: face ? face.style.display !== 'none' : false, linea: ov ? (document.getElementById('pzWelcomeBub') || {}).textContent : '' };
      });
      ok(estado.hay && estado.linea === 'Hola, soy Posty.', 'C9 · sin video, la bienvenida abre igual con su línea 1', JSON.stringify(estado));
      await page.screenshot({ path: path.join(QA, 'bienvenida-sin-video.png') });
      await page.click('#pzWelcomeSkip');
      await page.waitForTimeout(300);
      ok(await page.evaluate(() => !document.getElementById('pzWelcomeOv')), 'C10 · «Saltar» cierra también sin video');
      await ctx.close();
    }
    { // EN: espejo (registro + lang en la base, como hizo el lote 1)
      const { ctx, page } = await sesionDeRegistro('welcome4@test.local');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
      db.prepare("UPDATE users SET lang = 'en' WHERE email = 'welcome4@test.local'").run();
      db.close();
      await page.goto(BASE + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);
      const estado = await page.evaluate(() => {
        const ov = document.getElementById('pzWelcomeOv');
        return { hay: !!ov, linea: ov ? (document.getElementById('pzWelcomeBub') || {}).textContent : '', skip: ov ? (document.getElementById('pzWelcomeSkip') || {}).textContent : '' };
      });
      ok(estado.hay && estado.linea === "Hi, I'm Posty." && estado.skip === 'Skip', 'C11 · la bienvenida EN es espejo (línea 1 + Skip)', JSON.stringify(estado));
      await page.screenshot({ path: path.join(QA, 'bienvenida-en.png') });
      await ctx.close();
    }
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== BIENVENIDA-PRIMERA-ENTRADA: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
