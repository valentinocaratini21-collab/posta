// wins.js — "Posty festeja tus wins" (2026-09-30).
// Cuando un posteo publicado rinde BIEN, Posty avisa al cliente por push + email.
// "Bien" = métrica >= 2x el promedio de sus últimos posteos Y supera un mínimo absoluto.
//   Métrica: reach si la API lo devuelve (>0); si no, likes+comentarios.
//   Mínimos absolutos: 500 de reach, o 20 (likes+comentarios) sin reach.
//   Sin historial (menos de 1 posteo previo con métricas): alcanza con superar el mínimo.
// Nunca inventa números: solo usa métricas reales traídas de la API de Instagram.
// Anti-spam: 1 festejo por posteo (posts.celebrated), máximo 1 por día por usuario
// (users.last_win_at), solo posteos publicados en las últimas 48h.
'use strict';

const WIN_FACTOR = 2;          // 2x el promedio
const WIN_MIN_REACH = 500;     // mínimo absoluto cuando hay reach
const WIN_MIN_ENGAGEMENT = 20; // mínimo absoluto (likes+comentarios) sin reach
const WIN_WINDOW_HOURS = 48;   // solo posteos publicados en las últimas 48h
const WIN_BASELINE_N = 10;     // últimos N posteos para el promedio

function scoreOf(m) {
  const reach = Number(m && m.reach) || 0;
  if (reach > 0) return { score: reach, kind: 'reach' };
  const eng = (Number(m && m.likes) || 0) + (Number(m && m.comments) || 0);
  return { score: eng, kind: 'engagement' };
}

// Decisión pura (testeable): ¿este posteo es un win?
// score/kind = métrica del posteo; prev = scores de posteos anteriores.
function winDecision(score, kind, prev) {
  const s = Number(score) || 0;
  const minAbs = kind === 'reach' ? WIN_MIN_REACH : WIN_MIN_ENGAGEMENT;
  if (!(s > 0) || s < minAbs) return { win: false, reason: 'bajo-minimo' };
  const ps = (prev || []).map(Number).filter((n) => n > 0);
  const avg = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0;
  if (avg <= 0) return { win: true, reason: 'sin-historial', ratio: 0, avg: 0 };
  const ratio = s / avg;
  if (ratio >= WIN_FACTOR) return { win: true, reason: 'sobre-promedio', ratio, avg };
  return { win: false, reason: 'bajo-promedio', ratio, avg };
}

const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('es-AR');
// (v373 · paridad) Formato según idioma de la cuenta (ES conserva es-AR).
const fmtIntL = (n, lang) => Math.round(Number(n) || 0).toLocaleString(lang === 'en' ? 'en-US' : 'es-AR');

function vecesTxt(ratio) {
  const r = Math.round(Number(ratio) || 0);
  if (r === 2) return 'el doble de tu promedio';
  if (r === 3) return 'el triple de tu promedio';
  return `${r} veces tu promedio`;
}

// (v373 · paridad) Espejo EN de vecesTxt.
function vecesTxtEn(ratio) {
  const r = Math.round(Number(ratio) || 0);
  if (r === 2) return 'twice your average';
  if (r === 3) return 'three times your average';
  return `${r} times your average`;
}

function appBaseUrl() {
  return (process.env.APP_URL || process.env.BASE_URL || 'https://postycommunitymanager.com').replace(/\/$/, '');
}

