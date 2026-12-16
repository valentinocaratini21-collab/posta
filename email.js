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
// (v1430 · EMAIL-PRINCIPAL-PROFESIONAL) El remitente canónico ES la persona: la orden del dueño
// 29/11 es que todo email de Posty llegue como carta personal del fundador. El guard P0 sigue
// intacto: un EMAIL_FROM válido del entorno manda; uno inválido cae a este canónico.
const DEFAULT_FROM = 'Valentino Caratini <hola@postycommunitymanager.com>';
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
  const subject = hasStreak ? "Your streak is alive: let's line up this week's posts" : "Let's line up your posts for this week";
  const why = "You are getting this reminder because you have a Posty account and haven't installed the app on your phone yet. Once you install it, these emails turn off by themselves.";
  const streakTxt = hasStreak ? `You've gone ${streak.current} ${streak.current === 1 ? 'week' : 'weeks'} in a row. We build this week's posts too, and the streak keeps growing.` : '';
  const missionParas = (mission && mission.length) ? [
    'Your photo mission for this week:',
    ...mission.map((s, i) => `${i + 1}. ${s}`),
    "Upload them in the app: they'll be the stars of your posts. With real content, everything comes out so much better.",
  ] : [];
  const missionHtml = (mission && mission.length) ? `
    <p style="${LETTER_P}"><b>Your photo mission for this week</b></p>
    ${mission.map((s, i) => `<p style="${LETTER_P}"><b>${i + 1}.</b> ${s}</p>`).join('')}
    <p style="${LETTER_P}">Upload them in the app: they'll be the stars of your posts. With real content, everything comes out so much better.</p>` : '';
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    streakTxt,
    ...missionParas,
    'New week, new posts. We build them with your products, your photos and your style, and we publish them for you. It takes 1 minute inside the app.',
    "We're fans of what you do, and we want your feed to show it.",
    `Build my week: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    ${hasStreak ? `<p style="${LETTER_P}">${streakTxt}</p>` : ''}
    ${missionHtml}
    <p style="${LETTER_P}">New week, new posts. We build them with your products, your photos and your style, and we publish them for you. It takes 1 minute inside the app.</p>
    <p style="${LETTER_P}">We're fans of what you do, and we want your feed to show it.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Build my week')}</p>`, 'en', { foot: why });
  const text = letterText(paras, 'en', { foot: why });
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function weeklyReminderEmail(user, baseUrl, streak, mission) {
  if (user && user.lang === 'en') return weeklyReminderEmailEn(user, baseUrl, streak, mission);
  const name = (user.email || '').split('@')[0];
  const cta = `${baseUrl}/#/app/semana`;
  const hasStreak = streak && streak.current > 0 && streak.level;
  const subject = hasStreak ? 'Tu racha sigue viva: armemos los posteos de esta semana' : 'Armemos los posteos de tu semana';
  const why = 'Te llega este recordatorio porque tenés cuenta en Posty y todavía no instalaste la app en tu teléfono. Cuando la instales, estos mails se apagan solos.';
  const streakTxt = hasStreak ? `Llevás ${streak.current} ${streak.current === 1 ? 'semana seguida' : 'semanas seguidas'}. Armamos los de esta semana y la racha sigue creciendo.` : '';
  const missionParas = (mission && mission.length) ? [
    'Tu misión de fotos de esta semana:',
    ...mission.map((s, i) => `${i + 1}. ${s}`),
    'Subilas en la app: van a protagonizar tus posteos. Con contenido real, todo sale muchísimo mejor.',
  ] : [];
  const missionHtml = (mission && mission.length) ? `
    <p style="${LETTER_P}"><b>Tu misión de fotos de esta semana</b></p>
    ${mission.map((s, i) => `<p style="${LETTER_P}"><b>${i + 1}.</b> ${s}</p>`).join('')}
    <p style="${LETTER_P}">Subilas en la app: van a protagonizar tus posteos. Con contenido real, todo sale muchísimo mejor.</p>` : '';
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    streakTxt,
    ...missionParas,
    'Nueva semana, nuevos posteos. Los armamos con tus productos, tus fotos y tu estilo, y los publicamos por vos. Te lleva 1 minuto desde la app.',
    'Somos fans de lo que hacés, y queremos que tu feed lo muestre.',
    `Armar mi semana: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    ${hasStreak ? `<p style="${LETTER_P}">${streakTxt}</p>` : ''}
    ${missionHtml}
    <p style="${LETTER_P}">Nueva semana, nuevos posteos. Los armamos con tus productos, tus fotos y tu estilo, y los publicamos por vos. Te lleva 1 minuto desde la app.</p>
    <p style="${LETTER_P}">Somos fans de lo que hacés, y queremos que tu feed lo muestre.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Armar mi semana')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

// LA CARA (2026-10-25 · regla de los dos motivos) — SUPERADA por el
// estándar carta de v1430 (ver el bloque EMAIL-PRINCIPAL-PROFESIONAL más
// abajo): la identidad de quien escribe ya no va en un banner con avatar
// (señal de Promociones) sino en el saludo y la firma de la carta. Las
// funciones emailFaceHeader/emailFounderHeader quedan como no-op para
// los importadores históricos (notify-email, ideas-email, wins,
// health-plays, recibo-lista, server, dogfood).
const EMAIL_FACE_BASE = () => process.env.BASE_URL || process.env.APP_URL || 'https://postycommunitymanager.com';

// (LOTE EMAIL-PRINCIPAL-PROFESIONAL · v1430 · orden del dueño 29/11/2026:
// «este posteo llega a promociones y no a la bandeja principal» + «todos
// los emails de posty tienen que llegar a la bandeja de entrada principal»
// + «no podemos arrancar con "che", tenemos que sonar mas profesional»)
// ESTÁNDAR ÚNICO DE EMAIL DE POSTY: CARTA PERSONAL DEL FUNDADOR.
// Texto primero, HTML mínimo: sin banner, sin tarjeta de color, sin
// avatar ni imágenes de cabecera, UN enlace en texto plano, asunto de
// persona (sin emojis ni tono de campaña), saludo profesional y firma
// personal. La autenticación del dominio ya está completa (SPF en raíz
// y en el subdominio send de Resend, DKIM resend._domainkey, DMARC):
// lo que mandaba estos correos a Promociones era el FORMATO de campaña.
// Las cabeceras visuales quedan como no-op: los módulos que las importan
// (notify-email, ideas-email, wins, health-plays, recibo-lista, server,
// dogfood) heredan la carta sin cambiar su código de llamada.
function emailFaceHeader(lang) { return ''; }
function emailFounderHeader(lang) { return ''; }

const FOUNDER_FROM = 'Valentino Caratini <hola@postycommunitymanager.com>';

const LETTER_P = 'font-size:15.5px;line-height:1.65;margin:0 0 14px;color:#222222';
function letterLinkHtml(url, label) {
  return `<a href="${url}" style="color:#2793C8;text-decoration:underline">${label}</a>`;
}
function letterSignHtml(lang, signOff) {
  const role = lang === 'en' ? 'Founder of Posty' : 'Fundador de Posty';
  return `<p style="font-size:15.5px;line-height:1.6;margin:26px 0 0;color:#222222">${signOff ? `${signOff}<br>` : ''}<b>Valentino Caratini</b><br><span style="color:#666666">${role}</span></p>`;
}
function letterFootHtml(lang, why) {
  const baja = lang === 'en'
    ? `Don't want these emails? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`
    : `¿No querés recibir estos emails? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`;
  return `<p style="font-size:12.5px;line-height:1.6;color:#777777;margin:30px 0 0;border-top:1px solid #E3E3E3;padding-top:14px">${why ? `${why}<br>` : ''}${baja}</p>`;
}
// La cáscara-carta: papel blanco, tipografía simple, firma y pie honesto.
// opts: { sign:false } sin firma · { signOff:'Con cariño,' } línea sobre
// la firma · { foot:'...' } motivo honesto del correo · { foot:null } sin pie.
function emailShell(inner, lang, opts) {
  const o = opts || {};
  const sign = o.sign === false ? '' : letterSignHtml(lang, o.signOff);
  const why = o.foot !== undefined ? o.foot : (lang === 'en' ? 'We are writing because you have content pending in Posty.' : 'Te escribimos porque tenés contenido pendiente en Posty.');
  const foot = why === null ? '' : letterFootHtml(lang, why);
  return `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;color:#222222;background:#FFFFFF;padding:26px 22px">
    ${inner}
    ${sign}
    ${foot}
  </div>`;
}
function emailFounderShell(inner, lang, opts) {
  const o = opts || {};
  const why = o.foot !== undefined ? o.foot : (lang === 'en' ? 'I am writing because you have a Posty account.' : 'Te escribo porque tenés tu cuenta en Posty.');
  return emailShell(inner, lang, { signOff: o.signOff, sign: o.sign, foot: why });
}
// Parte de texto plano equivalente de la carta (multipart de Resend).
function letterSignText(lang) {
  return `Valentino Caratini\n${lang === 'en' ? 'Founder of Posty' : 'Fundador de Posty'}`;
}
function letterFootText(lang, why) {
  const baja = lang === 'en' ? "Don't want these emails? Write to us at hola@postycommunitymanager.com." : '¿No querés recibir estos emails? Escribinos a hola@postycommunitymanager.com.';
  return (why ? `${why}\n` : '') + baja;
}
function letterText(paras, lang, opts) {
  const o = opts || {};
  const parts = (paras || []).filter((p) => p !== null && p !== undefined && String(p).trim() !== '');
  if (o.signOff) parts.push(o.signOff);
  if (o.sign !== false) parts.push(letterSignText(lang));
  if (o.foot !== null) parts.push(letterFootText(lang, o.foot || ''));
  return parts.join('\n\n');
}

