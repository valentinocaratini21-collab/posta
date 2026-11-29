// notify-email.js — "Posty te avisa": avisos de aprobación por email (Resend).
//
// Exports:
//   sendApprovalEmail(db, post) — aviso 3h antes con botones Aceptar/Rechazar firmados (válidos 4h).
//   sendMissedEmail(db, post)   — aviso "no se publicó porque no lo aprobaste", con CTA firmado (un tap, sin login).
// Ambas: async, nunca tiran (try/catch + log), retornan {ok:false, reason} en silencio
// si no hay email configurado o el usuario no tiene email (el push cubre).
'use strict';

const { sendEmail, emailConfigured } = require('./email');
const { signAction, signWeekAction, absoluteMediaUrl, userHourLabel } = require('./approval');
const { buildWeekEmailV4 } = require('./email-semana-v4');

const BASE_URL = () => process.env.APP_URL || 'https://postycommunitymanager.com';

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getUser(db, userId) {
  try {
    // FIX RAÍZ (2026-10-22, hallazgo de producción): la columna se llama
    // client_name — pedir 'name' reventaba la query en silencio dentro de
    // este try/catch y TODOS los emails del módulo devolvían "usuario sin
    // email" sin enviar jamás (aprobaciones y posteos perdidos muertos
    // desde su origen).
    const r = db.prepare('SELECT email, lang, client_name AS name FROM users WHERE id = ?').get(userId);
    return r || null;
  } catch (e) {
    return null;
  }
}

function getImageBaseUrl(db, userId) {
  try {
    const r = db.prepare('SELECT image_base_url FROM settings WHERE user_id = ?').get(userId);
    return (r && r.image_base_url) || '';
  } catch (e) {
    return '';
  }
}

// Misma cabecera visual que los emails de email.js: la CARA compartida
// (emailFaceHeader — avatar + «Posty — tu community manager») sobre fondo claro.
// (v373 · paridad total) lang='en' → pie en inglés (el mismo texto que usa
// el emailShell de email.js); sin lang, el pie ES histórico exacto.
// (LOTE EMAIL-PRINCIPAL-PROFESIONAL · v1430) La cáscara local pasa a ser
// la CARTA del estándar de la casa (la misma que emailShell de email.js):
// papel blanco, sin banner ni caja de color, firma del fundador y pie
// honesto. NP = párrafo de carta; nText arma la parte de texto plano.
const NP = 'font-size:15.5px;line-height:1.65;margin:0 0 14px;color:#222222';
function nLink(url, label) {
  return `<a href="${url}" style="color:#2793C8;text-decoration:underline">${label}</a>`;
}
function emailShell(inner, lang, opts) {
  const o = opts || {};
  const en = lang === 'en';
  const foot = o.foot !== undefined ? o.foot : (en ? 'We are writing because you have content pending in Posty.' : 'Te escribimos porque tenés contenido pendiente en Posty.');
  const baja = en
    ? `Don't want these emails? Write to us at <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`
    : `¿No querés recibir estos emails? Escribinos a <a href="mailto:hola@postycommunitymanager.com" style="color:#2793C8">hola@postycommunitymanager.com</a>.`;
  const role = en ? 'Founder of Posty' : 'Fundador de Posty';
  return `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;color:#222222;background:#FFFFFF;padding:26px 22px">
    ${inner}
    ${o.sign === false ? '' : `<p style="font-size:15.5px;line-height:1.6;margin:26px 0 0;color:#222222"><b>Valentino Caratini</b><br><span style="color:#666666">${role}</span></p>`}
    ${foot === null ? '' : `<p style="font-size:12.5px;line-height:1.6;color:#777777;margin:30px 0 0;border-top:1px solid #E3E3E3;padding-top:14px">${foot}<br>${baja}</p>`}
  </div>`;
}
function nText(paras, lang, foot) {
  const en = lang === 'en';
  const parts = (paras || []).filter((p) => p !== null && p !== undefined && String(p).trim() !== '');
  parts.push(`Valentino Caratini\n${en ? 'Founder of Posty' : 'Fundador de Posty'}`);
  const why = foot !== undefined ? foot : (en ? 'We are writing because you have content pending in Posty.' : 'Te escribimos porque tenés contenido pendiente en Posty.');
  if (why !== null) parts.push(`${why}\n${en ? "Don't want these emails? Write to us at hola@postycommunitymanager.com." : '¿No querés recibir estos emails? Escribinos a hola@postycommunitymanager.com.'}`);
  return parts.join('\n\n');
}

