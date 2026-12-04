// test-lote-full-pack-web.js — LOTE FULL-PACK-WEB (3/12): la sección
// Posty Full Pack entra a las landings (ES + EN) por excepción puntual
// al congelamiento autorizada por el tablero (los precios los aprobó el
// dueño el 3/12 y ordenó sumarlo en todos lados). La sección abre con
// el problema del visitante, se presenta como capa encima de Posty,
// POSTY SOLO (sin otros agentes ni oficina) y lleva los precios
// aprobados: ES AR$ 1.500.000/mes + arranque AR$ 1.800.000 (Posty
// incluido; solo Posty AR$ 324.000/mes) · EN US$ 920/month + setup
// US$ 1,100 (Posty solo US$ 199/month). CTA a /prueba en ambos.
// Ubicación: DESPUÉS de la oferta principal (#planes) y antes de la
// semana de prueba, en el template landingView de public/app.js (ES)
// y en la página estática public/en/index.html (EN). Estilos propios
// con prefijo fpx- en <style> scoped: styles.css no se toca.
// Uso: node test-lote-full-pack-web.js [root] [baseRoot]
//   baseRoot (opcional): árbol base para el control (sin la sección).
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const os = require('os');

const root = process.argv[2] || __dirname;
const baseRoot = process.argv[3] || null;
const read = (r, p) => fs.readFileSync(path.join(r, p), 'utf8');

let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; } else { bad++; console.log('✗ ' + name); } };

function sectionOf(html) {
  const i = html.indexOf('id="full-pack"');
  if (i < 0) return null;
  const j = html.indexOf('lp-week-sec', i);
  return html.slice(Math.max(0, i - 200), j > i ? j : i + 6000);
}

function checks(r, label) {
  const app = read(r, 'public/app.js');
  const en = read(r, 'public/en/index.html');
  const idx = read(r, 'public/index.html');
  const srv = read(r, 'server.js');
  const css = read(r, 'public/styles.css');
  const secES = sectionOf(app);
  const secEN = sectionOf(en);
  return { app, en, idx, srv, css, secES, secEN, label };
}

function suite(r, label, esRelease) {
  const { app, en, idx, srv, css, secES, secEN } = checks(r, label);
  // A · sellos y referencias
  t(label + ' A1 BUILD_ID v1520', srv.includes("const BUILD_ID = '20261105-v1520';") === esRelease);
  t(label + ' A2 PZ_BUILD v1520', app.includes("const PZ_BUILD = '20261105-v1520';") === esRelease);
  t(label + ' A3 index pide app.js?v=1088', idx.includes('/app.js?v=1088') === esRelease);
  t(label + ' A4 styles.css sin cambios de version en index', idx.includes('/styles.css?v=20261490') && en.includes('/styles.css?v=20261490'));
  // B · la sección existe en ambas landings, después de #planes
  t(label + ' B1 sección ES presente en landingView', !!secES);
  t(label + ' B2 sección EN presente en el index EN', !!secEN);
  if (secES) t(label + ' B3 ES: #planes antes que Full Pack', app.indexOf('id="planes"') < app.indexOf('id="full-pack"') && app.indexOf('id="full-pack"') < app.indexOf('lp-week-sec', app.indexOf('id="planes"')));
  if (secEN) t(label + ' B4 EN: #planes antes que Full Pack', en.indexOf('id="planes"') < en.indexOf('id="full-pack"') && en.indexOf('id="full-pack"') < en.indexOf('lp-week-sec', en.indexOf('id="planes"')));
  // C · contenido ES aprobado
  if (secES) {
    t(label + ' C1 ES abre con el problema', secES.includes('Tu negocio es buenísimo. El problema es que en Instagram no se nota'));
    t(label + ' C2 ES frase de venta', secES.includes('Nosotros te hacemos todo el marketing de tu negocio'));
    t(label + ' C3 ES precio pack', secES.includes('AR$ 1.500.000') && secES.includes('/mes'));
    t(label + ' C4 ES arranque', secES.includes('AR$ 1.800.000'));
    t(label + ' C5 ES ancla', secES.includes('AR$ 1.000.000'));
    t(label + ' C6 ES pauta aparte', secES.includes('AR$ 300.000/mes'));
    t(label + ' C7 ES Posty solo al bajar', secES.includes('AR$ 324.000/mes'));
    t(label + ' C8 ES CTA a /prueba', secES.includes('href="/prueba"') && secES.includes('Empezá con tu semana gratis'));
    t(label + ' C9 ES techo 10 CABA', secES.includes('solo tomamos 10 negocios en CABA'));
    t(label + ' C10 ES sin otros agentes', !/gesty|venty|bambooty/i.test(secES));
  }
  // D · contenido EN aprobado
  if (secEN) {
    t(label + ' D1 EN opens with the problem', secEN.includes("Your business is great. The problem is your Instagram doesn't show it"));
    t(label + ' D2 EN sales line', secEN.includes("We handle your business's entire marketing"));
    t(label + ' D3 EN pack price', secEN.includes('US$ 920') && secEN.includes('/month'));
    t(label + ' D4 EN setup', secEN.includes('US$ 1,100'));
    t(label + ' D5 EN anchor', secEN.includes('US$ 600'));
    t(label + ' D6 EN ad spend apart', secEN.includes('US$ 200/month'));
    t(label + ' D7 EN Posty alone', secEN.includes('US$ 199/month'));
    t(label + ' D8 EN CTA to /prueba', secEN.includes('href="/prueba"') && secEN.includes('Start with your free week'));
    t(label + ' D9 EN cap 10 Buenos Aires', secEN.includes('we only take 10 businesses in Buenos Aires'));
    t(label + ' D10 EN no other agents', !/gesty|venty|bambooty/i.test(secEN));
  }
  // E · estilos scoped propios, sin tocar styles.css
  if (secES) t(label + ' E1 ES trae su <style> fpx-', secES.includes('.fpx-kicker') && secES.includes('.fpx-precio'));
  if (secEN) t(label + ' E2 EN trae su <style> fpx-', secEN.includes('.fpx-kicker') && secEN.includes('.fpx-precio'));
  t(label + ' E3 styles.css no define fpx-', !css.includes('.fpx-'));
}