// Firma del fundador en línea (compatibilidad: la importan módulos que
// la incrustaban en el cuerpo; las cartas nuevas firman desde la cáscara).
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
    <div style="margin:0 0 18px">
      <img src="${draftsNudgeEsc(x.img)}" alt="" style="width:100%;display:block">
      <p style="margin:8px 0 2px;font-size:15px;font-weight:700;color:#222222">${cap}</p>
      ${when ? `<p style="margin:0;font-size:13.5px;color:#666666">${draftsNudgeEsc(when)}</p>` : ''}
    </div>`;
  }).join('');
  const total = (user && user.count) || list.length;
  const rest = total - shown.length;
  const more = rest > 0 ? `
    <p style="font-size:14px;color:#666666;margin:0 0 18px">${lang === 'en' ? `+ ${rest} more waiting for your review` : `+ ${rest} más esperando tu revisión`}</p>` : '';
  return cards + more;
}

// Los mismos borradores como líneas de texto plano (parte text de la carta).
function draftsNudgeTextLines(user, lang) {
  const list = Array.isArray(user && user.drafts) ? user.drafts : [];
  const shown = list.filter((x) => x && x.img).slice(0, 3);
  if (!shown.length) return [];
  const tz = (user && user.tz) || 'America/Argentina/Buenos_Aires';
  const lines = shown.map((x) => {
    const cap = String(x.caption || '').split('\n')[0].trim();
    const when = draftsNudgeDayLabel(x.when, tz, lang);
    return when ? `${when}: ${cap}` : cap;
  });
  const total = (user && user.count) || list.length;
  const rest = total - shown.length;
  if (rest > 0) lines.push(lang === 'en' ? `+ ${rest} more waiting for your review` : `+ ${rest} más esperando tu revisión`);
  return lines;
}

function buildDraftsNudgeEmailEn(user, baseUrl) {
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = 'Your Instagram posts for this week are ready';
  // REGLA DE LOS DOS MOTIVOS (2026-10-25) en formato carta (v1430): con
  // link firmado de aprobación (user.approveUrl), la decisión se da con
  // un toque desde el email (enlace de texto principal) y la app queda
  // como camino secundario para revisar/editar antes. Sin approveUrl,
  // un solo enlace a la app.
  const approve = user && user.approveUrl ? String(user.approveUrl) : '';
  const lead = approve
    ? 'Approve them in one tap and they go out on schedule, or review and edit them in the app before they go out.'
    : 'Open the app to schedule them, or edit anything you want before they go out.';
  const linkParas = approve
    ? [`Approve my week: ${approve}`, `Or review them in the app first: ${cta}`]
    : [`Schedule my posts: ${cta}`];
  const linksHtml = approve ? `
    <p style="${LETTER_P}">${letterLinkHtml(approve, 'Approve my week')}</p>
    <p style="${LETTER_P}">Or ${letterLinkHtml(cta, 'review and edit them in the app')} first.</p>` : `
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Schedule my posts')}</p>`;
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    `I already built your posts for this week with your brand and your style. ${lead}`,
    ...draftsNudgeTextLines(user, 'en'),
    ...linkParas,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">I already built your posts for this week with your brand and your style. ${lead}</p>${draftsNudgeCards(user, 'en')}${linksHtml}`, 'en');
  const text = letterText(paras, 'en');
  return { subject, html, text };
}

