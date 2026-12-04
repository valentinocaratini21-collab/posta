// test-lote-web-clasica-editorial.js — LOTE WEB-CLASICA-EDITORIAL
// (v1526 provisorio): decisión del dueño (2026-12-04 12:49, textual):
// «mantengamos todo como lo teniamos antes. el website, todo. lo unico
// que cambia es la tipografia de la letra y el logo». El website vuelve
// EXACTAMENTE al estado anterior a la home de agencia (árbol v1520,
// 88bad7bd): la home completa vieja en ES (landingView de app.js) y EN
// (public/en/index.html), con todas sus secciones y la sección Full
// Pack de v1520 tal cual salió. Sobre ese estado, SOLO dos cambios:
// (1) Playfair Display variable (400–900) desde /fonts en TODO el
// texto de ambas landings — titulares, cuerpo, precios, formularios y
// botones — vía el envoltorio .wc-home acotado a la landing (técnica
// probada en v1525; la UI interna de la app no se toca); (2) el logo
// editorial: firma «Posty.» serif en el header de ambas landings (+
// versión blanca en el footer) y el favicon del kit (links como hizo
// v1523; los archivos ya están en el árbol desde v1523, byte-idénticos
// al kit). NADA MÁS: sin banderas en los precios, sin «Solo en CABA»,
// sin marco agencia, sin reordenar secciones, sin tocar textos. El
// personaje sigue donde estaba en el contenido de la home vieja.
// Base del release: HEAD vivo v1524 — los frentes ajenos quedan
// intactos (censo: el diff base→release es exactamente el lote).
// Uso: node test-lote-web-clasica-editorial.js [root] [baseRoot] [refRoot]
//   root     = árbol a verificar (default: __dirname)
//   baseRoot = árbol base v1524 (control + censo del diff)
//   refRoot  = árbol v1520 (igualdad byte a byte de lo restaurado)
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const os = require('os');

const root = process.argv[2] || __dirname;
const baseRoot = process.argv[3] || null;
const refRoot = process.argv[4] || null;
const read = (r, p) => fs.readFileSync(path.join(r, p), 'utf8');
const md5 = (r, p) => crypto.createHash('md5').update(fs.readFileSync(path.join(r, p))).digest('hex');

let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; } else { bad++; console.log('✗ ' + name); } };
const count = (s, sub) => s.split(sub).length - 1;

function landingSeg(app) {
  const i = app.indexOf('function landingView');
  if (i < 0) return '';
  const j = app.indexOf('\nfunction ', i + 10);
  return app.slice(i, j > i ? j : app.length);
}
function templateOf(seg) {
  const rs = seg.indexOf('return `');
  const em = seg.lastIndexOf('`;');
  return rs > -1 && em > rs ? seg.slice(rs, em + 1) : '';
}

