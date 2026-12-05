// test-lote-web-fullpack-antes.js — LOTE WEB-FULLPACK-ANTES (v1530
// provisorio): reordenamiento de la home viva (v1529, 2026-12-05).
// Orden directa del dueño: «dale, movelo» — la sección del Full Pack
// (#full-pack: el problema, qué incluye y el cupo de 10 negocios en
// Capital Federal) pasa a estar ANTES de la sección de precios
// (#planes, la comparativa de los dos planes), para que el visitante
// entienda el valor antes de ver el número. El cambio es SOLO el
// orden: el contenido de ambos bloques queda byte a byte como está
// vivo (la comparativa intacta: precios, sello de cupo en la tarjeta
// Full Pack, filas), las anclas #planes/#full-pack siguen llegando a
// su sección (los enlaces son por id, independientes del orden) y no
// hay ninguna frase de transición que asuma el orden viejo (verificado
// por lectura de ambos bloques: ningún «acá arriba»/«como viste»).
// Uso: node test-lote-web-fullpack-antes.js [root] [baseRoot]
//   root     = árbol a verificar (default: __dirname)
//   baseRoot = árbol base v1529 (control + censo del diff)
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
const readBuf = (r, p) => fs.readFileSync(path.join(r, p));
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
function defs(app) {
  const s = new Set();
  const re = /(?:^|[\n};])\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:^|[\n};])\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
  let m; while ((m = re.exec(app))) s.add(m[1] || m[2]);
  return s;
}

// Intercambio de bloques a nivel bytes: devuelve el buffer con el
// bloque #full-pack ubicado antes que el bloque #planes, o null si
// los marcadores no aparecen exactamente una vez o el orden de
// partida no es planes → full-pack → prueba.
const M_PLANES = '  <div class="section" id="planes">';
const M_FP = '  <div class="section" id="full-pack"';
const M_PRUEBA = '  <div class="section lp-week-sec" id="prueba">';
function swapBlocks(buf) {
  const lines = buf.toString('latin1').split('\n');
  const find = (m) => {
    const hits = [];
    lines.forEach((ln, i) => { if (ln.startsWith(m)) hits.push(i); });
    return hits.length === 1 ? hits[0] : -1;
  };
  const ip = find(M_PLANES), ifp = find(M_FP), ipr = find(M_PRUEBA);
  if (ip < 0 || ifp < 0 || ipr < 0 || !(ip < ifp && ifp < ipr)) return null;
  const A = lines.slice(ip, ifp), B = lines.slice(ifp, ipr);
  const out = lines.slice(0, ip).concat(B, A, lines.slice(ipr));
  return { buf: Buffer.from(out.join('\n'), 'latin1'), blockPlanes: A.join('\n'), blockFP: B.join('\n') };
}
function extractBlock(text, startMarker, endMarkers) {
  const i = text.indexOf(startMarker);
  if (i < 0) return '';
  let j = text.length;
  for (const m of endMarkers) { const k = text.indexOf(m, i + startMarker.length); if (k > -1 && k < j) j = k; }
  return text.slice(i, j);
}

const LINE_ES = 'Solo para 10 negocios · Solo en Capital Federal, Buenos Aires';
const LINE_EN = 'Only 10 businesses · Buenos Aires (Capital Federal) only';
const NEXT_SECTIONS = ['  <div class="section" id="planes">', '  <div class="section" id="full-pack"', '  <div class="section lp-week-sec" id="prueba">', '  <div class="section wd-reveal" id="faq"'];

function orderChecks(segOrText, label) {
  const iFP = segOrText.indexOf('id="full-pack"');
  const iPl = segOrText.indexOf('id="planes"');
  const iPr = segOrText.indexOf('id="prueba"');
  t(label + ' orden nuevo: #full-pack antes que #planes, #planes antes que #prueba', iFP > -1 && iPl > iFP && iPr > iPl);
  t(label + ' cada sección existe exactamente una vez', count(segOrText, 'id="full-pack"') === 1 && count(segOrText, 'id="planes"') === 1 && count(segOrText, 'id="prueba"') === 1);
}

