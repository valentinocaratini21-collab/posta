// test-lote-bandeja-oferta-cobertura.js — LOTE BANDEJA-OFERTA-COBERTURA (2026-12-03)
// La cadena de la Bandeja dejó dos disfraces vivos tras v1509/v1515,
// probados por el diagnóstico instrumentado sobre producción:
//   (1) COBERTURA: ofertaGap solo detectaba la oferta AUSENTE. Con el
//       diferencial-slogan REAL de la casa («Calidad antes que precio»)
//       cargado, la pregunta concreta por la prueba/frecuencia pasaba
//       como cubierta y salía la frase de compromiso como borrador
//       pensado, con falta_dato vacío: ítem 30 (comentario fresco
//       18499671295107859) e ítem 28 (DM de @hazlo.sports).
//       → ofertaGap juzga COBERTURA por aspecto (prueba/duración y
//       frecuencia/posteo diario) con marcadores determinísticos: si
//       el aspecto preguntado no está cubierto, escala como falta de
//       dato 'oferta' SIN llamar al modelo, igual que la oferta
//       ausente. La pregunta genérica sin aspecto no cambia.
//   (2) DEGRADADO DISFRAZADO: las salidas degradadas del redactor
//       (sin_api_key, openai_*, respuesta_vacia, error) devuelven la
//       frase de compromiso del fallback y prepararBorrador descartaba
//       el reason: el ítem nacía con esa frase como «borrador».
//       → la razón se PROPAGA: el ítem nace sin borrador, con
//       sin_borrador='degradado' y su nota con la razón exacta, y se
//       RE-PREPARA cuando entra un mensaje nuevo (la marca se limpia
//       si la re-preparación da un borrador real o un falta-dato).
//   A · Estática: sellos + presencia de ambos arreglos.
//   B · Generador (require directo, OpenAI stubbeado): el test de
//       cobertura aspecto por aspecto, el hueco sin modelo, el camino
//       cubierto intacto y el vocabulario de razones degradadas.
//   C · Bandeja (módulo, fetchers inyectados, generador REAL): la
//       firma exacta de producción (digest real de la casa + los dos
//       textos reales) nace en falta_dato 'oferta'; con la oferta
//       real cargada los mismos textos nacen con borrador; la salida
//       degradada nace marcada y se re-prepara al mensaje nuevo.
//   D · Boot real: /api/version + censo admin de la bandeja.
// Uso: node test-lote-bandeja-oferta-cobertura.js
// Control: OFERTA_COBERTURA_CONTROL=1 node test-lote-bandeja-oferta-cobertura.js
//   (corre contra ../base v1515: la firma se reproduce — el comentario
//   y el DM nacen con la frase de compromiso como borrador y
//   falta_dato vacío, y la salida degradada se disfraza igual).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CONTROL = !!process.env.OFERTA_COBERTURA_CONTROL;
const ROOT = CONTROL ? path.join(__dirname, '..', 'base') : __dirname;
const PORT = 35216;
const TOKEN = 'boot-test-token-oferta-cobertura';
const iso = (ms) => new Date(ms).toISOString();

let pass = 0, fail = 0; const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name + (extra ? ' — ' + extra : '')); console.log('  ✗', name, extra || ''); }
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Los textos EXACTOS de producción (3/12): el comentario fresco del
// ítem 30 y el DM escenificado de @hazlo.sports del ítem 28.
const COMENTARIO_30 = 'Hi! Loved this post. How long does the free trial last — and does Posty really post every day?';
const DM_28 = "Hi! We're a padel club in Atlanta and we saw today's post. How does the 3-day free trial work? Does Posty post on our Instagram every day?";
const FRASE_COMPROMISO = "I'll confirm that for you right away here";
// El diferencial REAL de la casa (usuario 12) según el diagnóstico:
// un slogan que no responde ni la duración ni la frecuencia, con el
// fundamento «presente pero contaminado» (productos de café).
function digestCasa(diferencial) {
  return {
    business: 'Posty', category: 'community manager',
    servicios: [],
    productos: [
      { nombre: 'The Portrait Coffee Collection' },
      { nombre: 'Merchandise' },
      { nombre: 'Wholesale Coffee' },
    ],
    promos: [], temas_feed: [], ciudad: '', voz_marcadores: [],
    diferencial, has_booking: false,
  };
}
const DIGEST_SLOGAN = digestCasa('Calidad antes que precio');
// La oferta real que el dueño carga (texto del encargo del lote).
const OFERTA_REAL = 'Prueba gratis de 3 días: un posteo por día, sin costo y sin compromiso. Posty publica todos los días — posteos, carruseles y reels — y se encarga de todo: diseños, textos, hashtags y respuestas a tu comunidad.';
const DIGEST_OFERTA = digestCasa(OFERTA_REAL);
const DIGEST_VACIO = digestCasa('');

