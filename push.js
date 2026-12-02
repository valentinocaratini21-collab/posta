// push.js — Push notifications multi-transporte.
// Transporte 'webpush' (VAPID) = flujo original, intacto.
// Transporte 'fcm'   = apps Android nativas (Capacitor/TWA) — tokens FCM.
// Transporte 'apns'  = apps iOS nativas (Capacitor) — device tokens APNs.
//
// Contrato (Fase 2 Tiendas):
//   - sendPush(userId, { title, body, url, image }) rutea por transport.
//   - 'fcm'  sin env FCM_SERVICE_ACCOUNT          → { ok:false, reason:'fcm_no_configurado' }
//   - 'apns' sin envs APNS_KEY_P8/KEY_ID/TEAM_ID  → { ok:false, reason:'apns_no_configurado' }
//   - Sin suscripciones                            → { ok:false, reason:'no_subs' }
//   - Sin VAPID (solo aplica a webpush)            → { ok:false, reason:'no_vapid' }
//   - NUNCA tira excepciones.
//   - Las suscripciones fcm/apns guardan endpoint=token, keys_json='{}'.
//
// Sin dependencias nuevas: FCM usa OAuth2 con JWT firmado a mano (node:crypto),
// APNs usa HTTP/2 (node:http2) con provider token ES256 firmado a mano.
'use strict';

const crypto = require('crypto');
const https = require('https');
const http2 = require('http2');

let DB = null;

// ---------- Migración tolerante (Fase 2): columna transport ----------
// Se corre en initPush (arranque del server) y también desde el endpoint de
// suscripción por las dudas. Si la columna ya existe, no hace nada.
function ensureTransportColumn(db) {
  const target = db || DB;
  if (!target) return false;
  try {
    const cols = target.prepare(`PRAGMA table_info(push_subscriptions)`).all();
    if (Array.isArray(cols) && cols.some(c => c.name === 'transport')) return true;
    target.exec(`ALTER TABLE push_subscriptions ADD COLUMN transport TEXT NOT NULL DEFAULT 'webpush'`);
    return true;
  } catch (e) { return false; /* ya existe o no hay tabla todavía */ }
}

function initPush(db) {
  DB = db;
  ensureTransportColumn(db);
  // (LOTE PUSH-FUNCIONANDO) Si las envs APNs están pero la clave no se
  // puede firmar, avisar al arrancar: sin esto, cada envío APNs falla
  // con 403 en silencio y nadie lo ve hasta que un cliente se queja.
  try {
    const chk = apnsKeyCheck();
    if ((process.env.APNS_KEY_P8 || process.env.APNS_KEY_ID || process.env.APNS_TEAM_ID) && !chk.keyParseable) {
      console.error('[push/apns] la clave APNS no se puede usar (keyParseable=false): revisá APNS_KEY_P8/KEY_ID/TEAM_ID');
    }
  } catch (e) {}
}

