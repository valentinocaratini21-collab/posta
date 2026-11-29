#!/usr/bin/env node
/* LOTE DETALLE-CARRUSEL-VISIBLE v1426 (URGENTE · dueño 29/11 en Posty CM,
   captura del detalle del posteo 830: «todo el posteo en blanco»).
   CAUSA: las variantes @1080.webp NO EXISTEN (media-variants.py produce
   solo @640 y @24) y el marco IG del detalle (pzHoyMarcoIGHTML) pedía las
   láminas del carrusel con mv(s, 1080) en <img> SIN data-full: __imgFb no
   tenía a qué caer y todo carrusel se veía en blanco en el detalle.
   EL ARREGLO:
   - Rama carrusel del marco: cada lámina lleva data-full con la maestra.
   - Raíz: el marco pide la variante que SÍ existe (@640) en sus dos ramas
     (carrusel y única) con data-full a la maestra como red; el tercer
     consumidor de @1080 (pzPcStripHTML) pasa también a 640.
   - Auditoría completa: TODO <img onerror=__imgFb> del cliente lleva
     data-full (32/32 en app.js; conserje.js y chunks no usan mv/__imgFb).
   §A estáticos · §B VM (pzHoyMarcoIGHTML real) · §C boot real con las
   condiciones de producción (maestras + @640, SIN @1080) · §D Chromium:
   el detalle de un carrusel muestra TODAS sus láminas (naturalWidth>0),
   el carrusel viejo sin variantes cae a la maestra, la única se ve y la
   grilla no regresa. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn, execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-detalle-carrusel');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const MVPY = fs.readFileSync(path.join(ROOT, 'media-variants.py'), 'utf8');
const TZ = 'America/Argentina/Buenos_Aires';

console.log('\n— A. Estáticos: la raíz y la auditoría —');
ok(SRV.includes("const BUILD_ID = '20261105-v1426'"), 'A1 · BUILD de server.js en v1426');
ok(APP.includes("const PZ_BUILD = '20261105-v1426'"), 'A2 · PZ_BUILD de app.js en v1426 (paridad)');
ok(IDX.includes('app.js?v=1009'), 'A3 · index ES sirve app.js?v=1009');
ok(!/mv\([^)]*,\s*1080\)/.test(APP), 'A4 · ningún mv(…, 1080) queda en app.js (la variante no existe)');
ok(APP.includes('<img src="${esc(mv(s, 640))}" data-full="${esc(s)}"'), 'A5 · el marco: lámina de carrusel con @640 + data-full a la maestra');
ok(APP.includes('<img class="pz-hoy-hero-img" src="${esc(mv(slides[0], 640))}" data-full="${esc(slides[0])}"'), 'A6 · el marco: imagen única con @640 + data-full');
{
  const tags = APP.match(/<img\b[^>]*__imgFb[^>]*>/g) || [];
  const sinFull = tags.filter((t) => !t.includes('data-full'));
  ok(tags.length >= 30 && sinFull.length === 0, 'A7 · auditoría: todo <img> con __imgFb lleva data-full', `${tags.length} tags, ${sinFull.length} sin data-full`);
  const tagsA = APP.match(/<img\b[^>]*__imgFbAnchor[^>]*>/g) || [];
  ok(tagsA.every((t) => t.includes('data-full')), 'A8 · la miniatura del ancla (__imgFbAnchor) también lleva data-full');
}
ok(MVPY.includes("'@640.webp'") && MVPY.includes("'@24.webp'") && !MVPY.includes('1080'), 'A9 · el generador produce solo @640 y @24 (la raíz del bug, asentada)');

// ---------- §B: VM con pzHoyMarcoIGHTML real ----------
console.log('\n— B. VM: el marco real, por tipo de posteo —');
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('sin cierre: ' + name);
}
const sandbox = {
  ME: { lang: 'es' }, PROFILE: { ig_username: 'malvonba' },
  HF_ASK_POSTS: {}, HF_CUR_PROF: { username: 'malvonba', pic: '', location: '', name: 'Malvón' },
  console,
};
vm.createContext(sandbox);
vm.runInContext('var PZ_PREV_VIEW = null; const PZ_IG_MAS_CORTE = 150;', sandbox);
for (const n of ['HF_D_HEART', 'HF_D_COMMENT', 'HF_D_SHARE', 'HF_D_SAVE']) {
  const m = APP.match(new RegExp('const ' + n + " = '(?:[^'\\\\]|\\\\.)*';"));
  if (!m) throw new Error('sin const ' + n);
  vm.runInContext(m[0], sandbox);
}
for (const n of ['mv', 'pcParseDate', 'pcDayKeyShift', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzIgFechaTxt', 'pzHoyMarcoIGHTML', 'pzCurProfGet', 'pzIsPubReal']) {
  try { vm.runInContext(extractFn(APP, n), sandbox); } catch (e) { /* alguna puede no aplicar */ }
}
{ // esc es una const flecha de nivel superior (línea ~86), no una función.
  const mEsc = APP.match(/const esc = \(s\) => [^\n]*\n/);
  if (!mEsc) throw new Error('sin const esc');
  vm.runInContext(mEsc[0], sandbox);
}
const marco = vm.runInContext('pzHoyMarcoIGHTML', sandbox);
const CAP = 'Esto es una semana de @malvonba ☕\nPosty la armó entera.';
const carPost = { id: 830, status: 'scheduled', media_type: 'carousel', image_path: '/media/s-1.jpg', carousel_paths: JSON.stringify(['/media/s-1.jpg', '/media/s-2.jpg', '/media/s-3.jpg', '/media/s-4.jpg', '/media/s-5.jpg', '/media/s-6.jpg']), caption: CAP, hashtags: '', scheduled_at: new Date(Date.now() + 4 * 3600e3).toISOString(), likes: null, comments_count: null };
const hCar = marco(carPost, { en: false, tz: TZ });
{
  const imgs = hCar.match(/<img\b[^>]*>/g) || [];
  const slides = imgs.filter((t) => t.includes('hf-d-slide') || t.includes('@640.webp'));
  ok(imgs.length === 6, 'B1 · el marco del carrusel rinde 6 láminas', `${imgs.length}`);
  ok(imgs.every((t) => t.includes('@640.webp')), 'B2 · toda lámina pide la variante que existe (@640.webp)');
  ok(imgs.every((t) => /data-full="\/media\/s-\d\.jpg"/.test(t)), 'B3 · toda lámina lleva data-full con su maestra');
  ok(!hCar.includes('@1080'), 'B4 · el marco no menciona @1080 en ninguna parte');
}
const uniPost = { id: 831, status: 'published', media_type: 'image', image_path: '/media/u-1.jpg', caption: 'La torta de pera', hashtags: '', scheduled_at: new Date(Date.now() - 86400e3).toISOString(), published_at: new Date(Date.now() - 86400e3).toISOString(), likes: null, comments_count: null };
const hUni = marco(uniPost, { en: false, tz: TZ });
ok(hUni.includes('src="/media/u-1@640.webp"') && hUni.includes('data-full="/media/u-1.jpg"'), 'B5 · la imagen única: @640 con data-full a la maestra');

