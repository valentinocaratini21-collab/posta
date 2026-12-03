// test-lote-bandeja-completa.js — LOTE BANDEJA-COMPLETA (2026-12-03)
// Tres defectos probados de la Bandeja, un solo lote (el dueño, tras la
// captura de la mañana: «Arreglá el generador primero», antes de filmar
// el Video A de Meta):
//   (1) IDIOMA: el redactor respondía en users.lang de la cuenta
//       receptora (la casa ES tiene lang='en' por la UI) y un DM en
//       español salía respondido en inglés. → la respuesta se redacta
//       en el idioma DEL MENSAJE (detectTextLang, la puerta positiva
//       de la casa); sin veredicto, cae al idioma de la cuenta.
//   (2) OFERTA: el bloque de hechos no traía la descripción de la
//       oferta (el diferencial del digest): «¿cómo funciona la prueba
//       gratis?» / «¿publica todos los días?» no tenían hecho y el
//       sistema respondía su texto de espera. → la oferta es un hecho
//       del bloque, y la pregunta concreta sobre la oferta sin
//       descripción cargada escala como falta de dato 'oferta'.
//   (3) INGESTA CIEGA: fetchMedia (borde /media de Instagram Login)
//       volvía 200 con data: [] y pollBandeja no leía NINGÚN
//       comentario (27 tandas DM y 0 de posteo en meses, con los
//       comentarios visibles por la API). → la ingesta recorre los
//       medios conocidos de la tabla local (doctrina fail-open v1508).
//   A · Estática: sellos + presencia de los tres arreglos.
//   B · Generador (require directo, OpenAI stubbeado): detector,
//       espejo de idioma en el fallback, oferta como hecho, hueco
//       'oferta', y el prompt que la lleva cuando está cargada.
//   C · Bandeja (módulo, fetchers inyectados): borde vacío + posteo
//       local → el comentario entra con borrador; dedupe; unión
//       borde+local; disciplina de mediosLocales; extremo a extremo
//       (DM EN con oferta → borrador con hechos; DM ES sin oferta →
//       falta_dato 'oferta'); frescura NO RESUCITAR intacta.
//   D · Boot real: /api/version + censo admin de la bandeja.
// Uso: node test-lote-bandeja-completa.js
// Control: BANDEJA_COMPLETA_CONTROL=1 node test-lote-bandeja-completa.js
//   (corre contra ../base v1508: los tres defectos se reproducen —
//   el DM en español sale en inglés, la pregunta por la prueba cae en
//   el texto de espera sin falta de dato, y el comentario del posteo
//   846 jamás entra con el borde vacío).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.BANDEJA_COMPLETA_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base') : __dirname;
const PORT = 35209;
const TOKEN = 'boot-test-token-bandeja-completa';
const iso = (ms) => new Date(ms).toISOString();

let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Los textos EXACTOS escenificados para el Video A (producción, 3/12).
const DM_ES = 'Hola! Somos un club de pádel de Atlanta y vimos el posteo de hoy. ¿Cómo funciona la prueba gratis de 3 días? ¿Posty publica todos los días en nuestro Instagram?';
const DM_EN = "Hi! We're a padel club in Atlanta and we saw today's post. How does the 3-day free trial work? Does Posty post on our Instagram every day?";
const COMENTARIO_EN = 'Hi! I saw the post and loved it. How long does the free trial last? Does Posty post every day?';
const OFERTA_CASA = 'La prueba es gratis y dura 3 días: cada día Posty prepara un posteo para tu Instagram, listo para salir. Posty publica todos los días — posteos, carruseles y reels — y se encarga de todo.';