function buildDraftsNudgeEmail(user, baseUrl) {
  if (user && user.lang === 'en') return buildDraftsNudgeEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = 'Tus posteos de la semana para Instagram ya están listos';
  // REGLA DE LOS DOS MOTIVOS (2026-10-25) en formato carta (v1430): con
  // user.approveUrl (link firmado /aprobar del barrido), la decisión se
  // da con un toque desde el email (enlace de texto principal) y la app
  // queda como camino secundario. Sin approveUrl, un solo enlace.
  const approve = user && user.approveUrl ? String(user.approveUrl) : '';
  const lead = approve
    ? 'Aprobalos con un toque y salen programados, o revisalos y editalos en la app antes de que salgan.'
    : 'Entrá a la app para programarlos, o editá lo que quieras antes de que salgan.';
  const linkParas = approve
    ? [`Aprobar mi semana: ${approve}`, `O revisalos en la app antes: ${cta}`]
    : [`Programar mis posteos: ${cta}`];
  const linksHtml = approve ? `
    <p style="${LETTER_P}">${letterLinkHtml(approve, 'Aprobar mi semana')}</p>
    <p style="${LETTER_P}">O ${letterLinkHtml(cta, 'revisalos y editalos en la app')} antes.</p>` : `
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Programar mis posteos')}</p>`;
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    `Ya armé tus posteos de la semana con tu marca y tu estilo. ${lead}`,
    ...draftsNudgeTextLines(user, 'es'),
    ...linkParas,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Ya armé tus posteos de la semana con tu marca y tu estilo. ${lead}</p>${draftsNudgeCards(user, 'es')}${linksHtml}`);
  const text = letterText(paras, 'es');
  return { subject, html, text };
}

// Wrapper de envío (firma intacta para scheduler.js): construye y manda.
function draftsNudgeEmail(user, baseUrl) {
  const b = buildDraftsNudgeEmail(user, baseUrl);
  return sendEmail({ to: user.email, subject: b.subject, html: b.html, text: b.text });
}

function trialAbandonEmailEn(lead, baseUrl, bizName, link) {
  const biz = String(bizName || 'your business').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(bizName || 'your business').slice(0, 80);
  const subject = 'Your week is still saved';
  const why = "This is the only notice we'll send you: your week deletes itself in 72 hours. You left your email in Posty's free trial.";
  const paras = [
    "Hi, I'm Valentino, founder of Posty.",
    `Your week is still saved. We built it for ${bizTxt} and it came out great. We're fans of what you do, and this week shows it.`,
    `See my week: ${link}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Your week is still saved. We built it for <b>${biz}</b> and it came out great. We're fans of what you do, and this week shows it.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'See my week')}</p>`, 'en', { foot: why });
  const text = letterText(paras, 'en', { foot: why });
  return sendEmail({ to: lead.email, subject, html, text, from: FOUNDER_FROM });
}

function trialAbandonEmail(lead, baseUrl, bizName, link, lang) {
  if (lang === 'en') return trialAbandonEmailEn(lead, baseUrl, bizName, link);
  const biz = String(bizName || 'tu negocio').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(bizName || 'tu negocio').slice(0, 80);
  const subject = 'Tu semana sigue guardada';
  const why = 'Este es el único aviso que te mandamos: tu semana se borra sola en 72 horas. Dejaste tu email en la prueba gratuita de Posty.';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    `Tu semana sigue guardada. La armamos para ${bizTxt} y quedó muy bien. Somos fans de lo que hacés, y esta semana lo muestra.`,
    `Ver mi semana: ${link}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Tu semana sigue guardada. La armamos para <b>${biz}</b> y quedó muy bien. Somos fans de lo que hacés, y esta semana lo muestra.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Ver mi semana')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: lead.email, subject, html, text, from: FOUNDER_FROM });
}

function trialPostReadyEmailEn(lead, baseUrl, bizName, link) {
  const biz = String(bizName || 'your business').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(bizName || 'your business').slice(0, 80);
  const subject = 'Your post for tomorrow is ready';
  const why = "You left your email in Posty's free trial.";
  const paras = [
    "Hi, I'm Valentino, founder of Posty.",
    `Your post for tomorrow is ready. We built it for ${bizTxt} and it's waiting for you. We're fans of what you do, and it shows in this one.`,
    `Take a look: ${link}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Your post for tomorrow is ready. We built it for <b>${biz}</b> and it's waiting for you. We're fans of what you do, and it shows in this one.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Take a look')}</p>`, 'en', { foot: why });
  const text = letterText(paras, 'en', { foot: why });
  return sendEmail({ to: lead.email, subject, html, text, from: FOUNDER_FROM });
}

