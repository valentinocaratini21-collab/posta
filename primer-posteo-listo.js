'use strict';
// primer-posteo-listo.js — Email liviano «tu primer posteo está listo»
// (LOTE EMAIL-LIVIANO-PRIMER-POSTEO · v1420 · propuesta del dueño
// aprobada el 26/11, paquete ARMA TODO).
//
// La carta del fundador (email.js · primerPosteoListoEmail) para las
// CUENTAS registradas cuando su PRIMER posteo queda listo. Es el
// espejo para cuentas del aviso de la prueba (trial-post-ready.js),
// con sus audiencias bien separadas:
// · Invitados (is_guest=1): NO — los cubre post-wow (posteos 2–3).
// · Pruebas PENDIENTES de conexión (trial con trial_started_at = 0):
//   NO — las cubre la serie recuerda, con su botón de conectar.
// · Cuentas (registradas, pagas o en prueba corriendo): SÍ, una vez.
//
// Reglas duras (espejo de trial-post-ready.js):
// · El posteo: el MÁS TEMPRANO de la cuenta (por scheduled_at, id).
//   Solo si está 'scheduled' y su día es HOY en la zona de la cuenta:
//   si el primero ya salió (cuentas viejas), el momento pasó y nunca
//   se manda; si es de otro día, todavía no es su momento.
// · Ventana: desde las 9:00 en la zona de la cuenta (settings.timezone,
//   default America/Argentina/Buenos_Aires). El barrido corre cada
//   15 min desde scheduler.js; sin tope superior dentro del día.
// · Dedup durable: tabla primer_posteo_email_sent (user_id) — un
//   envío por CUENTA en toda su vida. Se marca SOLO cuando el envío
//   tuvo éxito (r.ok); si Resend falla, el próximo barrido reintenta.
// · Idioma: users.lang ('en' → EN). El link va a la pantalla del
//   posteo (#/app/post/<id>).
// · La regla de la clase no se toca: «posteo listo» = EMAIL siempre
//   (la push de las 3 horas sigue muerta).

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';
const LEAD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function dayKeyInTz(date, tz) {
  try {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-CA', {
      timeZone: tz || DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    });
  } catch (e) { return ''; }
}

function hourInTz(date, tz) {
  try {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d)) return -1;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || DEFAULT_TZ, hour: 'numeric', hour12: false,
    }).formatToParts(d);
    const h = parts.find((x) => x.type === 'hour');
    if (!h) return -1;
    return Number(h.value) % 24;
  } catch (e) { return -1; }
}

function accountTz(db, userId) {
  try {
    const s = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(userId);
    return (s && s.timezone) || DEFAULT_TZ;
  } catch (e) { return DEFAULT_TZ; }
}

function horaTxtDe(scheduledAt, tz, en) {
  try {
    return new Intl.DateTimeFormat(en ? 'en-US' : 'es-AR', {
      timeZone: tz || DEFAULT_TZ, hour: 'numeric', minute: '2-digit',
    }).format(new Date(scheduledAt));
  } catch (e) { return '19:00'; }
}

async function sendPrimerPosteoListoEmails(db, opts = {}) {
  const sendFn = (opts && opts.sendEmail) || (({ user }, base, link, hora) => require('./email').primerPosteoListoEmail(user, base, link, hora));
  const now = (opts && opts.now) || Date.now();
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  let users = [];
  try {
    users = db.prepare(`SELECT id, email, lang, plan_status, trial_started_at FROM users
      WHERE COALESCE(is_guest, 0) = 0 AND email IS NOT NULL AND email != ''`).all();
  } catch (e) { console.error('[primer-posteo] candidatos:', e.message); return { sent: 0, skipped: 0 }; }
  let sent = 0, skipped = 0;
  for (const u of users) {
    try {
      const email = String(u.email || '').trim().toLowerCase();
      if (!LEAD_EMAIL_RE.test(email) || email.length > 120) { skipped++; continue; }
      // Prueba pendiente de conexión: es de la serie recuerda.
      if (String(u.plan_status || '') === 'trial' && Number(u.trial_started_at || 0) === 0) { skipped++; continue; }
      let already = null;
      try { already = db.prepare('SELECT 1 AS x FROM primer_posteo_email_sent WHERE user_id = ?').get(u.id); } catch (e) {}
      if (already) { skipped++; continue; }
      const tz = accountTz(db, u.id);
      if (hourInTz(now, tz) < 9) { skipped++; continue; } // todavía no se reveló (ventana 9:00)
      let first = null;
      try {
        first = db.prepare(`SELECT id, scheduled_at, status FROM posts WHERE user_id = ?
          ORDER BY datetime(scheduled_at) ASC, id ASC LIMIT 1`).get(u.id);
      } catch (e) {}
      if (!first) { skipped++; continue; }
      if (String(first.status || '') !== 'scheduled') { skipped++; continue; } // el primero ya salió: el momento pasó
      const todayKey = dayKeyInTz(now, tz);
      if (!todayKey || dayKeyInTz(first.scheduled_at, tz) !== todayKey) { skipped++; continue; } // solo el día en que queda listo
      const en = String(u.lang || '') === 'en';
      const link = `${base}/#/app/post/${first.id}`;
      const hora = horaTxtDe(first.scheduled_at, tz, en);
      let r = null;
      try { r = await sendFn({ user: { email, lang: en ? 'en' : 'es' } }, base, link, hora); }
      catch (e) { console.error('[primer-posteo] envío falló:', e.message); }
      if (r && r.ok) {
        try { db.prepare('INSERT OR IGNORE INTO primer_posteo_email_sent (user_id, post_id, sent_at) VALUES (?,?,?)').run(u.id, first.id, now); } catch (e) {}
        sent++;
      } else {
        console.error('[primer-posteo] no se pudo enviar a', email, '(se reintenta en el próximo barrido)');
      }
    } catch (e) { console.error('[primer-posteo] cuenta', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  if (sent) console.log(`[primer-posteo] enviados: ${sent}, omitidos: ${skipped}, cuentas: ${users.length}`);
  return { sent, skipped };
}

module.exports = { sendPrimerPosteoListoEmails, dayKeyInTz, hourInTz };
