// LOTE HISTORIA-GEMELA-CONTENIDA + HISTORIA-ES-HISTORIA v1462 — suite propia.
// (Re-estampado declarado: el provisorio v1461/?v=1036 quedó inscripto por
// RECOMENDACION-UNICA en la línea 2079 de la cola; este lote toma v1462/?v=1037.)
// Dos órdenes del dueño (1/12 00:15 y 00:29) tras el papelón de la gemela 842:
//  (1) La historia compañera (gemela) salió ROTA: la portada 4:5 entró en
//      COVER al lienzo 9:16 (brand-card.py: scale=max) y se publicó con el
//      texto cortado a los bordes, el titular duplicado como fantasma sobre
//      el texto propio de la pieza, el velo oscuro (alpha 150) encima y el
//      medallón de la cara pegado abajo a la derecha. La gemela es el SHARE
//      de la pieza: entra ENTERA contenida (fit contain), sin recorte, sin
//      velo, sin titular dibujado y sin medallón — siempre (la guarda v330
//      no alcanzó: la portada cargada a mano no tiene fila en image_meta).
//  (2) La push de la historia 842 llegó COMO SI FUERA UN POSTEO («¡Tu
//      posteo ya salió!» + aterrizaje en el detalle del posteo). Una
//      historia publicada avisa como historia (ES «Tu historia ya salió
//      ✓» / EN «Your story is live ✓», aterriza en el Inicio/perfil), la
//      falla de historia tiene su propia copia, el email «ya salió» (del
//      posteo, con permalink) no sale para historias, y el cierre
//      («la que se había trabado») solo conecta fallas de la misma
//      familia (kind en el evento post_failed_push).
// Uso: NODE_PATH=~/workspace/posta/node_modules node test-lote-historia-gemela-contenida.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const STORIES = fs.readFileSync(path.join(ROOT, 'stories.js'), 'utf8');
const SCHED = fs.readFileSync(path.join(ROOT, 'scheduler.js'), 'utf8');
const PUSHJS = fs.readFileSync(path.join(ROOT, 'push.js'), 'utf8');
const BRAND = fs.readFileSync(path.join(ROOT, 'brand-card.py'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let okN = 0, malN = 0;
const ok = (cond, nombre, extra) => { if (cond) { okN++; console.log('  ok', nombre); } else { malN++; console.log('  MAL', nombre, extra !== undefined ? '→ ' + String(extra).slice(0, 240) : ''); } };
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('— A. Estáticos: sellos, censo de frentes ajenos, las dos reglas —');
ok(SRV.includes("const BUILD_ID = '20261105-v1462'"), 'A1 · BUILD_ID v1462 en server.js');
ok(APP.includes("const PZ_BUILD = '20261105-v1462'"), 'A2 · PZ_BUILD v1462 en paridad en app.js');
ok(IDX.includes('app.js?v=1037') && !IDX.includes('app.js?v=1034'), 'A3 · index ES apunta a app.js?v=1037');
ok(cnt(SRV, 'mejorPosteoSemanaDe') === 2 && cnt(SRV, 'hora_posteo') >= 8 && cnt(SRV, 'stampFounder') === 6, 'A4 · censo server.js de frentes ajenos intacto (mejorPosteo 2 · hora ≥8 · founder 6)', cnt(SRV, 'mejorPosteoSemanaDe') + '/' + cnt(SRV, 'hora_posteo') + '/' + cnt(SRV, 'stampFounder'));
ok(cnt(APP, 'todos los meses') === 4 && cnt(APP, 'próxima factura') === 0 && cnt(APP, 'pzCuraEnSesion') >= 3, 'A5 · censo app.js intacto (referidos recurrente 4/0 · cura en sesión presente)');
{
  const defs = new Set([...APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)/g)].map((m) => m[1]));
  ok(defs.size === 1834, 'A6 · funciones definidas en app.js: 1834 (las de v1460; el lote no toca definiciones)', defs.size);
}
ok(BRAND.includes("'--fit'") && BRAND.includes('fit=contain') && BRAND.includes('headline=skipped'), 'A7 · brand-card.py: modo contain con titular solo en margen o salteado');
ok(STORIES.includes("fit: isRepost ? 'contain' : undefined") && STORIES.includes('logoAbs: isRepost ? null'), 'A8 · stories.js: la gemela se renderiza contain y sin logo');
ok(STORIES.includes("headline: isRepost ? '' : content.headline"), 'A9 · stories.js: la gemela no dibuja titular sobre la pieza');
ok(SCHED.includes('Tu historia ya salió') && SCHED.includes('Your story is live'), 'A10 · scheduler: push de historia publicada ES/EN propias');
ok(SCHED.includes('La historia que se había trabado') && SCHED.includes('The story that got stuck'), 'A11 · scheduler: cierre de historia trabada ES/EN propio');
ok(SCHED.includes('!result.demo && !isStory'), 'A12 · scheduler: el email «ya salió» del posteo NO sale para historias');
ok(SCHED.includes("fKind !== 'story'") && SCHED.includes("fKind === 'story'"), 'A13 · scheduler: el cierre solo conecta fallas de la misma familia');
ok(PUSHJS.includes('Tu historia de hoy no salió') && PUSHJS.includes("Today's story didn't go out"), 'A14 · push.js: falla de historia con su copia ES/EN');
ok(PUSHJS.includes("kind: failKind") && PUSHJS.includes("media_type === 'story'"), 'A15 · push.js: la familia se resuelve por el media_type del posteo y queda en el evento');