function trialPostReadyEmail(lead, baseUrl, bizName, link, lang) {
  if (lang === 'en') return trialPostReadyEmailEn(lead, baseUrl, bizName, link);
  const biz = String(bizName || 'tu negocio').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(bizName || 'tu negocio').slice(0, 80);
  const subject = 'Tu posteo de mañana está listo';
  const why = 'Dejaste tu email en la prueba gratuita de Posty.';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    `Tu posteo de mañana está listo. Lo armamos para ${bizTxt} y te está esperando. Somos fans de lo que hacés, y en este posteo se nota.`,
    `Miralo acá: ${link}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Tu posteo de mañana está listo. Lo armamos para <b>${biz}</b> y te está esperando. Somos fans de lo que hacés, y en este posteo se nota.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Miralo acá')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: lead.email, subject, html, text, from: FOUNDER_FROM });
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
  <p style="margin:22px 0 2px;font-size:16.5px"><a href="${cta}" style="color:#2793C8;text-decoration:underline">${ctaTxt}</a></p>
  ${P(draftsNudgeEsc(lineas[2]))}
  <div style="margin-top:20px;font-size:16.5px;line-height:1.5;color:#22384C">${sign}<br><b style="color:#0A1E33">valentino</b></div>
  <div style="margin-top:14px;font-size:12px;line-height:1.5;color:#8CA1B1">${draftsNudgeEsc(foot)}</div>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

// (LOTE PRIMER-INGRESO-PERFECTO · v1514) La carta liviana del fundador
// para el aviso «tu semana está lista» del PRIMER INGRESO: sale en el
// acto cuando la primera pieza de la primera semana se hace visible
// (la manda primer-ingreso.js por el canal email cuando la cuenta no
// tiene suscripción push). Misma forma que la carta del primer posteo
// listo: texto primero, minúscula de amigo, un solo link a su semana.
function semanaListaEmail(user, baseUrl, link) {
  const en = !!(user && user.lang === 'en');
  const base = (baseUrl || EMAIL_FACE_BASE()).replace(/\/$/, '');
  const cta = link || `${base}/#/app/inicio`;
  const subject = en ? 'your week is ready' : 'tu semana está lista';
  const lineas = en ? [
    "hi! i'm valentino caratini, founder of posty.",
    'your week is ready: your first post is already on your home, and the next ones are on their way. take a look at the whole week:',
    "i'm here for your business to do well, truly. if you want to tell me anything, just reply to this email: it comes straight to me and i'll answer you.",
  ] : [
    'hola! soy valentino caratini, founder de posty.',
    'tu semana ya está lista: tu primer posteo ya se ve en tu inicio, y los que vienen ya están en camino. mirá la semana completa acá:',
    'yo estoy para que a tu negocio le vaya bien, de verdad. si querés decirme algo, respondé este mail: me llega a mí y te contesto.',
  ];
  const ctaTxt = en ? 'see my week →' : 'ver mi semana →';
  const sign = en ? 'hugs,' : 'abrazo,';
  const foot = en
    ? 'i\'m writing to you because you built your week on posty and your first post is now visible · postycommunitymanager.com'
    : 'te escribo porque armaste tu semana en posty y tu primer posteo ya está visible · postycommunitymanager.com';
  const text = `${lineas[0]}\n\n${lineas[1]}\n${cta}\n\n${lineas[2]}\n\n${sign}\nvalentino\n\n— ${foot}`;
  const P = (t, first) => `<p style="margin:${first ? '2px' : '16px'} 0 0;font-size:16.5px;line-height:1.62;color:#22384C">${t}</p>`;
  const html = `<!DOCTYPE html><html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FAFBFC;font-family:-apple-system,'Segoe UI',Roboto,'Liberation Sans',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAFBFC"><tr><td align="center" style="padding:34px 12px 44px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E7EEF3;border-radius:14px"><tr><td style="padding:26px 34px 22px">
  ${P(draftsNudgeEsc(lineas[0]), true)}
  ${P(draftsNudgeEsc(lineas[1]))}
  <p style="margin:22px 0 2px;font-size:16.5px"><a href="${cta}" style="color:#2793C8;text-decoration:underline">${ctaTxt}</a></p>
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
  <p style="margin:24px 0 2px;font-size:16.5px"><a href="${data.irUrl}" style="color:#2793C8;text-decoration:underline">${cta}</a></p>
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
  const subject = 'Your posts for the week, ready in 2 minutes';
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    "This week your posts can be ready without you thinking about a thing: we build them for you, with copy, designs and a reel in your brand and your style. We're fans of what you do.",
    `Let's build your week: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">This week your posts can be ready without you thinking about a thing: we build them for you, with copy, designs and a reel in your brand and your style. We're fans of what you do.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, "Let's build your week")}</p>`, 'en');
  const text = letterText(paras, 'en');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function emptyWeekEmail(user, baseUrl) {
  if (user && user.lang === 'en') return emptyWeekEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/ideas`;
  const subject = 'Tus posteos de la semana, listos en 2 minutos';
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    'Esta semana tus posteos pueden estar listos sin que pienses en nada: los armamos por vos, con textos, diseños y un reel con tu marca y tu estilo. Somos fans de lo que hacés.',
    `Armemos tu semana: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Esta semana tus posteos pueden estar listos sin que pienses en nada: los armamos por vos, con textos, diseños y un reel con tu marca y tu estilo. Somos fans de lo que hacés.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Armemos tu semana')}</p>`);
  const text = letterText(paras, 'es');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function publishedEmailEn(user, post, baseUrl, permalink, isFirst, referralLink) {
  const name = (user.name || '').trim();
  const isVideo = post.media_type === 'video';
  const subject = `Your ${isVideo ? 'reel' : 'post'} is live on Instagram`;
  const why = 'We are writing because your posts go out through Posty.';
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    `Your ${isVideo ? 'reel' : 'post'} is now published on Instagram.`,
    isFirst ? "It's your first post with Posty. The first of many: I'll make sure every week comes out better." : '',
    "You didn't have to do a thing: Posty took care of everything.",
    permalink ? `View on Instagram: ${permalink}` : '',
    referralLink ? `Know someone with a business? If they join with your link, you both get 50% off: ${referralLink}` : '',
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}"><b>Your ${isVideo ? 'reel' : 'post'} is now published on Instagram.</b></p>
    ${isFirst ? `<p style="${LETTER_P}">It's your first post with Posty. The first of many: I'll make sure every week comes out better.</p>` : ''}
    <p style="${LETTER_P}">You didn't have to do a thing: Posty took care of everything.</p>
    ${permalink ? `<p style="${LETTER_P}">${letterLinkHtml(permalink, 'View on Instagram')}</p>` : ''}
    ${referralLink ? `<p style="${LETTER_P}">Know someone with a business? If they join with your link, you both get 50% off: ${letterLinkHtml(referralLink, referralLink)}</p>` : ''}`, 'en', { foot: why, signOff: 'With love,' });
  const text = letterText(paras, 'en', { foot: why, signOff: 'With love,' });
  return sendEmail({ to: user.email, subject, html, text });
}

function publishedEmail(user, post, baseUrl, permalink, isFirst, referralLink) {
  if (user && user.lang === 'en') return publishedEmailEn(user, post, baseUrl, permalink, isFirst, referralLink);
  const name = (user.name || '').trim();
  const isVideo = post.media_type === 'video';
  const subject = `Tu ${isVideo ? 'reel' : 'posteo'} ya salió en Instagram`;
  const why = 'Te escribimos porque tus posteos salen desde Posty.';
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    `Tu ${isVideo ? 'reel' : 'posteo'} ya está publicado en Instagram.`,
    isFirst ? 'Es tu primer posteo con Posty. El primero de muchos: me ocupo de que cada semana salga mejor.' : '',
    'No tuviste que hacer nada: Posty se encargó de todo.',
    permalink ? `Ver en Instagram: ${permalink}` : '',
    referralLink ? `¿Conocés a alguien con un negocio? Si se suma con tu link, los dos tienen 50% off: ${referralLink}` : '',
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}"><b>Tu ${isVideo ? 'reel' : 'posteo'} ya está publicado en Instagram.</b></p>
    ${isFirst ? `<p style="${LETTER_P}">Es tu primer posteo con Posty. El primero de muchos: me ocupo de que cada semana salga mejor.</p>` : ''}
    <p style="${LETTER_P}">No tuviste que hacer nada: Posty se encargó de todo.</p>
    ${permalink ? `<p style="${LETTER_P}">${letterLinkHtml(permalink, 'Ver en Instagram')}</p>` : ''}
    ${referralLink ? `<p style="${LETTER_P}">¿Conocés a alguien con un negocio? Si se suma con tu link, los dos tienen 50% off: ${letterLinkHtml(referralLink, referralLink)}</p>` : ''}`, 'es', { foot: why, signOff: 'Con cariño,' });
  const text = letterText(paras, 'es', { foot: why, signOff: 'Con cariño,' });
  return sendEmail({ to: user.email, subject, html, text });
}