// Deshace los dos únicos cambios sobre el template ES restaurado y lo
// deja como el template v1520 puro, para comparar byte a byte.
function undoEs(tpl) {
  let s = tpl;
  s = s.replace(/\$\{pzRefBandHTML\(\)\}\n  <style>\n\/\* \(LOTE WEB-CLASICA-EDITORIAL\)[\s\S]*?<\/style>\n  <div class="wc-home">/, '${pzRefBandHTML()}');
  s = s.replace(/<a class="logo logo-posty" href="#\/"><svg class="wc-logo-svg"[\s\S]*?<\/svg><\/a>/,
    '<a class="logo logo-posty" href="#/"><img class="logo-img" src="/posty-logo.png" width="226" height="62" alt="Posty"></a>');
  s = s.replace(/<span class="logo logo-posty wc-foot-logo" style="font-size:17\.5px"><svg class="wc-logo-svg"[\s\S]*?<\/svg><\/span>/,
    '<span class="logo logo-posty" style="font-size:17.5px"><img class="logo-img-foot" src="/posty-logo.png" width="226" height="62" alt="Posty"></span>');
  s = s.replace('<div class="lp-sticky wc-home">', '<div class="lp-sticky">');
  s = s.replace('<div class="lp-final wc-home">', '<div class="lp-final">');
  if (s.endsWith('\n  </div>`')) s = s.slice(0, -'\n  </div>`'.length) + '`';
  return s;
}
// Deshace los cambios sobre la EN restaurada → EN v1520 pura.
function undoEn(en) {
  let s = en;
  s = s.replace(/<style>\n\/\* \(LOTE WEB-CLASICA-EDITORIAL\)[\s\S]*?<\/style>\n<div id="app" class="wc-home">/, '<div id="app">');
  s = s.replace('<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">',
    '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
  s = s.replace(/<a class="logo logo-posty" href="\/en"><svg class="wc-logo-svg"[\s\S]*?<\/svg><\/a>/,
    '<a class="logo logo-posty" href="/en"><img class="logo-img" src="/posty-logo.png" width="226" height="62" alt="Posty"></a>');
  s = s.replace(/<span class="logo logo-posty wc-foot-logo" style="font-size:17\.5px"><svg class="wc-logo-svg"[\s\S]*?<\/svg><\/span>/,
    '<span class="logo logo-posty" style="font-size:17.5px"><img class="logo-img-foot" src="/posty-logo.png" width="226" height="62" alt="Posty"></span>');
  s = s.replace('<div class="lp-sticky wc-home">', '<div class="lp-sticky">');
  s = s.replace('<div class="lp-final wc-home">', '<div class="lp-final">');
  return s;
}

function suite(r, label, esRelease) {
  const app = read(r, 'public/app.js');
  const en = read(r, 'public/en/index.html');
  const idx = read(r, 'public/index.html');
  const srv = read(r, 'server.js');
  const tpl = templateOf(landingSeg(app));

  // A · sellos
  t(label + ' A1 BUILD_ID v1526 en server.js', srv.includes("const BUILD_ID = '20261105-v1526';") === esRelease);
  t(label + ' A2 PZ_BUILD v1526 en app.js', app.includes("const PZ_BUILD = '20261105-v1526';") === esRelease);
  t(label + ' A3 sin sello v1524 residual', (!srv.includes('20261105-v1524') && !app.includes('20261105-v1524')) === esRelease);
  t(label + ' A4 index ?v=1093', idx.includes('/app.js?v=1093') === esRelease);

  // B · la home de v1520, completa (marcadores de la home vieja; la ES
  // enlaza #ads pero la sección no lleva ese id — rasgo original de
  // v1520 — y la EN sí lo lleva. En la base (home agencia) las secciones
  // clásicas no están: el control espera 0 ahí y >=1 en planes/prueba.)
  const idsEs = ['como-funciona', 'equipo', 'planes', 'full-pack', 'prueba', 'faq'];
  const idsEn = ['como-funciona', 'equipo', 'ads', 'planes', 'full-pack', 'prueba', 'faq'];
  const kept = ['planes', 'prueba'];
  for (const id of idsEs) {
    t(label + ' B ES #' + id, esRelease ? count(tpl, 'id="' + id + '"') >= 1 : (kept.includes(id) ? count(tpl, 'id="' + id + '"') >= 1 : count(tpl, 'id="' + id + '"') === 0));
  }
  for (const id of idsEn) {
    t(label + ' B EN #' + id, esRelease ? count(en, 'id="' + id + '"') >= 1 : (kept.includes(id) ? count(en, 'id="' + id + '"') >= 1 : count(en, 'id="' + id + '"') === 0));
  }
  if (esRelease) {
    t('REL B1 ES sección Full Pack v1520 (precio estático)', tpl.includes('1.500.000'));
    t('REL B2 ES formulario de prueba vivo', tpl.includes('id="lpIg"') && tpl.includes('lpGoTrial'));
    t('REL B3 ES estilo propio de la home vieja (WEB-DISEÑO)', tpl.includes('WEB-DISEÑO'));
    t('REL B4 EN título v1520 intacto', en.includes('<title>Posty — Your community manager on autopilot</title>'));
    t('REL B5 sin marco agencia de v1523', !tpl.includes('ag-hero') && !en.includes('ag-hero') && !tpl.includes('tu agencia de marketing') && !en.includes('Your marketing agency'));
    t('REL B6 sin banderas ni «Solo en CABA» del lote descartado', !tpl.includes('Solo en CABA') && !en.includes('Buenos Aires only (CABA)'));
  }

  // C · tipografía Playfair en TODO el texto de la landing
  const fontCss = "@font-face{font-family:'Playfair Display';src:url('/fonts/PlayfairDisplay.ttf') format('truetype');font-weight:400 900";
  t(label + ' C1 ES @font-face variable', tpl.includes(fontCss) === esRelease);
  t(label + ' C2 EN @font-face variable', en.includes(fontCss) === esRelease);
  t(label + ' C3 ES .wc-home * con !important', tpl.includes(".wc-home *,.wc-home *::before,.wc-home *::after{font-family:'Playfair Display',Georgia,'Times New Roman',serif!important}") === esRelease);
  t(label + ' C4 EN .wc-home * con !important', en.includes(".wc-home *,.wc-home *::before,.wc-home *::after{font-family:'Playfair Display',Georgia,'Times New Roman',serif!important}") === esRelease);
  t(label + ' C5 ES envoltorio .wc-home', tpl.includes('<div class="wc-home">') === esRelease);
  t(label + ' C6 EN contenedor .wc-home', en.includes('<div id="app" class="wc-home">') === esRelease);
  t(label + ' C7 fuente variable en el árbol', fs.existsSync(path.join(r, 'fonts/PlayfairDisplay.ttf')) === esRelease);
  t(label + ' C7b ES sticky/final con .wc-home (el JS los reubica fuera del envoltorio)', (tpl.includes('<div class="lp-sticky wc-home">') && tpl.includes('<div class="lp-final wc-home">')) === esRelease);
  t(label + ' C7c EN sticky/final con .wc-home', (en.includes('<div class="lp-sticky wc-home">') && en.includes('<div class="lp-final wc-home">')) === esRelease);
  if (esRelease) {
    const kitFont = path.join(os.homedir(), 'workspace/equipo-posty/logo-editorial/fuentes/PlayfairDisplay.ttf');
    if (fs.existsSync(kitFont)) {
      const a = crypto.createHash('md5').update(fs.readFileSync(path.join(r, 'fonts/PlayfairDisplay.ttf'))).digest('hex');
      const b = crypto.createHash('md5').update(fs.readFileSync(kitFont)).digest('hex');
      t('REL C8 la fuente es la del kit (md5)', a === b);
    }
    t('REL C9 styles.css NO se toca (la tipografía vive en la landing)', !read(r, 'public/styles.css').includes('WEB-CLASICA-EDITORIAL'));
  }

  // D · logo editorial + favicon del kit
  t(label + ' D1 ES sin el logo anterior en la landing', !tpl.includes('posty-logo.png'));
  t(label + ' D2 EN sin el logo anterior', !en.includes('posty-logo.png'));
  t(label + ' D3 ES firma editorial ×2 (nav + footer)', count(tpl, 'class="wc-logo-svg"') === (esRelease ? 2 : 0));
  t(label + ' D4 EN firma editorial ×2 (nav + footer)', count(en, 'class="wc-logo-svg"') === (esRelease ? 2 : 0));
  if (esRelease) {
    for (const f of ['favicon.ico', 'favicon-32.png', 'apple-touch-icon-180.png']) {
      t('REL D5 public/' + f + ' presente', fs.existsSync(path.join(r, 'public', f)));
      const kitF = path.join(os.homedir(), 'workspace/equipo-posty/logo-editorial/favicon', f);
      if (fs.existsSync(kitF)) {
        t('REL D6 public/' + f + ' byte-idéntico al kit', md5(r, 'public/' + f) === crypto.createHash('md5').update(fs.readFileSync(kitF)).digest('hex'));
      }
    }
    t('REL D7 index con los links del favicon del kit', idx.includes('<link rel="icon" href="/favicon.ico" sizes="any">') && idx.includes('<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">'));
    t('REL D8 EN con los links del favicon del kit', en.includes('<link rel="icon" href="/favicon.ico" sizes="any">') && en.includes('<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">'));
  }

  // E · POSTY SOLO: ningún otro agente en las landings
  t(label + ' E1 ES sin otros agentes', !/gesty|venty|bambooty|offity/i.test(tpl));
  t(label + ' E2 EN sin otros agentes', !/gesty|venty|bambooty|offity/i.test(en));

  // F · sintaxis
  if (esRelease) {
    for (const f of ['public/app.js', 'server.js']) {
      const chk = spawnSync('node', ['--check', path.join(r, f)], { encoding: 'utf8' });
      t('REL F node --check ' + f, chk.status === 0);
    }
  }
  return { app, en, tpl };
}

// G · auditoría de funciones: todo lo que el template restaurado invoca
// (interpolaciones ${...} y handlers inline) existe definido en el bundle.
function audit(app, tpl, label) {
  const defined = new Set();
  for (const m of app.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) defined.add(m[1]);
  for (const m of app.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/g)) defined.add(m[1]);
  const builtins = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'parseInt', 'parseFloat',
    'Number', 'String', 'Boolean', 'Array', 'Object', 'Date', 'encodeURIComponent', 'decodeURIComponent',
    'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'isNaN', 'isFinite', 'alert', 'fetch']);
  const called = new Set();
  const grab = (code) => { for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) if (!builtins.has(m[1])) called.add(m[1]); };
  for (const m of tpl.matchAll(/\$\{([\s\S]*?)\}/g)) grab(m[1]);
  for (const m of tpl.matchAll(/on\w+="([^"]*)"/g)) grab(m[1]);
  for (const m of tpl.matchAll(/on\w+='([^']*)'/g)) grab(m[1]);
  const missing = [...called].filter((n) => !defined.has(n));
  t(label + ` G funciones invocadas desde la landing, todas definidas (${called.size - missing.length}/${called.size})`, missing.length === 0);
  if (missing.length) console.log('   faltan: ' + missing.join(', '));
  return { called: called.size, missing: missing.length };
}

