// test-lote-ads-perfecto.js
// LOTE ADS-PERFECTO (30/11) — el arreglo del doble impulso de la
// cuenta de la casa (boosts 26/27 sobre el posteo 827): el botón de
// abajo del formulario creaba la campaña en Meta pero respondía
// «No se pudo impulsar. No se gastó nada de tu billetera.», y el
// reintento creó una segunda campaña. La suite reproduce el
// defecto y fija las 8 garantías del lote:
//   1 · creado ≠ fallido: si la campaña quedó creada y el paso que
//       falla es la confirmación (activación sin dato / no leída),
//       el resultado es «creado_en_revision», jamás anuncio_fallido.
//   2 · anti-duplicado total en el servidor: activo, pendiente y
//       CREADO-no-confirmado (fila 'error' con ids, 48 h) bloquean
//       cualquier segundo toque, en los dos endpoints de creación.
//   3 · copias honestas por desenlace (éxito / creado en revisión /
//       fallo real previo a la creación).
//   4 · lo intacto: regla de oro (sin débito si no sale), panel
//       v1421, tarjeta «ya impulsado».
//   5 · estados honestos: IN_PROCESS = «en revisión» propio, sin
//       rojo y sin «pausado»; pausado solo si pausado; rechazado;
//       terminado.
//   6 · billetera consistente: comprometido/disponible idénticos
//       entre la pantalla del cliente y el admin, para TODOS los
//       estados (un boost en revisión ya comprometió su pauta).
//   7 · una tarjeta por posteo en la pantalla de Ads.
//   8 · endpoint admin pausar-impulso: pausa sin recrear y
//       degradación sin recreación (campaña ARCHIVED/inexistente →
//       fila terminal honesta), con la economía de la regla de oro:
//       re-crédito de billetera si debitó y gastó US$0 (el caso del
//       27: US$22) y reembolso del fee cobrado por la costura si
//       gastó US$0 (el caso del 26).
// §A · estáticos que fijan cada fix. §B · módulos con fakes
// (verdadDe por estado, asiento de activación, comprometido por
// estado). §C · boot real con el stub hermano (Meta + Stripe
// deterministas): el defecto reproducido y su arreglo, el camino
// feliz, el fallo real, la consistencia de saldos y la pausa/
// degradación admin. §D · Chromium: la pantalla de Ads con una
// sola tarjeta por posteo y la tarjeta «EN REVISIÓN» sin rojo.
// Uso: node test-lote-ads-perfecto.js (cwd = raíz del árbol)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = __dirname;

let ok = 0, mal = 0;
function check(nombre, cond, extra) {
  if (cond) { ok++; console.log('  ok - ' + nombre); }
  else { mal++; console.log('  MAL - ' + nombre + (extra ? ' :: ' + extra : '')); }
}
const leer = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ══════════════ §A · ESTÁTICOS ══════════════
console.log('§A · estáticos');
const srvSrc = leer('server.js');
const appSrc = leer('public/app.js');
const anaSrc = leer('public/chunk-analisis.js');
const statsSrc = leer('ads-stats.js');
const bilSrc = leer('ads-billetera.js');

check('A1 · sellos del lote: BUILD v1436 ×1 en server.js (v1435 ×0), PZ_BUILD v1436 en app.js, app.js?v=1017 en el index ES',
  (srvSrc.match(/20261105-v1436/g) || []).length === 1 && (srvSrc.match(/20261105-v1435/g) || []).length === 0
  && appSrc.includes("const PZ_BUILD = '20261105-v1436';") && leer('public/index.html').includes('app.js?v=1017'));
check('A2 · ads-stats: IN_PROCESS y familia = en_revision (lista exportada), ARCHIVED/DELETED = terminado, PAUSED = pausado',
  statsSrc.includes('ESTADOS_EN_REVISION') && statsSrc.includes("'IN_PROCESS'") && statsSrc.includes("motivo: 'en_revision'")
  && statsSrc.includes('ESTADOS_TERMINADOS') && statsSrc.includes("motivo: 'terminado'") && statsSrc.includes('ESTADOS_PAUSADOS'));
check('A3 · ads-billetera: la activación con ids sale como creado_en_revision (no anuncio_fallido) y el asiento conserva el tipo activacion_*',
  bilSrc.includes("esActivacion ? 'creado_en_revision' : 'anuncio_fallido'") && bilSrc.includes("anuncio.motivo === 'activacion_fallida' || anuncio.motivo === 'activacion_sin_dato'"));
check('A4 · ads-billetera: comprometidoEnActivos cubre active+pending y cuenta la pauta del que no debitó pero tiene campaña',
  bilSrc.includes("status IN ('active', 'pending')") && bilSrc.includes('function comprometidoDeBoost(') && bilSrc.includes('function debitosDeBoost(')
  && bilSrc.includes('comprometidoDeBoost,') && bilSrc.includes('debitosDeBoost,'));
check('A5 · server: guarda creado-no-confirmado en /impulsar (ya_en_revision, error con ids, 48 h) ANTES del gate del fee de ESE endpoint',
  (() => { const i0 = srvSrc.indexOf("app.post('/api/ads/billetera/impulsar'"); const seg = srvSrc.slice(i0, i0 + 30000);
    return seg.includes("motivo: 'ya_en_revision'") && seg.indexOf("motivo: 'ya_en_revision'") < seg.indexOf("motivo: 'fee_pendiente'"); })());
check('A6 · server: el riel cliente responde creado_en_revision cuando el error trae los ids',
  srvSrc.includes("motivo: 'creado_en_revision', anuncioId: crError.campaignId"));
check('A7 · server: /api/ads/boost tiene su guarda (activo + creado) y sus dos catches distinguen el error con ids',
  srvSrc.includes('Este posteo ya está impulsado. Cuando termine este impulso')
  && (srvSrc.match(/creado_en_revision: true/g) || []).length >= 3
  && (srvSrc.match(/activación sin confirmar en Meta \(ADS-PERFECTO\)/g) || []).length === 2);