// ---------- Salud de la config de push (LOTE PUSH-FUNCIONANDO) ----------
// Solo booleanos y nombres — NUNCA secretos. La clave APNs se valida
// firmando un payload de prueba (sin red): PEM legible + curva P-256 +
// firma ES256 de 64 bytes (P1363). Si la firma sale DER (71 bytes), la
// config está rota aunque las envs existan (era el bug que mataba APNs).
function apnsKeyCheck() {
  const p8 = (process.env.APNS_KEY_P8 || '').replace(/\\n/g, '\n');
  const keyId = (process.env.APNS_KEY_ID || '').trim();
  const teamId = (process.env.APNS_TEAM_ID || '').trim();
  const present = { p8: !!p8, keyId: !!keyId, teamId: !!teamId };
  if (!p8 || !keyId || !teamId) return { configured: false, present, keyParseable: false, signatureBytes: 0 };
  try {
    const s = crypto.createSign('sha256');
    s.update('push-health-check');
    const sig = s.sign({ key: p8, format: 'pem', dsaEncoding: 'ieee-p1363' });
    const n = Buffer.isBuffer(sig) ? sig.length : 0;
    return { configured: true, present, keyParseable: n === 64, signatureBytes: n };
  } catch (e) {
    return { configured: true, present, keyParseable: false, signatureBytes: 0, error: String((e && e.message) || e).slice(0, 120) };
  }
}
function pushHealth() {
  const apns = apnsKeyCheck();
  const cfg = apnsConfig();
  let subs = { total: 0, apns: 0, fcm: 0, webpush: 0 };
  try {
    if (DB) {
      const rows = DB.prepare('SELECT transport, COUNT(*) AS c FROM push_subscriptions GROUP BY transport').all();
      for (const r of rows) {
        const n = Number(r.c) || 0;
        subs.total += n;
        if (r.transport === 'apns') subs.apns = n;
        else if (r.transport === 'fcm') subs.fcm = n;
        else subs.webpush += n;
      }
    }
  } catch (e) {}
  // (LOTE PUSH-VISIBILIDAD) signable: generar el provider token REAL
  // (el JWT que firman los envíos), no solo parsear la clave suelta.
  // Si esa firma falla, el carril APNs está muerto aunque configured y
  // keyParseable digan que no: esto lo muestra antes que un cliente.
  let apnsSignable = false;
  let apnsSignError;
  if (cfg) {
    try {
      const t = apnsProviderToken(cfg);
      apnsSignable = typeof t === 'string' && t.split('.').length === 3;
    } catch (e) { apnsSignError = String((e && e.message) || e).slice(0, 120); }
  }
  const vapidFn = webpushFunctional();
  return {
    apns: {
      configured: apns.configured,
      keyPresent: apns.present.p8, keyIdPresent: apns.present.keyId, teamIdPresent: apns.present.teamId,
      keyParseable: apns.keyParseable, signatureBytes: apns.signatureBytes,
      signable: apnsSignable, signError: apnsSignError || undefined,
      bundleId: cfg ? cfg.bundleId : (process.env.APNS_BUNDLE_ID || 'com.postycommunitymanager.app').trim(),
      sandbox: cfg ? cfg.host === 'api.sandbox.push.apple.com' : (process.env.APNS_SANDBOX === '1'),
      host: cfg ? cfg.host : null,
      error: apns.error || undefined,
    },
    vapid: { configured: !!vapidKeys(), functional: vapidFn.functional, error: vapidFn.error || undefined },
    fcm: { configured: !!fcmServiceAccount() },
    subs,
  };
}

// ---------- Web Push / VAPID (flujo original — NO TOCAR) ----------
let webpush = null;
function vapidKeys() {
  const pub = process.env.VAPID_PUBLIC_KEY || '';
  const priv = process.env.VAPID_PRIVATE_KEY || '';
  return (pub && priv) ? { pub, priv } : null;
}
function vapidPublicKey() {
  const v = vapidKeys();
  return v ? v.pub : '';
}
function pushConfigured() { return !!vapidKeys(); }

let webpushInitError = null;
function getWebPush() {
  if (webpush) return webpush;
  const v = vapidKeys();
  if (!v) return null;
  try {
    webpush = require('web-push');
    webpush.setVapidDetails('mailto:hola@postycommunitymanager.com', v.pub, v.priv);
    webpushInitError = null;
  } catch (e) {
    webpushInitError = String((e && e.message) || e).slice(0, 200);
    console.error('[push] no se pudo inicializar web-push:', e.message);
    return null;
  }
  return webpush;
}

// (LOTE PUSH-VISIBILIDAD) Salud FUNCIONAL del carril webpush: intenta la
// inicialización real y dice la verdad. `configured` (presencia de las
// envs) alcanzó para enmascarar un carril muerto el 2026-12-02: las envs
// existían, la librería rechazaba la clave al inicializar y el health
// decía «configurado». Acá: sin claves → functional false sin error de
// librería (el porqué ya lo dice configured); con claves → el init real
// manda, y si la librería lanza, su mensaje queda en `error` (sin la
// clave, nunca el valor).
function webpushFunctional() {
  if (!vapidKeys()) return { functional: false, error: null };
  const wp = getWebPush();
  return { functional: !!wp, error: wp ? null : webpushInitError };
}