// ---------------------------------------------------------------- A
console.log('\nA · Estática' + (CONTROL ? ' (CONTROL sobre base v1515)' : ''));
{
  const gen = read('generator.js');
  const bj = read('bandeja.js');
  ok('A1 generador: ofertaGap juzga COBERTURA por aspecto (constantes de aspecto y de cobertura)',
    gen.includes('OFERTA_ASPECTO_PRUEBA_RE') && gen.includes('OFERTA_ASPECTO_FRECUENCIA_RE') &&
    gen.includes('OFERTA_CUBRE_PRUEBA_RE') && gen.includes('OFERTA_CUBRE_FRECUENCIA_RE') &&
    gen.includes('if (!facts.oferta) return true;'));
  ok('A2 bandeja: la razón degradada se propaga (marca + nota con la razón, helper de re-preparación)',
    bj.includes("const SIN_BORRADOR_DEGRADADO = 'degradado';") && bj.includes('function esRazonDegradada') &&
    bj.includes('function notaBorradorDegradado') && bj.includes('function marcaTrasRepreparar') &&
    bj.includes('sinBorrador: SIN_BORRADOR_DEGRADADO'));
  if (!CONTROL) {
    ok('A3 sellos: BUILD v1516 · PZ_BUILD v1516 · app.js?v=1084',
      read('server.js').includes("const BUILD_ID = '20261105-v1516'") &&
      read('public/app.js').includes("const PZ_BUILD = '20261105-v1516'") &&
      read('public/index.html').includes('app.js?v=1084'));
  }
}

// ---------------------------------------------------------------- B/C (módulos + OpenAI stubbeado)
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oferta-cobertura-'));
process.env.DATA_DIR = TMP;
const db = require(path.join(ROOT, 'db'));
const G = require(path.join(ROOT, 'generator'));
const B = require(path.join(ROOT, 'bandeja'));

let openaiCalls = [];
let openaiReply = '';
let openaiMode = 'ok'; // ok | error | empty | throw
const fetchReal = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).includes('api.openai.com')) {
    const body = JSON.parse(opts.body);
    openaiCalls.push(body);
    if (openaiMode === 'error') return { ok: false, status: 500, json: async () => ({}) };
    if (openaiMode === 'throw') throw new Error('red caída (stub)');
    const content = openaiMode === 'empty' ? '   ' : openaiReply;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }) };
  }
  return fetchReal(url, opts);
};