// H · censo del diff base→release: exactamente los archivos del lote.
function census(base, rel) {
  const skip = (p) => p.includes('node_modules') || p.includes('/data/') || p.endsWith('/data');
  const walk = (r, baseDir, acc) => {
    for (const e of fs.readdirSync(baseDir, { withFileTypes: true })) {
      const full = path.join(baseDir, e.name);
      const relP = path.relative(r, full);
      if (skip(relP)) continue;
      if (e.isDirectory()) walk(r, full, acc);
      else acc.set(relP, md5(r, relP));
    }
    return acc;
  };
  const a = walk(base, base, new Map());
  const b = walk(rel, rel, new Map());
  const diff = [];
  for (const [k, v] of b) if (!a.has(k)) diff.push('+' + k); else if (a.get(k) !== v) diff.push('~' + k);
  for (const k of a.keys()) if (!b.has(k)) diff.push('-' + k);
  const expected = ['~server.js', '~public/app.js', '~public/index.html', '~public/en/index.html',
    '+fonts/PlayfairDisplay.ttf', '+test-lote-web-clasica-editorial.js'];
  t('H censo: el diff base→release es exactamente el lote (' + diff.sort().join(' · ') + ')',
    JSON.stringify(diff.sort()) === JSON.stringify(expected.sort()));
}

