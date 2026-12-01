'use strict';
// morning-post-push.js — PUSH MATUTINA «Hoy sale este — sale a las 19:00»
// (LOTE POSTEO-DEL-DIA, corrección Valentino 2/11 ~20:57; ventana
// movida a las 9:00 por decisión Valentino 2/11 ~21:09; LOTE
// RITUAL-SIN-VELO · 9/11 · orden Valentino «el ritual solo confirma,
// no revela»: el cuerpo viejo «Tu posteo de hoy ya está 👇» murió —
// implicaba algo escondido por abrir. La push es RICA: lleva la foto
// del posteo adjunta (mutable-content + attachment en APNs, image en
// FCM/webpush) y la hora real de salida.)
//
// Cada mañana, en la ZONA DE LA CUENTA, al usuario con posteo programado
// para hoy le llega un mensajito push que al tocarlo abre la app en
// el ritual (#/app/ritual, lote 5/8), donde vive el posteo del día,
// REVELADO (foto + texto + [Sale así] / [Editar] / [Cambiar algo]).
//
// Reglas duras (fail-closed, nunca push sin posteo real):
// · Ventana: la hora 9:00 en la zona de la cuenta (settings.timezone,
//   default America/Argentina/Buenos_Aires). El barrido corre cada
//   15 min desde scheduler.js, así que la primera pasada tras las 9:00
//   envía (llega 9:00–9:15 local); un reinicio dentro de la ventana
//   no pierde el día.
// · Solo usuarios con suscripción push efectiva: sendPush devuelve
//   no_subs / no_vapid / apns_no_configurado y NO se marca nada; el
//   próximo barrido dentro de la ventana reintenta.
// · Solo posteos status='scheduled' con día == hoy en la zona de la
//   cuenta, el más temprano si hubiera más de uno. Sin posteo hoy:
//   silencio total, sin marca, sin push. Un posteo ya publicado no
//   dispara (ya no está pendiente).
// · Dedup durable: tabla morning_post_push (user_id, day_key) — un
//   envío por usuario por día. Se marca SOLO cuando el envío tuvo
//   sent > 0.
// · No se anuncia a cuentas con publishing_stopped = 1 (no van a
//   publicar: anunciar sería mentir).
// · Idioma: users.lang (en → EN, resto ES). URL: fue '/#/app/ritual'
//   desde el lote 5/8; desde PUSH-DESTINO-POSTEO (27/11, regla del
//   dueño 23:44 «las push de posteos llevan a los posteos») es el
//   detalle del posteo de hoy ('/#/app/post/<id>'). El tap nativo
//   rutea por url (push.js la incluye en el payload APNs y web).
// · La push lleva la FOTO del posteo (payload.image): solo imagen o
//   carrusel (la primera foto); el video no lleva adjunto. La URL es
//   absoluta con fallback canónico (postImageUrl). TRANSPORTE: el
//   sendPush de push.js — el mismo que entrega a diario la push
//   «ya salió» y las de resultado de pedido, que llegan. (La
//   advertencia del 10/11 — APNs roto, keyParseable false — quedó
//   vieja.) El módulo es fail-closed igual: sin envío efectivo
//   (sent > 0) no se marca el dedup y el barrido reintenta dentro
//   de la ventana.
// · Esto NO reemplaza el aviso de 30 min ni la carta: es solo el
//   anuncio matutino del hero. No publica nada, no aprueba nada, no
//   reprograma nada.
// (LOTE PUSH-LISTO-FUERA · 22/11) LA PUSH MURIÓ ese día: «Hoy sale
// este — sale a las …» / «Today's post is ready» era la clase
// «posteo listo» que la doctrina de pushes del dueño removió (push
// solo para tanda esperando el toque, un problema o el resultado de
// un pedido). El barrido siguió corriendo con su ventana y sus
// reglas porque su otra mitad es la garantía de las 9:00:
// ensureTodayPost hace que el posteo del día EXISTA; lo único
// cortado fue el envío.
// (LOTE PUSH-MANANA-VUELVE · 27/11) LA PUSH VUELVE por decisión
// explícita del dueño («Reactivemosla!»): es una EXCEPCIÓN puntual
// a la doctrina del 22/11, que sigue vigente para todo otro emisor
// «listo» — el aviso de las 3 horas de notify-push.js SIGUE MUERTO.
// El motivo: la pieza del feed «Las dos notificaciones» (sale el
// 29/11) muestra las dos push del día — la de las 9:00 y la de las
// 19:00 («ya salió») — y la regla de verdad manda que el producto
// haga lo que la pieza promete. El envío vuelve tal cual era antes
// del corte: payload con la hora real de salida y la foto, pushFn
// (default: el sendPush de push.js) y dedup marcado solo si el
// envío salió (sent > 0).
// (LOTE PUSH-REPESCA · v1467 · orden del dueño 1/12 «Armalo así»)
// La restauración del 27/11 trajo el envío pero NO la repesca, y el
// 1/12 la casa lo pagó: el posteo del día se cargó 12:08, la ventana
// 9:00–10:00 ya había cerrado y el aviso murió en silencio — el
// dueño no recibió la push de la mañana. Tres piezas:
// · REPESCA (restaura sendMorningPushCatchUp del lote del 6/11,
//   extendida): sin fila en morning_post_push, el mismo barrido
//   */15 reintenta HASTA LA HORA DE PUBLICACIÓN del posteo del día
//   (la del 6/11 cortaba a las 12:00), con el mismo texto y el mismo
//   aterrizaje. La fila marcada nunca se reenvía. Si el posteo ya
//   se publicó — o su hora ya pasó — sin aviso, el aviso NO sale:
//   no se anuncia «hoy sale» lo que ya salió.
// · ESTADO CONSULTABLE: morningPushStatus(db, opts) — por usuario,
//   si la push de hoy salió o el motivo (sin_post_hoy |
//   sin_suscripcion | publicacion_detenida | no_enviada); lo sirve
//   GET /api/admin/push/morning. Restaura el endpoint del 6/11,
//   perdido en el mismo corte del 22/11.
// · ZONA DEL NEGOCIO: la zona de esta push es la de
//   HORA-DEL-NEGOCIO (zonaDelNegocio vía opts.tzOf = userTz del
//   servidor: país del negocio primero); settings.timezone queda
//   solo de respaldo, espejo del patrón de weekly-pushes.js. Hasta
//   este lote el módulo leía SOLO settings.timezone (la del
//   aparato), desalineado de la fuente única.

