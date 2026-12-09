'use strict';

// =====================================================================
// LOTE CONTROL-STORIES v1544 — la vista Historias y el interruptor
// =====================================================================
// Pedido del dueño (2026-12-09): «poder controlar las stories que
// salen desde el producto». El lote:
//   · posts suma story_kind / story_origin / story_meta (db.js) y
//     generateStory registra la identidad de cada historia que crea;
//     createTwinStory declara origen 'twin', dailyStories 'auto' y
//     generateWeekExtras 'week' (con su foto fuente en la meta).
//   · GET /api/posts?media_type=story: la vista lista SOLO historias.
//   · POST /api/posts/:id/story-text: editar el texto SOBRE la misma
//     fila (re-render con la misma foto; la gemela solo cambia el
//     gancho del caption — su imagen no se toca).
//   · POST /api/posts/:id/story-schedule: cambiar la hora por el
//     carril de las historias (la vía PATCH genérica trae las reglas
//     del feed: reubica por día ocupado y frena por caption
//     duplicado contra el posteo fuente).
//   · settings.stories_auto + GET/POST /api/settings/stories-auto:
//     con el interruptor apagado, dailyStories y generateWeekExtras
//     no generan historias; las manuales no se bloquean.
//   · app.js: conmutador Semana/Historias + tarjetas con acciones;
//     chunk-ajustes: la fila del interruptor con el cupo del plan.
// Uso: node test-lote-control-stories.js   (desde la raíz del árbol)

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

let ok = 0, mal = 0;
function t(nombre, cond, extra) {
  if (cond) { ok++; console.log('  ok  ' + nombre); }
  else { mal++; console.log('  MAL ' + nombre + (extra ? ' — ' + extra : '')); }
}
function seccion(s) { console.log('\n== ' + s + ' =='); }
const ROOT = __dirname;
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };
const TZ = 'America/Argentina/Buenos_Aires';
const WK = '2026-12-14';

// ---------------------------------------------------------------------
// Modos hijos: CS_SEED=main siembra; CS_SEED=daily ejercita
// dailyStories contra la DB sembrada; CS_SEED=extras ejercita
// generateWeekExtras. Todos corren con el DATA_DIR de la corrida.
// ---------------------------------------------------------------------
if (process.env.CS_SEED === 'main') {
  const bcrypt = require('bcryptjs');
  const db = require('./db');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const ins = (sql, ...p) => db.prepare(sql).run(...p);
  const cuenta = (id, email, ig, negocio, cat) => {
    ins(`INSERT INTO users (id, email, password_hash, plan, plan_status, autopilot_enabled, lang) VALUES (?, ?, ?, 'posty', 'active', 1, 'es')`, id, email, hash);
    ins(`INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES (?, ?, ?, ?)`, id, negocio, ig, cat);
    ins(`INSERT INTO settings (user_id, timezone, ig_user_id) VALUES (?, ?, ?)`, id, TZ, 'ig' + id);
  };
  cuenta(21, 'dueno@suite.app', 'cafe.suite', 'Café Suite', 'Cafeteria');
  cuenta(22, 'extras@suite.app', 'pana.suite', 'Panadería Suite', 'Panaderia');
  cuenta(24, 'diario@suite.app', 'diario.suite', 'Diario Suite', 'Cafeteria'); // control PRENDIDO del hijo daily (sin historias previas)
  // Posteo de feed publicado del 21 (elegibilidad de dailyStories).
  ins(`INSERT INTO posts (id, user_id, status, media_type, image_path, caption, published_at) VALUES (2101, 21, 'published', 'image', '/media/feed-21.jpg', 'El café de la casa, recién hecho', datetime('now'))`);
  ins(`INSERT INTO posts (id, user_id, status, media_type, image_path, caption, published_at) VALUES (2401, 24, 'published', 'image', '/media/feed-21.jpg', 'Posteo del control diario', datetime('now'))`);
  // Feed del 22 para las extras + cupos de reels ya cubiertos (2 videos
  // con week_key) y 6 de 7 historias ya presentes: la corrida crea 1.
  ins(`INSERT INTO posts (id, user_id, status, media_type, image_path, caption, week_key) VALUES (2201, 22, 'draft', 'image', '/media/feed-22.jpg', 'Pan dulce de la casa', ?)`, WK);
  for (let i = 0; i < 2; i++) {
    ins(`INSERT INTO posts (user_id, status, media_type, image_path, caption, week_key) VALUES (22, 'published', 'video', '/media/feed-22.jpg', 'reel de la semana', ?)`, WK);
  }
  for (let i = 0; i < 6; i++) {
    ins(`INSERT INTO posts (user_id, status, media_type, image_path, caption, week_key) VALUES (22, 'draft', 'story', '/media/feed-22.jpg', 'historia previa de la semana', ?)`, WK);
  }
  try {
    const mediaDir = path.join(process.env.DATA_DIR, 'media');
    fs.mkdirSync(mediaDir, { recursive: true });
    for (const f of ['feed-21.jpg', 'feed-22.jpg']) {
      execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1350:duration=1:rate=1', '-frames:v', '1', path.join(mediaDir, f)], { stdio: 'ignore' });
    }
  } catch (e) { console.log('[seed] media:', e.message); }
  console.log('[seed] cuentas 21/22 sembradas');
  process.exit(0);
}