// ---------- FCM HTTP v1 (apps Android nativas) ----------
// Env FCM_SERVICE_ACCOUNT = JSON del service account de Firebase
// { type, project_id, private_key, client_email, token_uri }.
let fcmTokenCache = { token: '', exp: 0 };
function fcmServiceAccount() {
  try {
    const raw = (process.env.FCM_SERVICE_ACCOUNT || '').trim();
    if (!raw) return null;
    const sa = JSON.parse(raw);
    if (!sa || !sa.private_key || !sa.client_email || !sa.project_id) return null;
    return sa;
  } catch (e) { return null; }
}
function base64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function postJson(urlStr, headers, bodyObj, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const body = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + (u.search || ''),
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, headers || {}),
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs || 15000, () => { req.destroy(new Error('timeout')); });
    req.write(body);
    req.end();
  });
}
async function fcmAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (fcmTokenCache.token && fcmTokenCache.exp > now + 60) return fcmTokenCache.token;
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(header + '.' + claims);
  const sig = base64url(signer.sign(sa.private_key));
  const assertion = header + '.' + claims + '.' + sig;
  // token endpoint: form-urlencoded
  const body = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')
    + '&assertion=' + encodeURIComponent(assertion);
  const resp = await new Promise((resolve, reject) => {
    const u = new URL(sa.token_uri || 'https://oauth2.googleapis.com/token');
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.setTimeout(15000, () => { req.destroy(new Error('timeout')); });
    req.write(body);
    req.end();
  });
  if (resp.status !== 200) throw new Error('oauth falló: ' + resp.status);
  let parsed = {};
  try { parsed = JSON.parse(resp.body); } catch (e) { throw new Error('oauth respuesta inválida'); }
  if (!parsed.access_token) throw new Error('oauth sin access_token');
  fcmTokenCache = { token: parsed.access_token, exp: now + 3300 };
  return fcmTokenCache.token;
}
async function sendFcmBatch(subs, msg) {
  const sa = fcmServiceAccount();
  if (!sa) return { ok: false, reason: 'fcm_no_configurado', sent: 0 };
  let access;
  try { access = await fcmAccessToken(sa); }
  catch (e) { console.error('[push/fcm] no se pudo obtener token:', e.message); return { ok: false, reason: 'fcm_no_configurado', sent: 0 }; }
  const sendUrl = 'https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(sa.project_id) + '/messages:send';
  const fullUrl = /^https?:\/\//i.test(msg.url) ? msg.url : 'https://postycommunitymanager.com' + msg.url;
  let sent = 0;
  let firstReason = '';
  for (const s of subs) {
    try {
      const message = {
        message: {
          token: s.endpoint,
          notification: { title: msg.title, body: msg.body || '' },
          data: { url: msg.url, postId: String(msg.data.postId || '') },
          android: { priority: 'high', notification: { click_action: 'OPEN_URL' } },
          webpush: { fcm_options: { link: fullUrl } },
        },
      };
      if (msg.actions.length) message.message.data.actions = JSON.stringify(msg.actions);
      if (msg.image) message.message.notification.image = msg.image;
      const r = await postJson(sendUrl, { Authorization: 'Bearer ' + access }, message);
      if (r.status === 200 || r.status === 201) { sent++; continue; }
      // Token muerto (no registrado / inválido): limpiarlo.
      let code = '';
      try { code = ((JSON.parse(r.body || '{}').error || {}).details || []).map(d => d.errorCode).join(','); } catch (e) {}
      if (!firstReason) firstReason = code ? 'fcm_' + String(code).split(',')[0] : 'fcm_http_' + r.status;
      if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/i.test(code + ' ' + (r.body || ''))) {
        try { if (DB) DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id); } catch (e2) { /* no bloquear */ }
      } else {
        console.error('[push/fcm] envío falló:', r.status, (r.body || '').slice(0, 200));
      }
    } catch (e) {
      if (!firstReason) firstReason = 'fcm_unreachable';
      console.error('[push/fcm] envío falló:', e.message);
    }
  }
  return { ok: sent > 0, sent, reason: sent > 0 ? undefined : (firstReason || 'send_failed') };
}