const MORNING_START_HOUR = 9;
const MORNING_END_HOUR = 10;
const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';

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

function inMorningWindow(date, tz) {
  const h = hourInTz(date, tz);
  return h >= MORNING_START_HOUR && h < MORNING_END_HOUR;
}

// (LOTE PUSH-REPESCA) ¿Corre la repesca para esta cuenta y este
// posteo? La ventana de la mañana ya pasó (hora >= MORNING_END_HOUR
// en su zona) y el posteo todavía no llegó a su hora de
// publicación: el aviso puede salir en cualquier barrido hasta ese
// instante. Antes de la ventana no hay repesca (el día de esta push
// todavía no empezó) y pasada la hora de publicación tampoco (ya
// salió o está saliendo: anunciar «hoy sale» sería mentir).
function inCatchUpWindow(date, tz, post) {
  try {
    if (!post || !post.scheduled_at) return false;
    if (hourInTz(date, tz) < MORNING_END_HOUR) return false;
    const pub = new Date(String(post.scheduled_at).replace(' ', 'T'));
    if (isNaN(pub)) return false;
    const now = date instanceof Date ? date : new Date(date);
    if (isNaN(now)) return false;
    return now.getTime() < pub.getTime();
  } catch (e) { return false; }
}

// (LOTE PUSH-REPESCA) La zona de ESTA push es la del NEGOCIO
// (HORA-DEL-NEGOCIO): el scheduler pasa tzOf = userTz del servidor
// (zonaDelNegocio: país del negocio primero, aparato de respaldo).
// settings.timezone queda solo como respaldo si no hay resolutor,
// espejo del patrón de weekly-pushes.js — nunca al revés.
function resolveTz(db, uid, o) {
  let tz = '';
  if (o && typeof o.tzOf === 'function') { try { tz = String(o.tzOf(uid) || ''); } catch (e) {} }
  if (!tz && db) {
    try { const s = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(uid); if (s && s.timezone) tz = String(s.timezone); } catch (e) {}
  }
  return tz || DEFAULT_TZ;
}

function pickTodayPost(posts, tz, now) {
  try {
    const hoy = dayKeyInTz(now, tz);
    if (!hoy) return null;
    const cands = (Array.isArray(posts) ? posts : []).filter((p) => {
      if (!p || p.status !== 'scheduled' || !p.scheduled_at) return false;
      // (LOTE CONSERJE-REVISION · 7/11) Un posteo rechazado en la
      // revisión de la noche NO se vuelve a ofrecer: el pick del cliente
      // lo re-aprobaría y el "no sale" del dueño quedaría en nada.
      // needs_review=1 NO se filtra: es el caso sin revisar, y ahí el
      // que decide es el cliente a las 9:00 (diseño del lote, ver STATUS).
      if ((p.approval || 'pending') === 'rejected') return false;
      const d = new Date(String(p.scheduled_at).replace(' ', 'T'));
      if (isNaN(d)) return false;
      return dayKeyInTz(d, tz) === hoy;
    });
    if (!cands.length) return null;
    cands.sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
    return cands[0];
  } catch (e) { return null; }
}