function dayHourLabel(db, userId, isoUtc, lang) {
  let tz = 'America/Argentina/Buenos_Aires';
  try {
    const r = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(userId);
    if (r && r.timezone) tz = r.timezone;
  } catch (e) { /* default */ }
  try {
    const s = String(isoUtc || '').trim();
    if (!s) return '';
    const d = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
    if (Number.isNaN(d.getTime())) return '';
    const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-AR', {
      weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz,
    }).formatToParts(d);
    const get = (t) => ((parts.find((p) => p.type === t) || {}).value || '').replace(/\.$/, '');
    const wd = get('weekday'), hh = get('hour'), mm = get('minute');
    return wd && hh ? `${wd} ${hh}:${mm}` : '';
  } catch (e) {
    return '';
  }
}

function checkSendable(db, post) {
  if (!emailConfigured()) return { ok: false, reason: 'email no configurado' };
  const user = getUser(db, post.user_id);
  if (!user || !String(user.email || '').trim()) return { ok: false, reason: 'usuario sin email' };
  return { ok: true, user };
}

// Aviso "tu posteo está listo, aprobalo con un toque".
async function sendApprovalEmail(db, post) {
  try {
    const gate = checkSendable(db, post);
    if (!gate.ok) return gate;

    const base = BASE_URL();
    const en = gate.user.lang === 'en';
    const hhmm = userHourLabel(db, post.user_id, post.scheduled_at) || '';
    const subject = en ? `Your ${hhmm} post is ready` : `Tu posteo de las ${hhmm} está listo`;

    const a = signAction(post.id, 'approve', 4);
    const r = signAction(post.id, 'reject', 4);
    const approveUrl = `${base}/api/posts/${post.id}/approve?sig=${a.sig}&exp=${a.exp}`;
    const rejectUrl = `${base}/api/posts/${post.id}/reject?sig=${r.sig}&exp=${r.exp}`;

    const img = absoluteMediaUrl(post.image_path, getImageBaseUrl(db, post.user_id));
    const caption = String(post.caption || '').trim();
    const captionHtml = esc(caption.slice(0, 200)) + (caption.length > 200 ? '…' : '');

    // Formato carta (v1430): las dos acciones firmadas quedan como dos
    // enlaces de texto (la función necesita las dos: aceptar y rechazar).
    const paras = [
      en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.',
      en ? `Here's the post that goes out today at ${hhmm}:` : `Te muestro el posteo que sale hoy a las ${hhmm}:`,
      caption ? caption.slice(0, 200) + (caption.length > 200 ? '…' : '') : '',
      en ? `It goes out today at ${hhmm}. If you do nothing, it goes out on its own in 3 hours.` : `Sale hoy a las ${hhmm}. Si no hacés nada, sale solo en 3 horas.`,
      en ? `Approve: ${approveUrl}` : `Aceptar: ${approveUrl}`,
      en ? `Reject: ${rejectUrl}` : `Rechazar: ${rejectUrl}`,
    ];
    const html = emailShell(`
    <p style="${NP}">${en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.'}</p>
    <p style="${NP}">${en ? `Here's the post that goes out today at ${esc(hhmm)}:` : `Te muestro el posteo que sale hoy a las ${esc(hhmm)}:`}</p>
    ${img ? `<img src="${esc(img)}" alt="Posteo" style="width:100%;display:block;margin:0 0 14px">` : ''}
    ${captionHtml ? `<p style="${NP}">${captionHtml}</p>` : ''}
    <p style="${NP}"><b>${en ? `It goes out today at ${esc(hhmm)}` : `Sale hoy a las ${esc(hhmm)}`}</b>. ${en ? 'If you do nothing, it goes out on its own in 3 hours.' : 'Si no hacés nada, sale solo en 3 horas.'}</p>
    <p style="${NP}">${nLink(approveUrl, en ? 'Approve' : 'Aceptar')}</p>
    <p style="${NP}">${nLink(rejectUrl, en ? 'Reject' : 'Rechazar')}</p>`, en ? 'en' : undefined);
    const text = nText(paras, en ? 'en' : 'es');
    return await sendEmail({ to: gate.user.email, subject, html, text });
  } catch (e) {
    console.error(`[notify-email] aprobación post #${post && post.id}:`, e.message);
    return { ok: false, error: e.message };
  }
}

async function sendMissedEmail(db, post) {
  try {
    const gate = checkSendable(db, post);
    if (!gate.ok) return gate;

    const base = BASE_URL();
    const en = gate.user.lang === 'en';
    const hhmm = userHourLabel(db, post.user_id, post.scheduled_at) || '';
    const subject = en ? `I didn't publish your ${hhmm} post` : `No publiqué tu posteo de las ${hhmm}`;
    // FASE 3 — CTA firmado con signAction: un toque aprueba sin login ni app
    // (GET /api/posts/:id/approve con firma válida aprueba directo y muestra
    // la página de confirmación). Antes llevaba a /#/app/post/:id, que exige login.
    const a = signAction(post.id, 'approve', 4);
    const cta = `${base}/api/posts/${post.id}/approve?sig=${a.sig}&exp=${a.exp}`;

    const paras = en ? [
      "Hi, I'm Valentino, founder of Posty.",
      "I haven't published it yet.",
      "Since you haven't approved anything yet, I'd rather not publish without your OK. Once you approve the first few, they'll go out on their own after that.",
      `Approve it now: ${cta}`,
    ] : [
      'Hola, soy Valentino, fundador de Posty.',
      'Todavía no publiqué tu posteo.',
      'Como todavía no me aprobaste nada, prefiero no publicar sin tu OK. Cuando me apruebes los primeros, después salen solos.',
      `Aprobarlo ahora: ${cta}`,
    ];
    const html = emailShell(en ? `
    <p style="${NP}">Hi, I'm Valentino, founder of Posty.</p>
    <p style="${NP}">I haven't published it yet.</p>
    <p style="${NP}">Since you haven't approved anything yet, I'd rather not publish without your OK. Once you approve the first few, they'll go out on their own after that.</p>
    <p style="${NP}">${nLink(cta, 'Approve it now')}</p>` : `
    <p style="${NP}">Hola, soy Valentino, fundador de Posty.</p>
    <p style="${NP}">Todavía no publiqué tu posteo.</p>
    <p style="${NP}">Como todavía no me aprobaste nada, prefiero no publicar sin tu OK. Cuando me apruebes los primeros, después salen solos.</p>
    <p style="${NP}">${nLink(cta, 'Aprobarlo ahora')}</p>`, en ? 'en' : undefined);
    const text = nText(paras, en ? 'en' : 'es');
    return await sendEmail({ to: gate.user.email, subject, html, text });
  } catch (e) {
    console.error(`[notify-email] missed post #${post && post.id}:`, e.message);
    return { ok: false, error: e.message };
  }
}

function getWeekTimezone(db, userId) {
  try {
    const r = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(userId);
    if (r && r.timezone) return r.timezone;
  } catch (e) { /* default */ }
  return 'America/Argentina/Buenos_Aires';
}

function getWeekBusinessName(db, userId, fallback) {
  try {
    const r = db.prepare('SELECT business_name FROM profiles WHERE user_id = ?').get(userId);
    if (r && String(r.business_name || '').trim()) return String(r.business_name).trim();
  } catch (e) { /* fallback */ }
  return fallback || '';
}

// 'YYYY-MM-DD HH:MM:SS' de SQLite = UTC (misma regla que approval.js parseUtc).
function parseWeekUtc(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  const d = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(t) ? t : t.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

// Lunes (YYYY-MM-DD) de la semana del posteo, en el tz del usuario.
// Solo se usa si los posteos no traen week_key (legado).
function mondayKeyOfScheduled(iso, tz) {
  const d = parseWeekUtc(iso);
  if (!d) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', timeZone: tz,
    }).formatToParts(d);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const y = Number(get('year')), m = Number(get('month')), day = Number(get('day'));
    const off = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[get('weekday')];
    if (!y || !m || !day || off === undefined) return '';
    return new Date(Date.UTC(y, m - 1, day - off)).toISOString().slice(0, 10);
  } catch (e) { return ''; }
}