// ---------- APNs (apps iOS nativas, HTTP/2) ----------
// Envs: APNS_KEY_P8 (contenido .pem, admite \n literales), APNS_KEY_ID,
// APNS_TEAM_ID. Opcionales: APNS_BUNDLE_ID (default com.postycommunitymanager.app),
// APNS_SANDBOX=1 (dev).
let apnsTokenCache = { token: '', exp: 0 };
function apnsConfig() {
  const p8 = (process.env.APNS_KEY_P8 || '').replace(/\\n/g, '\n');
  const keyId = (process.env.APNS_KEY_ID || '').trim();
  const teamId = (process.env.APNS_TEAM_ID || '').trim();
  if (!p8 || !keyId || !teamId) return null;
  return {
    p8, keyId, teamId,
    bundleId: (process.env.APNS_BUNDLE_ID || 'com.postycommunitymanager.app').trim(),
    host: (process.env.APNS_SANDBOX === '1') ? 'api.sandbox.push.apple.com' : 'api.push.apple.com',
  };
}
function apnsProviderToken(cfg) {
  const now = Math.floor(Date.now() / 1000);
  if (apnsTokenCache.token && apnsTokenCache.exp > now + 60) return apnsTokenCache.token;
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: cfg.keyId }));
  const claims = base64url(JSON.stringify({ iss: cfg.teamId, iat: now }));
  const signer = crypto.createSign('sha256');
  signer.update(header + '.' + claims);
  // (LOTE PUSH-FUNCIONANDO) JWS ES256 exige la firma en formato IEEE
  // P1363 (R||S, 64 bytes). crypto.sign devuelve DER por defecto (71
  // bytes, 0x30...) y Apple lo rechaza con 403 InvalidProviderToken:
  // sin esto, NINGUNA push APNs salía aunque todo lo demás anduviera.
  const sig = base64url(signer.sign({ key: cfg.p8, format: 'pem', dsaEncoding: 'ieee-p1363' }));
  apnsTokenCache = { token: header + '.' + claims + '.' + sig, exp: now + 3000 };
  return apnsTokenCache.token;
}
function apnsSendOne(cfg, providerToken, deviceToken, msg) {
  return new Promise((resolve) => {
    let client;
    try { client = http2.connect('https://' + cfg.host); }
    catch (e) { return resolve({ status: 0, body: e.message }); }
    const payload = {
      aps: { alert: { title: msg.title, body: msg.body || '' }, sound: 'default', 'mutable-content': 1 },
      url: msg.url,
      postId: String(msg.data.postId || ''),
    };
    if (msg.image) payload.image = msg.image;
    const body = JSON.stringify(payload);
    const req = client.request({
      ':method': 'POST',
      ':path': '/3/device/' + deviceToken,
      'authorization': 'bearer ' + providerToken,
      'apns-topic': cfg.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-length': Buffer.byteLength(body),
    });
    let data = '';
    let status = 0;
    req.on('response', (headers) => { status = headers[':status'] || 0; });
    req.on('data', (c) => { data += c; });
    req.on('end', () => { try { client.close(); } catch (e) {} resolve({ status, body: data }); });
    req.on('error', (e) => { try { client.close(); } catch (e2) {} resolve({ status: 0, body: e.message }); });
    req.setTimeout(15000, () => { try { req.close(); } catch (e) {} try { client.close(); } catch (e2) {} resolve({ status: 0, body: 'timeout' }); });
    req.write(body);
    req.end();
  });
}
// Razón legible del fallo APNs (Apple devuelve {"reason":"..."} en el
// body). Pura y testeable sin red. status 0 = sin respuesta (red/timeout).
// Antes el batch no devolvía razón y sendPush inventaba
// 'apns_no_configurado' aunque la config existiera.
function apnsFailureReason(status, body) {
  if (!status) return 'apns_unreachable';
  let reason = '';
  try { const j = JSON.parse(String(body || '')); if (j && j.reason) reason = String(j.reason); } catch (e) {}
  if (reason) return 'apns_' + reason;
  if (status === 410) return 'apns_Unregistered';
  return 'apns_http_' + status;
}
async function sendApnsBatch(subs, msg) {
  const cfg = apnsConfig();
  if (!cfg) return { ok: false, reason: 'apns_no_configurado', sent: 0 };
  let providerToken;
  try { providerToken = apnsProviderToken(cfg); }
  catch (e) { console.error('[push/apns] no se pudo firmar el provider token:', e.message); return { ok: false, reason: 'apns_no_configurado', sent: 0 }; }
  let sent = 0;
  let firstReason = '';
  for (const s of subs) {
    try {
      const r = await apnsSendOne(cfg, providerToken, s.endpoint, msg);
      if (r.status === 200) { sent++; continue; }
      // 410 = token muerto (app desinstalada): limpiarlo.
      if (!firstReason) firstReason = apnsFailureReason(r.status, r.body);
      if (r.status === 410 || /Unregistered|BadDeviceToken/i.test(r.body || '')) {
        try { if (DB) DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id); } catch (e2) { /* no bloquear */ }
      } else {
        console.error('[push/apns] envío falló:', r.status, (r.body || '').slice(0, 200));
      }
    } catch (e) {
      if (!firstReason) firstReason = 'apns_unreachable';
      console.error('[push/apns] envío falló:', e.message);
    }
  }
  return { ok: sent > 0, sent, reason: sent > 0 ? undefined : (firstReason || 'send_failed') };
}

