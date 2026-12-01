// ads-billetera.js — Billetera de ads por moneda (LOTE ADS-BILLETERA +
// LOTE RIEL-SUSCRIPCION v878).
//
// El cliente CARGA PLATA y ELIGE el posteo; Posty hace TODO el resto
// (público, presupuesto desde el saldo, creación del ad en Meta,
// gestión). Dos pasos del cliente, nada más. La moneda sigue al riel
// de la suscripción (v878): Stripe → USD ($20/$50/$100, Stripe
// off-session con la tarjeta guardada); Mercado Pago → ARS (carga por
// preferencia de checkout, presupuestos $5.000/$10.000/$20.000).
//
// Este módulo es puro + inyectado: NO importa Stripe, Meta ni server.js.
// El cobro, la acreditación, la creación del ad y el débito llegan como
// funciones inyectadas, así los tests verifican los gates sin tocar dinero
// real ni la API de Meta.
//
// REGLAS DURAS (no se negocian):
// - La billetera tiene UNA moneda por usuario: USD (riel Stripe) o ARS
//   (riel Mercado Pago). NUNCA se mezclan. Cargar en una moneda con
//   saldo > 0 en la otra se rechaza ('saldo_ars_pendiente' para la carga
//   USD, 'saldo_usd_pendiente' para la carga ARS); con saldo 0, la
//   primera carga migra la moneda (el endpoint lo hace; acá solo se
//   verifica).
// - El DÉBITO ocurre SOLO cuando el ad se creó bien. Si la creación falla,
//   NO se debita nada (fail-closed). El orden es: gates → crear ad →
//   debitar → registrar. Si el débito falla DESPUÉS de crear el ad (carrera
//   por el saldo), se registra 'debito_fallido' con el campaign id para
//   revisión manual: nunca se traga.
// - Permiso ads_management verificado ANTES de gastar (gate estricto, igual
//   que impulsar-unclic): sin verificar = bloqueado, nunca se asume.
// - Sin tasa USD→ARS (IMPULSO_TASA_ARS sin definir) → 'conversion_pendiente'
//   SIN gasto: la tasa la define Valentino, acá nunca se inventa. El
//   impulso ARS NO necesita conversión (el gasto ya es pesos) y por eso
//   no pasa por ese gate.
// - Sin reembolso automático: todo fallo con plata de por medio queda
//   registrado para revisión manual.
// - Un solo débito por impulso: el reintento (mismo cliente + posteo +
//   monto + mismo día) devuelve el impulso ya hecho, sin segundo débito ni
//   segundo ad. La comprobación va ANTES del chequeo de saldo: si no, el
//   reintento fallaría con saldo_insuficiente porque el saldo ya bajó.
// - Montos fijos USD $20/$50/$100 (los existentes) y ARS $5.000/$10.000/
//   $20.000 (los de config/ads.js, no inventados), 7 días (la duración
//   existente). Sin fee en USD (spec aprobado del flujo USD); fee del 10%
//   en ARS (adSplit, el fee del flujo viejo ARS).
'use strict';

// - Demo: si la cuenta está en modo demo (settings.demo_mode = 1, sin IG
//   conectado), NADA se cobra, se acredita, se crea ni se debita. El
//   servidor pasa `demo` desde getSettings; el módulo lo respeta primero.
const MONTOS_CARGA_USD = [20, 50, 100];
const DIAS_BILLETERA = 7;

// (LOTE RIEL-SUSCRIPCION v878) La moneda sigue al riel de la suscripción:
// Stripe → USD ($20/$50/$100, off-session); Mercado Pago → ARS. Los
// montos ARS son los del flujo viejo (config/ads.js, en centavos):
// carga $10.000/$20.000/$50.000, presupuestos $5.000/$10.000/$20.000.
// Acá van en pesos enteros (el cliente y el servidor hablan en pesos;
// a centavos se pasa multiplicando por 100 en el borde).
const MONTOS_CARGA_ARS = [10000, 20000, 50000];
const MONTOS_IMPULSO_ARS = [5000, 10000, 20000];

// (LOTE ADS-DIRECTO v759) Corte de caption por palabra, nunca a mitad:
// si el corte cae justo en un límite de palabra se queda ahí; si no, se
// retrocede al último espacio; sin espacio, corte duro. Siempre con …
// cuando se recorta. Espejo en el cliente: anaCortarCaption.
function cortarCaption(texto, max) {
  const t = String(texto || '');
  const m = Math.max(0, Math.floor(Number(max) || 0));
  if (!m || t.length <= m) return t;
  const recorte = t.slice(0, m);
  if (t[m] === ' ') return recorte + '…';
  const ultimoEspacio = recorte.lastIndexOf(' ');
  if (ultimoEspacio > 0) return recorte.slice(0, ultimoEspacio) + '…';
  return recorte + '…';
}

function validarMontoUSD(monto) {
  return typeof monto === 'number' && Number.isInteger(monto) && MONTOS_CARGA_USD.includes(monto);
}

// (LOTE RIEL-SUSCRIPCION v878) Montos ARS en pesos enteros.
function validarMontoARS(monto) {
  return typeof monto === 'number' && Number.isInteger(monto) && MONTOS_CARGA_ARS.includes(monto);
}
function validarPresupuestoARS(monto) {
  return typeof monto === 'number' && Number.isInteger(monto) && MONTOS_IMPULSO_ARS.includes(monto);
}

// (LOTE ADS-DIFERENCIA) La carga de la DIFERENCIA de un impulso: el
// cliente eligió un monto fijo, su saldo no alcanza y carga SOLO lo
// que falta (regla de Valentino 17/11: «si yo quiero hacer un posteo
// de veinte y sale veintidós debería primero pedirme los dos dólares
// que faltan»). Estos validadores NO habilitan montos libres: solo
// acotan (entero, mayor que 0 y menor que el monto máximo del riel).
// La igualdad EXACTA con la diferencia real (monto elegido − saldo,
// recomputada con la billetera verdadera) la exige el endpoint antes
// de llamar acá con esDiferencia — sin esa doble llave, una carga
// común sigue aceptando únicamente los montos fijos de siempre. La
// cota superior es el monto fijo mayor del riel: con saldo 0 la
// diferencia puede ser el monto elegido entero.
function validarMontoDiferenciaUSD(monto) {
  return typeof monto === 'number' && Number.isInteger(monto) && monto >= 1 && monto <= Math.max(...MONTOS_CARGA_USD);
}
function validarMontoDiferenciaARS(monto) {
  return typeof monto === 'number' && Number.isInteger(monto) && monto >= 1 && monto <= Math.max(...MONTOS_IMPULSO_ARS);
}