function weeklyReportEmailEn(user, baseUrl, rows) {
  const name = (user.name || '').trim();
  const tot = rows.reduce((a, r) => ({
    reach: a.reach + (r.reach || 0),
    likes: a.likes + (r.likes || 0),
    comments: a.comments + (r.comments || 0),
  }), { reach: 0, likes: 0, comments: 0 });
  const best = rows.slice().sort((a, b) => (b.reach || 0) - (a.reach || 0))[0];
  const bestCap = best ? String(best.caption || '').split('\n')[0].slice(0, 60) : '';
  const subject = `Your week on Instagram: ${tot.reach.toLocaleString('en-US')} people reached`;
  const why = 'This is the weekly summary of your Posty account.';
  const rowLines = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Story' : 'Post');
    return `${cap.replace(/</g, '&lt;')}: ${(r.reach || 0).toLocaleString('en-US')} reach, ${r.likes || 0} likes, ${r.comments || 0} comments`;
  });
  const rowLinesTxt = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Story' : 'Post');
    return `${cap}: ${(r.reach || 0).toLocaleString('en-US')} reach, ${r.likes || 0} likes, ${r.comments || 0} comments`;
  });
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    "Here's how your week did on Instagram:",
    `Reach: ${tot.reach.toLocaleString('en-US')} people`,
    `Likes: ${tot.likes.toLocaleString('en-US')}`,
    `Comments: ${tot.comments.toLocaleString('en-US')}`,
    bestCap ? `Your best post: "${bestCap}"` : '',
    ...rowLinesTxt,
    'All of this, while you ran your business. Next week, even more.',
    `See my week: ${baseUrl}/`,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Here's how your week did on Instagram:</p>
    <p style="${LETTER_P}">Reach: <b>${tot.reach.toLocaleString('en-US')} people</b><br>Likes: <b>${tot.likes.toLocaleString('en-US')}</b><br>Comments: <b>${tot.comments.toLocaleString('en-US')}</b></p>
    ${bestCap ? `<p style="${LETTER_P}">Your best post: <b>"${bestCap.replace(/</g, '&lt;')}"</b></p>` : ''}
    ${rowLines.map(l => `<p style="${LETTER_P}">${l}</p>`).join('')}
    <p style="${LETTER_P}">All of this, while you ran your business. Next week, even more.</p>
    <p style="${LETTER_P}">${letterLinkHtml(`${baseUrl}/`, 'See my week')}</p>`, 'en', { foot: why });
  const text = letterText(paras, 'en', { foot: why });
  return sendEmail({ to: user.email, subject, html, text });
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
  const subject = `Tu semana en Instagram: ${tot.reach.toLocaleString('es-AR')} personas alcanzadas`;
  const why = 'Este es el resumen semanal de tu cuenta en Posty.';
  const rowLines = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Historia' : 'Posteo');
    return `${cap.replace(/</g, '&lt;')}: ${(r.reach || 0).toLocaleString('es-AR')} de alcance, ${r.likes || 0} me gusta, ${r.comments || 0} comentarios`;
  });
  const rowLinesTxt = rows.map(r => {
    const cap = String(r.caption || '').split('\n')[0].slice(0, 70) || (r.media_type === 'story' ? 'Historia' : 'Posteo');
    return `${cap}: ${(r.reach || 0).toLocaleString('es-AR')} de alcance, ${r.likes || 0} me gusta, ${r.comments || 0} comentarios`;
  });
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    'Así rindió tu semana en Instagram:',
    `Alcance: ${tot.reach.toLocaleString('es-AR')} personas`,
    `Me gusta: ${tot.likes.toLocaleString('es-AR')}`,
    `Comentarios: ${tot.comments.toLocaleString('es-AR')}`,
    bestCap ? `Tu mejor posteo: "${bestCap}"` : '',
    ...rowLinesTxt,
    'Todo esto, mientras vos atendías tu negocio. La semana que viene, más.',
    `Ver mi semana: ${baseUrl}/`,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Así rindió tu semana en Instagram:</p>
    <p style="${LETTER_P}">Alcance: <b>${tot.reach.toLocaleString('es-AR')} personas</b><br>Me gusta: <b>${tot.likes.toLocaleString('es-AR')}</b><br>Comentarios: <b>${tot.comments.toLocaleString('es-AR')}</b></p>
    ${bestCap ? `<p style="${LETTER_P}">Tu mejor posteo: <b>"${bestCap.replace(/</g, '&lt;')}"</b></p>` : ''}
    ${rowLines.map(l => `<p style="${LETTER_P}">${l}</p>`).join('')}
    <p style="${LETTER_P}">Todo esto, mientras vos atendías tu negocio. La semana que viene, más.</p>
    <p style="${LETTER_P}">${letterLinkHtml(`${baseUrl}/`, 'Ver mi semana')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: user.email, subject, html, text });
}

function trialExpiryEmailEn(user, baseUrl) {
  const cta = `${baseUrl}/#/app/ajustes`;
  const subject = 'Your trial ends tomorrow';
  const paras = [
    "Hi, I'm Valentino, founder of Posty.",
    'Your free trial ends tomorrow, and we don\'t want your posts to stop. Pick your plan and your week keeps going out as always: every post goes out on its own, every day, and you just watch how it looks.',
    `See plans: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Your free trial ends tomorrow, and we don't want your posts to stop. Pick your plan and your week keeps going out as always: every post goes out on its own, every day, and you just watch how it looks.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'See plans')}</p>`, 'en');
  const text = letterText(paras, 'en');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function trialExpiryEmail(user, baseUrl) {
  if (user && user.lang === 'en') return trialExpiryEmailEn(user, baseUrl);
  const cta = `${baseUrl}/#/app/ajustes`;
  const subject = 'Mañana se termina tu prueba';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    'Mañana se termina tu prueba gratis, y no queremos que tus posteos frenen. Elegí tu plan y tu semana sigue saliendo como siempre: cada posteo sale solo, todos los días, y vos solo mirás cómo queda.',
    `Ver planes: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Mañana se termina tu prueba gratis, y no queremos que tus posteos frenen. Elegí tu plan y tu semana sigue saliendo como siempre: cada posteo sale solo, todos los días, y vos solo mirás cómo queda.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Ver planes')}</p>`);
  const text = letterText(paras, 'es');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function firstPublishNudgeEmailEn(user, baseUrl) {
  const name = String(user.name || '').trim();
  const n = Number(user.drafts) || 0;
  const cta = `${baseUrl}/#/app/schedule`;
  const subject = 'Your first post is ready to go live';
  const body = n > 0
    ? 'We already built your posts with your brand and your style. The best part is still missing: seeing the first one live on your Instagram. Publish it in one tap, and we take care of the rest.'
    : "Your trial is still running and your first post hasn't gone out yet. Let's change that right now: tap the link, we build your first post on the spot and publish it together.";
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    body,
    `Publish my first one: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">${body}</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Publish my first one')}</p>`, 'en');
  const text = letterText(paras, 'en');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function firstPublishNudgeEmail(user, baseUrl) {
  if (user && user.lang === 'en') return firstPublishNudgeEmailEn(user, baseUrl);
  const name = String(user.name || '').trim();
  const n = Number(user.drafts) || 0;
  const cta = `${baseUrl}/#/app/schedule`;
  const subject = 'Tu primer posteo está listo para salir';
  const body = n > 0
    ? 'Ya dejamos tus posteos armados con tu marca y tu estilo. Falta lo mejor: ver el primero vivo en tu Instagram. Publicalo con un toque y nosotros nos ocupamos del resto.'
    : 'Tu prueba sigue corriendo y todavía no salió tu primer posteo. Vamos a cambiar eso ahora: tocá el enlace, armamos tu primer posteo al toque y lo publicamos juntos.';
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    body,
    `Publicar mi primero: ${cta}`,
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">${body}</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Publicar mi primero')}</p>`);
  const text = letterText(paras, 'es');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

// FUNDAMENTO-NACIMIENTO (M371) — email T1-b de rescate: el alta
// quedó sin Instagram/fundamento y sin primer posteo; se pide el @
// o la web respondiendo este email, antes de que la prueba venza
// en silencio (162 vencía hoy con 0 posteos). Un solo paso.
function fundamentoRescateEmailEn(user, baseUrl) {
  const cta = `${baseUrl}/#/app/inicio`;
  const subject = 'Your first post is waiting on one thing';
  const body = 'You created your Posty account but we still cannot build your first post: we need your Instagram handle or your website to study your real product. Reply to this email with your @ or your link and we take it from there — your trial posts are on us.';
  const paras = ['Hi, I\'m Valentino, founder of Posty.', body, `Or connect it here: ${cta}`];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">${body}</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Connect my Instagram')}</p>`, 'en');
  return sendEmail({ to: user.email, subject, html, text: letterText(paras, 'en'), from: FOUNDER_FROM });
}
function fundamentoRescateEmail(user, baseUrl) {
  if (user && user.lang === 'en') return fundamentoRescateEmailEn(user, baseUrl);
  const cta = `${baseUrl}/#/app/inicio`;
  const subject = 'Tu primer posteo espera una sola cosa';
  const body = 'Creaste tu cuenta de Posty pero todavía no podemos armar tu primer posteo: necesitamos tu Instagram o tu web para estudiar tu producto real. Respondé este email con tu @ o tu link y nosotros nos ocupamos del resto — los posteos de tu prueba van por nuestra cuenta.';
  const paras = ['Hola, soy Valentino, fundador de Posty.', body, `O conectalo acá: ${cta}`];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">${body}</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Conectar mi Instagram')}</p>`);
  return sendEmail({ to: user.email, subject, html, text: letterText(paras, 'es'), from: FOUNDER_FROM });
}

function ventyCodeEmail(email, link, lang) {
  // Venty es otro producto y conserva su voz (minúsculas, directa); el
  // estándar v1430 le aplica la cáscara: carta sin banner, sin firma del
  // fundador, sin pie de Posty, asunto sin emoji y enlace en texto plano.
  if (lang === 'en') {
    const subject = 'Sign in to Venty, no password needed';
    const html = emailShell(`
    <p style="${LETTER_P}">tap it and you're in, no password needed (valid for 5 minutes)</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'open my venty')}</p>
    <p style="${LETTER_P}">sent to you by <b>venty</b></p>`, 'en', { sign: false, foot: null });
    const text = `tap it and you're in, no password needed (valid for 5 minutes)\n\nopen my venty: ${link}\n\nsent to you by venty`;
    return sendEmail({ to: email, subject, html, text });
  }
  const subject = 'Entrá a tu Venty, sin contraseña';
  const html = emailShell(`
    <p style="${LETTER_P}">tocalo y entrás a tu venty, sin contraseña (vale 5 minutos)</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'entrar a mi venty')}</p>
    <p style="${LETTER_P}">te lo manda <b>venty</b></p>`, 'es', { sign: false, foot: null });
  const text = `tocalo y entrás a tu venty, sin contraseña (vale 5 minutos)\n\nentrar a mi venty: ${link}\n\nte lo manda venty`;
  return sendEmail({ to: email, subject, html, text });
}

function magicLinkEmail(email, link, lang) {
  if (lang === 'en') {
    const subject = 'Your link to sign in to Posty';
    const why = 'We are writing because you asked to sign in to your Posty account.';
    const paras = [
      "Hi, I'm Valentino, founder of Posty.",
      "Tap the link and you're in, no password needed. It's valid for 15 minutes and it's single-use.",
      `Sign in to Posty: ${link}`,
    ];
    const html = emailShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Tap the link and you're in, no password needed. It's valid for 15 minutes and it's single-use.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Sign in to Posty')}</p>`, 'en', { foot: why });
    const text = letterText(paras, 'en', { foot: why });
    return sendEmail({ to: email, subject, html, text });
  }
  const subject = 'Tu enlace para entrar a Posty';
  const why = 'Te escribimos porque pediste entrar a tu cuenta de Posty.';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    'Tocá el enlace y entrás directo, sin contraseña. Vale 15 minutos y es de un solo uso.',
    `Entrar a Posty: ${link}`,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Tocá el enlace y entrás directo, sin contraseña. Vale 15 minutos y es de un solo uso.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Entrar a Posty')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: email, subject, html, text });
}

function returnLinkEmail(email, link, lang) {
  if (lang === 'en') {
    const subject = 'Your Posty week: one tap and you are in';
    const why = 'We are writing because you asked to get back to your Posty week.';
    const paras = [
      "Hi, I'm Valentino, founder of Posty.",
      "Tap the link and you're straight into your week, no password needed. It's valid for 24 hours.",
      `Open my week: ${link}`,
    ];
    const html = emailShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Tap the link and you're straight into your week, no password needed. It's valid for 24 hours.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Open my week')}</p>`, 'en', { foot: why });
    const text = letterText(paras, 'en', { foot: why });
    return sendEmail({ to: email, subject, html, text });
  }
  const subject = 'Tu semana de Posty: un toque y entrás';
  const why = 'Te escribimos porque pediste volver a tu semana de Posty.';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    'Tocá el enlace y entrás directo a tu semana, sin contraseña. Vale 24 horas.',
    `Abrir mi semana: ${link}`,
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Tocá el enlace y entrás directo a tu semana, sin contraseña. Vale 24 horas.</p>
    <p style="${LETTER_P}">${letterLinkHtml(link, 'Abrir mi semana')}</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: email, subject, html, text });
}

