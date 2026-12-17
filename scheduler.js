// Scheduler — revisa cada minuto los posts programados vencidos y los publica.
const cron = require('node-cron');
const path = require('path');
const fs = require('fs');
const { publishPost, publishVideo, publishStory, publishCarousel } = require('./instagram');
const approval = require('./approval');
const autopilot = require('./autopilot');
const publishGuard = require('./publish-guard');
const publishWatchdog = require('./publish-watchdog');
// 🛟 CONSOLA DE SOPORTE (lote consola-soporte, base v697): las alertas que
// abren casos solas corren junto al vigía (mismo barrido + pasada al boot).
const supportCases = require('./support-cases');
const pushOperador = require('./push-operador'); // (LOTE CONSERJE-PUSH-OPERADOR) barrido de avisos al operador, junto al de soporte
const conserjeRevision = require('./conserje-revision'); // (LOTE CONSERJE-REVISION, base v748) cierre de la noche 00:00
const { activationNudge } = require('./activation-nudge');
const { firstPublishNudge } = require('./first-publish-nudge');
const magiaMod = require('./magia-postpago'); // (2026-10-25 · MAGIA POST-PAGO) celebración del primer posteo pago + mes 30

// (v198-A) INSTRUMENTO post_failed: todo posteo que no sale queda registrado
// como EVENTO persistente en la tabla events (la misma que usa evTrack en
// server.js) con su causa real. La fila del posteo se reescribe o se borra
// con el tiempo (reintentos, regeneración de la semana); el evento queda:
// un fallo en un cliente real nunca más es inauditable. El instrumento
// jamás bloquea ni rompe la publicación.
function schedEvent(db, userId, name, props) {
  try {
    let p = '';
    try { p = JSON.stringify(props || {}).slice(0, 2000); } catch (e) {}
    db.prepare('INSERT INTO events (user_id, session_id, name, props) VALUES (?,?,?,?)')
      .run(userId || null, '', name, p);
  } catch (e) { /* el instrumento nunca frena nada */ }
  // 😕 Aviso al dueño (v283): un posteo que no salió también le llega por
  // push (toggle users.notify_failed + dedupe de 30 min en push.js).
  // Fire-and-forget: el aviso jamás frena ni rompe la publicación.
  if (name === 'post_failed' && userId) {
    // (LOTE PUSH-DESTINO-POSTEO · 27/11) El post_id viaja en props: la
    // push de falla aterriza en el posteo que disparó el aviso.
    try { require('./push').notifyPostFailed(userId, { postId: props && props.post_id }).catch(() => {}); } catch (e) { /* sin aviso, nunca un error */ }
    // (LOTE CONSERJE-PUSH-URGENTES) El mismo fracaso avisa al OPERADOR:
    // es una de las tres urgencias que zumban en su teléfono. Mismo
    // punto que la push al cliente; el dedup durable es por posteo
    // (clave fallo-<post_id>), así que publish_error y la denegación
    // de Meta — los dos emisores de este schedEvent — avisan una sola
    // vez por posteo y nunca dos caminos duplican.
    try { pushOperador.hookFallo(db, { user_id: userId, post_id: props && props.post_id }).catch(() => {}); } catch (e) { /* sin aviso, nunca un error */ }
  }
}

function publicImageUrl(imagePath, imageBaseUrl, reqHost) {
  const file = path.basename(imagePath);
  let base =
    imageBaseUrl ||
    process.env.IMAGE_BASE_URL ||
    (reqHost ? `https://${reqHost}` : '');
  // 2026-10-13: bases muertas — el dominio viejo (postahacetodo.com) ya no
  // responde y localhost no es alcanzable desde internet. Con cualquiera de
  // las dos, Instagram no puede descargar la imagen y la publicación falla
  // ("Only photo or video" / contenedor en ERROR). Caer al dominio canónico.
  if (!base || /postahacetodo\.com/i.test(base) || /localhost|127\.0\.0\.1/i.test(base)) {
    base = 'https://postycommunitymanager.com';
  }
  return `${base.replace(/\/$/, '')}/media/${file}`;
}

// 2026-10-13: pre-flight — antes de publicar, verificamos que la URL pública
// de la imagen responda 200 con contenido imagen/video. Si ni nosotros
// podemos bajarla, Instagram tampoco: no quemar el intento de publicación.
async function checkPublicMedia(url) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 15000);
  try {
    let resp = await fetch(url, { method: 'HEAD', signal: ctl.signal });
    if (resp.status === 405 || resp.status === 501) {
      resp = await fetch(url, { method: 'GET', signal: ctl.signal });
      try { if (resp.body) await resp.body.cancel(); } catch (e) {}
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    return resp.ok && (!ct || ct.startsWith('image/') || ct.startsWith('video/'));
  } catch (e) {
    return false;
  } finally {
    clearTimeout(to);
  }
}

function getSettings(db, userId) {
  return db.prepare('SELECT * FROM settings WHERE user_id = ?').get(userId);
}

// (PUERTA-COLA-CAPTION · M361, mejora continua 14/12) PUERTA FINAL DE
// CAPTION antes de publicar, en el unico punto por el que pasan TODAS
// las rutas (cola del scheduler, manual publish-now, chat, carril rapido,
// operador, dogfood de la casa): el caption se re-consulta contra
// captionPasses/captionPassesEn (+ hashtagsPass) con el contexto de la
// cuenta. Rechazado = NO se publica: la fila vuelve a borrador con
// needs_review=1 y el motivo en error, y queda el evento
// schedule_lint_failed con el id (listado por id, como pide M361).
// Fixtures: 881 (salio rechazado el 11/12), 888 (programado rechazado
// el 12/12), 893 (programado rechazado el 13/12) — los tres en cuentas
// de la casa que el lint al programar eximia por fundador. Stories no
// se miden con la vara de posteo. source='trial' conserva la politica
// de correctivo-1 (se registra, no se retiene, salvo idioma). Ante un
// error interno del chequeo se sigue como antes (fail-open, igual que
// integridad): la puerta frena ante el rechazo probado, no ante su
// propio fallo.
function captionGateBeforePublish(db, post) {
  try {
    const fila = db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
    if (!fila) return null;
    if (String(fila.media_type || '') === 'story') return null;
    const caption = String(fila.caption || '');
    if (!caption.trim()) return null;
    const gen = require('./generator');
    let dna = null;
    try { dna = require('./client-digest').getDigest(db, fila.user_id); } catch (e) {}
    let lang = 'es';
    if (dna && (dna.post_lang === 'en' || dna.post_lang === 'es')) lang = dna.post_lang;
    else {
      try {
        const u = db.prepare('SELECT lang FROM users WHERE id = ?').get(fila.user_id);
        if (u && u.lang === 'en') lang = 'en';
      } catch (e) {}
    }
    let prof = {};
    try { prof = db.prepare('SELECT business_name, ig_username, category FROM profiles WHERE user_id = ?').get(fila.user_id) || {}; } catch (e) {}
    let prevCaptions = [];
    try {
      prevCaptions = db.prepare(`SELECT caption FROM posts WHERE user_id = ? AND id != ? AND COALESCE(caption, '') != ''
        AND status IN ('draft', 'scheduled') AND COALESCE(week_key, '') = COALESCE(?, '')
        ORDER BY id DESC LIMIT 12`).all(fila.user_id, fila.id, fila.week_key || '').map((r) => r.caption);
    } catch (e) {}
    const gateFn = lang === 'en' ? gen.captionPassesEn : gen.captionPasses;
    const chk = gateFn(caption, { business: prof.business_name || '', dna, ig_username: prof.ig_username || '', prevCaptions, lang });
    let failReason = '';
    let langFail = false;
    if (chk && !chk.ok) { failReason = String(chk.reason || 'caption no pasa el gate'); langFail = !!chk.langFail; }
    if (!failReason && typeof gen.hashtagsPass === 'function' && String(fila.hashtags || '').trim()) {
      try {
        const hp = gen.hashtagsPass(fila.hashtags, { business: prof.business_name || '', category: prof.category || '', caption });
        if (hp && !hp.ok) failReason = String(hp.reason || 'hashtags no pasan el gate');
      } catch (e) {}
    }
    if (!failReason) return null;
    if (String(fila.source || '') === 'trial' && !langFail) {
      schedEvent(db, fila.user_id, 'schedule_lint_failed', { post_id: fila.id, reason: failReason.slice(0, 300), trial_sin_retencion: 1, puerta: 'publish' });
      console.log(`[caption-gate] post ${fila.id} (user ${fila.user_id}): NO pasa la puerta pero es de la PRUEBA: se registra y sigue. Motivo: ${failReason}`);
      return null;
    }
    db.prepare(`UPDATE posts SET status = 'draft', scheduled_at = NULL, needs_review = 1, error = ? WHERE id = ?`)
      .run('caption_gate: ' + failReason.slice(0, 300), fila.id);
    schedEvent(db, fila.user_id, 'schedule_lint_failed', { post_id: fila.id, reason: failReason.slice(0, 300), puerta: 'publish' });
    console.log(`[caption-gate] post ${fila.id} (user ${fila.user_id}): NO se publica, caption rechazado por la puerta. Motivo: ${failReason}`);
    return { blocked: 'caption_gate', motivo: failReason, post_id: fila.id };
  } catch (e) { console.error('[caption-gate] chequeo previo:', e && e.message); return null; }
}