// Línea discreta de referido para los momentos de dopamina (testeable).
// Devuelve '' si el usuario ya tiene >=2 referidos activos (no hay nada que ofrecer)
// o no tiene código. Activo = referred_by con plan_status 'active' (igual que referralStats).
function referralWinLine(db, userId, referralCode, baseUrl, lang) {
  if (!referralCode) return '';
  try {
    const rr = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND plan_status = 'active'`).get(userId);
    if (rr && rr.n >= 2) return '';
  } catch (e) { return ''; }
  const base = String(baseUrl || '').replace(/\/$/, '');
  // (v373 · paridad) lang='en' → la línea sale en inglés; default ES exacto.
  if (lang === 'en') return `\nknow someone with a business? you both get 50% off 👇\n${base}/?ref=${referralCode}`;
  return `\nconocés a alguien con negocio? los dos ganan 50% off 👇\n${base}/?ref=${referralCode}`;
}

async function celebrateWins(db) {
  const { getCreds, fetchMediaInsights } = require('./insights');
  const { sendPush } = require('./push');
  const { sendEmail } = require('./email');
  const { absoluteMediaUrl } = require('./approval');
  const base = appBaseUrl();
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC; el tope es diario, no horario)
  let cands = [];
  try {
    cands = db.prepare(`
      SELECT p.*, u.email AS uemail, u.name AS uname, u.lang AS ulang,
             u.referral_code AS referral_code,
             COALESCE(u.email_opt_out, 0) AS email_opt_out,
             COALESCE(u.last_win_at, '') AS last_win_at
      FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.status = 'published'
        AND datetime(p.published_at) >= datetime('now', '-${WIN_WINDOW_HOURS} hours')
        AND COALESCE(p.celebrated, 0) = 0
        AND COALESCE(p.ig_media_id, '') != '' AND p.ig_media_id NOT LIKE 'demo_%'
        AND COALESCE(u.plan_status, 'trial') IN ('trial', 'active')
      ORDER BY p.published_at DESC
    `).all();
  } catch (e) { console.error('[wins] candidatos:', e.message); return { celebrated: 0 }; }

  let celebrated = 0;
  for (const p of cands) {
    try {
      if (p.last_win_at === today) continue; // tope: 1 festejo por día (se reintenta mañana si sigue en ventana)
      const creds = getCreds(db, p.user_id);
      if (!creds) continue;
      let m;
      try {
        const fresh = await fetchMediaInsights(p.ig_media_id, creds.accessToken);
        db.prepare(`INSERT INTO post_metrics (post_id, reach, likes, comments, saved, fetched_at)
                    VALUES (?,?,?,?,?,datetime('now'))
                    ON CONFLICT(post_id) DO UPDATE SET reach=excluded.reach, likes=excluded.likes,
                    comments=excluded.comments, saved=excluded.saved, fetched_at=excluded.fetched_at`)
          .run(p.id, fresh.reach, fresh.likes, fresh.comments, fresh.saved);
        m = fresh;
      } catch (e) { console.error('[wins] métricas post', p.id, e.message); continue; }
      const { score, kind } = scoreOf(m);
      let prev = [];
      try {
        prev = db.prepare(`
          SELECT m2.reach AS reach, m2.likes AS likes, m2.comments AS comments
          FROM post_metrics m2 JOIN posts p2 ON p2.id = m2.post_id
          WHERE p2.user_id = ? AND p2.status = 'published' AND p2.id != ?
          ORDER BY p2.published_at DESC LIMIT ${WIN_BASELINE_N}
        `).all(p.user_id, p.id).map((r) => scoreOf(r).score);
      } catch (e) { /* sin baseline: decide solo con el mínimo */ }
      const dec = winDecision(score, kind, prev);
      if (!dec.win) continue;
      // Copy con números reales, nunca inventados.
      // (v373 · paridad) El festejo completo (push, email y chat) sale en el
      // idioma de la cuenta; la rama ES conserva los textos exactos.
      const deepUrl = `${base}/#/app/post/${p.id}`;
      const pLang = p.ulang === 'en' ? 'en' : 'es';
      let body;
      if (pLang === 'en') {
        if (kind === 'reach') {
          body = `${fmtIntL(score, pLang)} people have seen it so far` + (dec.ratio >= WIN_FACTOR ? ` — ${vecesTxtEn(dec.ratio)}.` : '.');
        } else {
          const likes = fmtIntL(m.likes, pLang), comments = fmtIntL(m.comments, pLang);
          body = `${likes} likes and ${comments} comments` + (dec.ratio >= WIN_FACTOR ? ` — ${vecesTxtEn(dec.ratio)}.` : '.');
        }
      } else if (kind === 'reach') {
        body = `${fmtInt(score)} personas ya lo vieron` + (dec.ratio >= WIN_FACTOR ? ` — ${vecesTxt(dec.ratio)}.` : '.');
      } else {
        const likes = fmtInt(m.likes), comments = fmtInt(m.comments);
        body = `${likes} me gusta y ${comments} comentarios` + (dec.ratio >= WIN_FACTOR ? ` — ${vecesTxt(dec.ratio)}.` : '.');
      }
      const title = pLang === 'en' ? 'Your post is crushing it' : 'Tu posteo la está rompiendo';
      // El festejo vive en el chat: Posty se lo dice ahí con su voz.
      // Pico de dopamina: una línea discreta de referido si le falta (<2 activos).
      const refLine = referralWinLine(db, p.user_id, p.referral_code, base, pLang);
      const chatText = pLang === 'en'
        ? `🔥 your post is crushing it! ${body} keep it up, we're on a roll 👌${refLine}`
        : `🔥 tu posteo la está rompiendo! ${body} seguí así que vamos bien 👌${refLine}`;
      let chatOk = false;
      try {
        db.prepare('INSERT INTO chat_messages (user_id, role, text) VALUES (?,?,?)').run(p.user_id, 'assistant', chatText.slice(0, 2000));
        chatOk = true;
      } catch (e) { console.error('[wins] chat post', p.id, e.message); }
      let image = '';
      try {
        const st = db.prepare('SELECT image_base_url FROM settings WHERE user_id = ?').get(p.user_id);
        image = absoluteMediaUrl(p.image_path, st && st.image_base_url ? String(st.image_base_url) : '');
      } catch (e) { /* sin imagen */ }
      let pushOk = false, emailOk = false;
      try {
        const r = await sendPush(p.user_id, {
          title, body, url: `#/app/post/${p.id}`, image,
          data: { url: `#/app/post/${p.id}`, postId: p.id },
        });
        pushOk = !!(r && r.ok);
      } catch (e) { console.error('[wins] push post', p.id, e.message); }
      if (p.uemail && !p.email_opt_out) {
        try {
          const r = await sendEmail({
            to: p.uemail,
            subject: title,
            html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;color:#222222;background:#FFFFFF;padding:26px 22px">
              <p style="font-size:15.5px;line-height:1.65;margin:0 0 14px">${pLang === 'en' ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.'}</p>
              <p style="font-size:15.5px;line-height:1.65;margin:0 0 14px"><b>${title}</b></p>
              <p style="font-size:15.5px;line-height:1.65;margin:0 0 14px">${body}</p>
              <p style="font-size:15.5px;line-height:1.65;margin:0 0 14px"><a href="${deepUrl}" style="color:#2793C8;text-decoration:underline">${pLang === 'en' ? 'See my post' : 'Ver mi posteo'}</a></p>
              <p style="font-size:15.5px;line-height:1.6;margin:26px 0 0"><b>Valentino Caratini</b><br><span style="color:#666666">${pLang === 'en' ? 'Founder of Posty' : 'Fundador de Posty'}</span></p>
            </div>`,
            text: `${pLang === 'en' ? "Hi, I'm Valentino, founder of Posty." : 'Hola, soy Valentino, fundador de Posty.'}\n\n${title}\n\n${body}\n\n${pLang === 'en' ? 'See my post' : 'Ver mi posteo'}: ${deepUrl}\n\nValentino Caratini\n${pLang === 'en' ? 'Founder of Posty' : 'Fundador de Posty'}`,
          });
          emailOk = !!(r && r.ok);
        } catch (e) { console.error('[wins] email post', p.id, e.message); }
      }
      // El mensaje en el chat es el canal principal (siempre funciona): si se guardó,
      // el festejo cuenta. Push/email son el "timbre" que te lleva al chat.
      if (chatOk || pushOk || emailOk) {
        db.prepare(`UPDATE posts SET celebrated = 1 WHERE id = ?`).run(p.id);
        db.prepare(`UPDATE users SET last_win_at = ? WHERE id = ?`).run(today, p.user_id);
        celebrated++;
        console.log(`[wins] 🎉 post ${p.id} (user ${p.user_id}): ${body}`);
      }
      // si no se pudo avisar por ningún canal, no se marca: se reintenta mañana
    } catch (e) {
      console.error('[wins] post', p.id, 'falló:', e.message);
    }
    await new Promise((r) => setTimeout(r, 300)); // no saturar la API de IG
  }
  if (celebrated) console.log(`[wins] festejos enviados: ${celebrated}`);
  return { celebrated };
}

module.exports = { celebrateWins, winDecision, scoreOf, referralWinLine, WIN_FACTOR, WIN_MIN_REACH, WIN_MIN_ENGAGEMENT };