function get(port, p) {
  return new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      const chunks = [];
      res.on('data', (c) => { chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), headers: res.headers }));
    }).on('error', () => resolve({ status: 0, body: Buffer.alloc(0) }));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function bootChecks(r, label) {
  const port = 34900 + Math.floor(Math.random() * 400);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-wce-'));
  const srv = spawn('node', ['server.js'], {
    cwd: r,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, NODE_ENV: 'test' },
    stdio: 'ignore',
  });
  try {
    let version = null;
    for (let i = 0; i < 40 && !version; i++) {
      const res = await get(port, '/api/version');
      if (res.status === 200) { try { version = JSON.parse(res.body.toString()); } catch (e) {} }
      if (!version) await sleep(500);
    }
    t(label + ' K1 boot /api/version v1526', !!version && version.build === '20261105-v1526');
    const home = await get(port, '/');
    t(label + ' K2 GET / index con ?v=1093', home.status === 200 && home.body.toString().includes('/app.js?v=1093'));
    const enRes = await get(port, '/en/');
    const enBody = enRes.body.toString();
    t(label + ' K3 GET /en/ home clásica con .wc-home + firma + Full Pack', enRes.status === 200 && enBody.includes('class="wc-home"') && enBody.includes('wc-logo-svg') && enBody.includes('id="full-pack"'));
    const font = await get(port, '/fonts/PlayfairDisplay.ttf');
    const kitSize = fs.statSync(path.join(r, 'fonts/PlayfairDisplay.ttf')).size;
    t(label + ' K4 /fonts/PlayfairDisplay.ttf servida (tamaño exacto)', font.status === 200 && font.body.length === kitSize);
    const bundle = await get(port, '/app.js?v=1093');
    const bTxt = bundle.body.toString();
    t(label + ' K5 bundle con la home clásica restaurada', bundle.status === 200 && bTxt.includes('WEB-DISEÑO') && bTxt.includes('id="full-pack"') && bTxt.includes('<div class="wc-home">'));
    const fav = await get(port, '/favicon.ico');
    t(label + ' K6 /favicon.ico del kit servido', fav.status === 200 && fav.body.length === fs.statSync(path.join(r, 'public/favicon.ico')).size);
  } finally {
    srv.kill('SIGKILL');
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

(async () => {
  const rel = suite(root, 'REL', true);
  audit(rel.app, rel.tpl, 'REL');
  if (baseRoot) {
    suite(baseRoot, 'BASE', false);
    census(baseRoot, root);
    // fuera de landingView, app.js solo cambia el sello; server.js solo el BUILD
    const appB = read(baseRoot, 'public/app.js');
    const segB = landingSeg(appB); const segR = landingSeg(rel.app);
    const fuera = (app, seg) => app.replace(seg, '«LANDING»');
    t('H2 app.js fuera de landingView = base (salvo sello)', fuera(rel.app, segR).replaceAll('20261105-v1526', '20261105-v1524') === fuera(appB, segB));
    t('H3 server.js = base (salvo BUILD)', read(root, 'server.js').replace('20261105-v1526', '20261105-v1524') === read(baseRoot, 'server.js'));
    t('H4 index.html = base (salvo ?v=)', read(root, 'public/index.html').replace('/app.js?v=1093', '/app.js?v=1091') === read(baseRoot, 'public/index.html'));
  }
  if (refRoot) {
    const refApp = read(refRoot, 'public/app.js');
    const refTpl = templateOf(landingSeg(refApp));
    t('I1 template ES restaurado == v1520 byte a byte (deshechos los 2 cambios)', undoEs(rel.tpl) === refTpl);
    t('I2 EN restaurada == v1520 byte a byte (deshechos los cambios)', undoEn(rel.en) === read(refRoot, 'public/en/index.html'));
    t('I3 styles.css idéntico al de v1520 (no se tocó)', md5(root, 'public/styles.css') === md5(refRoot, 'public/styles.css'));
  }
  await bootChecks(root, 'REL');
  console.log(`\nWEB-CLASICA-EDITORIAL: ${ok} ok · ${bad} mal`);
  process.exit(bad ? 1 : 0);
})();
