// (LOTE PROGRAMADO-PUBLICABLE · orden de Valentino 2026-12-16 21:03
// «No puede pasar nunca mas esto !!!!!») Programado NO es publicable.
// Caso Marian Heredia (user 165): primer posteo confirmado «programado
// 19:00» con la conexión caída (conectó 10:35 ART y luego quedó
// ig_connected=false con username retenido, sin telemetría de la
// desconexión); falló 19:15 en silencio. Y la story 914 «published»
// sin permalink disparó una celebración falsa.
//
// Este módulo es el predicado único de las CUATRO PATAS y la red de
// avisos:
//  1. conexión IG activa y sana (credenciales + ig_connected +
//     sin ig_token_warning);
//  2. gate/aprobación liberado (needs_review=0, approval!=rejected);
//  3. horario/zona correctos (scheduled_at válido y zona del usuario
//     válida si está declarada);
//  4. sin error ni retención (status scheduled/publishing, error vacío
//     o solo la marca de conexión de este módulo).
// Sin las cuatro, ninguna superficie confirma «sale»: el barrido avisa
// ANTES de la hora al cliente y al operador (una vez por posteo y día),
// el intento a la hora retiene en vez de fallar en silencio, y al
// reconectar el posteo del día sale solo.
'use strict';

function safe(fn, fb) { try { return fn(); } catch (e) { return fb; } }

function conexionSana(db, userId) {
  const s = safe(() => db.prepare('SELECT ig_user_id, ig_access_token, ig_token_warning, demo_mode FROM settings WHERE user_id = ?').get(userId), null);
  const p = safe(() => db.prepare('SELECT ig_connected, ig_username FROM profiles WHERE user_id = ?').get(userId), null);
  const demo = !s || s.demo_mode !== 0;
  const creds = !!(s && s.ig_user_id && s.ig_access_token);
  const sana = creds && !!(p && p.ig_connected) && !(s && Number(s.ig_token_warning) === 1);
  return {
    sana, demo, creds,
    ig_connected: !!(p && p.ig_connected),
    ig_username: (p && p.ig_username) || '',
    token_warning: !!(s && Number(s.ig_token_warning) === 1),
    motivo: sana ? '' : (!creds ? 'sin_credenciales' : !(p && p.ig_connected) ? 'desconectado' : 'token_invalido'),
  };
}

function zonaValida(tz) {
  if (!tz) return true; // sin zona declarada no se inventa un defecto
  try { new Intl.DateTimeFormat('en-US', { timeZone: String(tz) }); return true; } catch (e) { return false; }
}

// Las cuatro patas, en vivo, para un posteo. `publicable` solo es true
// con las cuatro; `faltan` nombra cada pata caída (para Conserje/app).
function estadoPublicable(db, post, nowMs) {
  const fila = (post && post.id)
    ? safe(() => db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id), null) || post
    : (post || {});
  const uid = fila.user_id;
  const cx = conexionSana(db, uid);
  const u = safe(() => db.prepare('SELECT timezone, lang FROM users WHERE id = ?').get(uid), null) || {};
  const schedMs = fila.scheduled_at ? Date.parse(fila.scheduled_at) : NaN;
  const err = String(fila.error || '');
  const patas = {
    conexion: cx.demo ? true : cx.sana,
    gate: Number(fila.needs_review || 0) === 0 && String(fila.approval || 'pending') !== 'rejected',
    horario: Number.isFinite(schedMs) && zonaValida(u.timezone),
    sin_error: ['scheduled', 'publishing'].includes(String(fila.status || '')) &&
      (!err || err.startsWith('conexion:')),
  };
  const faltan = Object.keys(patas).filter((k) => !patas[k]);
  return {
    publicable: faltan.length === 0,
    patas, faltan,
    conexion: cx,
    scheduled_at: fila.scheduled_at || '',
    vence_en_ms: Number.isFinite(schedMs) ? schedMs - (Number(nowMs) || Date.now()) : null,
  };
}