// (LOTE PUSH-VISIBILIDAD) El loop webpush de sendPush, extraído a batch
// con el mismo contrato que sendFcmBatch/sendApnsBatch: { ok, sent,
// reason }. El flujo de envío NO cambia: mismo payload, misma limpieza
// de suscripciones muertas (410/404), mismo log por fallo. Lo que suma
// es la razón agregada del carril, que el agregado de sendPush tapaba.
function webpushFailureReason(e) {
  if (e && e.statusCode) return 'webpush_http_' + e.statusCode;
  return 'webpush_send_failed';
}
async function sendWebpushBatch(subs, msg) {
  const wp = getWebPush();
  if (!wp) return { ok: false, sent: 0, reason: 'no_vapid' };
  const payload = JSON.stringify({
    title: msg.title, body: msg.body, url: msg.url,
    image: msg.image || undefined,
    actions: msg.actions.length ? msg.actions : undefined,
    data: Object.keys(msg.data).length ? msg.data : undefined,
  });
  let sent = 0;
  let firstReason = '';
  for (const s of subs) {
    try {
      let keys = {};
      try { keys = JSON.parse(s.keys_json || '{}'); } catch (e) { /* keys inválidas: igual intentar */ }
      await wp.sendNotification({ endpoint: s.endpoint, keys }, payload);
      sent++;
    } catch (e) {
      // 410/404 = suscripción muerta (desinstaló, revocó): limpiarla.
      if (e && (e.statusCode === 410 || e.statusCode === 404)) {
        try { DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id); } catch (e2) { /* no bloquear */ }
      } else {
        if (!firstReason) firstReason = webpushFailureReason(e);
        console.error('[push] envío falló:', e && e.message);
      }
    }
  }
  return { ok: sent > 0, sent, reason: sent > 0 ? undefined : (firstReason || 'webpush_send_failed') };
}