function digestBase(diferencial) {
  return {
    business: 'Posty', category: 'community manager',
    servicios: [{ nombre: 'Posty mensual', precio: '$199' }],
    productos: [], promos: [], temas_feed: [], ciudad: '', voz_marcadores: [],
    diferencial: diferencial || '', has_booking: false,
  };
}

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1508)' : ''));
{
  const gen = read('generator.js');
  const bj = read('bandeja.js');
  ok('A1 generador: el idioma sale del mensaje (detectTextLang sobre commentText, con caída a la cuenta)',
    gen.includes('const detectedLang = detectTextLang(a.commentText);') &&
    gen.includes("detectedLang === 'en' ? true : detectedLang === 'es' ? false : (a.lang === 'en')") &&
    gen.includes('replyVoiceFallback(aLang, cls)') && gen.includes('replyVoiceGuard(t.slice(0, 300), aLang, cls)'));
  ok('A2 generador: la oferta (diferencial) es un hecho y una línea del bloque',
    gen.includes('oferta: String((d && d.diferencial)') && gen.includes("'Cómo funciona la oferta: ' + facts.oferta"));
  ok('A3 generador: el hueco de la oferta existe (esPreguntaDeOferta + ofertaGap + reason)',
    gen.includes('function esPreguntaDeOferta') && gen.includes('function ofertaGap') && gen.includes("gaps.push('oferta')"));
  ok('A4 bandeja: el mapeo de falta-dato reconoce la oferta por la cola del reason',
    bj.includes("const cola = reason.split(':').pop() || '';") && bj.includes("if (/(^|,)oferta(,|$)/.test(cola)) falta = 'oferta';"));
  ok('A5 bandeja: la ingesta une el borde con los medios locales (mediosLocales + unirMedios en pollBandeja)',
    bj.includes('function mediosLocales') && bj.includes('function unirMedios') &&
    bj.includes('media = unirMedios(media, mediosLocales(db, uid, MAX_POSTS_SCAN));'));
  if (!CONTROL) {
    ok('A6 sellos: BUILD v1509 · PZ_BUILD v1509 · app.js?v=1079',
      read('server.js').includes("const BUILD_ID = '20261105-v1509'") &&
      read('public/app.js').includes("const PZ_BUILD = '20261105-v1509'") &&
      read('public/index.html').includes('app.js?v=1079'));
  }
}

// ---------------------------------------------------------------- B (generador)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-completa-'));
process.env.DATA_DIR = TMP;
const db = require(path.join(ROOT, 'db'));
const G = require(path.join(ROOT, 'generator'));
const B = require(path.join(ROOT, 'bandeja'));

let openaiCalls = [];
let openaiReply = '';
const fetchReal = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).includes('api.openai.com')) {
    const body = JSON.parse(opts.body);
    openaiCalls.push(body);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: openaiReply } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }) };
  }
  return fetchReal(url, opts);
};