// ---------- §C/D: boot real + Chromium ----------
(async () => {
  console.log('\n— C. Boot real: condiciones de producción (sin @1080) —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35826;
  const BASE = `http://127.0.0.1:${PORT}`;
  const SERIE = '/home/hatch/workspace/your_files/serie-posty/semana-malvon/orden-final';
  const ymdInTz = (instant, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
  function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }
  function zonedWallToUtc(ymd, hhmm, tz) {
    const [y, m, d] = ymd.split('-').map(Number);
    const [hh, mm] = hhmm.split(':').map(Number);
    let guess = Date.UTC(y, m - 1, d, hh, mm);
    for (let i = 0; i < 3; i++) {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
      const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
      const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
      const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
      if (!diff) break;
      guess += diff;
    }
    return new Date(guess).toISOString();
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-detalle-carrusel-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  // Carrusel A (el caso 830): maestras + variantes del generador real.
  for (let k = 1; k <= 6; k++) fs.copyFileSync(path.join(SERIE, `es-${k}.jpg`), path.join(mediaDir, `a-${k}.jpg`));
  for (let k = 1; k <= 6; k++) execFileSync('python3', [path.join(ROOT, 'media-variants.py'), '--in', path.join(mediaDir, `a-${k}.jpg`)], { stdio: 'pipe' });
  // Carrusel B (imagen vieja): maestras SIN ninguna variante.
  for (let k = 1; k <= 3; k++) fs.copyFileSync(path.join(SERIE, `es-${k + 3}.jpg`), path.join(mediaDir, `b-${k}.jpg`));
  // Única C: maestra + variante.
  fs.copyFileSync(path.join(SERIE, 'es-2.jpg'), path.join(mediaDir, 'c-1.jpg'));
  execFileSync('python3', [path.join(ROOT, 'media-variants.py'), '--in', path.join(mediaDir, 'c-1.jpg')], { stdio: 'pipe' });
  ok(fs.existsSync(path.join(mediaDir, 'a-1@640.webp')) && !fs.existsSync(path.join(mediaDir, 'a-1@1080.webp')), 'C0 · la semilla reproduce producción: @640 sí, @1080 no');

  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  child.stdout.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    if (!up) throw new Error('sin boot: ' + srvLog.slice(-400));
    const ver = await (await fetch(`${BASE}/api/version`)).json();
    ok(ver.build === '20261105-v1426', 'C1 · /api/version sirve v1426', JSON.stringify(ver));
    const r1080 = await fetch(`${BASE}/media/a-1@1080.webp`);
    const r640 = await fetch(`${BASE}/media/a-1@640.webp`);
    const rMaster = await fetch(`${BASE}/media/a-1.jpg`);
    ok(r1080.status === 404 && r640.status === 200 && rMaster.status === 200, 'C2 · el servidor confirma el terreno: @1080 404 · @640 200 · maestra 200', `${r1080.status}/${r640.status}/${rMaster.status}`);

    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const email = 'carrusel@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C3 · registro de la cuenta de prueba');
    let idA = 0, idB = 0, idC = 0;
    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
      catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
      const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/c-1.jpg', bio: 'Café de especialidad en Palermo', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
      const hoy = ymdInTz(new Date(), TZ);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      idA = ins({ user_id: uid, image_path: '/media/a-1.jpg', caption: CAP, hashtags: '', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify([1, 2, 3, 4, 5, 6].map((k) => `/media/a-${k}.jpg`)), scheduled_at: zonedWallToUtc(hoy, '19:00', TZ), approval: 'auto', redo_left: 2 });
      idB = ins({ user_id: uid, image_path: '/media/b-1.jpg', caption: 'Carrusel viejo, sin variantes', hashtags: '', status: 'published', media_type: 'carousel', carousel_paths: JSON.stringify([1, 2, 3].map((k) => `/media/b-${k}.jpg`)), scheduled_at: zonedWallToUtc(shiftYmd(hoy, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -1), '19:01', TZ), approval: 'approved' });
      idC = ins({ user_id: uid, image_path: '/media/c-1.jpg', caption: 'La torta de pera', status: 'published', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, -2), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -2), '19:01', TZ), approval: 'approved' });
      db.close();
    }
    ok(idA > 0 && idB > 0 && idC > 0, 'C4 · posteos sembrados: carrusel con variantes, carrusel viejo y única', `${idA}/${idB}/${idC}`);

    console.log('\n— D. Chromium 390px: las láminas se ven —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      for (const sub of ['chrome-linux', 'chrome-linux64']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
    if (!exe) throw new Error('sin chromium');
    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    async function esperarEval(pg, fn, arg, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn, arg)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }
    // Recorre el track del carrusel y junta el estado de carga de cada lámina.
    async function laminasDelDetalle() {
      return await page.evaluate(() => {
        const track = document.querySelector('.apv-wrap .hf-d-track');
        const imgs = [...document.querySelectorAll('.apv-wrap .hf-d-slide img')];
        return { hayTrack: !!track, n: imgs.length, cargadas: imgs.filter((i) => i.complete && i.naturalWidth > 0).length, srcs: imgs.map((i) => i.currentSrc || i.src) };
      }).catch(() => ({ hayTrack: false, n: 0, cargadas: 0, srcs: [] }));
    }
    async function recorrerTrack() {
      await page.evaluate(() => {
        const track = document.querySelector('.apv-wrap .hf-d-track');
        if (track) { track.scrollLeft = 0; }
      }).catch(() => {});
      for (let paso = 0; paso < 8; paso++) {
        await page.evaluate(() => {
          const track = document.querySelector('.apv-wrap .hf-d-track');
          if (track) track.scrollLeft += 400;
        }).catch(() => {});
        await page.waitForTimeout(420);
      }
    }

    // D1: el carrusel A (caso 830) — TODAS las láminas cargadas.
    await page.goto(`${BASE}/#/app/post/${idA}`, { waitUntil: 'load' });
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 25000);
    await recorrerTrack();
    await esperarEval(page, () => { const imgs = [...document.querySelectorAll('.apv-wrap .hf-d-slide img')]; return imgs.length === 6 && imgs.every((i) => i.complete && i.naturalWidth > 0); }, null, 15000);
    const lA = await laminasDelDetalle();
    ok(lA.n === 6 && lA.cargadas === 6, 'D1 · detalle del carrusel: las 6 láminas CARGADAS (naturalWidth>0)', JSON.stringify(lA));
    ok(lA.srcs.every((s) => s.includes('@640.webp')), 'D2 · las láminas cargaron desde la variante @640 que existe');
    await page.evaluate(() => { const t = document.querySelector('.apv-wrap .hf-d-track'); if (t) t.scrollLeft = 0; }).catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(QA, 'detalle-carrusel-visible.png') });

    // D3: el carrusel B (viejo, sin variantes) — la red data-full lo salva.
    await page.goto(`${BASE}/#/app/post/${idB}`, { waitUntil: 'load' });
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 25000);
    await recorrerTrack();
    await esperarEval(page, () => { const imgs = [...document.querySelectorAll('.apv-wrap .hf-d-slide img')]; return imgs.length === 3 && imgs.every((i) => i.complete && i.naturalWidth > 0); }, null, 15000);
    const lB = await laminasDelDetalle();
    ok(lB.n === 3 && lB.cargadas === 3, 'D3 · carrusel viejo sin variantes: las 3 láminas cargan igual', JSON.stringify(lB));
    ok(lB.srcs.every((s) => /\/media\/b-\d\.jpg$/.test(s)), 'D4 · y cargaron desde la MAESTRA vía data-full (la red funcionó)');

    // D5: la imagen única sigue viéndose.
    await page.goto(`${BASE}/#/app/post/${idC}`, { waitUntil: 'load' });
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig .pz-hoy-hero-img'), null, 25000);
    await esperarEval(page, () => { const i = document.querySelector('.apv-wrap .pz-hoy-hero-img'); return !!i && i.complete && i.naturalWidth > 0; }, null, 15000);
    const heroOk = await page.evaluate(() => { const i = document.querySelector('.apv-wrap .pz-hoy-hero-img'); return !!i && i.naturalWidth > 0; }).catch(() => false);
    ok(heroOk, 'D5 · la imagen única del detalle se ve');

    // D6: la grilla del Inicio no regresa.
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await esperarEval(page, () => document.querySelectorAll('.hf-tile').length >= 3, null, 25000);
    await page.waitForTimeout(1200);
    const grilla = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('.hf-tile img')];
      return { tiles: document.querySelectorAll('.hf-tile').length, imgs: imgs.length, cargadas: imgs.filter((i) => i.complete && i.naturalWidth > 0).length };
    }).catch(() => ({ tiles: 0, imgs: 0, cargadas: 0 }));
    ok(grilla.tiles >= 3 && grilla.imgs >= 3 && grilla.cargadas >= 3, 'D6 · la grilla muestra sus casillas con imagen cargada', JSON.stringify(grilla));
    ok(pageErrors.length === 0, 'D7 · cero errores de página en todo el recorrido', pageErrors.join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e));
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nDETALLE-CARRUSEL-VISIBLE: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})();
