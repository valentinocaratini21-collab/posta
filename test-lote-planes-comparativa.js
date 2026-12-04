// test-lote-planes-comparativa.js — LOTE PLANES-COMPARATIVA
// (v1527 provisorio): dos agregados del dueño sobre el website clásico
// vivo (v1526, 2026-12-04 13:19): (1) «los dos precios uno al lado del
// otro, haciendo la comparativa» — la sección #planes pasa a mostrar las
// DOS tarjetas (Plan Posteos / Plan Full Pack) una al lado de la otra,
// como comparativa, con los precios principales a la misma altura y las
// listas de inclusiones en filas comparables; las tarjetas alternativas
// (un community manager / hacerlo vos) bajan a una fila secundaria con
// su contenido intacto; la tarjeta del Full Pack sigue al selector de
// país como la de Posteos; (2) «explicar mejor el Full Pack, solo en el
// paquete» — la sección #full-pack (y solo ahí) suma el camino paso a
// paso (sesión de fotos → posteos diarios con ese material → publicidad
// gestionada con la pauta aparte a Meta → página web → reporte mensual)
// y la línea de qué le toca al cliente (casi nada), adaptado del camino
// construido para el lote v1525, sin tecnicismos y con la frase de venta
// aprobada que la sección ya tenía. AGREGADO (13:21): la imagen de vista
// previa al compartir el link (og:image/twitter:image) se regenera con
// la tipografía Playfair — firma editorial «Posty.» del kit, titular y
// líneas de apoyo en la serif — conservando composición, colores y el
// mockup de la tarjeta actual: ES og-cover-v3.jpg · EN og-cover-en-v4.jpg,
// con las meta tags de ambos index actualizadas (cache-buster por nombre).
// Nada más cambia: el resto de la home queda byte a byte como está viva.
// Uso: node test-lote-planes-comparativa.js [root] [baseRoot]
//   root     = árbol a verificar (default: __dirname)
//   baseRoot = árbol base v1526 (control + censo del diff)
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
function jpegSize(buf) {
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let off = 2;
  while (off < buf.length - 9) {
    if (buf[off] !== 0xFF) { off++; continue; }
    const m = buf[off + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { h: buf.readUInt16BE(off + 5), w: buf.readUInt16BE(off + 7) };
    }
    off += 2 + buf.readUInt16BE(off + 2);
  }
  return null;
}
function defs(app) {
  const s = new Set();
  const re = /(?:^|[\n};])\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:^|[\n};])\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
  let m; while ((m = re.exec(app))) s.add(m[1] || m[2]);
  return s;
}

