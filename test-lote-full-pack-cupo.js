// test-lote-full-pack-cupo.js — LOTE FULL-PACK-CUPO (v1529 provisorio):
// agregado del dueño sobre el website vivo (v1527, 2026-12-04 15:06):
// «Quiero que aclares más que el Full Pack es solamente para diez
// negocios, en Capital Federal de Buenos Aires». Una aclaración CLARA y
// visible del cupo y la zona, SOLO dentro de las superficies del Full
// Pack: (a) un sello amarillo bajo el CTA de su tarjeta en #planes
// (junto a la llamada, sin tocar la alineación de precios de la
// comparativa) y (b) un bloque destacado amarillo en el encabezado de
// su sección #full-pack, con la línea y su porqué en lenguaje del
// cliente (es un servicio con personas: las fotos se hacen en el
// negocio). ES: «Solo para 10 negocios · Solo en Capital Federal,
// Buenos Aires» · EN: «Only 10 businesses · Buenos Aires (Capital
// Federal) only». Nada más cambia: el resto de la home queda byte a
// byte como está viva (la nota chica preexistente al pie de la sección
// queda intacta).
// Uso: node test-lote-full-pack-cupo.js [root] [baseRoot]
//   root     = árbol a verificar (default: __dirname)
//   baseRoot = árbol base v1527 (control + censo del diff)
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
function defs(app) {
  const s = new Set();
  const re = /(?:^|[\n};])\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:^|[\n};])\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
  let m; while ((m = re.exec(app))) s.add(m[1] || m[2]);
  return s;
}

const LINE_ES = 'Solo para 10 negocios · Solo en Capital Federal, Buenos Aires';
const LINE_EN = 'Only 10 businesses · Buenos Aires (Capital Federal) only';

function lotChecks(r, label) {
  const app = read(r, 'public/app.js');
  const seg = landingSeg(app);
  const idx = read(r, 'public/index.html');
  const en = read(r, 'public/en/index.html');
  const srv = read(r, 'server.js');
  // Sellos y paridad
  t(label + ' BUILD_ID v1529', srv.includes("const BUILD_ID = '20261105-v1529';"));
  t(label + ' PZ_BUILD v1529 en paridad', app.includes("const PZ_BUILD = '20261105-v1529';"));
  t(label + ' index ES pide app.js?v=1096', idx.includes('/app.js?v=1096'));
  t(label + ' styles?v= intacto en ambos index', idx.includes('/styles.css?v=20261490') && en.includes('/styles.css?v=20261490'));
  // (a) Tarjeta del Full Pack en #planes — ES
  const iCardES = seg.indexOf('data-plan-card="fullpack"');
  const iCupoCardES = seg.indexOf('<p class="pc2-cupo">' + LINE_ES + '</p>');
  const iOtrosES = seg.indexOf('class="pc2-otros"');
  const iCtaES = seg.indexOf('Empezá con tu semana gratis</a>');
  t(label + ' ES: sello de cupo en la tarjeta FP, tras su CTA', iCardES > -1 && iCupoCardES > iCardES && iCupoCardES > iCtaES && iCupoCardES < iOtrosES);
  t(label + ' ES: estilo .pc2-cupo definido (sello amarillo)', seg.includes('.pc2-cupo{display:block;text-align:center;background:var(--yl)'));
  // (b) Sección #full-pack — ES
  const iFPES = seg.indexOf('id="full-pack"'), iPruebaES = seg.indexOf('id="prueba"');
  const iCupoSecES = seg.indexOf('<div class="fpx-cupo">');
  t(label + ' ES: bloque destacado de cupo dentro de #full-pack', iFPES > -1 && iCupoSecES > iFPES && iCupoSecES < iPruebaES);
  t(label + ' ES: la línea exacta está en tarjeta y sección (2)', count(seg, LINE_ES) === 2);
  t(label + ' ES: el porqué, en lenguaje del cliente', seg.includes('Es un servicio con personas: vamos a tu negocio a hacer las fotos.'));
  t(label + ' ES: estilo .fpx-cupo definido (bloque amarillo)', seg.includes('.fpx-cupo{background:var(--yl)'));
  t(label + ' ES: la línea NO aparece en la tarjeta Posteos', seg.indexOf(LINE_ES) > iCardES);
  t(label + ' ES: anclas #planes, #full-pack y #prueba intactas', seg.includes('id="planes"') && iFPES > -1 && iPruebaES > -1);
  t(label + ' ES: la nota chica preexistente de la sección queda intacta', seg.includes('El servicio se hace en persona: solo tomamos 10 negocios en CABA.'));
  // EN espejo
  const iCardEN = en.indexOf('data-plan-card="fullpack"');
  const iCupoCardEN = en.indexOf('<p class="pc2-cupo">' + LINE_EN + '</p>');
  const iOtrosEN = en.indexOf('class="pc2-otros"');
  const iCtaEN = en.indexOf('Start with your free week</a>');
  t(label + ' EN: sello de cupo en la tarjeta FP, tras su CTA', iCardEN > -1 && iCupoCardEN > iCardEN && iCupoCardEN > iCtaEN && iCupoCardEN < iOtrosEN);
  t(label + ' EN: estilo .pc2-cupo definido', en.includes('.pc2-cupo{display:block;text-align:center;background:var(--yl)'));
  const iFPEN = en.indexOf('id="full-pack"'), iPruebaEN = en.indexOf('id="prueba"');
  const iCupoSecEN = en.indexOf('<div class="fpx-cupo">');
  t(label + ' EN: bloque destacado de cupo dentro de #full-pack', iFPEN > -1 && iCupoSecEN > iFPEN && iCupoSecEN < iPruebaEN);
  t(label + ' EN: la línea exacta está en tarjeta y sección (2)', count(en, LINE_EN) === 2);
  t(label + ' EN: el porqué, en lenguaje del cliente', en.includes("It's a service done by people: we come to your business to take the photos."));
  t(label + ' EN: la línea NO aparece en la tarjeta Posteos', en.indexOf(LINE_EN) > iCardEN);
  t(label + ' EN: anclas #planes, #full-pack y #prueba intactas', en.includes('id="planes"') && iFPEN > -1 && iPruebaEN > -1);
  // POSTY SOLO en las superficies del lote
  const otros = /(gesty|venty|bambooty|offity)/i;
  t(label + ' POSTY SOLO: landing ES en 0', !otros.test(seg));
  t(label + ' POSTY SOLO: home EN en 0', !otros.test(en));
  return { app, seg, en };
}

