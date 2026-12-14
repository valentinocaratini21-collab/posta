/* LOTE PRECIO-AR-100K — decisión de Valentino 2026-12-14 10:54–10:58 ART
   («creo que tenemos que bajar el monto en argentina a 100.000 pesos» /
   «muy pocos negocios medianos pueden pagar 200usd» / aprobó «Sí, bajalo
   a $100.000 precio fundador en Argentina»).
   Argentina: $324.000 → $100.000/mes precio fundador (quienes entren
   ahora lo conservan; ya contratados conservan su precio). EE.UU. y
   resto: USD 199 Stripe, sin cambios. Full Pack: sin cambios
   (AR$ 1.500.000 + arranque AR$ 1.800.000).
   §S estáticos: constante única, hardcodeados corregidos (nota Full
   Pack + hoja de pago al final del onboarding), censo 0×324.000 en
   superficies servidas, derivados por fórmula (segundo negocio 80%,
   socio/referido 50%, completo 3×, por-día).
   §B boot real: /api/billing/plans?unico=1 AR = 100000 ARS «$100.000»
   riel mercadopago + completo 300000; US/ES = USD 199 stripe.
   El cobro MP exacto (stub 100000 + mp_base_amount) lo pinea
   test-lote-precio-ars.js re-pineada (B9/B10).
   Control: contra la base prístina v1553 falla en los pines del lote. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
let ok = 0, mal = 0;
function t(nombre, cond, extra) {
  if (cond) { ok++; }
  else { mal++; console.log('  MAL:', nombre, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
}

const plans = require(path.join(ROOT, 'config/plans.js'));
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const appjs = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'public/en/index.html'), 'utf8');
const esIndex = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const chunk = fs.readFileSync(path.join(ROOT, 'public/chunk-ajustes.js'), 'utf8');
const socios = fs.readFileSync(path.join(ROOT, 'socios.js'), 'utf8');

/* ---------- §S · constante y derivados ---------- */
t('S1 PRECIO_ARS_FIJO = 100000', plans.PRECIO_ARS_FIJO === 100000, plans.PRECIO_ARS_FIJO);
const unicoAR = plans.getPlanUnico('AR');
t('S2 único AR: posty, 100000 ARS, label $100.000',
  unicoAR.id === 'posty' && unicoAR.price === 100000 && unicoAR.currency === 'ARS'
  && plans.formatPrice(unicoAR) === '$100.000', unicoAR);
for (const c of ['US', 'ES', 'BR', 'MX', 'UY', 'GB']) {
  const u = plans.getPlanUnico(c);
  t(`S3 único ${c}: USD 199 intacto`, u.price === 199 && u.currency === 'USD', u);
}
t('S4 por-día AR derivado: ≈ $3.333 (100000/30 redondeado)',
  Math.round(unicoAR.price / 30) === 3333);
t('S5 completo AR derivado: 3× = 300000 (fórmula en server)',
  srv.includes('completo: { prices: { posty: 3 * unico.price }') && 3 * unicoAR.price === 300000);
t('S6 segundo negocio AR: mult 0.8 en descuentoEfectivoInfo → $80.000',
  srv.includes("ei.kind === 'negocio' && ei.otroActivo && 0.8 < mult")
  && Math.round(unicoAR.price * 0.8) === 80000);
t('S7 socio chofer: COMISION 0.5 sobre el monto pagado → $50.000/mes',
  socios.includes('const COMISION = 0.5') && Math.round(unicoAR.price * 0.5) === 50000);
t('S8 referido: 50% off (REFERRAL_DISCOUNT) → paga $50.000',
  /REFERRAL_DISCOUNT = 0\.5/.test(srv) && Math.round(unicoAR.price * 0.5) === 50000);

/* ---------- §S · hardcodeados corregidos + censo ---------- */
t('S9 nota Full Pack ES: bajar del pack = AR$ 100.000/mes',
  appjs.includes('seguís solo con Posty (AR$ 100.000/mes)'));
t('S10 Full Pack intacto: AR$ 1.500.000 + arranque AR$ 1.800.000',
  appjs.includes('AR$ 1.500.000') && appjs.includes('AR$ 1.800.000')
  && en.includes('AR$ 1.500.000'));
