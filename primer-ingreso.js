'use strict';
// primer-ingreso.js — LOTE PRIMER-INGRESO-PERFECTO (v1514).
// Orden de Valentino (2026-12-03): «Tiene que funcionar perfecto eso» —
// el primer ingreso de un @ nuevo. El diagnóstico (recorrido verificado
// del 2026-12-03): la semana se genera en 1–2 min pero queda RETENIDA
// por el gate de revisión (needs_review=1, filtrada de /api/posts) hasta
// que pasa la cola de revisión (tick de 15 min del cron externo); la
// tarjeta «armando tu semana» prometía aparición por goteo (falso:
// aparece toda junta tras la aprobación), el refresco moría a los
// ~2 min y NADIE avisaba cuando la primera pieza se hacía visible.
//
// Este módulo es el núcleo de servidor del arreglo, en tres piezas:
//
// 1 · DESPIERTA DE REVISIÓN (tabla primer_ingreso_wake): cuando la
//     generación de la PRIMERA semana de una cuenta deja borradores en
//     revisión, la revisión se DISPARA en el acto (POST a
//     REVIEW_WAKE_URL, el receptor que despierta al revisor — el mismo
//     camino de aprobación de siempre por la API admin, sin esperar el
//     tick de 15 min) y queda registrada durable. El barrido de 1 min
//     (scheduler.js) reintenta con backoff y cierra la despierta cuando
//     la revisión ocurrió o a las 2 h (la cadencia de 15 min sigue
//     siendo el piso). Sin REVIEW_WAKE_URL configurada, la despierta
//     queda registrada y visible (GET /api/review-wake/status cuenta
//     las pendientes sin exponer datos) — nunca bloquea la generación.
//
// 2 · ESTADO VERAZ (estadoSemana): el estado real de la semana para
//     /api/week/ensure — 'generating' (se está armando), 'review'
//     (armada, en revisión final), 'ready' (ya hay piezas visibles) —
//     para que la tarjeta del cliente diga la verdad.
//
// 3 · AVISO DEL MOMENTO MÁGICO (tabla primera_semana_aviso, dedup
//     durable de UNA vez por cuenta): cuando la primera pieza de la
//     primera semana se hace visible, el aviso sale EN EL ACTO por el
//     canal que la cuenta tenga: push («Tu semana está lista») → email
//     equivalente → y si la cuenta solo dejó su @ (invitado sin email
//     ni push), DM de Instagram desde la cuenta de la casa a ese @
//     (enmienda del dueño 2026-12-03), una sola vez por posteo listo,
//     sin insistir: la cola primer_ingreso_dm registra el intento y su
//     resultado honesto (enviado / no_entregable con el motivo), visible
//     en GET /api/admin/primer-ingreso para que el operador lo vea.
//
// Todo fail-soft: ningún fallo de este módulo rompe generación,
// aprobación ni publicación. Las dependencias (push, email, DM, wake)
// son inyectables para las suites.
//
// (LOTE PRIMER-INGRESO-CABLEADO · v1517) La verificación en vivo de
// v1514 (corrida cronometrada 2026-12-03) expuso que el camino REAL
// de la puerta no travesa este módulo: la semana del invitado se
// IMPORTA desde trial_cache (importTrialWeek) sin pasar por
// generateWeekDrafts — sus piezas nacen visibles (el invitado nace
// con autopilot: sin gate de revisión, sin despierta posible) y el
// aviso dependía solo del barrido, cuyo escaneo (id ASC, LIMIT 50,
// avisadas o no) dejaba afuera justo a las cuentas nuevas. Este lote
// suma el gancho determinístico trasImportacionPrueba (server.js lo
// llama al cerrar cada importación con posteos), extrae la detección
// por-usuario para reusarla sin duplicar, y corrige el escaneo del
// barrido (solo sin-aviso, de la más nueva a la más vieja).

const DEFAULT_TZ = 'America/Argentina/Buenos_Aires';
const LEAD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const WAKE_VENTANA_MS = 2 * 60 * 60 * 1000; // a las 2 h la despierta se cierra: manda la cadencia normal
const WAKE_BACKOFF_MS = [0, 60 * 1000, 3 * 60 * 1000, 7 * 60 * 1000, 15 * 60 * 1000, 30 * 60 * 1000];
const AVISO_VENTANA_DIAS = 21; // el momento mágico es del ingreso: cuentas más viejas no reciben este aviso

