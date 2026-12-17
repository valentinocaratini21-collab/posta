// Tests apple-iap: decisión, activación y verificación JWS con cadena propia.
// Correr: node test-apple-iap.js  (requiere openssl para generar la cadena)
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const iap = require('./apple-iap');

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; console.log('ok -', msg); };

// --- evaluarTransaccion ---
const futuro = Date.now() + 30 * 864e5;
const txBase = { bundleId: iap.BUNDLE_ID, productId: iap.PRODUCT_ID, originalTransactionId: '1001', transactionId: '2002', expiresDate: futuro };
ok(iap.evaluarTransaccion(txBase).accion === 'activar', 'transacción vigente activa');
ok(iap.evaluarTransaccion({ ...txBase, expiresDate: Date.now() - 1 }).accion === 'desactivar', 'vencida desactiva');
ok(iap.evaluarTransaccion({ ...txBase, revocationDate: Date.now() }).accion === 'desactivar', 'revocada desactiva');
ok(iap.evaluarTransaccion({ ...txBase, bundleId: 'otra.app' }).ok === false, 'bundle distinto rechazado');
ok(iap.evaluarTransaccion({ ...txBase, productId: 'otro.producto' }).ok === false, 'producto distinto rechazado');

// --- notificaciones ---
ok(iap.evaluarNotificacion({ notificationType: 'DID_RENEW' }) === 'activar', 'DID_RENEW activa');
ok(iap.evaluarNotificacion({ notificationType: 'REFUND' }) === 'desactivar', 'REFUND desactiva');
ok(iap.evaluarNotificacion({ notificationType: 'DID_CHANGE_RENEWAL_STATUS' }) === 'ignorar', 'cambio de renovación no toca acceso');

// --- activación con DB en memoria (better-sqlite3 si está, si no se saltea) ---
let Database = null;
try { Database = require('better-sqlite3'); } catch (e) {
  try {
    const { DatabaseSync } = require('node:sqlite');
    Database = class extends DatabaseSync {
      prepare(sql) {
        const stmt = super.prepare(sql);
        return { get: (...a) => stmt.get(...a), all: (...a) => stmt.all(...a), run: (...a) => stmt.run(...a) };
      }
    };
  } catch (e2) {}
}
if (Database) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, plan TEXT, plan_status TEXT,
    stripe_subscription_id TEXT, mp_preapproval_id TEXT)`);
  db.prepare("INSERT INTO users (id, plan, plan_status) VALUES (1,'free','trial'),(2,'free','trial')").run();
  const d = iap.evaluarTransaccion(txBase);
  ok(iap.aplicarDecision(db, 1, d).ok, 'activa usuario 1');
  const u1 = db.prepare('SELECT plan, plan_status FROM users WHERE id=1').get();
  ok(u1.plan === 'posty' && u1.plan_status === 'active', 'plan posty activo igual que pago web');
  ok(iap.aplicarDecision(db, 2, d).ok === false, 'misma suscripción no activa otra cuenta');
  const token = iap.accountTokenPara(db, 1);
  ok(/^[0-9a-f-]{36}$/.test(token) && iap.accountTokenPara(db, 1) === token, 'appAccountToken estable');
  // Pago web vivo no se pisa con una baja Apple.
  db.prepare("UPDATE users SET stripe_subscription_id='sub_x' WHERE id=1").run();
  const baja = iap.aplicarDecision(db, 1, { accion: 'desactivar' });
  ok(baja.estado === 'sin_cambio_otro_riel', 'baja Apple no pisa pago Stripe (3.1.3b)');
} else console.log('skip - better-sqlite3 no disponible');

// --- verificación JWS ES256 + cadena x5c (cadena de prueba vía openssl) ---
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iap-test-'));
const sh = (c) => execSync(c, { cwd: dir, stdio: 'pipe' });
sh('openssl ecparam -genkey -name prime256v1 -noout -out root.key');
sh('openssl req -x509 -new -key root.key -out root.crt -days 2 -subj "/CN=Test Root"');
sh('openssl ecparam -genkey -name prime256v1 -noout -out leaf.key');
sh('openssl req -new -key leaf.key -out leaf.csr -subj "/CN=Test Leaf"');
sh('openssl x509 -req -in leaf.csr -CA root.crt -CAkey root.key -CAcreateserial -out leaf.crt -days 2');
const leafKey = crypto.createPrivateKey(fs.readFileSync(path.join(dir, 'leaf.key')));
const der = (f) => new crypto.X509Certificate(fs.readFileSync(path.join(dir, f))).raw.toString('base64');
const rootFp = new crypto.X509Certificate(fs.readFileSync(path.join(dir, 'root.crt'))).fingerprint256;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const header = { alg: 'ES256', x5c: [der('leaf.crt'), der('root.crt')] };
const input = b64(header) + '.' + b64(txBase);
const sig = crypto.sign('sha256', Buffer.from(input), { key: leafKey, dsaEncoding: 'ieee-p1363' });
const jws = input + '.' + sig.toString('base64url');
ok(iap.verifyJws(jws, { rootFingerprint: rootFp }).productId === iap.PRODUCT_ID, 'JWS válido verifica');
assert.throws(() => iap.verifyJws(jws), /raiz_no_es_apple_g3/); n++; console.log('ok - raíz que no es Apple G3 rechazada');
const jwsMalo = input + '.' + Buffer.alloc(64, 7).toString('base64url');
assert.throws(() => iap.verifyJws(jwsMalo, { rootFingerprint: rootFp }), /firma_invalida/); n++; console.log('ok - firma falsa rechazada');

console.log(`\n${n}/${n} tests OK`);
