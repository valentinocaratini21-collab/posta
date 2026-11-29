// Email — recordatorios semanales vía Resend (usa fetch nativo, sin dependencias nuevas).
//
// Para que los emails salgan de verdad, configurar en Railway:
//   RESEND_API_KEY = (clave de https://resend.com)
//   EMAIL_FROM     = Posty <hola@postycommunitymanager.com>   (opcional; el dominio debe estar verificado en Resend)
// Sin RESEND_API_KEY el envío se omite y solo queda registrado en el log (no rompe nada).

const RESEND_URL = 'https://api.resend.com/emails';

// (P0 2026-10-24) Registro durable de envíos: server.js registra al boot un
// logger que escribe cada intento en la tabla email_send_log. Antes el
// motivo del rechazo de Resend vivía solo en console.error (logs efímeros)
// y un fallo de envío era invisible para el admin. El hook es opcional: sin
// registrar, sendEmail se comporta exactamente como siempre.
let _sendLogger = null;
function setSendLogger(fn) { _sendLogger = typeof fn === 'function' ? fn : null; }
function logSend(row) {
  if (!_sendLogger) return;
  try { _sendLogger(row); } catch (e) { /* el registro jamás rompe un envío */ }
}

function emailConfigured() {
  return !!process.env.RESEND_API_KEY;
}

// (P0 2026-10-24, capa 2) Guard del remitente: en producción EMAIL_FROM quedó
// cargado como «Posty.» (solo el nombre, sin dirección) y Resend rechazaba
// TODOS los envíos con 422 «Invalid `from` field». Un error de tipeo en el
// panel no puede volver a matar el correo: si el valor del entorno no tiene
// formato de email válido («email@example.com» o «Nombre <email@example.com>»),
// se ignora, se usa el remitente canónico y el error queda registrado una vez
// por proceso en email_send_log (status 'config_error').
const DEFAULT_FROM = 'Posty <hola@postycommunitymanager.com>';
let _fromConfigLogged = false;
function validFrom(v) {
  if (!v || typeof v !== 'string') return false;
  const s = v.trim();
  const m = s.match(/<([^<>]+)>\s*$/) || [null, s];
  const addr = String(m[1] || '').trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(addr);
}
function resolveFrom(override) {
  if (override) return override; // los remitentes forzados por código mandan (ej.: la Carta)
  const envFrom = process.env.EMAIL_FROM;
  if (envFrom && validFrom(envFrom)) return envFrom;
  if (envFrom) {
    console.error(`[email] EMAIL_FROM inválido («${envFrom}»): se ignora y se usa el remitente canónico`);
    if (!_fromConfigLogged) {
      _fromConfigLogged = true;
      logSend({ to: '', subject: '', from: envFrom, status: 'config_error', error: 'EMAIL_FROM sin formato de email válido: Resend lo rechaza con 422. Se usa el remitente canónico hasta corregirlo en Railway.' });
    }
  }
  return DEFAULT_FROM;
}

// (v375 · endurecimiento del envío) Cota dura por intento y pausa acotada
// entre intentos. La cota se puede bajar por entorno (los tests de cuelgue
// la llevan a ~1 s); el default de producción es 10 s por intento.
const SEND_RETRY_PAUSE_MS = 800;
function sendTimeoutMs() {
  const n = parseInt(process.env.EMAIL_SEND_TIMEOUT_MS || '', 10);
  return Number.isFinite(n) && n >= 250 ? n : 10000;
}
function isTimeoutErr(e) {
  if (!e) return false;
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return true;
  return /timeout|aborted/i.test(String(e.message || ''));
}

async function sendEmail({ to, subject, html, text, attachments, from: fromOverride, replyTo }) {
  const from = resolveFrom(fromOverride);
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email] sin RESEND_API_KEY: no se envía a ${to} (asunto: ${subject})`);
    logSend({ to, subject, from, status: 'skipped', error: 'sin RESEND_API_KEY' });
    return { ok: false, skipped: true };
  }
  const payload = { from, to: [to], subject, html };
  // (v323) Versión texto plano digna cuando el llamador la trae: Resend la
  // manda como alternativa multipart (mejor entrega y lectura sin HTML).
  if (text) payload.text = text;
  // Reply-to opcional (ej.: el newsletter de ideas sale de ideas@ pero se
  // responde a hola@). Resend lo acepta como reply_to.
  if (replyTo) payload.reply_to = [replyTo];
  // Adjuntos opcionales (formato Resend): [{ filename, content (base64), contentType?, contentId? }]
  // contentId permite referenciarlo inline en el HTML como <img src="cid:xxx">.
  if (Array.isArray(attachments) && attachments.length) {
    payload.attachments = attachments.map((a) => {
      const o = { content: a.content, filename: a.filename || 'adjunto' };
      if (a.contentType) o.content_type = a.contentType;
      if (a.contentId) o.content_id = a.contentId;
      return o;
    });
  }
  // (v375) El envío propiamente dicho, endurecido. TODA salida de email
  // del sistema pasa por este único punto (magic link, forgot, la Carta,
  // los operativos, referidos, win-back): ningún llamador habla con Resend
  // por su cuenta. Reglas:
  //  - Timeout duro por intento (AbortSignal): cubre conexión, espera de
  //    la respuesta y lectura del cuerpo. El handler que espera este envío
  //    SIEMPRE vuelve.
  //  - Ante timeout o error de red: A LO SUMO 1 reintento acotado. Una
  //    respuesta HTTP del proveedor (4xx incluido) es final y jamás se
  //    reintenta: es una respuesta válida y rápida.
  //  - Desenlace durable SIEMPRE: cada envío termina en UNA fila de
  //    email_send_log con su motivo literal — 'timeout' cuando el
  //    proveedor no respondió — aunque el proveedor nunca conteste.
  const timeoutMs = sendTimeoutMs();
  const url = process.env.RESEND_API_URL || RESEND_URL; // stub local en tests
  let lastErr = null;
  let lastWasTimeout = false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!r.ok) {
        const body = await r.text().catch(() => '');
        console.error(`[email] Resend rechazó el envío a ${to} (HTTP ${r.status}):`, body.slice(0, 300));
        // (P0) El motivo literal del proveedor queda registrado: es lo que
        // permite distinguir clave inválida de dominio sin verificar.
        logSend({ to, subject, from, status: 'rejected', httpStatus: r.status, error: body.slice(0, 500) });
        return { ok: false, error: `HTTP ${r.status}`, httpStatus: r.status, providerError: body.slice(0, 300) };
      }
      // (P0) Capturar el id del proveedor: es la evidencia de aceptación.
      let providerId = '';
      try { const j = await r.json(); providerId = (j && j.id) || ''; } catch (e) { /* cuerpo no-JSON: igual fue aceptado */ }
      if (attempt > 1) console.log(`[email] el envío a ${to} salió en el reintento`);
      logSend({ to, subject, from, status: 'sent', providerId });
      return { ok: true, id: providerId };
    } catch (e) {
      lastErr = e;
      lastWasTimeout = isTimeoutErr(e);
      console.error(`[email] ${lastWasTimeout ? 'timeout' : 'error de red'} enviando a ${to} (intento ${attempt}/2):`, e.message);
      if (attempt < 2) await new Promise((res) => setTimeout(res, SEND_RETRY_PAUSE_MS));
    }
  }
  const finalError = lastWasTimeout
    ? `timeout: el proveedor no respondió en ${timeoutMs} ms (2 intentos)`
    : String((lastErr && lastErr.message) || lastErr).slice(0, 500);
  logSend({ to, subject, from, status: 'error', error: finalError.slice(0, 500) });
  return { ok: false, error: finalError };
}

// Recordatorio semanal: armar los posteos de la semana.
// Va a quienes tienen cuenta pero NO instalaron la app en el teléfono
// (los que la instalaron reciben push en el futuro, no emails).
// Si el usuario tiene racha activa, el asunto la celebra: "Tu racha sigue viva 🔥".
// mission: array de 3 fotos de la misión semanal (si se pudo generar).
// (v371 · paridad total) Variante EN del recordatorio semanal: misma
// estructura y datos, copy en inglés. La rama ES de abajo queda intacta.
function weeklyReminderEmailEn(user, baseUrl, streak, mission) {
  const name = (user.email || '').split('@')[0];
  const cta = `${baseUrl}/#/app/semana`;
  const hasStreak = streak && streak.current > 0 && streak.level;
  const subject = hasStreak ? `Your streak is still alive ${streak.level.emoji}` : "Let's build this week's posts 📱";
  const streakLine = hasStreak ? `
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      You've gone <b>${streak.current} ${streak.current === 1 ? 'week' : 'weeks'} in a row</b> ${streak.level.emoji}. We build this week's posts too, and the streak keeps growing.
    </p>` : '';
  const missionLine = (mission && mission.length) ? `
    <div style="background:#fff;border:1.5px dashed #FEC14D;border-radius:12px;padding:16px 18px;margin:0 0 20px">
      <p style="font-size:15px;font-weight:800;margin:0 0 8px;color:#0A1E33">📸 Your photo mission for this week</p>
      ${mission.map((s, i) => `<p style="font-size:14px;line-height:1.5;margin:0 0 6px;color:#47617A"><b>${i + 1}.</b> ${s}</p>`).join('')}
      <p style="font-size:13px;line-height:1.5;margin:8px 0 0;color:#47617A">Upload them in the app: they'll be the stars of your posts. With real content, everything comes out so much better.</p>
    </div>` : '';
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader('en')}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋 I'm Valentino, founder of Posty.</p>
    ${streakLine}
    ${missionLine}
    <p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#47617A">
      New week, new posts. We build them with your products, your photos and your style, and we publish them for you. It takes 1 minute inside the app.
    </p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      We're fans of what you do, and we want your feed to show it.
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Build my week</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      You're getting this reminder because you have a Posty account and haven't installed the app on your phone yet.
      Once you install it, these emails turn off by themselves.<br>
      Don't want them anymore? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder of Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