function baseUrl() {
  return (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
}

function ensureTables(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS primer_ingreso_wake (
      user_id INTEGER PRIMARY KEY, week_key TEXT DEFAULT '',
      pedida_en INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0,
      ultimo_intento INTEGER DEFAULT 0, cerrada INTEGER NOT NULL DEFAULT 0,
      motivo_cierre TEXT DEFAULT '')`);
    db.exec(`CREATE TABLE IF NOT EXISTS primera_semana_aviso (
      user_id INTEGER PRIMARY KEY, post_id INTEGER, channel TEXT, sent_at INTEGER)`);
    db.exec(`CREATE TABLE IF NOT EXISTS primer_ingreso_dm (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, post_id INTEGER,
      ig TEXT NOT NULL, lang TEXT DEFAULT 'es', status TEXT NOT NULL DEFAULT 'pendiente',
      detalle TEXT DEFAULT '', creado_en INTEGER, enviado_en INTEGER,
      UNIQUE(user_id, post_id))`);
  } catch (e) { console.error('[primer-ingreso] tablas:', e.message); }
}

// Borradores retenidos por el gate de revisión (invisibles para el cliente).
function pendientesRevision(db, uid) {
  try {
    const r = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ?
      AND status IN ('draft','scheduled') AND COALESCE(needs_review,0) = 1`).get(uid);
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}

// Piezas ya visibles para el cliente (borrador o programado sin revisión).
function visibles(db, uid) {
  try {
    const r = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ?
      AND status IN ('draft','scheduled') AND COALESCE(needs_review,0) = 0
      AND COALESCE(image_path,'') != ''`).get(uid);
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}

function goldenCount(db, uid) {
  try {
    const r = db.prepare('SELECT COUNT(*) AS n FROM golden_examples WHERE user_id = ?').get(uid);
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}

function publicadosCount(db, uid) {
  try {
    const r = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status = 'published'`).get(uid);
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}

// ¿La cuenta está en su primera semana con rueditas? (mismo umbral que
// trainingWheelsActive: golden < objetivo y nada publicado todavía).
function esPrimeraSemana(db, uid, goldenTarget) {
  const target = Number(goldenTarget) > 0 ? Number(goldenTarget) : 5;
  if (goldenCount(db, uid) >= target) return false;
  if (publicadosCount(db, uid) > 0) return false;
  return true;
}

// ---------------------------------------------------------------------------
// 2 · ESTADO VERAZ DE LA SEMANA
// generating: el pipeline está corriendo (lo dice el llamador).
// review: la semana está armada pero TODAS sus piezas están retenidas
//         por la revisión final — el estado que antes se disfrazaba de
//         «armando» para siempre.
// ready: ya hay al menos una pieza visible.
// Sin estado (null): la semana no existe o no aplica — el cliente sigue
// con su comportamiento de siempre.
// ---------------------------------------------------------------------------
function estadoSemana(db, uid, opts) {
  const o = opts || {};
  const pending = pendientesRevision(db, uid);
  const vis = visibles(db, uid);
  let state = null;
  if (vis > 0) state = 'ready';
  else if (o.generating) state = 'generating';
  else if (pending > 0) state = 'review';
  return { state, pending, visible: vis };
}

// ---------------------------------------------------------------------------
// 1 · DESPIERTA DE REVISIÓN INMEDIATA
// ---------------------------------------------------------------------------
function registrarDespierta(db, uid, weekKey, opts) {
  const o = opts || {};
  const now = Number(o.now) || Date.now();
  ensureTables(db);
  if (!esPrimeraSemana(db, uid, o.goldenTarget)) return { ok: false, reason: 'no_primera_semana' };
  if (pendientesRevision(db, uid) === 0) return { ok: false, reason: 'sin_pendientes' };
  try {
    const prev = db.prepare('SELECT user_id, cerrada FROM primer_ingreso_wake WHERE user_id = ?').get(uid);
    if (prev && !prev.cerrada) return { ok: true, nueva: false };
    db.prepare(`INSERT INTO primer_ingreso_wake (user_id, week_key, pedida_en, intentos, ultimo_intento, cerrada, motivo_cierre)
      VALUES (?,?,?,0,0,0,'')
      ON CONFLICT(user_id) DO UPDATE SET week_key = excluded.week_key, pedida_en = excluded.pedida_en,
        intentos = 0, ultimo_intento = 0, cerrada = 0, motivo_cierre = ''`)
      .run(uid, String(weekKey || ''), now);
    return { ok: true, nueva: true };
  } catch (e) { console.error('[primer-ingreso] registrar despierta:', e.message); return { ok: false, reason: 'db' }; }
}