(async () => {
  console.log('\nB · Generador: idioma y oferta');
  {
    ok('B1 detectTextLang: el DM escenificado ES → es · el EN → en · 🔥 y «hola» sin veredicto',
      G.detectTextLang(DM_ES) === 'es' && G.detectTextLang(DM_EN) === 'en' &&
      G.detectTextLang('🔥') === null && G.detectTextLang('hola') === null,
      JSON.stringify({ es: G.detectTextLang(DM_ES), en: G.detectTextLang(DM_EN), fuego: G.detectTextLang('🔥') }));
    // Sin API key: el camino degradado (fallback) ya habla el idioma del mensaje.
    const fund = digestBase(OFERTA_CASA);
    const rEs = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_ES, fundamento: fund, lang: 'en' }, '');
    ok('B2 cuenta lang=en + DM en español → el fallback sale en ESPAÑOL',
      rEs.reply === 'te lo confirmo enseguida por acá' && !rEs.needsHuman, JSON.stringify(rEs.reply));
    const rEn = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_EN, fundamento: fund, lang: 'es' }, '');
    ok('B3 cuenta lang=es + DM en inglés → el fallback sale en INGLÉS',
      rEn.reply === "I'll confirm that for you right away here" && !rEn.needsHuman, JSON.stringify(rEn.reply));
    const rAmbEn = await G.suggestReplyDetailed({ business: 'X', category: 'cafe', username: 'a', commentText: '🔥', fundamento: fund, lang: 'en' }, '');
    const rAmbEs = await G.suggestReplyDetailed({ business: 'X', category: 'cafe', username: 'a', commentText: '🔥', fundamento: fund, lang: 'es' }, '');
    ok('B4 sin veredicto (🔥) manda el idioma de la cuenta, como antes',
      rAmbEn.reply === "it's coming 🔥" && rAmbEs.reply === 'se viene 🔥', JSON.stringify({ en: rAmbEn.reply, es: rAmbEs.reply }));
  }
  {
    const facts = G.foundationFacts(digestBase(OFERTA_CASA), '');
    const block = G.foundationBlock(facts);
    ok('B5 foundationFacts/Block: la oferta cargada es un hecho y una línea del bloque',
      facts.oferta === OFERTA_CASA && block.includes('Cómo funciona la oferta:') && block.includes('prueba es gratis'),
      JSON.stringify({ oferta: facts.oferta && facts.oferta.slice(0, 40), block: block.slice(0, 120) }));
    const factsSin = G.foundationFacts(digestBase(''), '');
    ok('B6 sin diferencial: oferta vacía y el bloque no inventa la línea',
      factsSin.oferta === '' && !G.foundationBlock(factsSin).includes('Cómo funciona'));
    ok('B7 esPreguntaDeOferta: las escenificadas sí · la de horario pura no',
      typeof G.esPreguntaDeOferta === 'function' &&
      G.esPreguntaDeOferta(DM_ES) === true && G.esPreguntaDeOferta(DM_EN) === true && G.esPreguntaDeOferta(COMENTARIO_EN) === true &&
      G.esPreguntaDeOferta('¿a qué hora abren mañana?') === false && G.esPreguntaDeOferta('qué lindo el local') === false);
  }
  {
    // Sin oferta cargada: la pregunta concreta escala ANTES de llamar al modelo.
    openaiCalls = [];
    const rSin = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_EN, fundamento: digestBase(''), lang: 'en' }, 'sk-test');
    ok('B8 pregunta por la prueba SIN oferta cargada → needsHuman con hueco «oferta», sin llamar al modelo',
      rSin.needsHuman === true && /oferta/.test(rSin.reason || '') && openaiCalls.length === 0,
      JSON.stringify({ reason: rSin.reason, calls: openaiCalls.length }));
    const rSinEs = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_ES, fundamento: digestBase(''), lang: 'en' }, 'sk-test');
    ok('B9 ídem en español (la pregunta que el dueño capturó)',
      rSinEs.needsHuman === true && /oferta/.test(rSinEs.reason || ''), JSON.stringify(rSinEs.reason));
    // Con oferta cargada: el modelo recibe el hecho en el prompt y responde con él.
    openaiCalls = [];
    openaiReply = 'The trial is free for 3 days: Posty prepares a post every day, and yes, it posts on your Instagram every day.';
    const rCon = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_EN, fundamento: digestBase(OFERTA_CASA), lang: 'es' }, 'sk-test');
    const prompt = openaiCalls.length ? String(openaiCalls[0].messages[0].content) : '';
    ok('B10 con oferta cargada → el prompt la lleva como dato y la respuesta con hechos pasa',
      rCon.needsHuman === false && /3 days/.test(rCon.reply || '') &&
      prompt.includes('Cómo funciona la oferta:') && prompt.includes('prueba es gratis'),
      JSON.stringify({ reply: (rCon.reply || '').slice(0, 60), promptOk: prompt.includes('prueba es gratis') }));
    // Conservador: una pregunta de horario con horarios cargados NO cae en el hueco de la oferta.
    openaiCalls = [];
    openaiReply = 'Abrimos todos los días de 9 a 18.';
    const fundH = digestBase(''); fundH.servicios = [{ nombre: 'Café', precio: '$100' }];
    const rH = await G.suggestReplyDetailed({ business: 'Café', category: 'cafe', username: 'x', commentText: '¿a qué hora abren todos los días?', fundamento: fundH, horarios: 'lunes a viernes 9 a 18', lang: 'es' }, 'sk-test');
    ok('B11 pregunta pura de horario (con horarios) no escala por oferta',
      rH.needsHuman === false && openaiCalls.length === 1, JSON.stringify({ reason: rH.reason, calls: openaiCalls.length }));
  }

  // ---------------------------------------------------------------- C (bandeja)
  console.log('\nC · Bandeja: ingesta de comentarios e idioma extremo a extremo');
  function seedUser(email, handle, igId) {
    const r = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, 'x');
    const uid = Number(r.lastInsertRowid);
    db.prepare("UPDATE users SET plan = 'total', plan_status = 'active' WHERE id = ?").run(uid);
    db.prepare('INSERT INTO profiles (user_id, business_name, category, tone, ig_username) VALUES (?, ?, ?, ?, ?)').run(uid, 'Posty', 'cm', 'amable', handle);
    db.prepare('INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, ?)').run(uid, igId, 'tok-falso');
    return uid;
  }
  function seedPost(uid, mediaId, extra) {
    const e = extra || {};
    db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, ig_media_id, media_type, ig_state, published_at)
      VALUES (?, 'x.jpg', ?, 'published', ?, ?, ?, ?)`).run(uid, e.caption || 'el posteo', mediaId, e.mediaType || 'feed', e.igState || 'live', e.at || iso(Date.now() - 86400000));
  }
  function makeDeps(handle, igId, world, suggestFn) {
    const state = { notifyCalls: [], hidden: [] };
    const fetchers = {
      fetchMedia: async () => world.media || [],
      fetchComments: async (creds, mediaId) => JSON.parse(JSON.stringify((world.commentsByMedia || {})[mediaId] || [])),
      fetchConversations: async () => JSON.parse(JSON.stringify(world.convs || [])),
      sendCommentReply: async () => ({ id: 'r1' }),
      sendDm: async () => ({ id: 'dm-out' }),
      hideComment: async (creds, commentId) => { state.hidden.push(commentId); return { ok: true }; },
    };
    return { state, deps: {
      credsOf: () => ({ igUserId: igId, accessToken: 'tok-falso', igUsername: handle }),
      suggestFn: () => suggestFn,
      apiKeyOf: () => '',
      notify: (uid, info) => state.notifyCalls.push({ uid, ...info }),
      fetchers,
    } };
  }
  const suggestSimple = async (args) => ({ reply: '¡Hola! Sí: la prueba es gratis por 3 días y Posty publica todos los días.', needsHuman: false, reason: '' });

  // C1 — EL DEFECTO 3: borde /media vacío + posteo local publicado.
  {
    const uid = seedUser('c1@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, '18097639904507225', { caption: 'Un toque. Nada más.' });
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [], // el borde vacío de producción
      commentsByMedia: { '18097639904507225': [
        { id: '18080861570454521', text: COMENTARIO_EN, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestSimple);
    const r = await B.pollBandeja(db, deps, { onlyUser: uid });
    const tanda = db.prepare("SELECT * FROM bandeja_tandas WHERE user_id = ? AND kind = 'post'").get(uid);
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C1 borde /media VACÍO + posteo local → el comentario entra, con tanda de posteo y borrador',
      !!tanda && tanda.post_ig_id === '18097639904507225' && !!item && item.estado === 'pendiente' &&
      /prueba es gratis/.test(item.draft || '') && item.thread_key === '18080861570454521' && r.nuevos >= 1,
      JSON.stringify({ tanda: tanda && tanda.kind, item: item && { estado: item.estado, draft: (item.draft || '').slice(0, 30) }, nuevos: r.nuevos, errores: r.errors }));
    const r2 = await B.pollBandeja(db, deps, { onlyUser: uid });
    const n = db.prepare("SELECT COUNT(*) AS n FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid).n;
    ok('C2 segundo poll: sin duplicados (la clave de siempre manda)', n === 1 && r2.nuevos === 0, JSON.stringify({ n, nuevos: r2.nuevos }));
  }
  // C3 — Unión: el borde sigue siendo fuente y manda en el caption.
  {
    const uid = seedUser('c3@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-LOCAL', { caption: 'caption local' });
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [
        { id: 'M-LOCAL', caption: 'caption vigente de IG', thumb: 't.jpg', timestamp: iso(Date.now()) },
        { id: 'M-SOLO-BORDE', caption: 'solo borde', thumb: '', timestamp: iso(Date.now()) },
      ],
      commentsByMedia: {
        'M-LOCAL': [{ id: 'cm-u1', text: 'hola, ¿tienen menú?', username: 'ana.p', timestamp: iso(Date.now() - 60 * 1000), replies: [] }],
        'M-SOLO-BORDE': [{ id: 'cm-u2', text: 'hola, ¿tienen menú?', username: 'luis.m', timestamp: iso(Date.now() - 60 * 1000), replies: [] }],
      },
    }, suggestSimple);
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const tandas = db.prepare("SELECT * FROM bandeja_tandas WHERE user_id = ? AND kind = 'post' ORDER BY post_ig_id").all(uid);
    const items = db.prepare("SELECT COUNT(*) AS n FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid).n;
    const tLocal = tandas.find(t => t.post_ig_id === 'M-LOCAL');
    ok('C3 unión borde+local: ambos medios se recorren y el caption del borde manda',
      tandas.length === 2 && items === 2 && !!tLocal && tLocal.post_caption === 'caption vigente de IG',
      JSON.stringify({ tandas: tandas.map(t => t.post_ig_id), items }));
  }
  // C4 — Disciplina de mediosLocales.
  {
    const uid = seedUser('c4@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-OK', {});
    seedPost(uid, 'demo_123', {});
    seedPost(uid, 'M-STORY', { mediaType: 'story' });
    seedPost(uid, 'M-ARCH', { igState: 'archived_ext' });
    db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, ig_media_id, published_at) VALUES (?, 'x.jpg', 'borrador', 'draft', 'M-DRAFT', ?)`).run(uid, iso(Date.now()));
    const locales = typeof B.mediosLocales === 'function' ? B.mediosLocales(db, uid, 5) : null;
    ok('C4 mediosLocales: solo publicados vivos con media real (fuera demo, story, archivados y borradores)',
      Array.isArray(locales) && locales.length === 1 && locales[0].id === 'M-OK',
      JSON.stringify(locales && locales.map(m => m.id)));
    const union = typeof B.unirMedios === 'function' ? B.unirMedios([{ id: 'M-OK', caption: 'de IG', thumb: 'a', timestamp: 't1' }], locales || []) : null;
    ok('C4b unirMedios: un solo medio por id, con los datos del borde',
      Array.isArray(union) && union.length === 1 && union[0].caption === 'de IG');
  }
  // C5 — Extremo a extremo con el generador REAL (vía server): idioma + oferta.
  {
    const uid = seedUser('c5@test.local', 'posty.communitymanager', 'IGCASA');
    const digestCon = digestBase(OFERTA_CASA);
    const suggestReal = (fund) => async (args, apiKey) => G.suggestReplyDetailed({ ...args, fundamento: fund, horarios: '', lang: 'en' }, apiKey || 'sk-test');
    openaiReply = 'The trial is free for 3 days: Posty prepares a post every day, and yes, it posts on your Instagram every day.';
    const w1 = makeDeps('posty.communitymanager', 'IGCASA', {
      convs: [{ id: 'cv-en', participants: [{ id: 'IGCASA', username: 'posty.communitymanager' }, { id: 'U9', username: 'hazlo.sports' }],
        messages: [{ id: 'm-en', text: DM_EN, fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 60 * 1000) }] }],
    }, suggestReal(digestCon));
    await B.pollBandeja(db, w1.deps, { onlyUser: uid });
    const itEn = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C5 DM en inglés con la oferta cargada → borrador en inglés CON los hechos, sin falta de dato',
      !!itEn && /3 days/.test(itEn.draft || '') && itEn.falta_dato === '' && itEn.estado === 'pendiente',
      JSON.stringify(itEn && { draft: (itEn.draft || '').slice(0, 50), falta: itEn.falta_dato }));
    const uid2 = seedUser('c5b@test.local', 'posty.communitymanager', 'IGCASA');
    const w2 = makeDeps('posty.communitymanager', 'IGCASA', {
      convs: [{ id: 'cv-es', participants: [{ id: 'IGCASA', username: 'posty.communitymanager' }, { id: 'U9', username: 'hazlo.sports' }],
        messages: [{ id: 'm-es', text: DM_ES, fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 60 * 1000) }] }],
    }, suggestReal(digestBase('')));
    await B.pollBandeja(db, w2.deps, { onlyUser: uid2 });
    const itEs = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid2);
    ok('C5b DM en español SIN oferta cargada → ítem con falta_dato «oferta», sin borrador de espera',
      !!itEs && itEs.draft === '' && itEs.falta_dato === 'oferta',
      JSON.stringify(itEs && { draft: itEs.draft, falta: itEs.falta_dato }));
  }
  // C6 — Frescura: comentario viejo en posteo local entra SIN borrador.
  {
    const uid = seedUser('c6@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-VIEJO', {});
    const { state, deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { 'M-VIEJO': [
        { id: 'cm-viejo', text: 'hola, ¿tienen menú?', username: 'vale.r', timestamp: iso(Date.now() - 3 * 3600 * 1000), replies: [] },
      ] },
    }, suggestSimple);
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const it = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C6 comentario viejo (>1 h) en posteo local → entra sin borrador (NO RESUCITAR intacta)',
      !!it && it.draft === '' && it.sin_borrador === 'viejo' && state.notifyCalls.length === 0,
      JSON.stringify(it && { draft: it.draft, sb: it.sin_borrador }));
  }
  global.fetch = fetchReal;

  // ---------------------------------------------------------------- D
  console.log('\nD · Boot real');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bandeja-completa-boot-'));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpBoot,
    MEDIA_DIR: path.join(tmpBoot, 'media'), NODE_PATH: '/home/hatch/workspace/posta/node_modules',
    OPENAI_API_KEY: '', ADMIN_TOKEN: TOKEN,
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += String(d); });
  child.stderr.on('data', (d) => { bootLog += String(d); });
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await fetchReal(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) up = true; } catch (e) {}
      if (!up) await sleep(1000);
    }
    ok('D1 el servidor levanta', up, bootLog.slice(-300));
    if (up && !CONTROL) {
      const ver = await (await fetchReal(`http://127.0.0.1:${PORT}/api/version`)).json();
      ok('D2 /api/version = 20261105-v1509', ver.build === '20261105-v1509', JSON.stringify(ver.build));
    }
    if (up) {
      const sin = await fetchReal(`http://127.0.0.1:${PORT}/api/admin/bandeja/censo`);
      const con = await fetchReal(`http://127.0.0.1:${PORT}/api/admin/bandeja/censo?token=${TOKEN}`);
      const censo = con.ok ? await con.json() : null;
      ok('D3 censo admin de la bandeja: sin token 403 · con token 200 y forma sana',
        (sin.status === 401 || sin.status === 403) && con.status === 200 && !!censo && typeof censo === 'object',
        JSON.stringify({ sin: sin.status, con: con.status }));
    }
  } catch (e) {
    ok('D* sin excepción en el boot', false, e.message);
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(500);
  }

  console.log(`\n== ${CONTROL ? 'CONTROL (base v1508)' : 'RELEASE v1509'}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('Fallos:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