function weeklyReminderEmail(user, baseUrl, streak, mission) {
  if (user && user.lang === 'en') return weeklyReminderEmailEn(user, baseUrl, streak, mission);
  const name = (user.email || '').split('@')[0];
  const cta = `${baseUrl}/#/app/semana`;
  const hasStreak = streak && streak.current > 0 && streak.level;
  const subject = hasStreak ? `Tu racha sigue viva ${streak.level.emoji}` : 'Armá los posteos de tu semana 📱';
  const streakLine = hasStreak ? `
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Llevás <b>${streak.current} ${streak.current === 1 ? 'semana seguida' : 'semanas seguidas'}</b> ${streak.level.emoji}. Armamos los de esta semana y la racha sigue creciendo.
    </p>` : '';
  const missionLine = (mission && mission.length) ? `
    <div style="background:#fff;border:1.5px dashed #FEC14D;border-radius:12px;padding:16px 18px;margin:0 0 20px">
      <p style="font-size:15px;font-weight:800;margin:0 0 8px;color:#0A1E33">📸 Tu misión de fotos de esta semana</p>
      ${mission.map((s, i) => `<p style="font-size:14px;line-height:1.5;margin:0 0 6px;color:#47617A"><b>${i + 1}.</b> ${s}</p>`).join('')}
      <p style="font-size:13px;line-height:1.5;margin:8px 0 0;color:#47617A">Subilas en la app: van a protagonizar tus posteos. Con contenido real, todo sale muchísimo mejor.</p>
    </div>` : '';
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader()}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋 Soy Valentino, el fundador de Posty.</p>
    ${streakLine}
    ${missionLine}
    <p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#47617A">
      Nueva semana, nuevos posteos. Los armamos con tus productos, tus fotos y tu estilo, y los publicamos por vos. Te lleva 1 minuto desde la app.
    </p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Somos fans de lo que hacés, y queremos que tu feed lo muestre.
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Armar mi semana</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      Te llega este recordatorio porque tenés cuenta en Posty y todavía no instalaste la app en tu teléfono.
      Cuando la instales, estos mails se apagan solos.<br>
      ¿No querés recibirlos más? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder de Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

// LA CARA (2026-10-25 · regla de los dos motivos): todo email a un cliente
// abre con la cara de quien lo manda — avatar + nombre + rol. El nombre y
// el rol van en TEXTO visible siempre: el email se sostiene sin imágenes
// (si el cliente las bloquea, la cabecera sigue diciendo quién escribe).
// Cabecera COMPARTIDA: vive solo acá y la reusan todos los shells
// (email.js, notify-email.js, ideas-email.js, wins.js, health-plays.js y
// los emails inline de server.js). Avatar = el servido del producto.
const EMAIL_FACE_BASE = () => process.env.BASE_URL || process.env.APP_URL || 'https://postycommunitymanager.com';
function emailFaceHeader(lang) {
  const role = lang === 'en' ? 'your community manager' : 'tu community manager';
  return `<div style="background:#2793C8;padding:20px 28px;border-radius:14px 14px 0 0">
    <img src="${EMAIL_FACE_BASE()}/ai-avatar.png" alt="Posty" width="46" height="46" style="border-radius:50%;display:inline-block;vertical-align:middle">
    <span style="display:inline-block;vertical-align:middle;margin-left:12px;font-size:17px;font-weight:800;color:#fff">Posty <span style="font-weight:600">— ${role}</span></span>
  </div>`;
}

function emailShell(inner, lang) {
  const foot = lang === 'en' ? `
      We're writing because you have content pending in Posty.<br>
      Don't want these notices? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.` : `
      Te avisamos porque tenés contenido pendiente en Posty.<br>
      ¿No querés recibir estos avisos? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`;
  return `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFaceHeader(lang)}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    ${inner}
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:20px 0 0">${foot}
    </p>
  </div>
</div>`;
}

// (LOTE VOZ-FUNDADOR · 13/11/2026) La voz del fundador: el correo que
// presenta a Posty a un negocio lo escribe Valentino en primera persona,
// presentando a Posty, y el trabajo se atribuye al EQUIPO en plural
// («armamos», «publicamos», «dejamos programado»), nunca «Posty arma»
// en tercera persona. Reglas de la casa para todo copy nuevo de este
// lote: sin rayas largas (Valentino, 13/11 21:34: suenan a IA) y, en las
// piezas de presentación, una línea de fan genuina hacia el negocio
// antes de la oferta. Referencia canónica de la voz: la carta del
// fundador aprobada el 13/11 (equipo-posty/representantes/carta-fundador/).
// La cabecera del fundador comparte la identidad visual de la casa; el
// nombre y el rol van en TEXTO visible, como la regla de la cara pide.
const FOUNDER_FROM = 'Valentino Caratini <hola@postycommunitymanager.com>';
function emailFounderHeader(lang) {
  const role = lang === 'en' ? 'Founder of Posty' : 'Founder de Posty';
  return `<div style="background:#2793C8;padding:20px 28px;border-radius:14px 14px 0 0">
    <img src="${EMAIL_FACE_BASE()}/ai-avatar.png" alt="Posty" width="46" height="46" style="border-radius:50%;display:inline-block;vertical-align:middle">
    <span style="display:inline-block;vertical-align:middle;margin-left:12px;font-size:17px;font-weight:800;color:#fff">Valentino Caratini <span style="font-weight:600">· ${role}</span></span>
  </div>`;
}

function emailFounderShell(inner, lang) {
  const foot = lang === 'en' ? `
      Valentino Caratini, Founder of Posty.<br>
      Don't want these emails? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.` : `
      Valentino Caratini, Founder de Posty.<br>
      ¿No querés recibir estos mails? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`;
  return `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader(lang)}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    ${inner}
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:20px 0 0">${foot}
    </p>
  </div>
</div>`;
}

// Firma del fundador para los avisos operativos (clase b del lote): las
// plantillas transaccionales conservan su cuerpo; solo la firma o el
// saludo de marca («Posty 🤖») pasa a ser la firma del fundador.
function founderSignLine(lang) {
  return lang === 'en' ? '<b>Valentino Caratini</b>, Founder of Posty' : '<b>Valentino Caratini</b>, Founder de Posty';
}

// LOTE EMAIL-LINDO (v621): previews reales en el nudge de borradores.
// El barrido pasa user.drafts = borradores viejos ordenados (con fecha
// primero) como { img, caption, when }; img vacío = sin foto usable
// (video sin póster, etc.). Se muestran las primeras 3 tarjetas CON foto;
// el resto (con y sin foto) cuenta en la línea +N. Sin fotos, la pieza
// sale exactamente como antes (sin tarjetas vacías).
function draftsNudgeEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Etiqueta día/hora de un borrador en la zona horaria de la cuenta.
// scheduled_at viene en UTC (ISO con Z o 'YYYY-MM-DD HH:MM:SS' sin marca):
// sin la Z, new Date lo leería como hora local y el día saldría corrido.
function draftsNudgeDayLabel(when, tz, lang) {
  if (!when) return lang === 'en' ? 'Unscheduled' : 'Sin fecha';
  const raw = String(when).trim();
  const norm = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
  const d = new Date(norm);
  if (isNaN(d.getTime())) return '';
  const zone = tz || 'America/Argentina/Buenos_Aires';
  try {
    const fmt = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es', {
      weekday: 'long', day: '2-digit', month: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: lang === 'en', timeZone: zone,
    });
    const parts = fmt.formatToParts(d);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const wd = get('weekday');
    const cap = wd ? wd.charAt(0).toUpperCase() + wd.slice(1) : '';
    if (lang === 'en') {
      const ap = (get('dayPeriod') || '').toUpperCase();
      const h = String(parseInt(get('hour'), 10) || 0);
      return `${cap} ${get('month')}/${get('day')} · ${h}:${get('minute')} ${ap}`.trim();
    }
    return `${cap} ${get('day')}/${get('month')} · ${get('hour')}:${get('minute')}`;
  } catch (e) { return ''; }
}

