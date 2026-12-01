'use strict';
// weekly-pushes.js — DOS PUSH SEMANALES PARA CLIENTES
// (LOTE PUSHES-SEMANALES · v1459 · pedido Valentino 30/11 21:41:
// «una vez a la semana se mande una push notification recomendando
// impulsar un posteo. Tocar en ese push notification te lleva
// exactamente al posteo en ads y que con un clic lo puedan impulsar.
// También quiero que haya una push notification una vez a la semana
// motivándolos a usar referidos. Esa push notification los lleva a la
// pantalla de referidos y que con un clic puedan compartir el link
// de referidos.»)
//
// Las dos pushes, con día y hora fijos en la zona DEL NEGOCIO
// (zonaDelNegocio/userTz de HORA-DEL-NEGOCIO, que el scheduler pasa
// como tzOf; el aparato/settings es solo respaldo):
// · IMPULSAR — MARTES 10:00. Solo si la ÚNICA fuente de recomendación
//   (elegirMejorPosteoSemana, la misma regla del endpoint
//   /api/estrategia/mejor-posteo, resuelta por el servidor y pasada
//   como mejorPosteoDe) devuelve un ganador: publicado ≤7 días con
//   ≥48 h de vida que supera ≥1,5× el promedio de 30 días de la
//   cuenta. Sin ganador, ESA SEMANA NO HAY PUSH: nunca se recomienda
//   un posteo mediocre (regla de verdad). Si el ganador ya tiene un
//   impulso vivo, tampoco: no se recomienda pagar dos veces lo mismo.
//   El texto lleva el dato real (el alcance del posteo). El toque
//   aterriza EXACTO en ese posteo: tab Ads con la hoja de impulso
//   pre-abierta (intención ?impulsar=<post_id> en app.js, espejo de
//   pzPagarIntencion) — montos de la convención vigente y billetera
//   visible dentro de la hoja, como manda la regla de Ads; las
//   reglas de Ads no se tocan (sin cargo si no sale, creado≠fallado,
//   anti-duplicado).
// · REFERIDOS — JUEVES 10:00 (día DISTINTO al de impulsar). Texto
//   con la regla verdadera (corrección del dueño 30/11 22:03): el
//   beneficio NO es una sola vez — desde que el negocio referido se
//   suma y MIENTRAS SIGA PAGANDO, el que refiere paga 50% TODOS los
//   meses. Vocabulario «negocios», nunca «amigos». El
//   toque aterriza en Inicio con la hoja de referidos (Compartir
//   Posty) abierta (intención ?referidos=1 en app.js), donde el
//   botón «Compartir mi invitación» comparte el link a un toque.
//   DEPENDENCIA DURA: esta push promete la regla de 1 negocio; el
//   lote REFERIDOS-GATILLO-1 (v1449) alinea el gatillo 2→1 y este
//   lote NO puede quedar vivo antes que él.
//
// Común (fail-closed, como morning-post-push.js):
// · Ventana de 1 hora (10:00–11:00 local del negocio); el barrido
//   corre cada 15 min desde scheduler.js, así que llega 10:00–10:15;
//   un reinicio dentro de la ventana no pierde la semana.
// · Solo cuentas cliente activas con suscripción push: se itera
//   sobre push_subscriptions; invitados (is_guest) y cuentas con
//   publishing_stopped NO reciben nada. Sin suscripción o con el
//   transporte caído (sendPush sin sent>0) NO se marca nada y el
//   próximo barrido dentro de la ventana reintenta.
// · Anti-repetición durable: tabla weekly_push_log (user_id, kind,
//   week_key) — máximo 1 de cada una por semana por cuenta, aunque
//   el job corra dos veces. week_key = el lunes de la semana en la
//   zona del negocio. La marca se escribe SOLO con envío efectivo.
// · Nada de texto técnico en el cuerpo: título «Posty» y una línea
//   humana, ES/EN por users.lang.

const MPP = require('./morning-post-push');

const BOOST_WEEKDAY = 2; // martes (0 = domingo)
const REF_WEEKDAY = 4; // jueves
const WEEKLY_START_HOUR = 10;
const WEEKLY_END_HOUR = 11;
const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';
const KIND_BOOST = 'impulso';
const KIND_REF = 'referidos';

