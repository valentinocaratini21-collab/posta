'use strict';

// =====================================================================
// LOTE LINK-STORIES v1545 — el link del negocio en las historias
// =====================================================================
// Pedido del dueño (2026-12-09): «tenemos que poder agregar links en
// las stories». HECHO VERIFICADO (doc oficial de Meta): el sticker de
// link NO se puede poner por API («Publishing stickers is not
// supported»). El lote entrega el resultado por la vía real:
//   · business_dna.dna_json suma story_link_url + story_link_label
//     (un solo link por negocio), con GET/POST /api/settings/story-link
//     en merge sobre el fundamento y precarga desde website_url.
//   · brand-card.py --link-label/--link-hint dibuja la pastilla oscura
//     (ícono de cadena + label en mayúsculas + «link en la bio»): en
//     cover entra en la banda segura del bloque; en contain (gemela)
//     va al margen libre de la foto si el margen la admite (≥150 px),
//     si no, no se dibuja (link=skipped).
//   · stories.js pasa la pastilla SOLO en repost y countdown.
//   · story-reel.js (extras de semana, motor ffmpeg) la dibuja en el
//     margen superior libre con el mismo criterio.
//   · Link en bio: VERIFICADO al construir — la Graph API NO permite
//     editar biography/website (IG User es de solo lectura para el
//     perfil); Ajustes documenta el paso manual. Ningún copy dice que
//     la pastilla es tappable.
// Uso: node test-lote-link-stories.js   (desde la raíz del árbol)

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

// Cuenta píxeles del color exacto de la pastilla (7,17,30) en una franja.
function pillPixels(file, y0, y1) {
  const script = [
    'import sys',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGB")',
    'y0, y1 = int(sys.argv[2]), int(sys.argv[3])',
    'n = 0',
    'for y in range(y0, min(y1, im.height), 2):',
    '    for x in range(0, im.width, 2):',
    '        if im.getpixel((x, y)) == (7, 17, 30): n += 1',
    'print(n)',
  ].join('\n');
  const out = execFileSync('python3', ['-c', script, file, String(y0), String(y1)], { encoding: 'utf8', timeout: 60000 });
  return parseInt(String(out).trim(), 10) || 0;
}

// ---------------------------------------------------------------------
// Modos hijos: LS_SEED=main siembra; LS_SEED=gen ejercita generateStory
// (gemela con/sin link, countdown con link, poll con link) y mide la
// pastilla píxel a píxel sobre las PNG reales.
// ---------------------------------------------------------------------
if (process.env.LS_SEED === 'main') {
  const bcrypt = require('bcryptjs');
  const db = require('./db');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const ins = (sql, ...p) => db.prepare(sql).run(...p);
  ins(`INSERT INTO users (id, email, password_hash, plan, plan_status, autopilot_enabled, lang) VALUES (31, 'link@suite.app', ?, 'posty', 'active', 1, 'es')`, hash);
  ins(`INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES (31, 'Café Link', 'cafe.link', 'Cafeteria')`);
  ins(`INSERT INTO settings (user_id, timezone, ig_user_id) VALUES (31, ?, 'ig31')`, TZ);
  ins(`INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (31, ?, datetime('now'))`,
    JSON.stringify({ website_url: 'https://web-cafe.example.com', slogan: 'El café del barrio' }));
  ins(`INSERT INTO posts (id, user_id, status, media_type, image_path, caption, published_at) VALUES (3101, 31, 'published', 'image', '/media/foto-link.jpg', 'El café de la casa, recién hecho', datetime('now'))`);
  try {
    const mediaDir = path.join(process.env.DATA_DIR, 'media');
    fs.mkdirSync(mediaDir, { recursive: true });
    execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0xC8783C:size=1080x1350', '-frames:v', '1', path.join(mediaDir, 'foto-link.jpg')], { stdio: 'ignore' });
  } catch (e) { console.log('[seed] media:', e.message); }
  console.log('[seed] cuenta 31 sembrada');
  process.exit(0);
}

