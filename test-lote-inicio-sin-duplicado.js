#!/usr/bin/env node
/* LOTE INICIO-SIN-DUPLICADO (v1471 · orden directa del dueño
   1/12 12:29 ART, chat Posty, con captura de su Inicio en vivo:
   «Aca se repite dos veces lo mismo. Sacar la tira de arriba
   cuando esta el posteo del dia entre las 9am y 7pm. Que opinas?»).
   EL DEFECTO: el Inicio anuncia el posteo del día DOS VECES — la
   tarjeta detalle de la tira de la semana (pzHoyTiraDetalleHTML
   del día seleccionado, hoy por defecto: miniatura + titular +
   píldora «Se postea hoy · HH:MM» + cuenta regresiva) y, pegado
   abajo, el bloque «EL POSTEO DE HOY» (pzHoyHoyHTML, v1452) con
   el mismo posteo, la misma píldora y la misma cuenta. La tarjeta
   no aporta ninguna función que el bloque no tenga: el toque en
   el bloque abre el mismo detalle del posteo.
   EL ARREGLO: inicioView estampa en PZ_HOY_BLOQUE_HOY_ID el id
   del posteo de hoy SOLO cuando el bloque quedó rendido con ese
   posteo como protagonista (la ventana del dueño: hoy pendiente,
   entre las 9:00 y su salida); pzHoyTiraHTML no rinde la tarjeta
   detalle cuando el día seleccionado es ese mismo posteo
   (igualdad por id). La tira conserva sus 7 días (navegación y
   estados intactos); el anuncio vive UNA sola vez, en el bloque.
   Cuando el posteo sale (el bloque pasa al próximo o desaparece),
   el id ya no coincide y la tarjeta del día vuelve sola; tocar
   otro día muestra su tarjeta como siempre. La supresión vive en
   pzHoyTiraHTML: sobrevive a los re-pintados de la tira al tocar
   días (pzHoyTiraBind re-rinde con la misma función).
   §A estáticos · §C boot real + API · §D Chromium (hoy pendiente
   sin tarjeta duplicada + la tira navegable + el regreso de la
   tarjeta al salir el posteo y en el traspaso + espejo EN).
   Corrida de control: SIN_DUP_CONTROL=1 sobre la base v1467 —
   §D tiene que dar MAL en los puntos exactos del defecto
   (D3/D4/D6/D9: la tarjeta duplicada presente en la base).
   NOTA DE SIEMBRA: zona America/Los_Angeles — el posteo de hoy
   «por salir» es a las 19:00 de la cuenta y el «ya salido» se
   publicó hoy a las 09:05 de la cuenta (patrón de la suite de
   v1452, la dueña de esta superficie). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-inicio-sin-duplicado');
fs.mkdirSync(QA, { recursive: true });
const CONTROL = !!process.env.SIN_DUP_CONTROL;
const EXP_BUILD = CONTROL ? '20261105-v1467' : '20261105-v1471';
const EXP_V = CONTROL ? '1041' : '1045';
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
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('\n— A. Estáticos: sellos, forma, censos y frentes —');
ok(SRV.includes(`const BUILD_ID = '${EXP_BUILD}'`), `A1 · BUILD de server.js en ${EXP_BUILD}`);
ok(APP.includes(`const PZ_BUILD = '${EXP_BUILD}'`), `A2 · PZ_BUILD de app.js en ${EXP_BUILD} (paridad)`);
ok(IDX.includes(`app.js?v=${EXP_V}`), `A3 · index ES sirve app.js?v=${EXP_V}`);
ok(IDX.includes('styles.css?v=20261470') && IDXEN.includes('styles.css?v=20261470'), 'A4 · styles?v=20261470 en AMBOS index (este lote NO toca styles.css: queda el sello vigente de ENCABEZADO-FIJO-POST v1470)');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1834, 'A5 · censo de funciones de app.js: 1834 nombres (M78 · el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
if (!CONTROL) {
  ok(APP.includes('var PZ_HOY_BLOQUE_HOY_ID'), 'A6 · el global PZ_HOY_BLOQUE_HOY_ID existe (declarado junto a los de la tira)');
  ok(APP.includes('bloquePostR1 === hoyPostR1') && APP.includes('PZ_HOY_BLOQUE_HOY_ID = (hoyBloqueHTML && hoyPostR1'), 'A7 · inicioView estampa el id SOLO si el bloque quedó rendido con el posteo de hoy como protagonista');
  ok(APP.includes('const detDuplicado = !!') && APP.includes("detDuplicado ? '' : pzHoyTiraDetalleHTML(selDia"), 'A8 · pzHoyTiraHTML suprime la tarjeta detalle por igualdad de id (y la sigue rindiendo en todos los demás casos)');
} else {
  ok(!APP.includes('PZ_HOY_BLOQUE_HOY_ID'), 'A6c · CONTROL: la base v1467 NO conoce PZ_HOY_BLOQUE_HOY_ID (el arreglo no existe)');
}
{
  const iTira = APP.indexOf('${hoyTiraTopHTML}');
  const iBloque = APP.indexOf('${hoyBloqueHTML}');
  const iCols = APP.indexOf('<div class="iwp-cols">');
  ok(cnt(APP, '${hoyBloqueHTML}') === 1 && iTira > -1 && iBloque > iTira && iCols > iBloque, 'A9 · composición del Inicio intacta: tira de la semana → bloque del día → columnas, una sola vez');
}
ok(cnt(APP, 'pzInicio') === 28 && cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'ritmo_dias') === 2, 'A10 · frentes ajenos intactos en app.js (pzInicio 28 · flecha 14 · pzCar 5 · ritmo_dias 2)');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'pausar-impulso') === 3, 'A11 · frentes ajenos intactos en server.js (hora_posteo 8 · pausar-impulso 3; server.js solo cambia el sello)');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35961;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-sin-duplicado-'));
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
    const cA = await mkCuenta('dupantes@test.local');
    const cB = await mkCuenta('dupsalio@test.local');
    const cC = await mkCuenta('duptraspasa@test.local');
    const cE = await mkCuenta('duppending@test.local');
    ok(!!cA.cvalue && !!cB.cvalue && !!cC.cvalue && !!cE.cvalue, 'C2 · registro de las 4 cuentas (hoy pendiente · ya salió · traspaso · EN pendiente)');
    const hoyYmd = ymdInTz(new Date(), TZ);
    const mananaYmd = shiftYmd(hoyYmd, 1);
    const ayerYmd = shiftYmd(hoyYmd, -1);
    let hoyIdA = 0, mananaIdA = 0, ayerIdA = 0;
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
      const pasados = (uid, tag) => {
        const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
        let ayerId = 0;
        for (let d = 1; d <= 15; d++) {
          const id = ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + tag + ' ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_dup_' + tag + '_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01', TZ), approval: 'approved' });
          if (d === 1) ayerId = id;
        }
        return ayerId;
      };
      const publicadoHoy = (uid, img, cap) => ins(uid, { user_id: uid, image_path: img, caption: cap, status: 'published', media_type: 'image', ig_media_id: 'igm_dup_hoy_' + uid, scheduled_at: zonedWallToUtc(hoyYmd, '09:00', TZ), published_at: zonedWallToUtc(hoyYmd, '09:05', TZ), approval: 'approved' });
      // A · hoy por salir (19:00) + mañana programado + pasados.
      const uidA = seedUser('dupantes@test.local');
      ayerIdA = pasados(uidA, 'a');
      hoyIdA = ins(uidA, { user_id: uidA, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      mananaIdA = ins(uidA, { user_id: uidA, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(mananaYmd, '19:00', TZ), approval: 'auto' });
      // B · hoy ya salió, SIN próximo: no hay bloque.
      const uidB = seedUser('dupsalio@test.local');
      pasados(uidB, 'b');
      publicadoHoy(uidB, '/media/es-2.jpg', 'El posteo de hoy, ya en la calle');
      // C · traspaso: hoy publicado + mañana listo (el bloque anuncia el próximo).
      const uidC = seedUser('duptraspasa@test.local');
      pasados(uidC, 'c');
      publicadoHoy(uidC, '/media/es-3.jpg', 'El posteo de hoy, ya en la calle');
      ins(uidC, { user_id: uidC, image_path: '/media/es-1.jpg', caption: 'El posteo de mañana, ya listo', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(mananaYmd, '19:00', TZ), approval: 'auto' });
      // E · EN: hoy por salir.
      const uidE = seedUser('duppending@test.local', 'en');
      pasados(uidE, 'e');
      ins(uidE, { user_id: uidE, image_path: '/media/es-4.jpg', caption: 'Today\u2019s post, going out at seven', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto' });
      db.close();
    }
    const bundle = await (await fetch(`${BASE}/app.js?v=${EXP_V}`)).text();
    ok(bundle.includes(`const PZ_BUILD = '${EXP_BUILD}'`) && (CONTROL ? !bundle.includes('PZ_HOY_BLOQUE_HOY_ID') : bundle.includes('PZ_HOY_BLOQUE_HOY_ID')), `C3 · el bundle servido es el ${CONTROL ? 'de la base (sin el arreglo)' : 'del lote (con la supresión)'}`);
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: `${cA.cname}=${cA.cvalue}` } })).text();
    ok(idxHtml.includes(`app.js?v=${EXP_V}`) && idxHtml.includes('styles.css?v=20261470'), `C4 · el index servido (con sesión) apunta a app.js?v=${EXP_V} y styles.css?v=20261470`);

    console.log('\n— D. Chromium: el anuncio del día, una sola vez —');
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
    const pageErrors = [];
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
    async function abrirCuenta(c) {
      const ctx = await browser.newContext(ctxOpts);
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
    const medirTira = (pg) => pg.evaluate(() => {
      const tira = document.querySelector('#inicioView #pzHoyTira');
      const bloque = document.querySelector('#inicioView > .pz-hoy-hoy');
      const txt = (el) => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      const det = tira ? tira.querySelector('.pz-hoy-tira-detalle') : null;
      const selBtn = tira ? tira.querySelector('.pz-semana-mini .pz-semana-dia.sel') : null;
      return {
        tiraExiste: !!tira,
        botones: tira ? tira.querySelectorAll('.pz-semana-mini [data-pz-hoy-tira-dia]').length : 0,
        claves: tira ? [...tira.querySelectorAll('[data-pz-hoy-tira-dia]')].map((b) => b.getAttribute('data-pz-hoy-tira-dia')) : [],
        selKey: selBtn ? (selBtn.getAttribute('data-pz-hoy-tira-dia') || '') : '',
        hayDetalle: !!det,
        detallePostId: det ? (det.getAttribute('data-post-id') || '') : '',
        detalleClase: det ? det.className : '',
        tiraTxt: txt(tira),
        bloqueExiste: !!bloque,
        bloqueTitulo: txt(bloque && bloque.querySelector('.pz-hoy-hoy-head h3')),
        bloquePill: txt(bloque && bloque.querySelector('.pz-hoy-hoy-pill')),
      };
    });

    // (A) HOY PENDIENTE (la ventana del dueño, 9:00–19:00): el
    // bloque anuncia el posteo de hoy y la tira NO lo detalla de
    // nuevo — pero la tira sigue navegable: otro día muestra su
    // tarjeta, y volver a hoy la vuelve a suprimir.
    {
      const { ctx, pg } = await abrirCuenta(cA);
      const m0 = await medirTira(pg);
      ok(m0.bloqueExiste && m0.bloqueTitulo === 'EL POSTEO DE HOY' && m0.bloquePill === 'Se postea hoy · 19:00', 'D1 · el bloque del día está y anuncia el posteo de hoy (píldora «Se postea hoy · 19:00») — el anuncio que queda', JSON.stringify(m0));
      ok(m0.tiraExiste && m0.botones === 7, 'D2 · la tira de la semana sigue completa: sus 7 días, con navegación y estados', JSON.stringify({ botones: m0.botones }));
      ok(!m0.hayDetalle, 'D3 · SIN DUPLICADO: la tira NO rinde la tarjeta detalle del posteo de hoy (el bloque ya lo anuncia)', JSON.stringify(m0));
      ok(!/Se postea hoy/.test(m0.tiraTxt) && !/sale en/.test(m0.tiraTxt), 'D4 · dentro de la tira no queda ni la píldora ni la cuenta regresiva del anuncio (vivían solo en la tarjeta)', JSON.stringify({ tiraTxt: m0.tiraTxt.slice(0, 120) }));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, CONTROL ? 'control-inicio-duplicado-es.png' : 'inicio-sin-duplicado-es.png') });
      // Tocar otro día de la tira: su tarjeta SÍ se muestra.
      const otroKey = m0.claves.includes(mananaYmd) ? mananaYmd : ayerYmd;
      const otroId = otroKey === mananaYmd ? String(mananaIdA) : String(ayerIdA);
      await pg.click(`#pzHoyTira [data-pz-hoy-tira-dia="${otroKey}"]`);
      await pg.waitForTimeout(900);
      const m1 = await medirTira(pg);
      // El día futuro se detalla en su forma «locked» de siempre
      // («Su posteo se ve apenas salga el de hoy», sin data-post-id:
      // el posteo de mañana no se revela hasta que salga el de hoy)
      // y un día pasado en su tarjeta con id: ambas son SU tarjeta.
      ok(m1.hayDetalle && m1.selKey === otroKey && m1.detallePostId !== String(hoyIdA) && (m1.detalleClase.includes('locked') || m1.detallePostId === otroId), 'D5 · tocar otro día de la tira muestra SU tarjeta (la supresión es solo del posteo que el bloque anuncia)', JSON.stringify({ otroKey, otroId, m1: { hayDetalle: m1.hayDetalle, selKey: m1.selKey, detallePostId: m1.detallePostId, detalleClase: m1.detalleClase } }));
      // Volver a hoy: la tarjeta se vuelve a suprimir.
      await pg.click(`#pzHoyTira [data-pz-hoy-tira-dia="${hoyYmd}"]`);
      await pg.waitForTimeout(900);
      const m2 = await medirTira(pg);
      ok(!m2.hayDetalle, 'D6 · volver a hoy re-pinta la tira SIN la tarjeta (la supresión sobrevive al re-pintado por toque)', JSON.stringify(m2));
      await ctx.close();
    }

    // (B) YA SALIÓ, SIN PRÓXIMO: no hay bloque — la tarjeta del
    // día vuelve (nada la duplica).
    {
      const { ctx, pg } = await abrirCuenta(cB);
      const m = await medirTira(pg);
      ok(!m.bloqueExiste && m.hayDetalle, 'D7 · ya salió y sin próximo: sin bloque, la tarjeta del día SÍ está (su forma finita con Impulsar)', JSON.stringify(m));
      await ctx.close();
    }

    // (C) TRASPASO: el bloque anuncia el PRÓXIMO — la tarjeta de
    // hoy (publicado) sigue presente: el próximo no es «el posteo
    // del día» y la supresión no lo toca.
    {
      const { ctx, pg } = await abrirCuenta(cC);
      const m = await medirTira(pg);
      ok(m.bloqueExiste && m.bloqueTitulo === 'EL PRÓXIMO POSTEO' && m.hayDetalle, 'D8 · traspaso: el bloque pasa al próximo y la tarjeta de hoy sigue en la tira (sin supresión fuera de la ventana)', JSON.stringify(m));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, 'inicio-traspaso-es.png') });
      await ctx.close();
    }

    // (E) EN: el espejo suprime igual con hoy pendiente.
    {
      const { ctx, pg } = await abrirCuenta(cE);
      const m = await medirTira(pg);
      ok(m.bloqueExiste && m.bloqueTitulo === 'TODAY\u2019S POST' && !m.hayDetalle, 'D9 · EN: hoy pendiente — el bloque anuncia y la tira no duplica (espejo)', JSON.stringify(m));
      await ctx.close();
    }

    ok(pageErrors.length === 0, 'D10 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nINICIO-SIN-DUPLICADO (v1471${CONTROL ? ' · CONTROL sobre base v1467' : ''}): ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