const WEEKDAY_IDX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function weekdayInTz(date, tz) {
  try {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d)) return -1;
    const w = new Intl.DateTimeFormat('en-US', { timeZone: tz || DEFAULT_TZ, weekday: 'short' }).format(d);
    return Object.prototype.hasOwnProperty.call(WEEKDAY_IDX, w) ? WEEKDAY_IDX[w] : -1;
  } catch (e) { return -1; }
}

// Clave de semana: el LUNES de la semana del día en la zona (YYYY-MM-DD).
function weekKeyInTz(date, tz) {
  try {
    const dayKey = MPP.dayKeyInTz(date, tz);
    if (!dayKey) return '';
    const wd = weekdayInTz(date, tz);
    if (wd < 0) return '';
    const [y, m, d] = dayKey.split('-').map(Number);
    const monday = new Date(Date.UTC(y, m - 1, d) - ((wd + 6) % 7) * 86400000);
    const mm = String(monday.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(monday.getUTCDate()).padStart(2, '0');
    return monday.getUTCFullYear() + '-' + mm + '-' + dd;
  } catch (e) { return ''; }
}

function inWeeklyWindow(date, tz) {
  const h = MPP.hourInTz(date, tz);
  return h >= WEEKLY_START_HOUR && h < WEEKLY_END_HOUR;
}

// ¿Qué push toca hoy en esta zona? Nunca las dos el mismo día: los
// días son distintos por construcción (martes ≠ jueves).
function kindDueOn(date, tz) {
  if (!inWeeklyWindow(date, tz)) return null;
  const wd = weekdayInTz(date, tz);
  if (wd === BOOST_WEEKDAY) return KIND_BOOST;
  if (wd === REF_WEEKDAY) return KIND_REF;
  return null;
}

function fmtNum(n, lang) {
  try { return Number(n || 0).toLocaleString(lang === 'en' ? 'en-US' : 'es-AR'); }
  catch (e) { return String(n || 0); }
}

function boostText(lang, reach) {
  // Con el dato real de la fuente: el alcance del posteo ganador.
  const r = fmtNum(reach, lang);
  if (lang === 'en') return { title: 'Posty', body: `Your most-viewed post this week reached ${r} people — it can go further.` };
  return { title: 'Posty', body: `Tu posteo más visto de la semana llegó a ${r} personas — puede llegar más lejos.` };
}

function referralText(lang) {
  if (lang === 'en') return { title: 'Posty', body: 'Bring a business to Posty and pay half every month, while that business stays with Posty.' };
  return { title: 'Posty', body: 'Traé un negocio a Posty y pagá la mitad todos los meses, mientras ese negocio siga en Posty.' };
}

function ensureWeeklyTable(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS weekly_push_log (
      user_id INTEGER NOT NULL, kind TEXT NOT NULL, week_key TEXT NOT NULL,
      post_id INTEGER, sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, kind, week_key)
    )`);
  } catch (e) { /* el llamador lo registra */ }
}

// ¿El posteo ya tiene un impulso vivo? La misma vara del picker de
// Ads (server.js): pending/active, o un 'error' con campaña creada
// en las últimas 48 h (creado en Meta ≠ fallado, LOTE ADS-PERFECTO).
function yaImpulsadoDb(db, uid, postId) {
  try {
    const r = db.prepare(`SELECT 1 AS x FROM ad_boosts WHERE user_id = ? AND post_id = ?
      AND (status IN ('pending','active')
        OR (status = 'error' AND COALESCE(meta_campaign_id, '') != '' AND created_at >= datetime('now', '-48 hours')))`)
      .get(uid, postId);
    return !!r;
  } catch (e) { return false; /* sin tabla de boosts legible: no frena */ }
}

async function sendWeeklyPushes(db, opts) {
  const o = opts || {};
  const now = o.now ? (o.now instanceof Date ? o.now : new Date(o.now)) : new Date();
  const pushFn = o.pushFn || ((uid, payload) => require('./push').sendPush(uid, payload));
  const res = { checked: 0, sent: 0, skipped: 0, errors: [] };
  if (!db) { res.errors.push('no_db'); return res; }
  try { ensureWeeklyTable(db); } catch (e) { res.errors.push('table:' + e.message); return res; }
  let userIds = [];
  try {
    userIds = db.prepare('SELECT DISTINCT user_id FROM push_subscriptions').all().map((r) => r.user_id);
  } catch (e) { res.errors.push('subs:' + e.message); return res; }
  for (const uid of userIds) {
    try {
      res.checked++;
      let lang = 'es', stopped = 0, isGuest = 0;
      try {
        const u = db.prepare('SELECT lang, COALESCE(publishing_stopped,0) AS stopped, COALESCE(is_guest,0) AS guest FROM users WHERE id = ?').get(uid);
        if (u) { if (u.lang === 'en') lang = 'en'; stopped = Number(u.stopped) || 0; isGuest = Number(u.guest) || 0; }
      } catch (e) {}
      if (isGuest || stopped) { res.skipped++; continue; }
      // Zona DEL NEGOCIO (HORA-DEL-NEGOCIO): el scheduler pasa
      // tzOf = userTz del servidor, que ya resuelve negocio →
      // aparato. Solo sin tzOf se lee settings como respaldo.
      let tz = '';
      if (typeof o.tzOf === 'function') { try { tz = String(o.tzOf(uid) || ''); } catch (e) {} }
      if (!tz) {
        try { const s = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(uid); if (s && s.timezone) tz = s.timezone; } catch (e) {}
      }
      if (!tz) tz = DEFAULT_TZ;
      const kind = kindDueOn(now, tz);
      if (!kind) { res.skipped++; continue; }
      const weekKey = weekKeyInTz(now, tz);
      if (!weekKey) { res.skipped++; continue; }
      let already = null;
      try { already = db.prepare('SELECT 1 AS x FROM weekly_push_log WHERE user_id = ? AND kind = ? AND week_key = ?').get(uid, kind, weekKey); } catch (e) {}
      if (already) { res.skipped++; continue; }
      let payload = null;
      let postId = null;
      if (kind === KIND_BOOST) {
        // La ÚNICA fuente: el servidor resuelve el ganador con
        // elegirMejorPosteoSemana (la regla del endpoint). Sin
        // ganador, esta semana no hay push — y sin marca: si un
        // barrido posterior dentro de la ventana ya tuviera
        // ganador (métricas recién ingestadas), sale entonces.
        if (typeof o.mejorPosteoDe !== 'function') { res.errors.push('sin_resolver_mejor'); res.skipped++; continue; }
        let mejor = null;
        try { mejor = await o.mejorPosteoDe(uid); } catch (e) { mejor = null; }
        if (!mejor || !mejor.post_id) { res.skipped++; continue; }
        postId = Number(mejor.post_id) || 0;
        if (!postId) { res.skipped++; continue; }
        const yaImp = typeof o.yaImpulsado === 'function'
          ? !!(await o.yaImpulsado(uid, postId))
          : yaImpulsadoDb(db, uid, postId);
        if (yaImp) { res.skipped++; continue; }
        const t = boostText(lang, mejor.reach);
        payload = { title: t.title, body: t.body, url: '/#/app/ads?impulsar=' + postId, data: { kind: 'impulso_semanal', postId: String(postId) } };
        const image = MPP.postImageForPush(mejor);
        if (image) payload.image = image;
      } else {
        const t = referralText(lang);
        payload = { title: t.title, body: t.body, url: '/#/app/inicio?referidos=1', data: { kind: 'referidos_semanal' } };
      }
      let r = null;
      try { r = await pushFn(uid, payload); }
      catch (e) { r = { ok: false, reason: 'throw:' + e.message }; }
      if (r && (r.ok || Number(r.sent) > 0)) {
        try {
          db.prepare('INSERT OR IGNORE INTO weekly_push_log (user_id, kind, week_key, post_id) VALUES (?, ?, ?, ?)').run(uid, kind, weekKey, postId);
          res.sent++;
        } catch (e) { res.errors.push('mark:' + e.message); }
      } else { res.skipped++; }
    } catch (e) { res.errors.push('user:' + uid + ':' + e.message); }
  }
  return res;
}

module.exports = {
  sendWeeklyPushes, ensureWeeklyTable, weekdayInTz, weekKeyInTz, inWeeklyWindow,
  kindDueOn, boostText, referralText, yaImpulsadoDb,
  BOOST_WEEKDAY, REF_WEEKDAY, WEEKLY_START_HOUR, WEEKLY_END_HOUR, KIND_BOOST, KIND_REF,
};