function get(port, p) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, timeout: 8000 }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

async function bootChecks(r, label) {
  const port = 34711;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-fpweb-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: r,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir },
    stdio: 'ignore',
  });
  try {
    let version = null;
    for (let i = 0; i < 40 && !version; i++) {
      try { const v = await get(port, '/api/version'); if (v.status === 200) version = v.body; } catch (e) { /* sigue */ }
      if (!version) await new Promise((res) => setTimeout(res, 500));
    }
    t(label + ' F1 boot responde /api/version', !!version);
    if (version) t(label + ' F2 /api/version = 20261105-v1520', version.includes('20261105-v1520'));
    const enPage = await get(port, '/en/');
    t(label + ' F3 EN servida con la sección', enPage.status === 200 && enPage.body.includes('id="full-pack"') && enPage.body.includes('US$ 920'));
    const bundle = await get(port, '/app.js?v=1088');
    t(label + ' F4 bundle servido trae la sección ES', bundle.status === 200 && bundle.body.includes('id="full-pack"') && bundle.body.includes('AR$ 1.500.000'));
    const home = await get(port, '/');
    t(label + ' F5 home ES servida', home.status === 200 && home.body.includes('app.js?v=1088'));
    const prueba = await get(port, '/prueba');
    t(label + ' F6 el CTA /prueba responde', prueba.status === 200);
  } finally {
    try { process.kill(child.pid, 'SIGTERM'); } catch (e) { /* ya murió */ }
    await new Promise((res) => setTimeout(res, 300));
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) { /* tmp */ }
  }
}

(async () => {
  suite(root, 'REL', true);
  await bootChecks(root, 'REL');
  if (baseRoot) {
    const { secES, secEN, srv, app } = checks(baseRoot, 'BASE');
    t('BASE control: sin sección ES', !secES);
    t('BASE control: sin sección EN', !secEN);
    t('BASE control: sellos v1519', srv.includes("const BUILD_ID = '20261105-v1519';") && app.includes("const PZ_BUILD = '20261105-v1519';"));
  }
  console.log(`\n${ok} ok · ${bad} mal`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