// Ref estable del débito de un impulso: mismo cliente + posteo + monto +
// mismo día = mismo impulso (reintento seguro). La fecha viene en
// 'YYYY-MM-DD'; si no se pasa, se usa el día actual (UTC).
function refDebitoBoost({ clienteId, posteoId, montoUSD, fecha }) {
  const f = fecha || new Date().toISOString().slice(0, 10);
  return `boost_usd:u${clienteId}:p${posteoId}:${montoUSD}:${f}`;
}

// (LOTE RIEL-SUSCRIPCION v878) Ref del débito ARS: espacio de nombres
// propio (boost_ars:), distinto de boost_usd: — un impulso ARS nunca
// colisiona con uno USD del mismo día, y el reintento del mismo impulso
// ARS lo encuentra.
function refDebitoBoostARS({ clienteId, posteoId, montoARS, fecha }) {
  const f = fecha || new Date().toISOString().slice(0, 10);
  return `boost_ars:u${clienteId}:p${posteoId}:${montoARS}:${f}`;
}

// Cargar plata a la billetera.
//   cargarBilletera({ clienteId, montoUSD, monedaActual, saldoActual, ref,
//     buscarCarga, cobrar, acreditar, demo })
// → { ok: true, cobroId, montoUSD, saldoNuevo [, ya_cargado] }
// → { ok: false, motivo [, cobroId] }.
// Motivos: demo (la cuenta está en modo demo: NADA se cobra ni se
// acredita) · monto_invalido · saldo_ars_pendiente · cobro_sin_acreditar
// (plata cobrada pero sin acreditar: revisión manual URGENTE, nunca
// silencio) · o el motivo que devuelva `cobrar` (sin_tarjeta_guardada,
// cobro_fallido, cobro_requiere_accion, stripe_no_configurado,
// sin_cliente_stripe).
// `buscarCarga(ref)` devuelve la carga ya hecha (o null): el reintento con
// el mismo ref no cobra dos veces. `acreditar({ montoUSD, cobroId })`
// devuelve { ok, saldoNuevo }.
async function cargarBilletera(input) {
  const { clienteId, montoUSD, monedaActual, saldoActual, ref, buscarCarga, cobrar, acreditar, demo, esDiferencia } = input || {};
  const no = (motivo, extra) => ({ ok: false, motivo, ...(extra || {}) });
  if (demo) return no('demo');
  // (LOTE ADS-DIFERENCIA) esDiferencia solo lo pasa el endpoint tras
  // recomputar que montoUSD ES la diferencia exacta del impulso.
  if (!(esDiferencia ? validarMontoDiferenciaUSD(montoUSD) : validarMontoUSD(montoUSD))) return no('monto_invalido');
  if (!clienteId) return no('sin_cliente');
  if (monedaActual === 'ARS' && Number(saldoActual || 0) > 0) return no('saldo_ars_pendiente');
  if (typeof buscarCarga === 'function') {
    let existente = null;
    try { existente = await buscarCarga(ref); } catch (e) { existente = null; }
    if (existente) {
      return { ok: true, ya_cargado: true, cobroId: existente.cobroId || existente.ref || null, montoUSD, saldoNuevo: null };
    }
  }
  if (typeof cobrar !== 'function') return no('sin_proveedores');
  let cobro = null;
  try { cobro = await cobrar({ clienteId, montoUSD, ref }); } catch (e) { cobro = { ok: false, motivo: 'cobro_fallido' }; }
  if (!cobro || !cobro.ok) return no((cobro && cobro.motivo) || 'cobro_fallido');
  if (typeof acreditar !== 'function') return no('cobro_sin_acreditar', { cobroId: cobro.cobroId || null });
  let acr = null;
  try { acr = await acreditar({ clienteId, montoUSD, cobroId: cobro.cobroId || null, ref }); } catch (e) { acr = { ok: false, motivo: 'acreditar_fallido' }; }
  if (!acr || !acr.ok) return no('cobro_sin_acreditar', { cobroId: cobro.cobroId || null });
  return { ok: true, cobroId: cobro.cobroId || null, montoUSD, saldoNuevo: (acr.saldoNuevo != null ? acr.saldoNuevo : null) };
}

// Cargar plata en ARS (riel Mercado Pago, LOTE RIEL-SUSCRIPCION v878).
// NO cobra off-session: el preapproval de MP no permite un cargo extra
// de una vez (la API de Suscripciones solo crea/lee/actualiza el
// preapproval y sus cuotas; no hay endpoint de cobro único — ver
// STATUS.md §«La incógnita de MP»). La carga se hace por preferencia de
// checkout: `crearPreferencia` crea la preferencia y devuelve
// { ok, init_point }; el cliente la aprueba en el checkout de MP y el
// webhook acredita la billetera en ARS.
//   cargarBilleteraARS({ clienteId, montoARS, monedaActual, saldoActual,
//     ref, buscarCarga, crearPreferencia, demo })
// → { ok: true, init_point, montoARS, ref [, ya_creado] }
// → { ok: false, motivo }.
// Motivos: demo (la cuenta está en modo demo: NADA se crea) ·
// monto_invalido · saldo_usd_pendiente (la billetera tiene saldo USD > 0:
// nunca se mezcla; con saldo USD = 0 la primera carga ARS migra la
// moneda a ARS, espejo de la migración inversa) · preferencia_fallida ·
// o el motivo que devuelva `crearPreferencia`.
// `buscarCarga(ref)` devuelve la preferencia ya creada (o null): el
// reintento con el mismo ref no crea una segunda preferencia.
async function cargarBilleteraARS(input) {
  const { clienteId, montoARS, monedaActual, saldoActual, ref, buscarCarga, crearPreferencia, demo, esDiferencia } = input || {};
  const no = (motivo, extra) => ({ ok: false, motivo, ...(extra || {}) });
  if (demo) return no('demo');
  // (LOTE ADS-DIFERENCIA) Ídem USD: esDiferencia solo con la
  // diferencia exacta ya recomputada por el endpoint.
  if (!(esDiferencia ? validarMontoDiferenciaARS(montoARS) : validarMontoARS(montoARS))) return no('monto_invalido');
  if (!clienteId) return no('sin_cliente');
  if (monedaActual === 'USD' && Number(saldoActual || 0) > 0) return no('saldo_usd_pendiente');
  if (typeof buscarCarga === 'function') {
    let existente = null;
    try { existente = await buscarCarga(ref); } catch (e) { existente = null; }
    if (existente) {
      return { ok: true, ya_creado: true, init_point: existente.init_point || existente.initPoint || null, montoARS, ref };
    }
  }
  if (typeof crearPreferencia !== 'function') return no('sin_proveedores');
  let pref = null;
  try { pref = await crearPreferencia({ clienteId, montoARS, ref }); } catch (e) { pref = { ok: false, motivo: 'preferencia_fallida' }; }
  if (!pref || !pref.ok) return no((pref && pref.motivo) || 'preferencia_fallida');
  if (!pref.init_point) return no('preferencia_fallida');
  return { ok: true, init_point: pref.init_point, montoARS, ref };
}

