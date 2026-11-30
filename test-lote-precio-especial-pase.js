#!/usr/bin/env node
/* LOTE PRECIO-ESPECIAL-EN-EL-PASE (corrección del v1445, pedido
   directo de Valentino, chat Posty, 30/11 18:32, con capturas: la
   sección «Precio» quedó solo en las fichas de la consola clásica y
   NO en el PASE — «Cuenta por cuenta, como la ve el cliente», la
   home del conserje que él recorre cada noche).
   SPEC:
   - La tarjeta del pase de cada cuenta suma la MISMA caja «Precio»
     del v1445 (precio efectivo con su explicación, monto en la
     moneda del negocio, motivo opcional, Guardar precio especial,
     Volver al precio estándar, aviso honesto de sincronización
     pendiente y registro de cambios), VISIBLE sin desplegar el
     detalle: vive en la columna de control, tras «Tu control» y
     antes de «Actividad del cliente», fuera del desplegable.
   - Sin backend nuevo: reusa el endpoint vivo GET/POST
     /api/admin/conserje/precio-especial y la maquinaria de la ficha
     (precioData por uid, precioInner, cargarPrecio, pintarPrecio,
     bindPrecio). La caja carga y guarda contra la cuenta visible
     y al pasar de cuenta se recarga con los datos de la nueva.
   - La consola clásica NO se toca.
   §A estáticos · §B boot real + Chromium: la caja se VE en la
   tarjeta del pase, guardar desde el pase fija el especial
   (releído por el endpoint) y al pasar de cuenta la caja muestra
   los datos de la cuenta nueva, sin arrastrar los de la anterior.
   §C (ampliación 18:41): la MISMA caja en el INICIO móvil del
   cliente de la consola del teléfono — la pantalla de la captura
   del dueño (la ruta de la app hoy entrega a esta consola, lote
   PUERTA-CONSERJE): el especial guardado desde el pase web se
   LEE ahí, se guarda uno nuevo (releído por el endpoint) y al
   abrir otro negocio la caja trae lo suyo. El detalle del
   cliente del chunk-conserje de la app suma la misma caja
   (estáticos A9–A11; la ruta #/app/conserje hoy sale a la
   consola, así que su render no se ejercita por la app).
   Sellos: BUILD/PZ_BUILD v1446, app.js?v=1026, conserje.js?v=35.
   Uso: node test-lote-precio-especial-pase.js — sale 0 si pasa. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-precio-pase');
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
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ===================== §A · estáticos =====================
console.log('\n— A. Estructura —');
ok(CONS_JS.includes('function pzPrecioHtml(') && CONS_JS.includes('function pzPrecioSync('),
  'A1 · conserje.js suma pzPrecioHtml y pzPrecioSync (la caja del pase)');
ok(CONS_JS.includes("pzDecideHtml(c, det) + pzPedidoHtml(c, det) + pzPrecioHtml(c) + pzDetalleHtml(c, det)"),
  'A2 · la caja entra en la columna de control del pase, tras el pedido y ANTES del detalle desplegable');
{
  const iDet = CONS_JS.indexOf('function pzDetalleHtml(');
  const iPrecio = CONS_JS.indexOf('function pzPrecioHtml(');
  const detSrc = CONS_JS.slice(iDet, iPrecio);
  ok(!detSrc.includes('pz-precio-box') && !detSrc.includes('precio-box') && iDet >= 0 && iPrecio > iDet,
    'A3 · la caja NO vive dentro del desplegable «Ver el detalle de la cuenta»');
}
ok(CONS_JS.includes("document.querySelector('#pzStage .precio-box')") && CONS_JS.includes('pzPrecioSync(c.user_id)'),
  'A4 · cada render del pase sincroniza la caja contra la cuenta visible');
ok(CONS_JS.includes('keep.peUid') && CONS_JS.includes("keep.peMonto"),
  'A5 · lo tipeado en monto/motivo sobrevive a los re-render del pase solo en su cuenta (keep por uid)');
ok(CONS_HTML.includes('.pz-precio-box{') && CONS_HTML.includes('conserje.js?v=35'),
  'A6 · conserje.html viste la caja con los tokens del pase y sella conserje.js?v=35');
ok(SRV.includes("app.get('/api/admin/conserje/precio-especial'") && SRV.includes("app.post('/api/admin/conserje/precio-especial'"),
  'A7 · el endpoint del v1445 sigue vivo (sin backend nuevo)');
ok(CONS_JS.includes('function mPrecioHtml(') && CONS_JS.includes('+ mPrecioHtml(c)'),
  'A8 · la ficha clásica conserva su sección (no se tocó)');

// ================= §A2 · la ampliación (app) =================
console.log('\n— A2. La caja en el conserje móvil de la app —');
const CHUNK_CJ = fs.readFileSync(path.join(ROOT, 'public', 'chunk-conserje.js'), 'utf8');
const APP_JS = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
ok(CHUNK_CJ.includes('function conserjePrecioHTML(') && CHUNK_CJ.includes('id="cjPrecioBox"') && CHUNK_CJ.includes("adminApi('conserje/precio-especial"),
  'A9 · chunk-conserje suma la caja «Precio» (conserjePrecioHTML + cjPrecioBox) contra el mismo endpoint');
ok(CHUNK_CJ.includes('+ conserjePrecioHTML(it)') && CHUNK_CJ.includes('conserjePrecioCargar(it.user_id)'),
  'A10 · el detalle del cliente de la app ensambla la caja tras la ficha y la carga al renderizar');
ok(CHUNK_CJ.includes("acc === 'precio-guardar'") && CHUNK_CJ.includes("acc === 'precio-quitar'"),
  'A11 · el toque delegado de la app guarda y quita el especial (data-cj precio-guardar / precio-quitar)');
ok(SRV.includes("const BUILD_ID = '20261105-v1446'") && APP_JS.includes("const PZ_BUILD = '20261105-v1446'") && INDEX_HTML.includes('app.js?v=1026'),
  'A12 · sellos del lote: BUILD_ID v1446 + PZ_BUILD en paridad + index sirve app.js?v=1026');
{
  const iIni = CONS_JS.indexOf('function mInicioHtml(');
  const iComp = CONS_JS.indexOf('function mFichaCompletaHtml(');
  ok(iIni >= 0 && iComp > iIni && CONS_JS.slice(iIni, iComp).includes('html += mPrecioHtml(c);'),
    'A13 · el INICIO móvil del cliente (la pantalla que abre el dueño en el teléfono) suma la caja de precio');
}

// ===================== siembra (§B) =====================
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
function post(uid, campos) {
  const c = campos || {};
  return Number(db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, scheduled_at, published_at) VALUES (?, '/media/semilla.jpg', ?, ?, 'image', ?, ?)")
    .run(uid, c.caption || 'Pieza de la suite', c.status || 'draft', c.sched || null, c.pub || null).lastInsertRowid);
}
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' });
const hoyK = fmt.format(new Date(now)), manK = fmt.format(new Date(now + DIA));
const iso = (k) => k + 'T22:00:00.000Z';
// La casa (12), como en producción.
usuario(12, 'dueno@posty.test', 'trial', { nombre: 'Posty', ig: 'posty.communitymanager', started: now - 40 * DIA, ends: now - 37 * DIA });
// 401 · cliente pago argentino: cobra en pesos, estándar $324.000.
usuario(401, 'pago@suite.test', 'active', { nombre: 'Café del Pase', ig: 'cafedelpase', pais: 'AR', rubro: 'Cafetería' });
post(401, { status: 'published', caption: 'El flat white de hoy', pub: iso(hoyK) });
post(401, { status: 'scheduled', caption: 'La torta de mañana', sched: iso(manK) });
// 402 · prueba corriendo de EE.UU.: cobra en USD, estándar US$ 199.
usuario(402, 'viva@suite.test', 'trial', { nombre: 'Brooklyn Bakery', ig: 'brooklynbakery', pais: 'US', rubro: 'Bakery', started: now - DIA, ends: now + 2 * DIA });
post(402, { status: 'draft', caption: 'La propuesta de mañana' });
console.log('seed ok');
`;

function puertoLibre(p) {
  const out = execFileSync('ss', ['-ltn', 'sport = :' + p], { encoding: 'utf8' });
  return !/LISTEN/.test(out);
}
function buscarPuerto() {
  for (let p = 36101; p < 36160; p++) if (puertoLibre(p)) return p;
  return 0;
}

(async () => {
  console.log('\n— B. Boot real + Chromium: la caja en la tarjeta del pase —');
  const PORT = buscarPuerto();
  ok(PORT > 0, 'B0 · hay un puerto libre verificado con ss');
  if (!PORT) { console.log('\nRESULTADO: ' + pass + ' ok · ' + fail + ' MAL'); process.exit(1); }
  const tmpD = fs.mkdtempSync(path.join(os.tmpdir(), 'precio-pase-boot-'));
  const seedFile = path.join(os.tmpdir(), 'precio-pase-seed-' + process.pid + '.js');
  fs.writeFileSync(seedFile, SEED);
  execFileSync(process.execPath, [seedFile, tmpD, ROOT], { stdio: 'pipe', env: { ...process.env, NODE_PATH: NM } });

  const TOKEN = 'boot-test-token-precio-pase';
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

    const pase = await (await fetch(adm('/api/admin/conserje/vista/pase'))).json();
    const idsPase = ((pase && pase.cuentas) || []).map((c) => c.user_id);
    ok(pase && pase.ok && idsPase.includes(401) && idsPase.includes(402),
      'B2 · el pase trae las dos cuentas sembradas', 'ids: ' + idsPase.join(','));

    const antes402 = await (await fetch(adm('/api/admin/conserje/precio-especial?user_id=402'))).json();
    ok(antes402 && antes402.ok && antes402.precio.moneda === 'USD' && antes402.precio.estandar === 199 && !antes402.precio.especial,
      'B3 · antes de tocar nada: 402 cobra en USD, estándar 199, sin especial');

    // ---------------- Chromium ----------------
    let pw = null;
    for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
      path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
      try { pw = require(cand); break; } catch (e) { /* siguiente */ }
    }
    ok(!!pw, 'B4 · playwright-core disponible');
    if (!pw) throw new Error('sin playwright-core');
    let exe = '';
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      const p = path.join(basePw, dir, 'chrome-linux', 'chrome');
      if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
    }
    browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(base + '/conserje?token=' + TOKEN, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#pzStage .precio-box', { timeout: 25000 });
    ok(true, 'B5 · el pase abre y la tarjeta trae la caja de precio en el DOM');

    const irACuenta = async (nombre, uid) => {
      await page.locator('.pz-chip', { hasText: nombre }).first().click();
      await page.waitForFunction((u) => {
        const b = document.querySelector('#pzStage .precio-box');
        return b && b.getAttribute('data-pe-uid') === String(u) && !/Cargando precio/.test(b.textContent);
      }, uid, { timeout: 20000 });
    };

    // --- cuenta 401 (AR): estándar en pesos, visible sin desplegar ---
    await irACuenta('Café del Pase', 401);
    const box401 = page.locator('#pzStage .precio-box');
    const txt401 = await box401.textContent();
    ok(/Paga/.test(txt401) && txt401.includes('$324.000') && txt401.includes('precio estándar'),
      'B6 · la caja de 401 muestra su precio efectivo: $324.000, precio estándar', txt401.slice(0, 120));
    ok(await box401.isVisible(), 'B7 · la caja se VE en la tarjeta (sin tocar nada)');
    await page.waitForSelector('#pzStage .pz-more-toggle', { timeout: 15000 }).catch(() => {});
    const diagB8 = await page.evaluate(() => {
      const b = document.querySelector('#pzStage .precio-box');
      const t = document.querySelector('#pzStage .pz-more-toggle');
      return { hay: !!b, dentro: !!(b && b.closest('.pz-more')), toggle: t ? t.textContent.trim().slice(0, 60) : null };
    });
    const fueraDelDesplegable = diagB8.hay && !diagB8.dentro && !!diagB8.toggle && /Ver el detalle de la cuenta/.test(diagB8.toggle);
    ok(fueraDelDesplegable, 'B8 · la caja está FUERA del desplegable «Ver el detalle» (que sigue cerrado)', JSON.stringify(diagB8));
    const ordenOk = await page.evaluate(() => {
      const b = document.querySelector('#pzStage .precio-box');
      const ops = document.querySelector('#pzStage .pz-ops');
      const act = document.querySelector('#pzStage .pz-activity');
      if (!b || !ops || !act) return false;
      const enOps = ops.contains(b);
      const antesDeActividad = (b.compareDocumentPosition(act) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      return enOps && antesDeActividad;
    });
    ok(ordenOk, 'B9 · la caja vive en la columna de control, antes de «Actividad del cliente»');

    // --- guardar desde el pase fija el especial de 401 ---
    await page.fill('#pzStage .precio-box .pe-monto', '250000');
    await page.fill('#pzStage .precio-box .pe-nota', 'Venta en persona — suite');
    await page.click('#pzStage .precio-box [data-pe-guardar]');
    await page.waitForFunction(() => {
      const b = document.querySelector('#pzStage .precio-box');
      return b && /precio especial tuyo/.test(b.textContent);
    }, null, { timeout: 20000 });
    ok(true, 'B10 · tras guardar desde el pase, la caja de 401 lee «precio especial tuyo»');
    const despues401 = await (await fetch(adm('/api/admin/conserje/precio-especial?user_id=401'))).json();
    ok(despues401 && despues401.ok && despues401.precio.especial && despues401.precio.especial.monto === 250000
      && despues401.precio.especial.moneda === 'ARS' && despues401.precio.efectivo === 250000
      && /Venta en persona/.test(despues401.precio.especial.nota || ''),
      'B11 · el endpoint confirma: especial de 401 = $250.000 ARS con su motivo (lo guardado en el pase es lo cobrado)');
    const hist401 = await page.locator('#pzStage .precio-box').textContent();
    ok(/precio especial fijado en \$250\.000/.test(hist401), 'B12 · el registro de cambios se ve en la misma caja del pase');

    // captura de verificación: la sección VISIBLE en la tarjeta
    await page.locator('#pzStage .precio-box').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(QA, 'pase-precio-401.png') });
    ok(fs.existsSync(path.join(QA, 'pase-precio-401.png')), 'B13 · captura guardada: qa-precio-pase/pase-precio-401.png');

    // --- pasar a 402 (US): la caja muestra SU cuenta, sin arrastre ---
    await irACuenta('Brooklyn Bakery', 402);
    const box402 = page.locator('#pzStage .precio-box');
    const txt402 = await box402.textContent();
    ok(txt402.includes('US$ 199') && txt402.includes('precio estándar') && !txt402.includes('250.000') && !/Venta en persona/.test(txt402),
      'B14 · al pasar de cuenta, la caja muestra los datos de 402 (US$ 199 estándar) y NADA del especial de 401', txt402.slice(0, 120));
    const monto402 = await page.inputValue('#pzStage .precio-box .pe-monto');
    ok(monto402 === '', 'B15 · el campo de monto de 402 nace vacío (no hereda el de 401)', 'value=' + monto402);
    await page.locator('#pzStage .precio-box').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(QA, 'pase-precio-402.png') });

    // --- volver a 401: su especial sigue ahí ---
    await irACuenta('Café del Pase', 401);
    const txt401b = await page.locator('#pzStage .precio-box').textContent();
    const monto401b = await page.inputValue('#pzStage .precio-box .pe-monto');
    ok(/precio especial tuyo/.test(txt401b) && monto401b === '250000',
      'B16 · al volver a 401, la caja trae SU especial ($250.000) — cada cuenta con lo suyo');

    // ============ §C · la consola MÓVIL (la pantalla del 18:40) ============
    // La captura del dueño era la vista móvil de ESTA consola
    // (conserje.html angosto): abría un negocio y caía en su INICIO
    // móvil, sin Precio (la ficha completa lo tenía un toque más
    // adentro). Acá se prueba ese camino tal cual: pestaña Negocios
    // → tocar el negocio → su inicio trae la caja, lee el especial
    // guardado desde el pase web, guarda uno nuevo y al pasar de
    // negocio la caja trae lo suyo.
    console.log('\n— C. La caja en el inicio móvil del cliente (consola del teléfono) —');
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
    // El camino EXACTO del dueño (captura 18:40): en el pase del
    // teléfono va a Café del Pase y toca «Ver su ficha completa» —
    // eso sale del pase a la bandeja móvil; de ahí, pestaña
    // Negocios → el negocio → su INICIO, donde vive la caja.
    await pg.waitForSelector('#pzStage', { timeout: 20000 });
    await pg.click('.pz-chip:has-text("Café del Pase")');
    await pg.waitForFunction(() => { const b = document.querySelector('#pzStage .precio-box'); return b && b.getAttribute('data-pe-uid') === '401'; }, null, { timeout: 20000 });
    await pg.click('#pzStage [data-pz="ficha"]');
    await pg.waitForSelector('#movil [data-mtab="negocios"]', { timeout: 20000 });
    await pg.click('#movil [data-mtab="negocios"]');
    await pg.waitForSelector('[data-mbiz="401"]', { timeout: 20000 });
    await pg.click('[data-mbiz="401"]');
    const cajaMTxt = async () => { try { const el = await pg.$('#mBody .precio-box'); return el ? (await el.textContent()) || '' : ''; } catch (e) { return ''; } };
    let listoM = false;
    for (let i = 0; i < 40 && !listoM; i++) { const t = await cajaMTxt(); listoM = /precio especial tuyo/.test(t) && /\$250\.000/.test(t); if (!listoM) await pg.waitForTimeout(500); }
    ok(listoM, 'C1 · el inicio móvil de Café del Pase muestra el especial guardado desde el pase web ($250.000)', (await cajaMTxt()).slice(0, 120));
    const boxM = pg.locator('#mBody .precio-box');
    await boxM.scrollIntoViewIfNeeded();
    ok(await boxM.isVisible(), 'C2 · la caja se VE en el inicio móvil del cliente');
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(QA, 'movil-inicio-precio-401.png') });

    // Guardar un especial NUEVO desde el inicio móvil.
    await pg.fill('#mBody .precio-box .pe-monto', '260000');
    await pg.fill('#mBody .precio-box .pe-nota', 'Venta en persona — móvil');
    await pg.click('#mBody .precio-box [data-pe-guardar]');
    let guardadoM = false;
    for (let i = 0; i < 30 && !guardadoM; i++) { const t = await cajaMTxt(); guardadoM = /260\.000/.test(t) && /precio especial tuyo/.test(t); if (!guardadoM) await pg.waitForTimeout(400); }
    ok(guardadoM, 'C3 · guardar desde el inicio móvil repinta la caja con el especial nuevo ($260.000)');
    const releeM = await (await fetch(adm('/api/admin/conserje/precio-especial?user_id=401'))).json();
    ok(releeM && releeM.precio.especial && releeM.precio.especial.monto === 260000 && releeM.precio.especial.nota === 'Venta en persona — móvil',
      'C4 · el endpoint confirma el especial fijado desde el móvil (260000 + su motivo)', JSON.stringify(releeM && releeM.precio.especial));
    await boxM.scrollIntoViewIfNeeded();
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(QA, 'movil-inicio-precio-401-guardado.png') });

    // Otro negocio desde el móvil: la caja trae lo suyo.
    await pg.click('#mBody [data-mback]');
    await pg.waitForSelector('[data-mbiz="402"]', { timeout: 20000 });
    await pg.click('[data-mbiz="402"]');
    let listoM402 = false;
    for (let i = 0; i < 40 && !listoM402; i++) { const t = await cajaMTxt(); listoM402 = /US\$ 199/.test(t); if (!listoM402) await pg.waitForTimeout(500); }
    const txtM402 = await cajaMTxt();
    const montoM402 = await pg.inputValue('#mBody .precio-box .pe-monto').catch(() => '∅');
    ok(listoM402 && /precio estándar/.test(txtM402) && montoM402 === '' && !/260\.000/.test(txtM402),
      'C5 · al abrir Brooklyn Bakery en el móvil, la caja muestra SU precio (US$ 199 estándar) y el monto vacío', (txtM402 || '').slice(0, 110) + ' | monto=' + montoM402);
    await pg.locator('#mBody .precio-box').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: path.join(QA, 'movil-inicio-precio-402.png') });
    ok(erroresM.length === 0, 'C6 · sin errores de página en la consola móvil', erroresM.slice(0, 2).join(' | '));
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