function morningText(lang, saleHour) {
  // (LOTE RITUAL-SIN-VELO · 9/11) La push ya no anuncia algo escondido
  // («ya está 👇» implicaba un paquete por abrir): muestra el posteo
  // con su foto adjunta y la hora de salida. La hora sale del
  // scheduled_at real del posteo (saleHourInTz); sin ella, el default
  // 19:00 / 7:00 PM. Textos de Valentino 9/11 ~09:04.
  const hora = String(saleHour || '').trim() || (lang === 'en' ? '7:00 PM' : '19:00');
  if (lang === 'en') return { title: 'Posty', body: `Today's post is ready — goes out at ${hora}` };
  return { title: 'Posty', body: `Hoy sale este — sale a las ${hora}` };
}

// Hora de salida del posteo en la zona de la cuenta, localizada
// (ES 24 h, EN 12 h) — mismo formato que server.js horaSalidaEnTz.
function saleHourInTz(iso, tz, lang) {
  try {
    const d = new Date(String(iso || '').replace(' ', 'T'));
    if (isNaN(d)) return '';
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-ES', {
      timeZone: tz || DEFAULT_TZ, hour: 'numeric', minute: '2-digit', hour12: lang === 'en',
    }).format(d);
  } catch (e) { return ''; }
}

// URL absoluta de la foto del posteo para el adjunto de la push rica.
// Misma guarda de base muerta que server.js absImageUrl (fix v405):
// dominio viejo o localhost caen al canónico. Sin base configurada,
// el canónico (una push necesita URL absoluta: la relativa no
// resuelve en APNs/FCM).
function postImageUrl(imagePath) {
  const p = String(imagePath || '');
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p.replace(/https?:\/\/(www\.)?(postahacetodo|postyhacetodo)\.com/i, 'https://postycommunitymanager.com');
  let base = String(process.env.IMAGE_BASE_URL || process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/+$/, '');
  if (/postahacetodo\.com/i.test(base) || /localhost|127\.0\.0\.1/i.test(base)) base = 'https://postycommunitymanager.com';
  return base + (p.startsWith('/') ? p : '/' + p);
}

// ¿Lleva foto la push de este posteo? Solo imagen o carrusel (la
// primera foto, que vive en image_path). El video no lleva adjunto
// (APNs no lo muestra como imagen) y sin image_path no hay nada.
function postImageForPush(post) {
  if (!post || !post.image_path) return null;
  const mt = String(post.media_type || '');
  if (mt && mt !== 'image' && mt !== 'carousel') return null;
  return postImageUrl(post.image_path);
}