async function dispararDespierta(db, uid, deps) {
  const d = deps || {};
  const now = Number(d.now) || Date.now();
  const wakeUrl = d.wakeUrl !== undefined ? d.wakeUrl : (process.env.REVIEW_WAKE_URL || '');
  if (!wakeUrl) return { sent: false, reason: 'sin_url' };
  const fetchFn = d.fetchFn || fetch;
  let row = null;
  try { row = db.prepare('SELECT week_key FROM primer_ingreso_wake WHERE user_id = ?').get(uid); } catch (e) {}
  try {
    const res = await fetchFn(wakeUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'first_week_review', user_id: uid, week_key: (row && row.week_key) || '', pending: pendientesRevision(db, uid), at: now }),
    });
    try {
      db.prepare('UPDATE primer_ingreso_wake SET intentos = intentos + 1, ultimo_intento = ? WHERE user_id = ?').run(now, uid);
    } catch (e) {}
    return { sent: !!(res && (res.ok === undefined || res.ok)), reason: 'ok' };
  } catch (e) {
    try {
      db.prepare('UPDATE primer_ingreso_wake SET intentos = intentos + 1, ultimo_intento = ? WHERE user_id = ?').run(now, uid);
    } catch (e2) {}
    return { sent: false, reason: 'fetch: ' + String(e.message || e).slice(0, 120) };
  }
}

// Al terminar una generación: si la cuenta quedó con su primera semana
// en revisión, la revisión se dispara YA (y queda registrada).
async function trasGeneracion(db, uid, weekKey, deps) {
  const d = deps || {};
  try {
    const r = registrarDespierta(db, uid, weekKey, d);
    if (!r.ok) return r;
    const f = await dispararDespierta(db, uid, d);
    return { ok: true, registrada: true, nueva: !!r.nueva, disparo: f };
  } catch (e) { console.error('[primer-ingreso] trasGeneracion:', e.message); return { ok: false, reason: 'error' }; }
}

function cerrarDespierta(db, uid, motivo) {
  try {
    db.prepare('UPDATE primer_ingreso_wake SET cerrada = 1, motivo_cierre = ? WHERE user_id = ?').run(String(motivo || ''), uid);
  } catch (e) {}
}

async function barridoDespiertas(db, deps) {
  const d = deps || {};
  const now = Number(d.now) || Date.now();
  ensureTables(db);
  let rows = [];
  try { rows = db.prepare('SELECT * FROM primer_ingreso_wake WHERE cerrada = 0').all(); } catch (e) { return { revisadas: 0, disparos: 0, cerradas: 0 }; }
  let disparos = 0, cerradas = 0;
  for (const w of rows) {
    try {
      if (!esPrimeraSemana(db, w.user_id, d.goldenTarget) || pendientesRevision(db, w.user_id) === 0) {
        cerrarDespierta(db, w.user_id, 'revisada'); cerradas++; continue;
      }
      if (now - Number(w.pedida_en || now) > WAKE_VENTANA_MS) {
        cerrarDespierta(db, w.user_id, 'ventana'); cerradas++; continue;
      }
      const paso = WAKE_BACKOFF_MS[Math.min(Number(w.intentos) || 0, WAKE_BACKOFF_MS.length - 1)];
      const ultimo = Number(w.ultimo_intento) || 0;
      if (!ultimo || now - ultimo >= paso) {
        const f = await dispararDespierta(db, w.user_id, d);
        if (f.sent) disparos++;
      }
    } catch (e) { console.error('[primer-ingreso] barrido despierta', w.user_id, e.message); }
  }
  return { revisadas: rows.length, disparos, cerradas };
}