// ---------- Envío principal: rutea por transport ----------
// Envía una push a TODOS los dispositivos suscriptos del usuario.
// Nunca tira: devuelve { ok:true, sent } o { ok:false, reason }.
// Reasons: 'no_db' | 'no_table' | 'no_subs' | 'no_vapid' |
//          'fcm_no_configurado' | 'apns_no_configurado' | 'send_failed'
// Extendido (Posty te avisa): acepta image (URL absoluta), actions
// (botones de la notificación web) y data (se mergea en notification.data).
// Los llamados viejos con { title, body, url } siguen andando igual.
// (LOTE PUSH-VISIBILIDAD) opts.detail === true agrega `detail` a la
// respuesta: el resultado POR CARRIL { apns, webpush, fcm } con
// { subs, sent, reason } de cada batch. Sin opts.detail la respuesta es
// la de siempre, byte a byte: el agregado { ok, sent } / { ok, reason }
// enmascaraba un carril muerto (2026-12-02) y los llamadores existentes
// no cambian de comportamiento.
async function sendPush(userId, { title, body, url, image, actions, data } = {}, opts = {}) {
  const wantDetail = !!(opts && opts.detail);
  const zeroDetail = () => ({
    apns: { subs: 0, sent: 0, reason: null },
    webpush: { subs: 0, sent: 0, reason: null },
    fcm: { subs: 0, sent: 0, reason: null },
  });
  if (!DB) return { ok: false, reason: 'no_db' };
  let subs = [];
  try {
    ensureTransportColumn(DB);
    subs = DB.prepare('SELECT id, endpoint, keys_json, transport FROM push_subscriptions WHERE user_id = ?').all(userId);
  } catch (e) {
    return { ok: false, reason: 'no_table' };
  }
  if (!subs.length) {
    const out = { ok: false, reason: 'no_subs' };
    if (wantDetail) out.detail = zeroDetail();
    return out;
  }
  const msg = {
    title: String(title || 'Posty 💬'),
    body: String(body || ''),
    url: String(url || '/#/app/semana'),
    image: image ? String(image) : '',
    actions: Array.isArray(actions) ? actions.filter((a) => a && a.action && a.title).map((a) => ({ action: String(a.action), title: String(a.title) })) : [],
    data: (data && typeof data === 'object' && !Array.isArray(data)) ? data : {},
  };
  const byTransport = (t) => subs.filter((s) => (s.transport || 'webpush') === t);
  const webSubs = byTransport('webpush');
  const fcmSubs = byTransport('fcm');
  const apnsSubs = byTransport('apns');
  const firstReason = { value: 'send_failed' };
  let sent = 0;
  const detail = zeroDetail();

  // --- webpush: flujo original, intacto (vía su batch equivalente) ---
  if (webSubs.length) {
    const wr = await sendWebpushBatch(webSubs, msg);
    sent += (wr.sent || 0);
    if (wr.reason === 'no_vapid') firstReason.value = 'no_vapid';
    detail.webpush = { subs: webSubs.length, sent: wr.sent || 0, reason: (wr.sent || 0) > 0 ? null : (wr.reason || 'webpush_send_failed') };
  }

  // --- fcm (apps Android nativas) ---
  if (fcmSubs.length) {
    try {
      const r = await sendFcmBatch(fcmSubs, msg);
      sent += (r.sent || 0);
      if (!r.ok && sent === 0) firstReason.value = r.reason || 'fcm_no_configurado';
      detail.fcm = { subs: fcmSubs.length, sent: r.sent || 0, reason: (r.sent || 0) > 0 ? null : (r.reason || 'fcm_no_configurado') };
    } catch (e) {
      console.error('[push/fcm] batch falló:', e.message);
      if (sent === 0) firstReason.value = 'fcm_no_configurado';
      detail.fcm = { subs: fcmSubs.length, sent: 0, reason: 'fcm_no_configurado' };
    }
  }

  // --- apns (apps iOS nativas) ---
  if (apnsSubs.length) {
    try {
      const r = await sendApnsBatch(apnsSubs, msg);
      sent += (r.sent || 0);
      if (!r.ok && sent === 0) firstReason.value = r.reason || 'apns_no_configurado';
      detail.apns = { subs: apnsSubs.length, sent: r.sent || 0, reason: (r.sent || 0) > 0 ? null : (r.reason || 'apns_no_configurado') };
    } catch (e) {
      console.error('[push/apns] batch falló:', e.message);
      if (sent === 0) firstReason.value = 'apns_no_configurado';
      detail.apns = { subs: apnsSubs.length, sent: 0, reason: 'apns_no_configurado' };
    }
  }

  if (sent > 0) {
    const out = { ok: true, sent };
    if (wantDetail) out.detail = detail;
    return out;
  }
  const outFail = { ok: false, reason: firstReason.value };
  if (wantDetail) outFail.detail = detail;
  return outFail;
}