function returnNoticeEmail(email, lang) {
  if (lang === 'en') {
    const subject = 'Your Posty week link is on its way';
    const why = 'We are writing because you asked to get back to your Posty week.';
    const paras = [
      "Hi, I'm Valentino, founder of Posty.",
      "We just sent the link to your week to your Instagram DMs and to your business's public email. Tap it there and you're in, no password needed.",
      "Not there in a few minutes? Ask for a new one from the \"Back to my week\" door.",
    ];
    const html = emailShell(`
    <p style="${LETTER_P}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">We just sent the link to your week to your Instagram DMs and to your business's public email. Tap it there and you're in, no password needed.</p>
    <p style="${LETTER_P}">Not there in a few minutes? Ask for a new one from the "Back to my week" door.</p>`, 'en', { foot: why });
    const text = letterText(paras, 'en', { foot: why });
    return sendEmail({ to: email, subject, html, text });
  }
  const subject = 'Tu link de Posty ya está en camino';
  const why = 'Te escribimos porque pediste volver a tu semana de Posty.';
  const paras = [
    'Hola, soy Valentino, fundador de Posty.',
    'Acabamos de mandar el link de tu semana a tus DMs de Instagram y al email público de tu negocio. Tocalo ahí y entrás directo, sin contraseña.',
    '¿En unos minutos no está? Pedí uno nuevo desde la puerta «Volver a mi semana».',
  ];
  const html = emailShell(`
    <p style="${LETTER_P}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Acabamos de mandar el link de tu semana a tus DMs de Instagram y al email público de tu negocio. Tocalo ahí y entrás directo, sin contraseña.</p>
    <p style="${LETTER_P}">¿En unos minutos no está? Pedí uno nuevo desde la puerta «Volver a mi semana».</p>`, 'es', { foot: why });
  const text = letterText(paras, 'es', { foot: why });
  return sendEmail({ to: email, subject, html, text });
}

