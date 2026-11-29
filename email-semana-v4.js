'use strict';
// email-semana-v4.js — Email de la semana (builder puro). El diseño v4
// aprobado el 30/10 fue reemplazado por el estándar carta en v1430;
// el nombre del módulo y su interfaz se conservan por los llamadores.
//
// Builder puro: no toca DB ni envía nada. Lo usa sendWeekReady (notify-email.js)
// cuando el autopilot deja la semana programada.
//
// Reglas duras de la muestra v4:
//  - CERO <img> externos: el único <img> es el avatar canónico como data URI,
//    círculo con borde #FEC14D (la cabecera anterior usaba una URL externa).
//  - Textos completos sin '…': el pie completo va en cada tarjeta (el preview
//    viejo cortaba a 180 caracteres).
//  - Fecha real por posteo, en el timezone del usuario.
//  - Cada tarjeta clickeable a su deep link #/app/post/:id.
//  - Botón "Aprobar semana" + cierre "Aprobar los 8 posteos".
//  - Tirita Lun–Lun con punto por día.
//  - La semana es Lun–Lun = 8 posteos. Si llegan menos de 8 (semana parcial),
//    el conteo, el título y la tirita usan el número real: la verdad sobre el copy.
//  - MODELO POR DÍA (v591 posteo-del-día; LIMPIEZA): la semana se presenta
//    día por día — una sección por día con su posteo — no como un lote de
//    tarjetas. El título con el nombre del negocio, la cajita amarilla de
//    autopiloto y el botón "Aprobar semana" se mantienen; lo que cambia es
//    la presentación de los posteos: agrupados por día, no en lote.
//  - La muestra incluía un div "Asunto: ..." como artefacto del mock: en el
//    email real el asunto va en el campo subject, no en el cuerpo (no se incluye).
//  - EN: traducción directa del copy aprobado (misma práctica que la paridad v373);
//    queda pendiente la revisión de Valentino del copy EN.
//
// El gancho visual de cada tarjeta es la primera frase del pie real (el posteo
// no tiene campo titular en DB); si el pie está vacío, usa el tipo o "Posteo".

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Misma regla que approval.js parseUtc: 'YYYY-MM-DD HH:MM:SS' de SQLite se
// marca como UTC explícita (new Date la tomaría como hora local).
function parseUtc(iso) {
  const s = String(iso || '').trim();
  if (!s) return null;
  const d = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

// Fecha real del posteo en el tz del usuario (el día y la hora salen de
// formatToParts con ese tz: usar getDay() del Date UTC estaría mal cuando
// el tz cruza de día, p.ej. 01:00 UTC = 22:00 del día anterior en BA).
// ES: LUN 2 NOV · 19:00 — EN: MON NOV 2 · 7:00 PM.
function fmtPostDate(iso, tz, lang) {
  const d = parseUtc(iso);
  if (!d) return null;
  const en = lang === 'en';
  try {
    const parts = new Intl.DateTimeFormat(en ? 'en-US' : 'es-AR', {
      weekday: 'short', day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', hour12: en, timeZone: tz,
    }).formatToParts(d);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const wd = get('weekday').replace(/\.$/, '').toUpperCase();
    const mo = get('month').replace(/\.$/, '').toUpperCase();
    const dom = get('day');
    const hh = get('hour');
    const mm = get('minute');
    const ap = get('dayPeriod');
    if (!wd || !dom || !mo || !hh) return null;
    if (en) return { dow: wd, dom, mon: mo, hm: `${Number(hh)}:${mm} ${ap}`.trim() };
    return { dow: wd, dom, mon: mo, hm: `${hh}:${mm}` };
  } catch (e) {
    return null;
  }
}

// Primera frase del pie (con su puntuación), capada a 80 caracteres por
// borde de palabra. Es solo el gancho visual: el pie completo va debajo.
function hookOf(caption, tipo, lang) {
  const c = String(caption || '').trim();
  if (c) {
    const m = c.match(/^(.{1,200}?[.!?])(\s|$)/);
    let h = m ? m[1].trim() : c;
    if (h.length > 80) {
      const cut = h.slice(0, 80);
      const sp = cut.lastIndexOf(' ');
      h = (sp > 40 ? cut.slice(0, sp) : cut).trim();
    }
    return h;
  }
  const t = String(tipo || '').trim();
  if (t) return t;
  return lang === 'en' ? 'Post' : 'Posteo';
}

// (LOTE EMAIL-PRINCIPAL-PROFESIONAL · v1430) La semana pasa al estándar
// carta del fundador: el contenido de la v4 queda entero (día por día,
// fecha real, pie completo, la verdad del conteo y de la hora uniforme)
// pero sin cabecera de marca, sin tarjetas con degradé, sin botones
// píldora y con parte de texto plano equivalente. El diseño v4 aprobado
// el 30/10 queda superado por la orden del dueño del 29/11: todos los
// emails de Posty llegan como carta personal.
const VP = 'font-size:15.5px;line-height:1.65;margin:0 0 14px;color:#222222';
function buildWeekEmailV4(opts) {
  const o = opts || {};
  const biz = String(o.biz || '').slice(0, 80) || 'tu negocio';
  const en = o.lang === 'en';
  const base = String(o.baseUrl || 'https://postycommunitymanager.com').replace(/\/$/, '');
  const tz = o.tz || 'America/Argentina/Buenos_Aires';
  const approve = String(o.approveUrl || `${base}/#/app/schedule`);
  const posts = (Array.isArray(o.posts) ? o.posts : []).map((p) => {
    const f = fmtPostDate(p.scheduled_at, tz, en ? 'en' : 'es');
    return { id: p.id, caption: String(p.caption || ''), hook: hookOf(p.caption, p.tipo, en ? 'en' : 'es'), f };
  });
  const n = posts.length;

  // Hora uniforme (todas las piezas a la misma hora): el copy "uno por
  // día, a las 19:00" sale exacto. Si difieren, se dice "uno por día"
  // sin hora: la verdad sobre el copy (regla heredada de la v4).
  const hours = posts.map((p) => (p.f ? p.f.hm : '')).filter(Boolean);
  const uniformHour = hours.length === n && n > 0 && hours.every((h) => h === hours[0]) ? hours[0] : '';

  const subject = en ? `Your week is ready: ${n} posts` : `Tu semana está lista: ${n} posteos`;
  const intro = en
    ? `${biz}'s week is ready: ${n} posts, one a day${uniformHour ? `, at ${uniformHour}` : ''}.`
    : `La semana de ${biz} está lista: ${n} posteos, uno por día${uniformHour ? `, a las ${uniformHour}` : ''}.`;
  const autoLine = en
    ? `If you don't tell me otherwise, all ${n} go out as-is${uniformHour ? `, one a day at ${uniformHour}` : ', one a day'}.`
    : `Si no me decís nada, los ${n} salen así${uniformHour ? `, uno por día a las ${uniformHour}` : ', uno por día'}.`;
  const hint = en
    ? 'Want to change something? Reply to this email or tap the post in the app.'
    : 'Si querés cambiar algo, respondé este email o tocá el posteo en tu Bandeja.';
  const stripLine = (en ? 'Your week at a glance: ' : 'Tu semana de un vistazo: ')
    + posts.map((p) => {
      const f = p.f || {};
      return en ? `${f.dow || ''} ${f.dom || ''}` : `${f.dow || ''} ${f.dom || ''}`;
    }).join(' · ');

  // Secciones por día (la misma agrupación de la v4): cada día su
  // encabezado y su(s) posteo(s); sin fecha parseable, al final.
  const dayGroups = [];
  const dayIndex = new Map();
  for (const p of posts) {
    const f = p.f || {};
    const key = f.dow ? `${f.dow}|${f.dom}|${f.mon}` : 'sin-fecha';
    if (!dayIndex.has(key)) {
      dayIndex.set(key, dayGroups.length);
      dayGroups.push({ key, f, items: [] });
    }
    dayGroups[dayIndex.get(key)].items.push(p);
  }
  const dayHead = (g) => {
    if (g.key === 'sin-fecha') return en ? 'Unscheduled' : 'Sin fecha';
    const f = g.f || {};
    return en
      ? `${f.dow || ''} · ${f.mon || ''} ${f.dom || ''}`
      : `${f.dow || ''} · ${f.dom || ''} ${f.mon || ''}`;
  };
  const whenOf = (p) => {
    const f = p.f || {};
    return en
      ? `${f.dow || ''} ${f.mon || ''} ${f.dom || ''} · ${f.hm || ''}`
      : `${f.dow || ''} ${f.dom || ''} ${f.mon || ''} · ${f.hm || ''}`;
  };
  const linkOf = (p) => `${base}/#/app/post/${encodeURIComponent(p.id)}`;
  const postHtml = (p) => `
    <p style="${VP}">${esc(whenOf(p))}<br><b>${esc(p.hook)}</b></p>
    <p style="${VP}">${esc(p.caption)}</p>
    <p style="${VP}"><a href="${esc(linkOf(p))}" style="color:#2793C8;text-decoration:underline">${en ? 'See in the app' : 'Ver en la app'}</a></p>`;
  const sectionsHtml = dayGroups.map((g) =>
    `<p style="${VP}"><b>${esc(dayHead(g)).toUpperCase()}</b></p>` + g.items.map(postHtml).join('')
  ).join('');
  const postTxt = (p) => `${whenOf(p)}\n${p.hook}\n${p.caption}\n${en ? 'See in the app' : 'Ver en la app'}: ${linkOf(p)}`;
  const sectionsTxt = dayGroups.map((g) =>
    `${dayHead(g).toUpperCase()}\n\n` + g.items.map(postTxt).join('\n\n')
  ).join('\n\n');
  const closingQ = en ? 'Like the week as-is?' : '¿Te gusta la semana así?';
  const closingLabel = en ? `Approve all ${n} posts` : `Aprobar los ${n} posteos`;
  const footLine = en ? "If you don't want these notices, tell me in the chat." : 'Si no querés recibir estos avisos, decímelo en el chat.';

  const html = `<div style="font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;color:#222222;background:#FFFFFF;padding:26px 22px">
    <p style="${VP}">${en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.'}</p>
    <p style="${VP}">${esc(intro)}</p>
    <p style="${VP}">${esc(autoLine)}</p>
    <p style="${VP}">${esc(hint)}</p>
    <p style="${VP}">${esc(stripLine)}</p>
    ${sectionsHtml}
    <p style="${VP}">${esc(closingQ)}</p>
    <p style="${VP}"><a href="${esc(approve)}" style="color:#2793C8;text-decoration:underline">${esc(closingLabel)}</a></p>
    <p style="font-size:15.5px;line-height:1.6;margin:26px 0 0;color:#222222"><b>Valentino Caratini</b><br><span style="color:#666666">${en ? 'Founder of Posty' : 'Fundador de Posty'}</span></p>
    <p style="font-size:12.5px;line-height:1.6;color:#777777;margin:30px 0 0;border-top:1px solid #E3E3E3;padding-top:14px">${esc(footLine)}</p>
  </div>`;
  const text = [
    en ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.',
    intro,
    autoLine,
    hint,
    stripLine,
    sectionsTxt,
    closingQ,
    `${closingLabel}: ${approve}`,
    `Valentino Caratini\n${en ? 'Founder of Posty' : 'Fundador de Posty'}`,
    footLine,
  ].join('\n\n');
  return { subject, html, text };
}

module.exports = { buildWeekEmailV4, _internal: { fmtPostDate, hookOf, esc } };