async function publishSinglePost(db, post, opts = {}) {
  // (PUSH-PUBLICADO-DIARIO · 5/11) Idempotencia durable: si la fila ya
  // está 'published', este posteo ya salió y ya se avisó — no se vuelve
  // a publicar ni a avisar. Todos los llamadores (scheduler, publish-now,
  // chat, dogfood) dejan la fila en 'publishing' antes de llamar, así
  // que el guarda solo frena una segunda llamada sobre un posteo ya
  // publicado. Si la fila no existe (dobles sin DB), se sigue como antes.
  try {
    const fresh = db.prepare('SELECT status, ig_permalink FROM posts WHERE id = ?').get(post.id);
    if (fresh && fresh.status === 'published') {
      return { ok: true, already_published: true, permalink: post.ig_permalink || fresh.ig_permalink || '' };
    }
  } catch (e) { /* sin fila: seguir como antes */ }
  // 🛡️ INTEGRIDAD PRE-PUBLICACIÓN (LOTE INTEGRIDAD-PRE-PUBLICACIÓN ·
  // orden permanente de Valentino 15/11: «No puede volver a suceder
  // esto»): antes de que el posteo salga — por CUALQUIER camino que
  // desemboque acá, incluida la cuenta propia (opts.house: el caso 658
  // fue en la cuenta de la casa) — se verifica que NO sea duplicado de
  // una pieza ya publicada de la misma cuenta y que su puntero a
  // Instagram, si trae uno, esté vivo y sea suyo. Si contradice: la
  // fila queda 'paused' con el motivo honesto, se abre el caso en el
  // conserje y NO se publica. El chequeo es fail-open ante error
  // propio (integridad-prepublicacion.js): solo frena ante las dos
  // contradicciones probadas.
  try {
    const integridad = require('./integridad-prepublicacion');
    const filaFresca = db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
    if (filaFresca) {
      const v = integridad.chequeoIntegridad(db, filaFresca);
      if (!v.ok) {
        integridad.frenarPosteo(db, filaFresca, v);
        console.log(`[posta] publishSinglePost frenado por integridad: ${v.motivo} (user ${post.user_id}, post ${post.id})`);
        return { blocked: 'integridad', motivo: v.motivo };
      }
    }
  } catch (e) { console.error('[integridad] chequeo previo:', e && e.message); }
  // (PUERTA-COLA-CAPTION · M361) Puerta de caption: ningun camino
  // publica un texto que captionPasses rechaza, incluida la casa.
  const captionGate = captionGateBeforePublish(db, post);
  if (captionGate) return captionGate;
  // (FUNDAMENTO-NACIMIENTO · M371) Puerta de nacimiento: el PRIMER
  // posteo no sale antes de 1 h del alta ni desde fundamento vacío,
  // por ningún camino (cola, manual, chat, express, wow) y también
  // la story que lo anticipa (id 914 salió antes que su posteo 913).
  // Con un publicado encima no aplica. Fail-open ante error propio.
  try {
    const fn = require('./fundamento-nacimiento');
    const est = fn.estadoNacimiento(db, post.user_id, Date.now());
    if (est.freno) {
      db.prepare(`UPDATE posts SET status = 'draft', scheduled_at = NULL, needs_review = 1, error = ? WHERE id = ?`)
        .run('fundamento_nacimiento: ' + est.freno.motivo.slice(0, 300), post.id);
      schedEvent(db, post.user_id, 'fundamento_nacimiento_freno', { post_id: post.id, codigo: est.freno.codigo, clase: est.clase });
      console.log(`[fundamento-nacimiento] post ${post.id} (user ${post.user_id}) retenido: ${est.freno.codigo}`);
      return { blocked: 'fundamento_nacimiento', motivo: est.freno.motivo, post_id: post.id };
    }
  } catch (e) { console.error('[fundamento-nacimiento] chequeo previo:', e && e.message); }
  // Red de seguridad FINAL: ningún camino (endpoint, chat, scheduler, links de
  // aprobación) puede publicar si la prueba del usuario venció. El posteo se
  // pausa con mensaje amable en vez de publicarse gratis. Excepción: dogfood
  // (Posty publicando en su propia cuenta, con aprobación explícita del dueño).
  if (!opts.house) {
  try {
    const u = db.prepare('SELECT plan_status, trial_ends_at, trial_extended_until, created_at, trial_started_at FROM users WHERE id = ?').get(post.user_id);
    if (u && u.plan_status === 'trial' && trialExpiryEffectiveEnd(u, Date.now()) <= Date.now()) {
      db.prepare(`UPDATE posts SET status = 'paused', error = ? WHERE id = ?`)
        .run('Se terminó tu prueba gratis 😢 Elegí tu plan y seguimos publicando juntos.', post.id);
      console.log(`[posta] publishSinglePost bloqueado: trial vencido (user ${post.user_id}, post ${post.id})`);
      return { blocked: 'trial_expired' };
    }
  } catch (e) { /* ante la duda, seguir como antes */ }
  }
  // INVARIANTE: ningún posteo sale sin imagen, nunca solo palabras.
  // Si no tiene imagen válida, se pausa con mensaje claro (no silencioso).
  try {
    const { assertPublishable } = require('./image-fallback');
    const mediaDir = process.env.MEDIA_DIR || path.join(__dirname, 'data', 'media');
    const chk = assertPublishable(post, mediaDir);
    if (!chk.ok) {
      db.prepare(`UPDATE posts SET status = 'paused', error = ? WHERE id = ?`).run(chk.message, post.id);
      console.log(`[posta] publishSinglePost bloqueado: sin imagen (user ${post.user_id}, post ${post.id})`);
      return { blocked: 'no_image' };
    }
  } catch (e) { /* ante la duda, seguir como antes */ }
  const settings = getSettings(db, post.user_id) || {};
  const demoMode = settings.demo_mode !== 0;
  // 🛡️ publish-guard (2026-10-22, portado a v353): antes de quemar un
  // intento real — (a) una aprobación DENEGADA es una decisión: un posteo
  // vetado no se publica jamás, ni siquiera por un link de aprobación
  // viejo que se ejecute después del veto; (b) presupuesto de la ventana
  // móvil de 24 h (PUBLISH_DAILY_CAP, default 10): sin margen, el posteo
  // se reprograma solo (no se intenta). La cuenta de la casa (dogfood)
  // registra ledger pero no se frena acá: sus tandas las opera el equipo
  // con aprobación explícita.
  if (!demoMode) {
    try {
      publishGuard.ensureSchema(db);
      const fresh = db.prepare('SELECT approval FROM posts WHERE id = ?').get(post.id);
      if (fresh && fresh.approval === 'rejected') {
        publishGuard.denyPost(db, post, 'client_rejected', 'aprobación denegada por el cliente');
        console.log(`[posta] publishSinglePost bloqueado: post ${post.id} vetado por el cliente (decisión registrada)`);
        return { blocked: 'denied_decision' };
      }
      if (!opts.house) {
        const pf = publishGuard.preflight(db, post);
        if (!pf.ok) {
          const d = publishGuard.deferPost(db, post, { reason: `presupuesto 24h agotado (${pf.used}/${pf.cap})` });
          console.log(`[posta] Post #${post.id} reprogramado por presupuesto IG 24h → ${d.nextAt}`);
          return { deferred: true, nextAt: d.nextAt };
        }
      }
      publishGuard.record(db, {
        userId: post.user_id, postId: post.id, kind: publishGuard.kindOf(post),
        status: 'attempted', detail: opts.house ? 'house' : '',
      });
      post.__guardAttempt = true;
    } catch (e) { console.error('[publish-guard]', e.message); }
  }
  // (LOTE PROGRAMADO-PUBLICABLE · 16/12 «No puede pasar nunca mas»)
  // Sin conexión sana NO se quema el intento ni se falla en silencio:
  // el posteo queda programado/retenido con la causa, aviso previo al
  // cliente y al operador, y al reconectar sale solo
  // (publicable.republicarAlConectar). Caso Marian 165: falló 19:15
  // sin que nadie supiera que la conexión estaba caída.
  if (!demoMode) {
    try {
      const pub = require('./publicable');
      const cx = pub.conexionSana(db, post.user_id);
      if (!cx.sana) {
        db.prepare(`UPDATE posts SET status = 'scheduled', error = ? WHERE id = ?`)
          .run('conexion: ' + cx.motivo, post.id);
        schedEvent(db, post.user_id, 'post_retenido_conexion', { post_id: post.id, motivo: cx.motivo });
        await pub.avisarConexion(db, post, { motivo: cx.motivo, origen: 'hora_de_salida' });
        console.log(`[publicable] Post #${post.id} retenido: conexión no sana (${cx.motivo}), aviso previo enviado`);
        return { blocked: 'conexion', motivo: cx.motivo, post_id: post.id };
      }
    } catch (e) { console.error('[publicable] chequeo conexión:', e && e.message); }
  }
  let publishWasDemo = demoMode;
  db.prepare(`UPDATE posts SET status = 'publishing', error = '' WHERE id = ?`).run(post.id);
  try {
    const mediaUrl = publicImageUrl(post.image_path, settings.image_base_url);
    const caption = [post.caption, post.hashtags].filter(Boolean).join('\n\n');
    const creds = { igUserId: settings.ig_user_id, accessToken: settings.ig_access_token };
    const isStory = post.media_type === 'story';
    const isCarousel = post.media_type === 'carousel';
    let carouselUrls = [];
    if (isCarousel) {
      try { carouselUrls = JSON.parse(post.carousel_paths || '[]'); } catch (e) { carouselUrls = []; }
      if (!Array.isArray(carouselUrls) || !carouselUrls.length) carouselUrls = [post.image_path];
      carouselUrls = carouselUrls.filter(Boolean).map(p => publicImageUrl(p, settings.image_base_url));
    }
    // 2026-10-13: pre-flight de URL pública (solo publicación real, no demo).
    // Si la imagen no se puede descargar desde internet, fallar acá con el
    // motivo real en vez de dejar que Instagram rechace el contenedor.
    if (!demoMode) {
      const urlsToCheck = isCarousel ? carouselUrls : [mediaUrl];
      for (const u of urlsToCheck) {
        const reachable = await checkPublicMedia(u);
        if (!reachable) {
          throw new Error('La imagen de este posteo no está accesible en internet — Instagram no la pudo descargar.');
        }
      }
    }
    const result =
      post.media_type === 'video'
        ? await publishVideo({ videoUrl: mediaUrl, caption, coverUrl: post.cover_path ? publicImageUrl(post.cover_path, settings.image_base_url) : '' }, creds, demoMode)
        : isStory
          ? await publishStory({ imageUrl: mediaUrl }, creds, demoMode)
          : isCarousel
            ? await publishCarousel({ imageUrls: carouselUrls, caption }, creds, demoMode)
            : await publishPost({ imageUrl: mediaUrl, caption }, creds, demoMode);
    db.prepare(
      `UPDATE posts SET status = 'published', ig_permalink = ?, ig_media_id = ?, published_at = datetime('now') WHERE id = ?`
    ).run(result.permalink || '', result.mediaId || '', post.id);
    // (TikTok semanal, Lote 7) El mismo video semanal sale en TikTok SOLO con
    // opt-in + conexión + auditoría (TIKTOK_AUDITED=1). Best-effort: un fallo
    // jamás cambia el estado del posteo de Instagram ni tira el scheduler.
    // Solo videos: la API de publicación de TikTok es video.
    try {
      if (!result.demo && !opts.house && post.media_type === 'video') {
        await require('./tiktok-semanal').publishWeeklyBestEffort(db, {
          userId: post.user_id, postId: post.id,
          videoUrl: mediaUrl,
          title: (post.caption || '').split('\n')[0] || 'Posteo de mi negocio',
        });
      }
    } catch (e) { /* TikTok nunca bloquea una publicación lograda */ }
    // (GAMIFICACIÓN v459) Semana publicada: cuando la semana de este posteo
    // ya no tiene nada pendiente de publicar, cuenta UNA semana (ref por
    // semana, no por pieza). Solo publicación real: nunca demo ni house.
    try {
      if (!result.demo && !opts.house) {
        const wk = post.week_key || (function () { try { const d = new Date(post.scheduled_at || post.published_at || Date.now()); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); } catch (e) { return ''; } })();
        if (wk) {
          const pend = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status IN ('scheduled','publishing') AND (week_key = ? OR (week_key IS NULL AND date(scheduled_at) BETWEEN date(?) AND date(?, '+6 days')))`) .get(post.user_id, wk, wk, wk);
          if (pend && pend.n === 0) {
            const ya = db.prepare(`SELECT 1 FROM oficina_nivel_eventos WHERE user_id = ? AND poder = 'posty' AND evento = 'semana_publicada' AND registro_ref = ?`).get(post.user_id, 'semana-publicada:' + wk);
            if (!ya) require('./niveles').registrarEvento(db, post.user_id, { poder: 'posty', evento: 'semana_publicada', hecho: 'Semana publicada completa en Instagram', registro_ref: 'semana-publicada:' + wk }, {});
          }
        }
      }
    } catch (e) { /* el nivel nunca bloquea una publicación lograda */ }
    // R5 (8/11): sin premios ni badge: la subida de nivel se festeja en
    // el chat (chatAvatarLevel, desde /api/avatar-level, una vez por
    // nivel). Acá no se dispara ninguna push de nivel.
    // Ledger: la publicación real queda asentada (fuente del presupuesto).
    if (post.__guardAttempt) {
      try {
        publishGuard.record(db, {
          userId: post.user_id, postId: post.id, kind: publishGuard.kindOf(post),
          status: 'published', detail: result.mediaId || '',
        });
      } catch (e) { /* el ledger nunca bloquea una publicación lograda */ }
    }
    // Historia gemela (2026-10-17; FIX v231 2026-10-18): cada posteo de
    // feed publicado sale también como historia el mismo día (+3 h), sin
    // trabajo del cliente. La gemela lleva UN SOLO gancho corto (el
    // titular del posteo, en banda, nunca el caption) y SOLO si la fuente
    // pasa el lint vigente: createTwinStory chequea y, si omite, lo deja
    // registrado en events (twin_story_omitted) con el motivo. Queda
    // marcada source='twin'. Tope: 2 gemelas por día por usuario.
    try {
      if (!isStory && !demoMode && (post.media_type === 'image' || post.media_type === 'carousel')) {
        const twinsToday = db.prepare(
          `SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND source = 'twin' AND date(created_at) = date('now')`
        ).get(post.user_id).c;
        if (twinsToday < 2) {
          const deps = proStoryDeps(db);
          const abs = post.image_path && post.image_path.startsWith('/media/')
            ? path.join(PRO_MEDIA_DIR, path.basename(post.image_path)) : null;
          const r = require('./stories').createTwinStory({
            db, post, brand: deps.getBrand(post.user_id), mediaDir: deps.mediaDir,
            postImageAbs: abs && fs.existsSync(abs) ? abs : null,
            scheduleAt: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
          });
          if (r && r.status === 'created' && r.id) {
            db.prepare(`UPDATE posts SET source = 'twin' WHERE id = ?`).run(r.id);
          } else if (r && r.status === 'omitted') {
            console.error(`[twin-story] omitida post=${post.id}: ${r.reason}`);
          }
        }
      }
    } catch (e) { console.error('[twin-story]', e.message); }
    // "Posty te avisa": la primera publicación del usuario marca el inicio de
    // su primera semana (durante esos 7 días los posteos requieren aprobación
    // explícita). Vale para cualquier vía de publicación (scheduler o "ahora").
    try {
      db.prepare(`UPDATE users SET first_post_at = datetime('now') WHERE id = ? AND (first_post_at IS NULL OR first_post_at = '')`).run(post.user_id);
    } catch (e) { /* no bloquea */ }
    // Funnel: primera publicación del usuario
    try {
      const n = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status = 'published'`).get(post.user_id).n;
      if (n <= 1) db.prepare(`INSERT INTO funnel_events (user_id, event) VALUES (?, 'first_published')`).run(post.user_id);
    } catch (e) { /* el tracking nunca bloquea */ }
    // La racha se alimenta con cada publicación (regla 72h)
    try { require('./streaks').feedStreak(db, post.user_id); } catch (e) {}
    // Loop inteligente fase 1: si salió sin que el cliente lo tocara, cuenta como aprobado.
    // No pisa una señal manual previa (ej: 👎 marcado antes de publicarse).
    try {
      const has = db.prepare('SELECT id FROM post_signals WHERE user_id = ? AND post_id = ?').get(post.user_id, post.id);
      if (!has) {
        const prof = db.prepare('SELECT category FROM profiles WHERE user_id = ?').get(post.user_id) || {};
        const d = new Date(post.scheduled_at || post.published_at || Date.now());
        d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        const wk = d.toISOString().slice(0, 10);
        db.prepare(
          `INSERT INTO post_signals (user_id, post_id, hashtags, scheduled_for, rubro, client_signal, week_key, auto_signal)
           VALUES (?,?,?,?,?, 'approved', ?, 1)`
        ).run(post.user_id, post.id, post.hashtags || '', post.scheduled_at || '', prof.category || '', wk);
      }
    } catch (e) { console.error('[posta] signal auto:', e.message); }
    console.log(`[posta] Post #${post.id} publicado${result.demo ? ' (demo)' : ''}`);
    if (!result.demo && !require('./publicable').celebracionPermitida(result, post)) {
      schedEvent(db, post.user_id, 'published_sin_permalink', { post_id: post.id, media_type: post.media_type || '', media_id: result.mediaId || '' });
      console.log(`[publicable] Post #${post.id} publicado SIN permalink verificado: sin celebración (caso story 914)`);
    }
    // (MAGIA POST-PAGO · ítem 2) Primer posteo de la semana paga: se
    // celebra UNA sola vez por cuenta, por un solo canal (push si lo
    // habilitó, si no mensaje en el chat). La marca durable va ANTES
    // de avisar (adentro de celebrateFirstPaidPost). No toca el
    // autopiloto ni el aviso «ya salió» existente.
    try {
      if (require('./publicable').celebracionPermitida(result, post)) magiaMod.celebrateFirstPaidPost(db, { ...post, ig_permalink: result.permalink || post.ig_permalink || '' });
    } catch (e) { console.error('[magia-postpago] celebración:', e.message); }
    // Aviso "ya salió" (EMAIL): solo cuando importa — primer posteo (hito) o publicación
    // automática (el usuario no respondió al aviso de aprobación). Si lo aprobó
    // él hace 3 horas, ya lo sabe: no molestar. (respeta opt-out, no en demo)
    // El primer posteo se celebra como un hito en email y push.
    // El gate del email NO cambia en este lote.
    let isFirstPost = false;
    try {
      const c = db.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status = 'published'").get(post.user_id);
      isFirstPost = (c && c.n <= 1);
    } catch (e) {}
    const wasAuto = post.approval !== 'approved'; // 'pending'→auto o 'auto' ya marcado
    // (HISTORIA-ES-HISTORIA, 1/12) El email «ya salió» es del POSTEO
    // (su cuerpo es el permalink, y una historia no tiene): una historia
    // publicada NO dispara el email de posteo — su aviso es la push de
    // historia de más abajo.
    const notifyPublished = (isFirstPost || wasAuto) && !result.demo && !isStory && require('./publicable').celebracionPermitida(result, post);
    // (PUSH-PUBLICADO-DIARIO · 5/11, Valentino: la push llega CADA DÍA
    // cuando sale el posteo, para verlo primero.) La push ya NO comparte
    // el gate del email: sale en cada publicación real.
    const notifyPushPublished = require('./publicable').celebracionPermitida(result, post);
    try {
      if (notifyPublished) {
        const u = db.prepare('SELECT email, name, lang, COALESCE(email_opt_out,0) AS oo FROM users WHERE id = ?').get(post.user_id);
        if (u && u.email && !u.oo) {
          const { publishedEmail } = require('./email');
          const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
          // Referido en el pico de dopamina: bloque discreto SOLO si le falta
          // (<2 referidos activos; activo = referred_by con plan_status 'active').
          let referralLink = '';
          try {
            const rc = db.prepare('SELECT referral_code FROM users WHERE id = ?').get(post.user_id);
            const rr = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND plan_status = 'active'`).get(post.user_id);
            if (rc && rc.referral_code && (rr ? rr.n : 0) < 2) referralLink = `${base}/?ref=${rc.referral_code}`;
          } catch (e) { console.error('[email ya-salió] ref:', e.message); }
          await publishedEmail(u, post, base, result.permalink || '', isFirstPost, referralLink);
        }
      }
    } catch (e) { console.error('[email ya-salió]', e.message); }
    // Push "¡tu posteo ya salió!": CADA DÍA, en cada publicación real
    // (antes: solo primer posteo o automática).
    // (LOTE PUSH-DESTINO · 22/11) El toque abre EL posteo
    // (#/app/post/<id>): su detalle trae la píldora «Ver en Instagram»
    // con el permalink — el posteo anunciado, en un toque, en web y en
    // nativo. Antes abría la semana y había que buscarlo; y abrir el
    // permalink directo sigue sin andar en la app nativa (pzNativeRoute
    // solo acepta rutas #/app/...), por eso el destino es el detalle.
    try {
      if (notifyPushPublished) {
        const { sendPush } = require('./push');
        const uu = db.prepare('SELECT COALESCE(email_opt_out,0) AS oo, lang FROM users WHERE id = ?').get(post.user_id);
        if (!uu || !uu.oo) {
          const enP = uu && uu.lang === 'en';
          // (LOTE PUSH-HUMANA · regla del dueño 27/11 22:04) Si a este
          // cliente se le avisó una falla (evento post_failed_push de
          // push.js) y todavía no se cerró, ESTA publicación es la
          // resolución: la push sale conectada con aquella falla
          // («Ya salió ✓ — el posteo que se había trabado…»), no el
          // «ya salió» suelto que el cliente no podía unir con la
          // falla. El cierre se marca con el evento
          // post_recovered_push al intentarla, haya o no suscripción,
          // para que el próximo posteo normal no herede el texto.
          let cierre = false;
          try {
            const f = db.prepare("SELECT id, props FROM events WHERE user_id = ? AND name = 'post_failed_push' AND created_at >= datetime('now', '-24 hours') ORDER BY id DESC LIMIT 1").get(post.user_id);
            if (f) {
              const c = db.prepare("SELECT id FROM events WHERE user_id = ? AND name = 'post_recovered_push' AND id > ? LIMIT 1").get(post.user_id, f.id);
              // (HISTORIA-ES-HISTORIA, 1/12) El cierre solo conecta con
              // una falla de la MISMA familia: una historia no cierra la
              // falla de un posteo ni al revés. Los eventos viejos sin
              // kind cuentan como familia posteo.
              let fKind = 'post';
              try { const pr = JSON.parse(f.props || '{}'); if (pr && pr.kind) fKind = String(pr.kind); } catch (e) {}
              cierre = !c && (isStory ? fKind === 'story' : fKind !== 'story');
            }
          } catch (e) { /* sin eventos no hay cierre: sale el texto normal */ }
          // (HISTORIA-ES-HISTORIA, 1/12 — suma del dueño: «hay una
          // diferencia grande ahí») Una HISTORIA publicada avisa como
          // historia: su propio texto ES/EN y aterriza en el Inicio
          // (el perfil con su historia), NUNCA el «ya salió» del posteo
          // ni el detalle del posteo. La familia historia va PRIMERA:
          // una historia jamás es «tu primer posteo».
          const payload = isStory ? (cierre ? (enP ? {
            title: "It's out \u2713",
            body: 'The story that got stuck is now published on your Instagram.',
            url: '/#/app/inicio',
          } : {
            title: 'Ya salió \u2713',
            body: 'La historia que se había trabado ya está publicada en tu Instagram.',
            url: '/#/app/inicio',
          }) : (enP ? {
            title: 'Your story is live \u2713',
            body: 'Posty published it on your Instagram.',
            url: '/#/app/inicio',
          } : {
            title: 'Tu historia ya salió \u2713',
            body: 'Posty la publicó en tu Instagram.',
            url: '/#/app/inicio',
          })) : cierre ? (enP ? {
            title: "It's out \u2713",
            body: 'The post that got stuck is now published on your Instagram.',
            url: `/#/app/post/${post.id}`,
          } : {
            title: 'Ya salió \u2713',
            body: 'El posteo que se había trabado ya está publicado en tu Instagram.',
            url: `/#/app/post/${post.id}`,
          }) : isFirstPost ? (enP ? {
            title: '\uD83C\uDF89 Your first post is out!',
            body: 'Posty published it on your Instagram. The first of many \uD83D\uDE0D',
            url: `/#/app/post/${post.id}`,
          } : {
            title: '\uD83C\uDF89 \u00A1Tu primer posteo ya salió!',
            body: 'Posty lo publicó en tu Instagram. El primero de muchísimos \uD83D\uDE0D',
            url: `/#/app/post/${post.id}`,
          }) : (enP ? {
            title: 'Your post is out! \uD83D\uDCF2',
            body: 'Posty published it on your Instagram \uD83D\uDC4F',
            url: `/#/app/post/${post.id}`,
          } : {
            title: '\u00A1Tu posteo ya salió! \uD83D\uDCF2',
            body: 'Posty lo publicó en tu Instagram \uD83D\uDC4F',
            url: `/#/app/post/${post.id}`,
          });
          await sendPush(post.user_id, payload);
          if (cierre) {
            try { db.prepare('INSERT INTO events (user_id, session_id, name, props) VALUES (?,?,?,?)').run(post.user_id, '', 'post_recovered_push', JSON.stringify({ post_id: post.id }).slice(0, 500)); } catch (e) {}
          }
        }
      }
    } catch (e) { console.error('[push ya-salió]', e.message); }
    // 🎉 Fiesta al publicar en el chat: Posty festeja cada posteo que sale
    // de VERDAD. Nunca en demo (ahí el post no está realmente en IG:
    // festejar sería mentirle al cliente).
    // El frontend detecta el marcador [celebrate] y dispara confetti+coreografía.
    // La URL del permalink va en texto plano (el chat no renderiza links cliqueables).
    // Es naturalmente idempotente: este bloque corre una sola vez, al publicar.
    try {
      if (require('./publicable').celebracionPermitida(result, post)) {
        const fiesta = isFirstPost
          ? 'tu primer posteo con posty ya está vivo! 🎉 esto funciona de verdad 💪 [celebrate]'
          : 'ya está en tu instagram! 🎉 [celebrate]';
        const msg = result.permalink ? `${fiesta}\n${result.permalink}` : fiesta;
        db.prepare('INSERT INTO chat_messages (user_id, role, text) VALUES (?,?,?)').run(post.user_id, 'assistant', msg);
      }
    } catch (e) { console.error('[chat fiesta]', e.message); }
    return { ok: true, permalink: result.permalink || '' };
  } catch (e) {
    const msg = String(e.message).slice(0, 500);
    // 🛡️ publish-guard (2026-10-22, portado a v353): el límite de
    // Instagram NO es un posteo fallido y un permiso denegado NO es un
    // error reintentable.
    //  - límite (429) → reprogramación automática a la próxima ventana
    //    segura + UN aviso tranquilo (deferPost deduplica por posteo).
    //  - denegado → decisión registrada; el ítem no se reintenta solo.
    if (!publishWasDemo) {
      try {
        const cls = publishGuard.classifyError(msg);
        if (cls === 'limit') {
          const d = publishGuard.deferPost(db, post, { reason: msg });
          console.log(`[posta] Post #${post.id} limitado por IG → reprogramado a ${d.nextAt}`);
          return { deferred: true, nextAt: d.nextAt };
        }
        if (cls === 'denied') {
          if (/\b190\b|OAuthException/i.test(msg)) {
            try { db.prepare(`UPDATE settings SET ig_token_warning = 1 WHERE user_id = ?`).run(post.user_id); } catch (e2) {}
            try { await require('./publicable').registrarDesconexion(db, post.user_id, 'token_invalido'); } catch (e2) {}
          }
          publishGuard.denyPost(db, post, 'meta_denied', msg);
          schedEvent(db, post.user_id, 'post_failed', {
            post_id: post.id, kind: 'denied_decision', cause: msg,
            media_type: post.media_type || '', scheduled_at: post.scheduled_at || '',
          });
          console.log(`[posta] Post #${post.id} denegado por Meta → pausado como decisión, sin reintento`);
          return { denied: true };
        }
      } catch (e2) { console.error('[publish-guard] catch:', e2.message); }
    }
    db.prepare(`UPDATE posts SET status = 'failed', error = ? WHERE id = ?`).run(msg, post.id);
    // Token de IG vencido/revocado (error 190 de Meta): se marca el aviso en
    // settings para que Schedule muestre el banner de reconexión (antes el
    // perfil seguía figurando conectado y el aviso vivía solo en Ajustes).
    if (/\b190\b|OAuthException|access token|token.*(expir|invalid|revoked)/i.test(msg)) {
      try { db.prepare(`UPDATE settings SET ig_token_warning = 1 WHERE user_id = ?`).run(post.user_id); } catch (e2) {}
      try { await require('./publicable').registrarDesconexion(db, post.user_id, 'token_invalido'); } catch (e2) {}
    }
    // (v198-A) Evento persistente con la causa real (ver schedEvent arriba).
    schedEvent(db, post.user_id, 'post_failed', {
      post_id: post.id, kind: 'publish_error', cause: msg,
      media_type: post.media_type || '', scheduled_at: post.scheduled_at || '',
    });
    console.error(`[posta] Post #${post.id} falló:`, e.message);
    return { ok: false, error: msg };
  }
}

// 🔴 Fix auditoría #1 (2026-09-30): el cron NO publica para quien no tiene
// plan activo ni trial vigente. Criterio = requireTrialValid de server.js:
// plan_status 'active' O fin efectivo del trial en el futuro.
function schedCanPublish(db, userId) {
  try {
    const u = db.prepare('SELECT plan_status, trial_ends_at, trial_extended_until, created_at, trial_started_at FROM users WHERE id = ?').get(userId);
    if (!u) return true;
    if (u.plan_status === 'active') return true;
    return trialExpiryEffectiveEnd(u, Date.now()) > Date.now();
  } catch (e) { return true; } // ante la duda, no frenar el scheduler (paridad con requireTrialValid)
}

// Marca el posteo como 'paused' (status en TEXT libre, no requiere migración)
// y avisa UNA sola vez en el chat (users.trial_pause_notified se setea ANTES
// de insertar el mensaje, como win_celebrated en posts).
function pausePostTrialExpired(db, post) {
  try {
    db.prepare(`UPDATE posts SET status='paused', error='trial vencido' WHERE id=? AND status='scheduled'`).run(post.id);
    const u = db.prepare('SELECT trial_pause_notified FROM users WHERE id=?').get(post.user_id) || {};
    if (!u.trial_pause_notified) {
      db.prepare('UPDATE users SET trial_pause_notified=1 WHERE id=?').run(post.user_id);
      const msg = 'tus posteos se pausaron porque terminó tu prueba 🥹 — reactivá tu plan y siguen solos ✨';
      db.prepare('INSERT INTO chat_messages (user_id, role, text) VALUES (?,?,?)').run(post.user_id, 'assistant', msg);
    }
    console.log(`[posta] Post #${post.id} pausado: trial vencido (usuario ${post.user_id})`);
  } catch (e) { console.error('[posta] pause trial:', e.message); }
}

