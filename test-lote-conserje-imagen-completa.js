#!/usr/bin/env node
/* LOTE CONSERJE-IMAGEN-COMPLETA-Y-SIMPLE v1455 (pedido de Valentino,
   chat Posty, 30/11 21:40 ART: «quiero mejorar aún más este
   conserje, que sea aún más simple y también cuando veo los posteos
   en cada negocio que me aparezca la imagen completa. Porque no se
   puede ver la imagen completa ¿Se entiende?»).
   SPEC:
   PARTE 1 · IMAGEN COMPLETA — en las vistas de posteos del conserje
   la pieza se muestra ENTERA, con su formato real, sin recorte
   cover: (a) el visor del pase (pz-lb) deja la caja fija de 320px y
   pinta la foto completa, el carrusel deslizable lámina por lámina
   y el video reproducible (la media fina llega por posteo-media, la
   puerta que ya existía); (b) las tarjetas de hoy/mañana del pase
   muestran la pieza entera (sin la franja de 124px); (c) la hoja
   del posteo en el inicio móvil suma el bloque de la pieza completa
   bajo el encabezado (carrusel deslizable / video al responder
   posteo-media).
   PARTE 2 · MÁS SIMPLE + VERDAD DE ESTADOS — quitas evidentes:
   el botón «Cerrar» del visor duplicaba a la ✕ y al toque fuera
   (sale); la miniatura 58×74 de la hoja duplicaba a la pieza
   completa de abajo (sale); la etiqueta «tocá una imagen para
   verla en grande» quedó vieja (se acorta); el renglón de la
   tarjeta de mañana repetía «· mañana · hora» del título (sale);
   las alertas del inicio móvil suben arriba de su semana (el
   problema se ve antes). Y la verdad de estados (evidencia
   30/11 21:43): la línea «Pieza de mañana para decidir» salía de
   la cola de revisión — un borrador eterno sin fecha la encendía
   con la semana de mañana vacía; ahora esa línea exige candidato
   ARMADO para mañana (programado, o propuesta con horario de la
   fecha) y el resto se dice «Revisión pendiente».
   §A estáticos · §B API real (roster + posteo-media + pase) ·
   §C Chromium escritorio (tarjetas + visor del pase) · §D Chromium
   móvil (el inicio del cliente y su hoja).
   Sellos: BUILD/PZ_BUILD v1455, app.js?v=1030, conserje.js?v=36.
   Uso: node test-lote-conserje-imagen-completa.js — sale 0 si pasa. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-imagen-completa');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NM = fs.existsSync('/home/hatch/workspace/posta/node_modules')
  ? '/home/hatch/workspace/posta/node_modules' : path.join(ROOT, 'node_modules');
const CONS_JS = fs.readFileSync(path.join(ROOT, 'public', 'conserje.js'), 'utf8');
const CONS_HTML = fs.readFileSync(path.join(ROOT, 'public', 'conserje.html'), 'utf8');
const VISTA = fs.readFileSync(path.join(ROOT, 'conserje-vista.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APPJS = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

// ===================== §A · estáticos =====================
console.log('\n— A. Estructura —');
ok(!/\.pz-lb-media\{[^}]*height:320px/.test(CONS_HTML) && CONS_HTML.includes('.pz-lb-media img.pz-lb-img'),
  'A1 · el visor del pase ya no tiene la caja fija de 320px con cover: la imagen va entera');
ok(CONS_HTML.includes('.pz-lb-slides{') && CONS_HTML.includes('.pz-lb-count{') && CONS_HTML.includes('video.pz-lb-video'),
  'A2 · el visor viste carrusel deslizable con contador y video');
ok(/\.pz-post-card \.pz-thumb\{[^}]*height:auto/.test(CONS_HTML) && /\.pz-post-card \.pz-thumb img\{[^}]*height:auto/.test(CONS_HTML),
  'A3 · la tarjeta de hoy/mañana del pase muestra la pieza entera (sin franja de 124px)');
ok(CONS_HTML.includes('.hoja-media{') && CONS_HTML.includes('.hoja-slides{'),
  'A4 · la hoja móvil viste el bloque de la pieza completa');
ok(!CONS_HTML.includes('id="pzLbCerrar"'),
  'A5 · QUITA: el botón «Cerrar» duplicado del visor ya no está (queda la ✕ y el toque fuera)');
ok(CONS_JS.includes('function pzLbMediaHtml(') && CONS_JS.includes('function pzLbPintarMedia(')
  && CONS_JS.includes("posteo-media?user_id=") && CONS_JS.includes('cfg.postId'),
  'A6 · el visor pinta la media completa y la mejora por posteo-media (láminas / video)');
ok(CONS_JS.includes('function hojaMediaHtml(') && CONS_JS.includes('hojaAtarSlides'),
  'A7 · la hoja del inicio móvil pinta la pieza completa (hojaMediaHtml)');
{
  const i = CONS_JS.indexOf('function pintarHojaPost(');
  const j = CONS_JS.indexOf('function hojaTrasCambiar(');
  ok(i >= 0 && j > i && !CONS_JS.slice(i, j).includes('ini-thumb'),
    'A8 · QUITA: la hoja ya no duplica la miniatura 58×74 en el encabezado');
}
{
  const i = CONS_JS.indexOf('function mInicioHtml(');
  const j = CONS_JS.indexOf('function mFichaCompletaHtml(');
  const src = CONS_JS.slice(i, j);
  ok(i >= 0 && src.indexOf('c.alertas') >= 0 && src.indexOf('c.alertas') < src.indexOf('iniLiteralHtml(c)'),
    'A9 · las alertas del inicio móvil van ANTES de su inicio literal (el problema primero)');
}
ok(!CONS_JS.includes('tocá una imagen para verla en grande'),
  'A10 · QUITA: la etiqueta vieja «tocá una imagen para verla en grande» salió del pase');
ok(!CONS_JS.includes("tipo_label) + ' · mañana · '"),
  'A11 · QUITA: la tarjeta de mañana ya no repite «· mañana · hora» (lo dice el título)');
ok(VISTA.includes('revision_manana') && VISTA.includes("'Revisión pendiente'") && VISTA.includes("pend.revision_manana ? 'Pieza de mañana para decidir'"),
  'A12 · VERDAD: la línea de mañana exige candidato armado (revision_manana); el resto es «Revisión pendiente»');
ok(SRV.includes("BUILD_ID = '20261105-v1455'") && APPJS.includes("PZ_BUILD = '20261105-v1455'")
  && INDEX.includes('app.js?v=1030') && CONS_HTML.includes('conserje.js?v=36'),
  'A13 · sellos del lote: BUILD/PZ_BUILD v1455, app.js?v=1030, conserje.js?v=36');

// ===================== media + siembra =====================
// Piezas con formato real y bandas en los bordes: si algo las
// recorta, las bandas desaparecen y el ratio renderizado delata.
function generarMedia(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const py = path.join(os.tmpdir(), 'ic-media-' + process.pid + '.py');
  fs.writeFileSync(py, `
from PIL import Image, ImageDraw
import sys
d = sys.argv[1]
def pieza(nombre, w, h, color):
    im = Image.new('RGB', (w, h), color)
    dr = ImageDraw.Draw(im)
    dr.rectangle([0, 0, w, 64], fill=(255, 255, 255))
    dr.rectangle([0, h - 64, w, h], fill=(255, 255, 255))
    dr.rectangle([0, 0, w, 10], fill=(10, 30, 51))
    dr.rectangle([0, h - 10, w, h], fill=(10, 30, 51))
    dr.ellipse([w/2 - 90, h/2 - 90, w/2 + 90, h/2 + 90], fill=(254, 193, 77))
    im.save(d + '/' + nombre, quality=88)
pieza('slide1.jpg', 800, 1000, (39, 147, 200))
pieza('slide2.jpg', 800, 1000, (47, 191, 127))
pieza('slide3.jpg', 800, 1000, (179, 64, 47))
pieza('foto45.jpg', 800, 1000, (122, 31, 43))
pieza('poster916.jpg', 720, 1280, (39, 147, 200))
print('media ok')
`);
  execFileSync('python3', [py, dir], { stdio: 'pipe' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x2793C8:s=720x1280:d=1:r=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'reel916.mp4')], { stdio: 'pipe' });
  try { fs.unlinkSync(py); } catch (e) {}
}

const SEED = `
process.env.DATA_DIR = process.argv[2];
const db = require(process.argv[3] + '/db');
const DIA = 86400000;
const now = Date.now();
function usuario(id, email, planStatus, e) {
  db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, concierge, publishing_stopped, trial_started_at, trial_ends_at, created_at) VALUES (?, ?, 'x', 'posty', ?, 0, 0, ?, ?, '2026-09-01 10:00:00')")
    .run(id, email, planStatus, e.started != null ? e.started : null, e.ends != null ? e.ends : null);
  if (e.pais) db.prepare('UPDATE users SET business_country = ? WHERE id = ?').run(e.pais, id);
  db.prepare('INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES (?, ?, ?, ?)')
    .run(id, e.nombre || '', e.ig || '', e.rubro || '');
  db.prepare("INSERT INTO settings (user_id, timezone) VALUES (?, 'America/Argentina/Buenos_Aires')").run(id);
}
function post(uid, c) {
  return Number(db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, carousel_paths, cover_path, scheduled_at, published_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(uid, c.img || '/media/foto45.jpg', c.caption || 'Pieza de la suite', c.status || 'draft', c.mt || 'image',
      c.carousel ? JSON.stringify(c.carousel) : '', c.cover || '', c.sched || null, c.pub || null, c.creada || '2026-11-30 10:00:00').lastInsertRowid);
}
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' });
const hoyK = fmt.format(new Date(now)), manK = fmt.format(new Date(now + DIA));
const iso = (k) => k + 'T22:00:00.000Z';
usuario(12, 'dueno@posty.test', 'trial', { nombre: 'Posty', ig: 'posty.communitymanager', started: now - 40 * DIA, ends: now - 37 * DIA });
// 501 · pago AR: hoy un CARRUSEL 4:5 publicado, mañana una FOTO 4:5.
usuario(501, 'completa@suite.test', 'active', { nombre: 'Panadería Completa', ig: 'panaderiacompleta', pais: 'AR', rubro: 'Panadería' });
post(501, { img: '/media/slide1.jpg', mt: 'carousel', carousel: ['/media/slide1.jpg', '/media/slide2.jpg', '/media/slide3.jpg'], status: 'published', caption: 'El carrusel de hoy: tres láminas', pub: iso(hoyK) });
post(501, { img: '/media/foto45.jpg', status: 'scheduled', caption: 'La foto de mañana', sched: iso(manK) });
// 502 · pago US: hoy un REEL 9:16 programado (póster 9:16 + video).
usuario(502, 'vertical@suite.test', 'active', { nombre: 'Vertical Video Co', ig: 'verticalvideoco', pais: 'US', rubro: 'Bakery' });
post(502, { img: '/media/reel916.mp4', mt: 'reel', cover: '/media/poster916.jpg', status: 'scheduled', caption: 'El reel vertical de hoy', sched: iso(hoyK) });
// 503 · EL CASO DE LA EVIDENCIA: pago, mañana vacío en la semana y
// un borrador eterno SIN FECHA sentado en la cola de revisión.
usuario(503, 'proof@suite.test', 'active', { nombre: 'The Proof Suite', ig: 'theproofsuite', pais: 'US', rubro: 'Bakery' });
post(503, { img: '/media/foto45.jpg', status: 'draft', caption: 'Borrador eterno sin fecha', creada: '2026-11-16 10:00:00' });
// 504 · control: pago con la pieza de mañana REALMENTE programada.
usuario(504, 'real@suite.test', 'active', { nombre: 'Mañana Real', ig: 'mananareal', pais: 'AR', rubro: 'Cafetería' });
post(504, { img: '/media/foto45.jpg', status: 'scheduled', caption: 'La pieza real de mañana', sched: iso(manK) });
console.log('seed ok');
`;

function puertoLibre(p) {
  const out = execFileSync('ss', ['-ltn', 'sport = :' + p], { encoding: 'utf8' });
  return !/LISTEN/.test(out);
}
function buscarPuerto() {
  for (let p = 36201; p < 36260; p++) if (puertoLibre(p)) return p;
  return 0;
}
const ratio = (w, h) => (h ? w / h : 0);

(async () => {
  console.log('\n— B. Boot real + API —');
  const PORT = buscarPuerto();
  ok(PORT > 0, 'B0 · hay un puerto libre verificado con ss');
  if (!PORT) { console.log('\nRESULTADO: ' + pass + ' ok · ' + fail + ' MAL'); process.exit(1); }
  const tmpD = fs.mkdtempSync(path.join(os.tmpdir(), 'imagen-completa-boot-'));
  generarMedia(path.join(tmpD, 'media'));
  const seedFile = path.join(os.tmpdir(), 'imagen-completa-seed-' + process.pid + '.js');
  fs.writeFileSync(seedFile, SEED);
  execFileSync(process.execPath, [seedFile, tmpD, ROOT], { stdio: 'pipe', env: { ...process.env, NODE_PATH: NM } });

  const TOKEN = 'boot-test-token-imagen-completa';
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpD, MEDIA_DIR: path.join(tmpD, 'media'), ADMIN_TOKEN: TOKEN, NODE_PATH: NM };
  delete env.MP_ACCESS_TOKEN; delete env.STRIPE_SECRET_KEY; delete env.STRIPE_KEY;
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverPid = child.pid;
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += String(d); });
  child.stderr.on('data', (d) => { serverLog += String(d); });
  const base = 'http://127.0.0.1:' + PORT;
  const adm = (p) => base + p + (p.includes('?') ? '&' : '?') + 'token=' + TOKEN;
  let browser = null;
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await fetch(base + '/api/version'); up = r.status === 200; } catch (e) { /* todavía */ }
      if (!up) await sleep(500);
    }
    ok(up, 'B1 · el servidor del lote levanta', serverLog.slice(-300));
    const ver = await (await fetch(base + '/api/version')).json();
    ok(String(ver.build || ver.version || '').includes('v1455'), 'B1b · /api/version sella v1455', JSON.stringify(ver).slice(0, 120));

    // ---- la verdad de estados, por API ----
    const vista = await (await fetch(adm('/api/admin/conserje/vista'))).json();
    const filas = (vista && (vista.clientes || vista.cuentas)) || [];
    const f503 = filas.find((f) => Number(f.user_id) === 503);
    const f504 = filas.find((f) => Number(f.user_id) === 504);
    ok(!!f503 && f503.estado === 'Revisión pendiente',
      'B2 · VERDAD: el borrador eterno sin fecha dice «Revisión pendiente», no «Pieza de mañana»', f503 && f503.estado);
    ok(!!f504 && f504.estado === 'Pieza de mañana para decidir',
      'B3 · VERDAD: la pieza de mañana realmente programada sí dice «Pieza de mañana para decidir»', f504 && f504.estado);

    // ---- la media fina por la puerta existente ----
    const det501 = await (await fetch(adm('/api/admin/conserje/vista/cliente?user_id=501'))).json();
    const posts501 = (det501 && det501.posteos) || [];
    const car = posts501.find((p) => p.media_type === 'carousel');
    ok(!!car, 'B4 · el detalle de 501 trae el carrusel de hoy', 'posteos: ' + posts501.length);
    let mediaCar = null;
    if (car) mediaCar = await (await fetch(adm('/api/admin/support/conserje/posteo-media?user_id=501&post_id=' + car.id))).json();
    ok(!!mediaCar && Array.isArray(mediaCar.slides) && mediaCar.slides.length === 3,
      'B5 · posteo-media entrega las 3 láminas del carrusel', mediaCar && JSON.stringify(mediaCar.slides || []).slice(0, 120));
    const det502 = await (await fetch(adm('/api/admin/conserje/vista/cliente?user_id=502'))).json();
    const posts502 = (det502 && det502.posteos) || [];
    const reel = posts502.find((p) => /reel|video/.test(String(p.media_type || '')));
    let mediaReel = null;
    if (reel) mediaReel = await (await fetch(adm('/api/admin/support/conserje/posteo-media?user_id=502&post_id=' + reel.id))).json();
    ok(!!mediaReel && /\.mp4/.test(String(mediaReel.video_url || '')),
      'B6 · posteo-media entrega el video del reel', mediaReel && String(mediaReel.video_url || '').slice(-30));

    const pase = await (await fetch(adm('/api/admin/conserje/vista/pase'))).json();
    const idsPase = ((pase && pase.cuentas) || []).map((c) => c.user_id);
    ok(pase && pase.ok && idsPase.includes(501) && idsPase.includes(502),
      'B7 · el pase trae las cuentas sembradas', 'ids: ' + idsPase.join(','));

    // ---------------- Chromium ----------------
    let pw = null;
    for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
      path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
      try { pw = require(cand); break; } catch (e) { /* siguiente */ }
    }
    ok(!!pw, 'B8 · playwright-core disponible');
    if (!pw) throw new Error('sin playwright-core');
    let exe = '';
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      const p = path.join(basePw, dir, 'chrome-linux', 'chrome');
      if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
    }
    browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });

    console.log('\n— C. Chromium escritorio: tarjetas y visor del pase —');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(String(e).slice(0, 140)));
    await page.goto(base + '/conserje?token=' + TOKEN, { waitUntil: 'domcontentloaded' });
    await page.locator('.pz-chip', { hasText: 'Panadería Completa' }).first().click();
    await page.waitForSelector('#pzStage .pz-post-card .pz-thumb img[src*="slide1"]', { timeout: 25000 });
    const medThumb = await page.evaluate(() => {
      const img = document.querySelector('#pzStage .pz-post-card .pz-thumb img');
      return img ? { nat: (img.naturalWidth / img.naturalHeight), ren: (img.clientWidth / img.clientHeight), h: img.clientHeight } : null;
    });
    ok(!!medThumb && Math.abs(medThumb.nat - 0.8) < 0.02 && Math.abs(medThumb.ren - medThumb.nat) < 0.03 && medThumb.h > 300,
      'C1 · la tarjeta de hoy del pase muestra el carrusel ENTERO (ratio render = ratio real, sin franja)', JSON.stringify(medThumb));

    // El visor con el carrusel completo, deslizable.
    await page.click('#pzStage .pz-post-card .pz-thumb');
    await page.waitForSelector('#pzLightbox.open', { timeout: 10000 });
    await page.waitForFunction(() => document.querySelectorAll('#pzLbMedia .pz-lb-slides img').length === 3, null, { timeout: 15000 });
    ok(true, 'C2 · el visor abre y el carrusel llega con sus 3 láminas (posteo-media)');
    const medSlide = await page.evaluate(() => {
      const img = document.querySelector('#pzLbMedia .pz-lb-slides img');
      const cnt = document.querySelector('#pzLbCount');
      return img ? { nat: (img.naturalWidth / img.naturalHeight), ren: (img.clientWidth / img.clientHeight), cnt: cnt ? cnt.textContent : '' } : null;
    });
    ok(!!medSlide && Math.abs(medSlide.ren - medSlide.nat) < 0.03 && medSlide.cnt === '1/3',
      'C3 · cada lámina se ve entera y el contador marca 1/3', JSON.stringify(medSlide));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(QA, 'pase-visor-carrusel.png') });
    await page.evaluate(() => { const s = document.querySelector('#pzLbSlides'); if (s) s.scrollTo({ left: s.clientWidth }); });
    await page.waitForFunction(() => { const c = document.querySelector('#pzLbCount'); return c && c.textContent === '2/3'; }, null, { timeout: 8000 });
    ok(true, 'C4 · al deslizar, el contador sigue a la lámina (2/3)');
    ok(await page.evaluate(() => !document.querySelector('#pzLbCerrar')), 'C5 · el visor ya no tiene el botón «Cerrar» duplicado');
    await page.click('#pzLbClose');
    await page.waitForFunction(() => !document.querySelector('#pzLightbox.open'), null, { timeout: 8000 });

    // El visor con la foto de mañana, entera (sin el tope de 320px).
    const thumbs = page.locator('#pzStage .pz-post-card .pz-thumb');
    await thumbs.nth(1).click();
    await page.waitForSelector('#pzLightbox.open', { timeout: 10000 });
    await page.waitForSelector('#pzLbMedia img.pz-lb-img', { timeout: 10000 });
    const medFoto = await page.evaluate(() => {
      const img = document.querySelector('#pzLbMedia img.pz-lb-img');
      return img ? { nat: (img.naturalWidth / img.naturalHeight), ren: (img.clientWidth / img.clientHeight), h: img.clientHeight } : null;
    });
    ok(!!medFoto && Math.abs(medFoto.ren - medFoto.nat) < 0.03 && medFoto.h > 320,
      'C6 · la foto de mañana se ve entera en el visor (más alta que la vieja caja de 320px)', JSON.stringify(medFoto));
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(QA, 'pase-visor-foto45.png') });
    await page.click('#pzLbClose');
    await page.waitForFunction(() => !document.querySelector('#pzLightbox.open'), null, { timeout: 8000 });

    // El reel 9:16: póster entero en la tarjeta, video en el visor.
    await page.locator('.pz-chip', { hasText: 'Vertical Video Co' }).first().click();
    await page.waitForSelector('#pzStage .pz-post-card .pz-thumb img[src*="poster916"]', { timeout: 25000 });
    const medPoster = await page.evaluate(() => {
      const img = document.querySelector('#pzStage .pz-post-card .pz-thumb img');
      return img ? { nat: (img.naturalWidth / img.naturalHeight), ren: (img.clientWidth / img.clientHeight) } : null;
    });
    ok(!!medPoster && Math.abs(medPoster.nat - 0.5625) < 0.02 && Math.abs(medPoster.ren - medPoster.nat) < 0.03,
      'C7 · el póster 9:16 del reel se ve entero en la tarjeta (sin recorte)', JSON.stringify(medPoster));
    await page.click('#pzStage .pz-post-card .pz-thumb');
    await page.waitForSelector('#pzLightbox.open', { timeout: 10000 });
    await page.waitForSelector('#pzLbMedia video.pz-lb-video', { timeout: 15000 });
    const srcVid = await page.evaluate(() => { const v = document.querySelector('#pzLbMedia video.pz-lb-video'); return v ? v.getAttribute('src') : ''; });
    ok(/\.mp4/.test(srcVid || ''), 'C8 · el visor reproduce el video del reel (llega por posteo-media)', srcVid);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(QA, 'pase-visor-reel.png') });
    await page.click('#pzLbClose');
    ok(errores.length === 0, 'C9 · sin errores de página en el pase', errores.slice(0, 2).join(' | '));
    await ctx.close();

    console.log('\n— D. Chromium móvil: el inicio del cliente y la hoja del posteo —');
    const ctxM = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const pg = await ctxM.newPage();
    const erroresM = [];
    pg.on('pageerror', (e) => erroresM.push(String(e).slice(0, 140)));
    await pg.goto(base + '/conserje', { waitUntil: 'load' });
    await pg.evaluate((t) => localStorage.setItem('posta_admin_token', t), TOKEN);
    await pg.reload({ waitUntil: 'load' });
    await pg.waitForSelector('#pzStage', { timeout: 20000 });
    await pg.locator('.pz-chip', { hasText: 'Panadería Completa' }).first().click();
    await pg.waitForSelector('#pzStage [data-pz="ficha"]', { timeout: 20000 });
    await pg.click('#pzStage [data-pz="ficha"]');
    await pg.waitForSelector('#movil [data-mtab="negocios"]', { timeout: 20000 });
    await pg.click('#movil [data-mtab="negocios"]');
    await pg.waitForSelector('[data-mbiz="501"]', { timeout: 20000 });
    await pg.click('[data-mbiz="501"]');
    await pg.waitForSelector('#mBody .ini-grid', { timeout: 20000 });
    ok(true, 'D1 · el inicio móvil de Panadería Completa abre con su grilla');
    ok(!!car, 'D2 · el posteo de hoy (carrusel) está identificado para abrir su hoja', car ? 'post ' + car.id : 'sin carrusel');
    await pg.click('#mBody [data-hoja-post="' + car.id + '"]');
    await pg.waitForSelector('#iniSheet .ini-sheet', { timeout: 15000 });
    ok(await pg.evaluate(() => !document.querySelector('#iniSheet .sh-head .ini-thumb')),
      'D3 · QUITA: la hoja ya no trae la miniatura 58×74 en el encabezado');
    await pg.waitForFunction(() => document.querySelectorAll('#hojaMedia .hoja-slides img').length === 3, null, { timeout: 15000 });
    ok(true, 'D4 · la hoja muestra el carrusel completo: las 3 láminas llegan por posteo-media');
    const medHoja = await pg.evaluate(() => {
      const img = document.querySelector('#hojaMedia .hoja-slides img');
      const cnt = document.querySelector('#hojaCount');
      return img ? { nat: (img.naturalWidth / img.naturalHeight), ren: (img.clientWidth / img.clientHeight), cnt: cnt ? cnt.textContent : '' } : null;
    });
    ok(!!medHoja && Math.abs(medHoja.ren - medHoja.nat) < 0.03 && medHoja.cnt === '1/3',
      'D5 · cada lámina de la hoja se ve entera (ratio render = ratio real)', JSON.stringify(medHoja));
    await pg.waitForTimeout(350);
    await pg.screenshot({ path: path.join(QA, 'movil-hoja-carrusel.png') });
    await pg.click('#iniSheet [data-hoja-cerrar]');
    ok(erroresM.length === 0, 'D6 · sin errores de página en la consola móvil', erroresM.slice(0, 2).join(' | '));
    await ctxM.close();

    await browser.close(); browser = null;
  } catch (e) {
    ok(false, 'B · sin excepción', String(e && e.message || e));
  } finally {
    if (browser) { try { await browser.close(); } catch (e) {} }
    try { process.kill(serverPid, 'SIGTERM'); } catch (e) {}
    await sleep(800);
    try { process.kill(serverPid, 'SIGKILL'); } catch (e) {}
    await sleep(400);
    let libre = false;
    try { libre = puertoLibre(PORT); } catch (e) { libre = true; }
    console.log(libre ? '  ok · el boot murió por su PID exacto y el puerto ' + PORT + ' quedó libre' : '  MAL · el puerto ' + PORT + ' sigue ocupado tras matar el boot');
    if (!libre) fail++;
    try { fs.unlinkSync(seedFile); } catch (e) {}
  }
  console.log('\nRESULTADO: ' + pass + ' ok · ' + fail + ' MAL');
  process.exit(fail ? 1 : 0);
})();
