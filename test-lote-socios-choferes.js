#!/usr/bin/env node
// LOTE SOCIOS-CHOFERES v1478 — el link del socio queda asociado al QR de su
// auto: el pasajero entra por /prueba?ref=FERNANDO (o el alias /app), la
// atribución queda guardada y viaja al alta; el socio tiene su panel
// público por token con sus clientes, los meses pagos (events payment_ok,
// la verdad del sistema) y su 50%; el dueño ve todo en /api/admin/socios.
// Se prueba el flujo HTTP real (boot con DATA_DIR propio, cero red externa):
//  · GET /prueba?ref=FERNANDO → 200 + cookie pz_socio_ref=FERNANDO.
//  · GET /app?ref=FERNANDO → 302 a /prueba conservando el ref + cookie.
//  · GET /app sin ref → 302 a /prueba sin cookie.
//  · GET /prueba?ref=NOEXISTE → 200 sin cookie (ref desconocido se ignora).
//  · Alta con cookie (POST /api/auth/register) → users.ref_socio='FERNANDO'.
//  · Alta sin nada → ref_socio vacío. Alta con ref desconocido → vacío.
//  · Panel del socio: token de FERNANDO muestra SOLO sus clientes; el
//    cliente AR con 2 meses pagos muestra 2 meses y comisión $162.000 c/u
//    (50% de $324.000); totales pendiente = $324.000; token inválido → 404.
//  · El panel NO filtra emails de clientes.
//  · Admin: GET /api/admin/socios lista a FERNANDO con su cliente y
//    totales; POST /api/admin/socios crea 'Marta' → código MARTA; otro
//    'Fernando' → FERNANDO2 (regla de códigos del dueño).
//  · POST /api/admin/socios/pago marca un mes cobrado → el total cobrado
//    del panel pasa a $162.000 y el pendiente baja a $162.000.
//  · /api/version → BUILD 20261105-v1478.
// Uso: node test-lote-socios-choferes.js   (puerto: SOCIOS_PORT, def. 35993)
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const PORT = Number(process.env.SOCIOS_PORT || 35993);