// ---------- Avisos de Ajustes (v283): carta dominical y posteos fallidos ----------
// Los toggles viven en users (notify_letter / notify_failed, default ON) y el
// servidor los respeta acá, en el único lugar desde donde salen estos push.
// Nunca tiran: devuelven { ok:false, reason } en silencio como sendPush.
// opts.sendFn permite inyectar el envío en tests (mismo patrón que
// server.js con opts.pushFn). opts.db pisa la DB global (tests).

function avisosUserRow(db, userId) {
  try {
    return db.prepare('SELECT notify_letter, notify_failed, lang FROM users WHERE id = ?').get(userId) || {};
  } catch (e) { return {}; }
}

// 📩 Push de la carta del domingo: lo llama el barrido dominical SOLO cuando
// acaba de construir una carta nueva para la cuenta (la anti-duplicación la
// da la ventana del barrido: una carta nueva = un llamado = un push).
async function notifySundayLetter(userId, opts = {}) {
  const db = opts.db || DB;
  if (!db) return { ok: false, reason: 'no_db' };
  const u = avisosUserRow(db, userId);
  if (u.notify_letter != null && !u.notify_letter) return { ok: false, reason: 'opted_out' };
  const en = u.lang === 'en';
  const send = opts.sendFn || sendPush;
  try {
    return await send(userId, en ? {
      title: 'Your Sunday letter from Posty is here 📩',
      body: 'A quick, honest note on how your week went — and what I am already doing about it. Come take a look 💌',
      url: '/#/app/analisis',
    } : {
      title: 'Tu carta de Posty ya llegó 📩',
      body: 'Te cuento cómo viene tu Instagram y qué ya estoy haciendo por tu negocio esta semana. Pasá a leerla 💌',
      url: '/#/app/analisis',
    });
  } catch (e) { return { ok: false, reason: 'send_failed' }; }
}