// Aviso "tu semana está lista 🎉": la semana se armó y programó sola.
// Se manda tras el auto-arm (signup, regla 24h, semana semanal).
async function sendWeekReady(db, userId, n) {
  try {
    // (v864, M185-hold) Cuenta en hold: nunca se le avisa «tu semana está
    // lista», aunque la semana exista. Va ANTES del chequeo de email para
    // que la razón 'on_hold' sea observable sin SMTP configurado.
    try {
      const h = db.prepare('SELECT hold FROM users WHERE id = ?').get(userId);
      if (h && Number(h.hold) === 1) return { ok: false, reason: 'on_hold' };
    } catch (e) { /* sin columna: seguir, como hoy */ }
    if (!emailConfigured()) return { ok: false, reason: 'email no configurado' };
    const user = getUser(db, userId);
    if (!user || !String(user.email || '').trim()) return { ok: false, reason: 'usuario sin email' };
    const base = BASE_URL();
    const en = user.lang === 'en';
    // V4: si la semana recién programada está disponible, el email muestra
    // sus posteos reales con la plantilla v4 (8 Lun–Lun en el caso normal).
    // El botón "Aprobar semana" usa el publish firmado de la semana (el mismo
    // del preview): idempotente, si ya no hay borradores confirma igual.
    let weekRows = [];
    try {
      weekRows = db.prepare(`SELECT id, caption, tipo, scheduled_at, week_key FROM posts
        WHERE user_id = ? AND status = 'scheduled'
          AND media_type IN ('image','carousel','video')
          AND scheduled_at >= datetime('now')
        ORDER BY scheduled_at ASC LIMIT 8`).all(userId) || [];
    } catch (e) { weekRows = []; }
    if (weekRows.length) {
      const tz = getWeekTimezone(db, userId);
      const biz = getWeekBusinessName(db, userId, user.name);
      let weekKey = weekRows.map((r) => String(r.week_key || '')).find(Boolean) || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) weekKey = mondayKeyOfScheduled(weekRows[0].scheduled_at, tz);
      let approveUrl = `${base}/#/app/schedule`;
      if (/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) {
        const { sig, exp } = signWeekAction(userId, weekKey, 72);
        approveUrl = `${base}/api/week/${encodeURIComponent(weekKey)}/publish?uid=${encodeURIComponent(userId)}&sig=${sig}&exp=${exp}`;
      }
      const v4 = buildWeekEmailV4({
        biz, lang: en ? 'en' : 'es',
        posts: weekRows.map((r) => ({ id: r.id, caption: r.caption, tipo: r.tipo, scheduled_at: r.scheduled_at })),
        approveUrl, baseUrl: base, tz,
      });
      return await sendEmail({ to: user.email, subject: v4.subject, html: v4.html, text: v4.text });
    }
    const subject = en ? 'Your week is ready' : 'Tu semana está lista';
    const weekUrl = `${base}/#/app/schedule`;
    const paras = en ? [
      `Hi${user.name ? ' ' + user.name : ''}, I'm Valentino, founder of Posty.`,
      `I built your week and already scheduled it: ${n} ${n === 1 ? 'post goes out on its own' : 'posts go out on their own'} at their times.`,
      `See my week: ${weekUrl}`,
      'Want to change anything? You can adjust it from your week in one tap.',
    ] : [
      `Hola${user.name ? ' ' + user.name : ''}, soy Valentino, fundador de Posty.`,
      `Armé tu semana y ya la dejé programada: ${n} ${n === 1 ? 'posteo sale solo' : 'posteos salen solos'} en su horario.`,
      `Ver mi semana: ${weekUrl}`,
      'Si querés cambiar algo, lo ajustás desde tu semana con un toque.',
    ];
    const html = emailShell(en ? `
    <p style="${NP}">Hi${user.name ? ' ' + esc(user.name) : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${NP}">I built your week and already scheduled it: <b>${n} ${n === 1 ? 'post goes out on its own' : 'posts go out on their own'}</b> at their times.</p>
    <p style="${NP}">${nLink(weekUrl, 'See my week')}</p>
    <p style="${NP}">Want to change anything? You can adjust it from your week in one tap.</p>` : `
    <p style="${NP}">Hola${user.name ? ' ' + esc(user.name) : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${NP}">Armé tu semana y ya la dejé programada: <b>${n} ${n === 1 ? 'posteo sale solo' : 'posteos salen solos'}</b> en su horario.</p>
    <p style="${NP}">${nLink(weekUrl, 'Ver mi semana')}</p>
    <p style="${NP}">Si querés cambiar algo, lo ajustás desde tu semana con un toque.</p>`, en ? 'en' : undefined);
    const text = nText(paras, en ? 'en' : 'es');
    return await sendEmail({ to: user.email, subject, html, text });
  } catch (e) {
    console.error(`[notify-email] semana lista usuario ${userId}:`, e.message);
    return { ok: false, error: e.message };
  }
}