function lotChecks(r, label) {
  const app = read(r, 'public/app.js');
  const seg = landingSeg(app);
  const idx = read(r, 'public/index.html');
  const en = read(r, 'public/en/index.html');
  const srv = read(r, 'server.js');
  // Sellos y paridad
  t(label + ' BUILD_ID v1527', srv.includes("const BUILD_ID = '20261105-v1527';"));
  t(label + ' PZ_BUILD v1527 en paridad', app.includes("const PZ_BUILD = '20261105-v1527';"));
  t(label + ' index ES pide app.js?v=1094', idx.includes('/app.js?v=1094'));
  t(label + ' styles?v= intacto en ambos index', idx.includes('/styles.css?v=20261490') && en.includes('/styles.css?v=20261490'));
  // (1) Comparativa de planes ES
  t(label + ' ES: grilla pc2 presente', seg.includes('class="pc2-grid"'));
  t(label + ' ES: tarjeta Full Pack en la comparativa', seg.includes('data-plan-card="fullpack"') && seg.includes('<h3>Plan Full Pack</h3>'));
  t(label + ' ES: precios FP por país (AR$ y US$)', seg.includes('AR$ 1.500.000') && seg.includes('US$ 920') && seg.includes('AR$ 1.800.000') && seg.includes('US$ 1.100'));
  t(label + ' ES: filas comparables FP', ['Todo lo del Plan Posteos, incluido', 'Sesión de fotos mensual en tu negocio', 'Publicidad gestionada en Instagram y Facebook', 'Tu página web, armada y mantenida', 'Reporte mensual de todo tu marketing'].every(x => seg.includes(x)));
  t(label + ' ES: CTA FP a la prueba', seg.includes('Empezá con tu semana gratis'));
  t(label + ' ES: switchPlansCountry actualiza la tarjeta FP', app.includes("getElementById('fpPriceMain')") && app.includes("getElementById('fpSetupLine')"));
  t(label + ' ES: tarjetas alternativas intactas en fila secundaria', seg.includes('class="pc2-otros"') && seg.includes('Un community manager') && seg.includes('Hacerlo vos'));
  t(label + ' ES: la escena vieja de 3 columnas salió', !seg.includes('cmp-scene'));
  t(label + ' ES: titular de un solo plan salió', !seg.includes('Precio único y claro') && !seg.includes('Un solo plan · todo incluido'));
  t(label + ' ES: anclas #planes y #prueba intactas', seg.includes('id="planes"') && seg.includes('id="prueba"'));
  // (2) Full Pack explicado, solo en su sección (ES)
  const iFP = seg.indexOf('id="full-pack"'), iSteps = seg.indexOf('fpx-pasos'), iPrueba = seg.indexOf('id="prueba"');
  t(label + ' ES: pasos del Full Pack presentes', seg.includes('Cómo es el camino con el Full Pack') && iSteps > -1);
  t(label + ' ES: los 5 pasos están', ['Vamos a tu negocio.', 'Posty postea todos los días.', 'Cuidamos tu publicidad.', 'Te hacemos tu página web.', 'Te llega el reporte del mes.'].every(x => seg.includes(x)));
  t(label + ' ES: qué te toca a vos (casi nada)', seg.includes('¿Y a vos qué te toca?') && seg.includes('Casi nada: abrirnos la puerta el día de las fotos'));
  t(label + ' ES: la pauta va aparte a Meta, en los pasos', seg.includes('La pauta la pagás vos directo a Meta, aparte.'));
  t(label + ' ES: pasos SOLO dentro de #full-pack', iFP > -1 && iSteps > iFP && iSteps < iPrueba && count(seg, 'fpx-pasos') >= 2 && seg.indexOf('fpx-pasos') > iFP);
  t(label + ' ES: frase de venta aprobada sigue en la sección', seg.includes('Nosotros te hacemos todo el marketing de tu negocio'));
  // EN espejo
  t(label + ' EN: grilla pc2 presente', en.includes('class="pc2-grid"'));
  t(label + ' EN: tarjeta Full Pack en la comparativa', en.includes('data-plan-card="fullpack"') && en.includes('<h3>Full Pack</h3>') && en.includes('id="fpPriceMain">US$ 920'));
  t(label + ' EN: filas comparables FP', ['Everything in the Posty plan, included', 'Monthly photo session at your business', 'Ads managed on Instagram and Facebook', 'Your website, built and maintained', 'A monthly report on all your marketing'].every(x => en.includes(x)));
  t(label + ' EN: pzApplyEN actualiza la tarjeta FP', en.includes("getElementById('fpPriceMain')") && en.includes("'+ one-time setup US$ 1,100'"));
  t(label + ' EN: tarjetas alternativas intactas en fila secundaria', en.includes('class="pc2-otros"') && en.includes('A community manager') && en.includes('Doing it yourself'));
  t(label + ' EN: la escena vieja de 3 columnas salió', !en.includes('cmp-scene'));
  t(label + ' EN: titular de un solo plan salió', !en.includes('One clear price.') && !en.includes('One plan · everything included'));
  const eFP = en.indexOf('id="full-pack"'), eSteps = en.indexOf('fpx-pasos'), ePrueba = en.indexOf('id="prueba"');
  t(label + ' EN: pasos del Full Pack presentes y solo en su sección', en.includes('How the Full Pack works, step by step') && eSteps > eFP && eSteps < ePrueba && en.indexOf('fpx-pasos') > eFP);
  t(label + ' EN: qué te toca a vos (casi nada)', en.includes("And what's on you?") && en.includes('Almost nothing: open the door on photo day'));
  t(label + ' EN: anclas #planes y #prueba intactas', en.includes('id="planes"') && en.includes('id="prueba"'));
  // Agregado og:image
  t(label + ' ES index: og:image/twitter:image a og-cover-v3.jpg', count(idx, 'og-cover-v3.jpg') === 2 && !idx.includes('og-cover-v2.jpg'));
  t(label + ' EN index: og:image/twitter:image a og-cover-en-v4.jpg', count(en, 'og-cover-en-v4.jpg') === 2 && !en.includes('og-cover-en-v3.jpg'));
  for (const f of ['public/og-cover-v3.jpg', 'public/og-cover-en-v4.jpg']) {
    const buf = fs.readFileSync(path.join(r, f));
    const sz = jpegSize(buf);
    t(label + ' ' + f + ' existe y es JPEG 1200x630', !!sz && sz.w === 1200 && sz.h === 630);
  }
  // POSTY SOLO en las superficies del lote
  const otros = /(gesty|venty|bambooty|offity)/i;
  t(label + ' POSTY SOLO: landing ES en 0', !otros.test(seg));
  t(label + ' POSTY SOLO: home EN en 0', !otros.test(en));
  return { app, seg, en };
}

