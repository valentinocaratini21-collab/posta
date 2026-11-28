// test-lote-subir-idea-persiste.js — LOTE SUBIR-IDEA-PERSISTE
// (reporte del dueño 28/11 con capturas: escribió ideas en «¿Tenés
// una idea?» de Subir, el hilo se ve en sesión, pero al cerrar y
// reabrir la app la tarjeta vuelve a la cara virgen — «como si nunca
// hubiera escrito»).
//
// CAUSA RAÍZ (probada con harness de navegador real sobre la base):
// la cara inicial de la tarjeta la decide UN ÚNICO GET en
// pzIdeaCargar: si ese pedido falla (red móvil al reabrir, timeout,
// error), el catch lo traga, PZ_IDEA.idea queda en null (subirView lo
// resetea en cada render) y pzIdeaPintar pinta la cara virgen — sin
// distinguir «el usuario no tiene ideas» de «no se pudo cargar», y
// sin ningún reintento. En sesión, enviar/responder pintan desde la
// respuesta del POST: por eso el hilo se veía en sesión y se perdía
// al reabrir.
//
// EL LOTE: la cara inicial sale de la verdad del servidor, pedida con
// reintentos acotados y guarda de vigencia (tarjeta/cuenta); la cara
// virgen SOLO se pinta tras una carga exitosa sin ideas (cargada).
// Sin verdad del servidor, la tarjeta no se pinta (nunca virgen por
// desconocimiento).
//
// CONTROL: sobre la base prístina v1399 los casos [FIX] de navegador
// C (falla transitoria) y la sección estática fallan; A/B/D/E pasan
// también en la base (son el comportamiento que no debe romperse).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-subir-idea-persiste.js
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35471;
const ADMIN_TOKEN = ['lote', 'subir', 'idea', 'persiste'].join('-');
const TZ = 'America/New_York';
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('ok  -', name); }
  else { fail++; fails.push(name); console.log('MAL -', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/.*$/gm, '$1');
function zonedWallToUtc(ymd, hhmm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
    const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
function ymdInTz(instant, tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

// ---------- Estático ----------
console.log('== 1. Estático ==');
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const appCode = stripComments(appSrc);
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
{
  const buildSrv = (srvSrc.match(/const BUILD_ID = '([^']+)'/) || [])[1] || '';
  const buildApp = (appSrc.match(/const PZ_BUILD = '([^']+)'/) || [])[1] || '';
  t(!!buildSrv && buildSrv === buildApp, '1a paridad de sellos BUILD_ID == PZ_BUILD', buildSrv + ' vs ' + buildApp);
  t(appCode.includes('cargada: false'), '1b [FIX] PZ_IDEA nace con cargada en false');
  const iPintar = appCode.indexOf('function pzIdeaPintar()');
  const iPintarFin = appCode.indexOf('async function pzIdeaEnviar()', iPintar);
  const pintarSrc = appCode.slice(iPintar, iPintarFin);
  t(pintarSrc.includes('if (!PZ_IDEA.cargada) return;'), '1c [FIX] la cara virgen está gateada por la verdad del servidor (cargada)');
  const iCargar = appCode.indexOf('async function pzIdeaCargar()');
  const iCargarFin = appCode.indexOf('function pzIdeaBind()', iCargar);
  const cargarSrc = appCode.slice(iCargar, iCargarFin);
  t(cargarSrc.includes('esperas') && cargarSrc.includes('vigente'), '1d [FIX] pzIdeaCargar reintenta con esperas y guarda de vigencia');
  t((cargarSrc.match(/api\.get\('\/api\/subir\/idea'\)/g) || []).length === 1 && cargarSrc.includes('PZ_IDEA.cargada = true;'),
    '1e [FIX] un solo punto de pedido, que marca cargada al lograr la verdad');
  const resetOk = /PZ_IDEA\.idea = null; PZ_IDEA\.ejemplos = null; PZ_IDEA\.busy = false; PZ_IDEA\.cargada = false;/.test(appCode);
  t(resetOk, '1f [FIX] subirView resetea también cargada (cada render arranca sin verdad)');
  t((appCode.match(/PZ_IDEA\.cargada = true;/g) || []).length >= 3, '1g [FIX] enviar y responder también dejan la verdad marcada (sus POST son verdad del servidor)');
}

(async () => {
  let pw = null;
  for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
    path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
    try { pw = require(cand); break; } catch (e) {}
  }
  t(!!pw, 'C0 playwright-core disponible');
  if (!pw) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }
  let exe = null;
  try {
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      const p = path.join(basePw, dir, 'chrome-linux', 'chrome');
      if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
      const p2 = path.join(basePw, dir, 'chrome-linux64', 'chrome');
      if (dir.startsWith('chromium') && fs.existsSync(p2)) { exe = p2; break; }
    }
  } catch (e) {}
  t(!!exe, 'C0b chromium disponible', exe || 'sin exe');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-subir-idea-persiste-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  function boot() {
    const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: NM };
    const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', (d) => { process.stderr.write('[srv] ' + d); });
    return child;
  }
  async function waitUp() {
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    return false;
  }
  function killPid(child) {
    return new Promise((resolve) => {
      if (!child || child.killed) return resolve();
      child.once('exit', () => resolve());
      try { child.kill('SIGTERM'); } catch (e) { resolve(); }
      setTimeout(resolve, 5000);
    });
  }
  async function req(method, p, body, cookie) {
    const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
  }

  console.log('== Boot + semilla ==');
  const child = boot();
  t(await waitUp(), 'B0 el servidor levanta');
  const users = {};
  for (const tag of ['a', 'b']) {
    const email = `idea-persiste-${tag}@test.local`;
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    users[tag] = { email, cookie: cab, name: cab.split('=')[0], value: cab.slice(cab.split('=')[0].length + 1) };
    t(!!users[tag].value && reg.status < 300, `B1 registro ${tag} con sesión`, String(reg.status));
  }
  let postA = 0;
  {
    const db = new DatabaseSync(dbPath);
    for (const tag of ['a', 'b']) {
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(users[tag].email);
      users[tag].uid = Number(u && u.id);
      db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(users[tag].uid, TZ);
    }
    const dgA = { productos: [{ nombre: 'Zapatillas Volt', precio: '$65.000' }], servicios: [], promos: [], protagonista: 'Zapatillas Volt', temas_feed: [] };
    db.prepare('INSERT INTO client_digest (user_id, digest_json) VALUES (?, ?)').run(users.a.uid, JSON.stringify(dgA));
    const manana = shiftYmd(ymdInTz(new Date(), TZ), 1);
    const ins = db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, scheduled_at) VALUES (?,?,?,?,?,?)")
      .run(users.a.uid, '/media/volt.jpg', 'la Volt, la chunky de todos los días', 'scheduled', 'image', zonedWallToUtc(manana, '19:00', TZ));
    postA = Number(ins.lastInsertRowid);
    db.close();
  }
  // A: idea enviada y RESUELTA con el posteo (el caso del dueño).
  const envA = await req('POST', '/api/subir/idea', { text: 'quiero que el posteo de mañana sea de las Zapatillas Volt' }, users.a.cookie);
  t(envA.json && envA.json.ok && envA.json.idea && envA.json.idea.estado === 'recibida', 'B2 A envía su idea');
  const cola = await req('GET', '/api/admin/support/conserje/pedidos-voz?limit=60&token=' + ADMIN_TOKEN);
  const pedA = ((cola.json && cola.json.pedidos) || []).find((p) => p.user_id === users.a.uid);
  const resA = await req('POST', '/api/admin/support/conserje/pedidos-voz/resolver-idea?token=' + ADMIN_TOKEN, { message_id: pedA && pedA.id, post_id: postA });
  t(resA.json && resA.json.ok, 'B3 la idea de A queda resuelta con su posteo');
  const getA = await req('GET', '/api/subir/idea', null, users.a.cookie);
  t(getA.json && getA.json.idea && getA.json.idea.estado === 'resuelta' && getA.json.idea.posteo && getA.json.idea.posteo.id === postA,
    'E0 [verdad] GET /api/subir/idea devuelve la idea resuelta de A con su posteo');

  const browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });
  async function nuevaPagina(user) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addCookies([{ name: user.name, value: user.value, url: BASE }]);
    const page = await ctx.newPage();
    return { ctx, page };
  }
  async function estadoTarjeta(page) {
    return page.evaluate(() => {
      const el = document.getElementById('pzIdeaCard');
      if (!el) return { cara: 'sin-tarjeta', texto: '' };
      const h = el.innerHTML || '';
      const cara = h.includes('pz-idea-hilo') ? 'hilo' : (h.includes('pzIdeaTexto') ? 'virgen' : (h.trim() === '' ? 'vacia' : 'otra'));
      return { cara, texto: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 220) };
    });
  }
  async function esperarCara(page, cara, ms) {
    const tope = Date.now() + (ms || 12000);
    let ult = null;
    while (Date.now() < tope) {
      ult = await estadoTarjeta(page);
      if (ult.cara === cara) return ult;
      await new Promise((r) => setTimeout(r, 300));
    }
    return ult;
  }

  console.log('== Navegador: cargas frescas ==');
  // A fresco → hilo (el reporte del dueño).
  {
    const { ctx, page } = await nuevaPagina(users.a);
    await page.goto(BASE + '/#/app/subir', { waitUntil: 'load' });
    const est = await esperarCara(page, 'hilo', 15000);
    t(est.cara === 'hilo' && /Listo/.test(est.texto) && /Zapatillas Volt/.test(est.texto),
      'A1 [FIX] A abre Subir fresco y la tarjeta es el HILO de su idea resuelta', JSON.stringify(est).slice(0, 220));
    const resp = await page.evaluate(() => !!document.getElementById('pzIdeaRespTexto'));
    t(resp, 'A2 en el estado hilo sigue el campo para seguir la conversación (Responder)');
    await page.reload({ waitUntil: 'load' });
    const est2 = await esperarCara(page, 'hilo', 15000);
    t(est2.cara === 'hilo', 'A3 tras recargar la página, el hilo sigue (no vuelve a virgen)', JSON.stringify(est2).slice(0, 160));
    await ctx.close();
  }
  // B fresco → virgen (0 ideas: la cara de hoy, intacta).
  {
    const { ctx, page } = await nuevaPagina(users.b);
    await page.goto(BASE + '/#/app/subir', { waitUntil: 'load' });
    const est = await esperarCara(page, 'virgen', 15000);
    t(est.cara === 'virgen' && /podés pedirme cosas así/.test(est.texto) && /Enviar idea/.test(est.texto),
      'B1 [FIX] B (sin ideas) abre fresco y ve la cara virgen de siempre', JSON.stringify(est).slice(0, 200));
    await ctx.close();
  }
  // C: la primera GET de la idea FALLA (red al reabrir) → el reintento
  // rescata el hilo; la tarjeta jamás se asienta en virgen.
  {
    const { ctx, page } = await nuevaPagina(users.a);
    let intentos = 0;
    await page.route('**/api/subir/idea', async (route) => {
      if (route.request().method() === 'GET') { intentos++; if (intentos === 1) { await route.abort(); return; } }
      await route.continue();
    });
    await page.goto(BASE + '/#/app/subir', { waitUntil: 'load' });
    const est = await esperarCara(page, 'hilo', 20000);
    t(intentos >= 2 && est.cara === 'hilo',
      'C1 [FIX] con la primera GET caída, el reintento trae el hilo (en la base queda virgen)', 'intentos=' + intentos + ' ' + JSON.stringify(est).slice(0, 180));
    await ctx.close();
  }
  // D: enviar desde la cara virgen sigue andando y PERSISTE al recargar.
  {
    const { ctx, page } = await nuevaPagina(users.b);
    await page.goto(BASE + '/#/app/subir', { waitUntil: 'load' });
    const est0 = await esperarCara(page, 'virgen', 15000);
    t(est0.cara === 'virgen', 'D0 B parte de la cara virgen');
    await page.evaluate(() => {
      const ta = document.getElementById('pzIdeaTexto');
      ta.value = 'quiero avisar la promo del sábado a la mañana';
      document.getElementById('pzIdeaEnviar').click();
    });
    const est1 = await esperarCara(page, 'hilo', 15000);
    t(est1.cara === 'hilo' && /Recibida/.test(est1.texto), 'D1 [FIX] enviar la idea pinta el acuse en el acto (sin regresión del envío)', JSON.stringify(est1).slice(0, 200));
    const getB = await req('GET', '/api/subir/idea', null, users.b.cookie);
    t(getB.json && getB.json.idea && /promo del sábado/.test(getB.json.idea.texto || ''), 'D2 la idea quedó guardada del lado servidor');
    await page.reload({ waitUntil: 'load' });
    const est2 = await esperarCara(page, 'hilo', 15000);
    t(est2.cara === 'hilo' && /Recibida/.test(est2.texto), 'D3 [FIX] tras recargar, la idea recién enviada SIGUE en la tarjeta (persiste)', JSON.stringify(est2).slice(0, 200));
    await ctx.close();
  }

  await browser.close();
  await killPid(child);
  try { child.kill('SIGKILL'); } catch (e) {}
  console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`);
  if (fails.length) { console.log('Fallaron:', fails.join(' | ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