function draftsNudgeCards(user, lang) {
  const list = Array.isArray(user && user.drafts) ? user.drafts : [];
  const shown = list.filter((x) => x && x.img).slice(0, 3);
  if (!shown.length) return '';
  const tz = (user && user.tz) || 'America/Argentina/Buenos_Aires';
  const cards = shown.map((x) => {
    const cap = draftsNudgeEsc(String(x.caption || '').split('\n')[0].trim());
    const when = draftsNudgeDayLabel(x.when, tz, lang);
    return `
    <div style="background:#fff;border-radius:12px;overflow:hidden;margin:0 0 12px;box-shadow:0 2px 10px rgba(10,30,51,.08)">
      <img src="${draftsNudgeEsc(x.img)}" alt="" style="width:100%;display:block">
      <div style="padding:12px 14px">
        <p style="margin:0 0 4px;font-size:15px;font-weight:700">${cap}</p>
        ${when ? `<p style="margin:0;font-size:13px;color:#47617A">${draftsNudgeEsc(when)}</p>` : ''}
      </div>
    </div>`;
  }).join('');
  const total = (user && user.count) || list.length;
  const rest = total - shown.length;
  const more = rest > 0 ? `
    <p style="font-size:14px;color:#47617A;text-align:center;margin:0 0 20px">${lang === 'en' ? `+ ${rest} more waiting for your review` : `+ ${rest} más esperando tu revisión`}</p>` : '';
  return cards + more;
}

// Nudge "ya tenemos tus posteos listos": el usuario tiene borradores sin revisar.
// Solo se manda si los borradores existen de verdad (el mensaje tiene que ser verdad).
// (v373 · paridad total) Variante EN del nudge de borradores.
function buildDraftsNudgeEmailEn(user, baseUrl) {
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = `Your Instagram posts for this week are ready 👀`;
  // REGLA DE LOS DOS MOTIVOS (2026-10-25): si el barrido trae el link
  // firmado de aprobación (user.approveUrl), la decisión se da CON UN
  // TOQUE desde el email — botón principal «Approve my week» — y la app
  // queda como camino secundario para revisar/editar antes. Sin
  // approveUrl, la pieza sale exactamente como siempre.
  const approve = user && user.approveUrl ? String(user.approveUrl) : '';
  const lead = approve
    ? 'Approve them right here in one tap and they go out on schedule —'
    : 'Jump in and schedule them in one click —';
  const buttons = approve ? `
    <p style="text-align:center;margin:0 0 10px">
      <a href="${approve}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">✅ Approve my week</a>
    </p>
    <p style="text-align:center;margin:0 0 8px;font-size:13px">
      <a href="${cta}" style="color:#2793C8;font-weight:700;text-decoration:none">or review and edit them in the app first →</a>
    </p>` : `
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Schedule my posts</a>
    </p>`;
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      I already built them with your brand and your style. ${lead}
      or edit anything you want before they go out. I'll be waiting 😄<br>
      <span style="font-size:13px">${founderSignLine('en')}</span>
    </p>${draftsNudgeCards(user, 'en')}${buttons}`, 'en');
  return { subject, html };
}

function buildDraftsNudgeEmail(user, baseUrl) {
  if (user && user.lang === 'en') return buildDraftsNudgeEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const n = user.count || 0;
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = `Tus posteos de la semana para Instagram ya están listos 👀`;
  // REGLA DE LOS DOS MOTIVOS (2026-10-25): con user.approveUrl (link
  // firmado /aprobar del barrido), la decisión se da CON UN TOQUE desde
  // el email — botón principal «Aprobar mi semana» — y la app queda como
  // camino secundario. Sin approveUrl, la pieza sale como siempre.
  const approve = user && user.approveUrl ? String(user.approveUrl) : '';
  const lead = approve
    ? 'Aprobalos acá mismo, con un toque, y salen programados —'
    : 'Entrá y programalos con un clic —';
  const buttons = approve ? `
    <p style="text-align:center;margin:0 0 10px">
      <a href="${approve}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">✅ Aprobar mi semana</a>
    </p>
    <p style="text-align:center;margin:0 0 8px;font-size:13px">
      <a href="${cta}" style="color:#2793C8;font-weight:700;text-decoration:none">o revisalos y editalos en la app antes →</a>
    </p>` : `
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Programar mis posteos</a>
    </p>`;
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Ya los armé con tu marca y tu estilo. ${lead}
      o editá lo que quieras antes de que salgan. Te espero 😄<br>
      <span style="font-size:13px">${founderSignLine('es')}</span>
    </p>${draftsNudgeCards(user, 'es')}${buttons}`);
  return { subject, html };
}

// Wrapper de envío (firma intacta para scheduler.js): construye y manda.
function draftsNudgeEmail(user, baseUrl) {
  const b = buildDraftsNudgeEmail(user, baseUrl);
  return sendEmail({ to: user.email, subject: b.subject, html: b.html });
}

// Nudge "tu semana te está esperando" (abandono de trial, 2026-09-30).
// Segmento: leads NO registrados que generaron su semana en /prueba, dejaron
// su email en la pantalla de resultados y no volvieron en ~24h. UN solo email
// por lead (trial_cache.abandon_sent). Si se registraron, no se manda.
// NO se solapa con los otros emails de este archivo: weeklyReminderEmail,
// draftsNudgeEmail, emptyWeekEmail, publishedEmail y weeklyReportEmail apuntan
// a users registrados (con cuenta); este apunta a trial_cache (sin cuenta).
// El email es único y transaccional; el opt-out es responder/escribir a hola@.
// (v373 · paridad total) Variante EN del abandono de prueba. El destinatario
// es un lead sin cuenta: el idioma viaja en el payload de su prueba (lang).
function trialAbandonEmailEn(lead, baseUrl, bizName, link) {
  const biz = String(bizName || 'your business').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Your week is still saved 👀';
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader('en')}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Hey 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Your week is still saved 👀 We built it for <b>${biz}</b> and it came out great.
      We're fans of what you do, and this week shows it. Take a look before it's gone:
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">See my week 👀</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      This is the only notice we'll send you: your week deletes itself in 72 hours.
      You left your email in Posty's free trial.<br>
      Don't want it? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder of Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: lead.email, subject, html, from: FOUNDER_FROM });
}

function trialAbandonEmail(lead, baseUrl, bizName, link, lang) {
  if (lang === 'en') return trialAbandonEmailEn(lead, baseUrl, bizName, link);
  const biz = String(bizName || 'tu negocio').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Tu semana sigue guardada 👀';
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader()}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Che 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tu semana sigue guardada 👀 La armamos para <b>${biz}</b> y está buenísima.
      Somos fans de lo que hacés, y esta semana lo muestra. Mirala acá antes de que se borre:
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Ver mi semana 👀</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      Este es el único aviso que te mandamos: tu semana se borra sola en 72 horas.
      Dejaste tu email en la prueba gratuita de Posty.<br>
      ¿No querés recibirlo? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder de Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: lead.email, subject, html, from: FOUNDER_FROM });
}

// ---------------------------------------------------------------------------
// Email «tu posteo de mañana está listo» (LOTE POST-WOW v929 · veredicto
// Valentino 11/11): al invitado que dejó su email en la prueba, cuando el
// posteo del día siguiente se revela (9:00). Lo trae de vuelta a VERLO.
// NUNCA «a punto de postear»: en la prueba nada se postea de verdad.
// ---------------------------------------------------------------------------
function trialPostReadyEmailEn(lead, baseUrl, bizName, link) {
  const biz = String(bizName || 'your business').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Your post for tomorrow is ready';
  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader('en')}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Hey 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Your post for tomorrow is ready 👀 We built it for <b>${biz}</b> and it's waiting for you.
      We're fans of what you do, and it shows in this one. Take a look:
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">See my post 👀</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      You left your email in Posty's free trial.<br>
      Don't want it? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder of Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: lead.email, subject, html, from: FOUNDER_FROM });
}