async function bootChecks(r, label) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-pc-boot-'));
  const PORT = 34995;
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
    t(label + ' boot: /api/version v1527', !!ver && ver.build === '20261105-v1527');
    const home = await get('/');
    t(label + ' boot: home ES sirve ?v=1094 y og v3', home.status === 200 && home.body.toString().includes('/app.js?v=1094') && home.body.toString().includes('og-cover-v3.jpg'));
    const bundle = await get('/app.js?v=1094');
    t(label + ' boot: bundle con la comparativa', bundle.status === 200 && bundle.body.toString().includes('pc2-grid') && bundle.body.toString().includes('Cómo es el camino con el Full Pack'));
    const enp = await get('/en/');
    t(label + ' boot: home EN con comparativa y og v4', enp.status === 200 && enp.body.toString().includes('pc2-grid') && enp.body.toString().includes('og-cover-en-v4.jpg'));
    for (const f of ['og-cover-v3.jpg', 'og-cover-en-v4.jpg']) {
      const img = await get('/' + f);
      const fileBytes = fs.readFileSync(path.join(r, 'public', f));
      t(label + ' boot: /' + f + ' servida byte-idéntica', img.status === 200 && img.body.equals(fileBytes));
    }
  } finally {
    srv.kill('SIGTERM');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

(async () => {
  const rel = lotChecks(root, '[release]');
  if (baseRoot) {
    // Control: la base reprueba los chequeos del lote
    const bApp = read(baseRoot, 'public/app.js');
    const bSeg = landingSeg(bApp);
    const bEn = read(baseRoot, 'public/en/index.html');
    const bIdx = read(baseRoot, 'public/index.html');
    t('[control] la base NO tiene la comparativa', !bSeg.includes('pc2-grid') && !bEn.includes('pc2-grid'));
    t('[control] la base NO tiene los pasos FP', !bSeg.includes('fpx-pasos') && !bEn.includes('fpx-pasos'));
    t('[control] la base sigue con la escena vieja', bSeg.includes('cmp-scene') && bEn.includes('cmp-scene'));
    t('[control] la base apunta a las og viejas', bIdx.includes('og-cover-v2.jpg') && bEn.includes('og-cover-en-v3.jpg'));
    t('[control] las og nuevas difieren de las viejas',
      md5(root, 'public/og-cover-v3.jpg') !== md5(baseRoot, 'public/og-cover-v2.jpg') &&
      md5(root, 'public/og-cover-en-v4.jpg') !== md5(baseRoot, 'public/og-cover-en-v3.jpg'));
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
    const esperado = ['+public/og-cover-en-v4.jpg', '+public/og-cover-v3.jpg', '+test-lote-planes-comparativa.js', '~public/app.js', '~public/en/index.html', '~public/index.html', '~server.js'].sort();
    t('[censo] diff base→release = exactamente el lote (7 archivos)', JSON.stringify(diff.sort()) === JSON.stringify(esperado));
    if (JSON.stringify(diff.sort()) !== JSON.stringify(esperado)) console.log('  diff real:', diff.sort().join(' · '));
  }
  await bootChecks(root, '[release]');
  console.log(`\nRESULTADO: ${ok} ok · ${bad} mal`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