function lotChecks(r, label) {
  const app = read(r, 'public/app.js');
  const seg = landingSeg(app);
  const idx = read(r, 'public/index.html');
  const en = read(r, 'public/en/index.html');
  const srv = read(r, 'server.js');
  // Sellos y paridad
  t(label + ' BUILD_ID v1530', srv.includes("const BUILD_ID = '20261105-v1530';"));
  t(label + ' PZ_BUILD v1530 en paridad', app.includes("const PZ_BUILD = '20261105-v1530';"));
  t(label + ' index ES pide app.js?v=1097', idx.includes('/app.js?v=1097'));
  t(label + ' styles?v= intacto en ambos index', idx.includes('/styles.css?v=20261490') && en.includes('/styles.css?v=20261490'));
  // Orden nuevo en ambas landings
  orderChecks(seg, label + ' ES:');
  orderChecks(en, label + ' EN:');
  // El contenido de las superficies del Full Pack no cambió de texto
  t(label + ' ES: la línea de cupo sigue exactamente 2 veces (tarjeta y sección)', count(seg, LINE_ES) === 2);
  t(label + ' EN: la línea de cupo sigue exactamente 2 veces (tarjeta y sección)', count(en, LINE_EN) === 2);
  t(label + ' ES: el sello sigue dentro de la tarjeta FP de #planes', extractBlock(seg, M_PLANES, NEXT_SECTIONS).includes('pc2-cupo'));
  t(label + ' EN: el sello sigue dentro de la tarjeta FP de #planes', extractBlock(en, M_PLANES, NEXT_SECTIONS).includes('pc2-cupo'));
  t(label + ' ES: el bloque destacado sigue dentro de #full-pack', extractBlock(seg, M_FP, NEXT_SECTIONS).includes('fpx-cupo'));
  t(label + ' EN: el bloque destacado sigue dentro de #full-pack', extractBlock(en, M_FP, NEXT_SECTIONS).includes('fpx-cupo'));
  // Anclas y navegación: los enlaces por id siguen presentes
  t(label + ' ES: nav enlaza a #planes', seg.includes('href="#planes"'));
  t(label + ' EN: nav enlaza a #planes', en.includes('href="#planes"'));
  // POSTY SOLO en las superficies del lote
  const otros = /(gesty|venty|bambooty|offity)/i;
  t(label + ' POSTY SOLO: landing ES en 0', !otros.test(seg));
  t(label + ' POSTY SOLO: home EN en 0', !otros.test(en));
  return { app, seg, en };
}