function trialPostReadyEmail(lead, baseUrl, bizName, link, lang) {
  if (lang === 'en') return trialPostReadyEmailEn(lead, baseUrl, bizName, link);
  const biz = String(bizName || 'tu negocio').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Tu posteo de mañana está listo';  const html = `
<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0A1E33">
  ${emailFounderHeader()}
  <div style="background:#F2F9FD;padding:28px;border-radius:0 0 14px 14px">
    <p style="font-size:16px;margin:0 0 12px">Che 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tu posteo de mañana está listo 👀 Lo armamos para <b>${biz}</b> y te está esperando.
      Somos fans de lo que hacés, y en este posteo se nota. Miralo acá:
    </p>
    <p style="text-align:center;margin:0 0 20px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Ver mi posteo 👀</a>
    </p>
    <p style="font-size:12px;line-height:1.6;color:#47617A;margin:0">
      Dejaste tu email en la prueba gratuita de Posty.<br>
      ¿No querés recibirlo? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.<br>
      Valentino Caratini, Founder de Posty
    </p>
  </div>
</div>`;
  return sendEmail({ to: lead.email, subject, html, from: FOUNDER_FROM });
}

// ---------------------------------------------------------------------------
// Email de la SERIE PRUEBA-RECUERDA (lote PRUEBA-RECUERDA · TEMPLATE
// FIRME v7 del dueño, 2026-11-20 22:58 EST — reemplaza a la referencia
// v2): una CARTA PLANA de Valentino, no una plantilla. Sale de Valentino
// Caratini (FOUNDER_FROM; reply-to hola@, la casilla que la operación
// lee — las respuestas son el punto), abre con «hola! soy valentino
// caratini, founder de posty», todo en minúscula de amigo que tipea,
// sin kicker, sin cajas y sin titular: la honestidad va en el flujo
// («todavía no salió eh») y el condicional queda SOLO para la
// publicación. La pieza es el único elemento visual grande; un solo
// botón en minúscula («conectar mi instagram»); cierre «abrazo,
// valentino»; PD con el posteo que sigue y la baja en lenguaje llano.
// La línea de equipo va textual: «yo estoy para que a [negocio] le vaya
// bien, de verdad. me encantaría ser parte de tu equipo, como tu
// community manager» (el nombre del negocio entra con su grafía
// registrada — es un dato, no copia). Desvíos técnicos contra el mock
// v7, declarados: layout en tablas con estilos inline (el <style> del
// mock no sobrevive en los clientes de correo) y la foto del encabezado
// servida por URL pública (/foto-valentino-posty.jpg, la foto dúo
// aprobada por el dueño) en vez del file:// del mock.
// (LOTE EMAIL-LIVIANO-PRIMER-POSTEO · v1420) La carta liviana del
// fundador para el aviso «tu primer posteo está listo» de las CUENTAS
// registradas (los invitados tienen su post-wow y las pruebas
// pendientes su serie recuerda: esta es otra audiencia). Texto
// primero, sin tarjeta pesada ni imagen: pocas líneas, la hora real
// de salida del posteo y el botón a su pantalla. La manda el barrido
// de primer-posteo-listo.js, una sola vez por cuenta. ES/EN por el
// idioma de la cuenta. From: el fundador, como las cartas planas.
function primerPosteoListoEmail(user, baseUrl, link, horaTxt) {
  const en = !!(user && user.lang === 'en');
  const base = (baseUrl || EMAIL_FACE_BASE()).replace(/\/$/, '');
  const cta = link || `${base}/#/app/inicio`;
  const hora = horaTxt || '19:00';
  const subject = en ? 'your first post is ready' : 'tu primer posteo está listo';
  const lineas = en ? [
    "hi! i'm valentino caratini, founder of posty.",
    `today at 9 your first post became ready — the first of all the ones coming. it goes out today at ${hora}, and you can see it now:`,
    "i'm here for your business to do well, truly. if you want to tell me anything, just reply to this email: it comes straight to me and i'll answer you.",
  ] : [
    'hola! soy valentino caratini, founder de posty.',
    `hoy a las 9 quedó listo tu primer posteo — el primero de todos los que vienen. sale hoy a las ${hora} y ya lo podés ver:`,
    'yo estoy para que a tu negocio le vaya bien, de verdad. si querés decirme algo, respondé este mail: me llega a mí y te contesto.',
  ];
  const ctaTxt = en ? 'see my post →' : 'ver mi posteo →';
  const sign = en ? 'hugs,' : 'abrazo,';
  const foot = en
    ? "i'm writing to you because you created your posty account and your first post is ready · postycommunitymanager.com"
    : 'te escribo porque creaste tu cuenta en posty y tu primer posteo quedó listo · postycommunitymanager.com';
  const text = `${lineas[0]}

${lineas[1]}
${cta}

${lineas[2]}

${sign}
valentino

— ${foot}`;
  const P = (t, first) => `<p style="margin:${first ? '2px' : '16px'} 0 0;font-size:16.5px;line-height:1.62;color:#22384C">${t}</p>`;
  const html = `<!DOCTYPE html><html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FAFBFC;font-family:-apple-system,'Segoe UI',Roboto,'Liberation Sans',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAFBFC"><tr><td align="center" style="padding:34px 12px 44px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E7EEF3;border-radius:14px"><tr><td style="padding:26px 34px 22px">
  ${P(draftsNudgeEsc(lineas[0]), true)}
  ${P(draftsNudgeEsc(lineas[1]))}
  <div style="margin:22px 0 2px"><a href="${cta}" style="display:inline-block;background:#2793C8;color:#FFFFFF;font-size:16px;font-weight:700;padding:13px 28px;border-radius:99px;text-decoration:none">${ctaTxt}</a></div>
  ${P(draftsNudgeEsc(lineas[2]))}
  <div style="margin-top:20px;font-size:16.5px;line-height:1.5;color:#22384C">${sign}<br><b style="color:#0A1E33">valentino</b></div>
  <div style="margin-top:14px;font-size:12px;line-height:1.5;color:#8CA1B1">${draftsNudgeEsc(foot)}</div>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function trialRecuerdaEmail(data) {
  const en = data.lang === 'en';
  const base = (data.baseUrl || EMAIL_FACE_BASE()).replace(/\/$/, '');
  const n = data.n || 1, total = data.total || 3;
  const isFirst = n === 1, isLast = n >= total;
  const biz = data.bizName || data.handle || '';
  const capFirst = data.captionLine ? String(data.captionLine).slice(0, 140) : (data.caption ? String(data.caption).split('\n')[0].slice(0, 140) : '');
  const arm = data.armWhen || (en ? 'the other day' : 'el otro día');
  const P = (inner, first) => `<p style="margin:${first ? '20px' : '16px'} 0 0;font-size:16.5px;line-height:1.62;color:#22384C">${inner}</p>`;
  let subject, pre, p2, p3, p5, p6, team, reply, signWord, ps, foot;
  if (!en) {
    subject = isFirst ? 'este es tu primer posteo' : 'este es tu posteo de hoy';
    pre = `hola! soy valentino caratini, founder de posty. hoy a las 9 se reveló ${isFirst ? 'tu primer posteo' : 'tu posteo de hoy'}.`;
    p2 = `${arm} te armaste la semana y te fuiste sin conectar el instagram. tranqui, quedó guardada tal cual la dejaste`;
    p3 = `hoy a las 9 se reveló ${isFirst ? 'tu primer posteo' : 'el posteo de hoy'} y te lo quería mostrar, porque quedó buenísimo:`;
    p5 = 'todavía no salió eh. para que salga necesito que conectes tu instagram — es un toque nomás, entrás con el login de meta y listo. tu contraseña no la veo ni la toco';
    p6 = `si lo conectás ahora sale hoy a las 19, como estaba en el plan.${isLast ? '' : ' y mañana a las 9 se revela el que sigue'}`;
    team = `yo estoy para que a ${biz} le vaya bien, de verdad. me encantaría ser parte de tu equipo, como tu community manager`;
    reply = 'y si querés decirme algo, respondé este mail. me llega a mí y te contesto';
    signWord = 'abrazo,';
    ps = isLast
      ? `pd: este es el último posteo de la semana. si no querés que te escriba más, <a href="${data.bajaUrl}" style="color:#2793C8">tocá acá</a> y listo`
      : `pd: mañana se revela el posteo ${n + 1}${n + 1 >= total ? ', el último de la semana,' : ''} y te lo muestro también. si no querés que te escriba más, <a href="${data.bajaUrl}" style="color:#2793C8">tocá acá</a> y listo`;
    foot = data.audience === 'account'
      ? 'te escribo porque creaste tu cuenta y tu semana de prueba sigue esperando que conectes tu instagram · postycommunitymanager.com'
      : 'te escribo porque dejaste tu mail cuando armaste tu semana de prueba · postycommunitymanager.com';
  } else {
    subject = isFirst ? 'this is your first post' : "this is today's post";
    pre = `hi! i'm valentino caratini, founder of posty. ${isFirst ? 'your first post' : "today's post"} was revealed today at 9.`;
    p2 = `${arm} you built your week and left without connecting your instagram. all good — it stayed saved just like you left it`;
    p3 = `today at 9 ${isFirst ? 'your first post' : "today's post"} was revealed and i wanted to show it to you, because it turned out great:`;
    p5 = "it hasn't gone out yet though. for it to go out i need you to connect your instagram — it's just one tap, you log in with meta and that's it. i never see or touch your password";
    p6 = `if you connect it now it goes out today at 7 pm, just like the plan said.${isLast ? '' : ' and tomorrow at 9 the next one is revealed'}`;
    team = `i'm here for ${biz} to do well, truly. i'd love to be part of your team, as your community manager`;
    reply = "and if you want to tell me anything, just reply to this email. it comes straight to me and i'll answer you";
    signWord = 'hugs,';
    ps = isLast
      ? `ps: this is the last post of the week. if you don't want me to write to you again, <a href="${data.bajaUrl}" style="color:#2793C8">tap here</a> and that's it`
      : `ps: tomorrow post ${n + 1}${n + 1 >= total ? ', the last one of the week,' : ''} is revealed, and i'll show it to you too. if you don't want me to write to you again, <a href="${data.bajaUrl}" style="color:#2793C8">tap here</a> and that's it`;
    foot = data.audience === 'account'
      ? "i'm writing to you because you created your account and your trial week is still waiting for you to connect your instagram · postycommunitymanager.com"
      : "i'm writing to you because you left your email when you built your trial week · postycommunitymanager.com";
  }
  const cta = en ? 'connect my instagram →' : 'conectar mi instagram →';
  const pieceImg = data.imgUrl || data.imageUrl || '';
  const piece = pieceImg ? `
      <div style="margin:18px 0 0"><img src="${pieceImg}" alt="${en ? "today's post" : 'el posteo de hoy'}" style="width:100%;display:block;border-radius:12px"></div>
      <div style="padding:10px 2px 0;font-size:14.5px;line-height:1.5;color:#22384C"><b style="color:#0A1E33">${data.handle || ''}</b>${capFirst ? '&nbsp;&nbsp;' + draftsNudgeEsc(capFirst) : ''}</div>` : '';
  const html = `<!DOCTYPE html><html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FAFBFC;font-family:-apple-system,'Segoe UI',Roboto,'Liberation Sans',Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${draftsNudgeEsc(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAFBFC"><tr><td align="center" style="padding:34px 12px 44px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E7EEF3;border-radius:14px"><tr><td style="padding:26px 34px 22px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td width="44" valign="middle"><img src="${base}/foto-valentino-posty.jpg" alt="Valentino" width="34" height="34" style="width:34px;height:34px;border-radius:50%;object-fit:cover;display:block"></td>
    <td valign="middle" style="font-size:16px;font-weight:800;color:#0A1E33">valentino</td>
    <td align="right" valign="middle" style="font-size:12.5px;color:#7A8FA0">founder de posty</td>
  </tr></table>
  ${P(en ? "hi! i'm valentino caratini, founder of posty" : 'hola! soy valentino caratini, founder de posty', true)}
  ${P(draftsNudgeEsc(p2))}
  ${P(draftsNudgeEsc(p3))}
  ${piece}
  ${P(draftsNudgeEsc(p5))}
  ${P(draftsNudgeEsc(p6))}
  ${P(draftsNudgeEsc(team))}
  <div style="margin:24px 0 2px"><a href="${data.irUrl}" style="display:inline-block;background:#2793C8;color:#FFFFFF;font-size:16px;font-weight:700;padding:13px 28px;border-radius:99px;text-decoration:none">${cta}</a></div>
  ${P(draftsNudgeEsc(reply))}
  <div style="margin-top:20px;font-size:16.5px;line-height:1.5;color:#22384C">${signWord}<br><b style="color:#0A1E33">valentino</b></div>
  <div style="margin-top:20px;padding-top:15px;border-top:1px solid #E4EDF2;font-size:13.5px;line-height:1.6;color:#5B7183">${ps}</div>
  <div style="margin-top:14px;font-size:12px;line-height:1.5;color:#8CA1B1">${draftsNudgeEsc(foot)}</div>
</td></tr></table>
</td></tr></table>
</body></html>`;
  const textLines = [
    en ? "hi! i'm valentino caratini, founder of posty" : 'hola! soy valentino caratini, founder de posty', '',
    p2, '', p3, '',
    capFirst ? `@${data.handle || ''} — ${capFirst}` : '', '',
    p5, '', p6, '', team, '',
    `${en ? 'connect my instagram' : 'conectar mi instagram'}: ${data.irUrl}`, '',
    reply, '', signWord, 'valentino', '',
    ps.replace(/<[^>]+>/g, ''), '', foot,
  ];
  const text = textLines.filter((l, i) => l !== '' || (i > 0 && textLines[i - 1] !== '')).join('\n');
  return { subject, html, text };
}