async function processDuePosts(db) {
  // Recuperar posteos trabados en 'publishing' (ej: reinicio del servidor a mitad de publicación)
  try {
    db.prepare(`UPDATE posts SET status='scheduled', error='' WHERE status='publishing' AND scheduled_at < datetime('now', '-15 minutes') AND user_id NOT IN (SELECT id FROM users WHERE COALESCE(publishing_stopped, 0) = 1)`).run();
  } catch (e) { /* tabla vieja sin scheduled_at: no bloquea */ }
  const now = new Date().toISOString();
  // (v198-A) Un posteo marcado needs_review queda RETENIDO aunque esté
  // programado: la marca (del lint al programar, de los gates de QA o de la
  // revisión admin) significa "un humano lo tiene que mirar" — publicarlo
  // igual era el hueco por el que salía stock marcado. Al liberarse la
  // marca (revisión), el tick lo publica en el próximo minuto.
  const due = db
    .prepare(
      `SELECT p.*, u.id AS uid FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.status = 'scheduled' AND p.scheduled_at <= ?
       AND COALESCE(p.needs_review, 0) = 0
       ORDER BY (CASE WHEN p.media_type = 'story' THEN 1 ELSE 0 END) ASC, p.scheduled_at ASC LIMIT 5`
    )
    .all(now);

  for (const post of due) {
    // 🔴 Fix auditoría #1: sin plan activo ni trial vigente, el posteo se
    // pausa en vez de publicarse (fuga de revenue).
    if (!schedCanPublish(db, post.user_id)) {
      pausePostTrialExpired(db, post);
      continue;
    }
    const ap = post.approval || 'pending';
    if (ap === 'rejected') {
      // Candado: el cliente lo rechazó → cancelado, nunca se publica.
      db.prepare(`UPDATE posts SET status='cancelled', error='' WHERE id = ?`).run(post.id);
      console.log(`[posta] Post #${post.id} cancelado (rechazado por el cliente)`);
      continue;
    }
    // (LOTE SIN-VERIFICACION · regla del dueño 26/11 «los posteos
    // programados salen sin verificación» + su palabra 27/11 «El
    // botón de "Aprobalo" me parece innecesario») La aprobación YA
    // NO es compuerta: el programado sale a su hora en cualquier
    // estado de aprobación — pendiente incluido, con cualquier
    // nivel de confianza. Muere el gate de la escalera (FASE 1):
    // ya no hay failed 'sin aprobación', ni evento gate_no_approval,
    // ni aviso «no publiqué porque no aprobaste» (notifyMissed queda
    // sin llamador). Lo único que frena un programado es el dueño
    // (rechazado arriba; frenado = borrador; cancelado; eliminado)
    // y las compuertas que NO son de aprobación: plan/prueba
    // vigente (schedCanPublish) y la marca needs_review de QA. El
    // dato se sigue registrando: el pendiente que sale queda
    // 'auto', como quedaba con nivel ≥1, y la graduación corre
    // igual — la aprobación informa, ya no manda.
    await publishSinglePost(db, post);
    try {
      const st = db.prepare(`SELECT status FROM posts WHERE id = ?`).get(post.id);
      if (st && st.status === 'published') {
        if (ap === 'pending') db.prepare(`UPDATE posts SET approval='auto' WHERE id = ?`).run(post.id);
        autopilot.maybeGraduate(db, post.user_id);
      }
    } catch (e) { /* el publish ya informó su propio error */ }
  }
}

// "Posty te avisa": cada minuto, avisa los posteos programados para dentro de
// 3 horas que todavía no fueron notificados ni aprobados/rechazados.
async function processApprovalNotifications(db) {
  let rows = [];
  try {
    rows = db.prepare(`
      SELECT * FROM posts
      WHERE status = 'scheduled'
        AND COALESCE(approval, 'pending') = 'pending'
        AND COALESCE(notified, 0) = 0
        AND scheduled_at IS NOT NULL AND scheduled_at != ''
        AND datetime(scheduled_at, '-3 hours') <= datetime('now')
        AND scheduled_at > datetime('now')
    `).all();
  } catch (e) { return { sent: 0 }; } // tabla vieja: no bloquea el tick
  let sent = 0;
  for (const post of rows) {
    try {
      const nres = await approval.notifyApproval(db, post);
      // Marcar SOLO si el aviso salió por algún canal (o es demo: no debe
      // salir nunca). Antes se marcaba siempre: si el aviso fallaba, el
      // posteo quedaba "notificado" y nadie se enteraba de que sale en 3 h.
      if (nres && ((nres.ok && nres.channel && nres.channel !== 'none') || nres.demo)) {
        db.prepare(`UPDATE posts SET notified = 1, notify_at = datetime('now') WHERE id = ?`).run(post.id);
        sent++;
      } else {
        console.error('[notif] post', post.id, 'sin canal de aviso (queda para reintentar)');
      }
    } catch (e) {
      console.error('[notif] post', post.id, e.message);
    }
  }
  if (sent) console.log(`[notif] avisos de aprobación enviados: ${sent}`);
  return { sent };
}

// 🎉 Festejo de wins EN EL CHAT (2026-09-30).
// Reglas duras (las pide la spec, literal):
//  - Para cada usuario con IG: posteos publicados en los últimos 7 días con
//    métricas en post_metrics (reach > 0).
//  - Se requieren >= 3 posteos con métricas para un promedio meaningful;
//    si no hay datos suficientes → SILENCIO TOTAL (ningún mensaje, para nadie).
//  - Gana si reach >= 1.4x el promedio del usuario Y reach >= 100.
//  - Mensaje: "Tu posteo del [día] llegó a [reach] — [X]% más que tu promedio 🚀 [celebrate]".
//  - Una vez por posteo (posts.win_celebrated); el flag se marca ANTES de
//    insertar el mensaje (anti-spam: nunca repetir, pase lo que pase).
//  - NUNCA se inventan números: todo sale de post_metrics. Sin datos → silencio.
const WIN_CHAT_FACTOR = 1.4;  // reach >= 1.4x el promedio del usuario
const WIN_CHAT_MIN_REACH = 100; // y reach >= 100
const WIN_CHAT_MIN_POSTS = 3; // promedio meaningful: >= 3 posteos con métricas
const DIAS_SEMANA_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fmtMilesAR = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

async function celebrateWinsChat(db) {
  let users = [];
  try {
    users = db.prepare(`
      SELECT DISTINCT p.user_id AS id
      FROM posts p
      JOIN settings s ON s.user_id = p.user_id
      WHERE p.status = 'published'
        AND datetime(p.published_at) >= datetime('now', '-7 days')
        AND s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
    `).all().map((r) => r.id);
  } catch (e) { console.error('[wins-chat] usuarios:', e.message); return { celebrated: 0 }; }
  let celebrated = 0;
  for (const uid of users) {
    try {
      // Baseline: últimos 7 días con reach > 0 (el flag win_celebrated NO entra
      // en el promedio: el promedio tiene que reflejar todos los posteos).
      const rows = db.prepare(`
        SELECT p.id,
               COALESCE(p.win_celebrated, 0) AS wc,
               CAST(strftime('%w', datetime(p.published_at, '-3 hours')) AS INTEGER) AS dow,
               pm.reach
        FROM posts p
        JOIN post_metrics pm ON pm.post_id = p.id
        WHERE p.user_id = ? AND p.status = 'published'
          AND datetime(p.published_at) >= datetime('now', '-7 days')
          AND pm.reach > 0
        ORDER BY p.published_at DESC
      `).all(uid);
      if (rows.length < WIN_CHAT_MIN_POSTS) continue; // sin datos suficientes → silencio
      const avg = rows.reduce((a, r) => a + Number(r.reach), 0) / rows.length;
      for (const r of rows) {
        if (r.wc) continue; // ya festejado
        const reach = Number(r.reach);
        if (!(reach >= WIN_CHAT_FACTOR * avg && reach >= WIN_CHAT_MIN_REACH)) continue;
        const pct = Math.round((reach / avg - 1) * 100);
        const dia = DIAS_SEMANA_ES[Number(r.dow)] || '';
        const msg = `tu posteo del ${dia} llegó a ${fmtMilesAR(reach)} — ${pct}% más que tu promedio 🚀 [celebrate]`;
        // Marcar ANTES de insertar (anti-spam: nunca repetir aunque algo falle).
        db.prepare('UPDATE posts SET win_celebrated = 1 WHERE id = ?').run(r.id);
        db.prepare('INSERT INTO chat_messages (user_id, role, text) VALUES (?,?,?)').run(uid, 'assistant', msg);
        celebrated++;
      }
    } catch (e) { console.error('[wins-chat] usuario', uid, e.message); }
  }
  if (celebrated) console.log(`[wins-chat] festejos de chat enviados: ${celebrated}`);
  return { celebrated };
}