// Impulsar con saldo: el cliente ya cargó, solo elige posteo + monto.
//   impulsarConSaldo({ clienteId, posteoId, montoUSD | montoARS, moneda,
//     zona, env, adsConfigurado, paginaAutorizada, permisoAds,
//     conversionARS, saldoCentsUSD | saldoCentsARS, splitARS,
//     fecha, buscarDebito, crearAnuncio, debitar, registrar, demo })
// → { ok: true, anuncioId, posteoId, montoUSD | montoARS, dias,
//     saldoNuevo [, ya_creado] }
// → { ok: false, motivo [, anuncioId] }.
// `moneda`: 'USD' (riel Stripe, el de siempre) o 'ARS' (riel Mercado
// Pago, v878). Sin `moneda` se asume USD: los llamados viejos no cambian.
// En ARS: el monto es `montoARS` en pesos enteros ($5.000/$10.000/
// $20.000), el gasto es `splitARS(montoARS * 100).spend_cents` (fee 10%,
// sin conversión — el gasto ya es pesos) y el saldo se mira en
// `saldoCentsARS`. En USD: como antes (`montoUSD`, `conversionARS`,
// `saldoCentsUSD`, sin fee).
// Motivos: demo (la cuenta está en modo demo: NADA se crea ni se debita) ·
// boost_deshabilitado · monto_invalido · sin_posteo · sin_zona ·
// ads_no_configurado · sin_autorizacion_publicitaria · ads_sin_permiso ·
// conversion_pendiente (solo USD: sin tasa no hay gasto) ·
// saldo_insuficiente · anuncio_fallido (SIN débito) ·
// debito_fallido (el ad SÍ se creó: revisión manual con anuncioId) ·
// sin_proveedores (falta el split ARS o el creador del anuncio).
// `conversionARS` es la función de la tasa (o null): sin ella no hay gasto.
// `buscarDebito(ref)` devuelve el impulso ya hecho (o null).
// `crearAnuncio({ posteoId, montoUSD | montoARS, spendCents, zona, objetivo })`
// devuelve { ok, anuncioId, campaignId, adsetId, adId }.
// Si la creación devolvió { ok: false, motivo: 'activacion_fallida',
// campaignId, adsetId, adId, error }, el ad SÍ existe en Meta pero quedó
// pausado: se asienta como error con los ids (tipo 'activacion_fallida')
// SIN débito. (LOTE ADS-PERFECTO: hacia afuera el motivo pasó a ser
// 'creado_en_revision' — la campaña existe y decir «no se pudo» era
// falso; supersede la redacción de CIERRE-ADS en este punto.)
// Con motivo 'activacion_sin_dato' (LOTE CIERRE-ADS) el asiento es el
// mismo pero con su tipo propio: Meta no devolvió ninguna lectura y la
// campaña puede estar corriendo — el barrido la re-verifica.
// `debitar({ clienteId, montoUSD | montoARS, ref, campaignId })` devuelve
// { ok, saldoNuevo }. `registrar` recibe { tipo: 'exito' |
// 'debito_fallido' | 'activacion_fallida' | 'error', ..., feeCents }.
// ('error' — LOTE ADS-CREACIÓN: la creación fue rechazada por Meta;
// el ad nunca existió, no se debita nada y el detalle entero del
// rechazo queda asentado para el equipo.)
// (LOTE v888 · decisión Valentino 10/11 14:17) `cobrarDirecto` (solo USD):
// cuando la billetera es ARS con saldo > 0, el saldo en pesos NO bloquea
// el cobro en dólares — queda como crédito en pesos y el impulso se cobra
// DIRECTO con la tarjeta guardada de Stripe, sin tocar la billetera. Con
// `cobrarDirecto` NO se mira el saldo ni se debita: el anuncio se crea
// primero y recién ahí se cobra; si el anuncio no se crea, NO se cobra
// nada; si el cobro falla tras crear el anuncio, `debito_fallido` (el ad
// existe: revisión manual). `cobrarDirecto({ clienteId, montoUSD, ref,
// campaignId })` devuelve { ok, cobroId }.
async function impulsarConSaldo(input) {
  const {
    clienteId, posteoId, montoUSD, montoARS, moneda, zona, env,
    adsConfigurado, paginaAutorizada, permisoAds, conversionARS,
    saldoCentsUSD, saldoCentsARS, splitARS,
    fecha, buscarDebito, crearAnuncio, debitar, cobrarDirecto, registrar, demo,
  } = input || {};
  // (LOTE RIEL-SUSCRIPCION v878) La moneda del impulso es la de la
  // billetera: 'USD' (riel Stripe, como antes) o 'ARS' (riel Mercado
  // Pago). Sin `moneda` se asume USD: los llamados viejos no cambian.
  const esARS = moneda === 'ARS';
  const monto = esARS ? montoARS : montoUSD;
  const no = (motivo, extra) => ({ ok: false, motivo, ...(extra || {}) });
  if (demo) return no('demo');
  const { boostHabilitado } = require('./destacado-semana');
  if (!boostHabilitado(env)) return no('boost_deshabilitado');
  if (esARS ? !validarPresupuestoARS(montoARS) : !validarMontoUSD(montoUSD)) return no('monto_invalido');
  if (!posteoId) return no('sin_posteo');
  if (typeof zona !== 'string' || !zona.trim()) return no('sin_zona');
  if (!adsConfigurado) return no('ads_no_configurado');
  if (!paginaAutorizada) return no('sin_autorizacion_publicitaria');
  // Permiso ads_management: gate estricto. Sin verificar = bloqueado.
  if (permisoAds !== true) return no('ads_sin_permiso');
  if (!clienteId) return no('sin_cliente');
  // Gasto en Meta (centavos de la moneda de la pauta):
  // - USD: la tasa USD→ARS la define Valentino; sin ella, fail-closed
  //   ANTES de gastar ('conversion_pendiente').
  // - ARS: el gasto ya es pesos — NO hay conversión que definir. El fee
  //   de gestión del 10% es del flujo ARS (adSplit, inyectado como
  //   `splitARS`).
  // (LOTE ADS-BILLETERA-DISPONIBLE · regla del dueño 27/11: «cuando
  // se manda un ad, se descuenta de la billetera y se manda el 10% a
  // Posty») El flujo USD también lleva su gestión: 10% de la pauta,
  // redondeo al centavo (el cálculo de ads-fee.js), y sale de la
  // BILLETERA junto con la pauta en el mismo débito — reemplaza al
  // spec anterior, donde el fee USD no existía en este módulo e iba
  // a la tarjeta por la costura. La costura queda solo para el
  // cobro directo (la billetera no se toca en ese camino).
  let spendCents = 0;
  let feeCents = 0;
  if (esARS) {
    if (typeof splitARS !== 'function') return no('sin_proveedores');
    let sp = null;
    try { sp = splitARS(montoARS * 100); } catch (e) { sp = null; }
    spendCents = Number(sp && sp.spend_cents);
    feeCents = Number(sp && sp.fee_cents) || 0;
    if (!(Number.isFinite(spendCents) && spendCents > 0)) return no('sin_proveedores');
  } else {
    if (typeof conversionARS === 'function') {
      try { spendCents = conversionARS(montoUSD); } catch (e) { spendCents = 0; }
    }
    if (!(typeof spendCents === 'number' && Number.isFinite(spendCents) && spendCents > 0)) {
      return no('conversion_pendiente');
    }
    feeCents = Math.round(montoUSD * 10); // 10% de la pauta, en centavos
  }
  const ref = esARS
    ? refDebitoBoostARS({ clienteId, posteoId, montoARS, fecha })
    : refDebitoBoost({ clienteId, posteoId, montoUSD, fecha });
  // Reintento: ANTES del chequeo de saldo (el saldo ya bajó con el primer
  // intento; si el saldo se mirara primero, el reintento diría
  // saldo_insuficiente y el cliente pagaría dos veces por el mismo ad).
  if (typeof buscarDebito === 'function') {
    let existente = null;
    try { existente = await buscarDebito(ref); } catch (e) { existente = null; }
    if (existente) {
      return { ok: true, ya_creado: true, anuncioId: existente.anuncioId || existente.meta_campaign_id || null, posteoId, ...(esARS ? { montoARS } : { montoUSD }), dias: DIAS_BILLETERA, saldoNuevo: null, ref };
    }
  }
  const saldoCents = esARS ? saldoCentsARS : saldoCentsUSD;
  // (v888) Con cobro directo no hay saldo que mirar: la billetera no se
  // toca (el saldo viejo en pesos queda como crédito en pesos).
  const cobroDirecto = !esARS && typeof cobrarDirecto === 'function';
  // (LOTE ADS-BILLETERA-DISPONIBLE · regla del dueño 27/11) El saldo
  // tiene que cubrir pauta + gestión JUNTAS: es el total que la
  // pantalla muestra (pzBoostTotal) y el total que se debita al
  // crear el anuncio. En ARS el monto YA es el total (la gestión va
  // dentro del presupuesto); en USD la gestión se suma acá.
  const necesarioCents = esARS ? monto * 100 : monto * 100 + feeCents;
  if (!cobroDirecto && !(typeof saldoCents === 'number' && saldoCents >= necesarioCents)) {
    return no('saldo_insuficiente');
  }
  if (typeof crearAnuncio !== 'function' || (typeof debitar !== 'function' && !cobroDirecto)) {
    return no('sin_proveedores');
  }
  let anuncio = null;
  try {
    anuncio = await crearAnuncio({
      posteoId, ...(esARS ? { montoARS } : { montoUSD }), spendCents,
      zona: zona.trim(), objetivo: 'visitas_perfil_y_mensajes',
    });
  } catch (e) {
    // (LOTE ADS-CREACIÓN) El texto del error alimenta SOLO el
    // registro (registrar tipo 'error'): el detalle de Meta va
    // entero (hasta 1200), nunca truncado a 300. Hacia el cliente
    // sale únicamente el motivo genérico 'anuncio_fallido'.
    anuncio = { ok: false, error: String((e && e.message) || e).slice(0, 1200) };
  }
  // El ad NO se creó (o se creó pero NO quedó activo): NO se debita nada.
  // (LOTE ADS-HARDENING-ACTIVACION) Si la activación falló, el ad SÍ
  // existe en Meta (pausado): queda asentado como error con los ids
  // para revisión manual — mismo patrón que 'debito_fallido'.
  // (LOTE ADS-PERFECTO) Hacia afuera, la activación fallida sale como
  // 'creado_en_revision' (la campaña existe); 'anuncio_fallido' queda
  // solo para el rechazo de creación, donde el ad nunca existió.
  if (!anuncio || !anuncio.ok) {
    if (anuncio && (anuncio.motivo === 'activacion_fallida' || anuncio.motivo === 'activacion_sin_dato') && typeof registrar === 'function') {
      // (LOTE CIERRE-ADS · FIX 1) 'activacion_sin_dato' es la hermana
      // distinguible: el ad existe pero Meta no devolvió NINGUNA
      // lectura de estado — puede estar corriendo. Se asienta con su
      // propio tipo (y los ids) para que el barrido de reparación lo
      // re-verifique; tampoco se debita nada. (LOTE ADS-PERFECTO:
      // hacia afuera ambos motivos de activación salen como
      // 'creado_en_revision' — ver el return de abajo.)
      try {
        await registrar({
          tipo: anuncio.motivo, posteoId, ...(esARS ? { montoARS, feeCents } : { montoUSD, feeCents }), ref,
          anuncioId: anuncio.anuncioId || null, campaignId: anuncio.campaignId || null,
          adsetId: anuncio.adsetId || null, adId: anuncio.adId || null, spendCents,
          error: anuncio.error || (anuncio.motivo === 'activacion_sin_dato' ? 'activación sin dato' : 'activación fallida'),
        });
      } catch (e) { /* el registro nunca tapa el motivo real */ }
    } else if (typeof registrar === 'function') {
      // (LOTE ADS-CREACIÓN) Un rechazo de creación de Meta también
      // queda asentado (tipo 'error', con el detalle entero): hasta
      // este lote el impulso fallido del riel billetera no dejaba
      // NINGUNA fila y el error real se perdía — la rama 'error' del
      // registrar del servidor existía sin que nadie la alimentara.
      try {
        await registrar({
          tipo: 'error', posteoId, ...(esARS ? { montoARS, feeCents } : { montoUSD, feeCents }), ref,
          anuncioId: null, campaignId: null, adsetId: null, adId: null, spendCents,
          error: (anuncio && anuncio.error) || 'Meta rechazó la creación del anuncio',
        });
      } catch (e) { /* el registro nunca tapa el motivo real */ }
    }
    // (LOTE ADS-PERFECTO) Si la falla fue de ACTIVACIÓN, la campaña
    // SÍ quedó creada en Meta (está en revisión o pausada a la
    // espera del barrido): el motivo externo ya NO es
    // 'anuncio_fallido' — esa copia («no se pudo / no se gastó
    // nada») era falsa y habilitó el reintento que duplicó la
    // campaña (boosts 26/27, 30/11). El motivo es
    // 'creado_en_revision': el cliente lo trata como creado y la
    // guarda del servidor reconoce la fila en el próximo toque.
    // El rechazo de creación de verdad (el ad nunca existió)
    // sigue siendo 'anuncio_fallido', sin débito, como siempre.
    const esActivacion = !!(anuncio && (anuncio.motivo === 'activacion_fallida' || anuncio.motivo === 'activacion_sin_dato'));
    return no(esActivacion ? 'creado_en_revision' : 'anuncio_fallido', {
      ...(anuncio && anuncio.campaignId ? { campaignId: anuncio.campaignId } : {}),
      ...(anuncio && anuncio.adsetId ? { adsetId: anuncio.adsetId } : {}),
      ...(anuncio && anuncio.adId ? { adId: anuncio.adId } : {}),
      ...(anuncio && anuncio.anuncioId ? { anuncioId: anuncio.anuncioId } : {}),
    });
  }
  // El ad SÍ se creó: recién ahora se cobra — del saldo, o directo con
  // la tarjeta guardada (v888: la billetera no se toca).
  let deb = null;
  try {
    deb = cobroDirecto
      ? await cobrarDirecto({ clienteId, montoUSD, ref, campaignId: anuncio.campaignId || anuncio.anuncioId || null })
      : await debitar({ clienteId, ...(esARS ? { montoARS } : { montoUSD, feeCents }), ref, campaignId: anuncio.campaignId || anuncio.anuncioId || null });
  } catch (e) { deb = { ok: false, motivo: 'saldo_insuficiente' }; }
  if (!deb || !deb.ok) {
    if (typeof registrar === 'function') {
      try {
        await registrar({
          tipo: 'debito_fallido', posteoId, ...(esARS ? { montoARS, feeCents } : { montoUSD, feeCents }), ref,
          anuncioId: anuncio.anuncioId || null, campaignId: anuncio.campaignId || null,
          adsetId: anuncio.adsetId || null, adId: anuncio.adId || null, spendCents,
        });
      } catch (e) { /* el registro nunca tapa el motivo real */ }
    }
    return { ok: false, motivo: 'debito_fallido', anuncioId: anuncio.anuncioId || null };
  }
  if (typeof registrar === 'function') {
    try {
      await registrar({
        tipo: 'exito', posteoId, ...(esARS ? { montoARS, feeCents } : { montoUSD, feeCents }), ref,
        anuncioId: anuncio.anuncioId || null, campaignId: anuncio.campaignId || null,
        adsetId: anuncio.adsetId || null, adId: anuncio.adId || null, spendCents,
      });
    } catch (e) { /* el registro nunca tapa un éxito real */ }
  }
  return {
    ok: true, anuncioId: anuncio.anuncioId || null, posteoId, ...(esARS ? { montoARS } : { montoUSD }), feeCents,
    dias: DIAS_BILLETERA, saldoNuevo: (deb.saldoNuevo != null ? deb.saldoNuevo : null), ref,
  };
}

