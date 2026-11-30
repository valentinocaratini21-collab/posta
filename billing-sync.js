// billing-sync — sincroniza el monto cobrado por MercadoPago con el descuento vigente.
//
// El descuento (50% por 2 referidos / 20% de invitado) se aplica al crear la
// suscripción en MP, pero los referidos pueden cambiar DESPUÉS:
//   - alguien que pagaba lleno consigue 2 referidos → debe pasar a 50%
//   - alguien con 50% pierde un referido → debe volver al precio lleno
// Sin esto, MP seguiría cobrando el monto viejo (de más o de menos).
//
// Estrategia: al suscribirse se guarda mp_base_amount (precio lleno) y mp_mult
// (multiplicador aplicado). La conciliación compara el multiplicador objetivo
// (según referidos actuales) con el aplicado y, si difieren, actualiza el
// preapproval en MP. Nunca toca un preapproval que no esté 'authorized' y
// nunca cambia la DB si MP no confirmó el cambio.

const mp = require('./mercadopago');
const { PLANS } = require('./config/plans');
const weekRedo = require('./week-redo'); // (ítem 3) garantía de primera semana: grant al activar

// Mantener sincronizado con server.js
const REFERRALS_NEEDED = 2;
const REFERRAL_DISCOUNT = 0.5;
const FRIEND_DISCOUNT = 0.8;

// (LOTE DESCUENTOS-CODIGO) Multiplicador del código vigente del usuario
// (canje activo y no vencido; espejo de dcCodigoVigente en server.js).
function codigoMultDe(db, userId) {
  try {
    const now = new Date().toISOString();
    const r = db.prepare(`SELECT c.percent FROM discount_redemptions r JOIN discount_codes c ON c.id = r.code_id
      WHERE r.user_id = ? AND c.active = 1 AND (r.expires_at IS NULL OR r.expires_at > ?) ORDER BY r.id DESC LIMIT 1`).get(userId, now);
    return r ? Math.max(0, 1 - (Number(r.percent) || 0) / 100) : 1;
  } catch (e) { return 1; }
}