check('A8 · server: endpoint pausar-impulso (pausa sin recrear + degradación «campaña eliminada en Meta» + re-crédito + refund del fee)',
  srvSrc.includes("app.post('/api/admin/ads/pausar-impulso'") && srvSrc.includes('campaña eliminada en Meta')
  && srvSrc.includes("'boost_reintegro'") && srvSrc.includes('pausa_boost:')
  && (() => { const i = srvSrc.indexOf("app.post('/api/admin/ads/pausar-impulso'"); const j = srvSrc.indexOf("app.post('/api/admin/ads/", i + 10); const seg = srvSrc.slice(i, j > i ? j : i + 12000); return !seg.includes('metaAds.createBoost') && seg.includes('reembolsarImpulso') && seg.includes('pausarCampanaAds'); })());
check('A9 · app.js: pzBoostMotivo conoce creado_en_revision y ya_en_revision (sin «no se gastó nada» en esos textos)',
  appSrc.includes("case 'creado_en_revision':") && appSrc.includes("case 'ya_en_revision':")
  && appSrc.includes('Meta lo está revisando'));
check('A10 · app.js: pzBoostConfirmar trata creado_en_revision como desenlace creado (marca impulsado, sin bloque de error) y re-chequea sin respuesta',
  appSrc.includes("j.motivo === 'creado_en_revision'") && appSrc.includes('Sin respuesta (timeout o corte de red)'));
check('A11 · app.js: la tarjeta pinta EN REVISIÓN propio (sin rojo, sin «pausado») y TERMINADO neutro',
  appSrc.includes("t.verdad.motivo === 'en_revision'") && appSrc.includes('EN REVISIÓN') && appSrc.includes('Meta está revisando tu aviso.')
  && appSrc.includes("t.verdad.motivo === 'terminado'"));
check('A12 · app.js: una tarjeta por posteo (agrupación porPosteoAds, vigente = el que sale) y pzBoostLoad marca ya_impulsado a los creados',
  appSrc.includes('porPosteoAds') && appSrc.includes('creadosAds') && appSrc.includes("getAds('/api/ads/boosts')"));
check('A13 · app.js: chips del historial por meta_estado (En revisión / Pausado / Rechazado / Terminado)',
  appSrc.includes("meAds === 'IN_PROCESS'") && appSrc.includes("'En revisión'") && appSrc.includes("b.meta_estado === 'WITH_ISSUES'"));
check('A14 · chunk-analisis: anaBoostRecMotivo conoce los dos motivos nuevos y anaBilleteraImpulsar trata creado_en_revision como desenlace creado',
  anaSrc.includes("case 'creado_en_revision':") && anaSrc.includes("case 'ya_en_revision':")
  && anaSrc.includes("j.motivo === 'creado_en_revision'"));
check('A15 · server: las tres superficies de oferta (impulsados) incluyen lo creado-no-confirmado — el posteo no se ofrece de nuevo en ninguna pantalla',
  (srvSrc.match(/status = 'error' AND COALESCE\(meta_campaign_id, ''\) != '' AND created_at >= datetime\('now', '-48 hours'\)\)\)/g) || []).length === 3);