// ── Crédito por anuncio no creado (LOTE v888 · decisión Valentino 10/11
// 14:17) ──
// Si el anuncio NO se crea DESPUÉS de cobrar (el flujo directo cobra
// primero y crea después), el monto NO se devuelve a la tarjeta: queda
// como crédito en la billetera del cliente para usar después. Idempotente:
// el ref es 'credito_' + cobroId y `yaAcreditado(ref)` dice si ese cobro
// ya se acreditó (un segundo llamado no acredita dos veces). Moneda del
// crédito: USD (el cobro fue en dólares). Si la billetera es ARS con
// saldo 0, se migra a USD antes de acreditar (misma regla que
// cargarBilletera); si es ARS con saldo > 0, se acredita igual y se marca
// moneda_mezclada (el dinero nunca se pierde; el llamador loguea el
// aviso). `leerBilletera()` devuelve { currency, balance_cents };
// `mover(cents, kind, ref, note)` devuelve { ok, saldoNuevo };
// `fijarMoneda(moneda)` cambia la moneda de la billetera.
// Devuelve { ok, ya_acreditado, saldoNuevo, moneda_mezclada }.
async function acreditarCreditoAnuncioFallido(input) {
  const { clienteId, montoUSD, cobroId, leerBilletera, mover, yaAcreditado, fijarMoneda } = input || {};
  const no = (motivo, extra) => ({ ok: false, motivo, ...(extra || {}) });
  if (!clienteId) return no('sin_cliente');
  if (!validarMontoUSD(montoUSD)) return no('monto_invalido');
  if (!cobroId) return no('sin_cobro');
  if (typeof leerBilletera !== 'function' || typeof mover !== 'function') return no('sin_proveedores');
  const ref = 'credito_' + String(cobroId);
  if (typeof yaAcreditado === 'function') {
    let ya = false;
    try { ya = await yaAcreditado(ref); } catch (e) { ya = false; }
    if (ya) return { ok: true, ya_acreditado: true, saldoNuevo: null, moneda_mezclada: false };
  }
  let w = null;
  try { w = await leerBilletera(); } catch (e) { w = null; }
  let monedaMezclada = false;
  if (w && w.currency === 'ARS') {
    if (w.balance_cents === 0) {
      if (typeof fijarMoneda === 'function') {
        try { await fijarMoneda('USD'); } catch (e) { /* seguir: mover acredita igual */ }
      }
    } else {
      monedaMezclada = true;
    }
  }
  let r = null;
  try { r = await mover(montoUSD * 100, 'credito_anuncio_fallido', ref, 'Crédito por anuncio no creado (sin reembolso)'); } catch (e) { r = { ok: false }; }
  if (!r || !r.ok) return no('acreditar_fallido', { moneda_mezclada: monedaMezclada });
  return { ok: true, ya_acreditado: false, saldoNuevo: (r.saldoNuevo != null ? r.saldoNuevo : null), moneda_mezclada: monedaMezclada };
}

