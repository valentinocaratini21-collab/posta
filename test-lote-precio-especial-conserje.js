#!/usr/bin/env node
/* LOTE PRECIO-ESPECIAL-CONSERJE (pedido de Valentino, chat Posty,
   30/11 ~17:30: vender en persona en Argentina y poder dejarle a
   cada negocio un precio más barato, fijado A MANO desde el
   conserje).
   SPEC CERRADA:
   - La ficha del cliente en el conserje gana la sección «Precio»:
     el precio EFECTIVO del negocio, el control para fijar un
     PRECIO ESPECIAL (monto + nota opcional) y «volver al precio
     estándar». Solo admin; el cliente nunca ve el control ni la nota.
   - Dato: users.precio_especial (+ moneda, nota, quién, cuándo,
     estado de sincronización) y el registro en
     precio_especial_historial (anterior → nuevo), visible en la ficha.
   - La moneda es la de cobro del negocio (business_country manda):
     AR → ARS por Mercado Pago; el resto → USD por Stripe. El
     especial solo manda si su moneda coincide con la de cobro.
   - Cobro: el especial reemplaza la base (fundador o estándar) y
     suprime los multiplicadores automáticos: plans?unico=1 lo
     devuelve, el subscribe de MP crea la preaprobación por ese
     monto (guardando la base SIN especial para la restauración) y
     el checkout de Stripe cobra con un precio propio por monto
     (ensureEspecialPrice, lookup esp_<cents>); si el precio
     especial de Stripe no se puede resolver, el checkout FALLA en
     vez de cobrar otro monto.
   - Suscripción viva: al fijar/quitar se sincroniza en el acto
     (MP: PUT + relectura de verificación; Stripe: cambio de precio
     sin prorrateo). Si el riel no lo aplica, queda
     precio_especial_sync='pendiente' y la ficha lo dice en humano.
     Las conciliaciones automáticas (billing-sync, referidos,
     stripe-billing) NO mueven el monto con especial activo y
     atienden la sincronización pendiente como reintento durable.
   - Convivencia: el especial gana sobre fundador y sobre el
     segundo negocio; quitarlo vuelve al precio que le corresponda.
   - Validación: monto > 0; ARS entero; USD hasta 2 decimales;
     tope 10× el estándar con error humano.
   §A estáticos · §B API con boot real y stub de red de MP
   (fijar/ver/cobrar/quitar, suscripción viva que acepta y que
   rechaza, validaciones, control sin especial intacto) · §C
   módulos directos: Stripe con cliente falso (precio especial,
   checkout con ese precio, sync de la suscripción viva,
   conciliación que no toca al especial y restaura al quitarlo) y
   billing-sync (guarda + reintento de la sincronización). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-precio-especial');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NM = fs.existsSync('/home/hatch/workspace/posta/node_modules')
  ? '/home/hatch/workspace/posta/node_modules' : path.join(ROOT, 'node_modules');

// ===================== MODO SIEMBRA (§B) =====================
if (process.env.PRECIO_SEED === '1') {
  const DATA = process.env.DATA_DIR;
  const db = require('./db');
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const mkUser = (email, extra) => {
    const r = db.prepare("INSERT INTO users (email, password_hash, plan_status, lang) VALUES (?,?, 'trial', 'es')").run(email, hash);
    const uid = Number(r.lastInsertRowid);
    if (extra) db.prepare(`UPDATE users SET ${extra} WHERE id = ?`).run(uid);
    db.prepare("INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, 'America/Argentina/Buenos_Aires', 0)").run(uid);
    db.prepare("INSERT INTO profiles (user_id, business_name, description, ig_username, ig_connected) VALUES (?, ?, 'Negocio de la suite de precio especial, con su producto real y su clientela del barrio.', ?, 1)")
      .run(uid, 'Negocio Suite ' + uid, 'suite_' + uid);
    return uid;
  };
  const now = Date.now();
  const ids = {};
  ids.ar = mkUser('ar@suite.local', `business_country = 'AR', trial_started_at = ${now - 3600000}, trial_ends_at = ${now + 3 * 86400000}`);
  ids.us = mkUser('us@suite.local', `business_country = 'US', trial_started_at = ${now - 3600000}, trial_ends_at = ${now + 3 * 86400000}`);
  ids.plain = mkUser('plain@suite.local', `business_country = 'AR', trial_started_at = ${now - 3600000}, trial_ends_at = ${now + 3 * 86400000}`);
  ids.founder = mkUser('founder@suite.local', `business_country = 'US', trial_started_at = ${now - 3600000}, trial_ends_at = ${now + 3 * 86400000}, founder_number = 7, founder_price = 149, founder_currency = 'USD', founder_plan = 'posty', founder_price_at = ${now - 86400000}`);
  ids.live = mkUser('live@suite.local', `business_country = 'AR', plan_status = 'active', mp_preapproval_id = 'pre_live_1', mp_base_amount = 324000, mp_mult = 1`);
  ids.livestripe = mkUser('livestripe@suite.local', `business_country = 'US', plan_status = 'active', stripe_subscription_id = 'sub_live_1'`);
  fs.writeFileSync(path.join(DATA, 'ids.json'), JSON.stringify(ids));
  console.log('SEED ok', JSON.stringify(ids));
  process.exit(0);
}

// ===================== MODO §C · STRIPE CON CLIENTE FALSO =====================
if (process.env.PRECIO_C_STRIPE === '1') {
  (async () => {
    const out = [];
    const t = (cond, label, extra) => out.push({ cond: !!cond, label, extra: extra == null ? '' : String(extra) });
    const db = require('./db');
    const sb = require('./stripe-billing');
    const { PLAN_UNICO } = require('./config/plans');
    const priceStore = new Map();
    let priceSeq = 0;
    const created = { prices: [], updates: [], sessions: [] };
    const subs = {
      sub_1: { id: 'sub_1', status: 'active', items: { data: [{ id: 'si_1', price: { id: 'price_viejo_1', unit_amount: 19900, lookup_key: 'posty_us_posty_monthly' } }] } },
      sub_2: { id: 'sub_2', status: 'active', items: { data: [{ id: 'si_2', price: { id: 'price_viejo_2', unit_amount: 19900, lookup_key: 'posty_us_posty_monthly' } }] } },
    };
    const fake = {
      prices: {
        list: async ({ lookup_keys }) => { const p = priceStore.get(lookup_keys[0]); return { data: p ? [p] : [] }; },
        create: async (params) => { const p = { id: 'price_fake_' + (++priceSeq), ...params }; if (params.lookup_key) priceStore.set(params.lookup_key, p); created.prices.push(params); return p; },
      },
      products: { create: async () => ({ id: 'prod_fake' }) },
      customers: { list: async () => ({ data: [] }), create: async () => ({ id: 'cus_fake' }) },
      checkout: { sessions: { create: async (params) => { created.sessions.push(params); return { id: 'cs_fake', url: 'https://stripe.stub/checkout' }; } } },
      subscriptions: {
        retrieve: async (id) => subs[id],
        update: async (id, params) => {
          created.updates.push({ id, params });
          const np = [...priceStore.values()].find((p) => p.id === params.items[0].price);
          if (np) subs[id].items.data[0].price = np;
          return subs[id];
        },
      },
    };
    // C1 · el precio especial de Stripe: monto exacto, lookup propio.
    const espId = await sb.ensureEspecialPrice(fake, PLAN_UNICO, 149.99);
    const espParams = created.prices.find((p) => p.lookup_key === 'posty_us_posty_esp_14999');
    t(espParams && espParams.unit_amount === 14999 && espParams.currency === 'usd' && espParams.metadata && espParams.metadata.especial === '1',
      'C1 · ensureEspecialPrice crea el precio por US$ 149.99 exactos (14999¢, lookup esp_, metadata especial)', JSON.stringify(espParams));
    const nEsp = created.prices.filter((p) => String(p.lookup_key || '').includes('_esp_')).length;
    const espId2 = await sb.ensureEspecialPrice(fake, PLAN_UNICO, 149.99);
    t(espId2 === espId && created.prices.filter((p) => String(p.lookup_key || '').includes('_esp_')).length === nEsp,
      'C1b · el precio especial es idempotente por monto (lookup_key): no duplica');
    t(sb.planIdFromLookupKey('posty_us_posty_esp_14999') === 'posty', 'C1c · planIdFromLookupKey reconoce el precio especial como plan posty');
    // C2 · el checkout con el precio especial: la sesión nace con ESE precio.
    const rLibre = db.prepare("INSERT INTO users (email, password_hash, plan_status, lang) VALUES ('libre@c.local', 'x', 'trial', 'en')").run();
    const uidLibre = Number(rLibre.lastInsertRowid);
    const out2 = await sb.createCheckout(db, fake, { user: { id: uidLibre, email: 'libre@c.local' }, plan: PLAN_UNICO, baseUrl: 'http://suite.local', trialEndSec: null, priceId: espId });
    const ses = created.sessions[created.sessions.length - 1];
    t(!!out2.url && ses && ses.line_items && ses.line_items[0].price === espId && ses.subscription_data.metadata.plan_id === 'posty',
      'C2 · createCheckout con el precio especial: la sesión cobra ese precio y el plan viaja en la metadata', JSON.stringify(ses && ses.line_items));
    // C3 · la suscripción viva: aplicar el especial y la guarda de la conciliación.
    const rLive = db.prepare("INSERT INTO users (email, password_hash, plan_status, lang, stripe_subscription_id, precio_especial, precio_especial_moneda) VALUES ('live@c.local', 'x', 'active', 'en', 'sub_1', 120, 'USD')").run();
    const uidLive = Number(rLive.lastInsertRowid);
    const rPlain = db.prepare("INSERT INTO users (email, password_hash, plan_status, lang, stripe_subscription_id) VALUES ('plain@c.local', 'x', 'active', 'en', 'sub_2')").run();
    const uidPlain = Number(rPlain.lastInsertRowid);
    sb._setClient(fake);
    const rApl = await sb.aplicarPrecioEspecialVivo(db, uidLive, () => 1);
    const upd1 = created.updates.filter((u) => u.id === 'sub_1');
    t(rApl.estado === 'aplicado' && upd1.length === 1 && upd1[0].params.proration_behavior === 'none'
      && subs.sub_1.items.data[0].price.unit_amount === 12000,
      'C3 · aplicarPrecioEspecialVivo: la suscripción viva pasa a US$ 120 sin prorrateo', JSON.stringify(rApl));
    created.updates.length = 0;
    await sb.reconcileDiscountPrices(db, () => 0.5);
    const updLive2 = created.updates.filter((u) => u.id === 'sub_1');
    const updPlain2 = created.updates.filter((u) => u.id === 'sub_2');
    t(updLive2.length === 0, 'C4 · la conciliación automática NO toca la suscripción con precio especial (manda la mano del dueño)');
    t(updPlain2.length === 1 && subs.sub_2.items.data[0].price.unit_amount === 9950,
      'C4b · la conciliación sigue viva para los demás: el control con mult 0.5 pasa a US$ 99.50', JSON.stringify(subs.sub_2.items.data[0].price));
    // C5 · quitar el especial con sync pendiente: la conciliación restaura el catálogo.
    db.prepare("UPDATE users SET precio_especial = NULL, precio_especial_moneda = '', precio_especial_sync = 'pendiente' WHERE id = ?").run(uidLive);
    created.updates.length = 0;
    await sb.reconcileDiscountPrices(db, () => 1);
    const rowLive = db.prepare('SELECT precio_especial_sync FROM users WHERE id = ?').get(uidLive);
    t(subs.sub_1.items.data[0].price.unit_amount === 19900 && rowLive && rowLive.precio_especial_sync === '',
      'C5 · al quitar el especial, la conciliación restaura el precio de catálogo (US$ 199) y limpia la sync pendiente',
      JSON.stringify({ price: subs.sub_1.items.data[0].price, sync: rowLive }));
    console.log('CJSON:' + JSON.stringify(out));
    process.exit(0);
  })().catch((e) => { console.log('CJSON:' + JSON.stringify([{ cond: false, label: 'C · el hijo de Stripe explotó', extra: String(e && e.stack || e) }])); process.exit(0); });
}

// ===================== MODO §C · BILLING-SYNC (MP) =====================
if (process.env.PRECIO_C_SYNC === '1') {
  (async () => {
    const out = [];
    const t = (cond, label, extra) => out.push({ cond: !!cond, label, extra: extra == null ? '' : String(extra) });
    let mpAmount = 324000, calls = 0, puts = 0;
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (!u.startsWith('https://api.mercadopago.com')) throw new Error('red no esperada en el hijo: ' + u);
      calls++;
      const method = opts.method || 'GET';
      let body = null; try { body = opts.body ? JSON.parse(opts.body) : null; } catch (e) {}
      if (method === 'PUT') { puts++; mpAmount = body.auto_recurring.transaction_amount; return new Response(JSON.stringify({ id: 'pre_x', status: 'authorized' }), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
      return new Response(JSON.stringify({ id: 'pre_x', status: 'authorized', auto_recurring: { transaction_amount: mpAmount, currency_id: 'ARS' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    process.env.MP_ACCESS_TOKEN = '<redacted>' + '1234567890';
    const db = require('./db');
    const bs = require('./billing-sync');
    const r = db.prepare("INSERT INTO users (email, password_hash, plan_status, lang, mp_preapproval_id, mp_base_amount, mp_mult, precio_especial, precio_especial_moneda) VALUES ('sync@c.local', 'x', 'active', 'es', 'pre_x', 324000, 1, 200000, 'ARS')").run();
    const uid = Number(r.lastInsertRowid);
    const r1 = await bs.reconcileUser(db, uid);
    t(r1.reason === 'precio-especial' && calls === 0, 'C6 · billing-sync NO toca el monto con especial activo (ni siquiera lee MP)', JSON.stringify(r1));
    db.prepare("UPDATE users SET precio_especial_sync = 'pendiente' WHERE id = ?").run(uid);
    const r2 = await bs.reconcileUser(db, uid);
    const row = db.prepare('SELECT precio_especial_sync FROM users WHERE id = ?').get(uid);
    t(r2.reason === 'sync-aplicada' && puts === 1 && mpAmount === 200000 && row.precio_especial_sync === 'aplicado',
      'C7 · con sync pendiente, billing-sync aplica el especial a la suscripción viva y lo deja registrado', JSON.stringify(r2));
    console.log('CJSON:' + JSON.stringify(out));
    process.exit(0);
  })().catch((e) => { console.log('CJSON:' + JSON.stringify([{ cond: false, label: 'C · el hijo de billing-sync explotó', extra: String(e && e.stack || e) }])); process.exit(0); });
}

// ===================== §A · ESTÁTICOS =====================
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const DBJS = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const BS = fs.readFileSync(path.join(ROOT, 'billing-sync.js'), 'utf8');
const SB = fs.readFileSync(path.join(ROOT, 'stripe-billing.js'), 'utf8');
const CJ = fs.readFileSync(path.join(ROOT, 'public', 'conserje.js'), 'utf8');
const CH = fs.readFileSync(path.join(ROOT, 'public', 'conserje.html'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos y forma —');
ok(SRV.includes("const BUILD_ID = '20261105-v1446'"), 'A1 · BUILD de server.js en v1446');
ok(APP.includes("const PZ_BUILD = '20261105-v1446'"), 'A2 · PZ_BUILD de app.js en v1446 (paridad)');
ok(IDX.includes('app.js?v=1026'), 'A3 · index ES sirve app.js?v=1026');
ok(CH.includes('/conserje.js?v=35'), 'A4 · conserje.html sirve conserje.js?v=35');
ok(DBJS.includes('ADD COLUMN precio_especial REAL') && DBJS.includes('ADD COLUMN precio_especial_moneda') && DBJS.includes('ADD COLUMN precio_especial_sync')
  && DBJS.includes('CREATE TABLE IF NOT EXISTS precio_especial_historial'), 'A5 · db.js: columnas del especial + tabla de historial');
ok(SRV.includes('function monedaCobroDe(') && SRV.includes('function precioEspecialDe(') && SRV.includes('function precioEspecialPara(')
  && SRV.includes('function baseSinEspecialDe(') && SRV.includes('function precioFichaDe(') && SRV.includes('function sincronizarPrecioVivo('),
  'A6 · server.js: helpers del precio especial');
ok(SRV.includes("app.get('/api/admin/conserje/precio-especial'") && SRV.includes("app.post('/api/admin/conserje/precio-especial'"),
  'A7 · endpoints admin GET/POST /api/admin/conserje/precio-especial');
ok(SRV.includes("error: 'monto_invalido'") && SRV.includes("error: 'monto_decimales'") && SRV.includes("error: 'monto_tope'")
  && SRV.includes('El precio tiene que ser mayor a cero.') && SRV.includes('supera 10 veces el precio estándar'),
  'A8 · validación con errores humanos (mayor a cero, decimales por moneda, tope 10×)');
ok(SRV.includes('p.precio_especial = true') && SRV.includes('precioEspecialPara(uidP, monedaP)'), 'A9 · plans?unico=1 devuelve el especial con su marca');
ok(SRV.includes('especialMp = precioEspecialPara(user.id') && SRV.includes('price: especialMp.monto'), 'A10 · subscribe MP: la preaprobación nace por el monto especial');
ok(SRV.includes('especialPriceId = await stripeBilling.ensureEspecialPrice') && SRV.includes('no se pudo preparar tu precio especial'),
  'A11 · checkout Stripe: precio especial con precedencia y FALLA si no se resuelve (nunca cobra otro monto)');
ok(SRV.includes("reason: 'precio-especial'"), 'A12 · revalidateReferralDiscount no toca el monto con especial en pesos');
ok(BS.includes("reason: 'precio-especial'") && BS.includes("reason: 'sync-aplicada'"), 'A13 · billing-sync: guarda del especial + reintento de sincronización pendiente');
ok(SB.includes('async function ensureEspecialPrice(') && SB.includes('esp_') && SB.includes('async function aplicarPrecioEspecialVivo(')
  && SB.includes('desc_\\d+|esp_\\d+'), 'A14 · stripe-billing: precio especial (lookup esp_), sync de la viva y planIdFromLookupKey lo reconoce');
ok(CJ.includes('function mPrecioHtml(') && CJ.includes('function cargarPrecio(') && CJ.includes('data-pe-guardar') && CJ.includes('data-pe-quitar')
  && CJ.includes('Volver al precio estándar'), 'A15 · conserje.js: la sección «Precio» con guardar y volver al estándar');
ok(CJ.includes('Este negocio ya está pagando: el precio especial aplica cuando se re-suscriba.'),
  'A16 · la línea honesta de la suscripción viva está en la ficha');
ok(CH.includes('.pe-form') && CH.includes('.pe-hist'), 'A17 · conserje.html: CSS de la sección «Precio»');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1829, 'A18 · censo de funciones de app.js: 1829 (idéntico a la base: este lote solo mueve el sello PZ_BUILD)', 'conteo=' + fns.size);
}

// ===================== BOOT helpers =====================
async function boot(port, dataDir, mediaDir, extraEnv) {
  // Puerto ocupado = hay un boot ajeno (o un resto de una corrida
  // anterior): frenar en voz alta en vez de testear contra el
  // servidor equivocado (la lección de las suites con puerto fijo).
  try { const previa = await fetch(`http://127.0.0.1:${port}/api/version`); if (previa.ok) throw new Error('puerto ' + port + ' OCUPADO por otro boot: freno antes de testear contra el servidor equivocado'); } catch (e) { if (/OCUPADO/.test(e.message)) throw e; }
  fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(mediaDir, { recursive: true });
  const child = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM, ...(extraEnv || {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(base + '/api/version'); if (r.ok) return { child, base, log: () => log }; } catch (e) {}
    await sleep(500);
  }
  throw new Error('el servidor no levantó en :' + port + ' — ' + log.slice(-500));
}
async function j(base, p, opts) {
  const r = await fetch(base + p, opts);
  let body = null; try { body = await r.json(); } catch (e) {}
  let cookies = [];
  try { cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []; } catch (e) {}
  return { status: r.status, body, cookie: cookies.map((c) => c.split(';')[0]).join('; ') };
}
async function loginCookie(base, email) {
  const r = await j(base, '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'suite-pass' }),
  });
  return r.cookie;
}
const killPid = (pid) => { try { process.kill(pid, 'SIGTERM'); } catch (e) {} };
// Esperar a que el boot muera DE VERDAD (el puerto libre): un
// SIGTERM con conexiones keep-alive vivas puede tardar, y un resto
// escuchando contamina la corrida siguiente. Si no muere, SIGKILL
// al PID exacto.
async function matarBoot(child, port) {
  const vivo = () => { try { process.kill(child.pid, 0); return true; } catch (e) { return false; } };
  killPid(child.pid);
  for (let i = 0; i < 25 && vivo(); i++) await sleep(400);
  if (vivo()) { try { process.kill(child.pid, 'SIGKILL'); } catch (e) {} }
  for (let i = 0; i < 10 && vivo(); i++) await sleep(300);
}
const ADM = '?token=suite-token';
const HADM = { 'content-type': 'application/json' };

// ===================== MAIN =====================
(async () => {
  // ---------- §B · API con boot real + stub de red de MP ----------
  console.log('\n— B. API del precio especial con boot real (stub de MP) —');
  const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'precio-b-'));
  const dataB = path.join(dirB, 'data');
  fs.mkdirSync(dataB, { recursive: true });
  execFileSync('node', [__filename], { env: { ...process.env, PRECIO_SEED: '1', DATA_DIR: dataB, NODE_PATH: NM }, stdio: 'inherit' });
  const IDS = JSON.parse(fs.readFileSync(path.join(dataB, 'ids.json'), 'utf8'));
  // El stub de MP: stateful (el monto de cada preapproval vive en un
  // archivo que la suite también escribe) y con un flag para que el
  // PUT falle — así se prueba la sincronización de la suscripción
  // viva en sus dos caminos reales (aplica / no aplica).
  const stubPath = path.join(dirB, 'mp-stub.js');
  const stubLog = path.join(dirB, 'mp-log.jsonl');
  const stubState = path.join(dirB, 'mp-state.json');
  fs.writeFileSync(stubState, JSON.stringify({ failPut: false, subs: { pre_live_1: { status: 'authorized', amount: 324000 } } }));
  fs.writeFileSync(stubPath, `
const fs = require('fs');
const origFetch = globalThis.fetch;
const STATE = process.env.MP_STUB_STATE;
const LOG = process.env.MP_STUB_LOG;
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch (e) { return { failPut: false, subs: {} }; } };
const writeState = (s) => { try { fs.writeFileSync(STATE, JSON.stringify(s)); } catch (e) {} };
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.mercadopago.com')) {
    let body = null;
    try { body = opts.body ? JSON.parse(opts.body) : null; } catch (e) {}
    const method = opts.method || 'GET';
    try { fs.appendFileSync(LOG, JSON.stringify({ url: u, method, body }) + '\\n'); } catch (e) {}
    const mId = u.match(/\\/preapproval\\/([^/?]+)$/);
    const st = readState();
    if (method === 'POST' && u.endsWith('/preapproval')) {
      const id = 'pre_stub_' + Math.random().toString(36).slice(2, 8);
      st.subs[id] = { status: 'pending', amount: body && body.auto_recurring ? body.auto_recurring.transaction_amount : 0 };
      writeState(st);
      return new Response(JSON.stringify({ id, init_point: 'https://mp.stub/checkout?preapproval_id=' + id, status: 'pending' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (mId && method === 'GET') {
      const s = st.subs[mId[1]] || { status: 'authorized', amount: 0 };
      return new Response(JSON.stringify({ id: mId[1], status: s.status, auto_recurring: { transaction_amount: s.amount, currency_id: 'ARS' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (mId && method === 'PUT') {
      if (st.failPut) return new Response(JSON.stringify({ message: 'stub: rechazo' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      if (body && body.auto_recurring && body.auto_recurring.transaction_amount) {
        st.subs[mId[1]] = st.subs[mId[1]] || { status: 'authorized', amount: 0 };
        st.subs[mId[1]].amount = body.auto_recurring.transaction_amount;
        writeState(st);
      }
      return new Response(JSON.stringify({ id: mId[1], status: 'authorized' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return origFetch(url, opts);
};
`);
  const leerStub = () => { try { return fs.readFileSync(stubLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
  const leerState = () => JSON.parse(fs.readFileSync(stubState, 'utf8'));
  const escribirState = (s) => fs.writeFileSync(stubState, JSON.stringify(s));
  const PORT_B = 36000 + Math.floor(Math.random() * 400);
  const B = await boot(PORT_B, dataB, path.join(dirB, 'media'), {
    OPENAI_API_KEY: '', MP_ACCESS_TOKEN: 'test-mp-token-1234567890',
    MP_STUB_LOG: stubLog, MP_STUB_STATE: stubState, NODE_OPTIONS: `--require ${stubPath}`,
  });
  const ficha = (uid) => j(B.base, `/api/admin/conserje/precio-especial${ADM}&user_id=${uid}`);
  const fijar = (uid, body) => j(B.base, `/api/admin/conserje/precio-especial${ADM}`, { method: 'POST', headers: HADM, body: JSON.stringify({ user_id: uid, ...body }) });
  try {
    // B1 · la ficha sin especial: el efectivo es el estándar.
    const f0 = await ficha(IDS.ar);
    ok(f0.status === 200 && f0.body.precio && f0.body.precio.moneda === 'ARS' && f0.body.precio.estandar === 324000
      && f0.body.precio.efectivo === 324000 && f0.body.precio.especial === null && f0.body.precio.pagando === false,
      'B1 · ficha AR sin especial: moneda ARS, efectivo = estándar $324.000', f0.body && f0.body.precio);
    // B2 · sin token admin no hay puerta.
    const sinTok = await j(B.base, `/api/admin/conserje/precio-especial?user_id=${IDS.ar}`);
    ok(sinTok.status === 403, 'B2 · sin token admin, la puerta del precio especial no abre (403)', sinTok.status);
    // B3 · fijar el especial a un negocio AR.
    const f1 = await fijar(IDS.ar, { monto: 200000, nota: 'venta en persona' });
    ok(f1.status === 200 && f1.body.ok && f1.body.precio.especial && f1.body.precio.especial.monto === 200000
      && f1.body.precio.especial.moneda === 'ARS' && f1.body.precio.especial.nota === 'venta en persona'
      && f1.body.precio.efectivo === 200000 && f1.body.sync === 'sin_viva'
      && f1.body.precio.historial.length === 1 && f1.body.precio.historial[0].anterior === null && f1.body.precio.historial[0].nuevo === 200000,
      'B3 · fijar $200.000 a un AR: efectivo y registro (anterior → nuevo) al día', f1.body && f1.body.precio);
    // B4 · «Mi plan» del negocio muestra el especial (aunque su aparato diga US).
    const ckAr = await loginCookie(B.base, 'ar@suite.local');
    ok(!!ckAr, 'B4a · login del negocio AR');
    const plAr = await j(B.base, '/api/billing/plans?country=US&unico=1', { headers: { cookie: ckAr } });
    const planAr = plAr.body && plAr.body.plans && plAr.body.plans[0];
    ok(planAr && planAr.price === 200000 && planAr.currency === 'ARS' && planAr.precio_especial === true && planAr.price_label === '$200.000',
      'B4 · plans?unico=1 con sesión AR devuelve el especial en ARS (el negocio manda sobre el aparato)', plAr.body && plAr.body.plans);
    // B5 · el subscribe de MP crea la preaprobación POR EL ESPECIAL y
    // guarda la base SIN especial (la restauración queda armada).
    const sub1 = await j(B.base, '/api/billing/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: ckAr },
      body: JSON.stringify({ plan: 'posty', country: 'AR', payer_email: 'ar@suite.local', agente: 'posty' }),
    });
    const posts1 = leerStub().filter((c) => c.method === 'POST' && c.url.endsWith('/preapproval'));
    const body1 = posts1.length ? posts1[posts1.length - 1].body : null;
    ok(sub1.status === 200 && sub1.body && sub1.body.precio_especial === 200000 && body1 && body1.auto_recurring
      && body1.auto_recurring.transaction_amount === 200000 && body1.auto_recurring.currency_id === 'ARS',
      'B5 · EL COBRO MP: la preaprobación nace por $200.000 ARS (el especial exacto)', body1);
    {
      const { DatabaseSync } = require('node:sqlite');
      const dbR = new DatabaseSync(path.join(dataB, 'posta.db'), { readOnly: true });
      const row = dbR.prepare('SELECT mp_base_amount, mp_mult FROM users WHERE id = ?').get(IDS.ar);
      dbR.close();
      ok(row && Number(row.mp_base_amount) === 324000 && Number(row.mp_mult) === 1,
        'B5b · la base guardada para conciliar es la SIN especial ($324.000 × 1): quitar el especial restaura solo', row);
    }
    // B6 · validaciones con error humano.
    const v0 = await fijar(IDS.ar, { monto: 0 });
    ok(v0.status === 400 && v0.body.error === 'monto_invalido' && /mayor a cero/.test(v0.body.texto || ''), 'B6a · monto 0: frena con aviso humano', v0.body);
    const vDec = await fijar(IDS.ar, { monto: 200000.5 });
    ok(vDec.status === 400 && vDec.body.error === 'monto_decimales', 'B6b · pesos con centavos: frena (ARS va entero)', vDec.body);
    const vTope = await fijar(IDS.ar, { monto: 4000000 });
    ok(vTope.status === 400 && vTope.body.error === 'monto_tope' && /10 veces/.test(vTope.body.texto || ''), 'B6c · más de 10× el estándar: frena con el tope en humano', vTope.body);
    const fTras = await ficha(IDS.ar);
    ok(fTras.body.precio.especial && fTras.body.precio.especial.monto === 200000, 'B6d · tras los frenos, el especial sigue en $200.000 (nada se movió)');
    // B7 · negocio US: el especial va en USD con centavos.
    const fUs0 = await ficha(IDS.us);
    ok(fUs0.body.precio.moneda === 'USD' && fUs0.body.precio.estandar === 199 && fUs0.body.precio.efectivo === 199,
      'B7a · ficha US sin especial: USD 199 estándar', fUs0.body && fUs0.body.precio);
    const fUs1 = await fijar(IDS.us, { monto: 149.99, nota: 'in-person deal' });
    ok(fUs1.status === 200 && fUs1.body.precio.especial.monto === 149.99 && fUs1.body.precio.especial.moneda === 'USD' && fUs1.body.precio.efectivo === 149.99,
      'B7b · fijar US$ 149.99 a un US: efectivo en USD con centavos', fUs1.body && fUs1.body.precio);
    const ckUs = await loginCookie(B.base, 'us@suite.local');
    const plUs = await j(B.base, '/api/billing/plans?country=US&unico=1', { headers: { cookie: ckUs } });
    const planUs = plUs.body && plUs.body.plans && plUs.body.plans[0];
    ok(planUs && planUs.price === 149.99 && planUs.currency === 'USD' && planUs.precio_especial === true && planUs.price_label === '$149.99',
      'B7c · plans del US devuelve US$ 149.99 con su label', plUs.body && plUs.body.plans);
    const vUsDec = await fijar(IDS.us, { monto: 100.999 });
    ok(vUsDec.status === 400 && vUsDec.body.error === 'monto_decimales', 'B7d · USD con 3 decimales: frena', vUsDec.body);
    // B8 · fundador: el especial gana; al quitarlo vuelve su precio fundador.
    const fFo0 = await ficha(IDS.founder);
    ok(fFo0.body.precio.es_fundador === true && fFo0.body.precio.base === 149 && fFo0.body.precio.efectivo === 149,
      'B8a · fundador sin especial: su efectivo es su precio fundador (US$ 149)', fFo0.body && fFo0.body.precio);
    const fFo1 = await fijar(IDS.founder, { monto: 120 });
    ok(fFo1.body.precio.efectivo === 120 && fFo1.body.precio.especial.monto === 120, 'B8b · el especial (US$ 120) GANA sobre el fundador', fFo1.body && fFo1.body.precio);
    const fFo2 = await fijar(IDS.founder, { quitar: true });
    ok(fFo2.body.precio.especial === null && fFo2.body.precio.efectivo === 149
      && fFo2.body.precio.historial[0].nuevo === null && fFo2.body.precio.historial[0].anterior === 120,
      'B8c · quitar el especial: vuelve a su precio fundador y el registro anota la quita', fFo2.body && fFo2.body.precio);
    // B9 · suscripción MP viva que ACEPTA el cambio: el monto se mueve en el acto.
    const fL1 = await fijar(IDS.live, { monto: 250000, nota: 'ya pagando' });
    const putsL = leerStub().filter((c) => c.method === 'PUT' && c.url.endsWith('/preapproval/pre_live_1'));
    ok(fL1.status === 200 && fL1.body.sync === 'aplicado' && putsL.length >= 1
      && putsL[putsL.length - 1].body.auto_recurring.transaction_amount === 250000
      && leerState().subs.pre_live_1.amount === 250000,
      'B9 · negocio YA pagando en MP: fijar el especial mueve la suscripción viva a $250.000 (PUT + relectura)', { sync: fL1.body && fL1.body.sync, puts: putsL.length });
    const fL2 = await fijar(IDS.live, { quitar: true });
    ok(fL2.body.sync === 'aplicado' && leerState().subs.pre_live_1.amount === 324000 && fL2.body.precio.efectivo === 324000,
      'B9b · quitar el especial a la suscripción viva: vuelve a $324.000 en MP en el acto', { sync: fL2.body && fL2.body.sync });
    // B10 · suscripción MP viva que RECHAZA el cambio: queda pendiente, sin prometer.
    const stF = leerState(); stF.failPut = true; escribirState(stF);
    const fL3 = await fijar(IDS.live, { monto: 260000 });
    ok(fL3.body.sync === 'pendiente' && fL3.body.precio.sync === 'pendiente' && fL3.body.precio.pagando === true
      && leerState().subs.pre_live_1.amount === 324000,
      'B10 · si MP rechaza el PUT, el especial queda PENDIENTE (la ficha lo dice; el monto vivo no se movió)', fL3.body && { sync: fL3.body.sync });
    const stF2 = leerState(); stF2.failPut = false; escribirState(stF2);
    await fijar(IDS.live, { quitar: true });
    // B11 · negocio pagando por Stripe sin Stripe configurado en este
    // boot: el camino honesto también es «pendiente» (la sync real de
    // Stripe se prueba en §C con el cliente falso).
    const fS1 = await fijar(IDS.livestripe, { monto: 99 });
    ok(fS1.body.sync === 'pendiente' && fS1.body.precio.pagando === true && fS1.body.precio.especial.monto === 99,
      'B11 · pagando por Stripe sin riel disponible en el entorno: pendiente honesto, sin prometer', fS1.body && { sync: fS1.body.sync });
    // B12 · el control sin especial no cambia en nada.
    const ckPl = await loginCookie(B.base, 'plain@suite.local');
    const plPl = await j(B.base, '/api/billing/plans?country=AR&unico=1', { headers: { cookie: ckPl } });
    const planPl = plPl.body && plPl.body.plans && plPl.body.plans[0];
    ok(planPl && planPl.price === 324000 && !planPl.precio_especial, 'B12a · control sin especial: plans sigue en $324.000, sin marca', plPl.body && plPl.body.plans);
    const subPl = await j(B.base, '/api/billing/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: ckPl },
      body: JSON.stringify({ plan: 'posty', country: 'AR', payer_email: 'plain@suite.local', agente: 'posty' }),
    });
    const postsPl = leerStub().filter((c) => c.method === 'POST' && c.url.endsWith('/preapproval'));
    const bodyPl = postsPl.length ? postsPl[postsPl.length - 1].body : null;
    ok(subPl.status === 200 && bodyPl && bodyPl.auto_recurring.transaction_amount === 324000,
      'B12b · control sin especial: el subscribe cobra el estándar, como siempre', bodyPl);
    // B13 · vecinas: la vista del cliente y los descuentos siguen sanos.
    const vista = await j(B.base, `/api/admin/conserje/vista/cliente${ADM}&user_id=${IDS.ar}`);
    ok(vista.status === 200 && vista.body && vista.body.ok === true, 'B13a · la vista del cliente del conserje sigue ok');
    const descs = await j(B.base, `/api/admin/conserje/descuentos${ADM}`);
    ok(descs.status === 200 && descs.body && descs.body.ok === true, 'B13b · los descuentos por código del conserje siguen ok');
    // B14 · quitar el especial del AR: su «Mi plan» vuelve al estándar.
    await fijar(IDS.ar, { quitar: true });
    const plAr2 = await j(B.base, '/api/billing/plans?country=AR&unico=1', { headers: { cookie: ckAr } });
    const planAr2 = plAr2.body && plAr2.body.plans && plAr2.body.plans[0];
    ok(planAr2 && planAr2.price === 324000 && !planAr2.precio_especial, 'B14 · sin especial, el AR vuelve a ver $324.000', plAr2.body && plAr2.body.plans);
  } finally { await matarBoot(B.child, PORT_B); }

  // ---------- §C · Módulos directos (Stripe falso + billing-sync) ----------
  console.log('\n— C. Módulos: Stripe con cliente falso y conciliación MP —');
  const correrHijo = (flag, extraEnv) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'precio-c-'));
    const dataDir = path.join(dir, 'data'); fs.mkdirSync(dataDir, { recursive: true });
    const outTxt = execFileSync('node', [__filename], {
      env: { ...process.env, [flag]: '1', DATA_DIR: dataDir, NODE_PATH: NM, ...(extraEnv || {}) },
      encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
    });
    const line = outTxt.split('\n').find((l) => l.startsWith('CJSON:'));
    if (!line) throw new Error('el hijo no devolvió CJSON: ' + outTxt.slice(-400));
    return JSON.parse(line.slice('CJSON:'.length));
  };
  try {
    for (const r of correrHijo('PRECIO_C_STRIPE', { STRIPE_SECRET_KEY: 'sk_test_suite_1234567890' })) ok(r.cond, r.label, r.extra);
  } catch (e) { ok(false, 'C · el hijo de Stripe no corrió', String(e && e.message || e)); }
  try {
    for (const r of correrHijo('PRECIO_C_SYNC', {})) ok(r.cond, r.label, r.extra);
  } catch (e) { ok(false, 'C · el hijo de billing-sync no corrió', String(e && e.message || e)); }

  console.log(`\nPRECIO-ESPECIAL-CONSERJE: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('EXPLOTÓ:', e && e.stack || e); process.exit(1); });