// FASE 2 — preview semanal con "Publicar semana" de un tap (CORAZÓN del
// autopilot): el usuario ve las tarjetas y publica sin login ni chat.
// Firma HMAC de 72h sobre (userId, weekKey). Asigna horarios propuestos a los
// borradores que no los tienen: lo que ve en el email = lo que se programa.
// Nunca tira: retorna {ok:false, reason} si no se puede enviar.
async function sendWeekPreview(db, userId, weekKey, drafts) {
  try {
    if (!emailConfigured()) return { ok: false, reason: 'email no configurado' };
    const user = getUser(db, userId);
    if (!user || !String(user.email || '').trim()) return { ok: false, reason: 'usuario sin email' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekKey || ''))) return { ok: false, reason: 'weekKey inválido' };
    let rows = (Array.isArray(drafts) && drafts.length) ? drafts : db.prepare(
      `SELECT * FROM posts WHERE user_id = ? AND week_key = ? AND status = 'draft'
         AND media_type IN ('image','carousel','video')
       ORDER BY created_at ASC`
    ).all(userId, weekKey);
    if (!rows.length) return { ok: false, reason: 'sin borradores' };
    // Horarios propuestos (misma política del autopilot): se persisten para
    // que el email muestre exactamente lo que el tap va a programar.
    try {
      const srv = require('./server'); // perezoso: evita ciclo de requires
      if (srv && typeof srv.assignScheduleSlots === 'function') {
        const missing = rows.filter((d) => !d.scheduled_at);
        if (missing.length) {
          const slots = srv.assignScheduleSlots(userId, missing);
          const upd = db.prepare('UPDATE posts SET scheduled_at = ? WHERE id = ? AND status = \'draft\'');
          for (const d of missing) {
            const iso = slots.get(d.id);
            if (iso) { upd.run(iso, d.id); d.scheduled_at = iso; }
          }
        }
      }
    } catch (e) { console.error('[notify-email] week preview slots:', e.message); }

    const base = BASE_URL();
    const en = user.lang === 'en';
    const { sig, exp } = signWeekAction(userId, weekKey, 72);
    const publishUrl = `${base}/api/week/${encodeURIComponent(weekKey)}/publish?uid=${encodeURIComponent(userId)}&sig=${sig}&exp=${exp}`;
    const subject = en ? 'Your coming week: take a look at the drafts' : 'Tu semana que viene: mirá los borradores';

    const cards = rows.map((d) => {
      const file = String(d.image_path || '').split('/').pop();
      const img = file ? absoluteMediaUrl(d.image_path, getImageBaseUrl(db, userId)) : '';
      const caption = String(d.caption || '').trim();
      const captionHtml = esc(caption.slice(0, 180)) + (caption.length > 180 ? '…' : '');
      const when = dayHourLabel(db, userId, d.scheduled_at, en ? 'en' : undefined);
      return `<div style="margin:0 0 18px">` +
        (img ? `<img src="${esc(img)}" alt="Posteo" style="width:100%;display:block;margin:0 0 10px">` : '') +
        (when ? `<p style="font-size:13.5px;font-weight:700;color:#222222;margin:0 0 6px">${esc(when)}</p>` : '') +
        (captionHtml ? `<p style="${NP}">${captionHtml}</p>` : '') +
        `</div>`;
    }).join('');
    const cardLines = rows.map((d) => {
      const caption = String(d.caption || '').trim().slice(0, 180);
      const when = dayHourLabel(db, userId, d.scheduled_at, en ? 'en' : undefined);
      return [when, caption].filter(Boolean).join(' — ');
    }).filter(Boolean);

    const n = rows.length;
    const paras = en ? [
      `Hi${user.name ? ' ' + user.name : ''}, I'm Valentino, founder of Posty.`,
      `I built your week: ${n} ${n === 1 ? 'post' : 'posts'} ready to go out.`,
      ...cardLines,
      `Publish week: ${publishUrl}`,
      "One tap and they're scheduled. No opening the app, no chat.",
      'Want to change something or skip this week? Just ignore this email: nothing gets published without your OK.',
    ] : [
      `Hola${user.name ? ' ' + user.name : ''}, soy Valentino, fundador de Posty.`,
      `Armé tu semana: ${n} ${n === 1 ? 'posteo' : 'posteos'} listos para salir.`,
      ...cardLines,
      `Publicar semana: ${publishUrl}`,
      'Un toque y quedan programados. Sin entrar a la app, sin chat.',
      '¿Preferís cambiar algo o saltear esta semana? Ignorá este email: nada se publica sin tu OK.',
    ];
    const html = emailShell(en ? `
    <p style="${NP}">Hi${user.name ? ' ' + esc(user.name) : ''}, I'm Valentino, founder of Posty.</p>
    <p style="${NP}">I built your week: <b>${n} ${n === 1 ? 'post' : 'posts'}</b> ready to go out.</p>
    ${cards}
    <p style="${NP}">${nLink(publishUrl, 'Publish week')}</p>
    <p style="${NP}">One tap and they're scheduled. No opening the app, no chat.</p>
    <p style="${NP}">Want to change something or skip this week? Just ignore this email: nothing gets published without your OK.</p>` : `
    <p style="${NP}">Hola${user.name ? ' ' + esc(user.name) : ''}, soy Valentino, fundador de Posty.</p>
    <p style="${NP}">Armé tu semana: <b>${n} ${n === 1 ? 'posteo' : 'posteos'}</b> listos para salir.</p>
    ${cards}
    <p style="${NP}">${nLink(publishUrl, 'Publicar semana')}</p>
    <p style="${NP}">Un toque y quedan programados. Sin entrar a la app, sin chat.</p>
    <p style="${NP}">¿Preferís cambiar algo o saltear esta semana? Ignorá este email: nada se publica sin tu OK.</p>`, en ? 'en' : undefined);
    const text = nText(paras, en ? 'en' : 'es');
    return await sendEmail({ to: user.email, subject, html, text });
  } catch (e) {
    console.error(`[notify-email] week preview usuario ${userId}:`, e.message);
    return { ok: false, error: e.message };
  }
}