// Elegibles para el picker: posteos publicados con ig_media_id (los únicos
// que Meta puede pautar), sin los que ya tienen una pauta activa o
// pendiente. El recomendado de la semana (el mejor posteo de la semana)
// queda marcado: la recomendación es sugerencia, la elección es del cliente.
// `mejorPostId` = post_id del mejor posteo de la semana (o null: sin dato
// no hay recomendado, nunca uno inventado).
// (LOTE REDISEÑO SIMPLE RS-4 · 9/11) La hoja «¿Cuál querés impulsar?»
// necesita VER los ya impulsados (deshabilitados, no ausentes) + el día de
// publicación para el título. `opts.incluirImpulsados` (solo cuando el
// cliente lo pide con ?incluir_impulsados=1): no filtra los ya impulsados
// y les pone `ya_impulsado: true`. Sin opts, el comportamiento es
// EXACTAMENTE el de antes (el picker del tab Ads no ve los ya impulsados).
// `opts.semanaActual` (week_key del lunes actual): marca `viejo` en los de
// otra semana, para el texto de la recomendación. `publicado_en` viaja
// siempre (aditivo, el picker viejo lo ignora).
function elegiblesParaAds(rows, mejorPostId, yaImpulsados, opts) {
  const impulsados = yaImpulsados instanceof Set ? yaImpulsados : new Set(yaImpulsados || []);
  const incluir = !!(opts && opts.incluirImpulsados);
  const semanaActual = (opts && opts.semanaActual) ? String(opts.semanaActual) : '';
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.status === 'published' && r.ig_media_id && !String(r.ig_media_id || '').startsWith('demo_') && r.media_type !== 'story' && (incluir || !impulsados.has(r.id)))
    .map((r) => ({
      post_id: r.id,
      image_path: r.image_path || '',
      // (LOTE ADS-THUMB) media_type + cover_path viajan: la miniatura
      // del cliente se pinta por la portada en los posteos de video.
      media_type: r.media_type || '',
      cover_path: r.cover_path || '',
      caption: cortarCaption(String(r.caption || ''), 90),
      ig_media_id: r.ig_media_id,
      // (v846) Reciente de IG sin fila local: post_id null + solo_ig.
      // El cliente lo impulsa por ig_media_id y el servidor lo adopta.
      solo_ig: !!r.solo_ig,
      reach: Number(r.reach || 0),
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
      saves: Number(r.saves || r.saved || 0),
      recomendado: mejorPostId != null && Number(r.id) === Number(mejorPostId),
      // (LOTE RECOMENDACION-SIEMPRE) El recomendado puede ser de nivel
      // respaldo (opts.respaldo del picker: sin ganador fuerte, el
      // mejor reciente real): la marca viaja para que la tarjeta de
      // Ads lo presente con su línea honesta, sin el motivo del
      // ganador fuerte. Aditivo: sin opts.respaldo, siempre false.
      respaldo: !!(opts && opts.respaldo) && mejorPostId != null && Number(r.id) === Number(mejorPostId),
      publicado_en: r.published_at || '',
      viejo: !!(semanaActual && r.week_key && String(r.week_key) !== semanaActual),
      ...(incluir ? { ya_impulsado: impulsados.has(r.id) } : {}),
    }))
    // El recomendado va primero (Impulsar lo sugiere; el picker lo
    // pre-selecciona); el resto conserva el orden de entrada.
    .sort((a, b) => (b.recomendado ? 1 : 0) - (a.recomendado ? 1 : 0));
}

