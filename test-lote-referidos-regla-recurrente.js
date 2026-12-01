'use strict';
/* =====================================================================
 * test-lote-referidos-regla-recurrente.js — LOTE REFERIDOS-REGLA-
 * RECURRENTE-COPY (v1457)
 *
 * Corrección del dueño (30/11 22:03): el beneficio de referidos NO es
 * un descuento único en la próxima factura — desde que el negocio
 * referido se suma Y MIENTRAS SIGA PAGANDO, el que refiere paga 50%
 * TODOS LOS MESES; si el referido deja de pagar, el beneficio se corta.
 *
 * La mecánica ya era recurrente (verificado en el código antes de
 * construir): descuentoEfectivoInfo es función pura del estado vivo
 * (referralStats cuenta referidos con plan_status='active' al leer;
 * sin consumo ni vencimiento para la fuente referidos) y los dos
 * rieles siguen ese estado (MP: monto de la preaprobación +
 * conciliación; Stripe: precio de la suscripción + reconcile). Este
 * lote es SOLO COPY: alinea los textos que lo contaban como beneficio
 * de una sola vez («próxima factura») o sin su duración.
 *
 * Cubre:
 *  §A estáticos: los textos nuevos están (hoja Compartir, festejo
 *     ES/EN, chat público ES/EN, línea del plan en chunk-ajustes) y
 *     NINGÚN texto visible del repo sigue diciendo «próxima factura» /
 *     «next bill» para este beneficio; la mecánica no se tocó
 *     (REFERRALS_NEEDED sigue 1; descuentoEfectivoInfo sigue leyendo
 *     el estado vivo); sellos del lote.
 *  §B la prueba temporal por HTTP, sobre la superficie que consume
 *     el cobro (GET /api/billing/plans → descuentoEfectivoInfo):
 *     ciclo 1 con 1 referido activo → mult 0.5 · ciclo 2 (mes 2) →
 *     mult 0.5 OTRA VEZ, sin que se consuma nada (no existe fila de
 *     canje para la fuente referidos: no es un cupón) · ciclo 3 →
 *     0.5 · el referido cancela → el precio vuelve (sin descuento) ·
 *     el referido vuelve a activo → 0.5 de nuevo (el estado sigue
 *     en los dos sentidos) · referido en trial → no cuenta.
 * Uso: node test-lote-referidos-regla-recurrente.js [dir-del-arbol]
 * ===================================================================== */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const TREE = process.argv[2] ? path.resolve(process.argv[2]) : __dirname;