// Aviso "sale en 30 minutos" por EMAIL — el respaldo de la cascada
// push → email (upcoming-notice.js). Nunca tira. Devuelve:
//   { ok:true }                                   → email enviado
//   { ok:false, reason:'no_config' }              → sin RESEND_API_KEY
//   { ok:false, reason:'no_email' }               → la cuenta no tiene email
//   { ok:false, reason:'send_failed', transient:true } → Resend/red: reintentar
// Modos: 'manual' (asunto exacto de aprobación + link firmado de un toque,
// sin login) y 'autopilot' (informativo, espejo del push).
async function sendUpcomingEmail(db, post, opts) {
  const mode = (opts && opts.mode) === 'manual' ? 'manual' : 'autopilot';
  try {
    if (!emailConfigured()) return { ok: false, reason: 'no_config' };
    const user = getUser(db, post.user_id);
    if (!user || !String(user.email || '').trim()) return { ok: false, reason: 'no_email' };
    // (LOTE PRUEBA-ENTRADA-DIRECTA) Un invitado no tiene email real: su
    // placeholder @guest.invalid NUNCA se usa para enviar. No es un fallo
    // transitorio (no hay nada que reintentar): el aviso llega por push
    // o por chat, según el cascade de upcoming-notice.
    try {
      if (require('./guest-trial').isGuestEmail(user.email)) return { ok: false, reason: 'guest_no_email' };
    } catch (e) {
      if (String(user.email || '').toLowerCase().endsWith('@guest.invalid')) return { ok: false, reason: 'guest_no_email' };
    }
    const base = BASE_URL();
    const en = user.lang === 'en';
    const when = dayHourLabel(db, post.user_id, post.scheduled_at, en ? 'en' : undefined);
    const firstLine = String(post.caption || '').split('\n')[0].trim().slice(0, 120);
    // (v856) La historia se nombra historia, no posteo (mismo fix que
    // upcoming-notice.js y scheduler.js: el aviso decía «este posteo»
    // también para las stories).
    const isStory = String(post.media_type || '') === 'story';
    const img = absoluteMediaUrl(post.image_path, getImageBaseUrl(db, post.user_id));
    const subject = en
      ? (mode === 'manual' ? 'Going out in 30 minutes: shall we publish it?' : (isStory ? 'Your story goes out in 30 minutes' : 'Your post goes out in 30 minutes'))
      : (mode === 'manual' ? 'Sale en 30 minutos: ¿lo publicamos?' : (isStory ? 'Tu historia sale en 30 minutos' : 'Tu posteo sale en 30 minutos'));
    let actionHtml = '';
    let actionTxt = '';
    if (mode === 'manual') {
      const a = signAction(post.id, 'approve', 4);
      const approveUrl = `${base}/api/posts/${post.id}/approve?sig=${a.sig}&exp=${a.exp}`;
      actionHtml = en ? `
    <p style="${NP}">${nLink(approveUrl, 'Yes, publish it')}</p>
    <p style="${NP}">One tap and it's out. If you do nothing, it won't be published without your OK.</p>` : `
    <p style="${NP}">${nLink(approveUrl, 'Sí, publicalo')}</p>
    <p style="${NP}">Un toque y sale. Si no hacés nada, no se publica sin tu OK.</p>`;
      actionTxt = en
        ? `Yes, publish it: ${approveUrl}\n\nOne tap and it's out. If you do nothing, it won't be published without your OK.`
        : `Sí, publicalo: ${approveUrl}\n\nUn toque y sale. Si no hacés nada, no se publica sin tu OK.`;
    } else {
      const weekUrl = `${base}/#/app/semana?post=${post.id}`;
      actionHtml = en ? `
    <p style="${NP}">It goes out on its own, as always. If you want to stop it or change it, open your week:</p>
    <p style="${NP}">${nLink(weekUrl, isStory ? 'See the story' : 'See the post')}</p>` : `
    <p style="${NP}">Sale solo, como siempre. Si querés frenarlo o cambiarlo, entrá a tu semana:</p>
    <p style="${NP}">${nLink(weekUrl, isStory ? 'Ver la historia' : 'Ver el posteo')}</p>`;
      actionTxt = en
        ? `It goes out on its own, as always. If you want to stop it or change it, open your week: ${weekUrl}`
        : `Sale solo, como siempre. Si querés frenarlo o cambiarlo, entrá a tu semana: ${weekUrl}`;
    }
    const intro = en
      ? (mode === 'manual' ? (isStory ? "This story goes out in 30 minutes and you haven't given me your OK yet:" : "This post goes out in 30 minutes and you haven't given me your OK yet:") : (isStory ? "In 30 minutes I'll publish this story:" : "In 30 minutes I'll publish this post:"))
      : (mode === 'manual' ? (isStory ? 'Esta historia sale en 30 minutos y todavía no me diste tu ok:' : 'Este posteo sale en 30 minutos y todavía no me diste tu ok:') : (isStory ? 'En 30 minutos publico esta historia:' : 'En 30 minutos publico este posteo:'));
    const paras = [
      en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.',
      intro,
      firstLine,
      when ? (en ? `Going out ${when} (your account's time)` : `Sale el ${when} (hora de tu cuenta)`) : '',
      actionTxt,
    ];
    const html = emailShell(`
    <p style="${NP}">${en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.'}</p>
    <p style="${NP}">${intro}</p>
    ${img && post.image_path ? `<img src="${esc(img)}" alt="${isStory ? 'Historia' : 'Posteo'}" style="width:100%;display:block;margin:0 0 14px">` : ''}
    ${firstLine ? `<p style="${NP}">${esc(firstLine)}</p>` : ''}
    ${when ? `<p style="${NP}"><b>${en ? `Going out ${esc(when)}` : `Sale el ${esc(when)}`}</b> ${en ? "(your account's time)" : '(hora de tu cuenta)'}</p>` : ''}
    ${actionHtml}`, en ? 'en' : undefined);
    const text = nText(paras, en ? 'en' : 'es');
    const r = await sendEmail({ to: user.email, subject, html, text });
    if (r && r.ok) return { ok: true };
    if (r && r.skipped) return { ok: false, reason: 'no_config' };
    return { ok: false, reason: 'send_failed', transient: true, error: (r && r.error) || '' };
  } catch (e) {
    console.error(`[notify-email] upcoming post #${post && post.id}:`, e.message);
    return { ok: false, reason: 'send_failed', transient: true, error: e.message };
  }
}

module.exports = { sendApprovalEmail, sendMissedEmail, sendWeekReady, sendWeekPreview, sendUpcomingEmail, _internal: { getUser, dayHourLabel } };
