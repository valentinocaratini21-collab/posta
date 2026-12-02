'use strict';
// ============================================================================
// (LOTE SOCIOS-CHOFERES) Socios que venden Posty desde el auto (choferes de
// Uber y similares): ponen un flyer con QR en el auto y le venden Posty a
// los pasajeros. El socio se lleva el 50% de CADA mes que el cliente paga,
// todos los meses mientras el cliente siga pagando.
//
// Piezas:
//  · Ruta pública GET /app?ref=<CODIGO>: guarda la atribución (cookie
//    pz_socio_ref, 30 días) y redirige a la prueba conservando el ref. El
//    destino sale de destinoApp(): hoy la prueba; si mañana existen
//    APP_STORE_URL / PLAY_STORE_URL en el entorno, el mismo QR (ya impreso)
//    manda a la tienda según el teléfono, sin tocar el papel.
//  · Atribución en el alta: users.ref_socio guarda el código del socio de
//    origen (lo estampan /api/auth/register, el alta inmediata de
//    magic-request, el canje de magic link y la fila invitada de
//    /api/guest/start — la subida de invitado conserva la misma fila).
//    Un ref desconocido NO se atribuye: se ignora y el alta sigue normal.
//  · Panel del socio: GET /socios/<token> — página pública de SOLO LECTURA,
//    sin usuario ni contraseña. El token es largo y no adivinable; muestra
//    SOLO lo del socio (su código, su link, sus clientes con estado y meses
//    pagos, y su 50% por mes). Sin emails ni datos de pago de los clientes.
//  · Vista del dueño: GET /api/admin/socios (token admin) + POST
//    /api/admin/socios para dar de alta socios nuevos.
//
// REGLA DE CÓDIGOS (pedido del dueño, 2026-12-01): el código de un socio es
// su PRIMER NOMBRE en mayúsculas (Fernando → FERNANDO). Si dos socios
// comparten el primer nombre, el siguiente lleva sufijo numérico:
// FERNANDO2, FERNANDO3… (lo resuelve codigoParaNombre()).
//
// FUENTE DE VERDAD de los meses pagos: la tabla events — una fila
// name='payment_ok' por cobro confirmado (Stripe invoice.paid y la
// activación, webhook authorized de Mercado Pago), la misma verdad que usa
// el tablero de analytics. Los eventos del mismo mes calendario cuentan UNA
// vez (la activación y el primer invoice.paid de Stripe pueden caer el
// mismo mes: es UN mes pago). El monto de cada mes es el precio vigente de
// la cuenta (analyticsPriceFor del servidor: founder_price / Stripe /
// mp_base_amount real / precio de lista por país) y la comisión es el 50%.
//
// «Ya cobrado» vs «pendiente»: la tabla socio_pagos registra los meses que
// el dueño ya le pagó AL SOCIO (lo marca el dueño desde su superficie de
// gestión). Sin fila = pendiente. La plata no se mueve sola: el panel
// calcula y el dueño paga.
// ============================================================================
const crypto = require('crypto');

const COOKIE_SOCIO = 'pz_socio_ref';
const COMISION = 0.5; // el socio se lleva el 50% de cada mes que el cliente paga

