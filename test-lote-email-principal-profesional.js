'use strict';
/* =====================================================================
 * test-lote-email-principal-profesional.js — LOTE EMAIL-PRINCIPAL-
 * PROFESIONAL (v1430). Orden del dueño (29/11/2026): el email «posteo
 * listo» llegaba a Promociones y arrancaba con «Che» → estándar único
 * para TODO email de Posty: carta personal del fundador.
 *
 * Qué verifica, contra un stub local de Resend (RESEND_API_URL) que
 * captura los payloads finales:
 *  - Cada plantilla de email.js (ES y EN) sale con el formato carta:
 *    asunto sin emojis, sin «Che», sin banner/caja/botón píldora, parte
 *    de texto plano presente, From del fundador y saludo profesional.
 *  - Los 5 remitentes de notify-email.js (con DB sqlite en memoria).
 *  - email-semana-v4 (builder puro), ideas-email (From ideas@ +
 *    Reply-To hola@), health-plays (aviso de pago por email),
 *    recibo-lista (armarRecibo/armarToque).
 *  - Asserts de fuente para lo que no se puede ejecutar sin IG en vivo
 *    (wins.js) y para los dos emails inline de server.js + sellos.
 * ===================================================================== */

const http = require('http');
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; }
  else { fail++; failures.push(name + (extra ? ` — ${extra}` : '')); }
}

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
const FOUNDER = 'Valentino Caratini <hola@postycommunitymanager.com>';
const BASE = 'https://postycommunitymanager.com';