t('S11 hoja pago onboarding: precio verdad AR $100.000 / $100,000',
  appjs.includes("if (pais === 'AR') return en ? '$100,000 ARS/mo · Mercado Pago' : '$100.000/mes · Mercado Pago';"));
t('S12 línea fundador dinámica (sale del plan, no hardcodeada)',
  appjs.includes('conservan los ${lpFounderAmt} para siempre')
  && en.includes("esc.currency === 'ARS' ? pzFmtEN(esc) : 'US$199'"));
const superficies = { 'server.js': srv, 'public/app.js': appjs, 'public/en/index.html': en,
  'public/index.html': esIndex, 'public/chunk-ajustes.js': chunk, 'socios.js': socios,
  'config/plans.js': fs.readFileSync(path.join(ROOT, 'config/plans.js'), 'utf8') };
for (const [nombre, txt] of Object.entries(superficies)) {
  t(`S13 censo ${nombre}: 0× 324.000/324000/324,000`,
    !/324\.000|324000|324,000/.test(txt));
}
t('S14 sellos: BUILD/PZ_BUILD en paridad y ?v= presente en index ES',
  (srv.match(/const BUILD_ID = '([^']+)'/) || [])[1]
    === (appjs.match(/const PZ_BUILD = '([^']+)'/) || [])[1]
  && /app\.js\?v=\d+/.test(esIndex));

/* ---------- §B · boot real ---------- */
const PORT = 18772;
const BASE = `http://127.0.0.1:${PORT}`;
async function api(method, p) {
  const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json' } });
  let data = null;
  try { data = await r.json(); } catch (e) {}
  return { status: r.status, data };
}

(async () => {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'precio-ar-100k-boot-'));
  const srvProc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: TMP, PORT: String(PORT), SESSION_SECRET: 'test-secret',
      ADMIN_TOKEN: 'test-admin',
      NODE_PATH: process.env.NODE_PATH || '/home/hatch/workspace/posta/node_modules' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srvProc.stdout.on('data', (d) => { srvLog += d; });
  srvProc.stderr.on('data', (d) => { srvLog += d; });
  try {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) {
      try { const r = await fetch(`${BASE}/api/version`); up = r.ok; } catch (e) {}
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    t('B0 boot levanta', up, srvLog.slice(-400));
    const pAr = await api('GET', '/api/billing/plans?country=AR&unico=1');
    const planAr = pAr.data && pAr.data.plans && pAr.data.plans[0];
    t('B1 AR ?unico=1: 100000 ARS, label $100.000, riel mercadopago',
      pAr.status === 200 && planAr && planAr.price === 100000 && planAr.currency === 'ARS'
      && planAr.price_label === '$100.000' && pAr.data.currency === 'ARS'
      && pAr.data.rail === 'mercadopago', pAr.data);
    t('B2 AR ancla: desde = $100.000, cm $1.000.000 intacto',
      pAr.data.anchor && pAr.data.anchor.desde === '$100.000'
      && pAr.data.anchor.cm === 'desde $1.000.000 por mes', pAr.data && pAr.data.anchor);
    t('B3 AR completo derivado servido: 300000',
      pAr.data.completo && pAr.data.completo.prices.posty === 300000, pAr.data && pAr.data.completo);
    const pUs = await api('GET', '/api/billing/plans?country=US&unico=1');
    t('B4 US ?unico=1: USD 199 stripe intacto',
      pUs.status === 200 && pUs.data.plans[0].price === 199
      && pUs.data.currency === 'USD' && pUs.data.rail === 'stripe', pUs.data);
    const pEs = await api('GET', '/api/billing/plans?country=ES&unico=1');
    t('B5 ES ?unico=1: USD 199 stripe intacto',
      pEs.status === 200 && pEs.data.plans[0].price === 199 && pEs.data.rail === 'stripe', pEs.data);
  } finally {
    srvProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 800));
    try { process.kill(srvProc.pid, 0); srvProc.kill('SIGKILL'); } catch (e) {}
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  console.log(`PRECIO-AR-100K: ${ok} ok · ${mal} mal`);
  process.exit(mal ? 1 : 0);
})();