function photoRitualEmailEn(user, baseUrl, missionText) {
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/schedule?fotos=semana`;
  const subject = 'This week, can you send us 3 to 5 photos of your business?';
  const idea = String(missionText || '').replace(/</g, '&lt;').trim();
  const ideaTxt = String(missionText || '').trim();
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    "We're building this week's posts and we want them to feature your real business, not generic photos. Can you send us 3 to 5 photos? Whatever you have on your phone, just as they are: we polish them and turn them into posts. We're fans of what you do, and your own photos show it best.",
    ideaTxt ? `Idea of the week: ${ideaTxt}` : '',
    `Upload my photos: ${cta}`,
    'Can you manage fewer, or none at all? No worries: we create the images ourselves, as always. But with yours, your posts sell twice as much.',
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">We're building this week's posts and we want them to feature <b>your real business</b>, not generic photos. Can you send us <b>3 to 5 photos</b>? Whatever you have on your phone, just as they are: we polish them and turn them into posts. We're fans of what you do, and your own photos show it best.</p>
    ${idea ? `<p style="${LETTER_P}"><b>Idea of the week:</b> ${idea}</p>` : ''}
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Upload my photos')}</p>
    <p style="${LETTER_P}">Can you manage fewer, or none at all? No worries: we create the images ourselves, as always. But with yours, your posts sell twice as much.</p>`, 'en');
  const text = letterText(paras, 'en');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function photoRitualEmail(user, baseUrl, missionText) {
  if (user && user.lang === 'en') return photoRitualEmailEn(user, baseUrl, missionText);
  const name = (user.name || '').trim();
  const cta = `${baseUrl}/#/app/schedule?fotos=semana`;
  const subject = 'Esta semana, ¿nos pasás 3 a 5 fotos de tu negocio?';
  const idea = String(missionText || '').replace(/</g, '&lt;').trim();
  const ideaTxt = String(missionText || '').trim();
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    'Estamos armando los posteos de esta semana y queremos que salgan con tu negocio real, no con fotos genéricas. ¿Nos pasás 3 a 5 fotos? Las que tengas en el celular, como salgan: las arreglamos y las convertimos en posteos. Somos fans de lo que hacés, y tus fotos propias son las que mejor lo muestran.',
    ideaTxt ? `Idea de la semana: ${ideaTxt}` : '',
    `Subir mis fotos: ${cta}`,
    '¿Llegás a menos, o a ninguna? No pasa nada: creamos las imágenes nosotros, como siempre. Pero con las tuyas, tus posteos venden el doble.',
  ];
  const html = emailFounderShell(`
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Estamos armando los posteos de esta semana y queremos que salgan con <b>tu negocio real</b>, no con fotos genéricas. ¿Nos pasás <b>3 a 5 fotos</b>? Las que tengas en el celular, como salgan: las arreglamos y las convertimos en posteos. Somos fans de lo que hacés, y tus fotos propias son las que mejor lo muestran.</p>
    ${idea ? `<p style="${LETTER_P}"><b>Idea de la semana:</b> ${idea}</p>` : ''}
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Subir mis fotos')}</p>
    <p style="${LETTER_P}">¿Llegás a menos, o a ninguna? No pasa nada: creamos las imágenes nosotros, como siempre. Pero con las tuyas, tus posteos venden el doble.</p>`);
  const text = letterText(paras, 'es');
  return sendEmail({ to: user.email, subject, html, text, from: FOUNDER_FROM });
}