async function bootChecks(r, label) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-fpc-boot-'));
  const PORT = 34993;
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
    t(label + ' boot: /api/version v1529', !!ver && ver.build === '20261105-v1529');
    const home = await get('/');
    t(label + ' boot: home ES sirve ?v=1096', home.status === 200 && home.body.toString().includes('/app.js?v=1096'));
    const bundle = await get('/app.js?v=1096');
    const b = bundle.body.toString();
    t(label + ' boot: bundle con el cupo (tarjeta y sección ES)', bundle.status === 200 && b.includes('pc2-cupo') && b.includes('fpx-cupo') && count(b, LINE_ES) === 2);
    const enp = await get('/en/');
    const e = enp.body.toString();
    t(label + ' boot: home EN con el cupo (tarjeta y sección)', enp.status === 200 && e.includes('pc2-cupo') && e.includes('fpx-cupo') && count(e, LINE_EN) === 2);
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
    t('[control] la base NO tiene el sello ni el bloque de cupo', !bSeg.includes('pc2-cupo') && !bSeg.includes('fpx-cupo') && !bEn.includes('pc2-cupo') && !bEn.includes('fpx-cupo'));
    t('[control] la base NO tiene la línea de cupo', !bSeg.includes(LINE_ES) && !bEn.includes(LINE_EN));
    t('[control] la base sigue en v1527', read(baseRoot, 'server.js').includes("const BUILD_ID = '20261105-v1527';"));
    t('[control] styles.css intacto (md5 = base)', md5(root, 'public/styles.css') === md5(baseRoot, 'public/styles.css'));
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
    const esperado = ['+test-lote-full-pack-cupo.js', '~public/app.js', '~public/en/index.html', '~public/index.html', '~server.js'].sort();
    t('[censo] diff base→release = exactamente el lote (' + diff.sort().join(', ') + ')', JSON.stringify(diff.sort()) === JSON.stringify(esperado));
  }
  await bootChecks(root, '[release]');
  console.log(ok + ' ok · ' + bad + ' mal');
  process.exit(bad ? 1 : 0);
})();