// (LOTE ADS-DIRECTO v759) El feed entero para la grilla: TODOS los
// posteos publicados con ig_media_id (REGLA DURA 6/11: todos, no solo
// los recientes), ordenados por publicado desc, con el flag ya_impulsado
// (pauta activa o pendiente). `rows` = filas de posts, `yaImpulsados` =
// Set de post_id con pauta activa/pendiente. Puro: la consulta vive en
// el endpoint.
// (LOTE ADS-FEED-STORIES · 7/11) Sin stories: la grilla es del FEED —
// una story publicada con ig_media_id NO es un posteo para impulsar
// (media_type 'story' fuera, acá y en el SQL; filas sin media_type
// —legado— siguen entrando, nunca se las supone story).
function feedParaAds(rows, yaImpulsados) {
  const impulsados = yaImpulsados instanceof Set ? yaImpulsados : new Set(yaImpulsados || []);
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.status === 'published' && r.ig_media_id && !String(r.ig_media_id || '').startsWith('demo_') && r.media_type !== 'story')
    .map((r) => ({
      post_id: r.id,
      image_path: r.image_path || '',
      caption: cortarCaption(String(r.caption || ''), 90),
      publicado_en: r.published_at || '',
      ya_impulsado: impulsados.has(r.id),
    }))
    .sort((a, b) => String(b.publicado_en || '').localeCompare(String(a.publicado_en || '')));
}