// ---------- Esquema + semilla ----------
function ensureSociosSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS socios (
    codigo TEXT PRIMARY KEY,
    nombre TEXT NOT NULL DEFAULT '',
    token TEXT NOT NULL UNIQUE,
    activo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS socio_pagos (
    socio_codigo TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    mes TEXT NOT NULL,
    pagado_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (socio_codigo, user_id, mes)
  )`);
  // Piloto: Fernando (Argentina). El nombre queda editable en la tabla.
  const ya = db.prepare('SELECT codigo FROM socios WHERE codigo = ?').get('FERNANDO');
  if (!ya) {
    db.prepare('INSERT INTO socios (codigo, nombre, token) VALUES (?, ?, ?)')
      .run('FERNANDO', 'Fernando', nuevoToken());
  }
}

function nuevoToken() {
  return crypto.randomBytes(24).toString('base64url'); // 32 caracteres, no adivinable
}

// REGLA DE CÓDIGOS: primer nombre en mayúsculas; si ya existe, sufijo
// numérico empezando en 2 (FERNANDO, FERNANDO2, FERNANDO3…).
function codigoParaNombre(db, nombre) {
  const base = String(nombre || '').trim().split(/\s+/)[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) || 'SOCIO';
  let codigo = base, n = 1;
  while (db.prepare('SELECT 1 FROM socios WHERE codigo = ?').get(codigo)) {
    n += 1; codigo = base + n;
  }
  return codigo;
}

function crearSocio(db, nombre) {
  const limpio = String(nombre || '').trim().slice(0, 60);
  if (!limpio) return { error: 'nombre_vacio' };
  const codigo = codigoParaNombre(db, limpio);
  const token = nuevoToken();
  db.prepare('INSERT INTO socios (codigo, nombre, token) VALUES (?, ?, ?)')
    .run(codigo, limpio, token);
  return { codigo, nombre: limpio, token };
}

function socioPorCodigo(db, codigo) {
  const c = String(codigo || '').trim().toUpperCase().slice(0, 24);
  if (!/^[A-Z0-9]{2,24}$/.test(c)) return null;
  try { return db.prepare('SELECT * FROM socios WHERE codigo = ? AND activo = 1').get(c) || null; }
  catch (e) { return null; }
}

function socioPorToken(db, token) {
  const t = String(token || '').trim();
  if (t.length < 20) return null;
  try { return db.prepare('SELECT * FROM socios WHERE token = ? AND activo = 1').get(t) || null; }
  catch (e) { return null; }
}

// Estampa la cookie de atribución si la request trae ?ref=<socio válido>.
// La entrada real del piloto es /prueba?ref=FERNANDO (el QR impreso apunta
// ahí): los handlers de /prueba y /en/prueba llaman esto antes de servir la
// página, y /app lo usa al redirigir. Sin ref válido no toca nada.
function estamparCookieSiRef(db, req, res) {
  const ref = normalizarRef(req && req.query && req.query.ref);
  if (!ref) return '';
  const socio = socioPorCodigo(db, ref);
  if (!socio) return '';
  res.setHeader('Set-Cookie', `${COOKIE_SOCIO}=${socio.codigo}; Path=/; Max-Age=${30 * 24 * 3600}; SameSite=Lax`);
  return socio.codigo;
}

// ---------- Atribución ----------
// Normaliza un ref entrante (query/body) a MAYÚSCULAS, como viven los códigos.
function normalizarRef(ref) {
  return String(ref || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

// Lee la cookie pz_socio_ref sin cookie-parser (parseo manual del header).
function refDeCookie(req) {
  const raw = (req && req.headers && req.headers.cookie) || '';
  for (const parte of String(raw).split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    if (parte.slice(0, i).trim() === COOKIE_SOCIO) {
      try { return normalizarRef(decodeURIComponent(parte.slice(i + 1).trim())); }
      catch (e) { return normalizarRef(parte.slice(i + 1).trim()); }
    }
  }
  return '';
}

// El código de socio que corresponde atribuir a un alta: primero el que
// trae el payload (body.socio / body.ref_socio), después la cookie que dejó
// /app. Solo atribuye códigos REGISTRADOS y activos: un ref desconocido se
// ignora (devuelve '') y el alta sigue su curso normal.
function socioParaAlta(db, req, body) {
  const b = body || {};
  const candidatos = [b.socio, b.ref_socio, refDeCookie(req)];
  for (const cand of candidatos) {
    const codigo = normalizarRef(cand);
    if (codigo && socioPorCodigo(db, codigo)) return codigo;
  }
  return '';
}

// ---------- Destino de /app ----------
// Hoy: la prueba. Mañana, con las tiendas vivas, basta con cargar
// APP_STORE_URL y/o PLAY_STORE_URL en el entorno: el QR impreso no cambia.
function destinoApp(req) {
  const ua = String((req && req.headers && req.headers['user-agent']) || '');
  const ios = /iphone|ipad|ipod/i.test(ua);
  const android = /android/i.test(ua);
  if (ios && process.env.APP_STORE_URL) return process.env.APP_STORE_URL;
  if (android && process.env.PLAY_STORE_URL) return process.env.PLAY_STORE_URL;
  if (!ios && !android) {
    if (process.env.APP_STORE_URL && process.env.PLAY_STORE_URL) return null; // desktop: cae a la prueba
  }
  return null; // sin tiendas configuradas: la prueba
}

// ---------- Meses pagos y comisiones ----------
// Meses pagos de una cuenta: meses calendario con al menos un payment_ok.
function mesesPagosDe(db, userId) {
  const rows = db.prepare(
    `SELECT DISTINCT substr(created_at, 1, 7) AS mes FROM events
     WHERE name = 'payment_ok' AND user_id = ? ORDER BY mes ASC`
  ).all(userId);
  return rows.map((r) => r.mes);
}

// Estado del cliente para el panel: en prueba / activo / dejó de pagar.
function estadoCliente(u, meses) {
  if (u.plan_status === 'active') return 'activo';
  if (meses > 0 || u.plan_status === 'cancelled') return 'dejo_de_pagar';
  if (u.trial_ends_at && Number(u.trial_ends_at) > Date.now()) return 'en_prueba';
  return 'dejo_de_pagar';
}

const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function etiquetaMes(mes) { // '2026-12' → 'diciembre 2026'
  const [y, m] = String(mes).split('-');
  return (MESES_ES[Number(m) - 1] || mes) + ' ' + y;
}

function formatoMonto(amount, currency) {
  const n = Number(amount) || 0;
  if (currency === 'USD') return 'US$' + n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  // ARS (y resto): pesos sin decimales, separador de miles con punto.
  return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Arma la foto completa de un socio: sus clientes atribuidos con estado,
// meses pagos (con monto del mes y su 50%), y totales por moneda separando
// lo ya cobrado al socio de lo pendiente. priceFor(u) es el
// analyticsPriceFor del servidor (única deducción de precio/moneda).
function resumenSocio(db, socio, priceFor) {
  const clientes = db.prepare(
    `SELECT u.id, u.plan, u.plan_status, u.trial_ends_at, u.stripe_subscription_id,
            u.mp_preapproval_id, u.mp_base_amount, u.founder_price, u.founder_currency, u.lang,
            p.business_name, p.ig_username
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.ref_socio = ? ORDER BY u.id ASC`
  ).all(socio.codigo);
  const pagosHechos = new Set(
    db.prepare('SELECT user_id, mes FROM socio_pagos WHERE socio_codigo = ?').all(socio.codigo)
      .map((r) => r.user_id + '|' + r.mes)
  );
  const salida = [];
  const totales = {}; // por moneda: { cobrado, pendiente }
  for (const u of clientes) {
    const meses = mesesPagosDe(db, u.id);
    const precio = priceFor ? priceFor(u) : null;
    const detalle = meses.map((mes) => {
      const monto = precio ? precio.amount : 0;
      const comision = Math.round(monto * COMISION * 100) / 100;
      const cobrado = pagosHechos.has(u.id + '|' + mes);
      const cur = precio ? precio.currency : 'ARS';
      if (!totales[cur]) totales[cur] = { cobrado: 0, pendiente: 0 };
      totales[cur][cobrado ? 'cobrado' : 'pendiente'] += comision;
      return { mes, etiqueta: etiquetaMes(mes), monto, comision, moneda: cur, cobrado };
    });
    salida.push({
      user_id: u.id,
      negocio: (u.business_name || '').trim() || (u.ig_username ? '@' + u.ig_username : 'Negocio sin nombre'),
      ig: (u.ig_username || '').trim(),
      estado: estadoCliente(u, meses.length),
      meses: detalle,
    });
  }
  return { socio: { codigo: socio.codigo, nombre: socio.nombre }, clientes: salida, totales };
}

// ---------- Página pública del socio ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function paginaSocio(resumen, linkApp) {
  const { socio, clientes, totales } = resumen;
  const filasTotales = Object.entries(totales).map(([cur, t]) =>
    `<div class="tot"><span>Ya cobraste</span><strong>${esc(formatoMonto(t.cobrado, cur))}</strong></div>
     <div class="tot"><span>Te falta cobrar</span><strong>${esc(formatoMonto(t.pendiente, cur))}</strong></div>`).join('');
  const tarjetas = clientes.length ? clientes.map((c) => {
    const estadoTxt = c.estado === 'activo' ? 'Activo' : (c.estado === 'en_prueba' ? 'En prueba' : 'Dejó de pagar');
    const meses = c.meses.length ? c.meses.map((m) =>
      `<li><span>${esc(m.etiqueta)}</span><span class="monto">${esc(formatoMonto(m.comision, m.moneda))}</span><span class="chip ${m.cobrado ? 'ok' : 'pend'}">${m.cobrado ? 'cobrado' : 'pendiente'}</span></li>`).join('')
      : '<li class="sin">Todavía no pagó su primer mes.</li>';
    return `<section class="card">
      <header><h3>${esc(c.negocio)}</h3><span class="estado ${c.estado}">${estadoTxt}</span></header>
      ${c.ig ? `<p class="ig">@${esc(c.ig)}</p>` : ''}
      <ul class="meses">${meses}</ul>
    </section>`;
  }).join('') : '<p class="vacio">Todavía no llegó ningún cliente con tu link. Cuando un negocio se registre con tu QR, aparece acá.</p>';
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Panel de socio · ${esc(socio.nombre)} · Posty</title>
<style>
  * { box-sizing: border-box; } body { margin: 0; font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; background: #F4F8FB; color: #0A1E33; }
  .wrap { max-width: 640px; margin: 0 auto; padding: 20px 16px 48px; }
  .brand { color: #2793C8; font-weight: 800; font-size: 15px; letter-spacing: .04em; }
  h1 { font-size: 26px; margin: 6px 0 2px; } .sub { color: #54657A; margin: 0 0 18px; }
  .linkbox { background: #fff; border: 1px solid #DCE8F0; border-radius: 14px; padding: 14px 16px; margin-bottom: 18px; }
  .linkbox code { display: block; margin-top: 6px; font-size: 14px; word-break: break-all; color: #2793C8; }
  .totales { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px; }
  .tot { background: #0A1E33; color: #fff; border-radius: 14px; padding: 14px 16px; } .tot span { display: block; font-size: 13px; opacity: .75; } .tot strong { font-size: 22px; }
  .card { background: #fff; border: 1px solid #DCE8F0; border-radius: 14px; padding: 16px; margin-bottom: 12px; }
  .card header { display: flex; justify-content: space-between; align-items: center; gap: 10px; } .card h3 { margin: 0; font-size: 18px; }
  .ig { color: #54657A; margin: 2px 0 8px; font-size: 14px; }
  .estado { font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: #E8EEF3; }
  .estado.activo { background: #DFF5E3; color: #137333; } .estado.en_prueba { background: #FFF3D6; color: #8A6100; } .estado.dejo_de_pagar { background: #FDE7E7; color: #A4262C; }
  ul.meses { list-style: none; margin: 8px 0 0; padding: 0; } ul.meses li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid #EEF3F7; font-size: 15px; }
  ul.meses li .monto { margin-left: auto; font-weight: 700; } ul.meses li.sin { color: #54657A; }
  .chip { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; } .chip.ok { background: #DFF5E3; color: #137333; } .chip.pend { background: #FFF3D6; color: #8A6100; }
  .vacio { background: #fff; border: 1px dashed #B9CFDE; border-radius: 14px; padding: 18px; color: #54657A; }
  .pie { color: #54657A; font-size: 13px; margin-top: 22px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="brand">POSTY · SOCIOS</div>
  <h1>Hola, ${esc(socio.nombre)}</h1>
  <p class="sub">Este es tu panel: acá ves los negocios que llegaron con tu link, los meses que pagaron y tu 50% de cada mes.</p>
  <div class="linkbox">Tu link de venta (el mismo de tu QR):
    <code>${esc(linkApp)}</code>
  </div>
  <div class="totales">${filasTotales || '<div class="tot"><span>Ya cobraste</span><strong>$0</strong></div><div class="tot"><span>Te falta cobrar</span><strong>$0</strong></div>'}</div>
  <h2 style="font-size:19px;margin:0 0 10px">Tus clientes</h2>
  ${tarjetas}
  <p class="pie">Por cada mes que un cliente tuyo paga Posty, te corresponde el 50%. Si un mes figura «pendiente», es porque todavía no te lo pagamos.</p>
</div>
</body>
</html>`;
}