async function boot() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-socios-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret' };
  delete env.APP_STORE_URL; delete env.PLAY_STORE_URL;
  const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  let up = false;
  for (let i = 0; i < 180 && !up; i++) {
    try { const r = await fetch(base + '/api/version'); up = r.ok; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  assert(up, 'el servidor no levantó:\n' + log.slice(-1500));
  return { child, base, dataDir };
}

function cookieDe(r, nombre) {
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(new RegExp(nombre + '=([^;]+)'));
  return m ? m[1] : null;
}

(async () => {
  const { child, base, dataDir } = await boot();
  const dbPath = path.join(dataDir, 'posta.db');
  try {
    // ---------- /api/version ----------
    const ver = await (await fetch(base + '/api/version')).json();
    ok('BUILD 20261105-v1478', ver.build === '20261105-v1478', ver.build);

    // ---------- Entrada del piloto: /prueba?ref=FERNANDO ----------
    const rp = await fetch(base + '/prueba?ref=FERNANDO', { redirect: 'manual' });
    ok('GET /prueba?ref=FERNANDO → 200', rp.status === 200, rp.status);
    ok('cookie pz_socio_ref=FERNANDO en /prueba', cookieDe(rp, 'pz_socio_ref') === 'FERNANDO', rp.headers.get('set-cookie'));
    await rp.text();

    const rpBad = await fetch(base + '/prueba?ref=NOEXISTE', { redirect: 'manual' });
    ok('GET /prueba?ref=NOEXISTE → 200 sin cookie', rpBad.status === 200 && !cookieDe(rpBad, 'pz_socio_ref'), rpBad.headers.get('set-cookie'));
    await rpBad.text();

    // ---------- Alias /app ----------
    const ra = await fetch(base + '/app?ref=FERNANDO', { redirect: 'manual' });
    ok('GET /app?ref=FERNANDO → 302 a /prueba?ref=FERNANDO', ra.status === 302 && (ra.headers.get('location') || '').includes('/prueba') && (ra.headers.get('location') || '').includes('ref=FERNANDO'), ra.headers.get('location'));
    ok('cookie en /app', cookieDe(ra, 'pz_socio_ref') === 'FERNANDO', ra.headers.get('set-cookie'));
    const raSin = await fetch(base + '/app', { redirect: 'manual' });
    ok('GET /app sin ref → 302 a /prueba', raSin.status === 302 && (raSin.headers.get('location') || '').startsWith('/prueba'), raSin.headers.get('location'));

    // ---------- Alta con atribución (cookie) ----------
    const reg = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'pz_socio_ref=FERNANDO' },
      body: JSON.stringify({ email: 'cliente.fer@example.com', password: 'secreto1', lang: 'es' }),
    });
    const regJ = await reg.json();
    ok('register con cookie → ok', reg.status === 200 && regJ.ok !== false, { status: reg.status, regJ });
    const db = new DatabaseSync(dbPath);
    const uFer = db.prepare('SELECT id, ref_socio FROM users WHERE email = ?').get('cliente.fer@example.com');
    ok('users.ref_socio = FERNANDO tras el alta con cookie', !!uFer && uFer.ref_socio === 'FERNANDO', uFer);

    // Alta sin atribución
    const reg2 = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'sin.socio@example.com', password: 'secreto1' }),
    });
    await reg2.json();
    const uSin = db.prepare('SELECT ref_socio FROM users WHERE email = ?').get('sin.socio@example.com');
    ok('alta sin ref → ref_socio vacío', !!uSin && !uSin.ref_socio, uSin);

    // Alta con ref desconocido en el body: se ignora, no rompe
    const reg3 = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ref.malo@example.com', password: 'secreto1', socio: 'NOEXISTE' }),
    });
    ok('alta con socio desconocido → no rompe', reg3.status === 200, reg3.status);
    await reg3.json();
    const uMalo = db.prepare('SELECT ref_socio FROM users WHERE email = ?').get('ref.malo@example.com');
    ok('socio desconocido no se atribuye', !!uMalo && !uMalo.ref_socio, uMalo);

    // ---------- Cliente AR que paga 2 meses ($324.000 c/u vía MP) ----------
    db.prepare("UPDATE users SET plan = 'posty', plan_status = 'active', mp_preapproval_id = 'mp-test-1', mp_base_amount = 324000 WHERE id = ?").run(uFer.id);
    db.prepare("INSERT INTO profiles (user_id, business_name, ig_username) VALUES (?, 'Panadería Sol', 'panaderia.sol') ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, ig_username = excluded.ig_username").run(uFer.id);
    db.prepare("INSERT INTO events (user_id, name, props, created_at) VALUES (?, 'payment_ok', ?, '2026-11-03 10:00:00')").run(uFer.id, JSON.stringify({ plan: 'posty' }));
    db.prepare("INSERT INTO events (user_id, name, props, created_at) VALUES (?, 'payment_ok', ?, '2026-11-03 18:00:00')").run(uFer.id, JSON.stringify({ plan: 'posty' })); // mismo mes: cuenta una vez
    db.prepare("INSERT INTO events (user_id, name, props, created_at) VALUES (?, 'payment_ok', ?, '2026-12-03 10:00:00')").run(uFer.id, JSON.stringify({ plan: 'posty' }));

    // ---------- Panel del socio ----------
    const socioRow = db.prepare("SELECT * FROM socios WHERE codigo = 'FERNANDO'").get();
    ok('semilla FERNANDO existe con token', !!socioRow && String(socioRow.token).length >= 20, socioRow && { codigo: socioRow.codigo, nombre: socioRow.nombre });
    const panel = await fetch(base + '/socios/' + socioRow.token);
    const html = await panel.text();
    ok('panel FERNANDO → 200', panel.status === 200, panel.status);
    ok('panel muestra el negocio del cliente', html.includes('Panadería Sol'), null);
    ok('panel muestra @panaderia.sol', html.includes('@panaderia.sol'), null);
    ok('panel muestra estado Activo', html.includes('Activo'), null);
    ok('panel muestra los 2 meses (noviembre y diciembre)', html.includes('noviembre 2026') && html.includes('diciembre 2026'), null);
    ok('comisión por mes = $162.000 (50% de $324.000)', (html.match(/\$162\.000/g) || []).length >= 2, null);
    ok('total pendiente = $324.000', html.includes('$324.000'), null);
    ok('panel NO filtra el email del cliente', !html.includes('cliente.fer@example.com'), null);
    ok('panel muestra su link /prueba?ref=FERNANDO (la entrada impresa)', html.includes('/prueba?ref=FERNANDO'), null);

    const panel404 = await fetch(base + '/socios/token-inventado-largo-123456');
    ok('token inválido → 404', panel404.status === 404, panel404.status);
    await panel404.text();

    // ---------- Vista del dueño ----------
    const adm = await fetch(base + '/api/admin/socios?token=test-admin');
    const admJ = await adm.json();
    const fer = (admJ.socios || []).find((s) => s.socio.codigo === 'FERNANDO');
    ok('admin lista a FERNANDO', !!fer, admJ);
    ok('admin: 1 cliente atribuido', !!fer && fer.clientes.length === 1, fer && fer.clientes.length);
    ok('admin: totales ARS pendiente 324000', !!fer && fer.totales.ARS && fer.totales.ARS.pendiente === 324000, fer && fer.totales);
    ok('admin: panel_url con token', !!fer && fer.panel_url.includes('/socios/'), fer && fer.panel_url);

    // Alta de socios nuevos: regla de códigos por nombre
    const alta1 = await fetch(base + '/api/admin/socios?token=test-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: 'Marta' }) });
    const alta1J = await alta1.json();
    ok('crear socia Marta → código MARTA', alta1J.ok && alta1J.socio.codigo === 'MARTA', alta1J);
    const alta2 = await fetch(base + '/api/admin/socios?token=test-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: 'Fernando' }) });
    const alta2J = await alta2.json();
    ok('segundo Fernando → FERNANDO2', alta2J.ok && alta2J.socio.codigo === 'FERNANDO2', alta2J);

    // El panel de MARTA no muestra clientes de FERNANDO
    const panelMarta = await fetch(base + alta1J.socio.panel_url.replace(/^https?:\/\/[^/]+/, ''));
    const htmlMarta = await panelMarta.text();
    ok('panel de MARTA no muestra clientes ajenos', panelMarta.status === 200 && !htmlMarta.includes('Panadería Sol'), panelMarta.status);

    // ---------- Marcar un mes como cobrado al socio ----------
    const pago = await fetch(base + '/api/admin/socios/pago?token=test-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: 'FERNANDO', user_id: uFer.id, mes: '2026-11', pagado: true }) });
    const pagoJ = await pago.json();
    ok('marcar mes cobrado → ok', pagoJ.ok === true, pagoJ);
    const panel2 = await fetch(base + '/socios/' + socioRow.token);
    const html2 = await panel2.text();
    ok('tras el pago: chip cobrado presente', html2.includes('cobrado'), null);
    const adm2 = await (await fetch(base + '/api/admin/socios?token=test-admin')).json();
    const fer2 = (adm2.socios || []).find((s) => s.socio.codigo === 'FERNANDO');
    ok('totales: cobrado 162000 / pendiente 162000', !!fer2 && fer2.totales.ARS.cobrado === 162000 && fer2.totales.ARS.pendiente === 162000, fer2 && fer2.totales);

    db.close();
  } finally {
    child.kill('SIGKILL');
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  console.log(`\nSOCIOS-CHOFERES: ${passed} ok / ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