if (process.env.LS_SEED === 'gen') {
  (async () => {
    const db = require('./db');
    const S = require('./stories');
    const mediaDir = path.join(process.env.DATA_DIR, 'media');
    const brand = { business: 'Café Link', bgHex: '#274156', textHex: '#FFFFFF', logoAbs: null };
    const foto = path.join(mediaDir, 'foto-link.jpg');
    const futuro = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const res = {};
    const intenta = (k, args) => {
      try {
        const out = S.generateStory({ db, uid: 31, scheduleAt: null, origin: 'manual', brand, mediaDir, ...args });
        res[k] = { path: out.path };
      } catch (e) { res[k] = { error: e.message }; }
    };
    intenta('gemelaCon', { type: 'repost', ctx: { postImageAbs: foto, postHeadline: 'El café de la casa', linkLabel: 'MENÚ', lang: 'es' } });
    intenta('gemelaSin', { type: 'repost', ctx: { postImageAbs: foto, postHeadline: 'El café de la casa', lang: 'es' } });
    intenta('countCon', { type: 'countdown', ctx: { promoTitle: '2x1 en cafés', eventDate: futuro, linkLabel: 'RESERVAS', lang: 'es' } });
    intenta('pollCon', { type: 'poll', ctx: { pollA: 'Té', pollB: 'Café', linkLabel: 'MENÚ', lang: 'es' } });
    const abs = (p) => path.join(mediaDir, path.basename(p || ''));
    // La foto 4:5 contenida ocupa y 285..1635; márgenes 0..285 y 1635..1920.
    if (res.gemelaCon.path) {
      res.gemelaCon.margen = pillPixels(abs(res.gemelaCon.path), 1635, 1920) + pillPixels(abs(res.gemelaCon.path), 0, 285);
      res.gemelaCon.foto = pillPixels(abs(res.gemelaCon.path), 285, 1635);
    }
    if (res.gemelaSin.path) res.gemelaSin.total = pillPixels(abs(res.gemelaSin.path), 0, 1920);
    if (res.countCon.path) {
      res.countCon.total = pillPixels(abs(res.countCon.path), 0, 1920);
      res.countCon.centro = pillPixels(abs(res.countCon.path), 850, 1070);
    }
    if (res.pollCon.path) res.pollCon.total = pillPixels(abs(res.pollCon.path), 0, 1920);
    console.log('LSLINK ' + JSON.stringify(res));
    process.exit(0);
  })().catch((e) => { console.log('LSLINK ERROR ' + e.message); process.exit(1); });
}

function buscarPuertos(n) {
  const usados = new Set();
  try {
    const out = execFileSync('ss', ['-ltn'], { encoding: 'utf8' });
    for (const m of out.matchAll(/:(\d+)\s/g)) usados.add(Number(m[1]));
  } catch (e) {}
  const libres = [];
  for (let p = 19161; p < 19260 && libres.length < n; p++) if (!usados.has(p)) libres.push(p);
  return libres;
}

