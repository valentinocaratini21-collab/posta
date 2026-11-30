// test-lote-grilla-3-4.js — LOTE GRILLA-3-4
// (pedido del dueño 29/11 con las dos capturas lado a lado: «Los
// posts del feed de instagram se ven mejor que en el feed del
// producto. ¿Cómo podemos hacer para que las imágenes se vean
// igual, en el mismo tamaño?»).
//
// EL LOTE (solo presentación, solo las tiles de la grilla de
// Inicio; mismos datos, mismo orden, mismos toques — app.js cambia
// SOLO el sello PZ_BUILD y server.js solo el BUILD_ID):
//  · Las tiles pasan de CUADRADAS 1:1 (FEED-COMO-INSTAGRAM v1404)
//    a 3:4, la proporción de la grilla actual de Instagram (y la
//    que este sistema usaba antes de v1404 en la regla base).
//  · El media propio de la tile (img/video hijo directo) se
//    encuadra cover CENTRADO (object-position: center), como IG:
//    la regla base usa «center 30%» y las piezas 4:5 se veían con
//    zoom contra IG. Las portadas de reel con posición guardada
//    (img[data-hf-cover], con su object-position inline del editor
//    de portadas) NO se pisan: el inline manda.
//  · Intacto de v1404: borde a borde, costura de 2px, sin radio,
//    íconos de tipo arriba a la derecha, borde dorado + píldora
//    «Mañana 19:00» de la próxima tile, chapita «Hoy · 19:00».
//
// CONTROL (harness gemelo sobre la base prístina v1404, carpeta
// grilla-3-4-qa/): tile 128.7×128.7 aspect «1 / 1», object-position
// «50% 30%» en las imágenes comunes. Los casos [FIX] fallan ahí.
//
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-grilla-3-4.js
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35553;
const ADMIN_TOKEN = '<MASKED_SECRET_004>';
const TZ = 'America/New_York';
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('ok  -', name); }
  else { fail++; fails.push(name); console.log('MAL -', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/.*$/gm, '$1');
function zonedWallToUtc(ymd, hhmm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
    const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
function ymdInTz(instant, tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

// ---------- Estático ----------
console.log('== 1. Estático ==');
const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
const cssCode = stripComments(css);
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public/en/index.html'), 'utf8');
{
  const buildSrv = (srvSrc.match(/const BUILD_ID = '([^']+)'/) || [])[1] || '';
  const buildApp = (appSrc.match(/const PZ_BUILD = '([^']+)'/) || [])[1] || '';
  t(!!buildSrv && buildSrv === buildApp, '1a paridad de sellos BUILD_ID == PZ_BUILD', buildSrv + ' vs ' + buildApp);
  const vMatch = buildSrv.match(/v(\d+)$/);
  const stylesStamp = vMatch ? '2026' + vMatch[1] : '';
  t(idxEs.includes('styles.css?v=' + stylesStamp) && idxEn.includes('styles.css?v=' + stylesStamp),
    '1b styles?v= del build en AMBOS index (ES y EN)', stylesStamp);
  const lot = css.slice(css.indexOf('LOTE FEED-COMO-INSTAGRAM'), css.indexOf('LOTE FEED-COMO-INSTAGRAM') + 4200);
  t(/#inicioView \.hf-tile\{aspect-ratio:3\/4\}/.test(lot), '1c [FIX] tiles de Inicio en 3:4');
  t(!/#inicioView \.hf-tile\{aspect-ratio:1\/1\}/.test(cssCode), '1d [FIX] ninguna regla de Inicio deja la tile en 1:1');
  t(/#inicioView \.hf-tile>img,#inicioView \.hf-tile>video\{object-position:center\}/.test(lot),
    '1e [FIX] media propio de la tile centrado (object-position: center) en Inicio');
  t(cssCode.includes('.hf-tile>img,.hf-tile>video{width:100%;height:100%;object-fit:cover;object-position:center 30%'),
    '1f la regla base fuera de Inicio queda intacta (cover, center 30%)');
  t(cssCode.includes('.hf-tile{position:relative;display:block;aspect-ratio:3/4'), '1g la regla base de la tile no se tocó (ya era 3:4)');
  t(/#inicioView \.hf-grid\{background:#fff;gap:2px\}/.test(lot) && /#inicioView \.hf-grid \.hf-tile\{border-radius:0\}/.test(lot),
    '1h v1404 intacto: grilla blanca, costura 2px, sin radio');
  t(cssCode.includes('.hf-tile.hf-tile-next{outline:2px solid #FEC14D'), '1i capa del dueño intacta: borde dorado de la próxima tile');
  t(cssCode.includes('.hf-carta-magia') && cssCode.includes('.hf-carta-pill'), '1j capa del dueño intacta: carta y píldora «Mañana 19:00»');
  t(appSrc.includes('function homeTileHTML') && appSrc.includes('function homeGridCompose'), '1k los constructores de la grilla siguen presentes (lógica intacta)');
  t(appSrc.includes('style="object-position:50% ${covT.pos}%"'), '1l la portada de reel sigue con su posición guardada inline (no se pisa)');
}

(async () => {
  let pw = null;
  for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
    try { pw = require(cand); break; } catch (e) {}
  }
  t(!!pw, 'C0 playwright-core disponible');
  if (!pw) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }
  let exe = null;
  try {
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      for (const sub of ['chrome-linux', 'chrome-linux64']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
  } catch (e) {}
  t(!!exe, 'C0b chromium disponible', exe || 'sin exe');
  if (!exe) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }

  const SERIE = '/home/hatch/workspace/your_files/serie-posty';
  const MEDIA_FILES = [
    [path.join(SERIE, 'film-push-dia-v3.mp4'), 'film-push-dia-v3.mp4'],
    [path.join(SERIE, 'film-push-dia-v3-cover-a.jpg'), 'film-push-dia-v3-cover-a.jpg'],
    [path.join(SERIE, 'film-push-dia-v3-cover-b.jpg'), 'film-push-dia-v3-cover-b.jpg'],
    [path.join(SERIE, 'carrusel-8-es-1.jpg'), 'carrusel-8-es-1.jpg'],
    [path.join(SERIE, 'carrusel-8-es-2.jpg'), 'carrusel-8-es-2.jpg'],
    [path.join(SERIE, 'carrusel-8-es-3.jpg'), 'carrusel-8-es-3.jpg'],
    [path.join(SERIE, 'carrusel-8-es-4.jpg'), 'carrusel-8-es-4.jpg'],
    [path.join(SERIE, 'carrusel-8-es-5.jpg'), 'carrusel-8-es-5.jpg'],
    ['/home/hatch/workspace/equipo-posty/piezas-equipo/equipo-es.jpg', 'equipo-es.jpg'],
  ];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-grilla-34-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const [src, name] of MEDIA_FILES) fs.copyFileSync(src, path.join(mediaDir, name));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    t(up, 'C1 el server bootea', srvLog.slice(-200));
    if (!up) throw new Error('sin boot');

    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const email = 'grilla34@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    t(!!cvalue, 'C2 sesión creada');
    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ);
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ? WHERE user_id = ?').run('posty.communitymanager', 'Posty', 'Producto/servicio', uid);
      const payload = { username: 'posty.communitymanager', name: 'Posty • Tus community managers', pic: '/media/equipo-es.jpg', bio: 'Posteamos todos los días por tu negocio\nTu producto real. Ni fotos mandás', link: '', followers: 11, posts_count: 7, following: 6, is_verified: true, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'posty.communitymanager', JSON.stringify(payload), Date.now());
      const hoy = ymdInTz(new Date(), TZ);
      const ins = db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, scheduled_at, published_at, carousel_paths, cover_path) VALUES (?,?,?,?,?,?,?,?,?)");
      const pub = (ymd, img, mt, car, cover) => ins.run(uid, img, 'Pieza de la casa', 'published', mt || 'image', zonedWallToUtc(ymd, '19:00', TZ), zonedWallToUtc(ymd, '19:01', TZ), car || '', cover || null);
      pub(shiftYmd(hoy, -1), '/media/film-push-dia-v3.mp4', 'video', '', '/media/film-push-dia-v3-cover-a.jpg');
      pub(shiftYmd(hoy, -2), '/media/carrusel-8-es-1.jpg', 'carousel', JSON.stringify(['/media/carrusel-8-es-1.jpg', '/media/carrusel-8-es-2.jpg', '/media/carrusel-8-es-3.jpg']));
      pub(shiftYmd(hoy, -3), '/media/equipo-es.jpg');
      pub(shiftYmd(hoy, -4), '/media/carrusel-8-es-4.jpg');
      ins.run(uid, '/media/carrusel-8-es-5.jpg', 'El posteo de hoy', 'scheduled', 'image', zonedWallToUtc(hoy, '19:00', TZ), null, '', null);
      ins.run(uid, '/media/film-push-dia-v3-cover-b.jpg', 'El posteo de mañana', 'scheduled', 'image', zonedWallToUtc(shiftYmd(hoy, 1), '19:00', TZ), null, '', null);
      db.close();
    }

    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const page = await ctx.newPage();
    await page.goto(BASE + '/#/app/inicio', { waitUntil: 'load' });
    await page.waitForSelector('#inicioView .hf-grid .hf-tile', { timeout: 25000 }).catch(() => {});
    async function sinOverlays() {
      return await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 120 && r.height > 120 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const cands = [...document.querySelectorAll('body *')].filter(el => { const cs = getComputedStyle(el); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && vis(el) && !el.closest('.bb-bar') && !el.classList.contains('pz-shell-head'); });
        return cands.length === 0;
      }).catch(() => true);
    }
    for (let k = 0; k < 14; k++) {
      if (await sinOverlays()) { await page.waitForTimeout(900); if (await sinOverlays()) break; }
      await page.evaluate(() => {
        const hit = (el) => { try { el.click(); } catch (e) {} };
        const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
        if (ov) { const b = [...ov.querySelectorAll('button, a')].find(x => /después|ahora no|omitir|saltar/i.test(x.textContent)); if (b) hit(b); else ov.remove(); }
        const sheets = [...document.querySelectorAll('body *')].filter(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200; });
        for (const sh of sheets) {
          const btns = [...sh.querySelectorAll('button, [role="button"]')];
          const x = btns.find(b => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
          if (x) hit(x);
        }
      }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(800);
    }
    await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('#inicioView .hf-grid .hf-tile')];
      const info = tiles.map((tile) => {
        const r = tile.getBoundingClientRect();
        const media = tile.querySelector(':scope > img, :scope > video');
        const mcs = media ? getComputedStyle(media) : null;
        return {
          w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
          aspect: getComputedStyle(tile).aspectRatio, radius: getComputedStyle(tile).borderRadius,
          src: media ? (media.getAttribute('src') || '').split('/').pop() : null,
          isCover: media ? media.hasAttribute('data-hf-cover') : false,
          objFit: mcs ? mcs.objectFit : null, objPos: mcs ? mcs.objectPosition : null,
        };
      });
      const bySrc = (frag) => info.find(x => x.src && x.src.includes(frag));
      return {
        count: tiles.length, tiles: info,
        reel: bySrc('film-push-dia-v3-cover-a'), carrusel: bySrc('carrusel-8-es-1'), equipo: bySrc('equipo-es'),
        hoyChip: [...document.querySelectorAll('#inicioView .hf-chip')].map(e => e.textContent.trim()),
        hoyBadge: !!document.querySelector('#inicioView .hf-tile .hf-hoy-bar'), // (re-pin MARCA-HOY-BARRA v1440: la marca del día es la barra marino al pie)
        glyphs: document.querySelectorAll('#inicioView .hf-grid .hf-glyph').length,
      };
    });
    console.log('== 2. Navegador (390px, piezas reales de la casa) ==');
    t(m.count >= 5, '2a la grilla rinde las piezas sembradas', 'count=' + m.count);
    const t0 = m.tiles[0] || {};
    t(t0.aspect === '3 / 4', '2b [FIX] aspect-ratio computado de la tile = 3 / 4', t0.aspect);
    t(Math.abs((t0.h / t0.w) - 4 / 3) < 0.02, '2c [FIX] la tile mide 3:4 real (128.7×171.6 a 390)', t0.w + 'x' + t0.h);
    t(t0.radius === '0px', '2d sin radio (v1404 intacto)', t0.radius);
    t(!!m.carrusel && m.carrusel.objFit === 'cover' && m.carrusel.objPos === '50% 50%',
      '2e [FIX] carrusel «No nos mandaron»: cover centrado 50% 50%', m.carrusel && (m.carrusel.objFit + ' ' + m.carrusel.objPos));
    t(!!m.equipo && m.equipo.objPos === '50% 50%', '2f [FIX] foto del equipo: centrada 50% 50%', m.equipo && m.equipo.objPos);
    t(!!m.reel && m.reel.isCover && m.reel.objPos === '50% 50%',
      '2g cover del reel 9:00: sigue su posición guardada (50% 50%), no se pisó', m.reel && m.reel.objPos);
    t(m.tiles.every(x => !x.objPos || x.objPos === '50% 50%'), '2h [FIX] ningún media de la grilla queda en 50% 30%');
    // (RE-PIN INICIO-FEED-PRIMERO · v1423 · 29/11) 2i buscaba la
    // chapita «Hoy · 19:00» (.hf-chip) EN el Inicio: vivía en el
    // héroe, y el héroe salió del Inicio. La capa del dueño para el
    // posteo de hoy en el Inicio es ahora el badge HOY de su casilla
    // en la grilla; la chapita «Hoy · 19:00» sigue viva en la
    // pantalla propia del posteo (la cubre detalle-pantalla §B/D).
    t(m.hoyBadge, '2i capa del dueño en la grilla: la casilla de hoy lleva su badge HOY', 'hoyBadge=' + m.hoyBadge);
    t(m.hoyChip.length === 0, '2i-bis la chapita del héroe ya NO está en el Inicio (se mudó a la pantalla del posteo)', JSON.stringify(m.hoyChip));
    t(m.glyphs >= 2, '2j glyphs de tipo (reel + carrusel) presentes', 'glyphs=' + m.glyphs);
    await browser.close();
  } catch (e) {
    t(false, 'EXCEPCIÓN de la suite', e && e.message);
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`);
  if (fails.length) console.log('Fallos:', fails.join(' · '));
  process.exit(fail ? 1 : 0);
})();
