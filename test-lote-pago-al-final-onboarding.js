#!/usr/bin/env node
/* LOTE PAGO-AL-FINAL-DEL-ONBOARDING (v1417 · paquete ARMA TODO, lote 1)
   La segunda puerta AL FINAL del onboarding (veredicto aprobado por el
   dueño 29/11): hoja de cierre única al aterrizar un registro fresco —
   hero = la prueba (camino principal, sin tocar), puerta secundaria de
   pago SIN preselección con el precio verdad del riel por país DEL
   NEGOCIO (v1410) y el checkout de siempre (pzPagarAhora). Una sola vez
   por cuenta; nunca para activas/casa/vidriera/invitado sin registrar.
   §A estáticos · §B VM (precio por riel) · §C boot real (versión,
   registro fresco, bundle servido) · §D Chromium (la hoja ES/EN, sus
   dos salidas y su única vez). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-pago-onboarding');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos, enganches y forma de la hoja —');
ok(SRV.includes("const BUILD_ID = '20261105-v1418'"), 'A1 · BUILD de server.js en v1418 (re-sello v1418)');
ok(APP.includes("const PZ_BUILD = '20261105-v1418'"), 'A2 · PZ_BUILD de app.js en v1418 (paridad, re-sello v1418)');
ok(IDX.includes('app.js?v=1001'), 'A3 · index ES sirve app.js?v=1001 (re-sello v1418)');
ok(IDX.includes('styles.css?v=20261409') && IDXEN.includes('styles.css?v=20261409'), 'A4 · styles?v=20261409 en AMBOS index (re-sello v1418: la bienvenida sumó su CSS)');
ok(APP.includes('function maybeShowOnbPaySheet(tab)'), 'A5 · la hoja existe (maybeShowOnbPaySheet)');
ok(APP.includes('if (isReg) { try { PZ_ONB_PAY_PENDING = true; } catch (e) {} }'), 'A6 · postAuthLanding(isReg) arma la hoja en el registro fresco');
ok(APP.includes('try { maybeShowOnbPaySheet(tab); } catch (e) {}'), 'A7 · el router la ofrece al renderizar (junto al popup de IG)');
ok(APP.includes("localStorage.getItem(pzOnbPayKey())") && APP.includes("'posta_onbpay_seen_'"), 'A8 · una sola vez por cuenta (marca durable por uid)');
ok(APP.includes("ME.plan_status === 'active' || ME.es_casa || ME.space_kind === 'vidriera'"), 'A9 · nunca para activas, la casa ni la vidriera');
ok(APP.includes('¿Ya lo tenés claro?') && APP.includes('Already sure?'), 'A10 · la puerta secundaria ES+EN («¿Ya lo tenés claro?»)');
ok(APP.includes('Empezar mi prueba') && APP.includes('Start my trial'), 'A11 · el hero es la prueba ES+EN');
ok(APP.includes('Activar mi plan') && APP.includes('Activate my plan'), 'A12 · el botón de la puerta ES+EN');
ok(APP.includes("if (pais === 'AR') return en ? '$324,000 ARS/mo · Mercado Pago' : '$324.000/mes · Mercado Pago';"), 'A13 · precio verdad AR: $324.000 por Mercado Pago');
ok(APP.includes("ME.space_discount) ? 'USD 159' : 'USD 199'"), 'A14 · precio verdad resto: USD 199 (159 con descuento de espacio)');
ok(APP.includes('bGo.onclick = () => { pzOnbPayCerrar(); try { pzPagarAhora(); } catch (e) {} };'), 'A15 · la puerta llama al checkout de siempre (pzPagarAhora)');
{ // sin preselección: la hoja no trae ningún input ni estado elegido
  const i = APP.indexOf("ov.id = 'pzOnbPaySheet'");
  const seg = APP.slice(i - 200, i + 2600);
  ok(!/<input|checked|selected/.test(seg), 'A16 · sin preselección: ningún input/checked/selected en la hoja');
  ok(seg.indexOf('pzOnbPayStart') < seg.indexOf('pzOnbPayGo'), 'A17 · la prueba va PRIMERO, la puerta después');
}

console.log('\n— B. VM: el precio sale del riel (país del negocio) —');
{
  const m = APP.match(/function pzOnbPayPrecioTxt\(en\) \{[\s\S]*?\n\}/);
  ok(!!m, 'B1 · función de precio extraíble');
  const mk = (pais, me) => {
    const ctx = { ME: me, pzPagarPais: () => pais, console };
    vm.createContext(ctx);
    vm.runInContext(m[0] + '\nthis.__f = pzOnbPayPrecioTxt;', ctx);
    return ctx.__f;
  };
  ok(mk('AR', { lang: 'es' })(false) === '$324.000/mes · Mercado Pago', 'B2 · AR en español: $324.000/mes · Mercado Pago');
  ok(mk('AR', { lang: 'en' })(true) === '$324,000 ARS/mo · Mercado Pago', 'B3 · AR en inglés: $324,000 ARS/mo · Mercado Pago');
  ok(mk('US', { lang: 'en' })(true) === 'USD 199/mo · card', 'B4 · US: USD 199/mo · card');
  ok(mk('UY', { lang: 'es' })(false) === 'USD 199/mes · tarjeta', 'B5 · UY (no AR): USD 199/mes · tarjeta');
  ok(mk('US', { lang: 'en', space_discount: 1 })(true) === 'USD 159/mo · card', 'B6 · con space_discount: USD 159');
}

(async () => {
  console.log('\n— C. Boot real: versión, registro fresco y bundle —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35781;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-pago-onb-'));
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
    ok(ver.build === '20261105-v1418', 'C1 · /api/version sirve v1418 (re-sello v1418)', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const reg = await req('POST', '/api/auth/register', { email: 'onb@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    ok(cab.includes('='), 'C2 · el registro fresco nace con sesión');
    const me = await req('GET', '/api/auth/me', null, cab);
    ok(me.json && me.json.user && me.json.user.plan_status === 'trial', 'C3 · la cuenta fresca está en prueba (la hoja es para ella)', JSON.stringify(me.json && me.json.user && me.json.user.plan_status));
    const bundle = await (await fetch(`${BASE}/app.js?v=1001`)).text();
    ok(bundle.includes('pzOnbPaySheet') && bundle.includes('20261105-v1418'), 'C4 · el bundle servido trae la hoja y el sello vigente (re-sello v1418)');
    // (El index anónimo sirve la página de lista hasta el 1/2 — patrón
    // documentado de la casa: el ?v= del index de la app se verifica en
    // el archivo (A3) y en el blob pusheado, no en el servido anónimo.)

    console.log('\n— D. Chromium: la hoja en pantalla, ES y EN —');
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
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    async function sesion(tzId) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tzId });
      await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
      const page = await ctx.newPage();
      await page.goto(BASE + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(2500);
      // (Re-sello v1418) La bienvenida de primera entrada va primera:
      // se salta (queda sellada) y la hoja de cierre tiene su turno.
      await page.evaluate(() => { const sk = document.getElementById('pzWelcomeSkip'); if (sk) sk.click(); });
      await page.waitForTimeout(700);
      return { ctx, page };
    }
    { // ES · zona AR → precio MP
      const { ctx, page } = await sesion('America/Argentina/Buenos_Aires');
      const arma = await page.evaluate(() => {
        try { localStorage.removeItem('posta_onbpay_seen_' + ME.id); } catch (e) {}
        PZ_ONB_PAY_PENDING = true;
        maybeShowOnbPaySheet('inicio');
        const el = document.getElementById('pzOnbPaySheet');
        return el ? el.innerText : '';
      });
      ok(/Tu prueba ya arrancó/.test(arma), 'D1 · la hoja ES se muestra al armarla', arma.slice(0, 80));
      ok(/Empezar mi prueba/.test(arma) && /¿Ya lo tenés claro\?/.test(arma) && /Activar mi plan/.test(arma), 'D2 · la hoja ES trae prueba + puerta');
      ok(/\$324\.000\/mes · Mercado Pago/.test(arma), 'D3 · precio AR verdad en la puerta', arma.slice(-90));
      await page.screenshot({ path: path.join(QA, 'hoja-onboarding-es.png') });
      await page.click('#pzOnbPayStart');
      await page.waitForTimeout(300);
      ok(await page.evaluate(() => !document.getElementById('pzOnbPaySheet')), 'D4 · «Empezar mi prueba» cierra la hoja');
      const otra = await page.evaluate(() => {
        PZ_ONB_PAY_PENDING = true;
        maybeShowOnbPaySheet('inicio');
        return !!document.getElementById('pzOnbPaySheet');
      });
      ok(!otra, 'D5 · no vuelve a aparecer (marca por cuenta)');
      const pago = await page.evaluate(() => {
        try { localStorage.removeItem('posta_onbpay_seen_' + ME.id); } catch (e) {}
        window.__pay = 0;
        pzPagarAhora = async () => { window.__pay = 1; };
        PZ_ONB_PAY_PENDING = true;
        maybeShowOnbPaySheet('inicio');
        return !!document.getElementById('pzOnbPaySheet');
      });
      ok(pago, 'D6 · sin la marca, la hoja vuelve a armarse (control del D5)');
      await page.click('#pzOnbPayGo');
      await page.waitForTimeout(300);
      const tras = await page.evaluate(() => ({ pay: window.__pay, hoja: !!document.getElementById('pzOnbPaySheet') }));
      ok(tras.pay === 1 && !tras.hoja, 'D7 · «Activar mi plan» cierra y llama al checkout de siempre', JSON.stringify(tras));
      await ctx.close();
    }
    { // EN · la misma cuenta con lang en → espejo y precio USD
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
      db.prepare("UPDATE users SET lang = 'en' WHERE email = 'onb@test.local'").run();
      db.close();
      const { ctx, page } = await sesion('America/New_York');
      const arma = await page.evaluate(() => {
        try { localStorage.removeItem('posta_onbpay_seen_' + ME.id); } catch (e) {}
        PZ_ONB_PAY_PENDING = true;
        maybeShowOnbPaySheet('inicio');
        const el = document.getElementById('pzOnbPaySheet');
        return el ? el.innerText : '';
      });
      ok(/Your trial is on/.test(arma) && /Start my trial/.test(arma) && /Already sure\?/.test(arma), 'D8 · la hoja EN es espejo completo', arma.slice(0, 80));
      ok(/USD 199\/mo · card/.test(arma), 'D9 · precio EN verdad: USD 199/mo · card', arma.slice(-90));
      await page.screenshot({ path: path.join(QA, 'hoja-onboarding-en.png') });
      await ctx.close();
    }
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== PAGO-AL-FINAL-DEL-ONBOARDING: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
