// test-lote-home-agencia.js — LOTE HOME-AGENCIA (v1523 provisorio):
// la home nueva aprobada por el dueño («Me encanta», 2026-12-04) —
// Posty se vende como AGENCIA DE MARKETING con dos planes (Plan
// Posteos / Plan Full Pack). Mock: equipo-posty/mock-agencia/.
// ES: el template de landingView en public/app.js se rehace (header
// con la firma editorial del kit logo-editorial — SVG maestro inline,
// el personaje sale del header —, hero que abre con el problema entre
// comillas + «Posty es tu agencia de marketing», franja de servicios,
// la sección #prueba con el formulario de la casa integrado, los DOS
// PLANES lado a lado en #planes con los precios aprobados, línea
// ancla y cierre con la frase de venta). EN: espejo en
// public/en/index.html con los textos aprobados en inglés.
// Este lote ABSORBE a FULL-PACK-PRECIOS (v1521, M36 2128): su bloque
// de dos precios es el mismo de esta home; la sección fpx- de v1520
// desaparece dentro del rediseño. Se conserva lo que la home hace
// funcionar: /prueba (CTAs + formulario lp-igform/lpGoTrial), el
// mecanismo de idioma (/en y /, con su onclick de posty-lang), el
// login (#/login), la ayuda (data-posty-chat), el menú mobile
// (#mobileMenu/toggleMobileMenu), el footer legal y el sticky.
// La tipografía editorial (Playfair Display) se sirve desde /fonts
// como el resto de los assets; el favicon nuevo del kit entra en
// ambas landings. styles.css NO se toca. POSTY SOLO en lo nuevo.
// Uso: node test-lote-home-agencia.js [root] [baseRoot]
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const os = require('os');

const root = process.argv[2] || __dirname;
const baseRoot = process.argv[3] || null;
const read = (r, p) => fs.readFileSync(path.join(r, p), 'utf8');

let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; } else { bad++; console.log('✗ ' + name); } };

function landingOf(app) {
  const i = app.indexOf('function landingView');
  if (i < 0) return '';
  const j = app.indexOf('\nfunction ', i + 10);
  return app.slice(i, j > i ? j : i + 300000);
}
function enBodyOf(en) {
  const a = en.indexOf('id="campBanner"');
  const b = en.indexOf('<div class="footer">');
  return a > -1 && b > a ? en.slice(Math.max(0, a - 4000), b) : '';
}

