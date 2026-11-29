#!/usr/bin/env node
/* LOTE ADS-PANEL-RESULTADOS (v1421 · paquete ARMA TODO, lote 5)
   El panel «Resultados» del impulso activo con la foto COMPLETA de
   Meta: gasto con centavos, alcance, impresiones, clics, visitas,
   interacciones y conversaciones — solo lo que la API devolvió y
   quedó persistido. Sin lectura real, nada se pinta; la métrica
   nula se omite en silencio; jamás un cero falso. Saldo de
   billetera visible.
   §A estáticos · §B unidad de resultadosDe · §C boot real (la API
   adjunta resultados) · §D Chromium (la tarjeta + el panel reales). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-ads-resultados');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const ADS = fs.readFileSync(path.join(ROOT, 'ads-stats.js'), 'utf8');

console.log('\n— A. Estáticos: sellos y las tres piezas —');
ok(SRV.includes("const BUILD_ID = '20261105-v1421'"), 'A1 · BUILD de server.js en v1421');
ok(APP.includes("const PZ_BUILD = '20261105-v1421'"), 'A2 · PZ_BUILD de app.js en v1421 (paridad)');
ok(IDX.includes('app.js?v=1004'), 'A3 · index ES sirve app.js?v=1004');
ok(ADS.includes('function resultadosDe(boost, ahoraMs)') && ADS.includes('resultadosDe };'), 'A4 · ads-stats.resultadosDe existe y está exportada');
ok(SRV.includes('resultados: adsStats.resultadosDe(b)'), 'A5 · GET /api/ads/boosts adjunta resultados');
ok(APP.includes('function pzAdsResultadosHTML(b)'), 'A6 · el panel existe en el cliente');
ok(APP.includes('cuerpo + pzAdsResultadosHTML(b)'), 'A7 · la tarjeta del impulso activo lo pinta');
{
  const i = APP.indexOf('function pzAdsResultadosHTML');
  const seg = APP.slice(i, i + 3600);
  ok(seg.includes("en ? 'Results' : 'Resultados'"), 'A8 · título del panel ES/EN');
  ok(seg.includes("en ? 'Wallet balance' : 'Saldo en tu billetera'"), 'A9 · saldo de billetera visible ES/EN');
  ok(seg.includes('minimumFractionDigits: 2'), 'A10 · montos con centavos (2 decimales)');
  ok(seg.includes("if (!r || !r.tiene_datos || !Array.isArray(r.metricas)) return '';"), 'A11 · sin lectura real el panel no se pinta (nada falso)');
  ok(seg.includes("impresiones: en ? 'Impressions' : 'Impresiones'"), 'A12 · etiqueta de impresiones ES/EN (la que la tarjeta no tenía)');
}

console.log('\n— B. Unidad: resultadosDe con filas reales —');
{
  const adsStats = require(path.join(ROOT, 'ads-stats.js'));
  const ahora = Date.now();
  const full = {
    stats_updated_at: new Date(ahora - 5 * 60000).toISOString().slice(0, 19).replace('T', ' '),
    last_spend_cents: 123456, currency: 'USD',
    last_reach: 4321, last_impressions: 9876, last_clicks: 123,
    last_visitas_perfil: 45, last_interacciones: null, last_conversaciones: 7,
  };
  const r = adsStats.resultadosDe(full, ahora);
  ok(r && r.tiene_datos === true, 'B1 · con lectura real: tiene_datos');
  ok(r.gasto_cents === 123456 && r.currency === 'USD', 'B2 · gasto en centavos exactos', JSON.stringify(r && r.gasto_cents));
  const claves = (r.metricas || []).map((m) => m.clave);
  ok(JSON.stringify(claves) === JSON.stringify(['alcance', 'impresiones', 'clics', 'visitas_perfil', 'conversaciones']), 'B3 · viajan las 5 con dato, en orden', claves.join(','));
  ok(!claves.includes('interacciones'), 'B4 · interacciones NULA se omite en silencio (nada de cero falso)');
  const sin = adsStats.resultadosDe({ stats_updated_at: null, last_reach: 0, last_spend_cents: 0 }, ahora);
  ok(sin && sin.tiene_datos === false && sin.metricas.length === 0, 'B5 · sin lectura real: sin datos y sin métricas');
  ok(adsStats.resultadosDe(null) === null, 'B6 · fila nula → null');
  const cero = adsStats.resultadosDe({ stats_updated_at: full.stats_updated_at, last_spend_cents: 0, last_reach: 0, last_impressions: 0, last_clicks: 0, last_visitas_perfil: 0, last_interacciones: 0, last_conversaciones: 0 }, ahora);
  ok(cero.metricas.length === 6 && cero.metricas.every((m) => m.valor === 0), 'B7 · tras lectura real, el 0 persistido ES el número (convención de la tarjeta)');
}

(async () => {
  console.log('\n— C. Boot real: la API adjunta los resultados —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35787;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-ads-resultados-'));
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
    ok(ver.build === '20261105-v1421', 'C1 · /api/version sirve v1421', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
    }
    const reg = await req('POST', '/api/auth/register', { email: 'ads@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const uid = db.prepare("SELECT id FROM users WHERE email = 'ads@test.local'").get().id;
    const postIns = db.prepare("INSERT INTO posts (user_id, caption, status, media_type, image_path, scheduled_at) VALUES (?, 'Mi posteo impulsado', 'scheduled', 'image', '/media/x.jpg', datetime('now', '+1 day'))").run(uid);
    const postId = Number(postIns.lastInsertRowid);
    // Impulso CON lectura real fresca (stats y estado recién leídos:
    // el refresco no llama a Meta) e interacciones en NULL.
    db.prepare(`INSERT INTO ad_boosts (user_id, post_id, budget_cents, currency, status, meta_campaign_id, meta_estado, meta_estado_at, duration_days,
      last_spend_cents, last_reach, last_impressions, last_clicks, last_visitas_perfil, last_interacciones, last_conversaciones, stats_updated_at, started_at)
      VALUES (?, ?, 2000, 'USD', 'active', 'camp-1', 'ACTIVE', datetime('now'), 7, 123456, 4321, 9876, 123, 45, NULL, 7, datetime('now'), datetime('now'))`).run(uid, postId);
    // Impulso SIN lectura real todavía.
    db.prepare(`INSERT INTO ad_boosts (user_id, post_id, budget_cents, currency, status, meta_campaign_id, meta_estado, meta_estado_at, duration_days, started_at)
      VALUES (?, ?, 5000, 'USD', 'active', 'camp-2', 'ACTIVE', datetime('now'), 7, datetime('now'))`).run(uid, postId);
    db.close();
    const resp = await req('GET', '/api/ads/boosts', null, cab);
    const boosts = (resp.json && resp.json.boosts) || [];
    ok(boosts.length === 2, 'C2 · la API devuelve los dos impulsos', String(boosts.length));
    const con = boosts.find((b) => b.meta_campaign_id === 'camp-1');
    const sin = boosts.find((b) => b.meta_campaign_id === 'camp-2');
    ok(!!con && !!con.resultados && con.resultados.tiene_datos === true, 'C3 · el impulso con lectura trae resultados con datos');
    ok(con && con.resultados.gasto_cents === 123456, 'C4 · gasto con centavos por la API', con && String(con.resultados.gasto_cents));
    const claves = con ? (con.resultados.metricas || []).map((m) => m.clave) : [];
    ok(claves.includes('impresiones') && claves.includes('conversaciones') && !claves.includes('interacciones'), 'C5 · métricas completas y la nula omitida', claves.join(','));
    ok(!!sin && !!sin.resultados && sin.resultados.tiene_datos === false, 'C6 · el impulso sin lectura: resultados sin datos (el panel no se pinta)');

    console.log('\n— D. Chromium: la tarjeta real con su panel —');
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
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addCookies([{ name: cab.split('=')[0], value: cab.slice(cab.split('=')[0].length + 1), url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(BASE + '/#/app/inicio', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const sk = document.getElementById('pzWelcomeSkip'); if (sk) sk.click(); });
    await page.waitForTimeout(500);
    const html = await page.evaluate((fixture) => {
      pzBoostState = { billetera: { balance_cents: 76543, currency: 'USD' } }; // la variable léxica real de app.js (window.* no la pisa)
      const host = document.createElement('div');
      host.id = 'qaAdsHost';
      host.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#e8eef3;padding:14px;z-index:99999';
      host.innerHTML = pzAdsImpulsoTarjetaHTML(fixture);
      document.body.appendChild(host);
      return host.innerHTML;
    }, con);
    ok(html.includes('Resultados'), 'D1 · el panel «Resultados» se pinta bajo la tarjeta');
    ok(html.includes('US$1.234,56'), 'D2 · el gasto va con centavos (formato es-AR de la cuenta)', html.slice(html.indexOf('Resultados'), html.indexOf('Resultados') + 400));
    ok(html.includes('Impresiones') && html.includes('9.876'), 'D3 · impresiones reales con su etiqueta');
    ok(!html.includes('Interacciones'), 'D4 · interacciones (nula) NO aparece en el panel');
    ok(html.includes('Saldo en tu billetera') && html.includes('US$765,43'), 'D5 · el saldo de la billetera se ve con centavos');
    await page.screenshot({ path: path.join(QA, 'panel-resultados.png') });
    const htmlSin = await page.evaluate((fixture) => pzAdsResultadosHTML(fixture), sin);
    ok(htmlSin === '', 'D6 · sin lectura real, el panel es cadena vacía (no se pinta)');
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== ADS-PANEL-RESULTADOS: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