async function bootChecks(r, label) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-wfa-boot-'));
  const PORT = 35011;
  const srv = spawn('node', ['server.js'], { cwd: r, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, NODE_ENV: 'test' }, stdio: 'ignore' });
  const get = (p) => new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', () => resolve({ status: 0, body: Buffer.alloc(0) }));
  });
  try {
    let ver = null;
    for (let i = 0; i < 40 && !ver; i++) {
      const res = await get('/api/version');
      if (res.status === 200) { try { ver = JSON.parse(res.body.toString()); } catch (e) {} }
      if (!ver) await new Promise((res) => setTimeout(res, 500));
    }
    t(label + ' boot: /api/version v1530', !!ver && ver.build === '20261105-v1530');
    const home = await get('/');
    t(label + ' boot: home ES sirve ?v=1097', home.status === 200 && home.body.toString().includes('/app.js?v=1097'));
    const bundle = await get('/app.js?v=1097');
    const bSeg = landingSeg(bundle.body.toString());
    t(label + ' boot: bundle servido con el orden nuevo (ES)', bundle.status === 200 && bSeg.indexOf('id="full-pack"') > -1 && bSeg.indexOf('id="full-pack"') < bSeg.indexOf('id="planes"'));
    const enp = await get('/en/');
    const e = enp.body.toString();
    t(label + ' boot: home EN servida con el orden nuevo', enp.status === 200 && e.indexOf('id="full-pack"') > -1 && e.indexOf('id="full-pack"') < e.indexOf('id="planes"'));
  } finally {
    srv.kill('SIGTERM');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

(async () => {
  const rel = lotChecks(root, '[release]');
  if (baseRoot) {
    const bApp = read(baseRoot, 'public/app.js');
    const bSeg = landingSeg(bApp);
    const bEn = read(baseRoot, 'public/en/index.html');
    // CONTROL: la base tiene el orden viejo y reprueba el orden nuevo
    t('[control] la base tiene el orden viejo (#planes antes que #full-pack)', bSeg.indexOf('id="planes"') > -1 && bSeg.indexOf('id="planes"') < bSeg.indexOf('id="full-pack"') && bEn.indexOf('id="planes"') < bEn.indexOf('id="full-pack"'));
    t('[control] la base sigue en v1529 / ?v=1096', read(baseRoot, 'server.js').includes("const BUILD_ID = '20261105-v1529';") && read(baseRoot, 'public/index.html').includes('/app.js?v=1096'));
    t('[control] styles.css intacto (md5 = base)', md5(root, 'public/styles.css') === md5(baseRoot, 'public/styles.css'));
    // ORO: el release es EXACTAMENTE la base con los bloques
    // intercambiados (+ sellos). Nada más se movió ni cambió.
    const swApp = swapBlocks(readBuf(baseRoot, 'public/app.js'));
    t('[oro] el intercambio sobre la base es aplicable (ES)', !!swApp);
    if (swApp) {
      const esperado = Buffer.from(swApp.buf.toString('latin1').replace("const PZ_BUILD = '20261105-v1529';", "const PZ_BUILD = '20261105-v1530';"), 'latin1');
      t('[oro] app.js del release = base intercambiada + sello PZ_BUILD, byte a byte', esperado.equals(readBuf(root, 'public/app.js')));
      const relSegTxt = landingSeg(rel.app);
      t('[oro] bloque #planes byte-idéntico al vivo (ES)', extractBlock(relSegTxt, M_PLANES, NEXT_SECTIONS) === extractBlock(bSeg, M_PLANES, NEXT_SECTIONS));
      t('[oro] bloque #full-pack byte-idéntico al vivo (ES)', extractBlock(relSegTxt, M_FP, NEXT_SECTIONS) === extractBlock(bSeg, M_FP, NEXT_SECTIONS));
    }
    const swEn = swapBlocks(readBuf(baseRoot, 'public/en/index.html'));
    t('[oro] el intercambio sobre la base es aplicable (EN)', !!swEn);
    if (swEn) {
      t('[oro] en/index.html del release = base intercambiada, byte a byte', swEn.buf.equals(readBuf(root, 'public/en/index.html')));
      t('[oro] bloque #planes byte-idéntico al vivo (EN)', extractBlock(rel.en, M_PLANES, NEXT_SECTIONS) === extractBlock(bEn, M_PLANES, NEXT_SECTIONS));
      t('[oro] bloque #full-pack byte-idéntico al vivo (EN)', extractBlock(rel.en, M_FP, NEXT_SECTIONS) === extractBlock(bEn, M_FP, NEXT_SECTIONS));
    }
    // Funciones auditadas: el set de definiciones es idéntico al de la base
    const dRel = defs(rel.app), dBase = defs(bApp);
    const soloRel = [...dRel].filter((x) => !dBase.has(x));
    const soloBase = [...dBase].filter((x) => !dRel.has(x));
    t('[auditoría] set de definiciones idéntico a la base (' + dRel.size + ')', soloRel.length === 0 && soloBase.length === 0);
    const invocadas = ['lpAdsHTML', 'lpAtiendeHTML', 'lpCrecimientoHTML', 'lpIdeasHTML', 'lpSemanaHTML', 'lpSubirHTML', 'lpVozHTML', 'lpGoTrial', 'lpNoWeb', 'lpWeekClose', 'lpWeekNav', 'cleanIgHandle', 'switchPlansCountry', 'toggleMobileMenu', 'vdAns', 'pzRefBandHTML'];
    t('[auditoría] funciones invocadas desde la landing definidas: ' + invocadas.filter((f) => dRel.has(f)).length + '/' + invocadas.length, invocadas.every((f) => dRel.has(f)));
    // Censo: el diff base→release es exactamente el lote
    const walk = (rr) => {
      const out = new Map();
      const rec = (d, pre) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          if (e.name === 'node_modules' || e.name === '.git') continue;
          const rel2 = pre ? pre + '/' + e.name : e.name;
          if (e.isDirectory()) rec(path.join(d, e.name), rel2);
          else out.set(rel2, md5(rr, rel2));
        }
      };
      rec(rr, '');
      return out;
    };
    const wB = walk(baseRoot), wR = walk(root);
    const diff = [];
    for (const [k, v] of wR) { if (!wB.has(k)) diff.push('+' + k); else if (wB.get(k) !== v) diff.push('~' + k); }
    for (const k of wB.keys()) if (!wR.has(k)) diff.push('-' + k);
    const esperado = ['+test-lote-web-fullpack-antes.js', '~public/app.js', '~public/en/index.html', '~public/index.html', '~server.js'].sort();
    t('[censo] diff base→release = exactamente el lote (' + diff.sort().join(', ') + ')', JSON.stringify(diff.sort()) === JSON.stringify(esperado));
  }
  await bootChecks(root, '[release]');
  console.log(ok + ' ok · ' + bad + ' mal');
  process.exit(bad ? 1 : 0);
})();