if (process.env.CS_SEED === 'daily') {
  (async () => {
    const db = require('./db');
    const S = require('./stories');
    const mediaDir = path.join(process.env.DATA_DIR, 'media');
    const deps = {
      mediaDir,
      getBrand: () => ({ business: 'Negocio Suite', bgHex: '#274156', textHex: '#FFFFFF', logoAbs: null }),
      getCtx: () => ({ pollA: 'Té', pollB: 'Café', lang: 'es', question: '¿Qué sumamos al menú?' }),
    };
    const cuentaStories = (uid) => db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND media_type = 'story'`).get(uid).n;
    const setAuto = (uid, v) => db.prepare('UPDATE settings SET stories_auto = ? WHERE user_id = ?').run(v, uid);
    setAuto(21, 0); // el 21 arranca APAGADO; el 22 queda prendido (default)
    const r1 = await S.dailyStories(db, deps);
    const u21a = cuentaStories(21);
    const u24a = cuentaStories(24);
    const u24auto = db.prepare(`SELECT COUNT(*) AS n FROM posts WHERE user_id = 24 AND media_type = 'story' AND story_origin = 'auto'`).get().n;
    setAuto(21, 1);
    const r2 = await S.dailyStories(db, deps);
    const u21b = cuentaStories(21);
    const fila21 = db.prepare(`SELECT story_kind, story_origin FROM posts WHERE user_id = 21 AND media_type = 'story' ORDER BY id DESC LIMIT 1`).get();
    console.log('CSDAILY ' + JSON.stringify({
      gen1: r1.generated, u21a, u24a, u24auto,
      gen2: r2.generated, u21b, kind21: (fila21 || {}).story_kind || '', origen21: (fila21 || {}).story_origin || '',
    }));
    process.exit(0);
  })().catch((e) => { console.log('CSDAILY ERROR ' + e.message); process.exit(1); });
}

if (process.env.CS_SEED === 'extras') {
  (async () => {
    const db = require('./db');
    const SR = require('./story-reel');
    const mediaDir = path.join(process.env.DATA_DIR, 'media');
    const feed = db.prepare(`SELECT * FROM posts WHERE id = 2201`).get();
    const setAuto = (v) => db.prepare('UPDATE settings SET stories_auto = ? WHERE user_id = 22').run(v);
    setAuto(0);
    const r1 = await SR.generateWeekExtras({ db, uid: 22, weekKey: WK, tag: 'suite', mediaDir, feedDrafts: [feed], needsReview: false });
    setAuto(1);
    const r2 = await SR.generateWeekExtras({ db, uid: 22, weekKey: WK, tag: 'suite', mediaDir, feedDrafts: [feed], needsReview: false });
    const fila = db.prepare(`SELECT story_kind, story_origin, story_meta FROM posts WHERE user_id = 22 AND media_type = 'story' AND story_origin = 'week' ORDER BY id DESC LIMIT 1`).get();
    console.log('CSEXTRAS ' + JSON.stringify({
      s1: r1.stories, s2: r2.stories,
      kind: (fila || {}).story_kind || '', origen: (fila || {}).story_origin || '',
      meta: (fila || {}).story_meta || '',
    }));
    process.exit(0);
  })().catch((e) => { console.log('CSEXTRAS ERROR ' + e.message); process.exit(1); });
}

function buscarPuertos(n) {
  const usados = new Set();
  try {
    const out = execFileSync('ss', ['-ltn'], { encoding: 'utf8' });
    for (const m of out.matchAll(/:(\d+)\s/g)) usados.add(Number(m[1]));
  } catch (e) {}
  const libres = [];
  for (let p = 18961; p < 19060 && libres.length < n; p++) if (!usados.has(p)) libres.push(p);
  return libres;
}

const __main = async () => {
  // -------------------------------------------------------------------
  seccion('A · estática: sellos, columnas, endpoints y funciones');
  const SRV = read('server.js');
  const APP = read('public/app.js');
  const IDX = read('public/index.html');
  const IDXEN = read('public/en/index.html');
  const DBJ = read('db.js');
  const STO = read('stories.js');
  const SRL = read('story-reel.js');
  const CHK = read('public/chunk-ajustes.js');

  t('A1 sellos v1544 (BUILD + PZ_BUILD + app.js?v=1103 ×2)', SRV.includes("const BUILD_ID = '20261105-v1544';")
    && APP.includes("const PZ_BUILD = '20261105-v1544';")
    && (IDX.match(/app\.js\?v=1103/g) || []).length === 2);
  t('A2 styles?v=20261490 intacto en ambos index', IDX.includes('styles.css?v=20261490') && IDXEN.includes('styles.css?v=20261490'));
  t('A3 db.js: las 4 columnas del lote (stories_auto + story_kind/origin/meta)',
    DBJ.includes('ALTER TABLE settings ADD COLUMN stories_auto INTEGER DEFAULT 1')
    && DBJ.includes('ALTER TABLE posts ADD COLUMN story_kind')
    && DBJ.includes('ALTER TABLE posts ADD COLUMN story_origin')
    && DBJ.includes('ALTER TABLE posts ADD COLUMN story_meta'));
  t('A4 stories.js: generateStory registra identidad y dailyStories gatea por stories_auto',
    STO.includes('story_kind, story_origin, story_meta') && STO.includes('COALESCE(s.stories_auto, 1) != 0')
    && STO.includes("origin: 'auto'") && STO.includes("origin: 'twin'") && STO.includes("origin = 'manual'"));
  t('A5 story-reel.js: generateWeekExtras respeta el interruptor y declara origen week',
    SRL.includes('stories_auto') && SRL.includes("story_origin = 'week'") && SRL.includes("story_kind = 'repost'"));
  t('A6 server.js: filtro de la vista + story-text + story-schedule + stories-auto',
    SRV.includes("req.query.media_type") && SRV.includes("'/api/posts/:id/story-text'")
    && SRV.includes("'/api/posts/:id/story-schedule'") && SRV.includes("'/api/settings/stories-auto'")
    && SRV.includes('function storiesAutoEnabled'));
  // Funciones auditadas: todo handler que el HTML nuevo invoca existe.
  const handlers = ['pzSetStoriesView', 'pzStoryEditOpen', 'pzStoryHourOpen', 'pzStoryPublishNow', 'pzStorySkip', 'pzStorySheetClose', 'pzStoriesViewRender', 'pzStoriesToggleHTML', 'pzStoryCardHTML'];
  const faltan = handlers.filter((h) => !new RegExp('function ' + h + '\\b').test(APP));
  t('A7 funciones auditadas: ' + (handlers.length - faltan.length) + '/' + handlers.length + ' handlers de la vista definidos en app.js',
    faltan.length === 0, faltan.join(','));
  t('A8 chunk-ajustes: fila del interruptor + bind contra /api/settings/stories-auto',
    CHK.includes('btnStoriesAutoToggle') && CHK.includes("api.get('/api/settings/stories-auto')")
    && CHK.includes("api.post('/api/settings/stories-auto'") && CHK.includes('Historias automáticas') && CHK.includes('Automatic stories'));
  t('A9 paridad ES/EN en la vista (Semana/Historias · Editar texto · Saltear)',
    APP.includes("'Historias'") && APP.includes("'Stories'") && APP.includes('Editar texto') && APP.includes('Edit text')
    && APP.includes('Saltear') && APP.includes('Cambiar hora') && APP.includes('Change time'));

  // -------------------------------------------------------------------
  seccion('B · hijos: dailyStories y generateWeekExtras contra la DB');
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-cs-'));
  const envBase = { ...process.env, DATA_DIR: DATA, OPENAI_API_KEY: '' };
  execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, CS_SEED: 'main' }, stdio: 'pipe' });

  const outDaily = execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, CS_SEED: 'daily' }, stdio: 'pipe', timeout: 280000 }).toString();
  const dj = JSON.parse((outDaily.match(/CSDAILY (\{.*\})/) || [])[1] || '{}');
  t('B1 con el interruptor APAGADO dailyStories no genera para el 21 (sí para el 24, control prendido)',
    dj.u21a === 0 && dj.u24a >= 1, JSON.stringify(dj));
  t('B2 TODAS las diarias del control nacen con origen auto', dj.u24a > 0 && dj.u24auto === dj.u24a, JSON.stringify(dj));
  t('B3 al prender el interruptor, el 21 recibe su historia (origen auto, tipo declarado)',
    dj.u21b >= 1 && dj.origen21 === 'auto' && !!dj.kind21, JSON.stringify(dj));

  const outExtras = execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, CS_SEED: 'extras' }, stdio: 'pipe', timeout: 280000 }).toString();
  const ej = JSON.parse((outExtras.match(/CSEXTRAS (\{.*\})/) || [])[1] || '{}');
  t('B4 con el interruptor APAGADO generateWeekExtras crea 0 historias (los reels no cuentan)',
    ej.s1 === 0, JSON.stringify(ej));
  t('B5 prendido: crea la historia que falta con origen week, kind repost y la foto fuente en la meta',
    ej.s2 >= 1 && ej.origen === 'week' && ej.kind === 'repost' && ej.meta.includes('feed-22.jpg'), JSON.stringify(ej));

  // -------------------------------------------------------------------
  seccion('C · boot real + HTTP: la vista y sus acciones');
  const [PORT] = buscarPuertos(1);
  const srv = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...envBase, PORT: String(PORT), ADMIN_TOKEN: 'suite-cs' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const BASE = `http://127.0.0.1:${PORT}`;
  try {
    let vivo = false;
    for (let i = 0; i < 120 && !vivo; i++) {
      try { const r = await fetch(`${BASE}/api/version`); vivo = r.ok; } catch (e) {}
      if (!vivo) await new Promise((r) => setTimeout(r, 500));
    }
    t('C0 el servidor bootea y responde /api/version', vivo, srvLog.slice(-400));
    const login = async (email) => {
      const rr = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'suite-pass' }),
      });
      return (rr.headers.get('set-cookie') || '').split(';')[0];
    };
    const api = async (cookie, method, p, body) => {
      const rr = await fetch(BASE + p, {
        method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let j = null; try { j = await rr.json(); } catch (e) {}
      return { status: rr.status, j };
    };
    const ck = await login('dueno@suite.app');
    t('C1 login del dueño de la suite', !!ck);

    const g0 = await api(ck, 'GET', '/api/settings/stories-auto');
    t('C2 GET stories-auto: prendido por default y cupo del plan (7)',
      g0.j && g0.j.enabled === true && g0.j.per_week === 7, JSON.stringify(g0.j));
    const pOff = await api(ck, 'POST', '/api/settings/stories-auto', { enabled: false });
    const g1 = await api(ck, 'GET', '/api/settings/stories-auto');
    t('C3 POST stories-auto apaga y el GET lo confirma', pOff.j && pOff.j.enabled === false && g1.j && g1.j.enabled === false);
    await api(ck, 'POST', '/api/settings/stories-auto', { enabled: true });

    const gen = await api(ck, 'POST', '/api/story-generate', { type: 'question', question: '¿Qué te gustaría ver por acá?' });
    t('C4 /api/story-generate crea la historia manual', gen.status === 200 && gen.j && !!gen.j.id, JSON.stringify(gen.j));
    const sid = gen.j && gen.j.id;

    const lista1 = await api(ck, 'GET', '/api/posts?media_type=story');
    const filas1 = Array.isArray(lista1.j) ? lista1.j : [];
    const mia = filas1.find((f) => f.id === sid);
    t('C5 la vista lista SOLO historias: la manual está, el posteo de feed no',
      !!mia && filas1.every((f) => f.media_type === 'story') && !filas1.some((f) => f.id === 2101),
      'filas=' + filas1.length);
    t('C6 la historia manual declara kind question y origen manual',
      !!mia && mia.story_kind === 'question' && mia.story_origin === 'manual' && mia.status === 'draft',
      JSON.stringify(mia && { k: mia.story_kind, o: mia.story_origin, s: mia.status }));
    const imgAntes = mia && mia.image_path;

    const ed = await api(ck, 'POST', `/api/posts/${sid}/story-text`, { headline: 'Titular editado por la suite', sub: 'Segunda línea de la suite' });
    const lista2 = await api(ck, 'GET', '/api/posts?media_type=story');
    const filas2 = Array.isArray(lista2.j) ? lista2.j : [];
    const mia2 = filas2.find((f) => f.id === sid);
    let metaSub = '';
    try { metaSub = (JSON.parse((mia2 || {}).story_meta || '{}') || {}).sub || ''; } catch (e) {}
    t('C7 editar el texto re-renderiza la MISMA fila (sin duplicar): caption nuevo, imagen nueva, sub en la meta',
      ed.j && ed.j.ok === true && ed.j.rerender === true && !!mia2
      && mia2.caption === 'Titular editado por la suite' && mia2.image_path !== imgAntes
      && filas2.length === filas1.length && metaSub === 'Segunda línea de la suite',
      JSON.stringify(ed.j));

    const hs = await api(ck, 'POST', `/api/posts/${sid}/story-schedule`, { scheduled_at: '2026-12-20 13:00:00' });
    const lista3 = await api(ck, 'GET', '/api/posts?media_type=story');
    const mia3 = (Array.isArray(lista3.j) ? lista3.j : []).find((f) => f.id === sid);
    t('C8 cambiar la hora programa la historia a la hora pedida (sin reubicarla)',
      hs.j && hs.j.ok === true && !!mia3 && mia3.status === 'scheduled' && String(mia3.scheduled_at).startsWith('2026-12-20 13:00'),
      JSON.stringify(hs.j) + ' / ' + JSON.stringify(mia3 && mia3.scheduled_at));

    const gen2 = await api(ck, 'POST', '/api/story-generate', { type: 'poll', pollA: 'Té', pollB: 'Café' });
    const sid2 = gen2.j && gen2.j.id;
    const canc = await api(ck, 'PATCH', `/api/posts/${sid2}`, { action: 'cancel' });
    const lista4 = await api(ck, 'GET', '/api/posts?media_type=story');
    const filas4 = Array.isArray(lista4.j) ? lista4.j : [];
    t('C9 saltear una historia no afecta a las demás (la otra sigue programada)',
      !!sid2 && canc.j && canc.j.ok === true && !filas4.some((f) => f.id === sid2)
      && filas4.some((f) => f.id === sid && f.status === 'scheduled'),
      'filas=' + filas4.length);

    const guarda = await api(ck, 'POST', '/api/posts/2101/story-text', { headline: 'No va' });
    t('C10 /story-text sobre un posteo de feed se rechaza (no_es_historia)',
      guarda.status === 400 && guarda.j && guarda.j.error === 'no_es_historia', JSON.stringify(guarda.j));

    const general = await api(ck, 'GET', '/api/posts');
    t('C11 regresión: GET /api/posts sin filtro sigue trayendo el feed (el filtro es opt-in)',
      Array.isArray(general.j) && general.j.some((f) => f.id === 2101));
  } finally {
    try { srv.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 600));
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
  }

  console.log(`\nTOTAL: ${ok} ok · ${mal} MAL`);
  process.exit(mal ? 1 : 0);
};
// El cuerpo principal corre SOLO sin CS_SEED: los hijos (siembra,
// daily, extras) ya resolvieron su modo arriba y salieron.
if (!process.env.CS_SEED) __main().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