function ensureMorningTable(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS morning_post_push (
      user_id INTEGER NOT NULL, day_key TEXT NOT NULL, post_id INTEGER NOT NULL,
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, day_key)
    )`);
  } catch (e) { /* tabla vieja sin permisos: el llamador lo registra */ }
}

async function sendMorningPostPush(db, opts) {
  const o = opts || {};
  const now = o.now ? (o.now instanceof Date ? o.now : new Date(o.now)) : new Date();
  const pushFn = o.pushFn || ((uid, payload) => require('./push').sendPush(uid, payload));
  const res = { checked: 0, sent: 0, skipped: 0, catchup: 0, errors: [] };
  if (!db) { res.errors.push('no_db'); return res; }
  try { ensureMorningTable(db); } catch (e) { res.errors.push('table:' + e.message); return res; }
  let userIds = [];
  try {
    userIds = db.prepare('SELECT DISTINCT user_id FROM push_subscriptions').all().map((r) => r.user_id);
  } catch (e) { res.errors.push('subs:' + e.message); return res; }
  for (const uid of userIds) {
    try {
      res.checked++;
      let lang = 'es', stopped = 0;
      try {
        const u = db.prepare('SELECT lang, COALESCE(publishing_stopped,0) AS stopped FROM users WHERE id = ?').get(uid);
        if (u) { if (u.lang === 'en') lang = 'en'; stopped = Number(u.stopped) || 0; }
      } catch (e) {}
      // (LOTE PUSH-REPESCA) La zona sale del resolutor del negocio
      // (opts.tzOf = userTz de HORA-DEL-NEGOCIO); settings.timezone
      // es solo el respaldo dentro de resolveTz.
      const tz = resolveTz(db, uid, o);
      // (LOTE PRUEBA-AVISO-DÍA-2-Y-3) El invitado NO publica: esta
      // push («sale a las 19:00», ritual) le prometería una salida
      // que no existe. Su aviso de los días 2 y 3 es el de la prueba
      // (trial-day-push.js, comprobante «ya está en tu semana»).
      // Lectura aparte y fail-open: si algo falla, no es invitado.
      let isGuest = 0;
      try { const g = db.prepare('SELECT COALESCE(is_guest,0) AS g FROM users WHERE id = ?').get(uid); if (g) isGuest = Number(g.g) || 0; } catch (e) {}
      if (isGuest) { res.skipped++; continue; }
      if (stopped) { res.skipped++; continue; }
      // (LOTE PUSH-REPESCA) Antes de las 9:00 de la cuenta no hay
      // nada que hacer (ni ventana ni repesca). Desde las 9:00 el
      // barrido trabaja: dentro de la ventana manda como siempre;
      // pasada la ventana, REPESCA — si el aviso no salió, manda en
      // cualquier barrido hasta la hora de publicación del posteo
      // (esa decisión se toma con el posteo en la mano, más abajo).
      if (hourInTz(now, tz) < MORNING_START_HOUR) { res.skipped++; continue; }
      const enVentana = inMorningWindow(now, tz);
      const dayKey = dayKeyInTz(now, tz);
      if (!dayKey) { res.skipped++; continue; }
      let already = null;
      try { already = db.prepare('SELECT 1 AS x FROM morning_post_push WHERE user_id = ? AND day_key = ?').get(uid, dayKey); } catch (e) {}
      if (already) { res.skipped++; continue; }
      // (LOTE RITUAL-1-OPCION · 6/11) Un posteo por día: si hoy no hay
      // nada programado, se genera el posteo del día ANTES de decidir
      // la push (ensureTodayPost es idempotente: si ya existe, no hace
      // nada; si la generación falla, se sigue con lo que haya — sin
      // posteo hoy, silencio, como siempre). Opcional: sin ensure, el
      // barrido anda igual que antes.
      if (typeof o.ensureTodayPost === 'function') {
        try { await o.ensureTodayPost(uid, tz, now); } catch (e) { console.error('[morning-post-push] ensure hoy:', e.message); }
      }
      let posts = [];
      try {
        // (LOTE RITUAL-SIN-VELO · 9/11) image_path + media_type: la
        // push rica adjunta la foto del posteo (postImageForPush).
        posts = db.prepare(`SELECT id, scheduled_at, status, image_path, media_type FROM posts WHERE user_id = ? AND status = 'scheduled' AND scheduled_at IS NOT NULL`).all(uid);
      } catch (e) { res.errors.push('posts:' + uid + ':' + e.message); continue; }
      const post = pickTodayPost(posts, tz, now);
      if (!post) { res.skipped++; continue; }
      // (LOTE PUSH-REPESCA) Fuera de la ventana, la repesca corre
      // solo hasta la hora de publicación del posteo: si esa hora
      // ya pasó, el aviso NO sale (y si el posteo ya se publicó, ya
      // no está 'scheduled' y ni siquiera llega hasta acá).
      const repesca = !enVentana;
      if (repesca && !inCatchUpWindow(now, tz, post)) { res.skipped++; continue; }
      // (LOTE PUSH-MANANA-VUELVE · 27/11) El envío, restaurado tal
      // cual era antes del corte del 22/11: payload con la hora
      // real de salida y la foto (si el posteo la lleva), pushFn, y
      // dedup marcado SOLO si el envío salió (sent > 0) — si el
      // transporte falla, el próximo barrido reintenta (dentro de
      // la ventana, o en repesca hasta la publicación).
      const t = morningText(lang, saleHourInTz(post.scheduled_at, tz, lang));
      const image = postImageForPush(post);
      // (LOTE PUSH-DESTINO-POSTEO · 27/11) Regla del dueño 23:44: las
      // push que son información de posteos llevan AL POSTEO — la de la
      // mañana aterriza en el detalle del posteo de hoy, no en el ritual.
      const payload = { title: t.title, body: t.body, url: '/#/app/post/' + post.id, data: { postId: String(post.id) } };
      if (image) payload.image = image;
      let r = null;
      try { r = await pushFn(uid, payload); }
      catch (e) { r = { ok: false, reason: 'throw:' + e.message }; }
      if (r && (r.ok || Number(r.sent) > 0)) {
        try {
          db.prepare('INSERT OR IGNORE INTO morning_post_push (user_id, day_key, post_id) VALUES (?, ?, ?)').run(uid, dayKey, post.id);
          res.sent++;
          if (repesca) res.catchup++;
        } catch (e) { res.errors.push('mark:' + e.message); }
      } else { res.skipped++; }
    } catch (e) { res.errors.push('user:' + uid + ':' + e.message); }
  }
  return res;
}

// (LOTE PUSH-REPESCA) ESTADO CONSULTABLE DE LA PUSH DE LA MAÑANA —
// la mitad que faltaba para verificar en un minuto lo que antes se
// infería: lo sirve GET /api/admin/push/morning (server.js).
// Por cada usuario del universo de la push (con suscripción push o
// con posteo programado para hoy; los invitados quedan fuera, como
// en el envío): si la push de hoy YA salió (enviada = la fila
// durable, con post_id y sent_at) o el motivo por el que no:
// · sin_suscripcion — tiene posteo hoy pero ningún dispositivo
//   registrado: no hay a dónde mandar.
// · publicacion_detenida — publishing_stopped: no va a publicar,
//   anunciar sería mentir.
// · sin_post_hoy — suscripto y activo, pero hoy no tiene posteo
//   programado: el silencio es correcto.
// · no_enviada — tiene posteo y suscripción y no hay fila: la
//   ventana pasó sin envío; en_repesca dice si la repesca todavía
//   corre (queda tiempo hasta la publicación) o si ya cerró.
// SOLO LECTURA: no manda, no marca, no genera posteos.
function morningPushStatus(db, opts) {
  const o = opts || {};
  const now = o.now ? (o.now instanceof Date ? o.now : new Date(o.now)) : new Date();
  const out = { ok: true, generated_at: now.toISOString(), count: 0, users: [] };
  if (!db) { out.ok = false; out.error = 'no_db'; return out; }
  try { ensureMorningTable(db); } catch (e) { out.ok = false; out.error = 'table:' + e.message; return out; }
  const subSet = new Set();
  try { db.prepare('SELECT DISTINCT user_id FROM push_subscriptions').all().forEach((r) => subSet.add(Number(r.user_id))); } catch (e) {}
  let userRows = [];
  try { userRows = db.prepare('SELECT id, COALESCE(publishing_stopped,0) AS stopped, COALESCE(is_guest,0) AS guest FROM users').all(); }
  catch (e) { out.ok = false; out.error = 'users:' + e.message; return out; }
  for (const u of userRows) {
    try {
      const uid = Number(u.id);
      if ((Number(u.guest) || 0) === 1) continue;
      const tz = resolveTz(db, uid, o);
      const dayKey = dayKeyInTz(now, tz);
      if (!dayKey) continue;
      let sentRow = null;
      try { sentRow = db.prepare('SELECT post_id, sent_at FROM morning_post_push WHERE user_id = ? AND day_key = ?').get(uid, dayKey); } catch (e) {}
      let posts = [];
      try { posts = db.prepare(`SELECT id, scheduled_at, status, image_path, media_type FROM posts WHERE user_id = ? AND status = 'scheduled' AND scheduled_at IS NOT NULL`).all(uid); } catch (e) {}
      const post = pickTodayPost(posts, tz, now);
      const hasSub = subSet.has(uid);
      if (!sentRow && !hasSub && !post) continue; // fuera del universo de hoy
      const entry = {
        user_id: uid, day_key: dayKey, tz,
        enviada: !!sentRow,
        post_id: sentRow ? Number(sentRow.post_id) : (post ? Number(post.id) : null),
        sent_at: sentRow ? String(sentRow.sent_at) : null,
        motivo: null, en_repesca: false,
      };
      if (!sentRow) {
        if (!hasSub) entry.motivo = 'sin_suscripcion';
        else if ((Number(u.stopped) || 0) === 1) entry.motivo = 'publicacion_detenida';
        else if (!post) entry.motivo = 'sin_post_hoy';
        else { entry.motivo = 'no_enviada'; entry.en_repesca = inCatchUpWindow(now, tz, post); }
      }
      out.users.push(entry);
    } catch (e) { /* un usuario roto no tumba el estado entero */ }
  }
  out.users.sort((a, b) => a.user_id - b.user_id);
  out.count = out.users.length;
  return out;
}

module.exports = {
  sendMorningPostPush, morningPushStatus, pickTodayPost, dayKeyInTz, hourInTz, inMorningWindow,
  inCatchUpWindow, resolveTz,
  morningText, saleHourInTz, postImageUrl, postImageForPush, ensureMorningTable,
  MORNING_START_HOUR, MORNING_END_HOUR,
};
