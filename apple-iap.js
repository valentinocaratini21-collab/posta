// apple-iap.js — Compra dentro de la app (StoreKit 2) para Posty CM iOS.
// Guideline 3.1.1 (rechazo 2026-12-16): la suscripción accedida en la app
// tiene que estar disponible vía IAP. Los que pagan por web (Stripe/MP)
// siguen entrando igual (3.1.3(b)): este módulo SOLO suma un riel.
//
// Validación: el cliente manda la transacción firmada (JWS) de StoreKit 2.
// Acá se verifica la cadena x5c contra Apple Root CA - G3 y la firma ES256,
// sin depender de verifyReceipt (deprecado) ni de un tercero.
// Activo por defecto (la puerta real es la verificación JWS); APPLE_IAP_ENABLED=0 apaga.
'use strict';
const crypto = require('crypto');

const BUNDLE_ID = 'com.postycommunitymanager.app';
const PRODUCT_ID = 'com.postycommunitymanager.app.posty.monthly';
const PLAN_ID = 'posty'; // PLAN_UNICO.id en config/plans.js
// Apple Root CA - G3, SHA-256 fingerprint (publicado por Apple PKI).
const APPLE_ROOT_G3_SHA256 = '63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79';

function iapEnabled() { return process.env.APPLE_IAP_ENABLED !== '0'; }

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function fromB64url(s) { return Buffer.from(String(s), 'base64url'); }

function parseJws(jws) {
  const parts = String(jws || '').split('.');
  if (parts.length !== 3) throw new Error('jws_malformado');
  const header = JSON.parse(fromB64url(parts[0]).toString('utf8'));
  const payload = JSON.parse(fromB64url(parts[1]).toString('utf8'));
  return { header, payload, signingInput: parts[0] + '.' + parts[1], signature: fromB64url(parts[2]) };
}

// Verifica cadena x5c (leaf -> WWDR -> Root G3) + firma ES256 del JWS.
// rootFingerprint inyectable para tests con cadena propia.
function verifyJws(jws, opts = {}) {
  const { header, payload, signingInput, signature } = parseJws(jws);
  if (header.alg !== 'ES256') throw new Error('alg_no_soportado');
  const x5c = header.x5c;
  if (!Array.isArray(x5c) || x5c.length < 2) throw new Error('sin_cadena_x5c');
  const certs = x5c.map((c) => new crypto.X509Certificate(Buffer.from(c, 'base64')));
  for (let i = 0; i < certs.length - 1; i++) {
    if (!certs[i].verify(certs[i + 1].publicKey)) throw new Error('cadena_rota_' + i);
    if (certs[i].issuer !== certs[i + 1].subject) throw new Error('emisor_no_coincide_' + i);
  }
  const root = certs[certs.length - 1];
  const expected = (opts.rootFingerprint || APPLE_ROOT_G3_SHA256).replace(/:/g, '').toLowerCase();
  if (root.fingerprint256.replace(/:/g, '').toLowerCase() !== expected) throw new Error('raiz_no_es_apple_g3');
  const now = opts.now || new Date();
  for (const c of certs) {
    if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new Error('certificado_fuera_de_vigencia');
  }
  const ok = crypto.verify('sha256', Buffer.from(signingInput), { key: certs[0].publicKey, dsaEncoding: 'ieee-p1363' }, signature);
  if (!ok) throw new Error('firma_invalida');
  return payload;
}

// Decisión pura sobre una transacción ya verificada (testeable sin red).
function evaluarTransaccion(tx, nowMs = Date.now()) {
  if (!tx || typeof tx !== 'object') return { ok: false, motivo: 'sin_transaccion' };
  if (tx.bundleId !== BUNDLE_ID) return { ok: false, motivo: 'bundle_distinto' };
  if (tx.productId !== PRODUCT_ID) return { ok: false, motivo: 'producto_distinto' };
  if (tx.revocationDate) return { ok: false, motivo: 'revocada', accion: 'desactivar' };
  const vence = Number(tx.expiresDate || 0);
  if (!vence || vence <= nowMs) return { ok: false, motivo: 'vencida', accion: 'desactivar' };
  return {
    ok: true, accion: 'activar', plan: PLAN_ID,
    originalTransactionId: String(tx.originalTransactionId || ''),
    transactionId: String(tx.transactionId || ''),
    expiresDate: vence,
    environment: tx.environment || null,
    appAccountToken: tx.appAccountToken || null,
  };
}