// El multiplicador objetivo: el MAYOR descuento aplicable (referidos /
// invitado / código) — no se suman. Al vencer un código temporal, el
// objetivo vuelve solo al que siga (o al precio pleno) y la
// conciliación mueve el monto cobrado.
function targetMult(db, userId) {
  let m = 1;
  const row = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND plan_status = 'active'`).get(userId);
  if (row && row.n >= REFERRALS_NEEDED) m = REFERRAL_DISCOUNT;
  else {
    const me = db.prepare('SELECT referred_by FROM users WHERE id = ?').get(userId);
    if (me && me.referred_by) m = FRIEND_DISCOUNT;
  }
  const cm = codigoMultDe(db, userId);
  if (cm < m) m = cm;
  // (LOTE ESPACIOS-PRECIO) El segundo negocio del mismo login con
  // otro espacio activo conserva su 20% off en la reconciliación.
  try {
    const link = db.prepare('SELECT login_user_id, kind FROM login_spaces WHERE space_user_id = ?').get(userId);
    if (link && link.kind === 'negocio') {
      const login = Number(link.login_user_id);
      const ids = [login];
      for (const r of db.prepare('SELECT space_user_id FROM login_spaces WHERE login_user_id = ?').all(login)) ids.push(Number(r.space_user_id));
      const activo = ids.some((oid) => { if (Number(oid) === Number(userId)) return false; const u = db.prepare('SELECT plan_status FROM users WHERE id = ?').get(oid); return !!(u && u.plan_status === 'active'); });
      if (activo && 0.8 < m) m = 0.8;
    }
  } catch (e) {}
  return m;
}

// Backfill para suscriptores que existen desde antes de estas columnas:
// deduce el multiplicador del `reason` guardado en MP ("(50% off referidos)").
async function backfillBase(db, user) {
  let sub;
  try {
    sub = await mp.getSubscription(user.mp_preapproval_id);
  } catch (e) {
    console.error(`[billing-sync] backfill user ${user.id}: no se pudo leer MP (${e.message})`);
    return false;
  }
  const reason = String(sub.reason || '');
  const amt = Number(sub.auto_recurring && sub.auto_recurring.transaction_amount) || 0;
  if (!amt) return false;
  let mult = 1;
  if (reason.includes('50% off')) mult = REFERRAL_DISCOUNT;
  else if (reason.includes('20% off')) mult = FRIEND_DISCOUNT;
  const base = Math.round(amt / mult);
  db.prepare(`UPDATE users SET mp_base_amount = ?, mp_mult = ? WHERE id = ?`).run(base, mult, user.id);
  console.log(`[billing-sync] backfill user ${user.id}: base $${base}, mult ${mult}`);
  return true;
}

async function reconcileUser(db, userId) {
  const u = db.prepare(`SELECT id, plan_status, mp_preapproval_id, mp_base_amount, mp_mult, precio_especial, precio_especial_moneda, precio_especial_sync FROM users WHERE id = ?`).get(userId);
  if (!u || u.plan_status !== 'active' || !u.mp_preapproval_id) return { ok: false, reason: 'skip' };
  // (LOTE PRECIO-ESPECIAL) Con precio especial en pesos vigente, el
  // monto de MP es el que fijó el dueño A MANO: la conciliación
  // automática NO lo mueve. Solo atiende una sincronización
  // pendiente (el especial recién fijado, o su quita, todavía no
  // llegaron a la suscripción viva): el destino es el especial — o,
  // si ya se quitó, la base × multiplicador objetivo de siempre.
  const peArs = (u.precio_especial != null && Number(u.precio_especial) > 0 && String(u.precio_especial_moneda || '') === 'ARS') ? Number(u.precio_especial) : null;
  if (peArs != null || u.precio_especial_sync === 'pendiente') {
    if (u.precio_especial_sync !== 'pendiente') return { ok: true, reason: 'precio-especial' };
    if (peArs == null && !(Number(u.mp_base_amount) > 0)) return { ok: false, reason: 'sync-sin-base' };
    let subPe;
    try { subPe = await mp.getSubscription(u.mp_preapproval_id); }
    catch (e) { return { ok: false, reason: 'mp-read-fail' }; }
    if (!subPe || subPe.status !== 'authorized') return { ok: false, reason: 'not-authorized' };
    const destino = peArs != null ? Math.round(peArs) : Math.round(Number(u.mp_base_amount) * targetMult(db, userId));
    const actualPe = Number(subPe.auto_recurring && subPe.auto_recurring.transaction_amount) || 0;
    if (actualPe === destino) {
      db.prepare(`UPDATE users SET precio_especial_sync = ? WHERE id = ?`).run(peArs != null ? 'aplicado' : '', userId);
      return { ok: true, reason: 'sync-aplicada' };
    }
    try { await mp.updateSubscriptionAmount(u.mp_preapproval_id, destino); }
    catch (e) { return { ok: false, reason: 'mp-update-fail' }; }
    let verPe = null;
    try { verPe = await mp.getSubscription(u.mp_preapproval_id); } catch (e) {}
    const aplicadoPe = Number(verPe && verPe.auto_recurring && verPe.auto_recurring.transaction_amount) || 0;
    if (aplicadoPe !== destino) return { ok: false, reason: 'mp-verify-mismatch' };
    db.prepare(`UPDATE users SET precio_especial_sync = ? WHERE id = ?`).run(peArs != null ? 'aplicado' : '', userId);
    console.log(`[billing-sync] ✅ user ${userId}: sincronización de precio especial aplicada ($${destino}/mes en MP)`);
    return { ok: true, reason: 'sync-aplicada', amount: destino };
  }
  if (!u.mp_base_amount || u.mp_base_amount <= 0) {
    const ok = await backfillBase(db, u);
    if (!ok) return { ok: false, reason: 'backfill-fail' };
    return reconcileUser(db, userId);
  }
  const want = targetMult(db, userId);
  const have = Number(u.mp_mult) || 1;
  if (want === have) return { ok: true, reason: 'in-sync' };
  // Verificar el estado real en MP antes de tocar plata
  let sub;
  try {
    sub = await mp.getSubscription(u.mp_preapproval_id);
  } catch (e) {
    console.error(`[billing-sync] user ${userId}: no se pudo leer MP (${e.message})`);
    return { ok: false, reason: 'mp-read-fail' };
  }
  if (sub.status !== 'authorized') return { ok: false, reason: 'not-authorized' };
  const newAmount = Math.round(u.mp_base_amount * want);
  try {
    await mp.updateSubscriptionAmount(u.mp_preapproval_id, newAmount);
  } catch (e) {
    console.error(`[billing-sync] user ${userId}: no se pudo actualizar el monto en MP (${e.message})`);
    return { ok: false, reason: 'mp-update-fail' };
  }
  db.prepare(`UPDATE users SET mp_mult = ? WHERE id = ?`).run(want, userId);
  console.log(`[billing-sync] ✅ user ${userId}: mult ${have} → ${want} ($${newAmount}/mes en MP)`);
  return { ok: true, reason: 'updated', from: have, to: want, amount: newAmount };
}

// Pendientes: el usuario pagó en MP pero el webhook nunca llegó. El
// preapproval_id quedó persistido al crear la suscripción (server.js); si MP
// dice que está authorized, el plan se activa acá. Solo cuentas que nunca
// estuvieron activas (trial/vencidas): una baja real jamás se reactiva sola.
async function reconcilePending(db) {
  const rows = db.prepare(
    `SELECT id, mp_preapproval_id, mp_base_amount FROM users WHERE plan_status IN ('trial', 'expired') AND mp_preapproval_id IS NOT NULL AND mp_preapproval_id != ''`
  ).all();
  for (const r of rows) {
    try {
      const sub = await mp.getSubscription(r.mp_preapproval_id);
      if (!sub || String(sub.status) !== 'authorized') continue;
      const planId = Object.keys(PLANS || {}).find((k) => PLANS[k] && Number(PLANS[k].price) === Number(r.mp_base_amount));
      if (!planId) { console.error(`[billing-sync] pendiente user ${r.id}: no identifico el plan (base=${r.mp_base_amount})`); continue; }
      db.prepare(`UPDATE users SET plan = ?, plan_status = 'active' WHERE id = ?`).run(planId, r.id);
      // (ítem 3) Activación = nace la garantía de primera semana (registro
      // durable en first_week_redo; INSERT OR IGNORE: idempotente). Acá no
      // hay server.js que calcule la weekKey: week-redo la deriva de la
      // zona horaria del usuario. Nunca bloquea la activación.
      try { weekRedo.grantFirstWeekRedo(db, r.id); } catch (e) { console.error(`[billing-sync] first-week-redo user ${r.id}: ${e.message}`); }
      console.log(`[billing-sync] ✅ pendiente activado: user ${r.id} plan ${planId} (el webhook de MP nunca llegó)`);
    } catch (e) {
      console.error(`[billing-sync] pendiente user ${r.id}: ${e.message}`);
    }
  }
}

async function reconcileAll(db) {
  if (!mp.mpConfigured()) return;
  await reconcilePending(db);
  const rows = db.prepare(
    `SELECT id FROM users WHERE plan_status = 'active' AND mp_preapproval_id IS NOT NULL AND mp_preapproval_id != ''`
  ).all();
  for (const r of rows) {
    try {
      await reconcileUser(db, r.id);
    } catch (e) {
      console.error(`[billing-sync] user ${r.id}: ${e.message}`);
    }
  }
}

// (LOTE DESCUENTOS-CODIGO) La conciliación Stripe vive en
// stripe-billing.js (dueño del cliente): acá solo se la invoca con el
// multiplicador objetivo de esta casa.
async function reconcileStripeCodigos(db) {
  try {
    const sb = require('./stripe-billing');
    if (!sb.stripeConfigured || !sb.stripeConfigured()) return;
    await sb.reconcileDiscountPrices(db, (uid) => targetMult(db, uid));
  } catch (e) { console.error('[billing-sync] stripe descuentos:', e.message); }
}

module.exports = { reconcileUser, reconcileAll, reconcilePending, targetMult, reconcileStripeCodigos };