console.log('\n— B. Render de la gemela: la pieza entra ENTERA (PIL real) —');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemela-'));
const mediaDir = path.join(tmp, 'media'); fs.mkdirSync(mediaDir);
const pyGen = `
from PIL import Image, ImageDraw
import sys
def cover(w, h, out):
    img = Image.new('RGB', (w, h), (122, 122, 122))
    d = ImageDraw.Draw(img)
    b = 24
    d.rectangle([0, 0, w - 1, b - 1], fill=(255, 0, 0))          # borde superior
    d.rectangle([0, h - b, w - 1, h - 1], fill=(0, 255, 0))      # borde inferior
    d.rectangle([0, 0, b - 1, h - 1], fill=(0, 0, 255))          # borde izquierdo
    d.rectangle([w - b, 0, w - 1, h - 1], fill=(255, 255, 0))    # borde derecho
    d.rectangle([w // 2 - 60, h // 2 - 60, w // 2 + 60, h // 2 + 60], fill=(240, 240, 240))
    img.save(out)
cover(1080, 1350, sys.argv[1])
cover(1080, 1080, sys.argv[2])
logo = Image.new('RGBA', (200, 200), (255, 0, 255, 255))
logo.save(sys.argv[3])
`;
fs.writeFileSync(path.join(tmp, 'gen.py'), pyGen);
const cover45 = path.join(mediaDir, 'cover45.png');
const cover11 = path.join(mediaDir, 'cover11.png');
const logoF = path.join(mediaDir, 'logo.png');
execFileSync('python3', [path.join(tmp, 'gen.py'), cover45, cover11, logoF]);

function freshStoryDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, image_path TEXT, caption TEXT DEFAULT '', hashtags TEXT DEFAULT '', scheduled_at TEXT, status TEXT DEFAULT 'draft', media_type TEXT DEFAULT 'image', tipo TEXT DEFAULT '', source TEXT DEFAULT '');
           CREATE TABLE profiles (user_id INTEGER, business_name TEXT DEFAULT '', category TEXT DEFAULT '', ig_username TEXT DEFAULT '');
           CREATE TABLE business_dna (user_id INTEGER, dna_json TEXT DEFAULT '');
           CREATE TABLE image_meta (media_path TEXT, avatar_protagonist INTEGER DEFAULT 0);
           CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, props TEXT DEFAULT '');`);
  return db;
}
const stories = require(path.join(ROOT, 'stories.js'));
function renderTwin(photoAbs) {
  const db = freshStoryDb();
  const out = stories.generateStory({
    db, uid: 77, type: 'repost',
    ctx: { postHeadline: 'Titular de prueba', postImageAbs: photoAbs },
    brand: { business: 'Test', bgHex: '#0A1E33', textHex: '#FFFFFF', logoAbs: logoF },
    mediaDir, scheduleAt: '2026-12-02 03:00:00',
  });
  return out;
}
const pyAssert = `
from PIL import Image
import sys, json
img = Image.open(sys.argv[1]).convert('RGB')
W, H = img.size
px = img.load()
def near(c, t, tol=12): return all(abs(c[i] - t[i]) <= tol for i in range(3))
# región de la foto: bounding box del gris (122,122,122)
minx, miny, maxx, maxy = W, H, -1, -1
for y in range(0, H, 4):
    for x in range(0, W, 4):
        if near(px[x, y], (122, 122, 122), 6):
            minx = min(minx, x); maxx = max(maxx, x); miny = min(miny, y); maxy = max(maxy, y)
res = {'size': [W, H], 'region': [minx - 24, miny - 24, maxx + 24, maxy + 24]}
cx, cy = (minx + maxx) // 2, (miny + maxy) // 2
res['centro_gris'] = near(px[cx, cy], (240, 240, 240), 8) or near(px[cx, cy], (122, 122, 122), 6)
res['borde_sup'] = near(px[cx, miny - 12], (255, 0, 0))
res['borde_inf'] = near(px[cx, maxy + 12], (0, 255, 0))
res['borde_izq'] = near(px[minx - 12, cy], (0, 0, 255))
res['borde_der'] = near(px[maxx + 12, cy], (255, 255, 0))
res['sin_magenta'] = True
for y in range(0, H, 6):
    for x in range(0, W, 6):
        if near(px[x, y], (255, 0, 255), 20): res['sin_magenta'] = False
