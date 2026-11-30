#!/usr/bin/env node
/* LOTE CARRUSEL-CON-DESLIZAR (dueño 29/11 22:30, textual: «En un
   carrousel, para pasar de un posteo al otro se tendria que deslizar,
   como en instagram, en vez de tener las flechitas. ¿Lo podes hacer
   exactamente igual a instagram?» + REFUERZO 22:34: «tiene que
   funcionar perfecto. Igual a instagram lo bien que funciona al
   deslizar»).
   LA CORRECCIÓN: la navegación de los carruseles del producto pasa a
   ser el SCROLL NATIVO del navegador con scroll-snap mandatory (la
   física, la inercia y el rebote los pone el sistema, como en
   Instagram), con puntitos que siguen la posición durante el gesto.
   - Salen TODAS las flechitas ‹ ›: las del marco IG .hf-d-track
     (tarjeta .igmock, capa hfDetail, pantalla propia apv y héroe del
     posteo del día en Inicio), las de la tarjeta de revisión de Semana
     (riel entre posteos .igmock-track y carrusel interno
     .carslide-track) y los botones laterales de la agenda
     (.hs-week-list).
   - Sale el gesto casero por JS (pzCarGest*, LOTE CARRUSEL GESTO
     PROPIO 2/11) que movía scrollLeft a mano en touchmove: el
     refuerzo del dueño prohíbe el arrastre casero; ningún script toca
     el gesto táctil.
   - SIN touch-action restrictivo en los tracks (se probó pan-x y
     pan-x pan-y en Chromium: el gesto vertical que nace sobre el
     carrusel quedaba muerto y la página no scrolleaba): sin
     restricción, la desambiguación de ejes la hace el navegador —
     el horizontal manda dentro del carrusel y el vertical sigue
     scrolleando la pantalla, como en Instagram. La regla pan-x de
     v538 en .igmock-media-car también sale.
   - Las láminas del marco cargan su variante @640 precargadas al
     montar (tarjeta, capa y aprobación pedían la foto entera; el
     héroe ya la pedía desde v1426) y sin loading=lazy.
   - En escritorio el marco se arrastra con el mouse (pointer SOLO
     tipo mouse; el táctil jamás pasa por ahí), con el snap suelto
     mientras dura el arrastre y supresión del click tras arrastre
     real. Tocar sin deslizar abre lo mismo que siempre.
   §A estáticos · §B VM (marco EN sin flechas) · §C boot real ·
   §D Chromium 390px con swipe táctil real (CDP): snap exacto lámina
   por lámina, puntitos que siguen, cero flechitas en el DOM, el
   deslizamiento no abre nada ni filtra scroll vertical, el gesto
   vertical sobre el carrusel scrollea la página, el toque abre el
   detalle y el arrastre con mouse no abre nada.    (RE-PIN · LOTE RITMO-DE-POSTEOS-EN-AJUSTES · v1434 · 29/11: los pins
   de sello van a v1434 y app.js?v=1016; el censo sube a 1828 porque el
   lote suma pzRitmoDias y pzRitmoActivos. El carrusel no se toca.)
   (RE-PIN · LOTE INICIO-SIN-BLOQUE-GRANDE · v1435 · 30/11: los pins
   de sello van a v1435 y app.js?v=1016. El lote saca el bloque
   grande del posteo del día del Inicio (decisión del dueño del
   30/11 que revierte v1431); el tema de esta suite no se toca.
   styles.css no se toca (styles?v=20261433).)
   (RE-PIN AMPLIADO · v1435: la batería §D de esta suite corría
   sobre el carrusel del bloque del día en el Inicio; con el
   bloque afuera, la batería se muda a la pantalla del posteo —
   el mismo track, los mismos gestos CDP y las mismas caídas
   exactas por lámina. D1 pasa a afirmar la ausencia en el
   Inicio + la casilla en la grilla, y D1b la presencia en el
   detalle.)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-carrusel-deslizar');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + String(extra).slice(0, 300) : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const cnt = (s, sub) => s.split(sub).length - 1;
const TZ = 'America/Los_Angeles';

console.log('\n— A. Estáticos: sellos, bajas y forma nativa —');
ok(SRV.includes("const BUILD_ID = '20261105-v1435'"), 'A1 · BUILD de server.js en v1435');
ok(APP.includes("const PZ_BUILD = '20261105-v1435'"), 'A2 · PZ_BUILD de app.js en v1435 (paridad)');
ok(IDX.includes('app.js?v=1016'), 'A3 · index ES sirve app.js?v=1016');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261433 en AMBOS index');
ok(!APP.includes('data-hf-car-arrow') && !APP.includes('hf-d-arrow'), 'A5 · app.js sin flechas del marco (ni botón ni clase)');
ok(!APP.includes('pzCarArrow') && !APP.includes('pzCarGest') && !APP.includes('PZ_CAR_GEST'), 'A6 · afuera la maquinaria de flechas y el gesto casero por JS');
ok(!APP.includes('data-carprev') && !APP.includes('data-carnext') && !APP.includes('data-csprev') && !APP.includes('data-csnext') && !APP.includes('car-arrow'), 'A7 · tarjeta de revisión sin flechitas (riel ni carrusel interno)');
ok(!APP.includes('id="hsPrev"') && !APP.includes('id="hsNext"') && !APP.includes('hs-side'), 'A8 · agenda sin botones laterales');
ok(!CSS.includes('.hf-d-arrow') && !CSS.includes('.car-arrow') && !CSS.includes('.hs-side{'), 'A9 · styles.css sin reglas de flechas');
ok(/\.hf-d-track\{[^}]*scroll-snap-type:x mandatory/.test(CSS) && /\.hf-d-track\{[^}]*overflow-y:hidden/.test(CSS) && !/\.hf-d-track\{[^}]*touch-action/.test(CSS) && !CSS.includes('.igmock-media-car .hf-d-track{touch-action'), 'A10 · .hf-d-track: snap mandatory, overflow-y hidden (no es scroller vertical: el gesto vertical no se le pega) y SIN touch-action restrictivo');
ok(/\.carslide-track\{[^}]*scroll-snap-type:x mandatory/.test(CSS) && /\.carslide-track\{[^}]*overflow-y:hidden/.test(CSS) && !/\.carslide-track\{[^}]*touch-action/.test(CSS), 'A11 · .carslide-track: snap mandatory, overflow-y hidden y SIN touch-action restrictivo');
ok(CSS.includes('.hf-d-track.pz-dragging') && CSS.includes('scroll-snap-type:none'), 'A12 · el arrastre con mouse suelta el snap mientras dura (.pz-dragging)');
ok(APP.includes('PZ_CAR_DRAG') && APP.includes("e.pointerType !== 'mouse'"), 'A13 · arrastre de escritorio SOLO con mouse (el táctil queda 100% nativo)');
ok(cnt(APP, 'esc(mv(s, 640))') >= 4, 'A14 · las láminas del marco piden @640 en los 4 constructores (tarjeta, capa, héroe, pantalla propia)', 'count=' + cnt(APP, 'esc(mv(s, 640))'));
ok(!/hf-d-slide"><img[^>]*loading="lazy"/.test(APP), 'A15 · ninguna lámina del marco carga lazy (precargadas al montar, como IG)');
ok(cnt(APP, 'class="hf-d-dots"') >= 3 && APP.includes("classList.toggle('on', k === i)"), 'A16 · puntitos del marco intactos y siguiendo el scroll');
ok(cnt(SRV, 'catsMatch') === 3 && cnt(SRV, 'week-redo') === 16 && cnt(SRV, 'first_week') === 3 && cnt(SRV, '/aprobar') === 20, 'A17 · censo server de frentes ajenos intacto (3/16/3/20)');
ok(cnt(APP, 'pzGoBack') === 9 && cnt(APP, 'pz-detalle-setup') === 1 && cnt(APP, 'autofetch') === 0 && cnt(APP, 'pcDayKeyShift') === 9, 'A18 · censo app de frentes ajenos intacto (9/1/0/9)');
{
  const fns = new Set([...APP.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]));
  ok(fns.size === 1828 && fns.has('pzCarDragEnd') && !fns.has('pzCarArrowSync') && !fns.has('pzCarGestFinish'), 'A19 · censo de funciones: 1828 únicas (1826 de v1433 + pzRitmoDias y pzRitmoActivos de RITMO v1434; el set del carrusel no cambia)', 'size=' + fns.size);
}

// ---------- §B: VM — el marco EN compone sin flechas ----------
console.log('\n— B. VM: constructores reales del marco (EN) —');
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
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const SLIDES5 = ['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg', '/media/es-4.jpg', '/media/es-5.jpg'];
const POST77 = { id: 77, status: 'scheduled', approval: 'auto', media_type: 'carousel', image_path: SLIDES5[0], carousel_paths: JSON.stringify(SLIDES5), caption: 'A week at Malvón', hashtags: '#malvon', scheduled_at: new Date(Date.now() + 3600e3).toISOString(), redo_left: 2 };
const sandbox = {
  esc: escFn,
  pzIc: (n) => `<i data-ic="${n}"></i>`,
  pzVozStripHTML: (p) => '<section class="pz-voz" data-pz-voz-stub="' + (p && p.id) + '"></section>',
  api: { get: async () => ({ post: POST77 }) },
  track: () => {},
  humanError: () => '',
  PROFILE: { ig_username: 'malvonba', ig_connected: true },
  ME: { lang: 'en' },
  HF_ASK_POSTS: {},
  HF_CUR_PROF: { username: 'malvonba', pic: '/media/es-6.jpg', location: 'Palermo, Buenos Aires', name: 'Malvón' },
  console,
};
vm.createContext(sandbox);
vm.runInContext('var PZ_PREV_VIEW = null; const PZ_IG_MAS_CORTE = 150;', sandbox);
for (const n of ['HF_D_HEART', 'HF_D_COMMENT', 'HF_D_SHARE', 'HF_D_SAVE']) {
  const m = APP.match(new RegExp('const ' + n + " = '(?:[^'\\\\]|\\\\.)*';"));
  if (!m) throw new Error('sin const ' + n);
  vm.runInContext(m[0], sandbox);
}
for (const n of ['mv', 'pcParseDate', 'pcDayKeyShift', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzIgFechaTxt', 'pzHoyMarcoIGHTML', 'pzHoyCardHTML', 'pzCurProfGet', 'apvTz', 'apvParse', 'apvDayKey', 'apvCountdown', 'apvWhenText', 'apvWhenTextPub', 'apvHM', 'pzIsPubReal', 'apvPill', 'apvMoreHTML', 'pzApvBackHTML', 'hfAskChangeBtnHTML', 'apvNotFound', 'approvalPostView']) {
  vm.runInContext(extractFn(APP, n), sandbox);
}
const approvalPostView = vm.runInContext('approvalPostView', sandbox);

// ---------- §C: boot real ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35871;
const BASE = `http://127.0.0.1:${PORT}`;
const SERIE = '/home/hatch/workspace/your_files/serie-posty/semana-malvon/orden-final';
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
const ymdInTz = (instant, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

(async () => {
  {
    const h = await approvalPostView(77);
    ok(h.includes('hf-d-track') && cnt(h, 'hf-d-slide') === 5, 'B1 · la pantalla del posteo EN compone el track con sus 5 láminas');
    ok(!h.includes('hf-d-arrow') && !h.includes('data-hf-car-arrow'), 'B2 · la pantalla EN no trae flechitas');
    ok(cnt(h, 'hf-d-dots') >= 1 && h.includes('@640'), 'B3 · puntitos presentes y láminas en @640');
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-carrusel-deslizar-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const n of ['es-1.jpg', 'es-2.jpg', 'es-3.jpg', 'es-4.jpg', 'es-5.jpg', 'es-6.jpg']) fs.copyFileSync(path.join(SERIE, n), path.join(mediaDir, n));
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
    ok(ver.build === '20261105-v1435', 'C1 · /api/version sirve v1435', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const email = 'deslizar@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de prueba');
    let hoyId = 0;
    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
      catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
      const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
      const hoy = ymdInTz(new Date(), TZ);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      for (let k = 1; k <= 3; k++) {
        ins({ user_id: uid, image_path: `/media/es-${k + 2}.jpg`, caption: 'Publicado ' + k, status: 'published', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, -k), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -k), '19:01', TZ), approval: 'approved' });
      }
      hoyId = ins({ user_id: uid, image_path: '/media/es-1.jpg', caption: 'La semana de Malvón, en cinco fotos', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(SLIDES5), scheduled_at: zonedWallToUtc(hoy, '19:00', TZ), approval: 'auto', redo_left: 2 });
      ins({ user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, 1), '19:00', TZ), approval: 'auto' });
      db.close();
    }
    const bundle = await (await fetch(`${BASE}/app.js?v=1016`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1435'") && !bundle.includes('data-hf-car-arrow') && bundle.includes('PZ_CAR_DRAG'), 'C3 · el bundle servido es el del lote (sin flechas, con arrastre mouse)');

    // ---------- §D: Chromium con swipe táctil real ----------
    console.log('\n— D. Chromium 390px: deslizar de verdad —');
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
    const cdp = await ctx.newCDPSession(page);
    async function sinOverlays() {
      return await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 120 && r.height > 120 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const cands = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && vis(el) && !el.closest('.bb-bar') && !el.classList.contains('pz-shell-head'); });
        return cands.length === 0;
      }).catch(() => true);
    }
    async function limpiarOverlays() {
      for (let k = 0; k < 10; k++) {
        if (await sinOverlays()) { await page.waitForTimeout(700); if (await sinOverlays()) break; }
        await page.evaluate(() => {
          const hit = (el) => { try { el.click(); } catch (e) {} };
          const wsk = document.querySelector('#pzWelcomeSkip');
          if (wsk) hit(wsk);
          const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
          if (ov) { const b = [...ov.querySelectorAll('button, a')].find((x) => /después|ahora no|omitir|saltar/i.test(x.textContent)); if (b) hit(b); else ov.remove(); }
          const sheets = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200; });
          for (const sh of sheets) {
            const btns = [...sh.querySelectorAll('button, [role="button"]')];
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(700);
      }
    }
    async function touchSwipe(x0, y0, x1, y1, steps) {
      const n = steps || 9;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(x0), y: Math.round(y0), id: 1 }] });
      for (let i = 1; i <= n; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x0 + (x1 - x0) * i / n), y: Math.round(y0 + (y1 - y0) * i / n), id: 1 }] });
        await page.waitForTimeout(18);
      }
      await page.waitForTimeout(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(750);
    }
    async function touchDragHold(x0, y0, x1, y1, steps) {
      const n = steps || 9;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(x0), y: Math.round(y0), id: 1 }] });
      for (let i = 1; i <= n; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x0 + (x1 - x0) * i / n), y: Math.round(y0 + (y1 - y0) * i / n), id: 1 }] });
        await page.waitForTimeout(18);
      }
    }
    async function touchRelease() { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(750); }
    const trackInfo = (sel) => page.evaluate((s) => {
      const t = document.querySelector(s);
      if (!t) return null;
      const r = t.getBoundingClientRect();
      const host = t.closest('.pz-ig') || t.closest('.igmock') || document;
      const dots = [...host.querySelectorAll('.hf-d-dots i')];
      const cnt = host.querySelector('.hf-d-count');
      return { x: r.x, y: r.y, w: r.width, h: r.height, cw: t.clientWidth, sl: t.scrollLeft, dots: dots.length, dotOn: dots.findIndex((d) => d.classList.contains('on')), count: cnt ? cnt.textContent : null };
    }, sel);
    const flechasEnDom = () => page.evaluate(() => document.querySelectorAll('[data-hf-car-arrow], .hf-d-arrow, .car-arrow, .hs-side').length);
    const scrollY = () => page.evaluate(() => window.scrollY);

    await page.goto(BASE + '/#/app', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3500);
    await limpiarOverlays();
    await page.waitForTimeout(800);

    // D1-D3: (RE-PIN INICIO-SIN-BLOQUE-GRANDE v1435) El bloque del
    // día SALIÓ del Inicio (decisión del dueño del 30/11): el
    // carrusel grande del posteo de hoy ya no vive en el Inicio —
    // vive en su pantalla propia, y la batería de deslizamiento
    // se muda ahí. En el Inicio queda su casilla en la grilla.
    const hoySelIni = '#inicioView .pz-ig .hf-d-track';
    const tiIni = await trackInfo(hoySelIni);
    const tileHoyIni = await page.evaluate((id) => !!document.querySelector(`#inicioView .hf-tile[data-post-id="${id}"]`), hoyId);
    ok(tiIni === null && tileHoyIni, 'D1 · Inicio: sin bloque del día (ningún carrusel grande en el Inicio); el posteo de hoy está en su casilla de la grilla', JSON.stringify({ tiIni, tileHoyIni }));
    ok((await flechasEnDom()) === 0, 'D2 · Inicio: cero flechitas en el DOM');
    await page.evaluate((id) => { location.hash = '#/app/post/' + id; }, hoyId);
    await page.waitForTimeout(1200);
    const hoySel = '.apv-wrap .hf-d-track';
    let ti = await trackInfo(hoySel);
    ok(!!ti && ti.dots === 5, 'D1b · la pantalla del posteo: el carrusel del día trae sus 5 láminas con 5 puntitos', JSON.stringify(ti));
    if (ti) {
      const cy = ti.y + ti.h / 2, yBefore = await scrollY(), hashBefore = await page.evaluate(() => location.hash);
      await touchSwipe(ti.x + ti.w * 0.81, cy, ti.x + ti.w * 0.19, cy, 10);
      let t2 = await trackInfo(hoySel);
      ok(t2 && Math.abs(t2.sl - t2.cw) <= 2, 'D3 · swipe en Inicio: el track cae EXACTO en la lámina 2 (snap nativo)', JSON.stringify(t2));
      ok(t2 && t2.dotOn === 1, 'D4 · el puntito activo siguió el gesto (lámina 2)');
      ok(Math.abs((await scrollY()) - yBefore) <= 1 && (await page.evaluate(() => location.hash)) === hashBefore, 'D5 · deslizar no filtró scroll vertical ni abrió el posteo');
      await page.screenshot({ path: path.join(QA, 'inicio-tras-swipe.png') });
      await touchSwipe(ti.x + ti.w * 0.19, cy, ti.x + ti.w * 0.81, cy, 10);
      let t3 = await trackInfo(hoySel);
      ok(t3 && Math.abs(t3.sl) <= 2 && t3.dotOn === 0, 'D6 · swipe de vuelta: vuelve exacto a la lámina 1');
      // D7: gesto vertical SOBRE el carrusel — scrollea la vista, no el track
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      ti = await trackInfo(hoySel);
      const scrollersOf = (sel) => page.evaluate((s) => {
        const t = document.querySelector(s);
        const out = [{ k: 'window', v: window.scrollY }];
        let el = t;
        while (el && el !== document.body) { if (el.scrollHeight > el.clientHeight + 4) out.push({ k: (el.id || String(el.className).slice(0, 30)), v: el.scrollTop }); el = el.parentElement; }
        return out;
      }, sel);
      const sc0 = await scrollersOf(hoySel);
      await touchSwipe(ti.x + ti.w / 2, ti.y + ti.h * 0.6, ti.x + ti.w / 2, ti.y + ti.h * 0.6 - 190);
      const sc1 = await scrollersOf(hoySel);
      const t4 = await trackInfo(hoySel);
      const scrolled = sc1.some((s1) => { const s0 = sc0.find((x) => x.k === s1.k); return s0 && s1.v > s0.v + 40; });
      ok(scrolled && t4 && Math.abs(t4.sl) <= 2, 'D7 · gesto vertical sobre el carrusel: la vista scrollea y el track no se mueve', JSON.stringify({ sc0, sc1, sl: t4 && t4.sl }));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(400);
      // D8: el toque (sin deslizar) abre la pantalla del posteo
      ti = await trackInfo(hoySel);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(ti.x + ti.w / 2), y: Math.round(ti.y + ti.h / 2), id: 1 }] });
      await page.waitForTimeout(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(1600);
      const hash = await page.evaluate(() => location.hash);
      ok(hash.includes('/app/post/' + hoyId), 'D8 · tocar el carrusel (sin deslizar) no navega a ningún lado: la pantalla del posteo es esta', hash);
    }

    // D9-D12: la pantalla del posteo — deslizar lámina por lámina
    const detSel = '.apv-wrap .hf-d-track';
    await page.waitForTimeout(600);
    let di = await trackInfo(detSel);
    ok(!!di && di.dots === 5, 'D9 · detalle: el marco trae el carrusel de 5 con sus puntitos', JSON.stringify(di));
    ok((await flechasEnDom()) === 0, 'D10 · detalle: cero flechitas en el DOM');
    if (di) {
      await page.screenshot({ path: path.join(QA, 'detalle-antes.png') });
      const cy = di.y + di.h / 2;
      await touchDragHold(di.x + di.w * 0.81, cy, di.x + di.w * 0.30, cy, 10);
      await page.screenshot({ path: path.join(QA, 'detalle-mitad-de-gesto.png') });
      const mid = await trackInfo(detSel);
      ok(mid && mid.sl > 10 && mid.sl < mid.cw - 10, 'D11 · a mitad de gesto el dedo manda: el track está ENTRE láminas (sin saltos)', JSON.stringify(mid));
      // el gesto se completa como un swipe real: últimos pasos + pausa
      // breve con el dedo quieto antes de soltar (sin envión residual)
      for (let i = 1; i <= 3; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(di.x + di.w * (0.30 - 0.11 * i / 3)), y: Math.round(cy), id: 1 }] });
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(70);
      await touchRelease();
      let d2 = await trackInfo(detSel);
      ok(d2 && Math.abs(d2.sl - d2.cw) <= 2 && d2.dotOn === 1, 'D12 · al soltar, el snap cae exacto en la lámina 2 y el puntito acompaña', JSON.stringify(d2));
      await page.screenshot({ path: path.join(QA, 'detalle-despues.png') });
      for (let k = 0; k < 3; k++) { const dd = await trackInfo(detSel); await touchSwipe(dd.x + dd.w * 0.81, dd.y + dd.h / 2, dd.x + dd.w * 0.19, dd.y + dd.h / 2, 10); }
      let d5 = await trackInfo(detSel);
      ok(d5 && Math.abs(d5.sl - 4 * d5.cw) <= 2 && d5.dotOn === 4 && d5.count === '5/5', 'D13 · tres swipes más: última lámina exacta, puntito 5 y contador 5/5', JSON.stringify(d5));
      // D14: arrastre con MOUSE en el detalle — avanza una lámina y no abre nada
      const dm = await trackInfo(detSel);
      const hashD = await page.evaluate(() => location.hash);
      await page.mouse.move(dm.x + dm.w * 0.4, dm.y + dm.h / 2);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) { await page.mouse.move(dm.x + dm.w * 0.4 + (dm.w * 0.5) * i / 8, dm.y + dm.h / 2); await page.waitForTimeout(20); }
      await page.mouse.up();
      await page.waitForTimeout(800);
      let d6 = await trackInfo(detSel);
      ok(d6 && Math.abs(d6.sl - 3 * d6.cw) <= 2 && (await page.evaluate(() => location.hash)) === hashD, 'D14 · arrastre con mouse: retrocede una lámina con snap y no abre nada (click suprimido)', JSON.stringify(d6));
    }
    ok(pageErrors.length === 0, 'D15 · cero errores de página en todo el recorrido', pageErrors.join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/chromium sin excepción', String(e && e.message || e));
  } finally {
    await kill();
  }
  console.log(`\n== test-lote-carrusel-deslizar: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