// TOQUE DEL FUNDADOR a las 72 h de la Carta (rescate "founder-rescue").
// Copy ES APROBADO por Valentino el 2026-10-22: asunto «Soy Valentino — te
// escribo yo», cuerpo natural en primera persona, firma con nombre y
// apellido («Valentino Caratini / Fundador de Posty») y SIN posdata (la P.D.
// se probó y él la sacó). Hasta v395 la pieza existía SOLO como copy aprobado
// fuera del código (lista de liquidación §0); el reloj del toque es el
// evento `carta_entregada` y las respuestas las asocia hola-inbox ('toque').
// ESTAS FUNCIONES NO ENVÍAN: el toque sale PERSONAL desde el Hotmail de
// Valentino (vía conector Outlook, tope 15/día, jamás cadena, fail-closed).
// Lo que hacen es ARMAR el borrador que la cola del sistema prepara para
// cada destinatario, en SU idioma — con el mismo criterio de v373: la
// cuenta manda por users.lang; si todavía es lead de la prueba, manda el
// idioma de su Carta. Devuelven { subject, text } (email personal, texto
// plano, sin shell de marca: el sobre es Valentino, no Posty).
// (v392 · paridad total) Gemelo EN completo de la pieza.
// ---------------------------------------------------------------------------
function founderTouchEmailEn(lead, baseUrl, weekLink) {
  const link = String(weekLink || baseUrl || '').trim();
  // (LOTE VOZ-FUNDADOR · 13/11) Línea de fan con hueco por negocio: si el
  // lead trae el nombre del negocio se personaliza; si no, queda la
  // genuina genérica de la carta del fundador aprobada.
  const bizName = String((lead && (lead.biz || lead.business || lead.business_name || lead.nombre)) || '').trim();
  const fanLine = bizName ? `We're fans of what you do at ${bizName}: your product deserves to be seen by a lot more people.` : "We're fans of what you do: your product deserves to be seen by a lot more people.";
  const subject = "I'm Valentino, writing to you myself";
  const text = [
    'Hi,',
    '',
    "I'm writing to you myself, from my usual email. The letter you got from Posty may have looked like one more company email, and I wanted you to know that behind Posty there's a person, and that person is me.",
    '',
    "I built Posty because I kept seeing good businesses lose sales over an abandoned Instagram, not for lack of trying: the day just isn't long enough. And the alternative, a human community manager, is expensive, and you still have to chase them to get anything posted.",
    '',
    "With Posty we are that team that never misses: we read your Instagram and your website, build and publish your posts and your reel with your products and your way of speaking, give you a heads-up 30 minutes before every post, keep an eye on your competitors, and write you our letter every Sunday. If you have a store, we work with your real catalog and your real stock. And whatever you don't like, you change over chat, like talking to an employee.",
    '',
    fanLine,
    '',
    'Your week is already built, with your products. Take a look, no commitment:',
    link,
    '',
    "It's free for 3 days, no card required. And if something is holding you back from trying it, will you tell me what it is? Tell me and we'll sort it out together: that's exactly why I'm writing myself instead of sending a robot.",
    '',
    'Thanks for reading this far.',
    '',
    'Valentino Caratini',
    'Founder of Posty',
  ].join('\n');
  return { subject, text };
}

function founderTouchEmail(lead, baseUrl, weekLink, lang) {
  // Resolución de idioma (criterio v373): manda el parámetro lang; si no
  // viene, manda lead.lang (users.lang de la cuenta o el idioma de su Carta).
  if ((lang || (lead && lead.lang)) === 'en') return founderTouchEmailEn(lead, baseUrl, weekLink);
  const link = String(weekLink || baseUrl || '').trim();
  // (LOTE VOZ-FUNDADOR · 13/11) Línea de fan con hueco por negocio: si el
  // lead trae el nombre del negocio se personaliza; si no, queda la
  // genuina genérica de la carta del fundador aprobada.
  const bizName = String((lead && (lead.biz || lead.business || lead.business_name || lead.nombre)) || '').trim();
  const fanLine = bizName ? `Somos fans de lo que hacés en ${bizName}: ese producto se merece que lo vea mucha más gente.` : 'Somos fans de lo que hacés: tu producto se merece que lo vea mucha más gente.';
  const subject = 'Soy Valentino, te escribo yo';
  const text = [
    'Hola,',
    '',
    'Te escribo yo mismo, desde mi mail de siempre. La carta que te llegó de Posty pudo parecer un correo más de una empresa, y quería que supieras que atrás de Posty hay una persona, y soy yo.',
    '',
    'Creé Posty porque vi demasiados negocios buenos perdiendo ventas por tener el Instagram abandonado, no por falta de ganas: es que el día no alcanza. Y la alternativa, un community manager humano, sale cara y encima hay que perseguirlo para que publique.',
    '',
    'Con Posty formamos ese equipo que no falta: leemos tu Instagram y tu web, armamos y publicamos tus posteos y tu reel con tus productos y tu forma de hablar, te avisamos 30 minutos antes de cada publicación, miramos a tu competencia y cada domingo te escribimos la carta. Si tenés tienda, trabajamos con tu catálogo y tu stock real. Y lo que no te guste, lo cambiás por chat, como quien le habla a un empleado.',
    '',
    fanLine,
    '',
    'Tu semana ya está armada, con tus productos. Fijate, sin compromiso:',
    link,
    '',
    'Es gratis por 3 días, sin tarjeta. Y si hay algo que te frene para probarlo, ¿me contás qué es? Contame y lo vemos juntos: para eso te escribo yo y no un robot.',
    '',
    'Gracias por leer hasta acá.',
    '',
    'Valentino Caratini',
    'Fundador de Posty',
  ].join('\n');
  return { subject, text };
}