// ══════════════ §B · MÓDULOS CON FAKES ══════════════
(async () => {
  console.log('§B · módulos');
  const TMPB = fs.mkdtempSync(path.join(ROOT, '.tmp-ads-perfecto-mod-'));
  const controlPath = path.join(TMPB, 'control.json');
  fs.writeFileSync(controlPath, JSON.stringify({ adActivable: false }));
  process.env.META_STUB_CONTROL = controlPath;
  process.env.META_ADS_TOKEN = 'TOKEN_POSTY';
  process.env.META_AD_ACCOUNT_ID = '123456';
  require('./test-lote-ads-perfecto.stub.js').install();
  const AS = require('./ads-stats.js');
  const AB = require('./ads-billetera.js');

  // B1 · verdadDe por estado de Meta (la matriz de copias honestas).
  const fila = (meta_estado, extra) => ({ status: 'active', meta_campaign_id: 'CAMP_X', meta_estado, created_at: '2026-11-30 10:00:00', ...(extra || {}) });
  const v = (e, extra) => AS.verdadDe(fila(e, extra));
  check('B1a · verdadDe: ACTIVE → sale; IN_PROCESS/PENDING_REVIEW/PENDING_PROCESSING/PREAPPROVED → en_revision (sale null, jamás pausado)',
    v('ACTIVE').sale === true
    && ['IN_PROCESS', 'PENDING_REVIEW', 'PENDING_PROCESSING', 'PREAPPROVED'].every((e) => { const r = v(e); return r.sale === null && r.motivo === 'en_revision'; }));
  check('B1b · verdadDe: PAUSED/CAMPAIGN_PAUSED/ADSET_PAUSED → pausado; WITH_ISSUES/DISAPPROVED → rechazado; ARCHIVED/DELETED → terminado',
    ['PAUSED', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED'].every((e) => { const r = v(e); return r.sale === false && r.motivo === 'pausado'; })
    && ['WITH_ISSUES', 'DISAPPROVED'].every((e) => { const r = v(e); return r.sale === false && r.motivo === 'rechazado'; })
    && ['ARCHIVED', 'DELETED'].every((e) => v(e).motivo === 'terminado'));
  check('B1c · verdadDe: estado desconocido → sin_confirmar; sin campaña → sin_confirmar; fila no activa → null',
    v('CUALQUIER_OTRO').motivo === 'sin_confirmar'
    && AS.verdadDe({ status: 'active', meta_campaign_id: '', meta_estado: 'ACTIVE' }).motivo === 'sin_confirmar'
    && AS.verdadDe({ status: 'error', meta_campaign_id: 'C1', meta_estado: 'IN_PROCESS' }) === null);

  // B2 · el asiento de activación: creado_en_revision, sin débito.
  for (const motivoAct of ['activacion_sin_dato', 'activacion_fallida']) {
    const regs = [];
    let debito = false;
    const r = await AB.impulsarConSaldo({
      clienteId: 5, posteoId: 9, montoUSD: 20, moneda: 'USD', zona: 'AR',
      env: { DESTACADO_BOOST_ENABLED: '1' }, adsConfigurado: true, paginaAutorizada: true, permisoAds: true,
      conversionARS: (m) => m * 100, saldoCentsUSD: 5000, saldoCentsARS: 0, splitARS: null,
      fecha: '2026-11-30', demo: false,
      buscarDebito: async () => null,
      crearAnuncio: async () => ({ ok: false, motivo: motivoAct, campaignId: 'C1', adsetId: 'A1', adId: 'D1', anuncioId: 'C1', error: 'detalle de activación' }),
      debitar: async () => { debito = true; return { ok: true, saldoNuevo: 0 }; },
      registrar: async (rec) => { regs.push(rec); },
    });
    check(`B2 · impulsarConSaldo con ${motivoAct}: motivo externo creado_en_revision, SIN débito, asiento tipo '${motivoAct}' con ids`,
      r.ok === false && r.motivo === 'creado_en_revision' && r.anuncioId === 'C1' && debito === false
      && regs.length === 1 && regs[0].tipo === motivoAct && regs[0].campaignId === 'C1');
  }
  {
    const r = await AB.impulsarConSaldo({
      clienteId: 5, posteoId: 9, montoUSD: 20, moneda: 'USD', zona: 'AR',
      env: { DESTACADO_BOOST_ENABLED: '1' }, adsConfigurado: true, paginaAutorizada: true, permisoAds: true,
      conversionARS: (m) => m * 100, saldoCentsUSD: 5000, saldoCentsARS: 0, splitARS: null,
      fecha: '2026-11-30', demo: false,
      buscarDebito: async () => null,
      crearAnuncio: async () => ({ ok: false, motivo: 'permiso_fallido', error: 'Meta rechazó la creación' }),
      debitar: async () => ({ ok: true, saldoNuevo: 0 }),
      registrar: async () => {},
    });
    check('B2c · impulsarConSaldo con rechazo real previo a la creación: anuncio_fallido (su copia «no se gastó nada» es verdad)',
      r.ok === false && r.motivo === 'anuncio_fallido');
  }

  // B3 · comprometido por estado (la consistencia cliente/admin).
  {
    const mdb = new DatabaseSync(':memory:');
    mdb.exec(`CREATE TABLE ad_boosts (id INTEGER PRIMARY KEY, user_id INTEGER, post_id INTEGER, budget_cents INTEGER, fee_cents INTEGER, spend_cents INTEGER, status TEXT, meta_campaign_id TEXT, currency TEXT, created_at TEXT)`);
    mdb.exec(`CREATE TABLE ad_transactions (id INTEGER PRIMARY KEY, user_id INTEGER, kind TEXT, amount_cents INTEGER, ref TEXT, created_at TEXT)`);
    const hoy = new Date().toISOString().slice(0, 10);
    const insB = (post, budget, fee, status, camp) => mdb.prepare(`INSERT INTO ad_boosts (user_id, post_id, budget_cents, fee_cents, spend_cents, status, meta_campaign_id, created_at) VALUES (5,?,?,?,?,?,?,datetime('now'))`).run(post, budget, fee, budget, status, camp);
    const b1 = Number(insB(31, 2000, 200, 'active', 'C1').lastInsertRowid);
    const b2 = Number(insB(32, 2000, 200, 'active', 'C2').lastInsertRowid);
    const b3 = Number(insB(33, 2000, 200, 'pending', 'C3').lastInsertRowid);
    const b4 = Number(insB(44, 5000, 500, 'active', 'C4').lastInsertRowid);
    insB(55, 2000, 200, 'finished', 'C5');
    const insT = (kind, amount, ref) => mdb.prepare(`INSERT INTO ad_transactions (user_id, kind, amount_cents, ref, created_at) VALUES (5,?,?,?,datetime('now'))`).run(kind, amount, ref);
    insT('boost_fee', -200, `boost_fee:${b1}`);
    insT('boost_usd', -2200, `boost_usd:u5:p33:2200:${hoy}`);
    insT('boost_usd', -2000, `boost_usd:u5:p44:2000:${hoy}`);
    const filaB = (id) => mdb.prepare('SELECT * FROM ad_boosts WHERE id = ?').get(id);
    check('B3a · debitosDeBoost: asocia fee por boost_fee:<id> y pauta por ref con posteo+monto+día; sin débitos → 0',
      AB.debitosDeBoost(mdb, 5, filaB(b1)) === 200 && AB.debitosDeBoost(mdb, 5, filaB(b3)) === 2200 && AB.debitosDeBoost(mdb, 5, filaB(b2)) === 0);
    check('B3b · comprometidoDeBoost: debitado parcial = debido − débito; sin débito CON campaña = debido entero; sin campaña = 0',
      AB.comprometidoDeBoost(mdb, 5, filaB(b1)) === 2000 && AB.comprometidoDeBoost(mdb, 5, filaB(b2)) === 2200
      && AB.comprometidoDeBoost(mdb, 5, filaB(b3)) === 0 && AB.comprometidoDeBoost(mdb, 5, filaB(b4)) === 3500);
    check('B3c · comprometidoEnActivos: suma active+pending por igual y excluye finished (2000+2200+0+3500 = 7700)',
      AB.comprometidoEnActivos(mdb, 5) === 7700, String(AB.comprometidoEnActivos(mdb, 5)));
    mdb.close();
  }
  try { fs.rmSync(TMPB, { recursive: true, force: true }); } catch (e) {}

  // ══════════════ §C · BOOT — EL DEFECTO Y SU ARREGLO ══════════════
  console.log('§C · boot');
  const DATA_DIR = fs.mkdtempSync(path.join(ROOT, '.tmp-ads-perfecto-boot-'));
  const metaLog = path.join(DATA_DIR, 'meta.jsonl');
  const stripeLog = path.join(DATA_DIR, 'stripe.jsonl');
  const controlC = path.join(DATA_DIR, 'control.json');
  fs.writeFileSync(controlC, JSON.stringify({ adActivable: false, feeFallaUnaVez: false }));
  const PORT = 18763;
  const BASE = `http://127.0.0.1:${PORT}`;
  const TOK = 'test-ads-perfecto';
  const stubPath = path.join(ROOT, 'test-lote-ads-perfecto.stub.js');
  const srv = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env, DATA_DIR, PORT: String(PORT), SESSION_SECRET: 'test-ads-perfecto',
      NODE_PATH: '/home/hatch/workspace/posta/node_modules',
      ADMIN_TOKEN: TOK,
      DESTACADO_BOOST_ENABLED: '1', META_ADS_TOKEN: 'TOKEN_POSTY', META_AD_ACCOUNT_ID: '123456',
      STRIPE_SECRET_KEY: 'sk_test_stub_1234567890',
      NODE_OPTIONS: `--require ${stubPath}`,
      META_STUB_AUTOINSTALL: '1', META_STUB_LOG: metaLog, STRIPE_STUB_LOG: stripeLog, META_STUB_CONTROL: controlC,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const dbPath = path.join(DATA_DIR, 'posta.db');
  const q = (sql, ...args) => { const d = new DatabaseSync(dbPath); d.exec('PRAGMA busy_timeout = 8000'); try { return d.prepare(sql).all(...args); } finally { d.close(); } };
  const q1 = (sql, ...args) => { const d = new DatabaseSync(dbPath); d.exec('PRAGMA busy_timeout = 8000'); try { return d.prepare(sql).get(...args); } finally { d.close(); } };
  const qw = (sql, ...args) => { const d = new DatabaseSync(dbPath); d.exec('PRAGMA busy_timeout = 8000'); try { return d.prepare(sql).run(...args); } finally { d.close(); } };
  const metaCalls = () => { try { return fs.readFileSync(metaLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
  const stripeCalls = () => { try { return fs.readFileSync(stripeLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
  const campPosts = () => metaCalls().filter((c) => c.method === 'POST' && /\/campaigns$/.test(c.path)).length;
  async function waitBoot(tries = 80) {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(`${BASE}/api/version`); if (r.ok) return true; } catch (e) {}
      await sleep(500);
    }
    return false;
  }
  async function api(cookie, method, p, body) {
    const rr = await fetch(BASE + p, {
      method, headers: { Cookie: cookie || '', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null; try { data = await rr.json(); } catch (e) {}
    return { status: rr.status, data };
  }
  async function registrar(email) {
    const rr = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'test1234', business_name: 'Negocio ' + email }),
    });
    const cookies = rr.headers.getSetCookie ? rr.headers.getSetCookie() : [];
    return cookies.map((c) => c.split(';')[0]).join('; ');
  }
  const uidDe = (email) => { const u = q1('SELECT id FROM users WHERE email = ?', email); return u && u.id; };
  function seedComun(uid, { igUserId, igUsername }) {
    qw(`INSERT INTO settings (user_id, demo_mode, ig_user_id) VALUES (?, 0, ?) ON CONFLICT(user_id) DO UPDATE SET demo_mode = 0, ig_user_id = excluded.ig_user_id`, uid, igUserId);
    qw(`INSERT INTO profiles (user_id, ig_username, ig_connected) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username, ig_connected = 1`, uid, igUsername);
    qw(`UPDATE users SET stripe_customer_id = 'cus_stub_1' WHERE id = ?`, uid);
  }
  function seedConexion(uid, suat, cuenta) {
    qw(`INSERT INTO ig_ads_connections (user_id, suat, fb_page_id, primary_ad_account_id, ad_currency, ig_account_ids, ig_accounts, status)
        VALUES (?, ?, '555111', ?, 'USD', '["555001"]', '[{"id":"555001","username":"postycommunitymanager","page_id":"555111","usable_en_cuenta":true}]', 'connected')
        ON CONFLICT(user_id) DO UPDATE SET suat = excluded.suat, primary_ad_account_id = excluded.primary_ad_account_id`, uid, suat, cuenta);
  }
  function seedPost(uid, media) {
    const r = qw(`INSERT INTO posts (user_id, image_path, caption, status, ig_media_id, published_at) VALUES (?, '/img.jpg', 'posteo de prueba', 'published', ?, datetime('now'))`, uid, media);
    return Number(r.lastInsertRowid);
  }
  const impulsar = (cookie, posteoId, extra) => api(cookie, 'POST', '/api/ads/billetera/impulsar', { posteoId, montoUSD: 20, dias: 7, ...(extra || {}) });
  const elegibleDe = async (cookie, postId) => {
    const r = await api(cookie, 'GET', '/api/ads/billetera/elegibles?incluir_impulsados=1');
    const list = (r.data && r.data.elegibles) || [];
    return list.find((e) => Number(e.post_id) === Number(postId)) || null;
  };

  try {
    check('C0 · boot: server levanta', await waitBoot(), srvLog.slice(-400));
    const ver = await (await fetch(`${BASE}/api/version`)).json();
    check('C0b · /api/version = BUILD del lote (v1436)', ver.build === '20261105-v1436', String(ver.build));

    // ── Usuario A: riel cliente (la cuenta CONECTADA — el riel del
    // incidente: la casa crea en su propia cuenta conectada) ──
    const cookieA = await registrar('perfecto-a@example.com');
    const uidA = uidDe('perfecto-a@example.com');
    seedComun(uidA, { igUserId: '555001', igUsername: 'postycommunitymanager' });
    seedConexion(uidA, 'SUAT_TEST', '777001');

    // C1 · EL DEFECTO: la verificación post-creación no devuelve
    // dato (MEDIA_NODATA). Antes: «anuncio_fallido» + la copia
    // falsa. Ahora: creado_en_revision, UNA campaña, fila con ids.
    const postA1 = seedPost(uidA, 'MEDIA_NODATA');
    const c1 = await impulsar(cookieA, postA1);
    check('C1a · activación sin dato tras crear → motivo creado_en_revision (NO anuncio_fallido, NO «no se gastó nada»)',
      c1.status === 409 && c1.data && c1.data.motivo === 'creado_en_revision', JSON.stringify(c1.data));
    check('C1b · se creó exactamente UNA campaña en Meta', campPosts() === 1, 'campañas=' + campPosts());
    const filaA1 = q1('SELECT * FROM ad_boosts WHERE user_id = ? AND post_id = ?', uidA, postA1);
    check('C1c · la fila quedó asentada CON los ids de Meta (reconocible por la guarda y reparable por el barrido)',
      !!filaA1 && !!filaA1.meta_campaign_id, JSON.stringify(filaA1 && { status: filaA1.status, camp: filaA1.meta_campaign_id }));
    const elA1 = await elegibleDe(cookieA, postA1);
    check('C1d · el posteo NO se vuelve a ofrecer: elegibles lo marca ya_impulsado (guarda de oferta, servidor)',
      !!elA1 && elA1.ya_impulsado === true, JSON.stringify(elA1 && { ya: elA1.ya_impulsado }));
    const c1r = await impulsar(cookieA, postA1);
    check('C1e · el reintento (el toque que creó el boost 27) queda bloqueado con ya_en_revision y NO crea otra campaña',
      c1r.status === 409 && c1r.data && c1r.data.motivo === 'ya_en_revision' && campPosts() === 1,
      JSON.stringify(c1r.data) + ' campañas=' + campPosts());

    // C2 · el gemelo exacto del 26: la campaña queda IN_PROCESS en
    // la verificación (MEDIA_REVISION).
    const postA2 = seedPost(uidA, 'MEDIA_REVISION');
    const c2 = await impulsar(cookieA, postA2);
    check('C2a · campaña en revisión (IN_PROCESS) tras crear → creado_en_revision',
      c2.status === 409 && c2.data && c2.data.motivo === 'creado_en_revision', JSON.stringify(c2.data));
    const c2r = await impulsar(cookieA, postA2);
    check('C2b · reintento bloqueado, campañas totales = 2 (una por posteo)',
      c2r.status === 409 && c2r.data && c2r.data.motivo === 'ya_en_revision' && campPosts() === 2,
      JSON.stringify(c2r.data) + ' campañas=' + campPosts());

    // C3 · fallo REAL previo a la creación (el creativo rechaza):
    // su copia «no se gastó nada» es verdad y el posteo se sigue
    // ofreciendo.
    const postA3 = seedPost(uidA, 'MEDIA_FALLA');
    const c3 = await impulsar(cookieA, postA3);
    check('C3a · rechazo real de Meta antes de activar → anuncio_fallido (el único desenlace que puede decir «no se gastó nada»)',
      c3.status === 409 && c3.data && c3.data.motivo === 'anuncio_fallido', JSON.stringify(c3.data));
    const elA3 = await elegibleDe(cookieA, postA3);
    check('C3b · tras un fallo real el posteo SÍ se sigue ofreciendo (no quedó nada creado)',
      !!elA3 && elA3.ya_impulsado !== true, JSON.stringify(elA3 && { ya: elA3.ya_impulsado }));

    // C4 · camino feliz intacto.
    const postA4 = seedPost(uidA, 'MEDIA_OK');
    const c4 = await impulsar(cookieA, postA4);
    const filaA4 = q1('SELECT * FROM ad_boosts WHERE user_id = ? AND post_id = ?', uidA, postA4);
    check('C4 · camino feliz: ok:true, fila active con los tres ids, UNA campaña más (4 en total: NODATA+REVISION+FALLA+OK)',
      c4.status === 200 && c4.data && c4.data.ok === true && !!filaA4 && filaA4.status === 'active'
      && !!filaA4.meta_campaign_id && !!filaA4.meta_adset_id && !!filaA4.meta_ad_id && campPosts() === 4,
      JSON.stringify(c4.data) + ' campañas=' + campPosts());
    const boostsA = await api(cookieA, 'GET', '/api/ads/boosts');
    const bA4 = ((boostsA.data && boostsA.data.boosts) || []).find((b) => Number(b.post_id) === postA4);
    check('C4b · la tarjeta del que corre: verdad.sale === true (el panel v1421 intacto)',
      !!bA4 && !!bA4.tarjeta && !!bA4.tarjeta.verdad && bA4.tarjeta.verdad.sale === true,
      JSON.stringify(bA4 && bA4.tarjeta && bA4.tarjeta.verdad));

    // ── Usuario B: riel billetera (sin conexión de Ads) ──
    const cookieB = await registrar('perfecto-b@example.com');
    const uidB = uidDe('perfecto-b@example.com');
    seedComun(uidB, { igUserId: '999001', igUsername: 'postycommunitymanager' });
    qw(`INSERT INTO ad_wallets (user_id, balance_cents, currency) VALUES (?, 5000, 'USD') ON CONFLICT(user_id) DO UPDATE SET balance_cents = 5000, currency = 'USD'`, uidB);

    // C5 · el mismo defecto por el riel billetera: creado en
    // revisión, billetera SIN débito (regla de oro) y reintento
    // bloqueado sin segunda campaña.
    const postB1 = seedPost(uidB, 'MEDIA_NODATA');
    const antes5 = campPosts();
    const c5 = await impulsar(cookieB, postB1);
    const filaB1 = q1('SELECT * FROM ad_boosts WHERE user_id = ? AND post_id = ?', uidB, postB1);
    const saldoB1 = q1('SELECT balance_cents FROM ad_wallets WHERE user_id = ?', uidB);
    check('C5a · riel billetera, activación sin dato → creado_en_revision (no anuncio_fallido)',
      c5.status === 409 && c5.data && c5.data.motivo === 'creado_en_revision', JSON.stringify(c5.data));
    check('C5b · regla de oro intacta: la billetera NO se debitó (saldo 5000) y la fila quedó con ids',
      !!saldoB1 && saldoB1.balance_cents === 5000 && !!filaB1 && !!filaB1.meta_campaign_id,
      'saldo=' + (saldoB1 && saldoB1.balance_cents));
    const c5r = await impulsar(cookieB, postB1);
    check('C5c · reintento por billetera bloqueado (ya_en_revision), campañas +1 sola',
      c5r.status === 409 && c5r.data && c5r.data.motivo === 'ya_en_revision' && campPosts() === antes5 + 1,
      JSON.stringify(c5r.data) + ' campañas=' + campPosts());

    // C6 · consistencia de billetera por estado (el US$22 fantasma
    // del incidente): tres boosts sembrados — uno corriendo con su
    // fee debitado, uno EN REVISIÓN sin débito (su pauta ya está
    // comprometida), uno pendiente ya debitado entero.
    const postB2 = seedPost(uidB, 'MEDIA_OK');
    const postB3 = seedPost(uidB, 'MEDIA_OK');
    const postB4 = seedPost(uidB, 'MEDIA_OK');
    const hoyC = new Date().toISOString().slice(0, 10);
    const insBoostB = (post, status, camp, estado) => Number(qw(`INSERT INTO ad_boosts (user_id, post_id, ig_media_id, budget_cents, fee_cents, spend_cents, currency, status, meta_campaign_id, meta_estado, objective, duration_days) VALUES (?, ?, 'MEDIA_OK', 2000, 200, 2000, 'USD', ?, ?, ?, 'engagement', 7)`, uidB, post, status, camp, estado).lastInsertRowid);
    const w1 = insBoostB(postB2, 'active', '120253400000000101', 'ACTIVE');
    const w2 = insBoostB(postB3, 'active', '120253400000000102', 'IN_PROCESS');
    const w3 = insBoostB(postB4, 'pending', '120253400000000103', '');
    qw(`INSERT INTO ad_transactions (user_id, kind, amount_cents, ref) VALUES (?, 'boost_fee', -200, ?)`, uidB, `boost_fee:${w1}`);
    qw(`INSERT INTO ad_transactions (user_id, kind, amount_cents, ref) VALUES (?, 'boost_usd', -2200, ?)`, uidB, `boost_usd:u${uidB}:p${postB4}:2200:${hoyC}`);
    const bilB = await api(cookieB, 'GET', '/api/ads/billetera');
    check('C6a · comprometido del cliente cuenta TODOS los estados: 2000 (corriendo, fee pago) + 2200 (EN REVISIÓN sin débito) + 0 (pendiente ya debitado) = 4200',
      !!bilB.data && bilB.data.comprometido_cents === 4200, JSON.stringify(bilB.data && { comp: bilB.data.comprometido_cents, disp: bilB.data.disponible_cents }));
    check('C6b · disponible = saldo − comprometido (5000 − 4200 = 800): nada de US$22 fantasma',
      !!bilB.data && bilB.data.disponible_cents === 800, JSON.stringify(bilB.data && { disp: bilB.data.disponible_cents }));
    const admB = await api(null, 'GET', `/api/admin/client/${uidB}?token=${TOK}`);
    const admBoosts = (admB.data && admB.data.ads && admB.data.ads.boosts) || [];
    const w2Adm = admBoosts.find((b) => b.id === w2);
    const dbBootC = new DatabaseSync(dbPath);
    const compModulo = AB.comprometidoEnActivos(dbBootC, uidB);
    dbBootC.close();
    check('C6c · una sola computación para todos: el admin ve el boost EN REVISIÓN entre los del cliente (status active) y el comprometido que sirve la pantalla es el del módulo, 4200 por HTTP y por función',
      !!w2Adm && w2Adm.status === 'active' && compModulo === 4200 && !!bilB.data && bilB.data.comprometido_cents === compModulo,
      'admW2=' + JSON.stringify(w2Adm && w2Adm.status) + ' modulo=' + compModulo);
    const boostsB = await api(cookieB, 'GET', '/api/ads/boosts');
    const bW2 = ((boostsB.data && boostsB.data.boosts) || []).find((b) => b.id === w2);
    check('C6d · la tarjeta del boost EN REVISIÓN: verdad = en_revision con sale null (ni pausado ni error)',
      !!bW2 && !!bW2.tarjeta && !!bW2.tarjeta.verdad && bW2.tarjeta.verdad.motivo === 'en_revision' && bW2.tarjeta.verdad.sale === null,
      JSON.stringify(bW2 && bW2.tarjeta && bW2.tarjeta.verdad));
    const admAds = await api(null, 'GET', `/api/admin/ads?token=${TOK}`);
    check('C6e · el agregado admin active_spend_cents suma las activas de todos (A-OK 2000 + w1 2000 + w2 2000 = 6000, el número del incidente ya explicado)',
      !!admAds.data && admAds.data.active_spend_cents === 6000, 'active_spend=' + (admAds.data && admAds.data.active_spend_cents));

    // ── C7 · pausar-impulso sobre un boost VIVO (el del camino
    // feliz de A): pausa en Meta, fila honesta, cero recreación ──
    const pausaPostsAntes = metaCalls().filter((c) => c.method === 'POST' && c.body && c.body.status === 'PAUSED').length;
    const campsAntes7 = campPosts();
    const p1 = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: filaA4.id });
    const filaA4p = q1('SELECT * FROM ad_boosts WHERE id = ?', filaA4.id);
    const pausaPostsDesp = metaCalls().filter((c) => c.method === 'POST' && c.body && c.body.status === 'PAUSED' && c.path === '/' + filaA4.meta_campaign_id).length;
    check('C7a · pausar-impulso sobre boost vivo: accion pausado, la campaña recibió el POST PAUSED en Meta y NO se creó ninguna campaña',
      !!p1.data && p1.data.ok === true && p1.data.accion === 'pausado' && pausaPostsDesp >= 1 && campPosts() === campsAntes7,
      JSON.stringify(p1.data) + ' pausas=' + pausaPostsDesp);
    check('C7b · la fila quedó en su estado honesto: status finished + meta_estado PAUSED',
      !!filaA4p && filaA4p.status === 'finished' && filaA4p.meta_estado === 'PAUSED',
      JSON.stringify(filaA4p && { status: filaA4p.status, meta: filaA4p.meta_estado }));
    const p1b = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: filaA4.id });
    check('C7c · segunda pausa sobre la misma fila: ya_cerrado, sin efectos (idempotente)',
      !!p1b.data && p1b.data.accion === 'ya_cerrado' && campPosts() === campsAntes7, JSON.stringify(p1b.data));
    const admAds2 = await api(null, 'GET', `/api/admin/ads?token=${TOK}`);
    check('C7d · active_spend_cents bajó de 6000 a 4000 al salir el boost pausado del conjunto activo',
      !!admAds2.data && admAds2.data.active_spend_cents === 4000, 'active_spend=' + (admAds2.data && admAds2.data.active_spend_cents));

    // ── C8 · degradación sin recreación + re-crédito (el espejo
    // del 27): campaña inexistente en Meta, débito real de US$22,
    // gasto US$0 → la fila se degrada y la plata vuelve entera ──
    const postB5 = seedPost(uidB, 'MEDIA_OK');
    const b27 = Number(qw(`INSERT INTO ad_boosts (user_id, post_id, ig_media_id, budget_cents, fee_cents, spend_cents, currency, status, meta_campaign_id, meta_estado, objective, duration_days) VALUES (?, ?, 'MEDIA_OK', 2000, 200, 2000, 'USD', 'active', '120253400000000777', 'IN_PROCESS', 'engagement', 7)`, uidB, postB5).lastInsertRowid);
    qw(`INSERT INTO ad_transactions (user_id, kind, amount_cents, ref) VALUES (?, 'boost_usd', -2200, ?)`, uidB, `boost_usd:u${uidB}:p${postB5}:2200:${hoyC}`);
    const campsAntes8 = campPosts();
    const p2 = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: b27 });
    const fila27 = q1('SELECT * FROM ad_boosts WHERE id = ?', b27);
    const saldoB2 = q1('SELECT balance_cents FROM ad_wallets WHERE user_id = ?', uidB);
    const reint = q1(`SELECT * FROM ad_transactions WHERE user_id = ? AND ref = ?`, uidB, `pausa_boost:${b27}`);
    check('C8a · campaña muerta en Meta → accion degradado, fila terminal honesta («campaña eliminada en Meta»), CERO creaciones',
      !!p2.data && p2.data.ok === true && p2.data.accion === 'degradado' && !!fila27 && fila27.status === 'error'
      && String(fila27.error || '').includes('campaña eliminada en Meta') && campPosts() === campsAntes8,
      JSON.stringify(p2.data) + ' fila=' + JSON.stringify(fila27 && { status: fila27.status, error: String(fila27.error || '').slice(0, 60) }));
    check('C8b · regla de oro: los US$22 debitados volvieron enteros a la billetera (saldo 5000 → 7200) con su asiento boost_reintegro',
      !!p2.data && p2.data.reintegro_cents === 2200 && !!saldoB2 && saldoB2.balance_cents === 7200
      && !!reint && reint.kind === 'boost_reintegro' && reint.amount_cents === 2200,
      JSON.stringify(p2.data) + ' saldo=' + (saldoB2 && saldoB2.balance_cents));
    const p2b = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: b27 });
    const saldoB3 = q1('SELECT balance_cents FROM ad_wallets WHERE user_id = ?', uidB);
    check('C8c · repetir la degradación no re-acredita dos veces (ya_cerrado, saldo intacto)',
      !!p2b.data && p2b.data.accion === 'ya_cerrado' && !!saldoB3 && saldoB3.balance_cents === 7200,
      JSON.stringify(p2b.data) + ' saldo=' + (saldoB3 && saldoB3.balance_cents));
    const admAds3 = await api(null, 'GET', `/api/admin/ads?token=${TOK}`);
    check('C8d · active_spend_cents sigue en 4000 (la fila degradada no suma; quedan w1+w2)',
      !!admAds3.data && admAds3.data.active_spend_cents === 4000, 'active_spend=' + (admAds3.data && admAds3.data.active_spend_cents));

    // ── C9 · el fee del 26: cobrado por la costura, gasto US$0,
    // campaña muerta → reembolso a la fuente por reembolsarImpulso ──
    const postA9 = seedPost(uidA, 'MEDIA_OK');
    const b26 = Number(qw(`INSERT INTO ad_boosts (user_id, post_id, ig_media_id, budget_cents, fee_cents, spend_cents, currency, status, meta_campaign_id, meta_estado, objective, duration_days) VALUES (?, ?, 'MEDIA_OK', 2000, 200, 2000, 'USD', 'active', '120253400000000888', 'IN_PROCESS', 'engagement', 7)`, uidA, postA9).lastInsertRowid);
    qw(`INSERT INTO ad_fees (user_id, campana_ref, campaign_id, adset_id, post_id, pauta_cents, fee_cents, moneda, estado, stripe_payment_intent) VALUES (?, 'meta:120253400000000888', '120253400000000888', 'ADSET_X', ?, 2000, 200, 'USD', 'cobrado', 'pi_stub_fee_888')`, uidA, postA9);
    const p3 = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: b26 });
    const feeRow = q1(`SELECT * FROM ad_fees WHERE user_id = ? AND campana_ref = 'meta:120253400000000888'`, uidA);
    const refunds = stripeCalls().filter((c) => c.tipo === 'refund' && c.payment_intent === 'pi_stub_fee_888');
    check('C9 · fee cobrado con gasto US$0: refund a la fuente asentado en Stripe y la fila del fee queda reembolsado',
      !!p3.data && p3.data.ok === true && !!p3.data.fee && p3.data.fee.accion === 'reembolsado'
      && refunds.length === 1 && !!feeRow && feeRow.estado === 'reembolsado',
      JSON.stringify(p3.data) + ' refunds=' + refunds.length + ' fee=' + (feeRow && feeRow.estado));

    // ── C10 · bordes del endpoint ──
    const pSin = await api(null, 'POST', '/api/admin/ads/pausar-impulso', { boost_id: b26 });
    const p404 = await api(null, 'POST', `/api/admin/ads/pausar-impulso?token=${TOK}`, { boost_id: 999999 });
    check('C10 · pausar-impulso sin token → 403; boost inexistente → 404 sin_fila',
      pSin.status === 403 && p404.status === 404 && !!p404.data && p404.data.motivo === 'sin_fila',
      'sin=' + pSin.status + ' 404=' + p404.status);

    // ══════════════ §D · CHROMIUM — LA PANTALLA DE ADS ══════════════
    console.log('§D · chromium (pantalla de Ads)');
    // Usuario D: el posteo D1 con UN boost en revisión; el D2 con
    // DOS boosts (el duplicado histórico: uno en revisión y uno
    // corriendo) — la pantalla muestra UNA tarjeta por posteo.
    const cookieD = await registrar('perfecto-d@example.com');
    const uidD = uidDe('perfecto-d@example.com');
    seedComun(uidD, { igUserId: '999001', igUsername: 'postycommunitymanager' });
    const postD1 = seedPost(uidD, 'MEDIA_OK');
    const postD2 = seedPost(uidD, 'MEDIA_OK');
    const insD = (post, camp, estado) => qw(`INSERT INTO ad_boosts (user_id, post_id, ig_media_id, budget_cents, fee_cents, spend_cents, currency, status, meta_campaign_id, meta_estado, meta_estado_at, objective, duration_days) VALUES (?, ?, 'MEDIA_OK', 2000, 200, 2000, 'USD', 'active', ?, ?, datetime('now'), 'engagement', 7)`, uidD, post, camp, estado);
    insD(postD1, '120253400000000201', 'IN_PROCESS');
    insD(postD2, '120253400000000202', 'IN_PROCESS');
    insD(postD2, '120253400000000203', 'ACTIVE');
    let chromium = null, exePath = null;
    for (const cand of ['/home/hatch/workspace/posty-stores/tools/node_modules/playwright-core', '/tmp/pw-boot/node_modules/playwright-core', path.join(ROOT, 'node_modules', 'playwright-core'), 'playwright-core', 'playwright']) {
      try { chromium = require(cand).chromium; if (chromium) break; } catch (e) {}
    }
    if (chromium) {
      const gl = require('child_process').execSync("ls -d ~/.cache/ms-playwright/chromium*/chrome-linux64/chrome 2>/dev/null | tail -1 || true").toString().trim();
      if (gl) exePath = gl;
    }
    if (!chromium || !exePath) {
      check('D0 · playwright-core + chromium disponibles para el render', false, 'sin chromium');
    } else {
      const browser = await chromium.launch({ executablePath: exePath, args: ['--no-sandbox'] });
      try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const pairs = String(cookieD || '').split('; ').filter(Boolean).map((kv) => {
          const i = kv.indexOf('='); return { name: kv.slice(0, i), value: kv.slice(i + 1), url: BASE };
        });
        if (pairs.length) await context.addCookies(pairs);
        const page = await context.newPage();
        await page.goto(BASE + '/#/app/ads', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body && document.body.innerText.includes('Posteo #'), null, { timeout: 25000 }).catch(() => {});
        await sleep(1500);
        const dom = await page.evaluate((ids) => {
          const txt = document.body ? document.body.innerText : '';
          const contar = (needle) => txt.split(needle).length - 1;
          return {
            txt,
            tarjetasD1: contar('Posteo #' + ids.d1),
            tarjetasD2: contar('Posteo #' + ids.d2),
          };
        }, { d1: postD1, d2: postD2 }).catch(() => null);
        check('D1 · la pantalla de Ads carga con las tarjetas de los posteos sembrados', !!dom && dom.txt.includes('Posteo #'), dom ? '' : 'sin DOM');
        if (dom) {
          check('D2 · UNA tarjeta por posteo: el duplicado de D2 (revisión + corriendo) se ve una sola vez',
            dom.tarjetasD2 === 1, 'D2 aparece ' + dom.tarjetasD2 + ' veces');
          check('D3 · la tarjeta en revisión dice EN REVISIÓN / «Meta está revisando tu aviso»',
            dom.txt.includes('EN REVISIÓN') && dom.txt.includes('Meta está revisando tu aviso'));
          check('D4 · ningún texto dice «pausado» ni «NO ESTÁ SALIENDO» para el aviso en revisión',
            !dom.txt.includes('NO ESTÁ SALIENDO') && !/pausado/i.test(dom.txt));
          const shot = path.join(DATA_DIR, 'ads-pantalla.png');
          await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
          console.log('  (captura de la pantalla de Ads: ' + shot + ')');
        }
        await context.close();
      } finally {
        await browser.close();
      }
    }
  } catch (e) {
    check('§C/D · sin excepciones', false, String((e && e.stack) || e).slice(0, 500) + ' || srv: ' + srvLog.slice(-300));
  } finally {
    try { srv.kill('SIGTERM'); } catch (e) {}
    await sleep(400);
    // (la DATA_DIR se conserva si hubo MAL para inspección; se
    // limpia sola en la próxima corrida por mkdtemp)
    console.log(`\nADS-PERFECTO: ${ok} ok · ${mal} MAL`);
    process.exit(mal ? 1 : 0);
  }
})();
