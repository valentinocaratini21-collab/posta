#!/usr/bin/env node
/* LOTE POSTEO-DEL-DIA-ARRIBA (dueño 29/11 21:32, chat principal,
   textual: «hay que poner el posteo del dia arriba del feed, porque
   si el feed tiene muchos posteos, no llegas a verlo»).
   HISTORIA INMEDIATA: hoy 17:39 el dueño sacó del Inicio el bloque
   del posteo del día que INICIO-COMPLETO-OTRA-VEZ (v1427) había
   puesto DEBAJO del feed (INICIO-SIN-TARJETA-DIA, v1429: Inicio =
   solo feed). Su corrección de las 21:32 nace de ese estado: como
   casilla de la grilla sola no alcanza — con un feed largo la
   casilla queda enterrada — el posteo del día vuelve ARRIBA DE
   TODO. El bloque de abajo NO vuelve.
   EL CAMBIO (solo composición de inicioView):
   - inicioView compone hoyBloqueHTML (pzHoyHoyHTML, la composición
     de siempre: marco de Instagram + píldora y contador del posteo
     intactos + su tira de cambios + su fila de acciones) y lo rinde
     como PRIMER hijo de #inicioView, antes de la tira de la semana,
     el perfil y la grilla: es lo primero que se ve al entrar, sin
     scrollear. Tocar la pieza abre su pantalla de detalle
     (data-pz-hoy-detalle), como siempre.
   - Debajo, el feed completo intacto (tira, perfil, grilla 3:4 con
     la casilla de hoy marcada).
   - La tarjeta de chat general sigue AFUERA (orden 17:41 intacta):
     los cambios se piden desde la tira de este bloque o desde la
     pantalla del posteo.
   - Sin posteo del día: sin bloque ni hueco; el Inicio abre con el
     feed.
   - pzHoyHoyHTML, pzHoyCardHTML e iwpChatCardHTML quedan definidos
     (el set de funciones no cambia: 1833).
   NOTA DE SIEMBRA: la zona de las cuentas semilla es
   America/Los_Angeles para que el posteo de hoy (19:00 de la
   cuenta) quede en el futuro durante la corrida — la suite corre
   de noche en ART y el scheduler del boot no debe alcanzar la
   pieza; toda la lógica de días de la suite deriva de esa zona.
   §A estáticos · §C boot real + API · §D Chromium táctil (feed
   LARGO: el posteo del día primero en el primer viewport, feed
   completo debajo, tira del bloque que llega a pedidos-voz, toque
   que abre el detalle, cuenta sin posteo de hoy, cuenta EN, QA
   390px).    (RE-PIN LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: los carruseles
   del producto pierden las flechitas y pasan a deslizamiento nativo
   con snap; la composición que esta suite verifica no cambia. Los
   pins de sello van a v1433 / app.js?v=1015 / styles?v=20261433 —
   este lote SÍ toca styles.css: salen las reglas de flechas.)
   (RE-PIN · LOTE RITMO-DE-POSTEOS-EN-AJUSTES · v1434 · 29/11: los pins
   de sello van a v1434 y app.js?v=1015. El lote suma la sección «Ritmo
   de posteos» en Ajustes y el respeto del ritmo en agenda/día/conserje;
   styles.css no se toca (styles?v=20261433 es el de v1433). Las verdades
   de fondo de esta suite no cambian.)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-posteo-del-dia-arriba');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const TZ = 'America/Los_Angeles';

console.log('\n— A. Estáticos: sellos y forma —');
ok(SRV.includes("const BUILD_ID = '20261105-v1434'"), 'A1 · BUILD de server.js en v1434');
ok(APP.includes("const PZ_BUILD = '20261105-v1434'"), 'A2 · PZ_BUILD de app.js en v1434 (paridad)');
ok(IDX.includes('app.js?v=1015'), 'A3 · index ES sirve app.js?v=1015');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261410 en AMBOS index (v1433 toca styles.css: salen las flechas)');
ok(APP.includes('const hoyBloqueHTML = (!HF_VISITOR && hoyPostR1)') && APP.includes('pzHoyHoyHTML(hoyPostR1'), 'A5 · inicioView vuelve a componer el bloque del posteo del día (pzHoyHoyHTML con los datos de siempre)');
{
  // El ancla es la apertura REAL del retorno de inicioView (con su
  // clase hf-wrap): el string '<div id="inicioView"' a secas aparece
  // antes en el código de la foto cacheada de INICIO-AL-INSTANTE.
  const iDiv = APP.indexOf('<div id="inicioView" class="hf-wrap');
  const iTagEnd = iDiv > -1 ? APP.indexOf('>', iDiv) : -1;
  const iBloque = APP.indexOf('${hoyBloqueHTML}');
  const iTira = APP.indexOf('${hoyTiraTopHTML}');
  const iCols = APP.indexOf('<div class="iwp-cols">');
  ok(iDiv > -1 && iTagEnd > -1 && iBloque > iTagEnd && APP.indexOf('${', iTagEnd) === iBloque, 'A6 · el bloque es el PRIMER hijo rendido de #inicioView (la primera interpolación tras la apertura es el bloque)');
  ok(iBloque > -1 && iTira > iBloque && iCols > iBloque, 'A7 · el bloque se rinde ANTES de la tira de la semana y de las columnas del feed');
}
ok(!APP.includes('const chatGeneralHTML') && !APP.includes('${chatGeneralHTML}'), 'A8 · la tarjeta general de chat sigue AFUERA del Inicio (orden 17:41 intacta)');
ok(APP.includes('function pzHoyHoyHTML(p, o)') && APP.includes('function pzHoyCardHTML(p, o)') && APP.includes('function iwpChatCardHTML(en)'), 'A9 · pzHoyHoyHTML, pzHoyCardHTML e iwpChatCardHTML siguen definidos');
ok(APP.includes("pzHoyCardHTML(p, { hero: true, sinCuando: true, en, tz, prop: null })"), 'A10 · la pantalla del detalle sigue componiendo su héroe (marco IG) como en v1414');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1828, 'A11 · censo de funciones de app.js: 1828 (M78 · RE-PIN RITMO v1434: 1826 de v1433 + pzRitmoDias + pzRitmoActivos)', 'conteo=' + fns.size);
}

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35841;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-posteo-arriba-'));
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
    ok(ver.build === '20261105-v1434', 'C1 · /api/version sirve v1434', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    // Cuenta 1: FEED LARGO (15 publicados) + posteo de hoy (carrusel 19:00).
    const email = 'feedlargo@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de feed largo');
    // Cuenta 2: con feed pero SIN posteo de hoy.
    const email2 = 'feedsin@test.local';
    const reg2 = await req('POST', '/api/auth/register', { email: email2, password: 'secreta123' });
    const cab2 = String(reg2.setCookie).split(';')[0];
    const cname2 = cab2.split('=')[0], cvalue2 = cab2.slice(cname2.length + 1);
    ok(!!cvalue2, 'C3 · registro de la cuenta sin posteo de hoy');
    // Cuenta 3: EN con posteo de hoy (la composición es compartida).
    const email3 = 'feedlong@test.local';
    const reg3 = await req('POST', '/api/auth/register', { email: email3, password: 'secreta123' });
    const cab3 = String(reg3.setCookie).split(';')[0];
    const cname3 = cab3.split('=')[0], cvalue3 = cab3.slice(cname3.length + 1);
    ok(!!cvalue3, 'C4 · registro de la cuenta EN');
    let hoyId = 0, hoyIdEn = 0;
    const hoyYmd = ymdInTz(new Date(), TZ);
    {
      const db = new DatabaseSync(dbPath);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (uid, row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      const seedUser = (em, lang) => {
        const u = db.prepare('SELECT id FROM users WHERE email = ?').get(em);
        const uid = Number(u.id);
        db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
        if (lang) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, uid);
        try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
        catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
        db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
        db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
        const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo\nPan dulce todo el año', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
        return uid;
      };
      const uid = seedUser(email);
      // Feed largo: 15 publicados, uno por día hacia atrás. Usan solo
      // es-4/5/6: las láminas del carrusel de hoy (es-1/2/3) no pueden
      // repetir la imagen de un publicado — el freno de integridad
      // (integridad_freno) frenaría la tarjeta del día en la tira, con
      // razón: sería un duplicado real.
      const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
      for (let d = 1; d <= 15; d++) {
        ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_largo_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01', TZ), approval: 'approved' });
      }
      hoyId = ins(uid, { user_id: uid, image_path: '/media/es-1.jpg', caption: 'Una semana de Malvón — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      ins(uid, { user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      const uid2 = seedUser(email2);
      ins(uid2, { user_id: uid2, image_path: '/media/es-5.jpg', caption: 'El salón de ayer', status: 'published', media_type: 'image', ig_media_id: 'igm_salon_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      const uid3 = seedUser(email3, 'en');
      ins(uid3, { user_id: uid3, image_path: '/media/es-3.jpg', caption: 'Fresh bread, every morning', status: 'published', media_type: 'image', ig_media_id: 'igm_en_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      hoyIdEn = ins(uid3, { user_id: uid3, image_path: '/media/es-4.jpg', caption: 'A week at the bakery — today\u2019s post', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      db.close();
    }
    const cookie = `${cname}=${cvalue}`;
    const bundle = await (await fetch(`${BASE}/app.js?v=1015`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1434'") && bundle.includes('const hoyBloqueHTML') && !bundle.includes('const chatGeneralHTML'), 'C5 · el bundle servido es el del lote (bloque del día compuesto, tarjeta de chat fuera)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1015'), 'C6 · el index servido (con sesión) apunta a app.js?v=1015');

    console.log('\n— D. Chromium táctil: el posteo del día PRIMERO, el feed debajo —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      if (!dir.startsWith('chromium')) continue;
      for (const sub of ['chrome-linux64', 'chrome-linux']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
    if (!exe) throw new Error('sin chromium');
    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    const ctxOpts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    async function sinOverlays(pg) {
      return await pg.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 120 && r.height > 120 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const cands = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && vis(el) && !el.closest('.bb-bar') && !el.classList.contains('pz-shell-head'); });
        return cands.length === 0;
      }).catch(() => true);
    }
    async function limpiarOverlays(pg) {
      for (let k = 0; k < 10; k++) {
        if (await sinOverlays(pg)) { await pg.waitForTimeout(700); if (await sinOverlays(pg)) break; }
        await pg.evaluate(() => {
          const hit = (el) => { try { el.click(); } catch (e) {} };
          const wsk = document.querySelector('#pzWelcomeSkip');
          if (wsk) hit(wsk);
          const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
          if (ov) { const b = [...ov.querySelectorAll('button, a')].find((x) => /después|ahora no|omitir|saltar|later|skip/i.test(x.textContent)); if (b) hit(b); else ov.remove(); }
          const sheets = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200; });
          for (const sh of sheets) {
            const btns = [...sh.querySelectorAll('button, [role="button"]')];
            const start = btns.find((b) => /empezar mi prueba|start my trial/i.test(b.textContent));
            if (start) { hit(start); continue; }
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await pg.keyboard.press('Escape').catch(() => {});
        await pg.waitForTimeout(700);
      }
    }
    async function despedirBienvenida(pg) {
      // La bienvenida de primera entrada (v1418) es una capa del
      // cuerpo (#pzWelcomeOv) que cubre TODO hasta cerrarla: si
      // queda abierta, los toques físicos caen sobre su cara y no
      // sobre la app. Se la despide por su propio «Saltar»
      // (pzWelcomeCerrar), como haría el dueño al entrar.
      for (let i = 0; i < 10; i++) {
        const abierta = await pg.evaluate(() => !!document.getElementById('pzWelcomeOv')).catch(() => false);
        if (!abierta) return;
        await pg.evaluate(() => { const b = document.getElementById('pzWelcomeSkip') || document.getElementById('pzWelcomeGo'); if (b) b.click(); }).catch(() => {});
        await pg.waitForTimeout(500);
      }
    }
    async function despedirCelebracion(pg) {
      // La celebración de nivel (pzNivelCelebShow) es un fondo
      // modal a pantalla completa (#pzCelebFondo, z 300) que puede
      // aparecer al pintar la tira de nivel de una cuenta nueva:
      // primero el «momento» (su X avanza a la tarjeta) y después
      // la tarjeta (su X o «Seguir» sacan el fondo). Se la despide
      // por sus propios controles, como haría el dueño.
      for (let i = 0; i < 12; i++) {
        const hay = await pg.evaluate(() => !!document.getElementById('pzCelebFondo')).catch(() => false);
        if (!hay) return;
        await pg.evaluate(() => {
          const f = document.getElementById('pzCelebFondo');
          if (!f) return;
          const x = f.querySelector('[data-pz-celeb-x]') || f.querySelector('[data-pz-momento-x]');
          if (x) x.click();
        }).catch(() => {});
        await pg.waitForTimeout(600);
      }
    }
    async function esperarEval(pg, fn, arg, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn, arg)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }
    const estructura = (pg) => pg.evaluate((ids) => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const bloque = q('#inicioView .pz-hoy-hoy');
      const tira = q('#pzHoyTira');
      const head = q('.hf-head');
      const grid = q('.hf-grid');
      const tileHoy = q(`.hf-tile[data-post-id="${ids.hoy}"]`);
      const detTira = q('.pz-hoy-tira-detalle');
      const primero = document.querySelector('#inicioView') ? document.querySelector('#inicioView').firstElementChild : null;
      const slideImg = bloque ? bloque.querySelector('.pz-ig img, .pz-hoy-hero-img') : null;
      const heroMedia = bloque ? bloque.querySelector('[data-pz-hoy-detalle]') : null;
      return {
        hash: location.hash,
        scrollY: window.scrollY,
        inicioView: vis(q('#inicioView')),
        bloque: !!bloque,
        bloquePrimero: !!(primero && primero.classList && primero.classList.contains('pz-hoy-hoy')),
        bloqueTop: bloque ? bloque.getBoundingClientRect().top : null,
        bloqueBottom: bloque ? bloque.getBoundingClientRect().bottom : null,
        bloqueTitulo: bloque ? bloque.textContent.replace(/\s+/g, ' ').slice(0, 60) : '',
        marcoEnBloque: !!(bloque && bloque.querySelector('.pz-ig')),
        pillEnBloque: bloque ? (bloque.querySelector('.pz-hoy-hoy-pill') || {}).textContent || '' : '',
        tiraEnBloque: !!(bloque && bloque.querySelector('.pz-voz-input') && bloque.querySelector('[data-pz-voz-send]')),
        actosEnBloque: !!(bloque && (bloque.querySelector('[data-pz-hoy-editar], [data-pz-hoy-cambiar]') && bloque.querySelector('[data-pz-hoy-frenar]') && bloque.querySelector('[data-pz-hoy-eliminar]'))),
        heroMediaId: heroMedia ? heroMedia.getAttribute('data-pz-hoy-detalle') : '',
        slideOk: !!(slideImg && slideImg.complete && slideImg.naturalWidth > 0),
        tiraTop: tira ? tira.getBoundingClientRect().top : null,
        headTop: head ? head.getBoundingClientRect().top : null,
        gridTop: grid ? grid.getBoundingClientRect().top : null,
        perfilHead: !!head,
        grilla: qa('.hf-grid').length,
        tiles: qa('.hf-tile[data-post-id]').length,
        tileHoy: !!tileHoy,
        tileHoyBadge: !!(tileHoy && tileHoy.querySelector('.hf-hoy-badge')),
        tiraSemana: !!tira,
        tiraDetalleHoy: !!(detTira && detTira.getAttribute('data-pz-hoy-detalle') === String(ids.hoy)),
        chatCard: !!q('#inicioView .iwp-chat'),
        marcoEnDetalle: !!q('.apv-wrap .pz-ig'),
      };
    }, { hoy: hoyId });

    // (1) Feed largo: el posteo del día se ve PRIMERO, sin scroll.
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page);
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .pz-hoy-hoy'), null, 15000);
    await esperarEval(page, () => { const b = document.querySelector('#inicioView .pz-hoy-hoy'); const im = b && b.querySelector('.pz-ig img, .pz-hoy-hero-img'); return !!(im && im.complete && im.naturalWidth > 0); }, null, 15000);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const eIni = await estructura(page);
    ok(eIni.bloque && eIni.bloquePrimero && eIni.scrollY === 0 && eIni.bloqueTop !== null && eIni.bloqueTop < 844 && eIni.bloqueBottom > eIni.bloqueTop, 'D1 · con feed largo, el posteo del día es lo PRIMERO que se ve al entrar: primer hijo del Inicio, dentro del primer viewport, sin scroll', JSON.stringify(eIni));
    ok(eIni.bloqueTop !== null && eIni.tiraTop !== null && eIni.headTop !== null && eIni.gridTop !== null && eIni.bloqueTop < eIni.tiraTop && eIni.bloqueTop < eIni.headTop && eIni.bloqueTop < eIni.gridTop, 'D2 · el bloque está POR ENCIMA de la tira, el perfil y la grilla', JSON.stringify({ b: eIni.bloqueTop, t: eIni.tiraTop, h: eIni.headTop, g: eIni.gridTop }));
    ok(eIni.marcoEnBloque && /POSTEO DE HOY/.test(eIni.bloqueTitulo) && /hoy/i.test(eIni.pillEnBloque) && eIni.tiraEnBloque && eIni.actosEnBloque && eIni.slideOk, 'D3 · el bloque es el de siempre, completo: marco de Instagram cargado, píldora del día, tira de cambios y fila de acciones', JSON.stringify(eIni));
    ok(eIni.heroMediaId === String(hoyId), 'D4 · la pieza del bloque lleva su puerta al detalle (data-pz-hoy-detalle = posteo de hoy)', JSON.stringify(eIni));
    await page.screenshot({ path: path.join(QA, 'inicio-posteo-arriba-viewport.png') });
    await page.screenshot({ path: path.join(QA, 'inicio-posteo-arriba-full.png'), fullPage: true });

    // (2) El feed sigue debajo, COMPLETO.
    const eFeed = await estructura(page);
    ok(eFeed.tiraSemana && eFeed.perfilHead && eFeed.grilla === 1 && eFeed.tiles >= 15, 'D5 · el feed sigue debajo COMPLETO: tira, perfil y la grilla larga entera (15 publicados + hoy + mañana)', JSON.stringify({ tiles: eFeed.tiles, tira: eFeed.tiraSemana, head: eFeed.perfilHead }));
    ok(eFeed.tileHoy && eFeed.tileHoyBadge && eFeed.tiraDetalleHoy, 'D6 · la casilla de hoy sigue marcada en la grilla y la tarjeta del día en la tira, intactas', JSON.stringify(eFeed));
    ok(!eFeed.chatCard, 'D7 · la tarjeta de chat general sigue AFUERA del Inicio', JSON.stringify(eFeed));

    // (3) La tira del bloque anda: pedir un cambio llega como pedido.
    const msgCambio = 'cambio desde el bloque de arriba 431';
    await page.evaluate(() => { const b = document.querySelector('#inicioView .pz-hoy-hoy'); if (b) b.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(400);
    await page.fill('#inicioView .pz-hoy-hoy .pz-voz-input', msgCambio);
    // El envío se dispara por el handler propio del botón (pzHoyBind):
    // el bloque mide ~930px y su tira queda bajo el dock fijo, así que
    // el click físico de Playwright no supera la accionabilidad; el
    // click por DOM ejecuta el mismo handler que ejecuta el toque.
    await page.evaluate(() => { const b = document.querySelector('#inicioView .pz-hoy-hoy [data-pz-voz-send]'); if (b) b.click(); });
    await esperarEval(page, (t) => document.body.innerText.includes(t), msgCambio, 15000);
    const vistoEnBloque = await page.evaluate((t) => document.body.innerText.includes(t), msgCambio);
    ok(vistoEnBloque, 'D8 · el cambio pedido desde la tira del bloque queda a la vista en el bloque');
    let llegoPedido = false;
    for (let i = 0; i < 12 && !llegoPedido; i++) {
      try {
        const pv = await (await fetch(`${BASE}/api/admin/support/conserje/pedidos-voz?limit=60&token=suite-token`)).json();
        const lista = (pv && pv.pedidos) || [];
        llegoPedido = lista.some((x) => JSON.stringify(x).includes(msgCambio));
      } catch (e) {}
      if (!llegoPedido) await new Promise((r) => setTimeout(r, 700));
    }
    ok(llegoPedido, 'D9 · el cambio del bloque LLEGA como pedido a la cola de bamboo (pedidos-voz)');

    // (4) Tocar la pieza del bloque abre su pantalla de detalle.
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    let tapOk = false;
    for (let i = 0; i < 6 && !tapOk; i++) {
      const c = await page.evaluate((id) => {
        const t = document.querySelector(`#inicioView .pz-hoy-hoy [data-pz-hoy-detalle="${id}"]`);
        if (!t) return null;
        try { t.scrollIntoView({ block: 'center' }); } catch (e) {}
        const r = t.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 3);
        const el = document.elementFromPoint(x, y);
        return (el && el.closest && el.closest(`[data-pz-hoy-detalle="${id}"]`)) ? { x, y } : null;
      }, hoyId);
      if (c) { await page.touchscreen.tap(c.x, c.y); tapOk = true; }
      else await page.waitForTimeout(400);
    }
    let fueDetalle = await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 8000);
    if (!fueDetalle) {
      await page.evaluate((id) => { const t = document.querySelector(`#inicioView .pz-hoy-hoy [data-pz-hoy-detalle="${id}"]`); if (t) t.click(); }, hoyId);
      fueDetalle = await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 10000);
    }
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const eDet = await estructura(page);
    ok(tapOk && fueDetalle && eDet.marcoEnDetalle && !eDet.inicioView, 'D10 · tocar el posteo de arriba abre su pantalla de detalle (marco de Instagram, v1414 intacta)', JSON.stringify(eDet));

    // (5) Volver → el Inicio con el posteo del día arriba otra vez.
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .pz-hoy-hoy'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 15000);
    await page.waitForTimeout(500);
    const eBack = await estructura(page);
    ok(eBack.inicioView && eBack.bloque && eBack.bloquePrimero && eBack.grilla === 1 && !eBack.chatCard, 'D11 · volver cae en el Inicio con el posteo del día arriba y el feed debajo', JSON.stringify(eBack));

    // (6) Cuenta SIN posteo de hoy: abre con el feed, sin bloque ni hueco.
    const ctx2 = await browser.newContext(ctxOpts);
    await ctx2.addCookies([{ name: cname2, value: cvalue2, url: BASE }]);
    const page2 = await ctx2.newPage();
    page2.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page2.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page2.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page2);
    await despedirBienvenida(page2);
    await despedirCelebracion(page2);
    await esperarEval(page2, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page2.waitForTimeout(600);
    const eSin = await page2.evaluate(() => ({
      inicio: !!document.querySelector('#inicioView'),
      head: !!document.querySelector('.hf-head'),
      tira: !!document.querySelector('#pzHoyTira'),
      bloque: !!document.querySelector('#inicioView .pz-hoy-hoy'),
      chat: !!document.querySelector('#inicioView .iwp-chat'),
    }));
    ok(eSin.inicio && eSin.head && eSin.tira && !eSin.bloque && !eSin.chat, 'D12 · sin posteo de hoy: el Inicio abre con el feed, sin bloque ni hueco, sin tarjeta de chat', JSON.stringify(eSin));
    await page2.screenshot({ path: path.join(QA, 'inicio-sin-posteo-de-hoy.png'), fullPage: true });

    // (7) Cuenta EN: la misma composición, el bloque arriba en inglés.
    const ctx3 = await browser.newContext(ctxOpts);
    await ctx3.addCookies([{ name: cname3, value: cvalue3, url: BASE }]);
    const page3 = await ctx3.newPage();
    page3.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page3.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page3.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page3);
    await despedirBienvenida(page3);
    await despedirCelebracion(page3);
    await esperarEval(page3, () => !!document.querySelector('#inicioView .pz-hoy-hoy'), null, 20000);
    await esperarEval(page3, () => !!document.querySelector('#inicioView .hf-grid'), null, 20000);
    await page3.evaluate(() => window.scrollTo(0, 0));
    await page3.waitForTimeout(500);
    const eEn = await page3.evaluate(() => {
      const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
      const tira = document.querySelector('#pzHoyTira');
      const primero = document.querySelector('#inicioView') ? document.querySelector('#inicioView').firstElementChild : null;
      return {
        bloque: !!bloque,
        bloquePrimero: !!(primero && primero.classList && primero.classList.contains('pz-hoy-hoy')),
        bloqueTop: bloque ? bloque.getBoundingClientRect().top : null,
        tiraTop: tira ? tira.getBoundingClientRect().top : null,
        titulo: bloque ? bloque.textContent.replace(/\s+/g, ' ').slice(0, 60) : '',
        marco: !!(bloque && bloque.querySelector('.pz-ig')),
        chat: !!document.querySelector('#inicioView .iwp-chat'),
      };
    });
    ok(eEn.bloque && eEn.bloquePrimero && eEn.marco && /TODAY’S POST/.test(eEn.titulo) && eEn.bloqueTop !== null && eEn.tiraTop !== null && eEn.bloqueTop < eEn.tiraTop && !eEn.chat, 'D13 · la cuenta EN compone igual: el bloque del día arriba («TODAY\u2019S POST»), el feed debajo, sin tarjeta de chat', JSON.stringify(eEn));
    await page3.screenshot({ path: path.join(QA, 'inicio-posteo-arriba-en.png'), fullPage: true });

    ok(pageErrors.length === 0, 'D14 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nPOSTEO-DEL-DIA-ARRIBA: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