function suite(r, label, esRelease) {
  const app = read(r, 'public/app.js');
  const en = read(r, 'public/en/index.html');
  const idx = read(r, 'public/index.html');
  const srv = read(r, 'server.js');
  const land = landingOf(app);
  const enBody = enBodyOf(en);
  // A · sellos
  t(label + ' A1 BUILD_ID v1523', srv.includes("const BUILD_ID = '20261105-v1523';") === esRelease);
  t(label + ' A2 PZ_BUILD v1523', app.includes("const PZ_BUILD = '20261105-v1523';") === esRelease);
  t(label + ' A3 index pide app.js?v=1091', idx.includes('/app.js?v=1091') === esRelease);
  t(label + ' A4 styles.css sin bump (no se toca)', idx.includes('/styles.css?v=20261490') && en.includes('/styles.css?v=20261490'));
  // B · home ES nueva
  t(label + ' B1 ES hero agencia', land.includes('ag-hero') === esRelease);
  t(label + ' B2 ES abre con el problema', land.includes('No tengo tiempo para el marketing de mi negocio') === esRelease);
  t(label + ' B3 ES «tu agencia de marketing»', land.includes('tu agencia de marketing') === esRelease);
  t(label + ' B4 ES firma editorial SVG en el header', (land.includes('ag-logo-svg') && land.includes('viewBox="-24.0 -768.0 2723.3 1016.0"')) === esRelease);
  t(label + ' B5 ES sin logo viejo en la landing', land.includes('posty-logo.png') === !esRelease);
  t(label + ' B6 ES franja de servicios', land.includes('Todo tu marketing, en un solo lugar') === esRelease);
  if (esRelease) t(label + ' B7 ES #prueba con el formulario de la casa', land.includes('id="prueba"') && land.includes('form class="lp-igform"') && land.includes('lpGoTrial(event)'));
  if (esRelease) t(label + ' B8 ES #planes presente', land.includes('id="planes"'));
  t(label + ' B9 ES dos tarjetas de planes', ((land.match(/class="ag-card"|class="ag-card ag-dest"/g) || []).length === 2) === esRelease);
  t(label + ' B10 ES precios en orden (324.000 < 1.500.000 < ancla 1.000.000)',
    (land.indexOf('AR$ 324.000') > -1 && land.indexOf('AR$ 324.000') < land.indexOf('AR$ 1.500.000') && land.indexOf('AR$ 1.500.000') < land.indexOf('AR$ 1.000.000')) === esRelease);
  if (esRelease) t(label + ' B11 ES arranque y pauta del pack', land.includes('AR$ 1.800.000') && land.includes('AR$ 300.000/mes'));
  if (esRelease) t(label + ' B12 ES cierre con la frase de venta', land.includes('ag-cierre') && land.includes('Nosotros te hacemos') && land.includes('Vos ocupate de tu negocio.'));
  t(label + ' B13 ES mecanismo de idioma + login + ayuda + menú',
    land.includes('href="/en"') && land.includes('href="#/login"') && land.includes('data-posty-chat') && land.includes('id="mobileMenu"') && land.includes('toggleMobileMenu()'));
  t(label + ' B14 ES CTAs a /prueba', (land.match(/href="\/prueba"/g) || []).length >= 4);
  t(label + ' B15 ES footer legal conservado', land.includes('/privacidad.html') && land.includes('/terminos.html'));
  t(label + ' B16 ES la sección fpx- vieja ya no está', land.includes('id="full-pack"') === !esRelease);
  // C · home EN nueva
  t(label + ' C1 EN título agencia', en.includes('<title>Posty — Your marketing agency</title>') === esRelease);
  t(label + ' C2 EN hero agencia', enBody.includes('ag-hero') === esRelease);
  t(label + ' C3 EN opens with the problem', enBody.includes("I don't have time for my business's marketing") === esRelease);
  t(label + ' C4 EN «your marketing agency»', enBody.includes('your marketing agency') === esRelease);
  t(label + ' C5 EN firma editorial SVG', (en.includes('ag-logo-svg') && en.includes('viewBox="-24.0 -768.0 2723.3 1016.0"')) === esRelease);
  t(label + ' C6 EN sin logo viejo en todo el archivo', en.includes('posty-logo.png') === !esRelease);
  if (esRelease) t(label + ' C7 EN #prueba con el formulario', enBody.includes('id="prueba"') && enBody.includes('form class="lp-igform"') && enBody.includes('lpGoTrial(event)'));
  t(label + ' C8 EN dos tarjetas', ((enBody.match(/class="ag-card"|class="ag-card ag-dest"/g) || []).length === 2) === esRelease);
  t(label + ' C9 EN precios en orden (199 < 920 < ancla 600)',
    (enBody.indexOf('US$ 199') > -1 && enBody.indexOf('US$ 199') < enBody.indexOf('US$ 920') && enBody.indexOf('US$ 920') < enBody.indexOf('US$ 600')) === esRelease);
  if (esRelease) t(label + ' C10 EN setup y pauta', enBody.includes('US$ 1,100') && enBody.includes('US$ 200/month'));
  t(label + ' C11 EN cierre', enBody.includes('We do') && enBody.includes('You run your business.') === esRelease);
  t(label + ' C12 EN idioma + login + ayuda + menú',
    en.includes('href="/"') && en.includes('href="/#/login"') && en.includes('data-posty-chat') && en.includes('id="mobileMenu"'));
  t(label + ' C13 EN CTAs a /en/prueba', (enBody.match(/href="\/en\/prueba"/g) || []).length >= 4);
  t(label + ' C14 EN campBanner conservado', enBody.includes('id="campBanner"'));
  t(label + ' C15 EN la sección fpx- vieja ya no está', en.includes('id="full-pack"') === !esRelease);
  t(label + ' C16 EN footer agencia + legal', en.includes('Posty, your marketing agency · © 2026') === esRelease && en.includes('/privacy.html') && en.includes('/terms.html'));
  // D · POSTY SOLO en las superficies nuevas
  t(label + ' D1 ES sin otros agentes en la landing nueva', !/gesty|venty|bambooty|offity/i.test(land));
  t(label + ' D2 EN sin otros agentes en la home nueva', !/gesty|venty|bambooty|offity/i.test(enBody));
  // E · tipografía y favicon
  t(label + ' E1 @font-face Playfair en ES', land.includes("@font-face{font-family:'Playfair Display'") === esRelease);
  t(label + ' E2 @font-face Playfair en EN', en.includes("@font-face{font-family:'Playfair Display'") === esRelease);
  t(label + ' E3 favicon del kit en index ES', (idx.includes('href="/favicon.ico"') && idx.includes('href="/favicon-32.png"') && idx.includes('href="/apple-touch-icon-180.png"')) === esRelease);
  t(label + ' E4 favicon del kit en index EN', (en.includes('href="/favicon.ico"') && en.includes('href="/favicon-32.png"') && en.includes('href="/apple-touch-icon-180.png"')) === esRelease);
  if (esRelease) {
    t(label + ' E5 assets de fuente en /fonts', fs.existsSync(path.join(r, 'fonts/PlayfairDisplay-SemiBold.ttf')) && fs.existsSync(path.join(r, 'fonts/PlayfairDisplay-Bold.ttf')));
    t(label + ' E6 assets de favicon en public', fs.existsSync(path.join(r, 'public/favicon.ico')) && fs.existsSync(path.join(r, 'public/favicon-32.png')) && fs.existsSync(path.join(r, 'public/apple-touch-icon-180.png')));
  }
  // F · funciones llamadas desde la home nueva, definidas en el bundle
  t(label + ' F1 lpGoTrial definida', /function lpGoTrial\(/.test(app));
  t(label + ' F2 toggleMobileMenu definida', /function toggleMobileMenu\(/.test(app));
  t(label + ' F3 pzRefBandHTML definida', /function pzRefBandHTML\(/.test(app));
  t(label + ' F4 landingView definida una sola vez', (app.match(/function landingView\(/g) || []).length === 1);
  return { app, en, idx, srv, land, enBody };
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
  const port = 34713;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-homeag-'));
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
    t(label + ' G1 boot responde /api/version', !!version);
    if (version) t(label + ' G2 /api/version = 20261105-v1523', version.includes('20261105-v1523'));
    const home = await get(port, '/');
    t(label + ' G3 home ES (shell) con ?v=1091 y favicon del kit', home.status === 200 && home.body.includes('app.js?v=1091') && home.body.includes('href="/favicon.ico"'));
    const bundle = await get(port, '/app.js?v=1091');
    t(label + ' G4 bundle servido = home nueva ES', bundle.status === 200 && bundle.body.includes('ag-hero') && bundle.body.includes('AR$ 1.500.000') && bundle.body.includes('tu agencia de marketing') && !bundle.body.includes('id="full-pack"'));
    const enPage = await get(port, '/en/');
    t(label + ' G5 EN servida = home nueva', enPage.status === 200 && enPage.body.includes('ag-hero') && enPage.body.includes('US$ 920') && enPage.body.includes('your marketing agency') && !enPage.body.includes('id="full-pack"'));
    const font = await get(port, '/fonts/PlayfairDisplay-SemiBold.ttf');
    t(label + ' G6 la fuente Playfair se sirve', font.status === 200 && font.body.length > 50000);
    const fav = await get(port, '/favicon.ico');
    t(label + ' G7 el favicon nuevo se sirve', fav.status === 200 && fav.body.length > 1000);
    const prueba = await get(port, '/prueba');
    t(label + ' G8 /prueba responde', prueba.status === 200);
    const enPrueba = await get(port, '/en/prueba');
    t(label + ' G9 /en/prueba responde', enPrueba.status === 200);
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
    const b = suite(baseRoot, 'BASE', false);
    t('BASE control: home vieja (logo img + Precio único + sección fpx-)',
      b.land.includes('posty-logo.png') && b.land.includes('Precio único y claro.') && b.land.includes('id="full-pack"'));
    const h = (r, p) => crypto.createHash('md5').update(fs.readFileSync(path.join(r, p))).digest('hex');
    t('BASE/REL control: styles.css byte-idéntico (no se tocó)', h(root, 'public/styles.css') === h(baseRoot, 'public/styles.css'));
  }
  console.log(`\n${ok} ok · ${bad} mal`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