(async () => {
  console.log('\nB · Generador: cobertura de la oferta y razones degradadas');
  {
    const fSlogan = G.foundationFacts(DIGEST_SLOGAN, '');
    const fReal = G.foundationFacts(DIGEST_OFERTA, '');
    const fVacio = G.foundationFacts(DIGEST_VACIO, '');
    ok('B0 los hechos de la casa: fundamento presente y oferta = el slogan',
      fSlogan.hasFoundation === true && fSlogan.oferta === 'Calidad antes que precio' && fReal.oferta === OFERTA_REAL,
      JSON.stringify({ has: fSlogan.hasFoundation, oferta: fSlogan.oferta }));
    ok('B1 LA FIRMA: slogan cargado + los dos textos reales → hueco «oferta» (cobertura nula)',
      G.ofertaGap(fSlogan, G.replyIntent(COMENTARIO_30), COMENTARIO_30) === true &&
      G.ofertaGap(fSlogan, G.replyIntent(DM_28), DM_28) === true);
    ok('B2 con la oferta real cargada → los mismos textos NO son hueco (cubiertos)',
      G.ofertaGap(fReal, G.replyIntent(COMENTARIO_30), COMENTARIO_30) === false &&
      G.ofertaGap(fReal, G.replyIntent(DM_28), DM_28) === false);
    ok('B3 oferta vacía → hueco, como hoy (BANDEJA-COMPLETA intacto)',
      G.ofertaGap(fVacio, G.replyIntent(COMENTARIO_30), COMENTARIO_30) === true);
    ok('B4 pregunta de oferta GENÉRICA (sin aspecto) + slogan → sin cambio: no es hueco',
      G.ofertaGap(fSlogan, G.replyIntent('¿Cómo funciona el servicio?'), '¿Cómo funciona el servicio?') === false &&
      G.ofertaGap(fSlogan, G.replyIntent('How does it work?'), 'How does it work?') === false);
    ok('B5 cobertura PARCIAL no alcanza: solo-prueba y solo-frecuencia siguen siendo hueco ante la pregunta doble',
      G.ofertaGap(G.foundationFacts(digestCasa('Prueba gratis de 3 días'), ''), G.replyIntent(COMENTARIO_30), COMENTARIO_30) === true &&
      G.ofertaGap(G.foundationFacts(digestCasa('Posty publica a diario en tu Instagram'), ''), G.replyIntent(COMENTARIO_30), COMENTARIO_30) === true &&
      G.ofertaGap(G.foundationFacts(digestCasa('Prueba gratis: Posty publica todos los días'), ''), G.replyIntent(COMENTARIO_30), COMENTARIO_30) === false);
  }
  {
    // El hueco corta ANTES del modelo, también con clave presente.
    openaiCalls = []; openaiMode = 'ok';
    const rC = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'valentinocaratini', commentText: COMENTARIO_30, fundamento: DIGEST_SLOGAN, lang: 'en' }, 'sk-test');
    ok('B6 LA FIRMA en el generador: comentario real + slogan → needsHuman «oferta», SIN llamar al modelo',
      rC.needsHuman === true && /oferta/.test(rC.reason || '') && rC.reply === '' && openaiCalls.length === 0,
      JSON.stringify({ reason: rC.reason, calls: openaiCalls.length, reply: (rC.reply || '').slice(0, 40) }));
    const rD = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'hazlo.sports', commentText: DM_28, fundamento: DIGEST_SLOGAN, lang: 'en' }, 'sk-test');
    ok('B6b ídem el DM real de @hazlo.sports',
      rD.needsHuman === true && /oferta/.test(rD.reason || '') && openaiCalls.length === 0,
      JSON.stringify({ reason: rD.reason, calls: openaiCalls.length }));
    // El camino cubierto no se tocó: el modelo recibe la oferta y responde con hechos.
    openaiCalls = [];
    openaiReply = 'The free trial lasts 3 days: one post per day, free — and yes, Posty posts on your Instagram every day.';
    const rOk = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'valentinocaratini', commentText: COMENTARIO_30, fundamento: DIGEST_OFERTA, lang: 'en' }, 'sk-test');
    const prompt = openaiCalls.length ? String(openaiCalls[0].messages[0].content) : '';
    ok('B7 con la oferta real → el prompt la lleva como dato y la respuesta con hechos pasa',
      rOk.needsHuman === false && /3 days/.test(rOk.reply || '') &&
      prompt.includes('Cómo funciona la oferta:') && prompt.includes('Prueba gratis de 3 días'),
      JSON.stringify({ reply: (rOk.reply || '').slice(0, 60), promptOk: prompt.includes('Prueba gratis') }));
  }
  {
    // El vocabulario de razones degradadas que la bandeja ahora propaga.
    const neutro = 'qué lindo quedó el local 😍';
    const rSin = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'x', commentText: neutro, fundamento: DIGEST_SLOGAN, lang: 'es' }, '');
    ok('B8a sin clave → reason «sin_api_key» con la frase del fallback (la que ya no se disfraza)',
      rSin.reason === 'sin_api_key' && rSin.needsHuman === false && !!rSin.reply, JSON.stringify(rSin.reason));
    openaiMode = 'error';
    const rErr = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'x', commentText: neutro, fundamento: DIGEST_SLOGAN, lang: 'es' }, 'sk-test');
    ok('B8b OpenAI 500 → reason «openai_500»', rErr.reason === 'openai_500' && !!rErr.reply, JSON.stringify(rErr.reason));
    openaiMode = 'empty';
    const rVac = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'x', commentText: neutro, fundamento: DIGEST_SLOGAN, lang: 'es' }, 'sk-test');
    ok('B8c respuesta vacía → reason «respuesta_vacia»', rVac.reason === 'respuesta_vacia' && !!rVac.reply, JSON.stringify(rVac.reason));
    openaiMode = 'throw';
    const rThr = await G.suggestReplyDetailed({ business: 'Posty', category: 'cm', username: 'x', commentText: neutro, fundamento: DIGEST_SLOGAN, lang: 'es' }, 'sk-test');
    ok('B8d excepción de red → reason «error»', rThr.reason === 'error' && !!rThr.reply, JSON.stringify(rThr.reason));
    openaiMode = 'ok';
  }

  // ---------------------------------------------------------------- C
  console.log('\nC · Bandeja: la firma de producción, extremo a extremo');
  function seedUser(email, handle, igId) {
    const r = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, 'x');
    const uid = Number(r.lastInsertRowid);
    db.prepare("UPDATE users SET plan = 'total', plan_status = 'active' WHERE id = ?").run(uid);
    db.prepare('INSERT INTO profiles (user_id, business_name, category, tone, ig_username) VALUES (?, ?, ?, ?, ?)').run(uid, 'Posty', 'cm', 'amable', handle);
    db.prepare('INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, ?)').run(uid, igId, 'tok-falso');
    return uid;
  }
  function seedPost(uid, mediaId) {
    db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, ig_media_id, media_type, ig_state, published_at)
      VALUES (?, 'x.jpg', 'el posteo', 'published', ?, 'feed', 'live', ?)`).run(uid, mediaId, iso(Date.now() - 86400000));
  }
  function makeDeps(handle, igId, world, suggestFn, apiKey) {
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
      apiKeyOf: () => apiKey || '',
      notify: (uid, info) => state.notifyCalls.push({ uid, ...info }),
      fetchers,
    } };
  }
  // El redactor REAL con un digest dado (el mismo cableado de server.js).
  const suggestReal = (digest) => async (args, apiKey) => G.suggestReplyDetailed({ ...args, fundamento: digest, horarios: '', lang: 'en' }, apiKey);
  const convHazlo = (msgs) => [{ id: 'cv-hazlo', participants: [{ id: 'IGCASA', username: 'posty.communitymanager' }, { id: 'U9', username: 'hazlo.sports' }], messages: msgs }];

  // C1 — LA FIRMA, comentario: digest real de la casa (slogan) y la
  // clave como la lee la bandeja de la casa ('' — solo la propia).
  {
    const uid = seedUser('c1@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, '18097639904507225');
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { '18097639904507225': [
        { id: '18499671295107859', text: COMENTARIO_30, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestReal(DIGEST_SLOGAN), '');
    openaiCalls = [];
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C1 LA FIRMA (ítem 30): comentario real + slogan → falta_dato «oferta», SIN borrador ni frase de compromiso',
      !!item && item.falta_dato === 'oferta' && item.draft === '' && item.sin_borrador === '' && item.estado === 'pendiente',
      JSON.stringify(item && { draft: item.draft, falta: item.falta_dato, sb: item.sin_borrador }));
    ok('C1b el hueco cortó antes del modelo también en la bandeja (0 llamadas)',
      openaiCalls.length === 0, JSON.stringify(openaiCalls.length));
  }
  // C2 — LA FIRMA, DM de @hazlo.sports.
  {
    const uid = seedUser('c2@test.local', 'posty.communitymanager', 'IGCASA');
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      convs: convHazlo([{ id: 'm-28', text: DM_28, fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 60 * 1000) }]),
    }, suggestReal(DIGEST_SLOGAN), '');
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C2 LA FIRMA (ítem 28): DM real + slogan → falta_dato «oferta», sin la frase de compromiso',
      !!item && item.falta_dato === 'oferta' && item.draft === '' && item.sin_borrador === '',
      JSON.stringify(item && { draft: (item.draft || '').slice(0, 45), falta: item.falta_dato }));
  }
  // C3 — CONTROL POSITIVO: con la oferta real cargada, los mismos
  // textos nacen con borrador de hechos (el camino cubierto intacto).
  {
    openaiReply = 'The free trial lasts 3 days: one post per day, free — and yes, Posty posts on your Instagram every day.';
    const uid = seedUser('c3@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-C3');
    const w = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { 'M-C3': [
        { id: 'cm-c3', text: COMENTARIO_30, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestReal(DIGEST_OFERTA), 'sk-test');
    await B.pollBandeja(db, w.deps, { onlyUser: uid });
    const itC = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C3a oferta real cargada → el comentario nace CON borrador de hechos, sin falta de dato',
      !!itC && /3 days/.test(itC.draft || '') && itC.falta_dato === '' && itC.sin_borrador === '',
      JSON.stringify(itC && { draft: (itC.draft || '').slice(0, 50), falta: itC.falta_dato }));
    const uid2 = seedUser('c3b@test.local', 'posty.communitymanager', 'IGCASA');
    const w2 = makeDeps('posty.communitymanager', 'IGCASA', {
      convs: convHazlo([{ id: 'm-c3', text: DM_28, fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 60 * 1000) }]),
    }, suggestReal(DIGEST_OFERTA), 'sk-test');
    await B.pollBandeja(db, w2.deps, { onlyUser: uid2 });
    const itD = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid2);
    ok('C3b ídem el DM de @hazlo.sports con la oferta real',
      !!itD && /3 days/.test(itD.draft || '') && itD.falta_dato === '',
      JSON.stringify(itD && { draft: (itD.draft || '').slice(0, 50), falta: itD.falta_dato }));
  }
  // C4 — Oferta vacía: el comportamiento de BANDEJA-COMPLETA intacto.
  {
    const uid = seedUser('c4@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-C4');
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { 'M-C4': [
        { id: 'cm-c4', text: COMENTARIO_30, username: 'valentinocaratini', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestReal(DIGEST_VACIO), 'sk-test');
    openaiCalls = [];
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C4 oferta vacía → falta_dato «oferta» sin llamar al modelo (como hoy)',
      !!item && item.falta_dato === 'oferta' && item.draft === '' && openaiCalls.length === 0,
      JSON.stringify(item && { falta: item.falta_dato, calls: openaiCalls.length }));
  }
  // C5 — DEGRADADO en comentarios (sin_api_key): la pregunta genérica
  // con slogan no es hueco de oferta — llega al redactor, que sale
  // degradado, y el ítem nace MARCADO, no disfrazado.
  {
    const uid = seedUser('c5@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-C5');
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { 'M-C5': [
        { id: 'cm-c5', text: '¿Cómo funciona el servicio?', username: 'ana.p', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestReal(DIGEST_SLOGAN), '');
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C5 degradado (sin_api_key) → ítem SIN borrador, sin_borrador «degradado» y nota con la razón',
      !!item && item.draft === '' && item.sin_borrador === 'degradado' && /sin_api_key/.test(item.note || '') && item.falta_dato === '',
      JSON.stringify(item && { draft: (item.draft || '').slice(0, 45), sb: item.sin_borrador, nota: (item.note || '').slice(0, 60) }));
  }
  // C6+C7 — DEGRADADO en DM (openai_500) y su RE-PREPARACIÓN al
  // entrar un mensaje nuevo con el redactor sano.
  {
    const uid = seedUser('c6@test.local', 'posty.communitymanager', 'IGCASA');
    const world = { convs: convHazlo([{ id: 'm-d1', text: "Hi! Loved today's post 🔥", fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 3 * 60 * 1000) }]) };
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', world, suggestReal(DIGEST_SLOGAN), 'sk-test');
    openaiMode = 'error';
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const it1 = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C6 degradado (openai_500) en DM → ítem marcado «degradado», nota con la razón, sin frase disfrazada',
      !!it1 && it1.draft === '' && it1.sin_borrador === 'degradado' && /openai_500/.test(it1.note || ''),
      JSON.stringify(it1 && { draft: (it1.draft || '').slice(0, 45), sb: it1.sin_borrador, nota: (it1.note || '').slice(0, 60) }));
    // Entra un mensaje nuevo y el redactor ya responde: se re-prepara.
    world.convs = convHazlo([
      { id: 'm-d2', text: "Hi! Loved today's post 🔥", fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 60 * 1000) },
      { id: 'm-d1', text: "Hi! Loved today's post 🔥", fromId: 'U9', fromUsername: 'hazlo.sports', created_time: iso(Date.now() - 3 * 60 * 1000) },
    ]);
    openaiMode = 'ok';
    openaiReply = 'So glad you liked it! 🔥';
    const r7 = await B.pollBandeja(db, deps, { onlyUser: uid });
    const it2 = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm'").get(uid);
    ok('C7 mensaje nuevo + redactor sano → el degradado se RE-PREPARA: borrador real y marca limpia',
      !!it2 && it2.draft !== '' && it2.draft !== FRASE_COMPROMISO && it2.sin_borrador === '' && it2.note === '' && r7.repreparados >= 1,
      JSON.stringify(it2 && { draft: (it2.draft || '').slice(0, 45), sb: it2.sin_borrador, nota: (it2.note || '').slice(0, 40), rep: r7.repreparados }));
    openaiMode = 'ok';
  }
  // C8 — DEGRADADO en comentarios (respuesta_vacia).
  {
    const uid = seedUser('c8@test.local', 'posty.communitymanager', 'IGCASA');
    seedPost(uid, 'M-C8');
    const { deps } = makeDeps('posty.communitymanager', 'IGCASA', {
      media: [],
      commentsByMedia: { 'M-C8': [
        { id: 'cm-c8', text: 'qué lindo quedó el local 😍', username: 'luis.m', timestamp: iso(Date.now() - 2 * 60 * 1000), replies: [] },
      ] },
    }, suggestReal(DIGEST_SLOGAN), 'sk-test');
    openaiMode = 'empty';
    await B.pollBandeja(db, deps, { onlyUser: uid });
    const item = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment'").get(uid);
    ok('C8 degradado (respuesta_vacia) → ítem marcado «degradado» con su razón, sin borrador',
      !!item && item.draft === '' && item.sin_borrador === 'degradado' && /respuesta_vacia/.test(item.note || ''),
      JSON.stringify(item && { draft: (item.draft || '').slice(0, 45), sb: item.sin_borrador, nota: (item.note || '').slice(0, 60) }));
    openaiMode = 'ok';
  }
  // C9 — LA PURGA de BANDEJA-VERDAD con regeneración degradada: el
  // borrador-fórmula se vacía y el ítem queda marcado «degradado»,
  // sin pisar una nota que ya guardaba otra historia (la causa de
  // un error de envío).
  {
    const uid = seedUser('c9@test.local', 'posty.communitymanager', 'IGCASA');
    const t = db.prepare("INSERT INTO bandeja_tandas (user_id, group_key, kind, post_ig_id, post_caption, etiqueta, notified_at) VALUES (?, 'post:PC9', 'post', '', '', '', datetime('now'))").run(uid);
    const tid = Number(t.lastInsertRowid);
    const ins = db.prepare(`INSERT INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, text, draft, clase, estado, falta_dato, edited, note)
      VALUES (?, ?, 'comment', ?, ?, ?, ?, ?, ?, 'normal', 'pendiente', '', 0, ?)`);
    ins.run(tid, uid, 'cp9a', 'cp9a', 'cp9a', 'ana.p', 'qué lindo el local', '¡Gracias por escribirnos! 🙌', '');
    ins.run(tid, uid, 'cp9b', 'cp9b', 'cp9b', 'luis.m', 'qué lindo el local', '¡Gracias por escribirnos! 🙌', 'This message is sent outside of allowed window.');
    const depsP = { suggestFn: () => async () => ({ reply: FRASE_COMPROMISO, needsHuman: false, reason: 'sin_api_key' }), apiKeyOf: () => '', formulaRe: G.REPLY_FORMULA_RE, notify: () => {}, fetchers: {} };
    const purga = await B.purgarBorradoresFormula(db, depsP, { onlyUser: uid });
    const itA = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND thread_key = 'cp9a'").get(uid);
    const itB = db.prepare("SELECT * FROM bandeja_items WHERE user_id = ? AND thread_key = 'cp9b'").get(uid);
    ok('C9 purga degradada: vacía la fórmula, marca «degradado» con su nota — y una nota previa (causa de error) NO se pisa',
      purga.vaciados === 2 && itA.draft === '' && itA.sin_borrador === 'degradado' && /sin_api_key/.test(itA.note || '') && itA.falta_dato === '' &&
      itB.draft === '' && itB.sin_borrador === 'degradado' && itB.note === 'This message is sent outside of allowed window.',
      JSON.stringify({ vaciados: purga.vaciados, a: itA && { sb: itA.sin_borrador, nota: (itA.note || '').slice(0, 40) }, b: itB && { sb: itB.sin_borrador, nota: (itB.note || '').slice(0, 40) } }));
  }
  global.fetch = fetchReal;

  // ---------------------------------------------------------------- D
  console.log('\nD · Boot real');
  const tmpBoot = fs.mkdtempSync(path.join(os.tmpdir(), 'oferta-cobertura-boot-'));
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
      ok('D2 /api/version = 20261105-v1516', ver.build === '20261105-v1516', JSON.stringify(ver.build));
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

  console.log(`\n== ${CONTROL ? 'CONTROL (base v1515)' : 'RELEASE v1516'}: ${pass} ok · ${fail} mal ==`);
  if (fails.length) { console.log('Fallos:'); for (const f of fails) console.log('  -', f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