function assertLetter(name, p, opts = {}) {
  check(`${name}: llegó al stub`, !!p);
  if (!p) return;
  check(`${name}: asunto sin emojis`, !EMOJI_RE.test(p.subject), p.subject);
  check(`${name}: asunto sin «Che»`, !/\bChe\b/.test(p.subject));
  check(`${name}: html sin «Che»`, !/\bChe\b/.test(p.html));
  check(`${name}: sin banner/caja/píldora`, !/#F2F9FD|#FEC14D|border-radius:999px|ai-avatar|linear-gradient|background:#2793C8/.test(p.html));
  check(`${name}: texto plano presente`, typeof p.text === 'string' && p.text.length > 40);
  check(`${name}: texto sin «Che»`, !/\bChe\b/.test(p.text || ''));
  if (!opts.skipFrom) check(`${name}: From del fundador`, p.from === FOUNDER, p.from);
  if (opts.greeting !== false) {
    check(`${name}: saludo profesional`, /soy Valentino, fundador de Posty|I'm Valentino, founder of Posty/.test(p.html));
    check(`${name}: firma en el texto`, /Valentino Caratini\n(Fundador|Founder) de Posty|Valentino Caratini\nFounder of Posty/.test(p.text || ''));
  }
  const links = (p.html.match(/<a href=/g) || []).length;
  check(`${name}: enlaces acotados (${links})`, links <= (opts.maxLinks || 2));
  if (opts.link) {
    check(`${name}: el enlace está en html y texto`, p.html.includes(opts.link) && (p.text || '').includes(opts.link));
  }
}

async function main() {
  // ---------- stub de Resend ----------
  const captured = [];
  const stub = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try { captured.push(JSON.parse(body)); } catch (e) { captured.push({ _raw: body }); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'stub-' + captured.length }));
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  process.env.RESEND_API_KEY = 'suite-key';
  process.env.RESEND_API_URL = `http://127.0.0.1:${stub.address().port}/emails`;
  process.env.APPROVAL_SECRET = 'suite-secret';
  process.env.APP_URL = BASE;
  delete process.env.EMAIL_FROM;
  delete process.env.IDEAS_EMAIL_FROM;

  const take = () => captured.shift();
  const E = require('./email');
  const userEs = { email: 'duena@cafe.test', name: 'María', lang: 'es' };
  const userEn = { email: 'owner@cafe.test', name: 'Mary', lang: 'en' };

  // ---------- email.js: recordatorio semanal ----------
  await E.weeklyReminderEmail({ email: 'duena@cafe.test', lang: 'es' }, BASE, { current: 2, level: { emoji: '🔥' } }, ['El mostrador con medialunas']);
  assertLetter('weeklyReminder ES', take(), { link: `${BASE}/#/app/semana` });
  await E.weeklyReminderEmail({ email: 'owner@cafe.test', lang: 'en' }, BASE, null, null);
  assertLetter('weeklyReminder EN', take(), { link: `${BASE}/#/app/semana` });

  // ---------- email.js: abandono + posteo listo (el de la captura) ----------
  await E.trialAbandonEmail({ email: 'lead@test' }, BASE, 'Atelier Fuerza', `${BASE}/prueba?ig=x`, 'es');
  assertLetter('trialAbandon ES', take(), { link: `${BASE}/prueba?ig=x` });
  await E.trialAbandonEmail({ email: 'lead@test' }, BASE, 'Atelier Fuerza', `${BASE}/prueba?ig=x`, 'en');
  assertLetter('trialAbandon EN', take(), { link: `${BASE}/prueba?ig=x` });
  await E.trialPostReadyEmail({ email: 'lead@test' }, BASE, 'Atelier Fuerza', `${BASE}/prueba?ig=x`, 'es');
  const ready = take();
  assertLetter('trialPostReady ES (captura del dueño)', ready, { link: `${BASE}/prueba?ig=x` });
  check('trialPostReady ES: asunto exacto', ready.subject === 'Tu posteo de mañana está listo', ready.subject);
  check('trialPostReady ES: nombra al negocio', ready.html.includes('Atelier Fuerza') && ready.text.includes('Atelier Fuerza'));
  await E.trialPostReadyEmail({ email: 'lead@test' }, BASE, 'Black Star Bakery', `${BASE}/en/prueba?ig=y`, 'en');
  assertLetter('trialPostReady EN', take(), { link: `${BASE}/en/prueba?ig=y` });

  // ---------- email.js: semana vacía / publicado / reporte ----------
  await E.emptyWeekEmail(userEs, BASE);
  assertLetter('emptyWeek ES', take(), { link: `${BASE}/#/app/ideas` });
  await E.emptyWeekEmail(userEn, BASE);
  assertLetter('emptyWeek EN', take(), { link: `${BASE}/#/app/ideas` });
  await E.publishedEmail(userEs, { media_type: 'image' }, BASE, 'https://instagram.com/p/ABC/', true, null);
  assertLetter('published ES', take(), { link: 'https://instagram.com/p/ABC/' });
  await E.publishedEmail(userEn, { media_type: 'video' }, BASE, 'https://instagram.com/reel/XYZ/', false, `${BASE}/?ref=CODE1`);
  assertLetter('published EN con referido', take(), { maxLinks: 3, link: 'https://instagram.com/reel/XYZ/' });
  const rows = [
    { caption: 'Pan dulce casero', media_type: 'image', reach: 1200, likes: 40, comments: 5 },
    { caption: 'Torta de pera', media_type: 'video', reach: 800, likes: 25, comments: 2 },
  ];
  await E.weeklyReportEmail(userEs, BASE, rows);
  assertLetter('weeklyReport ES', take(), { link: `${BASE}/` });
  await E.weeklyReportEmail(userEn, BASE, rows);
  assertLetter('weeklyReport EN', take(), { link: `${BASE}/` });

  // ---------- email.js: prueba / primer posteo / fotos / cierre ----------
  await E.trialExpiryEmail(userEs, BASE);
  const exp = take();
  assertLetter('trialExpiry ES', exp, { link: `${BASE}/#/app/ajustes` });
  check('trialExpiry ES: verdad sin aprobación', !/aprobás|approve/.test(exp.html) && /sale solo/.test(exp.html));
  await E.trialExpiryEmail(userEn, BASE);
  assertLetter('trialExpiry EN', take(), { link: `${BASE}/#/app/ajustes` });
  await E.firstPublishNudgeEmail({ ...userEs, drafts: 2 }, BASE);
  assertLetter('firstPublish ES', take(), { link: `${BASE}/#/app/schedule` });
  await E.firstPublishNudgeEmail({ ...userEn, drafts: 0 }, BASE);
  assertLetter('firstPublish EN', take(), { link: `${BASE}/#/app/schedule` });
  await E.photoRitualEmail(userEs, BASE, 'Sacá 3 fotos del mostrador');
  assertLetter('photoRitual ES', take(), { link: `${BASE}/#/app/schedule?fotos=semana` });
  await E.photoRitualEmail(userEn, BASE, '');
  assertLetter('photoRitual EN', take(), { link: `${BASE}/#/app/schedule?fotos=semana` });
  await E.trialClosedEmail({ ...userEs, biz: 'Atelier Fuerza' }, BASE);
  assertLetter('trialClosed ES', take(), { link: `${BASE}/#/app/ajustes?plan=1` });
  await E.trialClosedEmail({ ...userEn, biz: 'Black Star' }, BASE);
  assertLetter('trialClosed EN', take(), { link: `${BASE}/#/app/ajustes?plan=1` });

  // ---------- email.js: acceso (magic / retorno) + venty ----------
  await E.magicLinkEmail('duena@cafe.test', `${BASE}/auth?token=t1`, 'es');
  assertLetter('magicLink ES', take(), { link: `${BASE}/auth?token=t1` });
  await E.magicLinkEmail('owner@cafe.test', `${BASE}/auth?token=t2`, 'en');
  assertLetter('magicLink EN', take(), { link: `${BASE}/auth?token=t2` });
  await E.returnLinkEmail('duena@cafe.test', `${BASE}/volver?token=t3`, 'es');
  assertLetter('returnLink ES', take(), { link: `${BASE}/volver?token=t3` });
  await E.returnNoticeEmail('duena@cafe.test', 'es');
  assertLetter('returnNotice ES', take(), {});
  await E.ventyCodeEmail('duena@cafe.test', `${BASE}/venty?code=123456`, 'es');
  const venty = take();
  check('venty: asunto sin emoji', !EMOJI_RE.test(venty.subject), venty.subject);
  check('venty: sin píldora ni banner', !/#4CAF50|border-radius:999px|#F2F9FD/.test(venty.html));
  check('venty: texto presente y voz propia', typeof venty.text === 'string' && venty.text.includes('entrar a mi venty') && venty.text.includes('code=123456'));
  check('venty: sin firma del fundador', !venty.html.includes('Valentino Caratini'));

  // ---------- email.js: nudge de borradores (builder + envío) ----------
  const draftsUser = {
    ...userEs, count: 4,
    drafts: [
      { img: 'https://cdn.test/1.jpg', caption: 'Pan dulce casero\ncon frutas', when: '2026-11-30 22:00:00' },
      { img: 'https://cdn.test/2.jpg', caption: 'Torta de pera', when: '2026-12-01 22:00:00' },
    ],
    approveUrl: `${BASE}/aprobar?sig=x`,
  };
  const built = E.buildDraftsNudgeEmail(draftsUser, BASE);
  check('buildDraftsNudge: asunto sin emoji', !EMOJI_RE.test(built.subject), built.subject);
  check('buildDraftsNudge: html carta con fotos de contenido', built.html.includes('https://cdn.test/1.jpg') && !/#F2F9FD|border-radius:999px/.test(built.html));
  check('buildDraftsNudge: texto equivalente', typeof built.text === 'string' && built.text.includes('Pan dulce casero') && built.text.includes(draftsUser.approveUrl));
  await E.draftsNudgeEmail(draftsUser, BASE);
  assertLetter('draftsNudge envío', take(), { maxLinks: 3, greeting: true });

  // ---------- email.js: cartas planas (primer posteo + recuerda) ----------
  await E.primerPosteoListoEmail(userEs, BASE, `${BASE}/#/app/post/9`, '19:00');
  const primero = take();
  check('primerPosteo: From fundador y texto', primero.from === FOUNDER && typeof primero.text === 'string' && primero.text.length > 40);
  check('primerPosteo: sin botón píldora', !/border-radius:99px/.test(primero.html) && primero.html.includes(`${BASE}/#/app/post/9`));
  check('primerPosteo: asunto sin emoji', !EMOJI_RE.test(primero.subject));
  const rec = E.trialRecuerdaEmail({
    lang: 'es', n: 1, total: 3, bizName: 'Atelier Fuerza', handle: '@atelierfuerza',
    captionLine: 'Medialuna de vitel toné', armWhen: 'El lunes', imgUrl: 'https://cdn.test/p.jpg',
    irUrl: `${BASE}/conectar`, bajaUrl: `${BASE}/baja?t=1`,
  });
  check('recuerda: sin botón píldora', !/border-radius:99px/.test(rec.html) && rec.html.includes(`${BASE}/conectar`));
  check('recuerda: texto presente con el enlace', typeof rec.text === 'string' && rec.text.includes(`${BASE}/conectar`));
  check('recuerda: asunto sin emoji', !EMOJI_RE.test(rec.subject));

  // ---------- notify-email.js (DB en memoria) ----------
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT, client_name TEXT);
           CREATE TABLE settings (user_id INTEGER, image_base_url TEXT, timezone TEXT);
           CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, caption TEXT, tipo TEXT, scheduled_at TEXT, week_key TEXT, status TEXT, media_type TEXT, image_path TEXT);`);
  db.prepare('INSERT INTO users (id, email, lang, client_name) VALUES (1, ?, ?, ?)').run('duena@cafe.test', 'es', 'María');
  db.prepare('INSERT INTO users (id, email, lang, client_name) VALUES (2, ?, ?, ?)').run('owner@cafe.test', 'en', 'Mary');
  db.prepare('INSERT INTO settings (user_id, image_base_url, timezone) VALUES (1, ?, ?)').run('', 'America/Argentina/Buenos_Aires');
  db.prepare('INSERT INTO settings (user_id, image_base_url, timezone) VALUES (2, ?, ?)').run('', 'America/New_York');
  const fut = new Date(Date.now() + 86400000).toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('INSERT INTO posts (id, user_id, caption, tipo, scheduled_at, week_key, status, media_type, image_path) VALUES (501, 1, ?, ?, ?, ?, ?, ?, ?)')
    .run('Pan dulce casero', 'image', fut, '2026-11-30', 'scheduled', 'image', '/media/pan.jpg');
  // sendWeekPreview requiere './server' perezoso: se siembra un stub en caché.
  const serverPath = require.resolve('./server.js');
  require.cache[serverPath] = { id: serverPath, filename: serverPath, loaded: true, exports: { assignScheduleSlots: () => new Map() } };
  const N = require('./notify-email');

  const rA = await N.sendApprovalEmail(db, { id: 501, user_id: 1, scheduled_at: fut, image_path: '/media/pan.jpg', caption: 'Pan dulce casero' });
  check('approval: envío ok', rA && rA.ok === true, JSON.stringify(rA));
  const ap = take();
  assertLetter('sendApprovalEmail ES', ap, { maxLinks: 3 });
  check('approval: dos enlaces firmados (aceptar/rechazar)', ap.html.includes('/api/posts/501/approve?sig=') && ap.html.includes('/api/posts/501/reject?sig=') && ap.text.includes('/api/posts/501/approve?sig='));

  const rM = await N.sendMissedEmail(db, { id: 501, user_id: 1, scheduled_at: fut });
  check('missed: envío ok', rM && rM.ok === true, JSON.stringify(rM));
  assertLetter('sendMissedEmail ES', take(), {});

  const rW = await N.sendWeekReady(db, 1, 1);
  check('weekReady v4: envío ok', rW && rW.ok === true, JSON.stringify(rW));
  const wk = take();
  check('weekReady v4: asunto de persona', wk.subject === 'Tu semana está lista: 1 posteos', wk.subject);
  check('weekReady v4: carta sin degradé ni avatar', !/linear-gradient|data:image|class="btn"/.test(wk.html));
  check('weekReady v4: texto equivalente con el posteo', typeof wk.text === 'string' && wk.text.includes('Pan dulce casero'));
  check('weekReady v4: From fundador', wk.from === FOUNDER);

  const rW2 = await N.sendWeekReady(db, 2, 2);
  check('weekReady fallback: envío ok', rW2 && rW2.ok === true, JSON.stringify(rW2));
  assertLetter('sendWeekReady fallback EN', take(), { link: `${BASE}/#/app/schedule` });

  const rP = await N.sendWeekPreview(db, 1, '2026-11-30', [{ id: 501, caption: 'Pan dulce casero', image_path: '/media/pan.jpg', scheduled_at: fut }]);
  check('weekPreview: envío ok', rP && rP.ok === true, JSON.stringify(rP));
  const pv = take();
  assertLetter('sendWeekPreview ES', pv, { maxLinks: 2 });
  check('weekPreview: link firmado de publicar en html y texto', pv.html.includes('/api/week/2026-11-30/publish') && pv.text.includes('/api/week/2026-11-30/publish'));

  const postUp = { id: 501, user_id: 1, scheduled_at: fut, image_path: '/media/pan.jpg', caption: 'Pan dulce casero', media_type: 'image' };
  const rU = await N.sendUpcomingEmail(db, postUp, { mode: 'autopilot' });
  check('upcoming autopilot: envío ok', rU && rU.ok === true, JSON.stringify(rU));
  assertLetter('sendUpcomingEmail autopilot', take(), {});
  const rU2 = await N.sendUpcomingEmail(db, postUp, { mode: 'manual' });
  check('upcoming manual: envío ok', rU2 && rU2.ok === true, JSON.stringify(rU2));
  const um = take();
  assertLetter('sendUpcomingEmail manual', um, {});
  check('upcoming manual: enlace firmado en texto', um.text.includes('/api/posts/501/approve?sig='));

  // ---------- email-semana-v4 (builder puro) ----------
  const { buildWeekEmailV4 } = require('./email-semana-v4');
  const v4 = buildWeekEmailV4({
    biz: 'Atelier Fuerza', lang: 'es', tz: 'America/Argentina/Buenos_Aires', baseUrl: BASE,
    approveUrl: `${BASE}/api/week/2026-11-30/publish?sig=x`,
    posts: [
      { id: 11, caption: 'Pan dulce casero. Sale el lunes.', tipo: 'image', scheduled_at: '2026-11-30 22:00:00' },
      { id: 12, caption: 'Torta de pera de estación.', tipo: 'image', scheduled_at: '2026-12-01 22:00:00' },
    ],
  });
  check('v4: asunto limpio', v4.subject === 'Tu semana está lista: 2 posteos', v4.subject);
  check('v4: html sin degradé/avatar/botones', !/linear-gradient|data:image|class="btn"|background:#2793C8/.test(v4.html));
  check('v4: texto completo con pies y enlaces', v4.text.includes('Pan dulce casero') && v4.text.includes('Torta de pera') && v4.text.includes('/#/app/post/11') && v4.text.includes('/api/week/2026-11-30/publish'));
  check('v4: saludo y firma del fundador', v4.html.includes('soy Valentino, fundador de Posty') && v4.html.includes('Valentino Caratini'));

  // ---------- ideas-email ----------
  const I = require('./ideas-email');
  const edition = {
    subject: '3 ideas para tu cafetería esta semana', preheader: 'Ideas de la semana',
    intro: 'Tres ideas concretas para tu cafetería.',
    ideas: [1, 2, 3].map((i) => ({ titular: `Idea titular ${i}`, idea: `La idea ${i} explicada.`, imagen: `Titular ${i}`, caption: `Caption ${i}`, cuando: 'El martes a las 19:00', porque: 'Porque funciona.' })),
  };
  await I.weeklyIdeasEmail({ email: 'sub@test', token: 'tok123' }, edition);
  const ide = take();
  check('ideas: From personal ideas@', ide.from === 'Valentino Caratini <ideas@postycommunitymanager.com>', ide.from);
  check('ideas: Reply-To hola@', JSON.stringify(ide.reply_to) === JSON.stringify(['hola@postycommunitymanager.com']), JSON.stringify(ide.reply_to));
  check('ideas: asunto de la edición intacto', ide.subject === edition.subject);
  check('ideas: html sin tarjetas ni banner', !/#D7E6F2|#F2F9FD|border-radius:999px/.test(ide.html));
  check('ideas: texto equivalente con baja', typeof ide.text === 'string' && ide.text.includes('Idea titular 1') && ide.text.includes('/api/ideas/unsubscribe?token=tok123'));
  check('ideas: un solo enlace de acción en html', (ide.html.match(/\/prueba/g) || []).length >= 1 && !ide.html.includes('background:#FEC14D'));

  // ---------- health-plays: aviso de pago por email ----------
  const H = require('./health-plays');
  const hp = await H._internal.PLAY_RUNNERS.comercial(db, { id: 1, email: 'duena@cafe.test', lang: 'es' }, { deps: {} });
  check('health pago: jugada ejecutada por email', hp && hp.executed === true, JSON.stringify(hp));
  const pay = take();
  check('health pago: asunto sin emoji', pay.subject === 'Una mano con tu pago', pay.subject);
  check('health pago: carta profesional', pay.html.includes('soy Valentino, fundador de Posty') && !/#F2F9FD/.test(pay.html));
  check('health pago: texto profesional (no voz de chat)', pay.text.startsWith('Hola, soy Valentino, fundador de Posty.') && pay.from === FOUNDER);

  // ---------- recibo-lista ----------
  const R = require('./recibo-lista');
  const rec1 = R.armarRecibo({ email: 'x@test', lang: 'es' }, 7);
  check('recibo: asunto limpio', rec1.asunto === 'Ya estás en la fila de Posty: tu lugar es el 7', rec1.asunto);
  check('recibo: carta sin cáscara', !/#F2F9FD/.test(rec1.html) && rec1.html.includes('soy Valentino, fundador de Posty'));
  check('recibo: texto sin emoji', !EMOJI_RE.test(rec1.texto) && !rec1.texto.includes('👋'));
  const toq = R.armarToque({ email: 'x@test', lang: 'es' }, 7);
  check('toque: asunto sin emoji', toq.asunto === 'Tu lugar en la fila de Posty sigue reservado', toq.asunto);
  check('toque: carta sin cáscara', !/#F2F9FD/.test(toq.html));

  // ---------- asserts de fuente: wins + server inline + sellos ----------
  const winsSrc = fs.readFileSync(path.join(__dirname, 'wins.js'), 'utf8');
  check('wins fuente: título sin emoji', winsSrc.includes("'Tu posteo la está rompiendo'") && !winsSrc.includes('🔥 Tu posteo'));
  check('wins fuente: email con texto y sin override de From (manda el canónico fundador)', winsSrc.includes("text: `${pLang ===") && !winsSrc.includes('from: FOUNDER_FROM'));
  const emailSrc = fs.readFileSync(path.join(__dirname, 'email.js'), 'utf8');
  check('email.js fuente: el remitente canónico ES el fundador (DEFAULT_FROM)', emailSrc.includes("const DEFAULT_FROM = 'Valentino Caratini <hola@postycommunitymanager.com>';"));
  const srvSrc = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  check('server fuente: forgot sin emoji', !srvSrc.includes('Recuperá tu contraseña 🔑') && srvSrc.includes("subject: fen ? 'Reset your password' : 'Recuperá tu contraseña'"));
  check('server fuente: referidos sin emoji', !srvSrc.includes('referidos ya están adentro! 🎉'));
  check('server fuente: BUILD v1430', srvSrc.includes("BUILD_ID = '20261105-v1430'"));
  const appSrc = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  check('app.js fuente: PZ_BUILD v1430', appSrc.includes("PZ_BUILD = '20261105-v1430'"));
  check('email.js fuente: cabeceras no-op', emailSrc.includes("function emailFaceHeader(lang) { return ''; }"));
  check('email.js fuente: sin «Che» en todo el archivo', !/\bChe\b/.test(emailSrc));

  stub.close();
  console.log(`\nEMAIL-PRINCIPAL-PROFESIONAL: ${pass} ok · ${fail} fallas`);
  for (const f of failures) console.log('  ✗', f);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('suite explotó:', e); process.exit(2); });