// Celebración honesta: «ya está vivo» SOLO con permalink real de
// Instagram verificado en el resultado (o, en historia, media id real:
// una historia no tiene permalink, pero sí id de media de Meta).
// Sin eso no hay fiesta, push de «ya salió» ni email de hito.
function celebracionPermitida(result, post) {
  if (!result || result.demo) return false;
  const perma = String(result.permalink || (post && post.ig_permalink) || '');
  if (/^https:\/\/(www\.)?instagram\.com\//i.test(perma)) return true;
  const esStory = post && String(post.media_type || '') === 'story';
  return !!(esStory && String(result.mediaId || '').trim());
}

function evento(db, userId, name, props) {
  try {
    db.prepare('INSERT INTO events (user_id, session_id, name, props) VALUES (?,?,?,?)')
      .run(userId || null, '', name, JSON.stringify(props || {}).slice(0, 2000));
    return true;
  } catch (e) { return false; }
}

function yaAvisadoHoy(db, userId, postId, diaKey) {
  return !!safe(() => db.prepare(
    `SELECT id FROM events WHERE user_id = ? AND name = 'conexion_aviso_previo'
     AND props LIKE ? AND date(created_at) = date('now') LIMIT 1`)
    .get(userId, `%"post_id":${Number(postId)}%`), null);
}

// Aviso previo: cliente (push, sin tecnicismos, un toque a conectar) +
// operador/bamboo. Anti-spam: un aviso por posteo y día (evento como
// reclamo durable ANTES de enviar). opts inyectables para la suite.
async function avisarConexion(db, post, opts) {
  const o = opts || {};
  const uid = post.user_id;
  if (yaAvisadoHoy(db, uid, post.id)) return { avisado: false, motivo: 'ya_avisado_hoy' };
  evento(db, uid, 'conexion_aviso_previo', {
    post_id: Number(post.id), scheduled_at: post.scheduled_at || '',
    motivo: o.motivo || 'sin_conexion_sana', origen: o.origen || 'barrido',
  });
  const u = safe(() => db.prepare('SELECT lang FROM users WHERE id = ?').get(uid), null) || {};
  const en = u.lang === 'en';
  const payload = en ? {
    title: 'Your post is ready 📸',
    body: 'Connect your Instagram in one tap so it goes out on time.',
    url: '/#/app/ajustes',
  } : {
    title: 'Tu posteo está listo 📸',
    body: 'Conectá tu Instagram en un toque para que salga a su hora.',
    url: '/#/app/ajustes',
  };
  let pushOk = false;
  try {
    const send = o.sendPush || require('./push').sendPush;
    const r = await send(uid, payload);
    pushOk = !!(r && (r.ok || r.sent || r.delivered));
  } catch (e) { /* sin push, el evento y el operador quedan */ }
  // Operador (bamboo): misma urgencia que un fallo, dedup por posteo.
  try {
    const hook = o.hookOperador || require('./push-operador').hookFallo;
    await hook(db, { user_id: uid, post_id: post.id, kind: 'conexion_previa' });
  } catch (e) { /* el aviso al operador nunca rompe el barrido */ }
  return { avisado: true, push: pushOk };
}

// Barrido: todo posteo programado que vence dentro de la ventana
// (default 24 h, incluido el ya vencido retenido) sin conexión sana
// dispara el aviso previo. Nunca toca posteos publicables ni demo.
async function barridoConexion(db, opts) {
  const o = opts || {};
  const now = Number(o.nowMs) || Date.now();
  const ventanaMs = Number(o.ventanaMs) || 24 * 3600 * 1000;
  const hasta = new Date(now + ventanaMs).toISOString();
  const rows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE status = 'scheduled' AND scheduled_at IS NOT NULL
     AND scheduled_at != '' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 50`).all(hasta), []);
  let avisados = 0; const detalle = [];
  for (const post of rows) {
    const est = estadoPublicable(db, post, now);
    if (est.conexion.demo || est.patas.conexion) continue;
    const r = await avisarConexion(db, post, { ...o, motivo: est.conexion.motivo, origen: 'barrido' });
    if (r.avisado) avisados++;
    detalle.push({ post_id: post.id, user_id: post.user_id, avisado: r.avisado });
  }
  return { revisados: rows.length, avisados, detalle };
}

// Telemetría de desconexión: TODA ruta que apaga la conexión registra
// evento con timestamp (created_at) y origen. Si la cuenta tiene
// posteo de hoy programado, alerta inmediata al operador + aviso al
// cliente (mismo anti-spam por posteo/día).
async function registrarDesconexion(db, userId, origen, opts) {
  const o = opts || {};
  evento(db, userId, 'ig_disconnected', { origen: String(origen || 'desconocido') });
  const hoy = new Date(Number(o.nowMs) || Date.now()).toISOString().slice(0, 10);
  const postsHoy = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND status = 'scheduled'
     AND date(scheduled_at) = ? ORDER BY scheduled_at ASC`).all(userId, hoy), []);
  let alertados = 0;
  for (const post of postsHoy) {
    const r = await avisarConexion(db, post, { ...o, motivo: 'desconexion_' + String(origen || ''), origen: 'desconexion' });
    if (r.avisado) alertados++;
  }
  return { registrado: true, posteos_hoy: postsHoy.length, alertados };
}

// Al conectar: republicación automática inmediata del posteo del día
// retenido/fallido por conexión (scheduled vencido o failed de hoy con
// causa de conexión). El cliente no hace nada más. publishFn inyectada
// (scheduler.publishSinglePost) para no crear ciclo de requires.
async function republicarAlConectar(db, userId, publishFn, opts) {
  const o = opts || {};
  const now = Number(o.nowMs) || Date.now();
  const hoy = new Date(now).toISOString().slice(0, 10);
  const cx = conexionSana(db, userId);
  if (!cx.sana && !cx.demo) return { republicados: 0, motivo: 'conexion_no_sana' };
  const rows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND date(scheduled_at) = ?
     AND ((status = 'scheduled' AND scheduled_at <= ?)
       OR (status = 'failed' AND (error LIKE 'conexion:%' OR error LIKE '%190%'
           OR error LIKE '%OAuth%' OR error LIKE '%access token%' OR error LIKE '%token%')))
     ORDER BY scheduled_at ASC LIMIT 5`).all(userId, hoy, new Date(now).toISOString()), []);
  let republicados = 0; const detalle = [];
  for (const post of rows) {
    try {
      db.prepare(`UPDATE posts SET status = 'scheduled', error = '' WHERE id = ?`).run(post.id);
      const r = await publishFn(db, { ...post, status: 'scheduled', error: '' });
      const ok = !!(r && r.ok);
      if (ok) republicados++;
      detalle.push({ post_id: post.id, ok });
      evento(db, userId, 'conexion_republicado', { post_id: Number(post.id), ok });
    } catch (e) { detalle.push({ post_id: post.id, ok: false, error: String(e.message || e).slice(0, 200) }); }
  }
  return { republicados, detalle };
}

module.exports = {
  conexionSana, estadoPublicable, celebracionPermitida,
  avisarConexion, barridoConexion, registrarDesconexion, republicarAlConectar,
};