res['esquina_bg'] = near(px[30, 30], (10, 30, 51))
res['margen_bg'] = near(px[W // 2, 60], (10, 30, 51)) if miny > 120 else near(px[W // 2, H - 60], (10, 30, 51))
print(json.dumps(res))
`;
fs.writeFileSync(path.join(tmp, 'assert.py'), pyAssert);
function assertRender(out, nombre, regionEsperada) {
  const file = path.join(mediaDir, path.basename(out.path));
  const res = JSON.parse(execFileSync('python3', [path.join(tmp, 'assert.py'), file]).toString());
  ok(res.size[0] === 1080 && res.size[1] === 1920, nombre + ': sale 1080×1920');
  ok(res.borde_sup && res.borde_inf && res.borde_izq && res.borde_der, nombre + ': los CUATRO bordes de la pieza están (nada recortado)', JSON.stringify(res));
  ok(res.centro_gris, nombre + ': la foto se ve a brillo pleno (sin velo oscuro)');
  ok(res.sin_magenta, nombre + ': sin medallón/logo pegado en ninguna parte');
  ok(res.esquina_bg && res.margen_bg, nombre + ': los márgenes son el fondo de marca limpio, sin texto dibujado');
  ok(Math.abs(res.region[1] - regionEsperada[0]) <= 10 && Math.abs(res.region[3] - regionEsperada[1]) <= 10, nombre + ': la pieza va contenida y centrada (región ' + res.region[1] + '–' + res.region[3] + ')');
  return file;
}
let twin45, twin11;
try {
  twin45 = renderTwin(cover45);
  ok(twin45 && twin45.medallion === false, 'B1 · generateStory gemela 4:5: creada y sin medallón');
  assertRender(twin45, 'B2 · gemela 4:5 (1080×1350)', [285, 1635]);
} catch (e) { ok(false, 'B1/B2 · gemela 4:5 renderiza', e.message); }
try {
  twin11 = renderTwin(cover11);
  ok(twin11 && twin11.medallion === false, 'B3 · generateStory gemela 1:1: creada y sin medallón');
  assertRender(twin11, 'B4 · gemela 1:1 (1080×1080)', [420, 1500]);
} catch (e) { ok(false, 'B3/B4 · gemela 1:1 renderiza', e.message); }
try {
  // Regresión: una historia común (question, sin foto de posteo) sigue saliendo.
  const db = freshStoryDb();
  const q = stories.generateStory({ db, uid: 78, type: 'question', ctx: { question: '¿Qué te gustaría ver por acá?' }, brand: { business: 'Test', bgHex: '#0A1E33', textHex: '#FFFFFF', logoAbs: logoF }, mediaDir, scheduleAt: '2026-12-02 13:00:00' });
  const sz = JSON.parse(execFileSync('python3', ['-c', 'from PIL import Image;import sys,json;print(json.dumps(list(Image.open(sys.argv[1]).size)))', path.join(mediaDir, path.basename(q.path))]).toString());
  ok(sz[0] === 1080 && sz[1] === 1920, 'B5 · regresión: la historia común (question) sigue saliendo 1080×1920');
} catch (e) { ok(false, 'B5 · regresión historia común', e.message); }

console.log('\n— C. Push de FALLA: historia y posteo nunca se cruzan (push.js real) —');
function freshPushDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, notify_letter INTEGER DEFAULT 1, notify_failed INTEGER DEFAULT 1, lang TEXT DEFAULT 'es');
           CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, session_id TEXT DEFAULT '', name TEXT NOT NULL, props TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')));
           CREATE TABLE push_subscriptions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, endpoint TEXT, keys_json TEXT, transport TEXT DEFAULT 'webpush');
           CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER, media_type TEXT DEFAULT 'image');`);
  return db;
}
(async () => {
  const push = require(path.join(ROOT, 'push.js'));
  {
    const db = freshPushDb();
    db.prepare("INSERT INTO users (id, lang) VALUES (1, 'es'), (2, 'es'), (3, 'en')").run();
    db.prepare("INSERT INTO posts (id, user_id, media_type) VALUES (501, 1, 'story'), (502, 2, 'image'), (503, 3, 'story')").run();
    const sent = [];
    const spy = async (uid, payload) => { sent.push({ uid, payload }); return { ok: true, sent: 1 }; };
    await push.notifyPostFailed(1, { db, sendFn: spy, postId: 501 });
    const s = sent.find((x) => x.uid === 1);
    ok(s && s.payload.title === 'Tu historia de hoy no salió', 'C1 · falla de historia ES: título de historia', s && s.payload.title);
    ok(s && s.payload.body === 'Ya lo estamos resolviendo. Te aviso apenas esté publicada.', 'C2 · falla de historia ES: cuerpo en femenino, sin tecnicismos', s && s.payload.body);
    ok(s && s.payload.url === '/#/app/inicio', 'C3 · falla de historia: aterriza en el Inicio, no en el posteo', s && s.payload.url);
    const ev = db.prepare("SELECT props FROM events WHERE name = 'post_failed_push' AND user_id = 1").get();
    ok(ev && JSON.parse(ev.props).kind === 'story', 'C4 · el evento de la falla guarda kind=story (el cierre lo lee)');
    await push.notifyPostFailed(2, { db, sendFn: spy, postId: 502 });
    const p = sent.find((x) => x.uid === 2);
    ok(p && p.payload.title === 'Tu posteo de hoy no salió' && p.payload.url === '/#/app/post/502', 'C5 · falla de posteo ES: copia y aterrizaje de posteo intactos', p && (p.payload.title + ' ' + p.payload.url));
    const ev2 = db.prepare("SELECT props FROM events WHERE name = 'post_failed_push' AND user_id = 2").get();
    ok(ev2 && JSON.parse(ev2.props).kind === 'post', 'C6 · el evento de la falla de posteo guarda kind=post');
    await push.notifyPostFailed(3, { db, sendFn: spy, postId: 503 });
    const e3 = sent.find((x) => x.uid === 3);
    ok(e3 && e3.payload.title === "Today's story didn't go out" && e3.payload.body === "We're already on it. I'll let you know as soon as it's published." && e3.payload.url === '/#/app/inicio', 'C7 · falla de historia EN: copia inglesa de historia y aterrizaje en Inicio', e3 && e3.payload.title);
    ok(s && !/posteo/i.test(s.payload.title + s.payload.body) && p && !/historia/i.test(p.payload.title + p.payload.body), 'C8 · los dos textos de falla NUNCA se cruzan');
  }

  console.log('\n— D. Push de PUBLICADO: la historia avisa como historia (scheduler real, IG/push/email stub) —');
  const schedMedia = fs.mkdtempSync(path.join(os.tmpdir(), 'gemela-sched-'));
  for (const f of ['a.jpg', 'b.jpg', 'c.jpg']) fs.writeFileSync(path.join(schedMedia, f), 'x');
  process.env.MEDIA_DIR = schedMedia;
  const igPath = require.resolve(path.join(ROOT, 'instagram.js'));
  require.cache[igPath] = { id: igPath, filename: igPath, loaded: true, exports: {
    publishPost: async () => ({ success: true, demo: false, permalink: 'https://instagram.com/p/x', mediaId: 'm-post' }),
    publishVideo: async () => ({ success: true, demo: false, permalink: 'https://instagram.com/reel/x', mediaId: 'm-video' }),
    publishStory: async () => ({ success: true, demo: false, permalink: '', mediaId: 'm-story' }),
    publishCarousel: async () => ({ success: true, demo: false, permalink: 'https://instagram.com/p/x', mediaId: 'm-car' }),
  } };
  global.fetch = async () => ({ ok: true, status: 200, headers: { get: () => 'image/jpeg' }, body: null });
  const pushCalls = [];
  const pushPath = require.resolve(path.join(ROOT, 'push.js'));
  require.cache[pushPath] = { id: pushPath, filename: pushPath, loaded: true, exports: {
    sendPush: async (uid, payload) => { pushCalls.push({ uid, payload }); return { ok: true, sent: 1 }; },
    notifyPostFailed: async () => ({ ok: false }),
  } };
  const emailCalls = [];
  const emailPath = require.resolve(path.join(ROOT, 'email.js'));
  require.cache[emailPath] = { id: emailPath, filename: emailPath, loaded: true, exports: {
    publishedEmail: async (...a) => { emailCalls.push(a); },
    sendEmail: async () => ({ ok: false }),
  } };
  const guard = require(path.join(ROOT, 'publish-guard'));
  const scheduler = require(path.join(ROOT, 'scheduler.js'));
  function freshSchedDb() {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, plan_status TEXT DEFAULT 'active', trial_ends_at TEXT, trial_extended_until TEXT, created_at TEXT DEFAULT '2026-10-01 00:00:00', first_post_at TEXT, trial_pause_notified INTEGER DEFAULT 0, email TEXT DEFAULT 'u@test.dev', name TEXT DEFAULT 'Test', lang TEXT DEFAULT 'es', email_opt_out INTEGER DEFAULT 0, publishing_stopped INTEGER DEFAULT 0, referral_code TEXT DEFAULT '', referred_by TEXT DEFAULT '');
      CREATE TABLE settings (user_id INTEGER PRIMARY KEY, demo_mode INTEGER DEFAULT 0, image_base_url TEXT DEFAULT '', ig_user_id TEXT DEFAULT 'ig1', ig_access_token TEXT DEFAULT 'tok', ig_token_warning INTEGER DEFAULT 0);
      CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, image_path TEXT, caption TEXT DEFAULT 'Medialunas recién horneadas, como cada mañana. Pasá por el local y llevate las tuyas.', hashtags TEXT DEFAULT '', scheduled_at TEXT, status TEXT DEFAULT 'draft', approval TEXT DEFAULT 'approved', notified INTEGER DEFAULT 0, notify_at TEXT, media_type TEXT DEFAULT 'image', carousel_paths TEXT DEFAULT '', needs_review INTEGER DEFAULT 0, source TEXT DEFAULT '', error TEXT DEFAULT '', ig_permalink TEXT DEFAULT '', ig_media_id TEXT DEFAULT '', published_at TEXT, created_at TEXT DEFAULT '2026-10-20 00:00:00', win_celebrated INTEGER DEFAULT 0, user_stopped INTEGER DEFAULT 0);
      CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, session_id TEXT DEFAULT '', name TEXT NOT NULL, props TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, role TEXT, text TEXT);
      CREATE TABLE post_signals (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, post_id INTEGER, hashtags TEXT, scheduled_for TEXT, rubro TEXT, client_signal TEXT, week_key TEXT, auto_signal INTEGER);
      CREATE TABLE profiles (user_id INTEGER, category TEXT DEFAULT '');
      CREATE TABLE funnel_events (user_id INTEGER, event TEXT);
    `);
    guard.ensureSchema(db);
    return db;
  }
  function mkUser(db, id, lang) {
    db.prepare('INSERT INTO users (id, lang) VALUES (?, ?)').run(id, lang || 'es');
    db.prepare('INSERT INTO settings (user_id, demo_mode) VALUES (?, 0)').run(id);
  }
  function mkPost(db, uid, over = {}) {
    const r = db.prepare(`INSERT INTO posts (user_id, image_path, scheduled_at, status, approval, media_type, source)
      VALUES (?, ?, ?, 'scheduled', ?, ?, '')`).run(uid, over.img || '/media/a.jpg', over.at || '2026-12-01 22:00:00', over.approval || 'approved', over.mt || 'image');
    return db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(r.lastInsertRowid));
  }
  function mkPublished(db, uid) {
    const p = mkPost(db, uid, { img: '/media/prev.jpg' });
    db.prepare(`UPDATE posts SET status='published', published_at=datetime('now'), ig_permalink='https://instagram.com/p/prev' WHERE id = ?`).run(p.id);
  }
  const hist = () => pushCalls.filter((c) => /historia|story|trabada|stuck/i.test((c.payload.title || '') + ' ' + (c.payload.body || '')));
  const posteo = () => pushCalls.filter((c) => /posteo|post is/i.test(c.payload.title || ''));

  { // D1: historia publicada (no es el primer contenido) → push de historia, sin email
    const db = freshSchedDb(); mkUser(db, 1, 'es'); mkPublished(db, 1);
    const st = mkPost(db, 1, { mt: 'story', img: '/media/a.jpg' });
    pushCalls.length = 0; emailCalls.length = 0;
    const r = await scheduler.publishSinglePost(db, st);
    ok(r && r.ok === true, 'D1 · la historia publica ok');
    const h = hist();
    ok(h.length === 1 && h[0].payload.title === 'Tu historia ya salió \u2713', 'D2 · historia ES: título «Tu historia ya salió ✓»', JSON.stringify(pushCalls.map((c) => c.payload.title)));
    ok(h.length === 1 && h[0].payload.body === 'Posty la publicó en tu Instagram.' && h[0].payload.url === '/#/app/inicio', 'D3 · historia ES: cuerpo y aterrizaje en el Inicio');
    ok(posteo().length === 0, 'D4 · historia publicada: NINGUNA push de posteo');
    ok(emailCalls.length === 0, 'D5 · historia publicada: el email «ya salió» del posteo NO sale');
  }
  { // D2: posteo automático → push de posteo intacta + email sí
    const db = freshSchedDb(); mkUser(db, 2, 'es'); mkPublished(db, 2);
    const p = mkPost(db, 2, { mt: 'image', img: '/media/b.jpg', approval: 'pending' });
    pushCalls.length = 0; emailCalls.length = 0;
    const r = await scheduler.publishSinglePost(db, p);
    ok(r && r.ok === true, 'D6 · el posteo automático publica ok');
    const pp = posteo();
    ok(pp.length === 1 && pp[0].payload.title === '\u00A1Tu posteo ya salió! \uD83D\uDCF2' && pp[0].payload.url === '/#/app/post/' + p.id, 'D7 · posteo: push de posteo intacta con su aterrizaje', JSON.stringify(pushCalls.map((c) => c.payload.title + ' ' + c.payload.url)));
    ok(hist().length === 0, 'D8 · posteo publicado: NINGUNA push de historia');
    ok(emailCalls.length === 1, 'D9 · posteo automático: el email «ya salió» sigue saliendo');
  }
  { // D3: cierre de historia — la falla fue de historia → texto de historia trabada
    const db = freshSchedDb(); mkUser(db, 3, 'es'); mkPublished(db, 3);
    db.prepare("INSERT INTO events (user_id, name, props) VALUES (3, 'post_failed_push', ?)").run(JSON.stringify({ kind: 'story', post_id: 900 }));
    const st = mkPost(db, 3, { mt: 'story', img: '/media/c.jpg' });
    pushCalls.length = 0; emailCalls.length = 0;
    await scheduler.publishSinglePost(db, st);
    const h = hist();
    ok(h.length === 1 && h[0].payload.title === 'Ya salió \u2713' && h[0].payload.body === 'La historia que se había trabado ya está publicada en tu Instagram.' && h[0].payload.url === '/#/app/inicio', 'D10 · cierre de historia: «la historia que se había trabado», familia historia', JSON.stringify(pushCalls.map((c) => c.payload)));
  }
  { // D4: cierre cruzado — la falla fue de HISTORIA pero publica un POSTEO → texto normal de posteo
    const db = freshSchedDb(); mkUser(db, 4, 'es'); mkPublished(db, 4);
    db.prepare("INSERT INTO events (user_id, name, props) VALUES (4, 'post_failed_push', ?)").run(JSON.stringify({ kind: 'story', post_id: 901 }));
    const p = mkPost(db, 4, { mt: 'image', img: '/media/b.jpg' });
    pushCalls.length = 0; emailCalls.length = 0;
    await scheduler.publishSinglePost(db, p);
    const pp = posteo();
    ok(pp.length === 1 && pp[0].payload.title === '\u00A1Tu posteo ya salió! \uD83D\uDCF2', 'D11 · cierre cruzado: el posteo NO hereda el cierre de la historia', JSON.stringify(pushCalls.map((c) => c.payload.title)));
  }
  { // D5: historia EN → copia inglesa
    const db = freshSchedDb(); mkUser(db, 5, 'en'); mkPublished(db, 5);
    const st = mkPost(db, 5, { mt: 'story', img: '/media/a.jpg' });
    pushCalls.length = 0; emailCalls.length = 0;
    await scheduler.publishSinglePost(db, st);
    const h = hist();
    ok(h.length === 1 && h[0].payload.title === 'Your story is live \u2713' && h[0].payload.body === 'Posty published it on your Instagram.' && h[0].payload.url === '/#/app/inicio', 'D12 · historia EN: «Your story is live ✓» y aterrizaje en Inicio', JSON.stringify(pushCalls.map((c) => c.payload)));
  }

  console.log(`\n=== HISTORIA-GEMELA-CONTENIDA v1462: ${okN} ok · ${malN} MAL ===`);
  process.exit(malN ? 1 : 0);
})().catch((e) => { console.error('suite error:', e); process.exit(2); });