// (LOTE ADS-DIRECTO v759) Carga automática: flag persistida en
// ad_wallets (db inyectada). Por defecto 0: solo se prende con permiso
// explícito del cliente + tarjeta guardada verificada (lo verifica el
// endpoint; acá solo se persiste). Nunca cobra nada por sí misma.
function getAutoTopup(db, userId) {
  try {
    const row = db.prepare('SELECT auto_topup FROM ad_wallets WHERE user_id = ?').get(userId);
    return row && row.auto_topup ? 1 : 0;
  } catch (e) { return 0; }
}
function setAutoTopup(db, userId, on) {
  const v = on === true || on === 1 ? 1 : 0;
  try {
    db.prepare('INSERT OR IGNORE INTO ad_wallets (user_id, auto_topup) VALUES (?, ?)').run(userId, v);
    db.prepare("UPDATE ad_wallets SET auto_topup = ?, updated_at = datetime('now') WHERE user_id = ?").run(v, userId);
  } catch (e) { return 0; }
  return v;
}

// (LOTE ADS-BILLETERA-DISPONIBLE) El saldo crudo de la billetera NO
// es lo disponible: hay plata que ya está comprometida en impulsos
// activos y todavía no salió de la billetera. El ledger no se toca
// para mirar (ningún débito nuevo nace de esta lectura): el neteo
// es de LECTURA, para que el estado que ve el cliente diga la
// verdad. La invariante (decisión del dueño 27/11):
//
//   disponible = saldo − Σ (lo debido por impulso activo − lo que
//                           ya salió de la billetera por ese impulso)
//
// - Lo debido: USD = budget + fee (la gestión va APARTE de la
//   pauta); ARS = budget (la gestión ya va DENTRO del presupuesto,
//   adSplit).
// - Lo que ya salió se lee del ledger: el débito del riel billetera
//   ('boost_usd'/'boost_ars', cuyo ref nombra posteo y día —
//   refDebitoBoost / refDebitoBoostARS — y se aparea con la fila
//   creada ese día) y el débito de gestión 'boost_fee:<id>', que
//   nombra la fila exacta.
// - Un impulso SIN ningún débito asociado no compromete la
//   billetera: su plata nunca fue de la billetera (riel del
//   cliente: Meta le cobra directo al cliente; cobro directo y
//   destacado: la tarjeta; caminos de operador). Solo compromete
//   el impulso activo con débito PARCIAL — el caso del impulso 25:
//   la reparación le debitó la gestión y su pauta quedó
//   comprometida en la billetera por decisión del dueño.
// Los débitos de billetera asociados a UNA fila de ad_boosts (la
// misma asociación por ref que usa comprometidoEnActivos: el fee por
// 'boost_fee:<id>' y la pauta por '<kind>:u<uid>:p<post>:<monto>:<día>').
// Devuelve centavos positivos (lo efectivamente debitado).
function debitosDeBoost(db, userId, boost) {
  if (!db || !boost) return 0;
  let txs = [];
  try {
    txs = db.prepare(`SELECT kind, amount_cents, ref FROM ad_transactions WHERE user_id = ? AND amount_cents < 0 AND kind IN ('boost_usd', 'boost_ars', 'boost_fee')`).all(userId);
  } catch (e) { return 0; }
  const dia = String(boost.created_at || '').slice(0, 10);
  let deb = 0;
  for (const tx of txs) {
    const ref = String(tx.ref || '');
    if (tx.kind === 'boost_fee') {
      if (ref === `boost_fee:${boost.id}`) deb += -Number(tx.amount_cents || 0);
    } else if (dia && ref.startsWith(`${tx.kind}:u${userId}:p${boost.post_id}:`) && ref.endsWith(`:${dia}`)) {
      deb += -Number(tx.amount_cents || 0);
    }
  }
  return deb;
}

// Lo comprometido de un boost: lo que su pauta (+ gestión) debe
// contar como apartado. Con débito parcial, el resto; sin débito
// pero CON campaña real en Meta, el total — la pauta ya quedó
// comprometida en Meta aunque la billetera no se haya movido
// (riel del cliente, o la activación que el barrido reparó).
function comprometidoDeBoost(db, userId, boost) {
  const debido = boost.currency === 'ARS'
    ? Number(boost.budget_cents || 0)
    : Number(boost.budget_cents || 0) + Number(boost.fee_cents || 0);
  const deb = debitosDeBoost(db, userId, boost);
  if (deb > 0) return Math.max(0, debido - deb);
  if (boost.meta_campaign_id) return debido;
  return 0;
}

function comprometidoEnActivos(db, userId) {
  let boosts = [];
  try {
    // (LOTE ADS-PERFECTO) El universo es active + pending (antes
    // solo 'active'): un boost pendiente ya comprometió su pauta.
    boosts = db.prepare(`SELECT id, post_id, budget_cents, fee_cents, currency, created_at, meta_campaign_id FROM ad_boosts WHERE user_id = ? AND status IN ('active', 'pending')`).all(userId);
  } catch (e) { return 0; }
  if (!boosts.length) return 0;
  let total = 0;
  for (const b of boosts) {
    // (LOTE ADS-PERFECTO) Ya no se saltea la fila sin débito: si la
    // campaña existe en Meta (meta_campaign_id), su pauta está
    // comprometida sea cual sea su estado de revisión (IN_PROCESS
    // incluido) — es el mismo universo que el admin suma en
    // active_spend_cents. El caso 30/11: los boosts 26/27 (IN_PROCESS,
    // sin débito de billetera) no contaban y la billetera ofrecía
    // como disponible plata ya comprometida en dos campañas.
    // Sin campaña (la zombi o el pendiente manual sin ids) y sin
    // débito, no hay plata comprometida en ningún lado: 0, como antes.
    total += comprometidoDeBoost(db, userId, b);
  }
  return total;
}
function saldoDisponibleCents(balanceCents, comprometidoCents) {
  return Math.max(0, Number(balanceCents || 0) - Math.max(0, Number(comprometidoCents || 0)));
}

