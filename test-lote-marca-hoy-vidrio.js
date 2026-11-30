#!/usr/bin/env node
/* LOTE MARCA-HOY-VIDRIO (decisión FINAL del dueño 30/11 19:14,
   chat Posty CM: hoja de mocks hoy-pastillita-moderna-2026-11-30
   .jpg → eligió la opción 2 «Vidrio (glass)»).
   HISTORIA: la píldora celeste original (.hf-hoy-badge) quedó
   vetada (sangraba por el borde de la casilla y el color no le
   gustó); la BARRA MARINO de borde a borde del v1440 también
   quedó VETADA el mismo 30/11 a la tarde: «parece parte de la
   imagen» — se funde con el fondo marino de la portada. NO
   revive ninguna de las dos formas.
   EL CAMBIO:
   - La marca del posteo del día en las casillas de la grilla
     pasa a ser una PASTILLITA FLOTANTE DE VIDRIO (.hf-hoy-pill):
     translúcida con blur de fondo (backdrop-filter), borde fino
     blanco, sombra suave, CENTRADA al pie de la casilla con AIRE
     a los bordes (no de borde a borde), para que se lea como UI
     de la app sobre cualquier foto.
   - El texto sigue siendo «HOY · HH:MM» (EN: «TODAY · HH:MM»)
     desde el scheduled_at REAL del posteo en la zona de la
     cuenta (misma fuente que v1440/HORA-DEL-NEGOCIO): la cuenta
     EN de esta suite postea a las 18:30 y su pastilla tiene que
     decir «TODAY · 18:30». Sin scheduled_at válido, solo
     «HOY»/«TODAY» (jamás una hora inventada).
   - La chapita de día+hora de la franja sigue sin pintarse en
     la casilla de hoy; el borde dorado de la casilla del día no
     se toca.
   - ACEPTACIÓN VISUAL del lote: la pastilla se captura sobre la
     portada OSCURA de la cuenta ES (la portada marino de «Te
     escriben. Respondemos.») y sobre la portada CLARA de la
     cuenta EN (la «Torta de Pera», crema y plato blanco al pie):
     en las dos se tiene que leer como UI flotante, con el texto
     entero y legible.
   §A estáticos · §C boot real + API · §D Chromium (pastilla
   entera y flotante en la grilla real ES y EN, vidrio medido por
   estilo computado, texto completo; ni la barra ni la píldora
   existen en ninguna superficie; el detalle del posteo se abre
   intacto).
   NOTA DE SIEMBRA: zona America/Los_Angeles para que el posteo
   de hoy (19:00 / 18:30 de la cuenta) quede en el futuro durante
   la corrida.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-marca-hoy-vidrio');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const TZ = 'America/Los_Angeles';
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('\n— A. Estáticos: sellos, forma y censos —');
ok(SRV.includes("const BUILD_ID = '20261105-v1447'"), 'A1 · BUILD de server.js en v1447');
ok(APP.includes("const PZ_BUILD = '20261105-v1447'"), 'A2 · PZ_BUILD de app.js en v1447 (paridad)');
ok(IDX.includes('app.js?v=1027'), 'A3 · index ES sirve app.js?v=1027');
ok(IDX.includes('styles.css?v=20261447') && IDXEN.includes('styles.css?v=20261447'), 'A4 · styles?v=20261447 en AMBOS index (este lote toca styles.css)');
ok(cnt(APP, 'hf-hoy-pill') === 1 && cnt(APP, 'hf-hoy-bar') === 0 && cnt(APP, 'hf-hoy-badge') === 0, 'A5 · app.js: la pastilla aparece en UN solo punto de render (homeTileHTML); la barra vetada y la píldora vetada no existen más');
{
  const i0 = APP.indexOf('let hoyBadge');
  const i1 = APP.indexOf('const nuevoBadge', i0);
  const bloque = (i0 > -1 && i1 > i0) ? APP.slice(i0, i1) : '';
  ok(bloque.includes('scheduled_at') && bloque.includes('pcParseDate') && bloque.includes('hour12: false') && !bloque.includes('19:00') && !bloque.includes("'19") && !bloque.includes('· 19'), 'A6 · la hora de la pastilla se computa del scheduled_at real del posteo (sin literal de hora en el bloque de la marca)');
}
{
  const i = CSS.indexOf('.hf-hoy-pill{');
  const regla = i > -1 ? CSS.slice(i, CSS.indexOf('}', i)) : '';
  ok(regla.includes('position:absolute') && regla.includes('left:50%') && regla.includes('translateX(-50%)') && regla.includes('border-radius:999px') && regla.includes('color:#fff') && regla.includes('text-align:center'), 'A7 · CSS: la pastilla es una cápsula (border-radius:999px) centrada (left:50% + translateX(-50%)) flotando al pie, texto blanco centrado');
  ok(regla.includes('backdrop-filter:blur(') && regla.includes('border:1px solid rgba(255,255,255') && regla.includes('box-shadow:'), 'A8 · CSS: la pastilla es VIDRIO — blur de fondo (backdrop-filter), borde fino blanco translúcido y sombra suave');
  ok(!regla.includes('left:0') && !regla.includes('right:0') && !regla.includes('background:#0A1E33'), 'A9 · CSS: la pastilla NO es de borde a borde ni marino sólido (la forma vetada no revive ni en la regla nueva)');
  ok(!CSS.includes('hf-hoy-bar') && !CSS.includes('hf-hoy-badge'), 'A10 · CSS: las reglas de la barra y de la píldora salieron');
}
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1829, 'A11 · censo de funciones de app.js: 1829 (M78 · el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
ok(cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'scroll-snap-type') === 3, 'A12 · frente CARRUSEL intacto en app.js (flecha 14 · pzCar 5 · scroll-snap-type 3, por ocurrencias)');
ok(cnt(APP, 'ritmo_dias') === 2 && cnt(SRV, 'ritmo_dias') === 6, 'A13 · frente RITMO intacto (ritmo_dias 2 en app.js · 6 en server.js)');
ok(cnt(APP, 'pzInicio') === 28, 'A14 · frente INICIO intacto (pzInicio 28 en app.js)');
ok(cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'creado_en_revision') === 4, 'A15 · frente ADS intacto en server.js (pausar-impulso 3 · creado_en_revision 4)');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'stampFounder') === 6, 'A16 · frentes HORA y PUERTA/FUNDADOR intactos en server.js (hora_posteo 8 · stampFounder 6)');
ok(APP.includes('function homeTileHTML(t, i)') && APP.includes('hf-tile-next'), 'A17 · homeTileHTML y el marco dorado del próximo (hf-tile-next) siguen definidos');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35881;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-hoy-vidrio-'));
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
    ok(ver.build === '20261105-v1447', 'C1 · /api/version sirve v1447', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const mkCuenta = async (email) => {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const cab = String(reg.setCookie).split(';')[0];
      const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
      return { cname, cvalue };
    };
    const c1 = await mkCuenta('vidriohoy@test.local');
    ok(!!c1.cvalue, 'C2 · registro de la cuenta ES (posteo de hoy 19:00, portada OSCURA)');
    const c2 = await mkCuenta('vidriosin@test.local');
    ok(!!c2.cvalue, 'C3 · registro de la cuenta sin posteo de hoy');
    const c3 = await mkCuenta('vidriotoday@test.local');
    ok(!!c3.cvalue, 'C4 · registro de la cuenta EN (posteo de hoy 18:30, portada CLARA)');
    let hoyId = 0, mananaId = 0, hoyIdEn = 0;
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
      const uid = seedUser('vidriohoy@test.local');
      const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
      for (let d = 1; d <= 15; d++) {
        ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_vidrio_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01', TZ), approval: 'approved' });
      }
      hoyId = ins(uid, { user_id: uid, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      mananaId = ins(uid, { user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      const uid2 = seedUser('vidriosin@test.local');
      ins(uid2, { user_id: uid2, image_path: '/media/es-5.jpg', caption: 'El salón de ayer', status: 'published', media_type: 'image', ig_media_id: 'igm_vidrio_salon', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      const uid3 = seedUser('vidriotoday@test.local', 'en');
      ins(uid3, { user_id: uid3, image_path: '/media/es-3.jpg', caption: 'Fresh bread, every morning', status: 'published', media_type: 'image', ig_media_id: 'igm_vidrio_en_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      hoyIdEn = ins(uid3, { user_id: uid3, image_path: '/media/es-4.jpg', caption: 'A week at the bakery — today\u2019s post', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '18:30', TZ), approval: 'auto', redo_left: 2 });
      db.close();
    }
    const cookie = `${c1.cname}=${c1.cvalue}`;
    const bundle = await (await fetch(`${BASE}/app.js?v=1027`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1447'") && bundle.includes('hf-hoy-pill') && !bundle.includes('hf-hoy-bar') && !bundle.includes('hf-hoy-badge'), 'C5 · el bundle servido es el del lote (pastilla sí; barra y píldora no)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1027') && idxHtml.includes('styles.css?v=20261447'), 'C6 · el index servido (con sesión) apunta a app.js?v=1027 y styles.css?v=20261447');

    console.log('\n— D. Chromium: la pastilla de vidrio en la grilla real, flotante —');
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
      for (let i = 0; i < 10; i++) {
        const abierta = await pg.evaluate(() => !!document.getElementById('pzWelcomeOv')).catch(() => false);
        if (!abierta) return;
        await pg.evaluate(() => { const b = document.getElementById('pzWelcomeSkip') || document.getElementById('pzWelcomeGo'); if (b) b.click(); }).catch(() => {});
        await pg.waitForTimeout(500);
      }
    }
    async function despedirCelebracion(pg) {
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
    const medirPastilla = (pg, id) => pg.evaluate((pid) => {
      const tile = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${pid}"]`);
      if (!tile) return { tile: false };
      const tr = tile.getBoundingClientRect();
      const pill = tile.querySelector('.hf-hoy-pill');
      const out = {
        tile: true,
        primera: (() => { const t0 = document.querySelector('#inicioView .hf-grid .hf-tile[data-post-id]'); return t0 ? t0.getAttribute('data-post-id') : ''; })(),
        barraEnTile: !!tile.querySelector('.hf-hoy-bar'),
        badgeEnTile: !!tile.querySelector('.hf-hoy-badge'),
        barraEnInicio: !!document.querySelector('#inicioView .hf-hoy-bar'),
        badgeEnInicio: !!document.querySelector('#inicioView .hf-hoy-badge'),
        chipEnTile: !!tile.querySelector('.hf-chip'),
        esNext: tile.classList.contains('hf-tile-next'),
        tileRect: { l: tr.left, r: tr.right, t: tr.top, b: tr.bottom, w: tr.width, h: tr.height },
        pill: null,
      };
      if (pill) {
        const br = pill.getBoundingClientRect();
        const cs = getComputedStyle(pill);
        out.pill = {
          texto: pill.textContent.replace(/\s+/g, ' ').trim(),
          rect: { l: br.left, r: br.right, t: br.top, b: br.bottom, w: br.width, h: br.height },
          bg: cs.backgroundColor, color: cs.color,
          backdrop: cs.backdropFilter || cs.webkitBackdropFilter || '',
          bordeW: cs.borderTopWidth, bordeColor: cs.borderTopColor,
          radio: cs.borderTopLeftRadius,
          sombra: cs.boxShadow,
          desbordaTexto: pill.scrollWidth > pill.clientWidth + 1,
        };
      }
      const csT = getComputedStyle(tile);
      out.outline = { color: csT.outlineColor, width: csT.outlineWidth };
      out.borde = { color: csT.borderTopColor, width: csT.borderTopWidth };
      out.clases = tile.className;
      return out;
    }, id);
    const esVidrio = (pill) => {
      if (!pill) return false;
      const m = /rgba?\(([^)]+)\)/.exec(pill.bg || '');
      const alpha = m ? (m[1].split(',').length === 4 ? parseFloat(m[1].split(',')[3]) : 1) : 1;
      return /blur\(/.test(pill.backdrop || '') && alpha < 1 && pill.color === 'rgb(255, 255, 255)' && pill.bordeW === '1px' && parseFloat(pill.radio) >= 10 && pill.sombra && pill.sombra !== 'none';
    };
    const flotaCentrada = (m) => {
      if (!m.pill) return false;
      const p = m.pill.rect, t = m.tileRect;
      const aireIzq = p.l - t.l, aireDer = t.r - p.r, airePie = t.b - p.b;
      const centroPill = (p.l + p.r) / 2, centroTile = (t.l + t.r) / 2;
      return aireIzq >= 5 && aireDer >= 5 && airePie >= 3 && airePie <= 20 && Math.abs(centroPill - centroTile) <= 3 && p.t >= t.t && p.w < t.w;
    };

    // (1) ES · portada OSCURA: la primera casilla es la de hoy y su
    // marca es la pastilla de vidrio flotante.
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addCookies([{ name: c1.cname, value: c1.cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page);
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page.waitForTimeout(800);
    const mEs = await medirPastilla(page, hoyId);
    ok(mEs.tile && mEs.primera === String(hoyId) && !!mEs.pill, 'D1 · la PRIMERA casilla de la grilla es el posteo de hoy y lleva la pastilla de vidrio', JSON.stringify(mEs));
    ok(mEs.pill && mEs.pill.texto === 'HOY · 19:00', 'D2 · el texto de la pastilla es «HOY · 19:00» entero (la hora real del posteo)', JSON.stringify(mEs.pill));
    ok(flotaCentrada(mEs), 'D3 · la pastilla FLOTA CENTRADA al pie: aire real a izquierda, derecha y al pie (no toca ningún borde, no es de borde a borde)', JSON.stringify({ pill: mEs.pill && mEs.pill.rect, tile: mEs.tileRect }));
    ok(esVidrio(mEs.pill) && !mEs.pill.desbordaTexto, 'D4 · la pastilla es VIDRIO medido: fondo translúcido con blur activo, borde fino de 1px, radio de cápsula, sombra presente, texto blanco sin recorte', JSON.stringify(mEs.pill));
    ok(!mEs.barraEnTile && !mEs.badgeEnTile && !mEs.barraEnInicio && !mEs.badgeEnInicio, 'D5 · ni la barra marino ni la píldora celeste existen en la casilla de hoy ni en todo el Inicio (formas vetadas)');
    ok(!mEs.chipEnTile, 'D6 · la casilla de hoy no duplica la chapita de día+hora de la franja (el dato vive en la pastilla)', JSON.stringify(mEs));
    ok((mEs.esNext || /hf-carta-magia/.test(mEs.clases || '')) && ((mEs.borde.color === 'rgba(254, 193, 77, 0.9)' && mEs.borde.width === '2px') || (mEs.outline.color === 'rgb(254, 193, 77)' && mEs.outline.width === '2px')), 'D7 · el marco dorado de la casilla del día se mantiene como estaba (borde de la carta u outline del próximo, dorado #FEC14D de 2px)', JSON.stringify({ borde: mEs.borde, outline: mEs.outline, clases: mEs.clases }));
    {
      const mananaMarca = await page.evaluate((id) => {
        const els = [...document.querySelectorAll(`#inicioView [data-post-id="${id}"]`)];
        return { n: els.length, conPastilla: els.some((e) => e.querySelector && e.querySelector('.hf-hoy-pill')), conBarra: els.some((e) => e.querySelector && e.querySelector('.hf-hoy-bar')), conPildora: els.some((e) => e.querySelector && e.querySelector('.hf-hoy-badge')) };
      }, mananaId);
      ok(!mananaMarca.conPastilla && !mananaMarca.conBarra && !mananaMarca.conPildora, 'D8 · el posteo de mañana no lleva la marca del día en ninguna superficie del Inicio', JSON.stringify(mananaMarca));
    }
    await page.evaluate((id) => { const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`); if (t) t.scrollIntoView({ block: 'center' }); }, hoyId);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(QA, 'inicio-vidrio-es.png') });
    {
      const clip = await page.evaluate((id) => {
        const g = document.querySelector('#inicioView .hf-grid');
        const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`);
        if (!g || !t) return null;
        const gr = g.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return { x: Math.max(0, gr.left), y: Math.max(0, tr.top - 8), width: Math.min(390, gr.width), height: Math.min(844, tr.height + 190) };
      }, hoyId);
      if (clip && clip.width > 50 && clip.height > 50) await page.screenshot({ path: path.join(QA, 'grilla-vidrio-es-detalle.png'), clip });
    }

    // (2) Tocar la casilla de hoy abre su detalle intacto.
    let tapOk = false;
    for (let i = 0; i < 6 && !tapOk; i++) {
      const c = await page.evaluate((id) => {
        const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`);
        if (!t) return null;
        try { t.scrollIntoView({ block: 'center' }); } catch (e) {}
        const r = t.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        const el = document.elementFromPoint(x, y);
        return (el && el.closest && el.closest(`.hf-tile[data-post-id="${id}"]`)) ? { x, y } : null;
      }, hoyId);
      if (c) { await page.touchscreen.tap(c.x, c.y); tapOk = true; }
      else await page.waitForTimeout(400);
    }
    let fueDetalle = await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 8000);
    if (!fueDetalle) {
      await page.evaluate((id) => { const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`); if (t) t.click(); }, hoyId);
      fueDetalle = await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 10000);
    }
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const detOk = await page.evaluate(() => !!document.querySelector('.apv-wrap .pz-ig'));
    ok(tapOk && fueDetalle && detOk, 'D9 · tocar la casilla de hoy abre su pantalla de detalle (marco de Instagram intacto)', JSON.stringify({ tapOk, fueDetalle, detOk }));
    await page.click('.apv-back').catch(() => {});
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);

    // (3) Cuenta SIN posteo de hoy: ninguna casilla lleva la marca.
    const ctx2 = await browser.newContext(ctxOpts);
    await ctx2.addCookies([{ name: c2.cname, value: c2.cvalue, url: BASE }]);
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
      pastilla: !!document.querySelector('#inicioView .hf-hoy-pill'),
      barra: !!document.querySelector('#inicioView .hf-hoy-bar'),
      pildora: !!document.querySelector('#inicioView .hf-hoy-badge'),
      tiles: document.querySelectorAll('#inicioView .hf-grid .hf-tile[data-post-id]').length,
    }));
    ok(!eSin.pastilla && !eSin.barra && !eSin.pildora && eSin.tiles >= 1, 'D10 · sin posteo de hoy: ninguna casilla lleva pastilla, barra ni píldora', JSON.stringify(eSin));

    // (4) EN · portada CLARA: la pastilla dice «TODAY · 18:30» — la
    // hora REAL de esa cuenta (18:30), no un 19:00 fijo — y el
    // vidrio se sostiene sobre la foto clara.
    const ctx3 = await browser.newContext(ctxOpts);
    await ctx3.addCookies([{ name: c3.cname, value: c3.cvalue, url: BASE }]);
    const page3 = await ctx3.newPage();
    page3.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page3.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page3.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page3);
    await despedirBienvenida(page3);
    await despedirCelebracion(page3);
    await esperarEval(page3, () => !!document.querySelector('#inicioView .hf-grid'), null, 20000);
    await page3.waitForTimeout(600);
    const mEn = await medirPastilla(page3, hoyIdEn);
    ok(mEn.tile && mEn.primera === String(hoyIdEn) && !!mEn.pill && mEn.pill.texto === 'TODAY · 18:30', 'D11 · EN: la pastilla de la primera casilla dice «TODAY · 18:30» — la hora real configurada de esa cuenta, no un literal', JSON.stringify(mEn.pill));
    ok(flotaCentrada(mEn) && esVidrio(mEn.pill) && !mEn.barraEnInicio && !mEn.badgeEnInicio, 'D12 · EN · portada CLARA: la pastilla flota centrada con aire, el vidrio se mide igual (blur + translúcido + borde fino) y ni la barra ni la píldora existen', JSON.stringify({ pill: mEn.pill, tile: mEn.tileRect }));
    await page3.evaluate((id) => { const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`); if (t) t.scrollIntoView({ block: 'center' }); }, hoyIdEn);
    await page3.waitForTimeout(600);
    await page3.screenshot({ path: path.join(QA, 'inicio-vidrio-en.png') });
    {
      const clip = await page3.evaluate((id) => {
        const g = document.querySelector('#inicioView .hf-grid');
        const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`);
        if (!g || !t) return null;
        const gr = g.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return { x: Math.max(0, gr.left), y: Math.max(0, tr.top - 8), width: Math.min(390, gr.width), height: Math.min(844, tr.height + 190) };
      }, hoyIdEn);
      if (clip && clip.width > 50 && clip.height > 50) await page3.screenshot({ path: path.join(QA, 'grilla-vidrio-en-detalle.png'), clip });
    }

    ok(pageErrors.length === 0, 'D13 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nMARCA-HOY-VIDRIO: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
