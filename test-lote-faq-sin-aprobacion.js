#!/usr/bin/env node
/* LOTE FAQ-SIN-APROBACION (v1423 · paquete ARMA TODO, lote 7)
   La FAQ de la landing «¿Posty reemplaza a un community manager?»
   prometía «con tu aprobación en un toque cuando hace falta
   criterio humano» — contradice SIN-VERIFICACIÓN (v1379: los
   posteos salen sin aprobación). La línea dice ahora la verdad en
   el mismo tono, en TODAS sus copias: la FAQ visible ES (app.js),
   el JSON-LD ES (index.html) y el espejo EN (visible + JSON-LD de
   en/index.html).
   §A estáticos · §B boot real (lo servido) + Chromium (la FAQ ES). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const ES_NUEVA = 'publicar — y cada posteo sale solo, todos los días; vos solo mirás cómo queda.';
const ES_VIEJA = 'con tu aprobación en un toque cuando hace falta criterio humano';
const EN_NUEVA = 'posting — and every post goes out on its own, every day; you just watch how it looks.';
const EN_VIEJA = 'with your one-tap approval when human judgment is needed';

console.log('\n— A. Estáticos: sellos y las cuatro copias —');
ok(SRV.includes("const BUILD_ID = '20261105-v1424'"), 'A1 · BUILD de server.js en v1423');
ok(APP.includes("const PZ_BUILD = '20261105-v1424'"), 'A2 · PZ_BUILD de app.js en v1423 (paridad)');
ok(IDX.includes('app.js?v=1007'), 'A3 · index ES sirve app.js?v=1007 (re-sello de la reparación v1424)');
ok(APP.includes(ES_NUEVA), 'A4 · la FAQ visible ES dice la verdad nueva');
ok(IDX.includes(ES_NUEVA), 'A5 · el JSON-LD ES dice la verdad nueva');
ok((IDXEN.split(EN_NUEVA).length - 1) === 2, 'A6 · el espejo EN corregido en sus dos lugares (visible + JSON-LD)', String(IDXEN.split(EN_NUEVA).length - 1));
ok(!APP.includes(ES_VIEJA) && !IDX.includes(ES_VIEJA) && !IDXEN.includes(EN_VIEJA), 'A7 · la línea vieja no queda en NINGUNA copia');
ok(APP.includes('¿Posty reemplaza a un community manager?') && IDXEN.includes('Does Posty replace a community manager?'), 'A8 · la pregunta de la FAQ queda (solo cambió la respuesta)');
ok(APP.includes('(LOTE INICIO-FEED-PRIMERO · dueño 29/11) La supresión de'), 'A9 · REPARACIÓN v1424: el bloque de INICIO-FEED-PRIMERO en pzHoyTiraDetalleHTML está restaurado');
ok(APP.includes("+ '' /* (LOTE INICIO-FEED-PRIMERO · dueño 29/11, sobre v1414 vivo:"), 'A10 · REPARACIÓN v1424: el héroe «EL POSTEO DE HOY» está fuera del Inicio de nuevo');

(async () => {
  console.log('\n— B. Boot real: lo servido y la FAQ en Chromium —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35789;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-faq-'));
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
    ok(ver.build === '20261105-v1424', 'B1 · /api/version sirve v1424 (la reparación)', JSON.stringify(ver));
    // La cáscara se pide CON sesión: el gate de lista de espera
    // (28–30/11, decisión del dueño) intercepta al visitante sin
    // sesión y le sirve la puerta — la landing con su FAQ vuelve el
    // 1/12; con sesión, '/' sirve el index real con su JSON-LD.
    const reg = await fetch(`${BASE}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'faq@test.local', password: 'secreta123' }) });
    const cab = String(reg.headers.get('set-cookie') || '').split(';')[0];
    const htmlEs = await (await fetch(`${BASE}/`, { headers: { Cookie: cab } })).text();
    ok(htmlEs.includes(ES_NUEVA) && !htmlEs.includes(ES_VIEJA), 'B2 · el index ES servido trae la línea nueva (JSON-LD) y no la vieja');
    const htmlEn = await (await fetch(`${BASE}/en/index.html`, { headers: { Cookie: cab } })).text();
    ok(htmlEn.includes(EN_NUEVA) && !htmlEn.includes(EN_VIEJA), 'B3 · el index EN servido trae el espejo nuevo y no el viejo');
    const bundle = await (await fetch(`${BASE}/app.js?v=1007`)).text();
    ok(bundle.includes(ES_NUEVA) && bundle.includes('20261105-v1424'), 'B4 · el bundle servido trae la FAQ nueva y el sello v1424');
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
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctxB.addCookies([{ name: cab.split('=')[0], value: cab.slice(cab.split('=')[0].length + 1), url: BASE }]);
    const page = await ctxB.newPage();
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
    // La FAQ visible vive en la landing del visitante, hoy detrás del
    // gate de lista (28–30/11): lo que el navegador recibe y rinde es
    // la cáscara real, cuyo HTML trae el JSON-LD corregido; la FAQ
    // visible sale del bundle, ya verificado en B4.
    const shell = await page.evaluate(() => document.documentElement.outerHTML);
    ok(shell.includes('cada posteo sale solo, todos los días'), 'B5 · la cáscara que el navegador rinde trae la línea nueva');
    ok(!shell.includes('aprobación en un toque cuando hace falta'), 'B6 · la cáscara rendida ya no promete aprobación');
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== FAQ-SIN-APROBACION: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