// (LOTE ADS-BILLETERA-DISPONIBLE · reparación ÚNICA del impulso 25)
// El impulso 25 (posteo 744) se creó el 25/11 por fuera del riel de
// billetera, durante la reparación de Ads: quedó corriendo con
// fee_cents = 0 y la gestión de Posty (10% de su pauta) nunca se
// cobró por ningún camino. Decisión del dueño (27/11): «esos 2
// dólares deberían haber ido para Posty» — la gestión sale de la
// billetera del titular, como sale todo impulso de esta cuenta.
// Dos pasos idempotentes, cada uno con su propia guarda: (1) el
// débito 'boost_fee' con ref 'boost_fee:25' vía el mover inyectado
// (en el servidor es adWalletMove: saldo + ledger en UNA
// transacción); (2) fee_cents = gestión en la fila. Si el proceso
// muere entre los dos, el próximo arranque completa el que falte;
// con los dos hechos, nunca vuelve a tocar nada. La gestión se
// calcula de la pauta de la fila: 10%, redondeo al centavo, el
// mismo cálculo de ads-fee.js (desgloseFee).
function repararFeeImpulso25(db, mover) {
  let fila = null;
  try { fila = db.prepare('SELECT id, user_id, post_id, budget_cents, fee_cents FROM ad_boosts WHERE id = 25').get(); } catch (e) { return { ok: false, motivo: 'sin_lectura' }; }
  if (!fila) return { ok: false, motivo: 'sin_fila' };
  const gestion = Math.round(Number(fila.budget_cents || 0) * 10 / 100);
  if (!(gestion > 0)) return { ok: false, motivo: 'sin_gestion' };
  let tx = null;
  try { tx = db.prepare(`SELECT id FROM ad_transactions WHERE user_id = ? AND kind = 'boost_fee' AND ref = 'boost_fee:25'`).get(fila.user_id); } catch (e) { tx = null; }
  let debito = false;
  if (!tx) {
    mover(fila.user_id, -gestion, 'boost_fee:25', `Gestión de Posty · impulso posteo ${fila.post_id}`);
    debito = true;
  }
  let filaUpd = false;
  if (Number(fila.fee_cents || 0) !== gestion) {
    db.prepare('UPDATE ad_boosts SET fee_cents = ? WHERE id = 25').run(gestion);
    filaUpd = true;
  }
  return { ok: true, debito, filaUpd, gestion };
}

// (LOTE BILLETERA-APPLE-PAY) Ref de la carga con Apple Pay: espacio
// propio (carga_applepay_), distinto del de la carga con tarjeta guardada
// (carga_) y del de MP (adtopup_). El `unico` es el sello de tiempo en
// base36: un ref por intent, así cada intento de Apple Pay acredita una
// sola vez aunque se reintente /confirmar.
function refCargaApplePay({ clienteId, unico }) {
  return `carga_applepay_u${clienteId}_${String(unico || Date.now().toString(36))}`;
}
// Confirmar una carga pagada con Apple Pay: el pago YA se hizo en el
// cliente (Express Checkout Element + confirmPayment); acá solo se
// VERIFICA en Stripe y se acredita, idempotente por ref. Espejo de
// cargarBilletera pero SIN cobrar: el cobro es el PaymentIntent que trae
// verificarPago(). El webhook NO acredita estas cargas (processEvent no
// maneja payment_intent.*): el único camino de acreditación es este.
//   confirmarCargaApplePay({ clienteId, demo, monedaActual, saldoActual,
//     buscarCarga, verificarPago, acreditar, guardarTarjeta })
// → { ok: true, montoUSD, saldoNuevo, cobroId [, ya_cargado] }
// → { ok: false, motivo [, cobroId] }.
// `verificarPago()` → { ok, montoUSD, ref, cobroId, paymentMethodId } o
// { ok: false, motivo }. `guardarTarjeta(pmId)` es best-effort: deja la
// tarjeta del Apple Pay como default del cliente para la próxima carga de
// un toque; si falla, la carga igual se acredita.
async function confirmarCargaApplePay(input) {
  const { clienteId, demo, monedaActual, saldoActual, buscarCarga, verificarPago, acreditar, guardarTarjeta } = input || {};
  const no = (motivo, extra) => ({ ok: false, motivo, ...(extra || {}) });
  if (demo) return no('demo');
  if (!clienteId) return no('sin_cliente');
  if (monedaActual === 'ARS' && Number(saldoActual || 0) > 0) return no('saldo_ars_pendiente');
  if (typeof verificarPago !== 'function') return no('sin_proveedores');
  let pago = null;
  try { pago = await verificarPago(); } catch (e) { pago = { ok: false, motivo: 'pago_no_verificado' }; }
  if (!pago || !pago.ok) return no((pago && pago.motivo) || 'pago_no_verificado');
  if (!validarMontoUSD(pago.montoUSD)) return no('monto_invalido', { cobroId: pago.cobroId || null });
  if (!pago.ref) return no('pago_sin_ref', { cobroId: pago.cobroId || null });
  if (typeof buscarCarga === 'function') {
    let existente = null;
    try { existente = await buscarCarga(pago.ref); } catch (e) { existente = null; }
    if (existente) return { ok: true, ya_cargado: true, cobroId: pago.cobroId || null, montoUSD: pago.montoUSD, saldoNuevo: null };
  }
  if (typeof acreditar !== 'function') return no('cobro_sin_acreditar', { cobroId: pago.cobroId || null });
  let acr = null;
  try { acr = await acreditar({ montoUSD: pago.montoUSD, cobroId: pago.cobroId || null, ref: pago.ref }); } catch (e) { acr = { ok: false, motivo: 'acreditar_fallido' }; }
  if (!acr || !acr.ok) return no('cobro_sin_acreditar', { cobroId: pago.cobroId || null });
  if (pago.paymentMethodId && typeof guardarTarjeta === 'function') {
    try { await guardarTarjeta(pago.paymentMethodId); } catch (e) { /* best-effort: la carga ya está acreditada */ }
  }
  return { ok: true, cobroId: pago.cobroId || null, montoUSD: pago.montoUSD, saldoNuevo: (acr.saldoNuevo != null ? acr.saldoNuevo : null) };
}

module.exports = {
  MONTOS_CARGA_USD,
  MONTOS_CARGA_ARS,
  MONTOS_IMPULSO_ARS,
  DIAS_BILLETERA,
  validarMontoUSD,
  validarMontoARS,
  validarPresupuestoARS,
  validarMontoDiferenciaUSD,
  validarMontoDiferenciaARS,
  cortarCaption,
  refDebitoBoost,
  refDebitoBoostARS,
  refCargaApplePay,
  confirmarCargaApplePay,
  cargarBilletera,
  cargarBilleteraARS,
  impulsarConSaldo,
  acreditarCreditoAnuncioFallido,
  elegiblesParaAds,
  feedParaAds,
  getAutoTopup,
  setAutoTopup,
  comprometidoEnActivos,
  comprometidoDeBoost,
  debitosDeBoost,
  saldoDisponibleCents,
  repararFeeImpulso25,
};