// Nudge "semana vacía": no hay borradores ni nada programado. Tono positivo y
// honesto: no promete posteos que no existen, vende lo fácil que es tenerlos.
// (v373 · paridad total) Variante EN de la semana vacía.
function emptyWeekEmailEn(user, baseUrl) {
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = 'Your posts for the week, ready in 2 minutes ⚡';
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#47617A">
      This week your posts can be ready without you thinking about a thing: tap the
      button and we build them for you, with copy, designs and a reel in your brand and your style.
      We're fans of what you do. Come on, let's crush it together 💪
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">⚡ Let's build your week</a>
    </p>`, 'en');
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

function emptyWeekEmail(user, baseUrl) {
  if (user && user.lang === 'en') return emptyWeekEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = 'Tus posteos de la semana, listos en 2 minutos ⚡';
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#47617A">
      Esta semana tus posteos pueden estar listos sin que pienses en nada: tocá el
      botón y los armamos por vos, con textos, diseños y reel con tu marca y tu estilo.
      Somos fans de lo que hacés. Dale, que la rompemos juntos 💪
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">⚡ Armemos tu semana</a>
    </p>`);
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

// Aviso "ya salió": cada vez que un posteo se publica, el cliente recibe la prueba
// de que Posta cumple "se publica solo". Corto, con link al posteo.
// referralLink (opcional): si viene, se suma un bloque discreto de referido
// (solo se pasa cuando el usuario tiene <2 referidos activos).
// (v373 · paridad total) Variante EN del aviso "ya salió" (+ bloque de referido).
function publishedEmailEn(user, post, baseUrl, permalink, isFirst, referralLink) {
  const name = (user.name || '').trim();
  const isVideo = post.media_type === 'video';
  const subject = `✅ Your ${isVideo ? 'reel' : 'post'} is live on Instagram`;
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:17px;line-height:1.6;margin:0 0 8px;color:#0A1E33"><b>Your ${isVideo ? 'reel' : 'post'} is now published on Instagram. ✅</b></p>
    ${isFirst ? `<p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#0A1E33">🎉 <b>It's your first post with me!</b> The first of many — I'll make sure every week comes out better.</p>` : ''}
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      You didn't have to do a thing — we take care of everything.<br>
      <span style="font-size:13px">With love, ${founderSignLine('en')}</span>
    </p>
    ${permalink ? `<p style="text-align:center;margin:0 0 8px">
      <a href="${permalink}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">View on Instagram</a>
    </p>` : ''}
    ${referralLink ? `<p style="font-size:13px;line-height:1.6;margin:14px 0 0;color:#7B93A9;text-align:center">
      💛 Know someone with a business? If they join with your link, you both get 50% off 👇<br>
      <a href="${referralLink}" style="color:#2793C8;text-decoration:underline">${referralLink}</a>
    </p>` : ''}`, 'en');
  return sendEmail({ to: user.email, subject, html });
}

function publishedEmail(user, post, baseUrl, permalink, isFirst, referralLink) {
  if (user && user.lang === 'en') return publishedEmailEn(user, post, baseUrl, permalink, isFirst, referralLink);
  const name = (user.name || '').trim();
  const isVideo = post.media_type === 'video';
  const subject = `✅ Tu ${isVideo ? 'reel' : 'posteo'} ya salió en Instagram`;
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:17px;line-height:1.6;margin:0 0 8px;color:#0A1E33"><b>Tu ${isVideo ? 'reel' : 'posteo'} ya está publicado en Instagram. ✅</b></p>
    ${isFirst ? `<p style="font-size:15px;line-height:1.6;margin:0 0 12px;color:#0A1E33">🎉 <b>¡Es tu primer posteo conmigo!</b> El primero de muchísimos — yo me ocupo de que cada semana salga mejor.</p>` : ''}
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      No tuviste que hacer nada — nosotros nos ocupamos de todo.<br>
      <span style="font-size:13px">Con cariño, ${founderSignLine('es')}</span>
    </p>
    ${permalink ? `<p style="text-align:center;margin:0 0 8px">
      <a href="${permalink}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Ver en Instagram</a>
    </p>` : ''}
    ${referralLink ? `<p style="font-size:13px;line-height:1.6;margin:14px 0 0;color:#7B93A9;text-align:center">
      💛 ¿Conocés a alguien con negocio? Si entra con tu link, los dos ganan 50% off 👇<br>
      <a href="${referralLink}" style="color:#2793C8;text-decoration:underline">${referralLink}</a>
    </p>` : ''}`);
  return sendEmail({ to: user.email, subject, html });
}

// Reporte semanal de resultados: "Tu semana en números" (domingo 19:30).
// La prueba visible de que Posta funciona: alcance, likes y mejor posteo.
// (v373 · paridad total) Variante EN del reporte semanal: números con
// formato en-US y etiquetas en inglés; la rama ES conserva es-AR exacto.
function weeklyReportEmailEn(user, baseUrl, rows) {
  const name = (user.name || '').trim();
  const tot = rows.reduce((a, r) => ({
    reach: a.reach + (r.reach || 0),
    likes: a.likes + (r.likes || 0),
    comments: a.comments + (r.comments || 0),
  }), { reach: 0, likes: 0, comments: 0 });
  const best = rows.slice().sort((a, b) => (b.reach || 0) - (a.reach || 0))[0];
  const bestCap = best ? String(best.caption || '').split('\n')[0].slice(0, 60) : '';
  const subject = `📊 Your week in numbers: ${tot.reach.toLocaleString('en-US')} people reached`;
  const cards = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Story' : 'Post');
    const kind = r.media_type === 'video' ? '🎬' : r.media_type === 'story' ? '📱' : '🖼️';
    return `<div style="background:#F4F8FB;border-radius:12px;padding:12px 14px;margin:0 0 8px">
      <div style="font-size:14px;font-weight:700;color:#0A1E33;margin-bottom:4px">${kind} ${cap.replace(/</g, '&lt;')}</div>
      <div style="font-size:13px;color:#47617A">👁️ ${(r.reach || 0).toLocaleString('en-US')} reach &nbsp;•&nbsp; ❤️ ${r.likes || 0} &nbsp;•&nbsp; 💬 ${r.comments || 0}</div>
    </div>`;
  }).join('');
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:17px;line-height:1.6;margin:0 0 12px;color:#0A1E33"><b>Here's how your week did on Instagram 📊</b></p>
    <div style="display:flex;gap:8px;margin:0 0 16px">
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.reach.toLocaleString('en-US')}</div><div style="font-size:12px;opacity:.8">reach</div></div>
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.likes.toLocaleString('en-US')}</div><div style="font-size:12px;opacity:.8">likes</div></div>
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.comments.toLocaleString('en-US')}</div><div style="font-size:12px;opacity:.8">comments</div></div>
    </div>
    ${bestCap ? `<p style="font-size:15px;margin:0 0 12px;color:#0A1E33">🏆 Your best post: <b>"${bestCap.replace(/</g, '&lt;')}"</b></p>` : ''}
    ${cards}
    <p style="font-size:15px;line-height:1.6;margin:16px 0 20px;color:#47617A">
      All of this, while you ran your business. Next week, even more. 🚀<br>
      <span style="font-size:13px">${founderSignLine('en')}</span>
    </p>
    <p style="text-align:center;margin:0">
      <a href="${baseUrl}/" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">See my week →</a>
    </p>`, 'en');
  return sendEmail({ to: user.email, subject, html });
}

function weeklyReportEmail(user, baseUrl, rows) {
  if (user && user.lang === 'en') return weeklyReportEmailEn(user, baseUrl, rows);
  const name = (user.name || '').trim();
  const tot = rows.reduce((a, r) => ({
    reach: a.reach + (r.reach || 0),
    likes: a.likes + (r.likes || 0),
    comments: a.comments + (r.comments || 0),
  }), { reach: 0, likes: 0, comments: 0 });
  const best = rows.slice().sort((a, b) => (b.reach || 0) - (a.reach || 0))[0];
  const bestCap = best ? String(best.caption || '').split('\n')[0].slice(0, 60) : '';
  const subject = `📊 Tu semana en números: ${tot.reach.toLocaleString('es-AR')} personas alcanzadas`;
  const cards = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Historia' : 'Posteo');
    const kind = r.media_type === 'video' ? '🎬' : r.media_type === 'story' ? '📱' : '🖼️';
    return `<div style="background:#F4F8FB;border-radius:12px;padding:12px 14px;margin:0 0 8px">
      <div style="font-size:14px;font-weight:700;color:#0A1E33;margin-bottom:4px">${kind} ${cap.replace(/</g, '&lt;')}</div>
      <div style="font-size:13px;color:#47617A">👁️ ${(r.reach || 0).toLocaleString('es-AR')} alcance &nbsp;•&nbsp; ❤️ ${r.likes || 0} &nbsp;•&nbsp; 💬 ${r.comments || 0}</div>
    </div>`;
  }).join('');
  const html = emailShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋</p>
    <p style="font-size:17px;line-height:1.6;margin:0 0 12px;color:#0A1E33"><b>Así rindió tu semana en Instagram 📊</b></p>
    <div style="display:flex;gap:8px;margin:0 0 16px">
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.reach.toLocaleString('es-AR')}</div><div style="font-size:12px;opacity:.8">alcance</div></div>
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.likes.toLocaleString('es-AR')}</div><div style="font-size:12px;opacity:.8">likes</div></div>
      <div style="flex:1;background:#0A1E33;color:#fff;border-radius:12px;padding:12px;text-align:center"><div style="font-size:22px;font-weight:800">${tot.comments.toLocaleString('es-AR')}</div><div style="font-size:12px;opacity:.8">comentarios</div></div>
    </div>
    ${bestCap ? `<p style="font-size:15px;margin:0 0 12px;color:#0A1E33">🏆 Tu mejor posteo: <b>"${bestCap.replace(/</g, '&lt;')}"</b></p>` : ''}
    ${cards}
    <p style="font-size:15px;line-height:1.6;margin:16px 0 20px;color:#47617A">
      Todo esto, mientras vos atendías tu negocio. La semana que viene, más. 🚀<br>
      <span style="font-size:13px">${founderSignLine('es')}</span>
    </p>
    <p style="text-align:center;margin:0">
      <a href="${baseUrl}/" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Ver mi semana →</a>
    </p>`);
  return sendEmail({ to: user.email, subject, html });
}