// Cuentas con despierta abierta (solo el conteo — endpoint público).
function despiertasPendientes(db) {
  ensureTables(db);
  try {
    const r = db.prepare('SELECT COUNT(*) AS n FROM primer_ingreso_wake WHERE cerrada = 0').get();
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}

// ---------------------------------------------------------------------------
// 3 · AVISO DEL MOMENTO MÁGICO
// ---------------------------------------------------------------------------
const TEXTOS = {
  es: {
    pushTitle: 'Tu semana está lista ✨',
    pushBody: 'Tu primer posteo ya se ve en tu inicio — entrá a mirarlo.',
    dm: (link) => `hola! tu semana de posteos ya está lista ✨ mirala acá: ${link}`,
  },
  en: {
    pushTitle: 'Your week is ready ✨',
    pushBody: 'Your first post is now on your home — come take a look.',
    dm: (link) => `hi! your week of posts is ready ✨ take a look: ${link}`,
  },
};
function textosDe(lang) { return lang === 'en' ? TEXTOS.en : TEXTOS.es; }

// El email real de la cuenta: el de users (registradas) o el que el
// invitado dejó en la prueba (trial_cache, por su @). '' si no hay.
function emailRealDe(db, u) {
  const propio = String((u && u.email) || '').trim().toLowerCase();
  if (propio && LEAD_EMAIL_RE.test(propio) && Number(u.is_guest || 0) !== 1) return propio;
  if (Number(u.is_guest || 0) === 1) {
    // El email de la fila invitada es un placeholder: el real, si lo
    // dejó, vive en trial_cache atado a su @.
    const ig = String(u.guest_ig || '').trim().toLowerCase().replace(/^@/, '');
    if (ig) {
      try {
        const rows = db.prepare('SELECT ig, email FROM trial_cache WHERE email IS NOT NULL AND email != \'\'').all();
        for (const r of rows) {
          if (String(r.ig || '').trim().toLowerCase().replace(/^@/, '') === ig) {
            const em = String(r.email || '').trim().toLowerCase();
            if (LEAD_EMAIL_RE.test(em)) return em;
          }
        }
      } catch (e) {}
    }
    return '';
  }
  return propio && LEAD_EMAIL_RE.test(propio) ? propio : '';
}

function linkDe(u, postId) {
  const base = baseUrl();
  if (Number(u.is_guest || 0) === 1) {
    const ig = String(u.guest_ig || '').trim().toLowerCase().replace(/^@/, '');
    if (ig) return `${base}/api/guest/resume?ig=${encodeURIComponent(ig)}`;
  }
  return `${base}/#/app/post/${postId}`;
}

// DM de la casa — implementación de producción: credenciales IG de la
// cuenta de la casa (12 ES / 138 EN, settings) y los fetchers de la
// bandeja. La resolución @ → id usa los participantes de las
// conversaciones que la casa ya tiene (Meta no ofrece búsqueda por
// @ para cuentas ajenas): si no se puede resolver o Meta rechaza el
// envío, el resultado lo dice con su motivo — jamás se finge envío.
async function sendHouseDmDefault(db, { ig, lang, link }) {
  const bandeja = require('./bandeja');
  const F = bandeja.defaultFetchers;
  const orden = lang === 'en' ? [138, 12] : [12, 138];
  let ultimoMotivo = 'casa_sin_ig';
  for (const hid of orden) {
    let s = null;
    try { s = db.prepare('SELECT ig_user_id, ig_access_token FROM settings WHERE user_id = ?').get(hid); } catch (e) {}
    if (!s || !s.ig_user_id || !s.ig_access_token) continue;
    const creds = { igUserId: s.ig_user_id, accessToken: s.ig_access_token };
    let target = '';
    try {
      const convs = await F.fetchConversations(creds);
      for (const cv of convs || []) {
        const p = (cv.participants || []).find((x) => String(x.username || '').toLowerCase().replace(/^@/, '') === ig);
        if (p && p.id) { target = String(p.id); break; }
      }
    } catch (e) { ultimoMotivo = 'conversaciones: ' + String(e.message || e).slice(0, 100); continue; }
    if (!target) { ultimoMotivo = 'sin_resolver'; continue; }
    try {
      const r = await F.sendDm(creds, target, textosDe(lang).dm(link));
      return { ok: true, id: (r && r.id) || '' };
    } catch (e) {
      return { ok: false, reason: 'meta: ' + String(e.message || e).slice(0, 140) };
    }
  }
  return { ok: false, reason: ultimoMotivo };
}

// Envía (o encola) el aviso de UNA cuenta cuya primera pieza ya es
// visible. Reclama la dedup ANTES de enviar; si ningún canal entrega,
// libera el reclamo para que el próximo tick reintente — salvo el DM
// no entregable, que es final (sin insistir) y queda registrado.
async function enviarAviso(db, u, post, deps) {
  const d = deps || {};
  const now = Number(d.now) || Date.now();
  const lang = u.lang === 'en' ? 'en' : 'es';
  const t = textosDe(lang);
  const link = linkDe(u, post.id);
  ensureTables(db);
  try {
    const claim = db.prepare('INSERT OR IGNORE INTO primera_semana_aviso (user_id, post_id, channel, sent_at) VALUES (?,?,?,?)')
      .run(u.id, post.id, 'pendiente', now);
    if (!claim.changes) return { sent: false, reason: 'ya_avisado' };
  } catch (e) { return { sent: false, reason: 'db' }; }
  const fijar = (channel) => { try { db.prepare('UPDATE primera_semana_aviso SET channel = ? WHERE user_id = ?').run(channel, u.id); } catch (e) {} };
  const liberar = () => { try { db.prepare('DELETE FROM primera_semana_aviso WHERE user_id = ?').run(u.id); } catch (e) {} };

  // Canal 1 · push (si tiene suscripción, sendPush lo confirma con ok).
  const sendPush = d.sendPush || ((uid, msg) => require('./push').sendPush(uid, msg));
  try {
    const r = await sendPush(u.id, { title: t.pushTitle, body: t.pushBody, url: '/#/app/inicio' });
    if (r && r.ok) { fijar('push'); return { sent: true, channel: 'push' }; }
  } catch (e) { /* sigue al próximo canal */ }

  // Canal 2 · email equivalente, en el acto.
  const email = emailRealDe(db, u);
  if (email) {
    const sendEmail = d.sendEmail || (({ user, base, link: l }) => require('./email').semanaListaEmail(user, base, l));
    try {
      const r = await sendEmail({ user: { email, lang }, base: baseUrl(), link });
      if (r && r.ok) { fijar('email'); return { sent: true, channel: 'email' }; }
    } catch (e) { /* sigue */ }
    liberar();
    return { sent: false, reason: 'email_fallo' };
  }

  // Canal 3 · solo dejó su @: DM de la casa (enmienda del dueño).
  const ig = String(u.guest_ig || '').trim().toLowerCase().replace(/^@/, '');
  if (Number(u.is_guest || 0) === 1 && ig) {
    try {
      db.prepare('INSERT OR IGNORE INTO primer_ingreso_dm (user_id, post_id, ig, lang, status, creado_en) VALUES (?,?,?,?,?,?)')
        .run(u.id, post.id, ig, lang, 'pendiente', now);
    } catch (e) {}
    const sendDm = d.sendHouseDm || (({ db: dbx, ig: i2, lang: l2, link: l3 }) => sendHouseDmDefault(dbx, { ig: i2, lang: l2, link: l3 }));
    let r = null;
    try { r = await sendDm({ db, ig, lang, link }); } catch (e) { r = { ok: false, reason: 'error: ' + String(e.message || e).slice(0, 120) }; }
    if (r && r.ok) {
      try {
        db.prepare("UPDATE primer_ingreso_dm SET status = 'enviado', enviado_en = ?, detalle = ? WHERE user_id = ? AND post_id = ?")
          .run(now, String((r && r.id) || ''), u.id, post.id);
      } catch (e) {}
      fijar('dm');
      return { sent: true, channel: 'dm' };
    }
    try {
      db.prepare("UPDATE primer_ingreso_dm SET status = 'no_entregable', detalle = ? WHERE user_id = ? AND post_id = ?")
        .run(String((r && r.reason) || 'sin_motivo').slice(0, 200), u.id, post.id);
    } catch (e) {}
    fijar('dm_no_entregable'); // final: no se reintenta ni se insiste
    return { sent: false, channel: 'dm_no_entregable', reason: (r && r.reason) || '' };
  }

  fijar('sin_canal'); // sin push, sin email y sin @: nada que reclamar de nuevo
  return { sent: false, reason: 'sin_canal' };
}

// Detección del momento mágico para UNA cuenta: si está en su primera
// semana, todavía sin aviso y con al menos una pieza visible, el aviso
// sale por su canal. La usan el barrido (abajo) y el gancho
// determinístico tras importar la semana de la prueba
// (trasImportacionPrueba) — un solo cuerpo, dos disparos.
async function detectarYAvisarUsuario(db, u, deps) {
  const d = deps || {};
  if (!u || !u.id) return { candidato: false, reason: 'sin_usuario' };
  try {
    if (!esPrimeraSemana(db, u.id, d.goldenTarget)) return { candidato: false, reason: 'no_primera_semana' };
    let ya = null;
    try { ya = db.prepare('SELECT 1 AS x FROM primera_semana_aviso WHERE user_id = ?').get(u.id); } catch (e) {}
    if (ya) return { candidato: false, reason: 'ya_avisado' };
    const post = db.prepare(`SELECT id FROM posts WHERE user_id = ? AND status IN ('draft','scheduled')
      AND COALESCE(needs_review,0) = 0 AND COALESCE(image_path,'') != '' ORDER BY id ASC LIMIT 1`).get(u.id);
    if (!post) return { candidato: false, reason: 'sin_visible' };
    const r = await enviarAviso(db, u, post, d);
    return { candidato: true, sent: !!r.sent, channel: r.channel || '', reason: r.reason || '' };
  } catch (e) { console.error('[primer-ingreso] aviso', u.id, e.message); return { candidato: false, reason: 'error' }; }
}

// Detector del momento mágico: cuentas recientes, en su primera semana,
// con al menos una pieza visible y todavía sin aviso.
// (LOTE PRIMER-INGRESO-CABLEADO) El escaneo viejo (ORDER BY id ASC
// LIMIT 50 sobre TODA la ventana, avisadas o no) procesaba primero las
// cuentas MÁS VIEJAS: con la ventana cargada de cuentas de prueba, las
// cuentas nuevas — las del momento mágico — quedaban fuera del corte y
// el barrido no las veía jamás (corrida en vivo 2026-12-03: el invitado
// de /prueba quedó visible y el barrido no registró ni un aviso). El
// escaneo ahora mira SOLO cuentas sin aviso (LEFT JOIN) y de la más
// nueva a la más vieja: el corte, si llega, cae sobre las viejas.
async function detectarYAvisar(db, deps) {
  const d = deps || {};
  ensureTables(db);
  let users = [];
  try {
    users = db.prepare(`SELECT u.id, u.email, u.lang, u.is_guest, u.guest_ig, u.created_at FROM users u
      LEFT JOIN primera_semana_aviso a ON a.user_id = u.id
      WHERE a.user_id IS NULL AND datetime(u.created_at) > datetime('now', ?) ORDER BY u.id DESC LIMIT 50`)
      .all('-' + AVISO_VENTANA_DIAS + ' days');
  } catch (e) { return { avisados: 0, candidatos: 0 }; }
  let avisados = 0, candidatos = 0;
  for (const u of users) {
    const r = await detectarYAvisarUsuario(db, u, d);
    if (r.candidato) { candidatos++; if (r.sent) avisados++; }
  }
  return { avisados, candidatos };
}

// (LOTE PRIMER-INGRESO-CABLEADO) Gancho determinístico del camino de
// la PUERTA: la semana de la prueba se IMPORTA a la cuenta (guest/start,
// guest/set-ig, registro, login y canjes magic — importTrialWeek) sin
// pasar por generateWeekDrafts, así que los ganchos de v1514
// (trasGeneracion) nunca se enteraban y el aviso de esa primera semana
// dependía solo del barrido de 1 min. Al cerrar una importación con
// posteos, server.js llama esta pasada PARA ESA cuenta en el acto: si
// alguna pieza quedó en revisión nace la despierta (el mismo
// trasGeneracion de siempre, sin duplicar lógica) y si la primera
// pieza ya es visible sale el aviso del momento mágico por su canal.
// Fail-soft, como todo el módulo: jamás frena la puerta.
async function trasImportacionPrueba(db, uid, deps) {
  const d = deps || {};
  try {
    ensureTables(db);
    let u = null;
    try { u = db.prepare('SELECT id, email, lang, is_guest, guest_ig, created_at FROM users WHERE id = ?').get(uid); } catch (e) {}
    if (!u) return { ok: false, reason: 'sin_usuario' };
    const out = { ok: true, despierta: null, aviso: null };
    if (pendientesRevision(db, uid) > 0) {
      try { out.despierta = await trasGeneracion(db, uid, 'prueba', d); }
      catch (e) { out.despierta = { ok: false, reason: 'error' }; }
    }
    out.aviso = await detectarYAvisarUsuario(db, u, d);
    return out;
  } catch (e) { console.error('[primer-ingreso] trasImportacionPrueba:', e.message); return { ok: false, reason: 'error' }; }
}

// DM que quedó 'pendiente' (el proceso murió entre encolar y enviar):
// UN intento más y estado final — sin insistir.
async function barridoDms(db, deps) {
  const d = deps || {};
  const now = Number(d.now) || Date.now();
  ensureTables(db);
  let rows = [];
  try { rows = db.prepare("SELECT * FROM primer_ingreso_dm WHERE status = 'pendiente' AND creado_en < ? LIMIT 10").all(now - 60 * 1000); } catch (e) { return { procesados: 0 }; }
  let procesados = 0;
  for (const row of rows) {
    try {
      let u = null;
      try { u = db.prepare('SELECT id, email, lang, is_guest, guest_ig FROM users WHERE id = ?').get(row.user_id); } catch (e) {}
      if (!u) { try { db.prepare("UPDATE primer_ingreso_dm SET status = 'no_entregable', detalle = 'sin_usuario' WHERE id = ?").run(row.id); } catch (e) {} procesados++; continue; }
      const link = linkDe(u, row.post_id);
      const sendDm = d.sendHouseDm || (({ db: dbx, ig, lang, link: l }) => sendHouseDmDefault(dbx, { ig, lang, link: l }));
      let r = null;
      try { r = await sendDm({ db, ig: row.ig, lang: row.lang, link }); } catch (e) { r = { ok: false, reason: 'error: ' + String(e.message || e).slice(0, 120) }; }
      if (r && r.ok) {
        try { db.prepare("UPDATE primer_ingreso_dm SET status = 'enviado', enviado_en = ?, detalle = ? WHERE id = ?").run(now, String(r.id || ''), row.id); } catch (e) {}
        try { db.prepare("UPDATE primera_semana_aviso SET channel = 'dm' WHERE user_id = ? AND channel = 'pendiente'").run(row.user_id); } catch (e) {}
      } else {
        try { db.prepare("UPDATE primer_ingreso_dm SET status = 'no_entregable', detalle = ? WHERE id = ?").run(String((r && r.reason) || 'sin_motivo').slice(0, 200), row.id); } catch (e) {}
        try { db.prepare("UPDATE primera_semana_aviso SET channel = 'dm_no_entregable' WHERE user_id = ? AND channel = 'pendiente'").run(row.user_id); } catch (e) {}
      }
      procesados++;
    } catch (e) { console.error('[primer-ingreso] barrido dm', row.id, e.message); }
  }
  return { procesados };
}

// El tick de 1 minuto del scheduler: despiertas + avisos + DM colgados.
async function tick(db, deps) {
  const out = { despiertas: null, avisos: null, dms: null };
  try { out.despiertas = await barridoDespiertas(db, deps); } catch (e) { console.error('[primer-ingreso] tick despiertas:', e.message); }
  try { out.avisos = await detectarYAvisar(db, deps); } catch (e) { console.error('[primer-ingreso] tick avisos:', e.message); }
  try { out.dms = await barridoDms(db, deps); } catch (e) { console.error('[primer-ingreso] tick dms:', e.message); }
  return out;
}

// Resumen para el operador (GET /api/admin/primer-ingreso).
function resumenAdmin(db) {
  ensureTables(db);
  const out = { wake_pendientes: 0, avisos: {}, dms: [] };
  try { out.wake_pendientes = despiertasPendientes(db); } catch (e) {}
  try {
    const rows = db.prepare('SELECT channel, COUNT(*) AS n FROM primera_semana_aviso GROUP BY channel').all();
    for (const r of rows) out.avisos[r.channel || '?'] = r.n;
  } catch (e) {}
  try {
    out.dms = db.prepare('SELECT id, user_id, post_id, ig, lang, status, detalle, creado_en, enviado_en FROM primer_ingreso_dm ORDER BY id DESC LIMIT 20').all();
  } catch (e) {}
  return out;
}

module.exports = {
  ensureTables, pendientesRevision, visibles, esPrimeraSemana, estadoSemana,
  registrarDespierta, dispararDespierta, trasGeneracion, barridoDespiertas,
  despiertasPendientes, emailRealDe, linkDe, textosDe, enviarAviso,
  detectarYAvisar, detectarYAvisarUsuario, trasImportacionPrueba,
  barridoDms, tick, resumenAdmin,
  WAKE_VENTANA_MS, AVISO_VENTANA_DIAS,
};