const __main = async () => {
  // -------------------------------------------------------------------
  seccion('A · estática: sellos, pastilla, endpoints y copy honesto');
  const server = read('server.js');
  const app = read('public/app.js');
  const indexHtml = read('public/index.html');
  const brandPy = read('brand-card.py');
  const stories = read('stories.js');
  const reel = read('story-reel.js');
  const sched = read('scheduler.js');
  const chunk = read('public/chunk-ajustes.js');

  t('A1 sellos v1545 (BUILD + PZ_BUILD) e index intacto (app.js?v=1103, styles?v=20261490)',
    server.includes("const BUILD_ID = '20261105-v1545'") && app.includes("const PZ_BUILD = '20261105-v1545'")
    && (indexHtml.match(/app\.js\?v=1103/g) || []).length >= 1 && indexHtml.includes('styles.css?v=20261490'));
  t('A2 brand-card.py: --link-label/--link-hint + link=drawn/link=skipped + margen ≥150 en contain',
    brandPy.includes("'--link-label'") && brandPy.includes("'--link-hint'")
    && brandPy.includes("print('link=drawn')") && brandPy.includes("print('link=skipped')")
    && brandPy.includes('room >= 150'));
  t('A3 stories.js: la pastilla va SOLO en repost y countdown, con la línea honesta ES/EN',
    stories.includes("isRepost || type === 'countdown'") && stories.includes("'link in bio'") && stories.includes("'link en la bio'"));
  t('A4 server.js: storyLinkOf + GET/POST /api/settings/story-link con merge (readDna/writeDna) y verificación de bio asentada',
    server.includes('function storyLinkOf') && server.includes("'/api/settings/story-link'")
    && server.includes('story_link_url') && server.includes('readDna(uid)') && server.includes('writeDna(uid, dna)')
    && server.includes('SOLO LECTURA'));
  t('A5 ctx en las tres vías: scheduler.getCtx, story-generate y extras (story-reel lee el fundamento)',
    sched.includes('ctx.linkLabel') && server.includes('linkLabel: sl.label')
    && reel.includes('story_link_label') && reel.includes('linkLabel, linkHint'));
  t('A6 chunk-ajustes: campo del link con explicación honesta y paso manual de bio, ES/EN',
    chunk.includes('id="s_linkurl"') && chunk.includes('id="s_linklabel"') && chunk.includes('id="btnStoryLinkSave"')
    && chunk.includes('vive en tu bio') && chunk.includes('lives in your bio')
    && chunk.includes('Editar perfil') && chunk.includes('Edit profile'));

  // -------------------------------------------------------------------
  seccion('B · render real: la pastilla píxel a píxel');
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-ls-'));
  const envBase = { ...process.env, DATA_DIR: DATA, OPENAI_API_KEY: '' };
  execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, LS_SEED: 'main' }, stdio: 'pipe', timeout: 120000 });
  const outGen = execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, LS_SEED: 'gen' }, stdio: 'pipe', timeout: 280000 }).toString();
  const gj = JSON.parse((outGen.match(/LSLINK (\{.*\})/) || [])[1] || '{}');
  t('B1 gemela CON link: pastilla en el margen libre y CERO píxeles sobre la foto',
    (gj.gemelaCon || {}).margen > 200 && (gj.gemelaCon || {}).foto === 0, JSON.stringify(gj.gemelaCon));
  t('B2 gemela SIN link: ninguna pastilla',
    (gj.gemelaSin || {}).total === 0, JSON.stringify(gj.gemelaSin));
  t('B3 countdown CON link: pastilla presente y fuera del centro (no tapa el sujeto)',
    (gj.countCon || {}).total > 200 && (gj.countCon || {}).centro === 0, JSON.stringify(gj.countCon));
  t('B4 poll CON link en el ctx: la pastilla NO va (por diseño del lote)',
    (gj.pollCon || {}).total === 0, JSON.stringify(gj.pollCon));

  // -------------------------------------------------------------------
  seccion('C · boot real + HTTP: el fundamento y la inyección del ctx');
  const [PORT] = buscarPuertos(1);
  const srv = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...envBase, PORT: String(PORT), ADMIN_TOKEN: 'suite-ls' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const BASE = `http://127.0.0.1:${PORT}`;
  try {
    let vivo = false;
    let version = '';
    for (let i = 0; i < 120 && !vivo; i++) {
      try { const r = await fetch(`${BASE}/api/version`); if (r.ok) { vivo = true; version = await r.text(); } } catch (e) {}
      if (!vivo) await new Promise((r) => setTimeout(r, 500));
    }
    t('C0 el servidor bootea y /api/version declara v1545', vivo && version.includes('v1545'), version.slice(0, 120) || srvLog.slice(-300));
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
    const ck = await login('link@suite.app');
    t('C1 login del dueño de la suite', !!ck);

    const g0 = await api(ck, 'GET', '/api/settings/story-link');
    t('C2 GET story-link: precargado desde website_url del fundamento',
      g0.j && g0.j.url === 'https://web-cafe.example.com' && g0.j.from_website === true && g0.j.label === '', JSON.stringify(g0.j));
    const bad = await api(ck, 'POST', '/api/settings/story-link', { url: 'sin-protocolo.com', label: 'MENÚ' });
    t('C3 POST con URL inválida se rechaza (url_invalida)',
      bad.status === 400 && bad.j && bad.j.error === 'url_invalida', JSON.stringify(bad.j));
    const save = await api(ck, 'POST', '/api/settings/story-link', { url: 'https://menu.cafe.example.com/carta', label: 'MENÚ' });
    const g1 = await api(ck, 'GET', '/api/settings/story-link');
    t('C4 POST guarda y el GET lo confirma (url + label)',
      save.j && save.j.ok === true && g1.j && g1.j.url === 'https://menu.cafe.example.com/carta' && g1.j.label === 'MENÚ' && g1.j.from_website === false,
      JSON.stringify(g1.j));
    const clear = await api(ck, 'POST', '/api/settings/story-link', { url: '', label: '' });
    const g2 = await api(ck, 'GET', '/api/settings/story-link');
    t('C5 el merge NO pisó el fundamento: al vaciar el link vuelve la precarga de website_url',
      clear.j && clear.j.ok === true && g2.j && g2.j.url === 'https://web-cafe.example.com' && g2.j.from_website === true,
      JSON.stringify(g2.j));
    await api(ck, 'POST', '/api/settings/story-link', { url: 'https://menu.cafe.example.com/carta', label: 'MENÚ' });

    const futuro = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const gen = await api(ck, 'POST', '/api/story-generate', { type: 'countdown', promoTitle: '2x1 en cafés', eventDate: futuro });
    let pillHttp = -1;
    if (gen.j && gen.j.path) pillHttp = pillPixels(path.join(DATA, 'media', path.basename(gen.j.path)), 0, 1920);
    t('C6 story-generate (countdown) con link guardado: la historia nace CON la pastilla (ctx inyectado)',
      gen.status === 200 && pillHttp > 200, JSON.stringify(gen.j) + ' pill=' + pillHttp);
  } finally {
    try { srv.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 600));
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) {}
  }

  console.log(`\nTOTAL: ${ok} ok · ${mal} MAL`);
  process.exit(mal ? 1 : 0);
};

// El cuerpo principal corre SOLO sin LS_SEED: los hijos ya salieron.
if (!process.env.LS_SEED) __main().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