// ---------- Rutas ----------
function registerSociosRoutes(app, db, deps) {
  const requireAdminToken = deps.requireAdminToken;
  const priceFor = deps.priceFor;
  ensureSociosSchema(db);

  // Alias inteligente: guarda la atribución y manda a destino. (La entrada
  // impresa del piloto es /prueba?ref=… directo; /app queda como alias y
  // como destino futuro de las tiendas, sin tocar el papel.)
  app.get('/app', (req, res) => {
    const ref = normalizarRef(req.query && req.query.ref);
    if (ref) estamparCookieSiRef(db, req, res);
    const tienda = destinoApp(req);
    if (tienda) {
      const sep = tienda.includes('?') ? '&' : '?';
      return res.redirect(302, ref ? tienda + sep + 'ref=' + encodeURIComponent(ref) : tienda);
    }
    const lang = String((req.headers['accept-language'] || '')).toLowerCase();
    const base = lang.startsWith('en') ? '/en/prueba' : '/prueba';
    return res.redirect(302, ref ? base + '?ref=' + encodeURIComponent(ref) : base);
  });

  // Panel público del socio (solo lectura, por token personal).
  app.get('/socios/:token', (req, res) => {
    const socio = socioPorToken(db, req.params.token);
    if (!socio) return res.status(404).send('Este link no existe o ya no está activo.');
    res.setHeader('Cache-Control', 'no-store');
    const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
    const resumen = resumenSocio(db, socio, priceFor);
    res.type('html').send(paginaSocio(resumen, base + '/prueba?ref=' + socio.codigo));
  });

  // Vista del dueño: todos los socios con sus números.
  app.get('/api/admin/socios', requireAdminToken, (req, res) => {
    try {
      const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
      const socios = db.prepare('SELECT * FROM socios ORDER BY created_at ASC, codigo ASC').all();
      res.json({
        ok: true,
        socios: socios.map((s) => ({
          ...resumenSocio(db, s, priceFor),
          activo: !!s.activo,
          link_app: base + '/prueba?ref=' + s.codigo,
          panel_url: base + '/socios/' + s.token,
        })),
      });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
  });

  // Alta de un socio nuevo (el código sale del nombre, regla de la casa).
  app.post('/api/admin/socios', requireAdminToken, (req, res) => {
    try {
      const r = crearSocio(db, (req.body || {}).nombre);
      if (r.error) return res.status(400).json({ ok: false, error: r.error });
      const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
      res.json({ ok: true, socio: { codigo: r.codigo, nombre: r.nombre, link_app: base + '/prueba?ref=' + r.codigo, panel_url: base + '/socios/' + r.token } });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
  });

  // El dueño marca que ya le pagó al socio la comisión de un mes.
  app.post('/api/admin/socios/pago', requireAdminToken, (req, res) => {
    try {
      const b = req.body || {};
      const socio = socioPorCodigo(db, b.codigo);
      if (!socio) return res.status(404).json({ ok: false, error: 'socio_no_existe' });
      const userId = Number(b.user_id) || 0;
      const mes = String(b.mes || '').slice(0, 7);
      if (!userId || !/^\d{4}-\d{2}$/.test(mes)) return res.status(400).json({ ok: false, error: 'datos_invalidos' });
      if (b.pagado === false) {
        db.prepare('DELETE FROM socio_pagos WHERE socio_codigo = ? AND user_id = ? AND mes = ?').run(socio.codigo, userId, mes);
      } else {
        db.prepare('INSERT OR IGNORE INTO socio_pagos (socio_codigo, user_id, mes) VALUES (?, ?, ?)').run(socio.codigo, userId, mes);
      }
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
  });
}

module.exports = {
  COOKIE_SOCIO, COMISION,
  ensureSociosSchema, codigoParaNombre, crearSocio,
  socioPorCodigo, socioPorToken, normalizarRef, refDeCookie, socioParaAlta, estamparCookieSiRef,
  destinoApp, mesesPagosDe, estadoCliente, etiquetaMes, formatoMonto,
  resumenSocio, registerSociosRoutes,
};