// Aviso "mañana se termina tu prueba" (paywall, 2026-09-30).
// Solo a usuarios en trial cuyo fin efectivo cae en 20-28h. Un solo email por
// cuenta (users.trial_expiry_email_sent se setea ANTES de enviar).
// (v373 · paridad total) Variante EN del aviso de fin de prueba.
function trialExpiryEmailEn(user, baseUrl) {
  const cta = `${baseUrl}/#/app/ajustes`;
  const subject = 'Your trial ends tomorrow 🥹';
  const html = emailFounderShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Hi, I'm Valentino, founder of Posty. Your free trial ends tomorrow, and we don't want your posts to stop.
      Pick your plan and on Monday your week is ready as always: you approve, we publish. 💛
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">See plans →</a>
    </p>`, 'en');
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

function trialExpiryEmail(user, baseUrl) {
  if (user && user.lang === 'en') return trialExpiryEmailEn(user, baseUrl);
  const cta = `${baseUrl}/#/app/ajustes`;
  const subject = 'Mañana se termina tu prueba 🥹';
  const html = emailFounderShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Hola, soy Valentino, el fundador de Posty. Mañana se termina tu prueba gratis, y no queremos que tus posteos frenen.
      Elegí tu plan y el lunes tu semana está lista como siempre: vos aprobás, nosotros publicamos. 💛
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Ver planes →</a>
    </p>`);
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

// Email día 2 "publicá tu primero" (2026-09-30, mejora "garantizar el primer posteo").
// Solo a usuarios con 0 posteos publicados (el scheduler lo garantiza).
// CTA directo a publicar el primer borrador en la app (Schedule muestra el
// botón "🚀 Publicar mi primero"; si no hay borradores, el botón lo genera).
// El copy es honesto: cambia según haya borradores listos o no.
// (v373 · paridad total) Variante EN del email día 2 "publicá tu primero"
// (las dos ramas de copy honesto: con y sin borradores listos).
function firstPublishNudgeEmailEn(user, baseUrl) {
  const name = String(user.name || '').trim();
  const n = Number(user.drafts) || 0;
  const cta = `${baseUrl}/#/app/schedule`;
  const subject = 'Your first post is ready to go live 🚀';
  const body = n > 0
    ? `We already built your posts with your brand and your style. The best part is
      still missing: seeing the first one <b>live on your Instagram</b> 🚀<br>
      Publish it in 1 tap, and we take care of the rest.`
    : `Your trial is still running and your first post hasn't gone out yet. Let's
      change that right now 🚀<br>
      Tap the button: we build your first post on the spot and publish it together, in 1 tap.`;
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      ${body}
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">🚀 Publish my first one</a>
    </p>`, 'en');
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

function firstPublishNudgeEmail(user, baseUrl) {
  if (user && user.lang === 'en') return firstPublishNudgeEmailEn(user, baseUrl);
  const name = String(user.name || '').trim();
  const n = Number(user.drafts) || 0;
  const cta = `${baseUrl}/#/app/schedule`;
  const subject = 'Tu primer posteo está listo para salir 🚀';
  const body = n > 0
    ? `Ya dejamos tus posteos armados con tu marca y tu estilo. Falta lo mejor:
      ver el primero <b>vivo en tu Instagram</b> 🚀<br>
      Publicalo con 1 tap, que nosotros nos ocupamos del resto.`
    : `Tu prueba sigue corriendo y todavía no salió tu primer posteo. Vamos a
      cambiar eso ya 🚀<br>
      Tocá el botón: armamos tu primer posteo al toque y lo publicamos juntos, en 1 tap.`;
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      ${body}
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">🚀 Publicar mi primero</a>
    </p>`);
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

// Magic link: entrar sin contraseña (vale 15 minutos, un solo uso).
// (v369 · paridad de idioma) lang='en' → el email sale en inglés: la cuenta
// creada desde el funnel EN guarda users.lang='en' y el acceso no puede
// llegarle en español. Default histórico: 'es'.
// VENTY-WEB (slice 1-web): email con el link de entrada a la app web de
// Venty. El link lleva el código de un solo uso (?code=, vale 5 minutos).
// Voz de Venty: minúsculas, sin ¿/¡.
function ventyCodeEmail(email, link, lang) {
  if (lang === 'en') {
    const subject = 'Sign in to Venty — no password needed ✨';
    const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tap it and you're in — no password needed 👇 (valid for 5 minutes)<br>
      <span style="font-size:13px">Sent to you by <b>Venty</b> ♟️</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#4CAF50;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Open my Venty ✨</a>
    </p>`, 'en');
    return sendEmail({ to: email, subject, html });
  }
  const subject = 'Entrá a tu Venty ✨';
  const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tocalo y entrás a tu Venty, sin contraseña 👇 (vale 5 minutos)<br>
      <span style="font-size:13px">Te lo manda <b>Venty</b> ♟️</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#4CAF50;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Entrar a mi Venty ✨</a>
    </p>`);
  return sendEmail({ to: email, subject, html });
}

function magicLinkEmail(email, link, lang) {
  if (lang === 'en') {
    const subject = 'Sign in to Posty — no password needed ✨';
    const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tap it and you're in — no password needed 👇 (valid for 15 minutes)<br>
      <span style="font-size:13px">Sent to you by ${founderSignLine('en')}</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Sign in to Posty ✨</a>
    </p>`, 'en');
    return sendEmail({ to: email, subject, html });
  }
  const subject = 'Entrá a Posty sin contraseña ✨';
  const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tocalo y entrás directo, sin contraseña 👇 (vale 15 minutos)<br>
      <span style="font-size:13px">Te lo manda ${founderSignLine('es')}</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Entrar a Posty ✨</a>
    </p>`);
  return sendEmail({ to: email, subject, html });
}

// (LOTE RETORNO DEL INVITADO) El link de regreso a la semana de la
// prueba: un solo uso, 24 h. Viaja SOLO a canales que prueban que el
// receptor es el dueño (este email es el público del negocio, cosechado
// de su perfil/web). Espejo de magicLinkEmail con la vida del token de
// retorno.
function returnLinkEmail(email, link, lang) {
  if (lang === 'en') {
    const subject = 'Your Posty week — one tap and you’re in ✨';
    const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tap it and you're in — no password needed 👇 (valid for 24 hours)<br>
      <span style="font-size:13px">Sent to you by ${founderSignLine('en')}</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Open my week ✨</a>
    </p>`, 'en');
    return sendEmail({ to: email, subject, html });
  }
  const subject = 'Tu semana de Posty — un toque y entrás ✨';
  const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tocalo y entrás directo, sin contraseña 👇 (vale 24 horas)<br>
      <span style="font-size:13px">Te lo manda ${founderSignLine('es')}</span>
    </p>
    <p style="text-align:center;margin:0 0 8px">
      <a href="${link}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">Abrir mi semana ✨</a>
    </p>`);
  return sendEmail({ to: email, subject, html });
}

// (LOTE RETORNO DEL INVITADO) El aviso al email que el visitante ESCRIBIÓ
// en la puerta: ese canal no prueba identidad, así que este email NO
// lleva el link de acceso — avisa que el link salió por los canales
// seguros (DM de Instagram + email público del negocio).
function returnNoticeEmail(email, lang) {
  if (lang === 'en') {
    const subject = 'Your Posty week link is on its way ✨';
    const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      We just sent the link to your week to your Instagram DMs and to your business's public email. Tap it there and you're in — no password needed.<br>
      <span style="font-size:13px">Not there in a few minutes? Ask for a new one from the “Back to my week” door. Sent to you by ${founderSignLine('en')}</span>
    </p>`, 'en');
    return sendEmail({ to: email, subject, html });
  }
  const subject = 'Tu link de Posty ya está en camino ✨';
  const html = emailShell(`
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Acabamos de mandar el link de tu semana a tus DMs de Instagram y al email público de tu negocio. Tocalo ahí y entrás directo, sin contraseña.<br>
      <span style="font-size:13px">¿En unos minutos no está? Pedí uno nuevo desde la puerta «Volver a mi semana». Te lo manda ${founderSignLine('es')}</span>
    </p>`);
  return sendEmail({ to: email, subject, html });
}

