#!/usr/bin/env node
/* LOTE INICIO-WEB-DOS-COLUMNAS (v1474 · orden directa del dueño
   1/12 13:32 ART, chat Posty: «pone el posteo de hoy a la izquierda,
   y el feed a la derecha en modo website» + SUMA del mismo mediodía:
   la columna izquierda queda FIJA (sticky) mientras el feed se
   desplaza).
   EL DEFECTO: en el website (≥1024px) el bloque del día se rinde
   suelto como hijo directo de #inicioView, A TODO EL ANCHO, entre la
   tira de la semana y las columnas; y el grid de .iwp-cols pone el
   feed (perfil + grilla) en la columna 1 (la izquierda, 1.55fr) y el
   rail de aprobar en la 2. El posteo de hoy — lo importante — no
   tiene columna propia ni queda a la vista al mirar la grilla.
   EL ARREGLO: inicioView compone el bloque + el rail en un solo
   envoltorio .pz-inicio-izq (SOLO si hay bloque rendido) como primer
   hijo de .iwp-cols; en styles.css, acotado a
   .iwp-cols:has(.pz-inicio-izq) dentro del @media(min-width:1024px)
   vigente, el grid se invierte (izquierda minmax(320px,1fr) ·
   derecha minmax(0,1.55fr)), el feed pasa a la columna 2 y la
   izquierda queda con position:sticky (top:18px) mientras el feed se
   desplaza. Sin bloque no hay envoltorio y el reparto queda el de
   hoy, sin columna vacía. En el teléfono nada cambia (los
   envoltorios son bloques; orden tira → bloque → rail → feed).
   §A estáticos · §C boot real + API · §D Chromium (website: bloque a
   la izquierda fijo + feed a la derecha + tira a todo el ancho +
   estado sin bloque + traspaso; teléfono: orden y ancho de siempre,
   sin sticky).
   Corrida de control: DOSCOL_CONTROL=1 sobre la base v1471 — §A y
   D1/D2/D5/D9 tienen que dar MAL en los puntos exactos del defecto
   (sin envoltorio, bloque a todo el ancho arriba del feed, feed a
   la izquierda, sin sticky).
   NOTA DE SIEMBRA: zona America/Los_Angeles — el posteo de hoy
   «por salir» es a las 19:00 de la cuenta y el «ya salido» se
   publicó hoy a las 09:05 de la cuenta (patrón de la suite de
   v1452/v1471, las dueñas de esta superficie). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-inicio-web-dos-columnas');
fs.mkdirSync(QA, { recursive: true });
const CONTROL = !!process.env.DOSCOL_CONTROL;
const EXP_BUILD = CONTROL ? '20261105-v1471' : '20261105-v1474';
const EXP_V = CONTROL ? '1045' : '1048';
const EXP_STYLES = CONTROL ? '20261470' : '20261474';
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

console.log('\n— A. Estáticos: sellos, forma, censos y frentes —');
ok(SRV.includes(`const BUILD_ID = '${EXP_BUILD}'`), `A1 · BUILD de server.js en ${EXP_BUILD}`);
ok(APP.includes(`const PZ_BUILD = '${EXP_BUILD}'`), `A2 · PZ_BUILD de app.js en ${EXP_BUILD} (paridad)`);
ok(IDX.includes(`app.js?v=${EXP_V}`), `A3 · index ES sirve app.js?v=${EXP_V}`);
ok(IDX.includes(`styles.css?v=${EXP_STYLES}`) && IDXEN.includes(`styles.css?v=${EXP_STYLES}`), `A4 · styles?v=${EXP_STYLES} en AMBOS index (regla dura)`);
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1835, 'A5 · censo de funciones de app.js: 1835 nombres (M78 · base v1472 ya re-basada; el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
if (!CONTROL) {
  ok(APP.includes('const izqInicioHTML = hoyBloqueHTML') && APP.includes('pz-inicio-izq'), 'A6 · inicioView compone la columna izquierda (.pz-inicio-izq) SOLO si hay bloque rendido');
  ok(cnt(APP, '${izqInicioHTML}') === 1 && !APP.split('\n').includes('  ${hoyBloqueHTML}'), 'A7 · el bloque ya no va suelto entre la tira y las columnas: entra una sola vez, por ${izqInicioHTML} dentro de .iwp-cols');
  ok(CSS.includes('.iwp-cols:has(.pz-inicio-izq){grid-template-columns:minmax(320px,1fr) minmax(0,1.55fr)}'), 'A8 · el grid con bloque invierte el reparto (izquierda el día · derecha el feed)');
  ok(CSS.includes('.iwp-cols:has(.pz-inicio-izq) .iwp-main{grid-column:2;grid-row:1}'), 'A9 · el feed pasa a la columna 2 cuando hay bloque');
  ok(CSS.includes('.pz-inicio-izq{grid-column:1;grid-row:1;position:sticky;top:18px;align-self:start') && CSS.includes('max-height:calc(100vh - 36px);overflow-y:auto'), 'A10 · la columna izquierda queda FIJA (sticky, top 18) mientras el feed se desplaza — acotada al alto de la pantalla (max-height + scroll propio) para que el título y la media del bloque queden siempre a la vista');
  {
    // El bloque @media que contiene la regla base de .iwp-cols: se
    // escanea desde su apertura contando llaves hasta su cierre, y
    // las reglas del lote tienen que caer adentro de ese bloque.
    const iBase = CSS.indexOf('#inicioView:not(.hf-visitor) .iwp-cols{display:grid');
    const iHas = CSS.indexOf('.iwp-cols:has(.pz-inicio-izq)');
    const iMedia = CSS.lastIndexOf('@media(min-width:1024px)', iBase);
    let depth = 0, iCierre = -1;
    for (let i = CSS.indexOf('{', iMedia); i < CSS.length; i++) {
      if (CSS[i] === '{') depth++;
      else if (CSS[i] === '}') { depth--; if (depth === 0) { iCierre = i; break; } }
    }
    ok(iMedia > -1 && iHas > iMedia && iCierre > -1 && iHas < iCierre, 'A11 · las reglas del lote viven dentro del @media(min-width:1024px) del website (el teléfono no las recibe)');
  }
} else {
  ok(!APP.includes('pz-inicio-izq') && !CSS.includes(':has(.pz-inicio-izq)'), 'A6c · CONTROL: la base v1471 NO conoce .pz-inicio-izq (el arreglo no existe)');
}
ok(cnt(APP, 'pzInicio') === 28 && cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'ritmo_dias') === 2, 'A12 · frentes ajenos intactos en app.js (pzInicio 28 · flecha 14 · pzCar 5 · ritmo_dias 2)');
ok(cnt(APP, 'pzVozCerrar') === 5 && cnt(APP, 'pzChatMarcarRecibido') === 2 && cnt(APP, 'Recibido') === 11, 'A12b · el frente DOBLE-TICK v1472 (la base vigente) intacto en app.js (pzVozCerrar 5 · pzChatMarcarRecibido 2 · Recibido 11)');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'elegirMejorPosteoSemana') === 6, 'A13 · frentes ajenos intactos en server.js (hora_posteo 8 · pausar-impulso 3 · elegirMejorPosteoSemana 6; server.js solo cambia el sello)');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35983;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-dos-columnas-'));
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
    ok(ver.build === EXP_BUILD, `C1 · /api/version sirve ${EXP_BUILD}`, JSON.stringify(ver));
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
    const cA = await mkCuenta('colantes@test.local');
    const cB = await mkCuenta('colsalio@test.local');
    const cC = await mkCuenta('coltraspasa@test.local');
    ok(!!cA.cvalue && !!cB.cvalue && !!cC.cvalue, 'C2 · registro de las 3 cuentas (hoy pendiente · ya salió · traspaso)');
    const hoyYmd = ymdInTz(new Date(), TZ);
    const mananaYmd = shiftYmd(hoyYmd, 1);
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
        const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo\nPan dulce todo el año', link: '', followers: 1200, posts_count: 18, following: 40 };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
        return uid;
      };
      const pasados = (uid, tag) => {
        const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
        for (let d = 1; d <= 15; d++) {
          ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + tag + ' ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_col_' + tag + '_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ) });
        }
      };
      const publicadoHoy = (uid, img, cap) => ins(uid, { user_id: uid, image_path: img, caption: cap, status: 'published', media_type: 'image', ig_media_id: 'igm_col_hoy_' + uid, scheduled_at: zonedWallToUtc(hoyYmd, '09:05', TZ), published_at: zonedWallToUtc(hoyYmd, '09:05', TZ) });
      // A · hoy por salir (19:00) + mañana programado + pasados.
      const uidA = seedUser('colantes@test.local');
      pasados(uidA, 'a');
      ins(uidA, { user_id: uidA, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ) });
      ins(uidA, { user_id: uidA, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(mananaYmd, '19:00', TZ) });
      // B · hoy ya salió, SIN próximo: no hay bloque.
      const uidB = seedUser('colsalio@test.local');
      pasados(uidB, 'b');
      publicadoHoy(uidB, '/media/es-2.jpg', 'El posteo de hoy, ya en la calle');
      // C · traspaso: hoy publicado + mañana listo (el bloque anuncia el próximo).
      const uidC = seedUser('coltraspasa@test.local');
      pasados(uidC, 'c');
      publicadoHoy(uidC, '/media/es-3.jpg', 'El posteo de hoy, ya en la calle');
      ins(uidC, { user_id: uidC, image_path: '/media/es-1.jpg', caption: 'El posteo de mañana, ya listo', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(mananaYmd, '19:00', TZ) });
      db.close();
    }
    const bundle = await (await fetch(`${BASE}/app.js?v=${EXP_V}`)).text();
    ok(bundle.includes(`const PZ_BUILD = '${EXP_BUILD}'`) && (CONTROL ? !bundle.includes('pz-inicio-izq') : bundle.includes('pz-inicio-izq')), `C3 · el bundle servido es el ${EXP_BUILD} ${CONTROL ? 'sin' : 'con'} la columna izquierda`);
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: `${cA.cname}=${cA.cvalue}` } })).text();
    ok(idxHtml.includes(`app.js?v=${EXP_V}`) && idxHtml.includes(`styles.css?v=${EXP_STYLES}`), `C4 · el index servido (con sesión) apunta a app.js?v=${EXP_V} y styles.css?v=${EXP_STYLES}`);

    console.log('\n— D. Chromium: el Inicio en dos columnas (website) y de siempre (teléfono) —');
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
    const pageErrors = [];
    async function sinOverlays(pg) {
      return await pg.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 120 && r.height > 120 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const cands = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && vis(el) && el.id !== 'pzShellHead'; });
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
          const sheets = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 120 && r.height > 120; });
          for (const sh of sheets) {
            const btns = [...sh.querySelectorAll('button, [role="button"]')];
            const start = btns.find((b) => /empezar mi prueba|start my trial/i.test(b.textContent));
            if (start) { hit(start); continue; }
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70; });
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
    const WEB = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, timezoneId: TZ, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' };
    const MOVIL = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
    async function abrirCuenta(c, opts) {
      const ctx = await browser.newContext(opts);
      await ctx.addCookies([{ name: c.cname, value: c.cvalue, url: BASE }]);
      const pg = await ctx.newPage();
      pg.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
      await pg.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
      await pg.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
      await limpiarOverlays(pg);
      await despedirBienvenida(pg);
      await despedirCelebracion(pg);
      await esperarEval(pg, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
      await pg.waitForTimeout(800);
      return { ctx, pg };
    }
    const medirWeb = (pg) => pg.evaluate(() => {
      const R = (el) => el ? { left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height } : null;
      const txt = (el) => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      const ini = document.querySelector('#inicioView');
      const tira = document.querySelector('#inicioView > #pzHoyTira');
      const cols = document.querySelector('#inicioView .iwp-cols');
      const izq = document.querySelector('#inicioView .pz-inicio-izq');
      const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
      const main = document.querySelector('#inicioView .iwp-main');
      const rail = document.querySelector('#inicioView .iwp-cols > .iwp-rail');
      return {
        tira: R(tira), cols: R(cols), izq: R(izq), bloque: R(bloque), main: R(main), railSuelto: R(rail),
        bloqueTitulo: txt(bloque && bloque.querySelector('.pz-hoy-hoy-head h3')),
        bloquePill: txt(bloque && bloque.querySelector('.pz-hoy-hoy-pill')),
        bloqueEnIzq: !!(izq && bloque && izq.contains(bloque)),
        bloqueMedia: !!(bloque && bloque.querySelector('.pz-hoy-thumb-img, .pz-hoy-thumb-video, video, img')),
        izqPos: izq ? getComputedStyle(izq).position : '',
        colsDisplay: cols ? getComputedStyle(cols).display : '',
        vecesSePosteaHoy: ini ? (ini.textContent.match(/Se postea hoy/g) || []).length : 0,
      };
    });
    const scrollear = async (pg, y) => {
      await pg.evaluate((yy) => {
        window.scrollTo(0, yy);
        if (window.scrollY < yy - 50) {
          let el = document.querySelector('#inicioView');
          while (el && el !== document.body) {
            const cs = getComputedStyle(el);
            if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) { el.scrollTop = yy; break; }
            el = el.parentElement;
          }
        }
      }, y);
      await pg.waitForTimeout(600);
    };

    // (A·WEB) HOY PENDIENTE en website: dos columnas — bloque fijo a
    // la izquierda, feed a la derecha, tira a todo el ancho.
    {
      const { ctx, pg } = await abrirCuenta(cA, WEB);
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(400);
      const m = await medirWeb(pg);
      console.log('   · medidas web A:', JSON.stringify({ izq: m.izq, bloque: m.bloque, main: m.main, tira: m.tira, cols: m.cols }));
      ok(!!m.izq && m.bloqueEnIzq && m.bloqueTitulo === 'EL POSTEO DE HOY' && m.bloquePill === 'Se postea hoy · 19:00', 'D1 · website: el bloque del día vive en la columna izquierda (.pz-inicio-izq) con su título y su píldora', JSON.stringify({ titulo: m.bloqueTitulo, pill: m.bloquePill, enIzq: m.bloqueEnIzq }));
      ok(!!m.bloque && !!m.main && m.bloque.left < m.main.left - 100 && m.bloque.width < m.main.width && Math.abs(m.bloque.top - m.main.top) < 40, 'D2 · website: el posteo de hoy a la IZQUIERDA y el feed a la DERECHA, en la misma fila', JSON.stringify({ b: m.bloque, m: m.main }));
      ok(!!m.tira && !!m.cols && Math.abs(m.tira.width - m.cols.width) < 34 && m.tira.bottom <= (m.izq ? m.izq.top : m.main.top) + 6, 'D3 · website: la tira de la semana sigue arriba, a todo el ancho de las dos columnas', JSON.stringify({ tira: m.tira, cols: m.cols }));
      ok(!!m.bloque && !!m.main && m.bloque.top >= -2 && m.bloque.top < 500 && m.main.top < 500, 'D4 · website: bloque y feed se ven JUNTOS en el primer pantallazo (aprovechar la pantalla)', JSON.stringify({ bt: m.bloque && m.bloque.top, mt: m.main && m.main.top }));
      ok(m.vecesSePosteaHoy === 1, 'D5 · convivencia INICIO-SIN-DUPLICADO: el anuncio «Se postea hoy» vive UNA sola vez (en el bloque)', 'veces=' + m.vecesSePosteaHoy);
      ok(m.bloqueMedia, 'D6 · el bloque conserva su media dentro de la columna (el sticky no lo desarma)');
      await pg.screenshot({ path: path.join(QA, CONTROL ? 'control-website-base.png' : 'website-hoy-izquierda.png') });
      // Sticky: el feed se desplaza, el bloque queda.
      await scrollear(pg, 1500);
      const s = await pg.evaluate(() => {
        const izq = document.querySelector('#inicioView .pz-inicio-izq');
        const main = document.querySelector('#inicioView .iwp-main');
        const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
        const titulo = bloque ? bloque.querySelector('.pz-hoy-hoy-head') : null;
        const media = bloque ? bloque.querySelector('.pz-hoy-thumb-img, .pz-hoy-thumb-video, video, img') : null;
        const r = izq ? izq.getBoundingClientRect() : null;
        const rt = titulo ? titulo.getBoundingClientRect() : null;
        const rm = media ? media.getBoundingClientRect() : null;
        let puntoEsBloque = false;
        if (rt) {
          const el = document.elementFromPoint(rt.left + rt.width / 2, Math.min(Math.max(rt.top + 12, 10), window.innerHeight - 10));
          puntoEsBloque = !!(el && bloque.contains(el));
        }
        return { izqTop: r ? r.top : null, izqBottom: r ? r.bottom : null, tituloTop: rt ? rt.top : null, tituloBottom: rt ? rt.bottom : null, mediaTop: rm ? rm.top : null, mediaBottom: rm ? rm.bottom : null, mainTop: main ? main.getBoundingClientRect().top : null, scrollY: window.scrollY, puntoEsBloque };
      });
      console.log('   · scroll web A:', JSON.stringify(s));
      ok(s.izqTop !== null && Math.abs(s.izqTop - 18) <= 4 && s.tituloTop !== null && s.tituloTop >= 0 && s.tituloBottom <= 900 && s.mediaTop !== null && s.mediaTop >= 0 && s.mediaBottom <= 902 && s.mainTop < -700 && s.puntoEsBloque, 'D7 · STICKY: con el feed desplazado, la columna del día queda clavada a 18px con el título y la media del posteo A LA VISTA (el punto sobre el título es el bloque)', JSON.stringify(s));
      // La tira de cambios del bloque se alcanza con el scroll
      // propio de la columna (acotada al alto de la pantalla).
      const t = await pg.evaluate(() => {
        const izq = document.querySelector('#inicioView .pz-inicio-izq');
        const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
        if (!izq || !bloque) return { sinCol: true };
        izq.scrollTop = izq.scrollHeight;
        const br = bloque.getBoundingClientRect();
        return { scrollTop: izq.scrollTop, bloqueBottom: br.bottom, vh: window.innerHeight };
      });
      await pg.waitForTimeout(400);
      const t2 = await pg.evaluate(() => {
        const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
        return bloque ? { bloqueBottom: bloque.getBoundingClientRect().bottom } : {};
      });
      console.log('   · scroll interno de la columna:', JSON.stringify({ ...t, ...t2 }));
      ok(!t.sinCol && t.scrollTop > 0 && (t2.bloqueBottom || 9999) <= 904, 'D7b · la parte baja del bloque (su tira de cambios) se alcanza con el scroll propio de la columna, sin mover el feed', JSON.stringify({ ...t, ...t2 }));
      await pg.screenshot({ path: path.join(QA, CONTROL ? 'control-website-scroll.png' : 'website-hoy-scroll-sticky.png') });
      await ctx.close();
    }

    // (B·WEB) YA SALIÓ, SIN PRÓXIMO: no hay bloque — el reparto de
    // hoy queda intacto, sin columna vacía a la izquierda del feed.
    {
      const { ctx, pg } = await abrirCuenta(cB, WEB);
      const m = await medirWeb(pg);
      console.log('   · medidas web B:', JSON.stringify({ izq: m.izq, main: m.main, railSuelto: m.railSuelto, cols: m.cols }));
      ok(!m.izq && !!m.main && !!m.cols && (m.main.left - m.cols.left) < 4 && !!m.railSuelto && m.railSuelto.left > m.main.left, 'D8 · website sin bloque: NO hay columna izquierda ni hueco — el feed y el rail quedan como hoy (feed a la izquierda, rail a la derecha)', JSON.stringify({ main: m.main, cols: m.cols, rail: m.railSuelto }));
      await pg.screenshot({ path: path.join(QA, 'website-sin-bloque.png') });
      await ctx.close();
    }

    // (C·WEB) TRASPASO: el bloque anuncia el PRÓXIMO — también va a
    // la izquierda del feed.
    {
      const { ctx, pg } = await abrirCuenta(cC, WEB);
      const m = await medirWeb(pg);
      ok(!!m.izq && m.bloqueEnIzq && m.bloqueTitulo === 'EL PRÓXIMO POSTEO' && !!m.main && m.bloque.left < m.main.left - 100, 'D9 · website en traspaso: el bloque del próximo también protagoniza la columna izquierda', JSON.stringify({ titulo: m.bloqueTitulo, enIzq: m.bloqueEnIzq }));
      await pg.screenshot({ path: path.join(QA, 'website-traspaso.png') });
      await ctx.close();
    }

    // (A·MÓVIL) El teléfono NO cambia: tira → bloque → feed en una
    // sola columna, sin sticky.
    {
      const { ctx, pg } = await abrirCuenta(cA, MOVIL);
      const m = await pg.evaluate(() => {
        const R = (el) => el ? { left: el.getBoundingClientRect().left, top: el.getBoundingClientRect().top, width: el.getBoundingClientRect().width } : null;
        const tira = document.querySelector('#inicioView > #pzHoyTira');
        const bloque = document.querySelector('#inicioView .pz-hoy-hoy');
        const main = document.querySelector('#inicioView .iwp-main');
        const cols = document.querySelector('#inicioView .iwp-cols');
        const izq = document.querySelector('#inicioView .pz-inicio-izq');
        return { tira: R(tira), bloque: R(bloque), main: R(main), colsDisplay: cols ? getComputedStyle(cols).display : '', izqPos: izq ? getComputedStyle(izq).position : '' };
      });
      console.log('   · medidas móvil A:', JSON.stringify(m));
      ok(!!m.tira && !!m.bloque && !!m.main && m.tira.top < m.bloque.top && m.bloque.top < m.main.top, 'D10 · teléfono: el orden de siempre (tira → bloque del día → feed)', JSON.stringify(m));
      ok(m.colsDisplay !== 'grid' && Math.abs(m.bloque.width - m.main.width) < 10 && Math.abs(m.bloque.left - m.main.left) < 4, 'D11 · teléfono: una sola columna — bloque y feed al mismo ancho, sin reparto', JSON.stringify(m));
      ok(m.izqPos === 'static' || m.izqPos === '', 'D12 · teléfono: la columna izquierda NO es sticky (el fijo es solo del website)', 'pos=' + m.izqPos);
      await pg.screenshot({ path: path.join(QA, 'movil-hoy.png') });
      await ctx.close();
    }

    ok(pageErrors.length === 0, 'D13 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nINICIO-WEB-DOS-COLUMNAS (v1474${CONTROL ? ' · CONTROL sobre base v1471' : ''}): ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
