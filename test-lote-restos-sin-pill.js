#!/usr/bin/env node
/* LOTE RESTOS-SIN-PILL (v1422 · paquete ARMA TODO, lote 6)
   Cierre de la familia que el dueño vetó: la píldora de salida
   «Sale … ✓» sale de TODAS las superficies que v1409 había
   conservado — el héroe del detalle (mañana, en N días y el
   fallback de fecha), la zona de salida del detalle propio
   (approvalPostView, todos los estados) y el «Sale hoy · 19:00 ✓»
   de la tarjeta compacta de Inicio. NO se toca: la chapita de la
   grilla, el chip «Hoy · 19:00», la tira de la semana, la píldora
   de la miniatura de la compacta ni los demás usos de la píldora
   como verdad.
   §A estáticos · §B VM con las funciones reales (héroe y compacta)
   · §C boot + Chromium: el detalle real sin píldora, con Frenar. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-restos-sin-pill');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos y los tres cortes —');
ok(SRV.includes("const BUILD_ID = '20261105-v1422'"), 'A1 · BUILD de server.js en v1422');
ok(APP.includes("const PZ_BUILD = '20261105-v1422'"), 'A2 · PZ_BUILD de app.js en v1422 (paridad)');
ok(IDX.includes('app.js?v=1005'), 'A3 · index ES sirve app.js?v=1005');
ok(APP.includes("const accionesHero = '';"), 'A4 · el héroe del detalle queda sin píldora en todo estado');
ok(APP.includes("const apvSaleTxt = '';"), 'A5 · la zona del detalle propio queda sin píldora en todo estado');
ok(APP.includes('const pillEsHoy = pillSaleOk.indexOf'), 'A6 · la compacta suprime solo el caso hoy');
ok(APP.includes('id="apvHold"') && APP.includes('id="apvDelete"'), 'A7 · Frenar y Eliminar del detalle quedan');
ok(APP.includes('function pzHoyPillSalida(p, tz, en)'), 'A8 · pzHoyPillSalida sigue definida (verdad para las demás superficies)');
ok(APP.includes('hfChipText') && APP.includes('pz-hoy-pill'), 'A9 · la chapita de la grilla y la píldora de miniatura quedan definidas');

console.log('\n— B. VM con las funciones reales: héroe y compacta —');
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let parc = 0; let j = src.indexOf('(', i);
  for (; j < src.length; j++) { if (src[j] === '(') parc++; else if (src[j] === ')') { parc--; if (parc === 0) { j++; break; } } }
  j = src.indexOf('{', j);
  let d = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('sin cierre: ' + name);
}
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const sandbox = {
  esc: escFn, mv: (x) => x, pzIc: (n) => `<i data-ic="${n}"></i>`,
  pzVozStripHTML: (p) => '<section class="pz-voz" data-pz-voz-stub="' + (p && p.id) + '"></section>',
  pzHoyCuandoCorto: () => '', pcTz: () => 'America/Argentina/Buenos_Aires',
  ME: { lang: 'es' }, console,
};
vm.createContext(sandbox);
for (const n of ['pcParseDate', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzHoyCardHTML']) {
  vm.runInContext(extractFn(APP, n), sandbox);
}
const pzHoyCardHTML = vm.runInContext('pzHoyCardHTML', sandbox);
const TZ = 'America/Argentina/Buenos_Aires';
const parts = {};
for (const p of new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())) parts[p.type] = p.value;
const sqlDia = (n) => new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + n, 22, 0, 0)).toISOString().slice(0, 19).replace('T', ' ');
const post = (over) => Object.assign({
  id: 42, status: 'scheduled', approval: 'auto', media_type: 'image',
  image_path: '/media/x.jpg', caption: 'La torta de pera del domingo',
  scheduled_at: sqlDia(0), redo_left: 2,
}, over);
const HERO = { hero: true, sinCuando: true, tz: TZ };
{
  const hHoy = pzHoyCardHTML(post({}), Object.assign({ en: false }, HERO));
  ok(!hHoy.includes('pz-hoy-sale-ok') && !hHoy.includes('Sale hoy'), 'B1 · héroe HOY: sin píldora (como v1409)');
  const hMan = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), Object.assign({ en: false }, HERO));
  ok(!hMan.includes('pz-hoy-sale-ok') && !hMan.includes('Sale mañana'), 'B2 · héroe MAÑANA: la píldora «Sale mañana · 19:00 ✓» ya no está', hMan.slice(0, 200));
  ok(hMan.includes('pz-hoy-hero-caption') || hMan.includes('pz-hoy-hero'), 'B3 · héroe MAÑANA: el resto de la tarjeta queda (media/caption)');
  const h3 = pzHoyCardHTML(post({ scheduled_at: sqlDia(3) }), Object.assign({ en: false }, HERO));
  ok(!h3.includes('pz-hoy-sale-ok') && !h3.includes('Sale en 3 días'), 'B4 · héroe en 3 días: sin píldora');
  const h10 = pzHoyCardHTML(post({ scheduled_at: sqlDia(10) }), Object.assign({ en: false }, HERO));
  ok(!h10.includes('pz-hoy-sale-ok') && !/Sale (vie|mié|jue|lun|mar|sáb|dom)/.test(h10), 'B5 · héroe en 10 días: sin píldora de fecha (fallback)');
  const hEn = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), Object.assign({ en: true }, HERO));
  ok(!hEn.includes('pz-hoy-sale-ok') && !hEn.includes('Goes out tomorrow'), 'B6 · héroe EN mañana: sin píldora (espejo)');
  const cHoy = pzHoyCardHTML(post({}), { en: false, tz: TZ });
  ok(!cHoy.includes('Sale hoy · 19:00 ✓') && !cHoy.includes('pz-hoy-sale-ok'), 'B7 · compacta HOY: su «Sale hoy · 19:00 ✓» ya no está');
  const cMan = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), { en: false, tz: TZ });
  ok(cMan.includes('Sale mañana · 19:00 ✓'), 'B8 · compacta MAÑANA: conserva su estado (el brief solo sacó el de hoy de la compacta)');
  const cCartita = pzHoyCardHTML(post({ scheduled_at: sqlDia(1) }), { en: false, tz: TZ, cartita: true });
  ok(cCartita.includes('pz-hoy-pill') && cCartita.includes('Se postea mañana'), 'B9 · la píldora de la miniatura de la cartita («Se postea mañana») queda intacta');
}

(async () => {
  console.log('\n— C. Boot + Chromium: el detalle real, sin píldora y con Frenar —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35788;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-restos-pill-'));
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
    ok(ver.build === '20261105-v1422', 'C1 · /api/version sirve v1422', JSON.stringify(ver));
    async function req(method, p, body) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
    }
    const reg = await req('POST', '/api/auth/register', { email: 'pill@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const uid = db.prepare("SELECT id FROM users WHERE email = 'pill@test.local'").get().id;
    // Cuenta con el Instagram conectado: sin eso la entrada cae en el
    // prompt de conexión y el detalle no se alcanza.
    db.prepare("INSERT INTO profiles (user_id, business_name, ig_username, ig_connected) VALUES (?, 'Negocio Test', 'negocio.test', 1) ON CONFLICT(user_id) DO UPDATE SET ig_connected = 1, ig_username = 'negocio.test'").run(uid);
    const ins = db.prepare("INSERT INTO posts (user_id, caption, status, media_type, image_path, scheduled_at) VALUES (?, 'La torta de pera del domingo', 'scheduled', 'image', '/media/x.jpg', ?)").run(uid, sqlDia(1));
    const postId = Number(ins.lastInsertRowid);
    db.close();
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
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZ });
    await ctx.addCookies([{ name: cab.split('=')[0], value: cab.slice(cab.split('=')[0].length + 1), url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(BASE + `/#/app/post/${postId}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    const estado = await page.evaluate(() => {
      const main = document.querySelector('main') || document.body;
      const txt = main.innerText || '';
      return {
        saleOk: !!document.querySelector('.apv-sale-ok, .pz-hoy-sale-ok'),
        diceSaleManana: /Sale mañana|Goes out tomorrow/.test(txt),
        frenar: Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').includes('Frenar')),
        eliminar: Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').includes('Eliminar')),
        largo: txt.length,
        botones: Array.from(document.querySelectorAll('button')).map((b) => (b.id || '') + '|' + (b.textContent || '').trim().slice(0, 24)).slice(0, 30),
      };
    });
    ok(estado.largo > 100, 'C2 · la pantalla del posteo cargó', JSON.stringify(estado));
    ok(!estado.saleOk && !estado.diceSaleManana, 'C3 · el detalle NO muestra la píldora «Sale mañana … ✓» en ningún nodo', JSON.stringify(estado));
    ok(estado.frenar && estado.eliminar, 'C4 · Frenar y Eliminar siguen en el detalle', JSON.stringify(estado));
    await page.screenshot({ path: path.join(QA, 'detalle-sin-pill.png') });
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== RESTOS-SIN-PILL: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