// Ritual semanal de fotos (v183): el pedido de 3 a 5 fotos para los posteos
// de la semana. Lo dispara albumRitualSweep (server.js) los lunes ~10:00 hora
// local del cliente, junto con el push de la misión, con dedupe semanal.
// missionText: la idea de la semana de la Misión Foto (convive como
// sugerencia concreta de qué fotografiar). El botón aterriza DIRECTO en el
// bloque de fotos de la semana (?fotos=semana lo enfoca en la app).
// (v373 · paridad total) Variante EN del ritual semanal de fotos. El texto
// de la idea (missionText) es contenido que genera el sistema de misiones
// río arriba: viaja tal cual, como en la rama ES.
function photoRitualEmailEn(user, baseUrl, missionText) {
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/schedule?fotos=semana`;
  const subject = 'This week, can you send us 3 to 5 photos of your business? 📸';
  const idea = String(missionText || '').replace(/</g, '&lt;').trim();
  const ideaLine = idea ? `
    <div style="background:#fff;border:1.5px dashed #FEC14D;border-radius:12px;padding:14px 16px;margin:0 0 20px">
      <p style="font-size:14px;line-height:1.55;margin:0;color:#47617A">💡 <b style="color:#0A1E33">Idea of the week:</b> ${idea}</p>
    </div>` : '';
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 16px;color:#47617A">
      We're building this week's posts and we want them to feature <b>your real business</b>,
      not generic photos. Can you send us <b>3 to 5 photos</b>? Whatever you have on your phone,
      just as they are: we polish them and turn them into posts ✨
      We're fans of what you do, and your own photos show it best.
    </p>
    ${ideaLine}
    <p style="text-align:center;margin:0 0 16px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">📸 Upload my photos</a>
    </p>
    <p style="font-size:13.5px;line-height:1.6;margin:0;color:#47617A">
      Can you manage fewer, or none at all? No worries: we create the images ourselves, as always.
      But with yours, your posts sell twice as much 😉
    </p>`, 'en');
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

function photoRitualEmail(user, baseUrl, missionText) {
  if (user && user.lang === 'en') return photoRitualEmailEn(user, baseUrl, missionText);
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/schedule?fotos=semana`;
  const subject = 'Esta semana, ¿nos pasás 3 a 5 fotos de tu negocio? 📸';
  const idea = String(missionText || '').replace(/</g, '&lt;').trim();
  const ideaLine = idea ? `
    <div style="background:#fff;border:1.5px dashed #FEC14D;border-radius:12px;padding:14px 16px;margin:0 0 20px">
      <p style="font-size:14px;line-height:1.55;margin:0;color:#47617A">💡 <b style="color:#0A1E33">Idea de la semana:</b> ${idea}</p>
    </div>` : '';
  const html = emailFounderShell(`
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 16px;color:#47617A">
      Estamos armando los posteos de esta semana y queremos que salgan con <b>tu negocio real</b>,
      no con fotos genéricas. ¿Nos pasás <b>3 a 5 fotos</b>? Las que tengas en el celular,
      como salgan: las arreglamos y las convertimos en posteos ✨
      Somos fans de lo que hacés, y tus fotos propias son las que mejor lo muestran.
    </p>
    ${ideaLine}
    <p style="text-align:center;margin:0 0 16px">
      <a href="${cta}" style="display:inline-block;background:#FEC14D;color:#0A1E33;font-weight:800;font-size:16px;padding:14px 32px;border-radius:999px;text-decoration:none">📸 Subir mis fotos</a>
    </p>
    <p style="font-size:13.5px;line-height:1.6;margin:0;color:#47617A">
      ¿Llegás a menos, o a ninguna? No pasa nada: creamos las imágenes nosotros, como siempre.
      Pero con las tuyas, tus posteos venden el doble 😉
    </p>`);
  return sendEmail({ to: user.email, subject, html, from: FOUNDER_FROM });
}

// Aviso de CIERRE de prueba (2026-10-25 · A5): cuando la prueba TERMINA
// sin compra sale UN solo aviso, en el momento del cierre — personal, con
// su negocio y su semana guardada (es verdad: su fundamento viaja a la
// cuenta si se suma). Es el email de RESPALDO del barrido
// sendTrialCloseNotices (scheduler.js): el canal principal es el push y
// este email va SOLO si la persona no habilitó push — los dos jamás.
// Sin descuento inventado, sin escasez falsa, sin secuencia posterior.
function trialClosedEmailEn(user, baseUrl) {
  const name = (user.name || '').trim();
  const biz = String(user.biz || '').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Your trial ended — your week is saved 💙';
  const inner = `
    <p style="font-size:16px;margin:0 0 12px">Hi${name ? `, ${name}` : ''} 👋 I'm Valentino, founder of Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Your trial just ended${biz ? `, and everything we built for <strong style="color:#0A1E33">${biz}</strong> stays right here` : ''}: your week is ready and saved, with your posts, your colors and everything we learned about your business. We're fans of what you do, and we would love to keep building it with you. If you join, it's all waiting for you exactly as you left it.
    </p>
    <a href="${baseUrl}/#/app/ajustes?plan=1" style="display:inline-block;background:#2793C8;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:12px">Pay for my plan</a>`;
  return sendEmail({ to: user.email, subject, html: emailFounderShell(inner, 'en'), from: FOUNDER_FROM });
}
function trialClosedEmail(user, baseUrl) {
  if (user && user.lang === 'en') return trialClosedEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const biz = String(user.biz || '').replace(/</g, '&lt;').slice(0, 80);
  const subject = 'Tu prueba terminó — tu semana quedó guardada 💙';
  const inner = `
    <p style="font-size:16px;margin:0 0 12px">Hola${name ? `, ${name}` : ''} 👋 Soy Valentino, el fundador de Posty.</p>
    <p style="font-size:15px;line-height:1.6;margin:0 0 20px;color:#47617A">
      Tu prueba acaba de terminar${biz ? `, y todo lo que armamos para <strong style="color:#0A1E33">${biz}</strong> queda acá` : ''}: tu semana quedó lista y guardada, con tus posteos, tus colores y todo lo que aprendimos de tu negocio. Somos fans de lo que hacés, y nos encantaría seguir armándola con vos. Si te sumás, te espera tal cual la dejaste.
    </p>
    <a href="${baseUrl}/#/app/ajustes?plan=1" style="display:inline-block;background:#2793C8;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:12px">Pagar mi plan</a>`;
  return sendEmail({ to: user.email, subject, html: emailFounderShell(inner), from: FOUNDER_FROM });
}

module.exports = { emailConfigured, sendEmail, setSendLogger, emailShell, emailFaceHeader, emailFounderHeader, emailFounderShell, founderSignLine, FOUNDER_FROM, weeklyReminderEmail, draftsNudgeEmail, buildDraftsNudgeEmail, emptyWeekEmail, publishedEmail, weeklyReportEmail, trialAbandonEmail, trialPostReadyEmail, trialRecuerdaEmail, primerPosteoListoEmail, founderTouchEmail, founderTouchEmailEn, trialExpiryEmail, trialClosedEmail, magicLinkEmail, returnLinkEmail, returnNoticeEmail, ventyCodeEmail, firstPublishNudgeEmail, photoRitualEmail };