function startScheduler(db) {
  // Cada minuto: publicar vencidos + avisar aprobaciones pendientes (mismo tick)
  cron.schedule('* * * * *', () => {
    processDuePosts(db);
    processApprovalNotifications(db).catch((e) => console.error('[notif]', e.message));
    // (LOTE PROGRAMADO-PUBLICABLE) Aviso ANTES de la hora: programado
    // sin conexión sana avisa al cliente y al operador (1/posteo/día).
    require('./publicable').barridoConexion(db).catch((e) => console.error('[publicable] barrido:', e.message));
    // Aviso pre-autopiloto (2026-10-02): push 30 min antes de publicar solo.
    autopilotPreNotify(db).catch((e) => console.error('[autopilot-notify]', e.message));
    // (LOTE CONSERJE-REVISION · 7/11) Cierre de la noche: a las 00:00
    // hora del dueño, lo que quedó sin revisar Y necesita atención queda
    // retenido (no sale); lo limpio sin revisar lo decide el cliente a
    // las 9:00 con su ritual. Fuera de la hora 00 no hace nada; es
    // idempotente (con decisión ya puesta, no toca nada).
    try {
      const cierre = conserjeRevision.cierreNoche(db, {});
      if (cierre && cierre.corridos) console.log('[conserje] cierre 00:00: ' + cierre.corridos + ' retenido(s) sin revisión (' + (cierre.fecha || '') + ')');
    } catch (e) { console.error('[conserje] cierre:', e.message); }
  });
  console.log('[posta] Scheduler activo (cada 1 minuto)');
  // Chequeo inicial a los 10 segundos
  setTimeout(() => {
    processDuePosts(db);
    processApprovalNotifications(db).catch((e) => console.error('[notif]', e.message));
  }, 10000);
  // 🕵️ Vigía de vencidos (publish-watchdog.js, v353): barrido periódico
  // + pasada al boot (a los 30 s, DESPUÉS del primer processDuePosts,
  // para que la cola normal tenga su oportunidad primero). Detecta
  // posteos 'scheduled' vencidos sin recibo verificado y los reprograma
  // para la cola única — si el vigía reprogramó algo, se dispara un
  // processDuePosts inmediato (la misma cola de siempre, una sola vez
  // por barrido) — o los escala con nombre propio si no son
  // reintentables / reinciden. Nunca publica por su cuenta.
  try {
    const wdEvery = publishWatchdog.intervalMin();
    cron.schedule(`*/${wdEvery} * * * *`, () => {
      try {
        const r = publishWatchdog.sweep(db);
        if (r && r.requeued) processDuePosts(db);
      } catch (e) { console.error('[publish-watchdog]', e.message); }
      // 🛟 Consola de soporte: alertas → casos (mismo barrido que el vigía).
      try { supportCases.scanAlerts(db, {}); supportCases.refreshCaseStates(db, {}); }
      catch (e) { console.error('[soporte]', e.message); }
      // 🔔 Avisos al operador (LOTE CONSERJE-PUSH-OPERADOR): la red de
      // los hooks inmediatos — lo que nació sin hook y las piezas de
      // mañana que siguen esperando decisión con la ventana abierta.
      // Dedup durable en el módulo: nunca repite un aviso.
      try { pushOperador.barrido(db, {}).catch((e) => console.error('[push-operador]', e.message)); }
      catch (e) { console.error('[push-operador]', e.message); }
    });
    setTimeout(() => {
      try {
        const r = publishWatchdog.sweep(db);
        if (r && r.requeued) processDuePosts(db);
      } catch (e) { console.error('[publish-watchdog] boot:', e.message); }
      try { supportCases.scanAlerts(db, {}); supportCases.refreshCaseStates(db, {}); }
      catch (e) { console.error('[soporte] boot:', e.message); }
      try { pushOperador.barrido(db, {}).catch((e) => console.error('[push-operador] boot:', e.message)); }
      catch (e) { console.error('[push-operador] boot:', e.message); }
    }, 30000);
    console.log(`[posta] Vigía de vencidos activo (barrido cada ${wdEvery} min + pasada al boot)`);
  } catch (e) {
    console.error('[publish-watchdog] no se pudo programar:', e.message);
  }
  // (LOTE POSTEO-DEL-DIA · push matutina del posteo de hoy)
  // BARRIDO MATUTINO: cada 15 min; la ventana es la hora 9:00 en zona
  // de la cuenta (decision Valentino 2/11 ~21:09) y las reglas viven
  // en morning-post-push.js. La push de las 9:00 («Hoy sale este»)
  // murió el 22/11 con la clase «posteo listo» (PUSH-LISTO-FUERA) y
  // VOLVIÓ el 27/11 por decisión del dueño (PUSH-MANANA-VUELVE,
  // excepción puntual a esa doctrina): el barrido garantiza que el
  // posteo del día exista (ensureTodayPost) y el envío sale del
  // módulo con su pushFn default (el sendPush de push.js).
  // (LOTE PUSH-REPESCA · v1467) El mismo barrido también REPESCA:
  // si la push de las 9:00 no salió, el módulo reintenta en cada
  // pasada hasta la hora de publicación del posteo del día (las
  // reglas viven en morning-post-push.js). Y la zona que manda es
  // la del NEGOCIO: se pasa tzOf = userTz (= zonaDelNegocio de
  // HORA-DEL-NEGOCIO), igual que en el barrido de weekly-pushes.
  // (LOTE PUSH-HORA-ARGENTINA · 2026-12-02) El tzOf pasa a ser
  // userPushTz: el override users.push_tz (la casa corre en hora
  // argentina por orden del dueño) manda sobre la zona del negocio
  // SOLO para esta push; sin override, userPushTz ES userTz y nada
  // cambia. El barrido semanal sigue con userTz, como hasta hoy.
  try {
    const mpp = require('./morning-post-push');
    cron.schedule('*/15 * * * *', () => {
      // (LOTE RITUAL-1-OPCION · 6/11) El barrido matutino garantiza el
      // posteo del día ANTES de avisar (ensureTodayPost, idempotente):
      // sin posteo hoy, la push no tiene nada que anunciar. El require
      // es perezoso DENTRO del callback: server.js ya está cargado a
      // esta altura (es quien requiere este módulo).
      let ensureFn = null, tzOfFn = null;
      try {
        const srv = require('./server');
        if (srv) {
          if (typeof srv.ensureTodayPost === 'function') ensureFn = srv.ensureTodayPost;
          if (typeof srv.userPushTz === 'function') tzOfFn = srv.userPushTz;
          else if (typeof srv.userTz === 'function') tzOfFn = srv.userTz;
        }
      } catch (e) {}
      mpp.sendMorningPostPush(db, { ensureTodayPost: ensureFn, tzOf: tzOfFn }).catch((e) => console.error('[morning-post-push]', e.message));
    });
    console.log('[posta] Barrido matutino del posteo del dia (con push desde PUSH-MANANA-VUELVE): cada 15 min');
  } catch (e) { console.error('[morning-post-push] no se pudo programar:', e.message); }
  // (LOTE PUSHES-SEMANALES · v1459) BARRIDO DE LAS DOS PUSH
  // SEMANALES DE CLIENTES: impulsar (martes 10:00) y referidos
  // (jueves 10:00), siempre en la zona DEL NEGOCIO. Cada 15 min; la
  // ventana de 1 hora, la anti-repetición semanal y las reglas de
  // cada push viven en weekly-pushes.js. Los resolutores del
  // servidor (userTz = la zona anclada de HORA-DEL-NEGOCIO y
  // mejorPosteoSemanaDe = la regla única del mejor posteo) se
  // requieren perezosos DENTRO del callback, igual que el de la
  // push matutina: server.js ya está cargado a esta altura.
  try {
    const wp = require('./weekly-pushes');
    cron.schedule('*/15 * * * *', () => {
      let tzOf = null, mejorFn = null;
      try {
        const srv = require('./server');
        if (srv) {
          if (typeof srv.userTz === 'function') tzOf = srv.userTz;
          if (typeof srv.mejorPosteoSemanaDe === 'function') mejorFn = srv.mejorPosteoSemanaDe;
        }
      } catch (e) {}
      wp.sendWeeklyPushes(db, { tzOf, mejorPosteoDe: mejorFn }).catch((e) => console.error('[weekly-pushes]', e.message));
    });
    console.log('[posta] Barrido de pushes semanales (impulsar martes · referidos jueves, 10:00 hora del negocio): cada 15 min');
  } catch (e) { console.error('[weekly-pushes] no se pudo programar:', e.message); }
  // Email «tu posteo de mañana está listo» (LOTE POST-WOW v929 · veredicto
  // Valentino 11/11): barrido cada 15 min; la ventana es la hora 9:00 en la
  // zona de la cuenta (la misma que la push matutina). Sin email en la
  // prueba, silencio. El require es perezoso DENTRO del callback, igual
  // que el de la push matutina.
  try {
    cron.schedule('*/15 * * * *', () => {
      try {
        const tpr = require('./trial-post-ready');
        if (tpr && typeof tpr.sendTrialPostReadyEmails === 'function') tpr.sendTrialPostReadyEmails(db).catch((e) => console.error('[post-ready]', e.message));
      } catch (e) { console.error('[post-ready]', e.message); }
    });
    console.log('[posta] Email posteo-listo de prueba: barrido cada 15 min');
  } catch (e) { console.error('[post-ready] no se pudo programar:', e.message); }
  // (LOTE EMAIL-LIVIANO-PRIMER-POSTEO · v1420) La carta liviana del
  // fundador «tu primer posteo está listo» para las CUENTAS: barrido
  // cada 15 min, ventana 9:00 en la zona de la cuenta, una sola vez
  // por cuenta (dedup durable en el módulo). Require perezoso dentro
  // del callback, como sus hermanos.
  try {
    cron.schedule('*/15 * * * *', () => {
      try {
        const ppl = require('./primer-posteo-listo');
        if (ppl && typeof ppl.sendPrimerPosteoListoEmails === 'function') ppl.sendPrimerPosteoListoEmails(db).catch((e) => console.error('[primer-posteo]', e.message));
      } catch (e) { console.error('[primer-posteo]', e.message); }
    });
    console.log('[posta] Email primer posteo listo (cuentas): barrido cada 15 min');
  } catch (e) { console.error('[primer-posteo] no se pudo programar:', e.message); }
  // (LOTE PRIMER-INGRESO-PERFECTO · v1514) Tick de UN minuto del primer
  // ingreso: reintenta las despiertas de revisión de la primera semana
  // (backoff, ventana 2 h), detecta la primera pieza visible y manda el
  // aviso del momento mágico en el acto (push → email → DM de la casa
  // para quien solo dejó su @) y procesa los DM que hayan quedado
  // pendientes. Es el respaldo de ≤1 min de los disparos inmediatos
  // (fin de generación y approve/edit). Require perezoso, como arriba.
  try {
    cron.schedule('* * * * *', () => {
      try {
        const pi = require('./primer-ingreso');
        if (pi && typeof pi.tick === 'function') pi.tick(db).catch((e) => console.error('[primer-ingreso]', e.message));
      } catch (e) { console.error('[primer-ingreso]', e.message); }
    });
    console.log('[posta] Primer ingreso (despierta + aviso): tick cada 1 min');
  } catch (e) { console.error('[primer-ingreso] no se pudo programar:', e.message); }
  // (LOTE PRUEBA-RECUERDA) Serie de recordatorios por email de la
  // prueba PENDIENTE de conexión: por cada posteo del plan, el día de
  // su revelación (9:00 en la zona de la cuenta), un email con la pieza
  // y el botón firmado a su semana con el paso de conectar abierto. Se
  // corta al conectar y con la baja de un toque. Barrido cada 15 min,
  // require perezoso dentro del callback como los de arriba.
  try {
    cron.schedule('*/15 * * * *', () => {
      try {
        const rec = require('./recuerda');
        if (rec && typeof rec.sendRecuerdaEmails === 'function') rec.sendRecuerdaEmails(db).catch((e) => console.error('[recuerda]', e.message));
      } catch (e) { console.error('[recuerda]', e.message); }
    });
    console.log('[posta] Recuerda de prueba pendiente: barrido cada 15 min');
  } catch (e) { console.error('[recuerda] no se pudo programar:', e.message); }
  // Push «tu posteo de hoy está listo» de la prueba (LOTE
  // PRUEBA-AVISO-DÍA-2-Y-3 · pedido Valentino 13/11 21:06): el canal
  // push del aviso de los días 2 y 3, gemelo del email de v929 — solo
  // invitados con suscripción push (el permiso que pidieron con el
  // motivo en la tarjeta del día 1 de Inicio), ventana 9:00 en su
  // zona, dedup durable por posteo. Barrido cada 15 min, require
  // perezoso dentro del callback como el del email.
  try {
    cron.schedule('*/15 * * * *', () => {
      try {
        const tdp = require('./trial-day-push');
        if (tdp && typeof tdp.sendTrialDayPushes === 'function') tdp.sendTrialDayPushes(db).catch((e) => console.error('[trial-day-push]', e.message));
      } catch (e) { console.error('[trial-day-push]', e.message); }
    });
    console.log('[posta] Push posteo-listo de prueba (días 2 y 3): barrido cada 15 min');
  } catch (e) { console.error('[trial-day-push] no se pudo programar:', e.message); }
  // Recordatorio semanal por email: lunes 10:00 (Buenos Aires).
  // Solo a quienes tienen cuenta y NO instalaron la app en el teléfono.
  try {
    cron.schedule('0 10 * * 1', () => {
      sendWeeklyReminders(db).catch((e) => console.error('[email semanal]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Recordatorio semanal por email: lunes 10:00 (Buenos Aires)');
  } catch (e) {
    console.error('[email semanal] no se pudo programar:', e.message);
  }
  // 💡 Email "3 ideas para tu Instagram" (frente #2 del playbook):
  // lunes 9:00 (Buenos Aires). Newsletter por rubro para leads y
  // suscriptores voluntarios (captura simple, v321: todos 'confirmed';
  // no clientes: ellos tienen su reporte). Sin RESEND_API_KEY el job
  // omite en silencio (patrón de email.js) y jamás rompe el scheduler.
  try {
    const { sendIdeasEmails } = require('./ideas-email');
    cron.schedule('0 9 * * 1', () => {
      sendIdeasEmails(db).catch((e) => console.error('[ideas] ', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Email de ideas: lunes 09:00 (Buenos Aires)');
  } catch (e) {
    console.error('[ideas] no se pudo programar:', e.message);
  }
  // 📬 CARTA DEL LUNES del fundador (v322): se genera sola a las 09:05 ART y
  // queda guardada en founder_letters; el admin la lee en la vista Semana.
  // Fail-closed adentro: sin datos de lanzamiento, la carta lo dice.
  try {
    const LA = require('./launch-analytics');
    cron.schedule('5 9 * * 1', () => {
      try { LA.founderLetter(db, {}, {}); console.log('[posta] Carta del lunes generada'); }
      catch (e) { console.error('[carta] ', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Carta del lunes: lunes 09:05 (Buenos Aires)');
  } catch (e) {
    console.error('[carta] no se pudo programar:', e.message);
  }
  // 🧠 Resumen semanal de conocimiento de Posty: lunes 09:00 (Buenos Aires).
  // Cuenta lo que Posty aprendió de cada usuario en la semana y se lo cuenta
  // en el chat. Si no hay nada nuevo: silencio total.
  try {
    cron.schedule('0 9 * * 1', () => {
      postyWeeklyDigest(db).catch((e) => console.error('[posty-digest]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Resumen semanal de Posty: lunes 09:00 (Buenos Aires)');
  } catch (e) {
    console.error('[posty-digest] no se pudo programar:', e.message);
  }
  // 🎉 Momento WOW semanal (Punto 4, 2026-10-02): lunes 09:30 (Buenos Aires).
  // "Qué bueno que tengo esto": tu semana en números + tu mejor posteo.
  try {
    cron.schedule('30 9 * * 1', () => {
      weeklyWowSummary(db).catch((e) => console.error('[wow-semanal]', e.message));
      calcBestHours(db).catch((e) => console.error('[best-hour]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Momento WOW semanal: lunes 09:30 (Buenos Aires)');
  } catch (e) {
    console.error('[wow-semanal] no se pudo programar:', e.message);
  }
  // Email "tu semana te está esperando" (abandono de trial): todos los días
  // 10:00 (Buenos Aires). Solo leads NO registrados con email, 24-30h después
  // de generar su semana. Un solo email por lead (abandon_sent).
  try {
    cron.schedule('0 10 * * *', () => {
      sendTrialAbandonEmails(db).catch((e) => console.error('[abandono]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Email de abandono de trial: todos los días 10:00 (Buenos Aires)');
  } catch (e) {
    console.error('[abandono] no se pudo programar:', e.message);
  }
  // Aviso de CIERRE de prueba (2026-10-25 · A5): cuando la prueba TERMINA
  // sin compra sale UN solo aviso — push si la persona lo habilitó; email
  // de respaldo si no tiene push; los dos jamás. Reemplaza al email
  // «vence mañana», apagado en la misma tanda. Cada hora, para avisar
  // cerca del momento del cierre efectivo.
  try {
    cron.schedule('15 * * * *', () => {
      sendTrialCloseNotices(db).catch((e) => console.error('[cierre-prueba]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Aviso de cierre de prueba: cada hora (Buenos Aires)');
  } catch (e) {
    console.error('[cierre-prueba] no se pudo programar:', e.message);
  }
  // (LOTE PRUEBA-ENTRADA-DIRECTA) Nudges de invitados SIN EMAIL: 24h y fin
  // de prueba llegan como mensaje de Posty en el chat (+ push si aceptó
  // notificaciones). Cada hora, minuto 20 (junto al cierre, sin pisarlo).
  // Idempotente por guest_nudges: una vez por cuenta y tipo.
  try {
    cron.schedule('20 * * * *', () => {
      try {
        const { sendGuestTrialNudges } = require('./guest-trial');
        const { sendPush } = require('./push');
        sendGuestTrialNudges(db, {
          pushFn: (uid, payload) => sendPush(uid, payload),
        }).then((r) => {
          if (r && (r.n24 || r.nEnd)) console.log(`[guest-nudges] 24h: ${r.n24}, fin: ${r.nEnd}`);
        }).catch((e) => console.error('[guest-nudges]', e.message));
      } catch (e) { console.error('[guest-nudges] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Nudges de invitados (chat+push): cada hora (Buenos Aires)');
  } catch (e) {
    console.error('[guest-nudges] no se pudo programar:', e.message);
  }
  // ✨ MAGIA POST-PAGO (2026-10-25): cada hora — (a) la idea proactiva
  // 24 h: el sweep vive en server.js (tiene runIdeasForUser) y se llama
  // por lazy-require como el loop semanal; (b) el resumen del mes 30
  // (magia pura de ledger, corre acá). Sin IA nueva fuera del loop.
  try {
    cron.schedule('45 * * * *', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.runPostpayIdea24Sweep === 'function') {
          srv.runPostpayIdea24Sweep().catch((e) => console.error('[magia-postpago] idea24:', e.message));
        }
      } catch (e) { console.error('[magia-postpago] idea24 no se pudo cargar:', e.message); }
      try { magiaMod.sweepMonth30(db, Date.now()); } catch (e) { console.error('[magia-postpago] mes30:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Magia post-pago: idea 24 h + mes 30 cada hora (Buenos Aires)');
  } catch (e) {
    console.error('[magia-postpago] no se pudo programar:', e.message);
  }
  // Nudge "ya tenemos tus posteos listos": todos los días 10:30 (Buenos Aires).
  // Solo a usuarios con borradores sin revisar o semana vacía, con topes anti-spam.
  try {
    cron.schedule('30 10 * * *', () => {
      sendContentNudges(db).catch((e) => console.error('[nudges]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Nudge de contenido por email: todos los días 10:30 (Buenos Aires)');
  } catch (e) {
    console.error('[nudges] no se pudo programar:', e.message);
  }
  // (FUNDAMENTO-NACIMIENTO · M371) Rescate T1-b horario: alta real
  // sin IG/fundamento y sin publicados recibe UN email pidiendo su
  // @ o su web entre las 2 h y las 48 h (catch-up único hasta 7
  // días para las que ya quedaron en silencio: 162/163/164).
  try {
    cron.schedule('25 * * * *', () => {
      try {
        const fn = require('./fundamento-nacimiento');
        const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
        fn.barridoRescate(db, {
          send: async (r) => {
            const em = require('./email');
            if (!em.emailConfigured || !em.emailConfigured()) return false;
            const res = await em.fundamentoRescateEmail({ email: r.email, lang: r.lang, name: r.business_name || '' }, base);
            return !!(res && (res.ok !== false));
          },
        }).catch((e) => console.error('[fundamento-rescate]', e.message));
      } catch (e) { console.error('[fundamento-rescate] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Rescate de nacimiento T1-b: cada hora (Buenos Aires)');
  } catch (e) {
    console.error('[fundamento-rescate] no se pudo programar:', e.message);
  }
  // Nudge proactivo de activación día 2: todos los días 11:00 (Buenos Aires).
  // Si a las ~48h el usuario no completó el paso de mayor impacto, Posty le
  // manda UN mensaje en el chat. Una sola vez por usuario (activation_nudged).
  try {
    cron.schedule('0 11 * * *', () => {
      activationNudge(db);
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Nudge de activación día 2: 11:00 (Buenos Aires)');
  } catch (e) {
    console.error('[nudge-activacion] no se pudo programar:', e.message);
  }
  // (LOTE RECIBO-LISTA) La red del recibo de la fila: cada 10 minutos
  // despacha los recibos que el disparo del alta no alcanzó a sacar (el
  // disparo en el momento es el camino normal; esto es la red).
  try {
    cron.schedule('*/10 * * * *', () => {
      try { require('./recibo-lista').dispararRecibos(db); } catch (e) { console.error('[recibo-lista] barrido:', e.message); }
    });
    console.log('[posta] Recibo de la fila (red): cada 10 minutos');
  } catch (e) {
    console.error('[recibo-lista] no se pudo programar la red:', e.message);
  }
  // (LOTE RECIBO-LISTA) El toque de enero («tu lugar sigue reservado»):
  // una corrida diaria a las 11:20 (Buenos Aires); el propio barrido se
  // auto-frena fuera de la ventana de enero de 2027, con la puerta ya
  // normal o con la fila ya tocada (una sola vez por fila, con reclamo).
  try {
    cron.schedule('20 11 * * *', () => {
      try {
        require('./recibo-lista').barridoToqueEnero(db)
          .then((r) => { if (r && r.activo && (r.enviados || r.rechazados)) console.log('[recibo-lista] toque de enero:', JSON.stringify(r)); })
          .catch((e) => console.error('[recibo-lista] toque:', e.message));
      } catch (e) { console.error('[recibo-lista] toque:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Toque de enero de la fila: todos los días 11:20 (Buenos Aires), ventana enero 2027');
  } catch (e) {
    console.error('[recibo-lista] no se pudo programar el toque:', e.message);
  }
  // Nudge "¿publicamos tu primero?": todos los días 12:00 (Buenos Aires).
  // Solo a usuarios con trial activo y 0 posteos publicados, 24h+ de creados
  // (saltea la ventana 36-60h del nudge de activación: no dos mensajes el
  // mismo día). Una sola vez por usuario (first_publish_nudged).
  try {
    cron.schedule('0 12 * * *', () => {
      firstPublishNudge(db);
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Nudge primer posteo: 12:00 (Buenos Aires)');
  } catch (e) {
    console.error('[nudge-primer-posteo] no se pudo programar:', e.message);
  }
  // Email día 2 "publicá tu primero": todos los días 14:00 (Buenos Aires).
  // Solo a usuarios con 0 posteos publicados, con CTA directo a publicar el
  // primer borrador en la app. Un solo email por cuenta (nudges.kind =
  // 'first_publish', se inserta ANTES de enviar).
  try {
    cron.schedule('0 14 * * *', () => {
      sendFirstPublishEmails(db).catch((e) => console.error('[primer-posteo]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Email día 2 "publicá tu primero": 14:00 (Buenos Aires)');
  } catch (e) {
    console.error('[primer-posteo] no se pudo programar:', e.message);
  }
  // 💡 Posty proactivo (Punto 2, 2026-10-02): todos los días 11:00 (Buenos Aires).
  // Si el usuario no estuvo activo, Posty le escribe con una idea espontánea.
  try {
    cron.schedule('0 11 * * *', () => {
      proactiveIdeas(db).catch((e) => console.error('[proactivo]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Posty proactivo: todos los días 11:00 (Buenos Aires)');
  } catch (e) {
    console.error('[proactivo] no se pudo programar:', e.message);
  }
  // Conciliación de descuentos con MercadoPago: cada 12 horas
  try {
    const { reconcileAll, reconcileStripeCodigos } = require('./billing-sync');
    cron.schedule('0 */12 * * *', () => {
      reconcileAll(db).catch((e) => console.error('[billing-sync]', e.message));
      // (LOTE DESCUENTOS-CODIGO) La misma conciliación, lado Stripe:
      // al vencer un código, la suscripción vuelve sola al precio pleno.
      reconcileStripeCodigos(db).catch((e) => console.error('[billing-sync] stripe:', e.message));
    });
    // Primera pasada a los 5 minutos del arranque (hace backfill si hace falta)
    setTimeout(() => {
      reconcileAll(db).catch((e) => console.error('[billing-sync]', e.message));
      reconcileStripeCodigos(db).catch((e) => console.error('[billing-sync] stripe:', e.message));
    }, 5 * 60 * 1000);
  } catch (e) {
    console.error('[billing-sync] no se pudo iniciar:', e.message);
  }
  // Reporte semanal de resultados: domingo 19:30 (Buenos Aires).
  // "Tu semana en números": alcance, likes y mejor posteo de los últimos 7 días.
  try {
    cron.schedule('30 19 * * 0', () => {
      sendWeeklyReports(db).catch((e) => console.error('[reporte semanal]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Reporte semanal de resultados: domingo 19:30 (Buenos Aires)');
  } catch (e) {
    console.error('[reporte semanal] no se pudo programar:', e.message);
  }
  // "Posty festeja tus wins": todos los días 11:00 (Buenos Aires).
  // Si un posteo publicado en las últimas 48h rinde >= 2x tu promedio,
  // Posty te lo festeja por push + email. Máximo 1 festejo por día.
  try {
    const { celebrateWins } = require('./wins');
    cron.schedule('0 11 * * *', () => {
      celebrateWins(db).catch((e) => console.error('[wins]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Festejo de wins: todos los días 11:00 (Buenos Aires)');
  } catch (e) {
    console.error('[wins] no se pudo programar:', e.message);
  }
  // 🎉 Festejo de wins en el chat: todos los días 18:00 (Buenos Aires).
  // Si un posteo publicado en los últimos 7 días rinde >= 1.4x el promedio
  // del usuario (reach >= 100, con al menos 3 posteos con métricas), Posty lo
  // festeja EN EL CHAT con el marcador [celebrate]. Silencio total si no hay
  // datos suficientes. No pisa el festejo de wins.js (11:00, push+email).
  try {
    cron.schedule('0 18 * * *', () => {
      celebrateWinsChat(db).catch((e) => console.error('[wins-chat]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Festejo de wins en el chat: todos los días 18:00 (Buenos Aires)');
  } catch (e) {
    console.error('[wins-chat] no se pudo programar:', e.message);
  }
  // 🚀 ALERTA DESPEGUE (mejora 1/5, 30/10): cada 30 minutos — si un posteo
  // publicado en las últimas 12 h rinde >= 2x la MEDIANA real de alcance de
  // la cuenta (mínimo 5 posteos previos medidos), Posty avisa en el chat
  // (in-app) + push, para aprovecharlo (responder, historias). De noche
  // (22–8 en la zona de la cuenta) la alerta queda retenida y se entrega
  // a las 08:00 en el primer barrido diurno: nunca se pierde en silencio
  // (la retención y el flush viven en alerta-despegue.js).
  // Una sola alerta por posteo (alerta_despegue, UNIQUE por post_id); sin
  // alcance real > 0 no hay alerta; nunca publica nada sola. Reutiliza
  // push.js (webpush + FCM + APNs) sin pasar por la puerta agrupada de la
  // oficina: una buena noticia agrupada llegaría tarde, y esto es acción
  // del momento, no festejo (wins.js 11:00 sigue siendo el festejo).
  try {
    const { sweepDespegue } = require('./alerta-despegue');
    cron.schedule('*/30 * * * *', () => {
      sweepDespegue(db).catch((e) => console.error('[despegue]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Alerta despegue: cada 30 minutos (Buenos Aires)');
  } catch (e) {
    console.error('[despegue] no se pudo programar:', e.message);
  }
  // Comentarios de Instagram: 9:00 y 17:00 (Buenos Aires).
  // Baja comentarios nuevos y deja la respuesta sugerida lista en la cola.
  try {
    cron.schedule('0 9,17 * * *', () => {
      syncAllComments(db).catch((e) => console.error('[comentarios]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Sync de comentarios: 9:00 y 17:00 (Buenos Aires)');
  } catch (e) {
    console.error('[comentarios] no se pudo programar:', e.message);
  }
  // Mejor horario de publicación: lunes 6:00 (Buenos Aires), una vez por semana.
  try {
    cron.schedule('0 6 * * 1', () => {
      refreshBestHours(db).catch((e) => console.error('[best-hour]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Refresh de mejor horario: lunes 6:00 (Buenos Aires)');
    // Primera pasada a los 3 minutos del arranque
    setTimeout(() => {
      refreshBestHours(db).catch((e) => console.error('[best-hour]', e.message));
    }, 3 * 60 * 1000);
  } catch (e) {
    console.error('[best-hour] no se pudo programar:', e.message);
  }
  // 🧭 FUNDAMENTO (v229): refresco del client_digest — lunes 06:30
  // (Buenos Aires), ANTES del loop de ideas: la web se re-estudia si el
  // estudio tiene ≥30 días y el feed (bio/temas/locks) se re-mina con su
  // cadencia, para que las ideas y la semana nazcan del fundamento
  // vigente, no del día del alta. Require perezoso, mismo patrón.
  try {
    cron.schedule('30 6 * * 1', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.runWeeklyDigestRefresh === 'function') {
          srv.runWeeklyDigestRefresh().catch((e) => console.error('[digest-refresh]', e.message));
        }
      } catch (e) { console.error('[digest-refresh] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Refresco de fundamento (digest): lunes 06:30 (Buenos Aires)');
  } catch (e) {
    console.error('[digest-refresh] no se pudo programar:', e.message);
  }
  // 📮 Cartas de análisis semanales: DOMINGO A LA NOCHE (decisión de
  // Valentino, 2026-10-20) — la carta cierra la semana que pasó y presenta
  // la que viene. Antes salía el lunes 06:45 BA. Ahora: a las 20:30 BA del
  // domingo se refresca el fundamento (para que la carta nazca fresca; el
  // disparo del lunes 06:30 sigue para el loop de ideas) y el sweep de
  // cartas corre cada hora en la franja UTC en que algún huso del sistema
  // puede estar en su domingo 20:00–22:59 (domingo 18:00–23:00 UTC y lunes
  // 00:00–04:00 UTC). El filtrado fino por cuenta — domingo ~21:00 en SU
  // zona (userTz; default Buenos Aires) + anti-duplicado — vive en el sweep
  // (refreshAnalysesSweep con { sundayWindow: true }, server.js).
  try {
    cron.schedule('30 20 * * 0', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.runWeeklyDigestRefresh === 'function') {
          srv.runWeeklyDigestRefresh().catch((e) => console.error('[digest-refresh-dom]', e.message));
        }
      } catch (e) { console.error('[digest-refresh-dom] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    const cartaDomingo = () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.runWeeklyAnalysisRefresh === 'function') {
          srv.runWeeklyAnalysisRefresh({ sundayWindow: true }).catch((e) => console.error('[analysis-sweep]', e.message));
        }
      } catch (e) { console.error('[analysis-sweep] no se pudo cargar:', e.message); }
    };
    cron.schedule('0 18,19,20,21,22,23 * * 0', cartaDomingo, { timezone: 'UTC' });
    cron.schedule('0 0,1,2,3,4 * * 1', cartaDomingo, { timezone: 'UTC' });
    console.log('[posta] Cartas de análisis semanales: domingo a la noche (~21:00 hora del cliente)');
  } catch (e) {
    console.error('[analysis-sweep] no se pudo programar:', e.message);
  }
  // 💡 Loop de ideas semanal: lunes 07:00 (Buenos Aires) — antes del digest de
  // las 09:00 y del WOW de las 09:30, para que las ideas ya estén en Schedule
  // y en el reporte cuando el cliente mira su semana. Sin notificaciones
  // nuevas: vive en la app. Require perezoso (server.js ya cargó).
  try {
    cron.schedule('0 7 * * 1', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.runWeeklyIdeasLoop === 'function') {
          srv.runWeeklyIdeasLoop().catch((e) => console.error('[ideas-loop]', e.message));
        }
      } catch (e) { console.error('[ideas-loop] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Loop de ideas semanal: lunes 07:00 (Buenos Aires)');
  } catch (e) {
    console.error('[ideas-loop] no se pudo programar:', e.message);
  }
  // Nudges proactivos de Posty: chequeo DIARIO (Buenos Aires). Cada día, por cada
  // usuario al que le falta algo (foto > voz > estilo), si pasaron entre 6 y 9 días
  // (umbral aleatorio por ciclo) desde su último nudge, crea uno nuevo. Resultado:
  // ~1 pregunta por semana, en momentos distintos cada vez. El cliente lo ve como
  // mensaje de Posty en el chat la próxima vez que entra.
  try {
    cron.schedule('0 11 * * *', () => {
      postyNudgesDaily(db).catch((e) => console.error('[nudges]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Nudges proactivos de Posty: chequeo diario 11:00 (Buenos Aires)');
  } catch (e) {
    console.error('[nudges] no se pudo programar:', e.message);
  }
  // Análisis profundo de Instagram semanal: lunes 9:00 (Buenos Aires).
  // Track B "Conocer al cliente a fondo": aprende qué rinde en cada cuenta con IG
  // conectado y guarda los learnings en content_learnings (1 llamada GPT por usuario).
  try {
    cron.schedule('0 9 * * 1', () => {
      refreshContentLearnings(db).catch((e) => console.error('[learnings]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Análisis profundo de Instagram: lunes 9:00 (Buenos Aires)');
  } catch (e) {
    console.error('[learnings] no se pudo programar:', e.message);
  }
  // Learning loop (learning.js): todos los días 3:30 (Buenos Aires) lee insights
  // de posteos publicados con IG conectado y registra qué estilos rinden por cliente.
  // Posty "le pega cada vez más" sin que el cliente configure nada.
  try {
    cron.schedule('30 3 * * *', () => {
      ingestLearningLoop(db).catch((e) => console.error('[learning-ingest]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Learning loop: ingesta diaria 3:30 (Buenos Aires)');
  } catch (e) {
    console.error('[learning-ingest] no se pudo programar:', e.message);
  }
  // Minería de comentarios de Instagram: día 1 de cada mes, 8:00 (Buenos Aires).
  // Track 1 "Expertos en información": por cada usuario con IG conectado, lee los
  // últimos ~20 posteos + sus comentarios y gpt-4o-mini extrae preguntas frecuentes,
  // objeciones y deseos al ADN (fuente '💬 Comentarios IG'). Solo lee, nunca publica.
  // Respeta el cache de 30 días: saltea a quienes ya analizaron recientemente.
  try {
    cron.schedule('0 8 1 * *', () => {
      refreshIgComments(db).catch((e) => console.error('[ig-comments]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Minería de comentarios de IG: día 1 de cada mes, 8:00 (Buenos Aires)');
  } catch (e) {
    console.error('[ig-comments] no se pudo programar:', e.message);
  }
  // Historias recientes de IG semanal: lunes 8:00 (Buenos Aires).
  // Track 5 "Expertos en información": por cada usuario con IG conectado, lee
  // las historias de las últimas 24h y extrae promos/anuncios al ADN
  // (fuente '📱 Historias'). Solo lee, nunca publica. 1 llamada de visión
  // (gpt-4o, detail low) por historia con imagen. Saltea a quienes ya se
  // analizaron en los últimos 6 días.
  try {
    cron.schedule('0 8 * * 1', () => {
      syncStoriesDna(db).catch((e) => console.error('[stories]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Análisis de historias de IG: lunes 8:00 (Buenos Aires)');
  } catch (e) {
    console.error('[stories] no se pudo programar:', e.message);
  }
  // (LOTE RITUAL-1-OPCION · 6/11 · decisión Valentino «un posteo por
  // día») La generación semanal en tanda QUEDA FUERA: el barrido
  // dominical de la semana que viene (nextWeekSweep) NO corre más en
  // automático — cada día se genera el posteo del día (ensureTodayPost,
  // desde la push 9:00, /api/ritual/hoy y /api/week/ensure). La función
  // nextWeekSweep sigue exportada para uso manual/admin. Lo único que
  // queda en este horario es la graduación al nivel 2 de confianza,
  // que vivía dentro de ese barrido (trustLevel2Sweep, server.js):
  // evalúa, no genera.
  try {
    cron.schedule('0 7 * * 0', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.trustLevel2Sweep === 'function') {
          srv.trustLevel2Sweep().catch((e) => console.error('[trust-level2]', e.message));
        }
      } catch (e) { console.error('[trust-level2] no se pudo cargar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Graduación nivel 2: domingo 7:00 (Buenos Aires)');
  } catch (e) {
    console.error('[trust-level2] no se pudo programar:', e.message);
  }

  // (LOTE RITUAL-1-OPCION · 6/11) El reintento de fallos del sweep
  // (cada 3h) y el backfill diario de las 8:00 se RETIRAN con la tanda:
  // reintentaban y generaban semanas en lote. Sin barrido semanal no
  // hay fallos que reintentar ni semana que reponer; el posteo del día
  // lo cubre ensureTodayPost (push 9:00 + ritual + week/ensure). Las
  // funciones retrySweepFailures/backfillThisWeek siguen exportadas
  // para uso manual/admin.

  // 🚀 Abrir y listo — regla 24h (2026-10-03): cada hora, los borradores que
  // llevan 24h+ sin que el cliente los toque se programan SOLOS (si el usuario
  // no apagó el auto-arm en Ajustes). "Si no tocás nada en 24 horas, sale sola."
  async function autoArmStaleDrafts() {
    let users = [];
    try {
      users = db.prepare(`
        SELECT DISTINCT p.user_id AS id FROM posts p
        JOIN users u ON u.id = p.user_id
        WHERE p.status = 'draft' AND COALESCE(p.needs_review, 0) = 0
          AND COALESCE(p.user_stopped, 0) = 0
          AND p.created_at < datetime('now', '-24 hours')
          AND COALESCE(u.auto_week, 1) = 1
          AND COALESCE(u.publishing_stopped, 0) = 0
      `).all();
    } catch (e) { console.error('[auto-arm 24h] query:', e.message); return; }
    if (!users.length) return;
    let srv = null;
    try { srv = require('./server'); } catch (e) { return; }
    if (!srv || typeof srv.autoArmWeek !== 'function') return;
    for (const u of users) {
      try {
        // Solo si SIGUE habiendo borradores viejos sin tocar (no pisar edición reciente).
        const stale = db.prepare(`SELECT COUNT(*) AS n FROM posts
          WHERE user_id = ? AND status = 'draft' AND COALESCE(needs_review, 0) = 0
            AND COALESCE(user_stopped, 0) = 0
            AND created_at < datetime('now', '-24 hours')
            AND COALESCE((SELECT publishing_stopped FROM users WHERE users.id = posts.user_id), 0) = 0`).get(u.id).n || 0;
        if (!stale) continue;
        const r = await srv.autoArmWeek(u.id, '24h');
        if (r && r.ok) console.log(`[auto-arm 24h] usuario ${u.id}: ${r.scheduled.length} programados solos 🚀`);
      } catch (e) { console.error('[auto-arm 24h] usuario', u.id, e.message); }
    }
  }
  try {
    cron.schedule('17 * * * *', () => {
      autoArmStaleDrafts().catch((e) => console.error('[auto-arm 24h]', e.message));
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Regla 24h (auto-arm borradores viejos): cada hora y 17 (Buenos Aires)');
  } catch (e) { console.error('[auto-arm 24h] no se pudo programar:', e.message); }

  // (LOTE SERIE-FEED-PROPIO) Alerta de la pieza de serie dormida: cada
  // hora y 07 (no pisa el :17 de la regla 24h), el barrido mira las
  // series gobernadas de las cuentas registradas y deja en el registro
  // del equipo (support_team_log, visible en el conserje) la pieza que
  // sigue en borrador al acercarse su día derivado — víspera / hoy /
  // atrasada, una por episodio (idempotente). Mismo patrón de carga
  // perezosa que la regla 24h.
  try {
    cron.schedule('7 * * * *', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.serieFeedSweep === 'function') srv.serieFeedSweep();
      } catch (e) { console.error('[serie-feed]', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Alerta de serie (pieza dormida): cada hora y 07 (Buenos Aires)');
  } catch (e) { console.error('[serie-feed] no se pudo programar:', e.message); }

  // (LOTE SOULCYCLE-CIERRE-4) Barrido del rescate de la semana de
  // prueba: la cadena vive en memoria y un reinicio la mataba en
  // silencio — cada 5 minutos el barrido re-abre la cadena de toda
  // semana cacheada con piezas en armado y sin cadena viva (mismo
  // patrón de carga perezosa que la alerta de serie). La cadena
  // re-abierta trabaja con los bornes y el tope de gasto de siempre.
  try {
    cron.schedule('*/5 * * * *', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.rescateSemanaSweep === 'function') srv.rescateSemanaSweep();
      } catch (e) { console.error('[rescate-semana]', e.message); }
    });
    console.log('[posta] Barrido del rescate de prueba: cada 5 minutos');
  } catch (e) { console.error('[rescate-semana] no se pudo programar:', e.message); }

  // (LOTE VIGILANTE-ENTRADAS) El vigilante de la línea a mano: despierta
  // a bamboo ante cada entrada self-serve nueva (caso del Conserje) y
  // sigue cada prueba marcada en su día 2 y 3.
  // (LOTE DESPERTAR-INMEDIATO) La cadencia pasa de */5 a cada minuto:
  // la promesa de la prueba es el primer posteo en menos de 3 minutos
  // desde la entrada, y un barrido de 5 minutos solo ya se come el
  // presupuesto entero (corrida Rosehip 16/11: marca→caso ≈ 14 min
  // entre la espera del alta y la fase del tick). El barrido es liviano
  // (lee trial_linea_mano + trial_cache de las marcas activas) y además
  // el alta del invitado lo gatilla en la misma respuesta (server.js,
  // /api/guest/start): este cron es el respaldo, no el camino.
  try {
    cron.schedule('* * * * *', () => {
      try {
        const srv = require('./server');
        if (srv && typeof srv.lineaManoSweep === 'function') srv.lineaManoSweep();
      } catch (e) { console.error('[linea-mano]', e.message); }
    });
    console.log('[posta] Vigilante de entradas de prueba (línea a mano): cada minuto');
  } catch (e) { console.error('[linea-mano] no se pudo programar:', e.message); }

  // --- Posty Pro: stories automáticas, community y contenido reactivo ---
  try {
    cron.schedule('0 12 * * *', () => {
      try {
        require('./stories').dailyStories(db, proStoryDeps(db))
          .catch((e) => console.error('[stories]', e.message));
      } catch (e) { console.error('[stories] no se pudo ejecutar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Stories automáticas: 12:00 (Buenos Aires)');
  } catch (e) { console.error('[stories] no se pudo programar:', e.message); }
  // (BANDEJA-VERDAD) Barrido único al desplegar: el stock de
  // borradores guardados con la fórmula retirada se regenera (o se
  // vacía con su marca) una vez por arranque del proceso — ningún
  // borrador viejo con la fórmula llega a servirse. Guardado entero:
  // si falla, la guarda en la lectura (GET /api/bandeja) cubre igual.
  try {
    require('./bandeja').purgarBorradoresFormula(db, proBandejaDeps(db))
      .then((r) => { if (r && (r.regenerados || r.vaciados)) console.log('[bandeja-verdad] purga al desplegar:', JSON.stringify(r)); })
      .catch((e) => console.error('[bandeja-verdad]', e.message));
  } catch (e) { console.error('[bandeja-verdad] no se pudo purgar al desplegar:', e.message); }
  // (PREFLIGHT-1830) Chequeo silencioso de las 18:30 (Nueva York),
  // media hora antes de la publicación de las 19:00 de las cuentas de
  // la casa: video procesable por Meta (faststart/H.264/≤30 fps/color),
  // cupo de reels con red para el reintento y portada presente. Si
  // todo está bien, silencio; si algo falla, caso al operador con la
  // causa literal ANTES de las 19:00 (preflight-casa.js).
  try {
    cron.schedule('30 18 * * *', () => {
      try {
        require('./preflight-casa').runPreflightCasa(db, { mediaDir: PRO_MEDIA_DIR })
          .catch((e) => console.error('[preflight-casa]', e.message));
      } catch (e) { console.error('[preflight-casa] no se pudo ejecutar:', e.message); }
    }, { timezone: 'America/New_York' });
    console.log('[posta] Preflight de la casa: 18:30 (Nueva York)');
  } catch (e) { console.error('[preflight-casa] no se pudo programar:', e.message); }
  try {
    cron.schedule('*/5 * * * *', () => {
      try {
        // BANDEJA-RESPONDE (2026-11-22): la ingesta de comentarios/DMs
        // alimenta la bandeja de borradores (tanda + un toque). El poll
        // legacy de community.js queda exportado y sin uso programado:
        // la cola vieja deja de llenarse; sus endpoints siguen vivos.
        // (LOTE BANDEJA-AL-TIEMPO · 2026-12-02) La cadencia era dos
        // veces por día (9:00 y 18:00) y ese era el atraso del
        // incidente de @confesionesdelagente1_: el mensaje entró el
        // 1/12 a las 15:30 y su borrador nació recién en la corrida
        // del 2/12 a las 9:00. «Tenemos que leer inmediatamente
        // cuando nos mandan un mensaje» (el dueño): la ingesta pasa
        // a cada 5 minutos — el borrador nace en la misma pasada que
        // detecta el mensaje; latencia real, a lo sumo ~5 minutos
        // desde que entra (más lo que dura la pasada). Es la
        // cadencia corta sostenible contra la API de Instagram
        // (~7 llamadas por cuenta y pasada, bajo el límite por
        // token); no hay webhooks en esta arquitectura: la lectura
        // es por polling. Y lo que la pasada detecta ya viejo NO se
        // resucita con borrador (la regla vive en bandeja.js,
        // BANDEJA-AL-TIEMPO).
        require('./bandeja').pollBandeja(db, proBandejaDeps(db))
          .catch((e) => console.error('[bandeja]', e.message));
      } catch (e) { console.error('[bandeja] no se pudo ejecutar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Bandeja (borradores): cada 5 minutos');
  } catch (e) { console.error('[community] no se pudo programar:', e.message); }
  try {
    cron.schedule('0 8 * * *', () => {
      try {
        require('./reactive').checkReactive(db, proReactiveDeps(db))
          .catch((e) => console.error('[reactive]', e.message));
      } catch (e) { console.error('[reactive] no se pudo ejecutar:', e.message); }
    }, { timezone: 'America/Argentina/Buenos_Aires' });
    console.log('[posta] Contenido reactivo: 8:00 (Buenos Aires)');
  } catch (e) { console.error('[reactive] no se pudo programar:', e.message); }

  // --- Posty dogfood: Posty como su propio primer cliente ---
  // Lun–vie publica en DOGFOOD_POST_TIME (default 18:00, DOGFOOD_TZ).
  // Generador: cada hora genera el draft del día con scheduled_for (si es
  // día de semana y falta >30min para el slot). Ticker cada minuto: notifica
  // en T-1min (push → email → badge) y auto-publica en T+2h sin respuesta.
  // Sáb/dom: cero ruido.
  const DOGFOOD_TZ = process.env.DOGFOOD_TZ || 'America/Argentina/Buenos_Aires';
  try {
    cron.schedule('7 * * * *', () => {
      try {
        require('./dogfood').generateDogfoodSlot(db, { mediaDir: PRO_MEDIA_DIR })
          .catch((e) => console.error('[dogfood]', e.message));
      } catch (e) { console.error('[dogfood] no se pudo generar:', e.message); }
    }, { timezone: DOGFOOD_TZ });
    console.log('[posta] Dogfood generador: cada hora, lun–vie (' + DOGFOOD_TZ + ')');
  } catch (e) { console.error('[dogfood] no se pudo programar el generador:', e.message); }
  try {
    cron.schedule('* * * * *', () => {
      try {
        require('./dogfood').tickDogfood(db, {
          mediaDir: PRO_MEDIA_DIR,
          publishFn: (d, post) => publishSinglePost(d, post, { house: true }),
        }).catch((e) => console.error('[dogfood] tick:', e.message));
      } catch (e) { console.error('[dogfood] no se pudo ejecutar el tick:', e.message); }
    }, { timezone: DOGFOOD_TZ });
    console.log('[posta] Dogfood ticker: cada minuto (' + DOGFOOD_TZ + ')');
  } catch (e) { console.error('[dogfood] no se pudo programar el ticker:', e.message); }
}

// ---------------------------------------------------------------------------
// Deps compartidas para stories/community/reactive (scheduler).
// Todo con db directo: sin dependencia de server.js (evita circulares).
// ---------------------------------------------------------------------------
const PRO_MEDIA_DIR = process.env.MEDIA_DIR || path.join(__dirname, 'data', 'media');

function proBrandOf(db, uid) {
  let business = '', bgHex = '#0A1E33', logoAbs = null;
  try {
    const p = db.prepare('SELECT business_name FROM profiles WHERE user_id = ?').get(uid) || {};
    business = String(p.business_name || '');
  } catch (e) {}
  try {
    const s = db.prepare('SELECT brand_colors FROM settings WHERE user_id = ?').get(uid) || {};
    const m = String(s.brand_colors || '').match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/);
    if (m) bgHex = m[0];
  } catch (e) {}
  try {
    const r = db.prepare(
      `SELECT file_path FROM assets WHERE user_id = ? AND kind = 'logo' ORDER BY id ASC LIMIT 1`).get(uid);
    const ap = r && path.join(PRO_MEDIA_DIR, path.basename(String(r.file_path || '')));
    if (ap && fs.existsSync(ap)) logoAbs = ap;
  } catch (e) {}
  return { business, bgHex, textHex: '#FFFFFF', logoAbs };
}

function proBusinessOf(db, uid) {
  try {
    return String((db.prepare('SELECT business_name FROM profiles WHERE user_id = ?').get(uid) || {}).business_name || '');
  } catch (e) { return ''; }
}

function proStoryDeps(db) {
  return {
    mediaDir: PRO_MEDIA_DIR,
    getBrand: (uid) => proBrandOf(db, uid),
    getCtx: (uid) => {
      const ctx = {};
      // (STORY-LANG, Juli 2026-12-09 — id 875) El idioma de la cuenta
      // entra al ctx de la story: sin esto, las plantillas de stories.js
      // salían siempre en español y la cuenta EN publicó en español.
      try {
        const u = db.prepare('SELECT lang FROM users WHERE id = ?').get(uid) || {};
        ctx.lang = u.lang === 'en' ? 'en' : 'es';
      } catch (e) {}
      try {
        const p = db.prepare(
          `SELECT caption, image_path, source_topic, intent FROM posts WHERE user_id = ? AND media_type = 'image'
           AND date(created_at) = date('now') ORDER BY id DESC LIMIT 1`).get(uid);
        if (p) {
          ctx.postCaption = String(p.caption || '').split('\n')[0];
          // (v231) El repost diario usa el MISMO titular chequeado que la
          // gemela: si la fuente no pasa el lint, no hay repost ese día.
          try {
            const S = require('./stories');
            const chk = S.twinSourceCheck(p, S.twinContextFor(db, uid));
            if (chk.ok) ctx.postHeadline = chk.headline;
          } catch (e) {}
          const abs = p.image_path && p.image_path.startsWith('/media/')
            ? path.join(PRO_MEDIA_DIR, path.basename(p.image_path)) : null;
          if (abs && fs.existsSync(abs)) ctx.postImageAbs = abs;
        }
      } catch (e) {}
      // (LINK-STORIES v1545) El link de las historias sale del
      // fundamento: la gemela diaria y la cuenta regresiva lo dibujan
      // como pastilla (stories.js lo pasa solo en esos dos tipos).
      try {
        const dr = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(uid);
        const dna = dr && dr.dna_json ? JSON.parse(dr.dna_json) : {};
        ctx.linkUrl = String(dna.story_link_url || dna.website_url || '').trim();
        ctx.linkLabel = String(dna.story_link_label || '').trim();
      } catch (e) {}
      return ctx;
    },
  };
}

function proCommunityDeps(db) {
  let brief = null, cstyle = null;
  try { brief = require('./client-brief'); } catch (e) {}
  try { cstyle = require('./caption-style'); } catch (e) {}
  return {
    getBriefBlock: (uid) => { try { return brief.briefBlockFor(db, uid); } catch (e) { return ''; } },
    getStyleBlock: (uid) => {
      try { return cstyle.captionStyleBlock(cstyle.getCaptionStyle(db, uid)); }
      catch (e) { return ''; }
    },
    getBusiness: (uid) => proBusinessOf(db, uid),
    getApiKey: (uid) => {
      try {
        const s = db.prepare('SELECT openai_key FROM settings WHERE user_id = ?').get(uid) || {};
        return s.openai_key || process.env.OPENAI_API_KEY || '';
      } catch (e) { return process.env.OPENAI_API_KEY || ''; }
    },
    // Atención = plan Total: sin la feature, el poll ni mira la cuenta
    // (fail-closed si plan-gate no carga o el gate falla).
    planFilter: (uid) => {
      try { return require('./plan-gate').planGate(db, uid, 'atencion').ok; }
      catch (e) { return false; }
    },
  };
}

// BANDEJA-RESPONDE (2026-11-22): deps del poll de la bandeja. El
// borrador nace del MISMO redactor con fundamento del cuidado
// (careSuggestFn → generator.suggestReplyDetailed): si el dato no está
// en el fundamento, el ítem entra marcado «falta el dato», jamás
// inventado. El aviso es UNO por tanda (lo dispara bandeja.js vía
// notify cuando la tanda gana su primer ítem pendiente).
function proBandejaDeps(db) {
  return {
    credsOf: (uid) => {
      try {
        const s = db.prepare('SELECT ig_user_id, ig_access_token FROM settings WHERE user_id = ?').get(uid) || {};
        const p = db.prepare('SELECT ig_username FROM profiles WHERE user_id = ?').get(uid) || {};
        return { igUserId: s.ig_user_id || '', accessToken: s.ig_access_token || '', igUsername: p.ig_username || '' };
      } catch (e) { return { igUserId: '', accessToken: '', igUsername: '' }; }
    },
    suggestFn: (uid) => careSuggestFn(db, uid),
    apiKeyOf: (uid) => {
      try {
        const s = db.prepare('SELECT openai_key FROM settings WHERE user_id = ?').get(uid) || {};
        return s.openai_key || process.env.OPENAI_API_KEY || '';
      } catch (e) { return process.env.OPENAI_API_KEY || ''; }
    },
    planFilter: (uid) => {
      try { return require('./plan-gate').planGate(db, uid, 'atencion').ok; }
      catch (e) { return false; }
    },
    notify: (uid, info) => {
      try {
        require('./push').sendPush(uid, {
          title: 'Posty',
          body: info && info.n > 1 ? `Ya tenés ${info.n} respuestas listas para aprobar` : 'Ya tenés respuestas listas para aprobar',
          url: '/#/app/notificaciones',
          data: { bandeja_tanda: String((info && info.tandaId) || '') },
        }).catch(() => {});
      } catch (e) {}
    },
  };
}

// (2026-10-21, cableado Atención Total) Sugerencia de respuesta CON el
// fundamento de la cuenta — espejo del helper de server.js, local al
// scheduler para no crear circulares. Devuelve el objeto detailed de
// generator.js: insights.js lo normaliza y la fila nace 'needs_human'
// cuando el dato no está en el fundamento (nunca se inventa).
function careSuggestFn(db, uid) {
  return async (args, apiKey) => {
    let digest = null, horarios = '', lang = 'es';
    try { digest = require('./client-digest').getDigest(db, uid); } catch (e) {}
    try {
      const dr = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(uid);
      const dna = dr && dr.dna_json ? JSON.parse(dr.dna_json) : {};
      horarios = String(dna.horarios || '');
    } catch (e) {}
    try {
      const u = db.prepare('SELECT lang FROM users WHERE id = ?').get(uid);
      if (u && u.lang === 'en') lang = 'en';
    } catch (e) {}
    return require('./generator').suggestReplyDetailed({ ...args, fundamento: digest, horarios, lang }, apiKey);
  };
}

function proReactiveDeps(db) {
  return {
    mediaDir: PRO_MEDIA_DIR,
    getRubro: (uid) => {
      try { return String((db.prepare('SELECT category FROM profiles WHERE user_id = ?').get(uid) || {}).category || ''); }
      catch (e) { return ''; }
    },
    getBusiness: (uid) => proBusinessOf(db, uid),
    getBrand: (uid) => proBrandOf(db, uid),
    getLocText: (uid) => {
      try {
        const b = require('./client-brief').getBrief(db, uid) || {};
        return String(b.ubicacion || '');
      } catch (e) { return ''; }
    },
    generateImage: async ({ uid, headline, intent }) => {
      try {
        const srv = require('./server'); // lazy: server ya cargó a esta altura
        if (srv && typeof srv.conceptShotGenerate === 'function') {
          const p = await srv.conceptShotGenerate({ uid, idea: headline, tipo: '', intent: intent || null, headline, refs: [] });
          return p || null;
        }
      } catch (e) { console.error('[reactive] imagen IA falló, va tarjeta:', e.message); }
      return null; // ensurePostImage cae a tarjeta de marca / sólido
    },
  };
}

// Nudges proactivos de Posty (chequeo diario). Posty pide por chat lo que
// le falta para hacer mejores posteos: foto del producto > nota de voz >
// referencia de estilo. Nunca repite un kind ya completado. El umbral de
// 6-9 días es aleatorio por ciclo: cada pregunta llega en un momento distinto.
function nudgeMissingFor(db, uid) {
  try {
    const done = new Set(db.prepare(`SELECT kind FROM posty_nudges WHERE user_id = ? AND done_at > 0`).all(uid).map(r => r.kind));
    const photo = db.prepare(`SELECT id FROM assets WHERE user_id = ? AND kind = 'photo' LIMIT 1`).get(uid);
    if (!photo && !done.has('photo')) return 'photo';
    let j = {};
    try { const r = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(uid); j = JSON.parse((r && r.dna_json) || '{}'); } catch (e) {}
    const hasDesc = String(j.descripcion || j.description || j.negocio || j.business_description || '').trim().length > 20;
    if (!hasDesc && !done.has('voice')) return 'voice';
    if (!String(j.inspo || '').trim() && !done.has('inspo')) return 'inspo';
  } catch (e) {}
  return null;
}

async function postyNudgesDaily(db) {
  try { db.exec(`CREATE TABLE IF NOT EXISTS posty_nudges (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
    created_at INTEGER DEFAULT (strftime('%s','now')*1000), shown_at INTEGER DEFAULT 0, done_at INTEGER DEFAULT 0
  )`); } catch (e) {}
  let users = [];
  try { users = db.prepare(`SELECT id FROM users`).all(); } catch (e) { return; }
  const now = Date.now(), DAY = 864e5;
  for (const u of users) {
    try {
      const last = db.prepare(`SELECT MAX(MAX(shown_at, done_at), created_at) AS t FROM posty_nudges WHERE user_id = ?`).get(u.id);
      const lastT = (last && last.t) || 0;
      const gapDays = 6 + Math.random() * 3; // 6-9 días, distinto cada vez
      if (now - lastT < gapDays * DAY) continue;
      const pending = db.prepare(`SELECT id FROM posty_nudges WHERE user_id = ? AND shown_at = 0 AND done_at = 0 LIMIT 1`).get(u.id);
      if (pending) continue;
      const kind = nudgeMissingFor(db, u.id);
      if (!kind) continue;
      db.prepare(`INSERT INTO posty_nudges (user_id, kind) VALUES (?,?)`).run(u.id, kind);
      console.log(`[nudges] nudge "${kind}" creado para usuario ${u.id}`);
    } catch (e) {}
  }
}

// Recordatorio semanal por email (lunes 10:00 Buenos Aires).
// Destinatarios: usuarios con email que NO instalaron la PWA en el teléfono,
// sin opt-out, con cuenta creada hace más de 1 día, en trial o plan activo.
async function sendWeeklyReminders(db) {
  // REGLA DE LOS DOS MOTIVOS (2026-10-25 · spec EMAILS-REGLA-DOS-MOTIVOS):
  // el recordatorio semanal NO clasifica como email — no anuncia una buena
  // noticia ya lograda ni pide un OK sobre algo armado; es un recordatorio,
  // y los recordatorios viven en la app. Su contenido (racha + misión de
  // fotos) ya tiene hogar: la Agenda y el push del ritual de fotos.
  // El envío queda APAGADO en este único punto de corte (cubre el cron y
  // cualquier llamada administrativa). La función y la plantilla se
  // conservan intactas debajo por si el tablero revierte la decisión.
  console.log('[email semanal] envío apagado por la regla de los dos motivos (2026-10-25)');
  return { sent: 0, skipped: 0, failed: 0, disabled: 'regla-dos-motivos' };
  const { emailConfigured, weeklyReminderEmail } = require('./email');
  const streaks = require('./streaks');
  if (!emailConfigured()) {
    console.log('[email semanal] sin RESEND_API_KEY: no se envía nada esta semana');
    return { sent: 0, skipped: 0, failed: 0, unconfigured: true };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const users = db.prepare(`
    SELECT id, email, lang FROM users
    WHERE email IS NOT NULL AND email != ''
      AND COALESCE(pwa_installed, 0) = 0
      AND COALESCE(email_opt_out, 0) = 0
      AND COALESCE(plan_status, 'trial') IN ('trial', 'active')
      AND datetime(created_at) < datetime('now', '-1 day')
  `).all();
  let sent = 0, failed = 0;
  for (const u of users) {
    try {
      const st = getSettings(db, u.id) || {};
      const tz = st.timezone || 'America/Argentina/Buenos_Aires';
      const weekKey = streaks.mondayKeyOf(streaks.tzToday(tz));
      const sk = streaks.publicStreak(db, u.id, weekKey, streaks.tzToday(tz));
      // Misión de fotos de la semana: se genera el lunes y viaja en el email
      let missionShots = null;
      try {
        const { getOrCreateMission } = require('./photo-mission');
        const pm = await getOrCreateMission(db, u.id);
        missionShots = pm.shots;
      } catch (e) { console.error('[email semanal] misión:', e.message); }
      const r = await weeklyReminderEmail(u, base, sk, missionShots);
      if (r && r.ok) sent++; else failed++;
    } catch (e) {
      failed++;
      console.error('[email semanal] falló', u.email, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  console.log(`[email semanal] enviados: ${sent}, fallidos: ${failed}, candidatos: ${users.length}`);
  return { sent, failed };
}

// Nudge diario "ya tenemos tus posteos listos" (todos los días 10:30 Buenos Aires).
// REGLA DE ORO: el mensaje solo se manda si es verdad.
//  - Caso A (borradores sin revisar): el usuario generó pero no revisó hace >24h
//    y no tiene nada programado/publicado en los últimos 7 días → email "listos".
//  - Caso B (semana vacía): sin borradores y sin nada programado → email honesto
//    que NO promete posteos inexistentes, invita a armarlos en 2 minutos.
// Topes anti-spam: sin nudge en los últimos 3 días, respeta email_opt_out,
// solo trial VIGENTE o plan activo, nunca cuentas frenadas (publishing_stopped),
// cuenta con más de 1 día. (LIMPIEZA: trials vencidos y cuentas frenadas quedan
// fuera del barrido — gap real: Mili recibió el nudge con el trial vencido.)
async function sendContentNudges(db) {
  const { emailConfigured, draftsNudgeEmail, emptyWeekEmail } = require('./email');
  if (!emailConfigured()) {
console.log('[nudges] sin RESEND_API_KEY: <redacted>');
    return { sent: 0, skipped: 0 };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const users = db.prepare(`
    SELECT u.id, u.email, u.lang, u.plan_status, u.trial_ends_at, u.trial_extended_until, u.created_at, u.trial_started_at, p.business_name FROM users u
    LEFT JOIN profiles p ON p.user_id = u.id
    WHERE u.email IS NOT NULL AND u.email != ''
      AND COALESCE(u.is_guest, 0) = 0
      AND COALESCE(u.email_opt_out, 0) = 0
      AND COALESCE(u.publishing_stopped, 0) = 0
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
      AND datetime(u.created_at) < datetime('now', '-1 day')
      AND NOT EXISTS (
        SELECT 1 FROM nudges n
        WHERE n.user_id = u.id AND datetime(n.sent_at) > datetime('now', '-3 days')
      )
  `).all();
  let sent = 0, skipped = 0;
  for (const u of users) {
    try {
      // LIMPIEZA: un trial vencido NO recibe el nudge. Misma matemática que
      // la guarda de publicación (trialExpiryEffectiveEnd, definida más abajo
      // en este archivo): fin efectivo = extensión vigente si la hay, si no
      // el menor entre trial_ends_at y created_at + 3 días. Sin dato (fin 0)
      // NO se excluye (fail-open, igual que trialActiveForNudge en
      // first-publish-nudge.js): el nudge no publica nada, así que no se
      // copia el fail-closed de la guarda de publicación. El plan NULL se
      // trata como trial, igual que el filtro SQL de arriba.
      if ((u.plan_status || 'trial') === 'trial') {
        const end = trialExpiryEffectiveEnd(u, Date.now());
        if (end > 0 && end <= Date.now()) { skipped++; continue; }
      }
      // ¿Tiene algo programado o publicado en los últimos 7 días? → está al día, no molestar
      const live = db.prepare(`
        SELECT COUNT(*) AS c FROM posts
        WHERE user_id = ? AND status IN ('scheduled', 'publishing', 'published')
          AND COALESCE(scheduled_at, published_at, created_at) > datetime('now', '-7 days')
      `).get(u.id).c;
      if (live > 0) { skipped++; continue; }
      // Borradores generados hace más de 24h y todavía sin revisar
      const drafts = db.prepare(`
        SELECT COUNT(*) AS c FROM posts
        WHERE user_id = ? AND status = 'draft'
          AND datetime(created_at) < datetime('now', '-1 day')
      `).get(u.id).c;
      const name = (u.business_name || '').trim() || u.email.split('@')[0];
      if (drafts > 0) {
        // REGLA DE LOS DOS MOTIVOS (2026-10-25): este email pide SU OK
        // sobre una semana YA armada → la decisión viaja DENTRO del
        // email, con un toque: link firmado /aprobar (el mismo mecanismo
        // de la Carta, v431). Solo se ofrece si los borradores son de la
        // semana corriente o una futura — una semana pasada ya no se
        // aprueba (la landing lo dice honestamente; acá ni se ofrece).
        let approveUrl = '';
        try {
          const wk = db.prepare(`
            SELECT week_key FROM posts
            WHERE user_id = ? AND status = 'draft' AND week_key IS NOT NULL AND week_key != ''
            GROUP BY week_key ORDER BY COUNT(*) DESC, MAX(created_at) DESC LIMIT 1
          `).get(u.id);
          if (wk && wk.week_key) {
            const st = getSettings(db, u.id) || {};
            const tz = st.timezone || 'America/Argentina/Buenos_Aires';
            const streaks = require('./streaks');
            const curMon = streaks.mondayKeyOf(streaks.tzToday(tz));
            if (String(wk.week_key) >= curMon) {
              const { signApproveWeekLink } = require('./approval');
              approveUrl = `${base}/aprobar/${signApproveWeekLink(u.id, wk.week_key)}`;
            }
          }
        } catch (e) { console.error('[nudges] link de aprobación:', e.message); }
        // LOTE EMAIL-LINDO (v621): traer los borradores viejos para las
        // previews del email (misma condición del conteo: draft, >24h).
        // Orden: con fecha primero (cronológico), sin fecha al final; así
        // la primera tarjeta es el pendiente con fecha más vieja.
        let draftRows = [];
        try {
          draftRows = db.prepare(`
            SELECT caption, image_path, media_type, scheduled_at, created_at FROM posts
            WHERE user_id = ? AND status = 'draft'
              AND datetime(created_at) < datetime('now', '-1 day')
            ORDER BY (scheduled_at IS NULL), scheduled_at ASC, created_at ASC
          `).all(u.id);
        } catch (e) { console.error('[nudges] borradores preview:', e.message); }
        let tzMail = 'America/Argentina/Buenos_Aires';
        try { tzMail = (getSettings(db, u.id) || {}).timezone || tzMail; } catch (e) {}
        const draftsForMail = draftRows.map((row) => {
          let img = '';
          const mp = String(row.image_path || '');
          // Solo image/carousel tienen foto usable: un video trae el mp4
          // en image_path y jamás debe salir como <img>.
          if ((row.media_type === 'image' || row.media_type === 'carousel') && mp) {
            img = /^https?:\/\//i.test(mp)
              ? mp.replace(/https?:\/\/(www\.)?(postahacetodo|postyhacetodo)\.com/i, 'https://postycommunitymanager.com')
              : base + (mp.startsWith('/') ? mp : '/' + mp);
          }
          return { img, caption: row.caption || '', when: row.scheduled_at || null };
        });
        const r = await draftsNudgeEmail({ email: u.email, name, count: drafts, lang: u.lang, approveUrl, drafts: draftsForMail, tz: tzMail }, base);
        if (r && r.ok) {
          db.prepare(`INSERT INTO nudges (user_id, kind) VALUES (?, 'drafts')`).run(u.id);
          sent++;
        }
      } else {
        // REGLA DE LOS DOS MOTIVOS (2026-10-25): el email de «semana
        // vacía» NO clasifica — nada se logró todavía y no hay ningún
        // OK que pedir; es una invitación a generar, y las invitaciones
        // viven en la app (bloque de la semana + chat de Posty). Ya no
        // sale por email: se cuenta como omitido y NO se registra nudge
        // (no se envió nada).
        skipped++;
      }
    } catch (e) {
      console.error('[nudges] error con usuario', u.id, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  console.log(`[nudges] enviados: ${sent}, omitidos (al día): ${skipped}, candidatos: ${users.length}`);
  return { sent, skipped };
}

// Email "tu semana te está esperando" (abandono de trial, 2026-09-30).
// Candidatos: trial_cache con email, sin aviso enviado, generado hace 24-30h
// (created_at en MILISEGUNDOS unix), y cuyo email NO exista en users
// (si se registró, no se molesta). UN solo email por lead: abandon_sent = 1
// se setea ANTES de enviar (idempotencia ante doble corrida del cron).
async function sendTrialAbandonEmails(db) {
  // APAGADO (2026-10-25 · REGLA DE LOS DOS MOTIVOS, ambiguo A6): el email
  // al lead de /prueba que no volvió NO clasifica — no es una buena
  // noticia ni pide su OK — y deja de enviarse, sin reemplazo. Función y
  // plantilla (trialAbandonEmail) conservadas por si el tablero revierte.
  console.log('[abandono] email apagado por la regla de los dos motivos (2026-10-25)');
  return { sent: 0, skipped: 0, disabled: 'regla-dos-motivos' };
  const { emailConfigured, trialAbandonEmail } = require('./email');
  if (!emailConfigured()) {
    console.log('[abandono] sin RESEND_API_KEY: no se envía nada');
    return { sent: 0, skipped: 0 };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const now = Date.now();
  const lo = now - 30 * 3600 * 1000, hi = now - 24 * 3600 * 1000;
  let leads = [];
  try {
    leads = db.prepare(`
      SELECT ig, email, payload FROM trial_cache
      WHERE email IS NOT NULL AND email != ''
        AND COALESCE(abandon_sent, 0) = 0
        AND created_at >= ? AND created_at <= ?
    `).all(lo, hi);
  } catch (e) { console.error('[abandono] candidatos:', e.message); return { sent: 0, skipped: 0 }; }
  let sent = 0, skipped = 0;
  for (const l of leads) {
    try {
      const email = String(l.email || '').trim().toLowerCase();
      // Se registró con ese email → no molestar (y no reintentar mañana)
      const inUsers = db.prepare('SELECT id FROM users WHERE email = ? LIMIT 1').get(email);
      if (inUsers) {
        db.prepare('UPDATE trial_cache SET abandon_sent = 1 WHERE ig = ?').run(l.ig);
        skipped++;
        continue;
      }
      let biz = '';
      let pLang = '';
      try {
        const pl = JSON.parse(l.payload || '{}');
        biz = String(pl.business || '').trim();
        // (v373 · paridad) El lead no tiene cuenta: su idioma es el de su
        // prueba, guardado en el payload (las pruebas EN guardan lang='en').
        if (pl.lang === 'en') pLang = 'en';
      } catch (e) {}
      const link = pLang === 'en'
        ? `${base}/en/prueba?ig=${encodeURIComponent(l.ig)}`
        : `${base}/prueba?ig=${encodeURIComponent(l.ig)}`;
      // Idempotencia: marcar ANTES de enviar (si el envío falla, no se reintenta:
      // es un único aviso, no una notificación crítica).
      db.prepare('UPDATE trial_cache SET abandon_sent = 1 WHERE ig = ?').run(l.ig);
      const r = await trialAbandonEmail({ email }, base, biz, link, pLang);
      if (r && r.ok) sent++;
      else console.error('[abandono] no se pudo enviar a', email);
    } catch (e) {
      console.error('[abandono] lead', l.ig, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  if (sent || skipped || leads.length) console.log(`[abandono] enviados: ${sent}, omitidos (ya registrados): ${skipped}, candidatos: ${leads.length}`);
  return { sent, skipped };
}

// Fin efectivo de la prueba (réplica de trialEffectiveEnd en server.js):
// respeta la política vigente (TRIAL_DAYS desde la creación), aunque la cuenta
// se haya creado cuando la prueba duraba más; si hay extensión manual de
// soporte vigente, manda ella.
const TRIAL_DAYS_LOCAL = 3;
function trialExpiryEffectiveEnd(u, now) {
  // (LOTE PRUEBA-CONECTA) Prueba nacida pendiente (trial_started_at = 0):
  // el reloj arranca en la conexión de Instagram — no vence ni se pausa
  // nada hasta ese momento. Sin la columna en la fila, lo de siempre.
  if (u && u.trial_started_at !== undefined && u.trial_started_at !== null && Number(u.trial_started_at) === 0) return Infinity;
  const tEnds = u.trial_ends_at || 0;
  if (!tEnds) return 0;
  // Tope de política: desde el arranque real del reloj (la conexión) en
  // las cuentas nuevas; en las viejas el backfill dejó el arranque =
  // created_at y el tope es el de siempre.
  const startedMs = u && Number(u.trial_started_at) > 0 ? Number(u.trial_started_at) : 0;
  const cMs = startedMs || Date.parse(String(u.created_at || '').replace(' ', 'T') + 'Z');
  const policyEnd = cMs ? cMs + TRIAL_DAYS_LOCAL * 86400000 : Infinity;
  const base = Math.min(tEnds, policyEnd);
  const ext = u.trial_extended_until || 0;
  if (ext > now) return Math.max(base, ext);
  return base;
}

// Email "mañana se termina tu prueba" (paywall, 2026-09-30).
// Candidatos: plan trial, con email, sin opt-out, sin aviso previo y con
// trial_ends_at. Se envía solo si el fin efectivo cae en [now+20h, now+28h].
// trial_expiry_email_sent = 1 se setea ANTES de enviar (un solo intento,
// idempotencia ante doble corrida del cron).
async function sendTrialExpiryEmails(db) {
  // APAGADO (2026-10-25 · A5): el aviso «vence mañana» quedó REEMPLAZADO
  // por el aviso de cierre de prueba (sendTrialCloseNotices, abajo): un
  // solo aviso cuando la prueba TERMINA sin compra, por push si la
  // persona lo habilitó o por email de respaldo — los dos jamás.
  console.log('[vence-mañana] apagado: reemplazado por el aviso de cierre de prueba (2026-10-25)');
  return { sent: 0, skipped: 0, disabled: 'regla-dos-motivos' };
  const { emailConfigured, trialExpiryEmail } = require('./email');
  if (!emailConfigured()) {
    console.log('[vence-mañana] sin RESEND_API_KEY: no se envía nada');
    return { sent: 0, skipped: 0 };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const now = Date.now();
  const lo = now + 20 * 3600 * 1000, hi = now + 28 * 3600 * 1000;
  let users = [];
  try {
    users = db.prepare(`
      SELECT id, email, lang, trial_ends_at, trial_extended_until, created_at
      FROM users
      WHERE COALESCE(plan_status, 'trial') = 'trial'
        AND email IS NOT NULL AND email != ''
        AND COALESCE(email_opt_out, 0) = 0
        AND COALESCE(trial_expiry_email_sent, 0) = 0
        AND trial_ends_at IS NOT NULL
    `).all();
  } catch (e) { console.error('[vence-mañana] candidatos:', e.message); return { sent: 0, skipped: 0 }; }
  let sent = 0, skipped = 0;
  for (const u of users) {
    try {
      const end = trialExpiryEffectiveEnd(u, now);
      if (!end || end < lo || end > hi) { skipped++; continue; }
      db.prepare('UPDATE users SET trial_expiry_email_sent = 1 WHERE id = ?').run(u.id);
      const r = await trialExpiryEmail({ email: u.email, lang: u.lang }, base);
      if (r && r.ok) { sent++; console.log(`[vence-mañana] email enviado a ${u.email}`); }
      else console.error('[vence-mañana] no se pudo enviar a', u.email);
    } catch (e) {
      console.error('[vence-mañana] usuario', u.id, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  if (sent || skipped || users.length) console.log(`[vence-mañana] enviados: ${sent}, omitidos (fuera de ventana): ${skipped}, candidatos: ${users.length}`);
  return { sent, skipped };
}

// AVISO DE CIERRE DE PRUEBA (2026-10-25 · A5, reemplaza al «vence mañana»).
// Cuando la prueba TERMINA sin compra sale UN SOLO aviso, en el momento
// del cierre: personal, con su negocio y su semana («tu semana quedó lista
// y guardada; te espera si te sumás» — es verdad: su fundamento viaja a la
// cuenta). Canal ÚNICO elegido por disponibilidad: push si la persona lo
// habilitó al probar; email SOLO como respaldo si no tiene push; los dos
// JAMÁS. Sin descuento inventado, sin escasez falsa, sin secuencia
// posterior: si no responde, silencio.
// Idempotencia durable: users.trial_closed_notified se marca ANTES de
// avisar (sin registro no hay promesa — y tampoco duplicados).
function ensureTrialClosedColumn(db) {
  try {
    const cols = db.prepare('PRAGMA table_info(users)').all();
    if (!cols.some((c) => c.name === 'trial_closed_notified')) {
      db.exec('ALTER TABLE users ADD COLUMN trial_closed_notified INTEGER NOT NULL DEFAULT 0');
    }
  } catch (e) { console.error('[cierre-prueba] columna:', e.message); }
}

async function sendTrialCloseNotices(db) {
  ensureTrialClosedColumn(db);
  // (LOTE PRUEBA-ENTRADA-DIRECTA) Los invitados NO reciben este aviso:
  // no tienen email real (el placeholder nunca se usa) y su cierre lo
  // cubre el nudge de invitado en chat (+ push si aceptó). El esquema
  // de invitados se asegura primero (mismo patrón que la columna).
  try { require('./guest-trial').ensureSchema(db); } catch (e) {}
  const { emailConfigured, trialClosedEmail } = require('./email');
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const now = Date.now();
  let users = [];
  try {
    users = db.prepare(`
      SELECT u.id, u.email, u.lang, u.client_name AS name,
             u.trial_ends_at, u.trial_extended_until, u.created_at, u.trial_started_at,
             COALESCE(u.email_opt_out, 0) AS email_opt_out,
             COALESCE(p.business_name, '') AS biz
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE COALESCE(u.plan_status, 'trial') = 'trial'
        AND COALESCE(u.is_guest, 0) = 0
        AND u.trial_ends_at IS NOT NULL
        AND COALESCE(u.trial_closed_notified, 0) = 0
        AND EXISTS (SELECT 1 FROM posts WHERE user_id = u.id)
    `).all();
  } catch (e) { console.error('[cierre-prueba] candidatos:', e.message); return { sent: 0, push: 0, email: 0, skipped: 0 }; }
  let sentPush = 0, sentEmail = 0, skipped = 0;
  for (const u of users) {
    try {
      const end = trialExpiryEffectiveEnd(u, now);
      // La semana prometida existe (EXISTS posts), pero el cierre efectivo
      // todavía no llegó (extensión vigente, política) → no es cierre aún.
      if (!end || end > now) { skipped++; continue; }
      // Marca durable ANTES de avisar: una única vez por cuenta.
      db.prepare('UPDATE users SET trial_closed_notified = 1 WHERE id = ?').run(u.id);
      const lang = u.lang === 'en' ? 'en' : 'es';
      let hasPush = 0;
      try { hasPush = db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?').get(u.id).n; } catch (e) {}
      if (hasPush > 0) {
        // Canal elegido: PUSH. El email NO sale (los dos jamás), aunque la
        // entrega push falle: la elección de canal es por disponibilidad.
        const { sendPush } = require('./push');
        const r = await sendPush(u.id, {
          title: lang === 'en' ? 'Your week is saved 💙' : 'Tu semana quedó guardada 💙',
          body: lang === 'en'
            ? 'Your trial ended — your week is ready and saved, waiting for you if you join.'
            : 'Tu prueba terminó — tu semana quedó lista y guardada, y te espera si te sumás.',
          url: '/#/app/schedule',
        });
        if (r && r.ok) { sentPush++; try { require('./push-oficina')._log(db, { user_id: u.id, agente: 'posty', motivo: 'cierre_prueba', titulo: 'Tu semana quedó guardada', cuerpo: '', url: '/#/app/schedule', estado: 'enviada', causa: 'cierre_prueba_a5' }); } catch (e) {} }
        else console.log(`[cierre-prueba] push sin entrega a usuario ${u.id}:`, (r && r.reason) || 'sin_motivo');
      } else if (u.email && !u.email_opt_out && emailConfigured()) {
        // Respaldo: EMAIL (con la cara, vía trialClosedEmail).
        const r = await trialClosedEmail({ email: u.email, name: u.name, lang: u.lang, biz: u.biz }, base);
        if (r && r.ok) { sentEmail++; try { require('./push-oficina')._log(db, { user_id: u.id, agente: 'posty', motivo: 'cierre_prueba', titulo: 'Tu semana quedó guardada', cuerpo: '', url: '/#/app/schedule', estado: 'enviada', causa: 'cierre_prueba_a5_email' }); } catch (e) {} }
        else console.error('[cierre-prueba] no se pudo enviar a', u.email);
      } else {
        // Sin push y sin email usable: queda marcado; silencio (sin canal
        // no hay aviso posible, y no se reintenta para siempre).
        skipped++;
      }
    } catch (e) {
      console.error('[cierre-prueba] usuario', u.id, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar los proveedores
  }
  if (sentPush || sentEmail || skipped || users.length) {
    console.log(`[cierre-prueba] push: ${sentPush}, email: ${sentEmail}, omitidos: ${skipped}, candidatos: ${users.length}`);
  }
  return { sent: sentPush + sentEmail, push: sentPush, email: sentEmail, skipped };
}

// Email día 2 "publicá tu primero" (2026-09-30, mejora "garantizar el primer posteo").
// Candidatos: cuenta creada hace 20-52h, con email, sin opt-out, trial o plan
// activo (y trial EFECTIVAMENTE vigente vía schedCanPublish), con 0 posteos
// publicados. UN solo email por cuenta: la fila nudges(kind='first_publish')
// se inserta ANTES de enviar (idempotencia ante doble corrida del cron) y de
// paso frena 3 días los nudges de contenido (anti-spam).
// Se saltea a quien recibió el nudge de chat hace menos de 24h
// (first_publish_nudged_at): no queremos el mismo "publicá tu primero" dos
// veces en el mismo día por dos canales.
async function sendFirstPublishEmails(db) {
  // APAGADO (2026-10-25 · REGLA DE LOS DOS MOTIVOS, ambiguo A4): el email
  // «Primer posteo día 2» NO clasifica — no es una buena noticia lograda
  // ni pide su OK — y deja de enviarse. El hito conserva SOLO su nudge de
  // chat (firstPublishNudge, cron 12:00, intacto). Función y plantilla
  // (firstPublishNudgeEmail) conservadas por si el tablero revierte.
  console.log('[primer-posteo] email apagado por la regla de los dos motivos (2026-10-25)');
  return { sent: 0, skipped: 0, disabled: 'regla-dos-motivos' };
  const { emailConfigured, firstPublishNudgeEmail } = require('./email');
  if (!emailConfigured()) {
    console.log('[primer-posteo] sin RESEND_API_KEY: no se envía nada');
    return { sent: 0, skipped: 0 };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  let users = [];
  try {
    users = db.prepare(`
      SELECT id, email, lang, client_name AS name, created_at
      FROM users
      WHERE email IS NOT NULL AND email != ''
        AND COALESCE(email_opt_out, 0) = 0
        AND COALESCE(plan_status, 'trial') IN ('trial', 'active')
        AND datetime(created_at) >= datetime('now', '-52 hours')
        AND datetime(created_at) <= datetime('now', '-20 hours')
        AND (COALESCE(first_publish_nudged_at, '') = ''
             OR datetime(first_publish_nudged_at) <= datetime('now', '-1 day'))
        AND NOT EXISTS (SELECT 1 FROM nudges WHERE user_id = users.id AND kind = 'first_publish')
        AND NOT EXISTS (SELECT 1 FROM posts WHERE user_id = users.id AND status = 'published')
    `).all();
  } catch (e) { console.error('[primer-posteo] candidatos:', e.message); return { sent: 0, skipped: 0 }; }
  let sent = 0, skipped = 0;
  for (const u of users) {
    try {
      // Trial vencido de verdad → no molestar (el aviso de pausa ya salió).
      if (!schedCanPublish(db, u.id)) { skipped++; continue; }
      let drafts = 0;
      try { drafts = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND status = 'draft'`).get(u.id).n || 0; } catch (e) {}
      // Idempotencia: marcar ANTES de enviar.
      db.prepare(`INSERT INTO nudges (user_id, kind) VALUES (?, 'first_publish')`).run(u.id);
      const nm = String(u.name || '').trim() || String(u.email || '').split('@')[0];
      const r = await firstPublishNudgeEmail({ email: u.email, name: nm, drafts, lang: u.lang }, base);
      if (r && r.ok) { sent++; console.log(`[primer-posteo] email enviado a ${u.email}`); }
      else console.error('[primer-posteo] no se pudo enviar a', u.email);
    } catch (e) {
      console.error('[primer-posteo] usuario', u.id, e.message);
    }
    await new Promise((r) => setTimeout(r, 400)); // no saturar el proveedor
  }
  if (sent || skipped || users.length) console.log(`[primer-posteo] enviados: ${sent}, omitidos (trial vencido): ${skipped}, candidatos: ${users.length}`);
  return { sent, skipped };
}

// Reporte semanal de resultados (domingo 19:30 Buenos Aires).
// A cada usuario con posteos publicados en los últimos 7 días: alcance, likes
// y mejor posteo. La prueba visible de que Posta funciona.
async function sendWeeklyReports(db) {
  const { emailConfigured, weeklyReportEmail } = require('./email');
  const { getCreds, fetchMediaInsights } = require('./insights');
  if (!emailConfigured()) {
    console.log('[reporte semanal] sin RESEND_API_KEY: <redacted>');
    return { sent: 0 };
  }
  const base = (process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const users = db.prepare(`
    SELECT DISTINCT u.id, u.email, u.lang, u.client_name AS name FROM users u
    JOIN posts p ON p.user_id = u.id
    WHERE p.status = 'published'
      AND datetime(p.published_at) >= datetime('now', '-7 days')
      AND u.email IS NOT NULL AND u.email != ''
      AND COALESCE(u.is_guest, 0) = 0
      AND COALESCE(u.email_opt_out, 0) = 0
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  let sent = 0;
  for (const u of users) {
    try {
      const creds = getCreds(db, u.id);
      const posts = db.prepare(`
        SELECT id, caption, image_path, media_type, ig_media_id, published_at FROM posts
        WHERE user_id = ? AND status = 'published'
          AND datetime(published_at) >= datetime('now', '-7 days')
          AND COALESCE(ig_media_id, '') != '' AND ig_media_id NOT LIKE 'demo_%'
        ORDER BY published_at DESC LIMIT 10
      `).all(u.id);
      if (!posts.length) continue;
      const rows = [];
      for (const p of posts) {
        let m = db.prepare('SELECT reach, likes, comments, saved FROM post_metrics WHERE post_id = ?').get(p.id);
        if (creds) {
          try {
            const fresh = await fetchMediaInsights(p.ig_media_id, creds.accessToken);
            db.prepare(`INSERT INTO post_metrics (post_id, reach, likes, comments, saved, fetched_at)
                        VALUES (?,?,?,?,?,datetime('now'))
                        ON CONFLICT(post_id) DO UPDATE SET reach=excluded.reach, likes=excluded.likes,
                        comments=excluded.comments, saved=excluded.saved, fetched_at=excluded.fetched_at`)
              .run(p.id, fresh.reach, fresh.likes, fresh.comments, fresh.saved);
            m = fresh;
          } catch (e) { console.error('[reporte] métricas post', p.id, e.message); }
        }
        rows.push({ caption: p.caption, image_path: p.image_path, media_type: p.media_type, ...(m || {}) });
        await new Promise((r) => setTimeout(r, 300));
      }
      const r = await weeklyReportEmail({ email: u.email, name: u.name, lang: u.lang }, base, rows);
      if (r && r.ok) sent++;
    } catch (e) {
      console.error('[reporte semanal] falló', u.email, e.message);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  console.log(`[reporte semanal] enviados: ${sent} de ${users.length}`);
  return { sent };
}

// Baja comentarios nuevos de todos los usuarios con IG conectado (2x por día).
async function syncAllComments(db) {
  const { syncComments } = require('./insights');
  const users = db.prepare(`
    SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
    WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  let total = 0;
  for (const u of users) {
    try {
      const st = getSettings(db, u.id) || {};
      const apiKey = st.openai_key || process.env.OPENAI_API_KEY || '';
      total += await syncComments(db, u.id, careSuggestFn(db, u.id), apiKey);
    } catch (e) { console.error('[comentarios] usuario', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (total) console.log(`[comentarios] ${total} comentarios nuevos en cola`);
  return { fresh: total };
}

// Mejor horario por cuenta (1x por semana): hora con más seguidores conectados.
async function refreshBestHours(db) {
  const { getCreds, fetchBestHour } = require('./insights');
  const users = db.prepare(`
    SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
    WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  let updated = 0;
  for (const u of users) {
    try {
      const creds = getCreds(db, u.id);
      if (!creds) continue;
      const h = await fetchBestHour(creds.igUserId, creds.accessToken);
      if (h !== null && h !== undefined) {
        db.prepare('UPDATE users SET best_hour = ? WHERE id = ?').run(h, u.id);
        updated++;
      }
    } catch (e) { console.error('[best-hour] usuario', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (updated) console.log(`[best-hour] actualizado para ${updated} usuarios`);
  return { updated };
}

// Learning loop: ingesta diaria de métricas reales (insights de IG) por posteo.
// Solo posteos publicados en los últimos 14 días, con ig_media_id y no ingeridos.
// Nunca rompe: cada posteo va en su propio try/catch.
async function ingestLearningLoop(db) {
  let L, getCreds, fetchMediaInsights;
  try {
    L = require('./learning');
    ({ getCreds, fetchMediaInsights } = require('./insights'));
  } catch (e) { console.error('[learning-ingest] módulos:', e.message); return { ingested: 0 }; }
  let rows = [];
  try {
    rows = db.prepare(`SELECT id, user_id, style_code, intent, hook_id, ig_media_id FROM posts
      WHERE status = 'published' AND learning_ingested = 0 AND ig_media_id != ''
      AND published_at > datetime('now','-14 days') LIMIT 50`).all();
  } catch (e) { console.error('[learning-ingest] query:', e.message); return { ingested: 0 }; }
  let ingested = 0;
  for (const p of rows) {
    try {
      const creds = getCreds(db, p.user_id);
      if (!creds) continue;
      const m = await fetchMediaInsights(p.ig_media_id, creds.accessToken);
      L.recordPerformance(db, { userId: p.user_id, styleCode: p.style_code || '', intent: p.intent || '', hookId: p.hook_id || '', metrics: m || {} });
      db.prepare('UPDATE posts SET learning_ingested = 1 WHERE id = ?').run(p.id);
      ingested++;
    } catch (e) { console.error('[learning-ingest] post', p.id, e.message); }
  }
  if (ingested) console.log(`[learning-ingest] métricas registradas: ${ingested} posteos`);
  return { ingested };
}

// Track B: análisis profundo de Instagram semanal (lunes 9:00 Buenos Aires).
// "Conocer al cliente a fondo": por cada usuario con IG conectado corre
// analyzeInstagramDeep y guarda los learnings en content_learnings.
// 1 llamada GPT por análisis (por usuario), nada en loops calientes.
// Si no hay API key o no hay usuarios, no hace nada. Errores nunca rompen el server.
async function refreshContentLearnings(db) {
  if (!process.env.OPENAI_API_KEY) {
    console.log('[learnings] sin OPENAI_API_KEY: se saltea el análisis esta semana');
    return { updated: 0 };
  }
  const { analyzeInstagramDeep } = require('./instagram');
  const users = db.prepare(`
    SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
    WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
      AND s.ig_access_token IS NOT NULL AND s.ig_access_token != ''
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  if (!users.length) return { updated: 0 };
  let updated = 0;
  for (const u of users) {
    try {
      const st = getSettings(db, u.id) || {};
      const r = await analyzeInstagramDeep(st.ig_user_id, st.ig_access_token);
      if (r && r.learnings) {
        db.prepare(`INSERT INTO content_learnings (user_id, learnings_json, updated_at) VALUES (?, ?, datetime('now'))
          ON CONFLICT(user_id) DO UPDATE SET learnings_json=excluded.learnings_json, updated_at=datetime('now')`)
          .run(u.id, JSON.stringify(r.learnings));
        updated++;
      }
    } catch (e) { console.error('[learnings] usuario', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (updated) console.log(`[learnings] learnings actualizados para ${updated} usuarios`);
  return { updated };
}

// Track 1 "Expertos en información": minería mensual de comentarios de IG.
// Por cada usuario con IG conectado corre mineComments (solo lee) y guarda
// preguntas frecuentes / objeciones / deseos en el ADN con fuente '💬 Comentarios IG'.
// Respeta el cache de 30 días (dna.comments_analyzed_at). 1 llamada GPT por usuario.
// Errores nunca rompen el server.
async function refreshIgComments(db) {
  if (!process.env.OPENAI_API_KEY) {
    console.log('[ig-comments] sin OPENAI_API_KEY: se saltea la minería este mes');
    return { updated: 0 };
  }
  const { mineComments, buildDnaPatch } = require('./ig-comments');
  const FRESH_MS = 30 * 24 * 3600 * 1000;
  const users = db.prepare(`
    SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
    WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
      AND s.ig_access_token IS NOT NULL AND s.ig_access_token != ''
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  if (!users.length) return { updated: 0 };
  let updated = 0;
  for (const u of users) {
    try {
      let dna = {};
      try {
        const row = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(u.id);
        if (row && row.dna_json) { const o = JSON.parse(row.dna_json); dna = (o && typeof o === 'object') ? o : {}; }
      } catch (e) { /* sin ADN: arranca vacío */ }
      const at = dna.comments_analyzed_at || '';
      if (at && (Date.now() - Date.parse(at)) < FRESH_MS) continue; // cache 30 días
      const st = getSettings(db, u.id) || {};
      const r = await mineComments(st.ig_user_id, st.ig_access_token, process.env.OPENAI_API_KEY);
      if (r.error) { console.error('[ig-comments] usuario', u.id, r.error); continue; }
      const patch = buildDnaPatch(dna, r);
      db.prepare(`INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (?, ?, datetime('now'))
        ON CONFLICT(user_id) DO UPDATE SET dna_json=excluded.dna_json, updated_at=datetime('now')`)
        .run(u.id, JSON.stringify({ ...dna, ...patch }));
      updated++;
    } catch (e) { console.error('[ig-comments] usuario', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (updated) console.log(`[ig-comments] comentarios analizados para ${updated} usuarios`);
  return { updated };
}

// Track 5: análisis semanal de historias recientes de IG.
// Por cada usuario con IG conectado: lee las historias de las últimas 24h y
// guarda promos/anuncios en el ADN (fuente '📱 Historias'). Se saltea si ya se
// analizó en los últimos 6 días (evita re-corridas si el cron se retrasa).
// Errores nunca rompen el server.
async function syncStoriesDna(db) {
  const { analyzeStories, storiesDnaPatch } = require('./ig-stories');
  const users = db.prepare(`
    SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
    WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != ''
      AND s.ig_access_token IS NOT NULL AND s.ig_access_token != ''
      AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
  `).all();
  if (!users.length) return { updated: 0 };
  let updated = 0;
  for (const u of users) {
    try {
      const st = getSettings(db, u.id) || {};
      const apiKey = st.openai_key || process.env.OPENAI_API_KEY || '';
      if (!apiKey) continue;
      const cur = readDnaSync(db, u.id);
      const analyzedAt = cur.stories_analyzed_at || '';
      if (analyzedAt && (Date.now() - Date.parse(analyzedAt)) < 6 * 24 * 3600 * 1000) continue;
      const r = await analyzeStories(st.ig_user_id, st.ig_access_token, apiKey);
      if (r && r.ok) {
        writeDnaSync(db, u.id, { ...cur, ...storiesDnaPatch(cur, r) });
        updated++;
      }
    } catch (e) { console.error('[stories] usuario', u.id, e.message); }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (updated) console.log(`[stories] historias analizadas para ${updated} usuarios`);
  return { updated };
}

// ADN local del scheduler (server.js tiene sus propios readDna/writeDna).
function readDnaSync(db, userId) {
  try {
    const r = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(userId);
    if (r && r.dna_json) { const o = JSON.parse(r.dna_json); return (o && typeof o === 'object') ? o : {}; }
  } catch (e) {}
  return {};
}
function writeDnaSync(db, userId, obj) {
  db.prepare(`INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET dna_json=excluded.dna_json, updated_at=datetime('now')`).run(userId, JSON.stringify(obj || {}));
}

// ---------- 🧠 Resumen semanal de conocimiento de Posty ----------
// Lunes 09:00 (Buenos Aires). Para cada usuario con posty_level ≥ 1 cuenta el
// conocimiento NUEVO desde users.posty_digest_at: fotos del brand kit,
// señales 👍/👎, reglas de estilo activadas y fuentes del ADN analizadas.
// Si hay ≥1 item → mensaje en el chat ("🧠 Mirá lo que aprendí esta semana:"
// + 2-3 items concretos). Si no hay nada nuevo → silencio total (nunca un
// mensaje genérico). La marca de agua se actualiza siempre.
const normTs = (s) => String(s || '').trim().replace('T', ' ').slice(0, 19);

function ruleTextToVoseo(t) {
  let s = String(t || '').trim()
    .replace(/^El cliente prefiere /i, 'preferís ')
    .replace(/^Al cliente le sirve /i, 'te sirve ')
    .replace(/^El cliente /i, 'vos ');
  if (!s) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

const DIGEST_SOURCE_PHRASES = [
  ['website_analyzed_at', 'tu web 🌐'],
  ['stories_analyzed_at', 'tus historias 📱'],
  ['fb_analyzed_at', 'tu página de Facebook 📘'],
  ['comments_analyzed_at', 'los comentarios de tu Instagram 💬'],
  ['places_analyzed_at', 'las reseñas de Google ⭐'],
];

function newSourcesSince(db, userId, since) {
  const dna = readDnaSync(db, userId);
  const out = [];
  for (const [field, phrase] of DIGEST_SOURCE_PHRASES) {
    const at = normTs(dna[field]);
    if (at && at > since) out.push(`estudié ${phrase}`);
  }
  return out;
}

// 🎉 Momento WOW semanal (Punto 4, 2026-10-02).
// Lunes 09:30: "tu semana en números". Hace que el usuario piense
// "qué bueno que tengo esto". Solo si publicó al menos 1 posteo.
async function weeklyWowSummary(db) {
  let users = [];
  try {
    users = db.prepare(`
      SELECT DISTINCT u.id, u.email, p.business_name
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE EXISTS (
        SELECT 1 FROM posts 
        WHERE user_id = u.id AND status = 'published'
        AND published_at > datetime('now', '-7 days')
      )
    `).all();
  } catch (e) { console.error('[wow-semanal]', e.message); return; }

  for (const u of users) {
    try {
      const stats = db.prepare(`
        SELECT COUNT(*) AS n, COALESCE(SUM(ig_likes), 0) AS likes,
               COALESCE(SUM(ig_comments), 0) AS comments,
               COALESCE(SUM(ig_reach), 0) AS reach
        FROM posts WHERE user_id = ? AND status = 'published'
        AND published_at > datetime('now', '-7 days')
      `).get(u.id);

      const best = db.prepare(`
        SELECT caption, ig_likes, ig_comments
        FROM posts WHERE user_id = ? AND status = 'published'
        AND published_at > datetime('now', '-7 days')
        ORDER BY (COALESCE(ig_likes, 0) + COALESCE(ig_comments, 0) * 3) DESC LIMIT 1
      `).get(u.id);

      const n = (stats && stats.n) || 0;
      if (!n) continue;

      const name = (u.business_name || '').trim();
      let msg = `🎉 ¡Tu semana en Posty${name ? ', ' + name : ''}!\n\n`;
      msg += `📸 ${n} posteo${n > 1 ? 's' : ''} publicado${n > 1 ? 's' : ''}\n`;
      if (stats.likes > 0) msg += `❤️ ${stats.likes} likes\n`;
      if (stats.comments > 0) msg += `💬 ${stats.comments} comentarios\n`;
      if (stats.reach > 0) msg += `👁️ ${stats.reach} alcance\n`;
      if (best && (best.ig_likes > 0 || best.ig_comments > 0)) {
        const cap = String(best.caption || '').split('\n')[0].slice(0, 60);
        msg += `\n🏆 Tu mejor posteo: "${cap}..."\n`;
        msg += `   ${best.ig_likes || 0} likes, ${best.ig_comments || 0} comentarios`;
      }
      msg += `\n\nSeguimos esta semana 💪`;

      // Guardar en el chat del usuario.
      try {
        db.prepare(`INSERT INTO chat_messages (user_id, role, text) VALUES (?, 'assistant', ?)`)
          .run(u.id, msg);
      } catch (e) {}

      // Push si está suscrito. (sendPushToUser no existe: el push del wow
      // semanal NUNCA salía; la función real es sendPush(userId, {...}).)
      try {
        const { sendPush } = require('./push');
        await sendPush(u.id, {
          title: '🎉 Tu semana en Posty',
          body: `Esta semana publicaste ${n} posteos, uno por día. Tocá para ver cómo te fue.`,
          url: '/#/app/semana',
        });
      } catch (e) {}

      console.log(`[wow-semanal] enviado a usuario ${u.id} (${n} posteos)`);
    } catch (e) {
      console.error(`[wow-semanal] usuario ${u.id}:`, e.message);
    }
  }
}

// 💡 Posty proactivo ESTRATÉGICO (2026-10-02, v2).
// 6 triggers por prioridad: trial, racha, borradores, fotos, winner, oportunidad.
// Cada mensaje tiene un motivo. No hablamos "porque sí".
async function proactiveIdeas(db) {
  const { checkTriggers, logTrigger } = require('./proactive');
  let users = [];
  try {
    users = db.prepare(`
      SELECT u.id
      FROM users u
      WHERE COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
      AND COALESCE(u.proactive_enabled, 1) = 1
    `).all();
  } catch (e) { console.error('[proactivo]', e.message); return; }

  for (const u of users) {
    try {
      const trigger = checkTriggers(db, u.id);
      if (!trigger) continue;

      // Guardar en el chat.
      try {
        db.prepare(`INSERT INTO chat_messages (user_id, role, text) VALUES (?, 'assistant', ?)`)
          .run(u.id, trigger.message);
      } catch (e) {}

      // Push. (sendPush real: el nombre viejo no existía y el push
      // proactivo nunca salía.)
      try {
        const { sendPush } = require('./push');
        await sendPush(u.id, {
          title: trigger.push_title,
          body: trigger.push_body,
          url: '/#/app/chat',
        });
      } catch (e) {}

      logTrigger(db, u.id, trigger);
      console.log(`[proactivo] trigger "${trigger.type}" enviado a usuario ${u.id}`);
    } catch (e) {
      console.error(`[proactivo] usuario ${u.id}:`, e.message);
    }
  }
}

// ⏰ Aviso pre-autopiloto (2026-10-02, opción 2; FASE 1, 2026-10-05).
// 30 min antes de que el autopiloto publique solo, manda push:
// "En 30 min publico esto 👆 Tocá para frenarlo".
// Solo una vez por posteo (autopilot_notified).
// FASE 1: en nivel 1 es el freno de emergencia del usuario (siempre); en
// nivel 2 es opt-in (users.autopilot_prenotify).
async function autopilotPreNotify(db) {
  // (2026-10-22) La cascada vive en upcoming-notice.js: push primero; si
  // no llega (no_subs/no_vapid/fallo), EMAIL de respaldo con miniatura y
  // hora; sin canal externo, el aviso queda en el chat con evento honesto.
  // Un solo aviso por posteo (autopilot_notified). En modo piloto
  // automático el chat además espeja el aviso, como siempre hizo esta
  // función; en la cascada el chat es el último recurso, no un duplicado.
  try {
    const r = await require('./upcoming-notice').processUpcomingNotices(db);
    if (r && r.detalle) {
      for (const d of r.detalle) {
        if (d.channel !== 'push' || d.mode !== 'autopilot') continue;
        try {
          const p = db.prepare('SELECT user_id, caption, media_type FROM posts WHERE id = ?').get(d.post_id);
          if (p) {
            const cap = String(p.caption || '').split('\n')[0].slice(0, 60);
            // (v856) La historia se nombra historia, no posteo.
            const isStory = String(p.media_type || '') === 'story';
            db.prepare(`INSERT INTO chat_messages (user_id, role, text) VALUES (?, 'assistant', ?)`)
              .run(p.user_id, isStory
                ? `🚀 En 30 minutos publico esta historia:\n\n"${cap}..."\n\nSi querés frenarla o cambiarla, tocá acá 👆`
                : `🚀 En 30 minutos publico este posteo:\n\n"${cap}..."\n\nSi querés frenarlo o cambiarlo, tocá acá 👆`);
          }
        } catch (e) {}
      }
    }
    return r;
  } catch (e) {
    console.error('[autopilot-notify]', e.message);
    return null;
  }
}

// 🕐 Horarios óptimos (2026-10-03, funcionalidad 1).
// Analiza a qué hora los posteos del usuario tuvieron más engagement
// y guarda la mejor hora. Corre semanalmente.
async function calcBestHours(db) {
  let users = [];
  try {
    users = db.prepare(`
      SELECT DISTINCT user_id FROM posts
      WHERE status = 'published' AND published_at > datetime('now', '-30 days')
      AND (ig_likes > 0 OR ig_comments > 0)
    `).all();
  } catch (e) { return; }

  for (const u of users) {
    try {
      // Engagement por hora de publicación (hora local aproximada).
      const rows = db.prepare(`
        SELECT CAST(strftime('%H', published_at) AS INTEGER) AS h,
               AVG(CAST(COALESCE(ig_likes, 0) AS FLOAT) + CAST(COALESCE(ig_comments, 0) AS FLOAT) * 3) AS eng,
               COUNT(*) AS n
        FROM posts
        WHERE user_id = ? AND status = 'published'
        AND published_at > datetime('now', '-30 days')
        GROUP BY h HAVING n >= 2
        ORDER BY eng DESC LIMIT 1
      `).get(u.user_id);

      if (rows && rows.h !== null) {
        db.prepare(`UPDATE users SET best_hour = ? WHERE id = ?`).run(rows.h, u.user_id);
        console.log(`[best-hour] usuario ${u.user_id}: mejor hora ${rows.h}:00 (eng ${Math.round(rows.eng)})`);
      }
    } catch (e) {}
  }
}

async function postyWeeklyDigest(db) {
  let users = [];
  try {
    users = db.prepare(
      "SELECT id, COALESCE(posty_digest_at, '') AS digest_at FROM users WHERE COALESCE(posty_level, 0) >= 1"
    ).all();
  } catch (e) { console.error('[posty-digest]', e.message); return; }
  const nowIso = new Date().toISOString();
  const fallbackSince = normTs(new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString());
  for (const u of users) {
    try {
      const since = normTs(u.digest_at) || fallbackSince;
      const items = [];
      // 1) Fotos nuevas del brand kit
      let nPhotos = 0;
      try {
        nPhotos = db.prepare(
          "SELECT COUNT(*) AS n FROM assets WHERE user_id = ? AND kind = 'photo' AND datetime(created_at) > datetime(?)"
        ).get(u.id, since).n || 0;
      } catch (e) { /* tabla sin created_at viejo: se ignora */ }
      if (nPhotos > 0) items.push(nPhotos === 1 ? 'tu foto nueva del negocio 📷' : `tus ${nPhotos} fotos nuevas del negocio 📷`);
      // 2) Señales nuevas (👍/👎)
      let nSig = 0;
      try {
        nSig = db.prepare(
          "SELECT COUNT(*) AS n FROM post_signals WHERE user_id = ? AND client_signal IN ('approved','rejected') AND datetime(created_at) > datetime(?)"
        ).get(u.id, since).n || 0;
      } catch (e) {}
      if (nSig > 0) items.push(nSig === 1
        ? 'el posteo que marcaste 👍/👎 — ya sé más de tu gusto'
        : `los ${nSig} posteos que marcaste 👍/👎 — ya sé más de tu gusto`);
      // 3) Reglas de estilo recién activadas (concretas, en voseo)
      let newRules = [];
      try {
        newRules = db.prepare(
          'SELECT rule_text FROM style_rules WHERE user_id = ? AND active = 1 AND created_at IS NOT NULL AND datetime(created_at) > datetime(?)'
        ).all(u.id, since);
      } catch (e) {}
      for (const r of newRules.slice(0, 2)) {
        const t = ruleTextToVoseo(r.rule_text);
        if (t) items.push('que ' + t);
      }
      // 4) Fuentes del ADN analizadas esta semana
      for (const s of newSourcesSince(db, u.id, since).slice(0, 2)) items.push(s);
      // Mensaje solo si hay algo concreto que contar.
      if (items.length > 0) {
        const shown = items.slice(0, 3);
        let msg = '🧠 Mirá lo que aprendí esta semana:\n' + shown.map((i) => '• ' + i).join('\n');
        if (items.length > 3) msg += `\n• …y ${items.length - 3} más`;
        db.prepare('INSERT INTO chat_messages (user_id, role, text) VALUES (?,?,?)').run(u.id, 'assistant', msg);
      }
    } catch (e) { console.error('[posty-digest] usuario', u.id, e.message); }
    try { db.prepare('UPDATE users SET posty_digest_at = ? WHERE id = ?').run(nowIso, u.id); } catch (e) { /* no bloquea */ }
  }
}

module.exports = { startScheduler, processDuePosts, captionGateBeforePublish, processApprovalNotifications, publishSinglePost, autopilotPreNotify, sweepOverduePosts: publishWatchdog.sweep, sendWeeklyReminders, sendContentNudges, sendTrialAbandonEmails, sendTrialExpiryEmails, sendTrialCloseNotices, sendFirstPublishEmails, sendWeeklyReports, syncAllComments, refreshBestHours, refreshContentLearnings, refreshIgComments, syncStoriesDna, postyNudgesDaily, postyWeeklyDigest, activationNudge, firstPublishNudge, celebrateWinsChat, sendMorningPostPush: require('./morning-post-push').sendMorningPostPush };