// Migración idempotente (mismo patrón que stripe_*/mp_* en users).
function ensureAppleColumns(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  const add = (name, type) => { if (!cols.includes(name)) db.prepare(`ALTER TABLE users ADD COLUMN ${name} ${type}`).run(); };
  add('apple_original_transaction_id', 'TEXT');
  add('apple_expires_at', 'INTEGER');
  add('apple_account_token', 'TEXT');
}

// Token UUID estable por usuario para appAccountToken de StoreKit:
// ata la compra a la cuenta aunque restaure en otro dispositivo.
function accountTokenPara(db, userId) {
  ensureAppleColumns(db);
  const row = db.prepare('SELECT apple_account_token FROM users WHERE id=?').get(userId);
  if (row && row.apple_account_token) return row.apple_account_token;
  const token = crypto.randomUUID();
  db.prepare('UPDATE users SET apple_account_token=? WHERE id=?').run(token, userId);
  return token;
}

// Activa igual que un pago web (MP/Stripe): plan + plan_status + hooks.
function aplicarDecision(db, userId, decision, hooks = {}) {
  ensureAppleColumns(db);
  if (decision.accion === 'activar') {
    // Una suscripción Apple no puede activar dos cuentas distintas.
    const otra = db.prepare('SELECT id FROM users WHERE apple_original_transaction_id=? AND id<>?')
      .get(decision.originalTransactionId, userId);
    if (otra) return { ok: false, motivo: 'suscripcion_de_otra_cuenta' };
    db.prepare(`UPDATE users SET plan=?, plan_status='active', apple_original_transaction_id=?, apple_expires_at=? WHERE id=?`)
      .run(decision.plan, decision.originalTransactionId, decision.expiresDate, userId);
    if (hooks.onActivado) hooks.onActivado(userId, decision);
    return { ok: true, estado: 'active', expiresDate: decision.expiresDate };
  }
  if (decision.accion === 'desactivar') {
    // Solo baja si el riel vigente es Apple (no pisa un pago web vivo).
    const u = db.prepare('SELECT stripe_subscription_id, mp_preapproval_id, apple_original_transaction_id FROM users WHERE id=?').get(userId);
    if (u && u.apple_original_transaction_id && !u.stripe_subscription_id && !u.mp_preapproval_id) {
      db.prepare(`UPDATE users SET plan_status='cancelled' WHERE id=?`).run(userId);
      if (hooks.onCancelado) hooks.onCancelado(userId, decision);
      return { ok: true, estado: 'cancelled' };
    }
    return { ok: true, estado: 'sin_cambio_otro_riel' };
  }
  return { ok: false, motivo: decision.motivo || 'sin_accion' };
}

// Notificaciones App Store Server V2: payload firmado con signedTransactionInfo.
const NOTIF_ACTIVAN = new Set(['SUBSCRIBED', 'DID_RENEW', 'OFFER_REDEEMED']);
const NOTIF_DESACTIVAN = new Set(['EXPIRED', 'REFUND', 'REVOKE', 'GRACE_PERIOD_EXPIRED']);
function evaluarNotificacion(payload) {
  const tipo = payload && payload.notificationType;
  if (NOTIF_ACTIVAN.has(tipo)) return 'activar';
  if (NOTIF_DESACTIVAN.has(tipo)) return 'desactivar';
  return 'ignorar'; // DID_CHANGE_RENEWAL_STATUS, PRICE_INCREASE, etc.: no tocan acceso
}

module.exports = {
  BUNDLE_ID, PRODUCT_ID, PLAN_ID, APPLE_ROOT_G3_SHA256,
  iapEnabled, verifyJws, evaluarTransaccion, ensureAppleColumns,
  accountTokenPara, aplicarDecision, evaluarNotificacion,
};