// 😕 Push de posteo fallido, enganchado a los eventos post_failed (v198-A).
// Dedupe decidido (v283): el PRIMER fallo avisa al instante; los fallos que
// caen dentro de los 30 minutos siguientes NO re-avisan (quedan registrados
// como eventos post_failed, auditables) — si en la ventana de 10 minutos
// hubo 2 o más, la copia del que avisa dice "algunos posteos". El marcador
// es el evento post_failed_push en la misma tabla events.
async function notifyPostFailed(userId, opts = {}) {
  const db = opts.db || DB;
  if (!db) return { ok: false, reason: 'no_db' };
  const u = avisosUserRow(db, userId);
  if (u.notify_failed != null && !u.notify_failed) return { ok: false, reason: 'opted_out' };
  try {
    const recent = db.prepare(`SELECT COUNT(*) AS c FROM events WHERE user_id = ? AND name = 'post_failed_push' AND created_at >= datetime('now', '-30 minutes')`).get(userId);
    if (recent && recent.c > 0) return { ok: false, reason: 'throttled' };
  } catch (e) { /* sin tabla de eventos no hay dedupe: se avisa igual */ }
  let fails = 1;
  try {
    const f = db.prepare(`SELECT COUNT(*) AS c FROM events WHERE user_id = ? AND name = 'post_failed' AND created_at >= datetime('now', '-10 minutes')`).get(userId);
    if (f && f.c > 0) fails = f.c;
  } catch (e) { /* la copia sale en singular */ }
  const en = u.lang === 'en';
  const multi = fails >= 2;
  // (LOTE PUSH-DESTINO-POSTEO · 27/11) Regla del dueño 23:44: la push
  // de falla es información de UN posteo → aterriza en ese posteo (el
  // que disparó este aviso, también cuando la copia sale en plural).
  // Sin post_id (camino defensivo) cae al Inicio, como hasta hoy.
  const falloPostId = Number(opts.postId) > 0 ? Number(opts.postId) : null;
  const falloUrl = falloPostId ? '/#/app/post/' + falloPostId : '/#/app/inicio';
  // (HISTORIA-ES-HISTORIA, 1/12) Si el que falló es una HISTORIA, el
  // aviso es de historia: su propio texto y aterriza en el Inicio (el
  // perfil con su historia), nunca el texto ni el detalle del posteo.
  let failKind = 'post';
  if (falloPostId) {
    try {
      const pr = db.prepare('SELECT media_type FROM posts WHERE id = ?').get(falloPostId);
      if (pr && pr.media_type === 'story') failKind = 'story';
    } catch (e) { /* sin fila no hay familia: sale la copia de posteo */ }
  }
  const esHistoria = failKind === 'story';
  const send = opts.sendFn || sendPush;
  let r;
  // (LOTE PUSH-HUMANA · regla del dueño 27/11 22:04) La push de falla
  // es tranquila y asume el problema: sin mencionar borradores y sin
  // pedirle al cliente que mire nada — ningún paso para el cliente. La copia
  // anterior le pasaba el problema al cliente y contradecía que los
  // posteos salen igual. La resolución cierra con su push conectada
  // («Ya salió ✓») en scheduler.js, marcada por este mismo evento
  // post_failed_push. Destino: el posteo que falló (falloUrl, arriba).
  try {
    r = await send(userId, esHistoria ? (en ? {
      title: multi ? "Today's stories didn't go out" : "Today's story didn't go out",
      body: "We're already on it. I'll let you know as soon as it's published.",
      url: '/#/app/inicio',
    } : {
      title: multi ? 'Tus historias de hoy no salieron' : 'Tu historia de hoy no salió',
      body: 'Ya lo estamos resolviendo. Te aviso apenas esté publicada.',
      url: '/#/app/inicio',
    }) : (en ? {
      title: multi ? "Today's posts didn't go out" : "Today's post didn't go out",
      body: "We're already on it. I'll let you know as soon as it's published.",
      url: falloUrl,
    } : {
      title: multi ? 'Tus posteos de hoy no salieron' : 'Tu posteo de hoy no salió',
      body: 'Ya lo estamos resolviendo. Te aviso apenas esté publicado.',
      url: falloUrl,
    }));
  } catch (e) { r = { ok: false, reason: 'send_failed' }; }
  // El intento queda marcado SIEMPRE (haya o no suscripciones): es lo que
  // frena la repeteción durante 30 minutos aunque el push no haya salido.
  try {
    db.prepare('INSERT INTO events (user_id, session_id, name, props) VALUES (?,?,?,?)')
      .run(userId || null, '', 'post_failed_push', JSON.stringify({ count: fails, sent: r && r.ok ? 1 : 0, reason: (r && r.reason) || '', post_id: falloPostId || null, kind: failKind }).slice(0, 2000));
  } catch (e) { /* el marcador nunca bloquea */ }
  return r;
}

module.exports = {
  initPush,
  sendPush,
  vapidPublicKey,
  pushConfigured,
  ensureTransportColumn,
  pushHealth,
  notifySundayLetter,
  notifyPostFailed,
  TRANSPORTS: ['webpush', 'fcm', 'apns'],
  _internal: { apnsConfig, apnsProviderToken, apnsFailureReason, fcmServiceAccount, webpushFunctional, sendWebpushBatch },
};