function trialClosedEmailEn(user, baseUrl) {
  const name = (user.name || '').trim();
  const biz = String(user.biz || '').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(user.biz || '').slice(0, 80);
  const subject = 'Your trial ended: your week is saved';
  const cta = `${baseUrl}/#/app/ajustes?plan=1`;
  const bodyTxt = `Your trial just ended${bizTxt ? `, and everything we built for ${bizTxt} stays right here` : ''}: your week is ready and saved, with your posts, your colors and everything we learned about your business. We're fans of what you do, and we would love to keep building it with you. If you join, it's all waiting for you exactly as you left it.`;
  const paras = [
    `Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.`,
    bodyTxt,
    `Pay for my plan: ${cta}`,
  ];
  const inner = `
    <p style="${LETTER_P}">Hi${name ? `, ${name}` : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${LETTER_P}">Your trial just ended${biz ? `, and everything we built for <strong>${biz}</strong> stays right here` : ''}: your week is ready and saved, with your posts, your colors and everything we learned about your business. We're fans of what you do, and we would love to keep building it with you. If you join, it's all waiting for you exactly as you left it.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Pay for my plan')}</p>`;
  const text = letterText(paras, 'en');
  return sendEmail({ to: user.email, subject, html: emailFounderShell(inner, 'en'), text, from: FOUNDER_FROM });
}
function trialClosedEmail(user, baseUrl) {
  if (user && user.lang === 'en') return trialClosedEmailEn(user, baseUrl);
  const name = (user.name || '').trim();
  const biz = String(user.biz || '').replace(/</g, '&lt;').slice(0, 80);
  const bizTxt = String(user.biz || '').slice(0, 80);
  const subject = 'Tu prueba terminó: tu semana quedó guardada';
  const cta = `${baseUrl}/#/app/ajustes?plan=1`;
  const bodyTxt = `Tu prueba acaba de terminar${bizTxt ? `, y todo lo que armamos para ${bizTxt} queda acá` : ''}: tu semana quedó lista y guardada, con tus posteos, tus colores y todo lo que aprendimos de tu negocio. Somos fans de lo que hacés, y nos encantaría seguir armándola con vos. Si te sumás, te espera tal cual la dejaste.`;
  const paras = [
    `Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.`,
    bodyTxt,
    `Pagar mi plan: ${cta}`,
  ];
  const inner = `
    <p style="${LETTER_P}">Hola${name ? `, ${name}` : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${LETTER_P}">Tu prueba acaba de terminar${biz ? `, y todo lo que armamos para <strong>${biz}</strong> queda acá` : ''}: tu semana quedó lista y guardada, con tus posteos, tus colores y todo lo que aprendimos de tu negocio. Somos fans de lo que hacés, y nos encantaría seguir armándola con vos. Si te sumás, te espera tal cual la dejaste.</p>
    <p style="${LETTER_P}">${letterLinkHtml(cta, 'Pagar mi plan')}</p>`;
  const text = letterText(paras, 'es');
  return sendEmail({ to: user.email, subject, html: emailFounderShell(inner), text, from: FOUNDER_FROM });
}

module.exports = { emailConfigured, sendEmail, setSendLogger, emailShell, emailFaceHeader, emailFounderHeader, emailFounderShell, founderSignLine, FOUNDER_FROM, weeklyReminderEmail, draftsNudgeEmail, buildDraftsNudgeEmail, emptyWeekEmail, publishedEmail, weeklyReportEmail, trialAbandonEmail, trialPostReadyEmail, trialRecuerdaEmail, primerPosteoListoEmail, semanaListaEmail, founderTouchEmail, founderTouchEmailEn, trialExpiryEmail, trialClosedEmail, magicLinkEmail, returnLinkEmail, returnNoticeEmail, ventyCodeEmail, firstPublishNudgeEmail, photoRitualEmail, fundamentoRescateEmail };