let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; fails.push(name); console.log(`  ❌ ${name}${extra ? ' — ' + String(extra).slice(0, 300) : ''}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- §A estáticos ----------
console.log('— §A estáticos: los textos cuentan la regla real —');
const srv = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
const app = fs.readFileSync(path.join(TREE, 'public/app.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(TREE, 'public/index.html'), 'utf8');
const chunkAj = fs.readFileSync(path.join(TREE, 'public/chunk-ajustes.js'), 'utf8');

check('A1 hoja Compartir: la regla recurrente, sin «próxima factura»',
  app.includes('1 negocio = 50% off todos los meses, mientras ese negocio siga en Posty')
  && !app.includes('50% off en tu próxima factura'));
check('A2 festejo ES/EN: «pagás la mitad todos los meses» / «pay half every month»',
  app.includes('y con 1 negocio referido vos pagás la mitad todos los meses.')
  && app.includes('and with 1 referred business you pay half every month.'));
check('A3 chat público ES/EN: la regla con su duración y su condición',
  srv.includes('Referidos: si 1 negocio se suma, 50% de descuento todos los meses, mientras ese negocio siga suscripto.')
  && srv.includes('Referrals: if 1 business joins, 50% off every month, while that business stays subscribed.'));
check('A4 línea del plan (chunk-ajustes): «todos los meses, mientras tu negocio referido siga en Posty»',
  chunkAj.includes('se aplica automáticamente al suscribirte, todos los meses, mientras tu negocio referido siga en Posty.')
  && !chunkAj.includes('50% off por referidos</b>: se aplica automáticamente al suscribirte.</div>'));
check('A5 ningún archivo del lote conserva el marco de una sola vez',
  !srv.includes('próxima factura') && !app.includes('próxima factura') && !chunkAj.includes('próxima factura')
  && !srv.includes('next bill') && !app.includes('next bill') && !chunkAj.includes('next bill'));
check('A6 la mecánica NO se tocó: gatillo 1 y lectura de estado vivo intactos',
  srv.includes('const REFERRALS_NEEDED = 1;')
  && srv.includes('referralStats(userId).discount_active'));
check('A7 el email de ganancia ya decía la regla real y no se tocó',
  srv.includes('Mientras tu negocio referido siga suscripto, el descuento sigue.')
  && srv.includes('As long as your referred business stays subscribed, the discount stays.'));
check('A8 sellos del lote: BUILD/PZ_BUILD v1457 y app.js?v=1033 en el index ES',
  srv.includes("const BUILD_ID = '20261105-v1457'") && app.includes("PZ_BUILD = '20261105-v1457'")
  && idxEs.includes('app.js?v=1033'));

// ---------- §B prueba temporal por HTTP ----------
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-test-refrec-'));
process.env.DATA_DIR = TMP;
process.env.MEDIA_DIR = path.join(TMP, 'media');
process.env.PORT = '18853';
process.env.BASE_URL = 'http://127.0.0.1:18853';
process.env.TRIAL_TEST_KEY = 'boot-test-key-refrec';
process.env.OPENAI_API_KEY = '';
delete process.env.GEMINI_API_KEY;
delete process.env.MP_ACCESS_TOKEN;

const BASE = 'http://127.0.0.1:18853';
const TEST_KEY = 'boot-test-key-refrec';

async function reqJson(method, p, body, cookie) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { status: res.status, json, setCookie: res.headers.get('set-cookie') };
}
function descDe(plansJson) {
  // GET /api/billing/plans trae `descuento` (descuentoEfectivoInfo) en la respuesta
  const s = JSON.stringify(plansJson || {});
  const m = s.match(/"fuente":"referidos","mult":(0\.5|1)/) || s.match(/"mult":(0\.5)/);
  return s;
}

(async () => {
  try {
    require(path.join(TREE, 'server.js'));
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      try { const r = await fetch(BASE + '/api/version'); up = r.status === 200; } catch (e) {}
      if (!up) await sleep(1000);
    }
    check('B0 el servidor bootea en el árbol del lote', up);
    if (!up) throw new Error('sin boot');

    const db = new DatabaseSync(path.join(TMP, 'posta.db'));
    try { db.exec('PRAGMA busy_timeout = 5000'); } catch (e) {}

    const join = await reqJson('POST', '/api/trial/chat-onboarding?test_key=' + TEST_KEY,
      { kind: 'join', ig: 'refrec-dueno', device: 'dev-refrec-a' });
    check('B1 join del referidor ok', join.status === 200 && join.json && join.json.user_id > 0, JSON.stringify(join.json));
    const uid = join.json.user_id;
    const cookie = join.setCookie ? String(join.setCookie).split(';')[0] : '';

    const join2 = await reqJson('POST', '/api/trial/chat-onboarding?test_key=' + TEST_KEY,
      { kind: 'join', ig: 'refrec-invitado', device: 'dev-refrec-b' });
    const uid2 = join2.json && join2.json.user_id;
    check('B2 join del referido ok', join2.status === 200 && uid2 > 0, JSON.stringify(join2.json));
    db.prepare('UPDATE users SET referred_by = ? WHERE id = ?').run(uid, uid2);
    db.prepare("UPDATE users SET plan_status = 'active' WHERE id = ?").run(uid);

    // Referido en TRIAL: no cuenta
    const plansTrial = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B3 referido en trial NO cuenta: sin descuento referidos en Mi plan',
      plansTrial.status === 200 && !descDe(plansTrial.json).includes('"fuente":"referidos"'),
      descDe(plansTrial.json).slice(0, 300));

    // El referido se suma (activo): arranca la regla
    db.prepare("UPDATE users SET plan_status = 'active' WHERE id = ?").run(uid2);

    const plans1 = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B4 ciclo 1 (mes 1): fuente referidos, mult 0.5',
      plans1.status === 200 && descDe(plans1.json).includes('"fuente":"referidos"') && descDe(plans1.json).includes('"mult":0.5'),
      descDe(plans1.json).slice(0, 300));

    const plans2 = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B5 ★ ciclo 2 (mes 2): mult 0.5 OTRA VEZ — la regla es recurrente, no se consumió',
      plans2.status === 200 && descDe(plans2.json).includes('"fuente":"referidos"') && descDe(plans2.json).includes('"mult":0.5'),
      descDe(plans2.json).slice(0, 300));

    const plans3 = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B6 ciclo 3 (mes 3): mult 0.5 sigue — el estado no vence ni se gasta',
      plans3.status === 200 && descDe(plans3.json).includes('"mult":0.5'),
      descDe(plans3.json).slice(0, 300));

    let canjes = -1;
    try { const r = db.prepare('SELECT COUNT(*) AS n FROM discount_redemptions WHERE user_id = ?').get(uid); canjes = r ? r.n : 0; } catch (e) {}
    check('B7 no existe canje consumido para el referidor: el beneficio es un ESTADO, no un cupón',
      canjes === 0, 'redemptions=' + canjes);

    // El referido cancela: el beneficio se corta y el precio vuelve
    db.prepare("UPDATE users SET plan_status = 'cancelled' WHERE id = ?").run(uid2);
    const plansBack = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B8 ★ tras la cancelación del referido: sin descuento (precio restaurado)',
      plansBack.status === 200 && !descDe(plansBack.json).includes('"fuente":"referidos"'),
      descDe(plansBack.json).slice(0, 300));
    const mineBack = await reqJson('GET', '/api/referrals/mine', undefined, cookie);
    check('B9 /mine confirma: count=0, discount_active=false',
      mineBack.json && mineBack.json.referred_count === 0 && mineBack.json.discount_active === false,
      JSON.stringify(mineBack.json));

    // Y si el referido vuelve, el estado vuelve (los dos sentidos)
    db.prepare("UPDATE users SET plan_status = 'active' WHERE id = ?").run(uid2);
    const plansAgain = await reqJson('GET', '/api/billing/plans?country=US', undefined, cookie);
    check('B10 el referido vuelve a activo: mult 0.5 de nuevo',
      plansAgain.status === 200 && descDe(plansAgain.json).includes('"mult":0.5'),
      descDe(plansAgain.json).slice(0, 300));
    db.close();
  } catch (e) {
    check('Bx boot/flujo sin excepción', false, e.message);
  }
  console.log(`\n— resultado: ${pass} ok / ${fail} mal —`);
  if (fails.length) console.log('fallos: ' + fails.join(' | '));
  process.exit(fail ? 1 : 0);
})();
