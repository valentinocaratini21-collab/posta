#!/usr/bin/env node
/* LOTE PRECARGA-TOTAL (v1473 · orden directa del dueño 1/12 13:28,
   chat Posty: «Quiero que las paginas ya esten precargadas, porque va
   cargando todo de a poco y se ve poco profesional» + ampliación
   13:29: «Dale, hace eso cada vez que apretas un boton, para que
   parezca que va rapidisimo!»).
   EL DEFECTO (medido sobre v1471): pzPrefetchKick solo traía los datos
   de Inicio/semana y 2 chunks; los datos de Ajustes/Autopilot (~13 GET),
   Bandeja y Ads no eran cacheables ni precargados — cada tarjeta se
   llenaba cuando volvía su pedido, en cascada —; los chunks
   terminos/creator/flyer/reel y el dato+imagen de cada posteo
   arrancaban recién en el click; los interruptores de Autopilot
   esperaban GET+POST+re-GET antes de moverse.
   EL ARREGLO: (1) tabla única PZ_PRELOAD_SCREENS (chunk + GETs por
   pantalla) que usan la precarga ociosa en fases y la precarga por
   intención (pointerdown/mouseover: casilla → dato del posteo + su
   imagen héroe; enlace → chunk + datos de su pantalla); (2) caché GET
   ampliada a las lecturas de las pantallas principales (misma doctrina:
   TTL 60 s, dueño por entrada, vaciado ante cualquier mutación);
   (3) feedback táctil universal .pz-press en el pointerdown;
   (4) interruptores de Ajustes/Autopilot optimistas con reversa
   honesta (el POST confirma por detrás; si rechaza, se restaura lo
   pintado y el aviso de siempre lo dice).
   §A estáticos · §C boot real + API · §D Chromium (pedidos de red al
   navegar Inicio → Bandeja → Ajustes → Autopilot → Ritmo → Inicio, el
   toque que se siente y el interruptor que se mueve en el acto).
   Corrida de control: PRECARGA_CONTROL=1 sobre la base v1471 — §D da
   MAL en los puntos exactos del defecto (D1/D2/D3/D4/D5/D6/D8/D9). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-precarga-total');
fs.mkdirSync(QA, { recursive: true });
const CONTROL = !!process.env.PRECARGA_CONTROL;
const EXP_BUILD = CONTROL ? '20261105-v1471' : '20261105-v1473';
const EXP_V = CONTROL ? '1045' : '1047';
const EXP_STYLES = CONTROL ? '20261470' : '20261473';
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const AJU = fs.readFileSync(path.join(ROOT, 'public', 'chunk-ajustes.js'), 'utf8');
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
ok(IDX.includes(`styles.css?v=${EXP_STYLES}`) && IDXEN.includes(`styles.css?v=${EXP_STYLES}`), `A4 · styles?v=${EXP_STYLES} en AMBOS index`);
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === (CONTROL ? 1834 : 1840), `A5 · censo de funciones de app.js: ${CONTROL ? 1834 : 1840} nombres (M78; 1839 del lote + 1 de DOBLE-TICK v1472 al re-basar)`, 'conteo=' + fns.size);
}
if (!CONTROL) {
  ok(APP.includes('const PZ_PRELOAD_SCREENS = {') && APP.includes("ajustes: {") && APP.includes("bandeja: { chunks: [], urls: ['/api/oficina/bandeja', '/api/gesty/bandeja'] }"), 'A6 · la tabla única de pantallas existe (ajustes/analisis/bandeja/subir/terminos)');
  ok(APP.includes("'/api/autopilot', '/api/profile', '/api/settings'") && APP.includes("'/api/oficina/bandeja', '/api/gesty/bandeja'") && APP.includes("'/api/ads/billetera'"), 'A7 · la caché GET cubre las lecturas de Ajustes, Bandeja y Ads');
  ok(APP.includes('function pzPreloadScreen') && APP.includes('function pzPreloadPost') && APP.includes('function pzRoutePreload') && APP.includes("document.addEventListener('pointerdown', pzIntent"), 'A8 · precarga por intención instalada (pointerdown + rutas + posteo)');
  ok(APP.includes("classList.add('pz-press')") && CSS.includes('button.pz-press') && CSS.includes('.fp-tile.pz-press'), 'A9 · feedback táctil universal (.pz-press en app.js y styles.css)');
  ok(APP.includes("['terminos', 'creator', 'flyer', 'reel']") && APP.includes('saveData'), 'A10 · fase 3 trae los chunks de cliente que faltan y la guarda de conexión lenta existe');
  ok(cnt(AJU, 'dataset.busy') >= 10 && AJU.includes('const prevRitmo = ritmoDias') && AJU.includes('const prevHora = horarioHora') && AJU.includes('Optimista'), 'A11 · chunk-ajustes: interruptores optimistas con reversa (busy + prev + reconciliación)');
} else {
  ok(!APP.includes('PZ_PRELOAD_SCREENS') && !APP.includes('pz-press') && !CSS.includes('.pz-press'), 'A6c · CONTROL: la base v1471 no conoce la tabla de precarga ni el feedback táctil');
}
ok(cnt(APP, 'pzInicio') === 28 && cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'ritmo_dias') === 2, 'A12 · frentes ajenos intactos en app.js (pzInicio 28 · flecha 14 · pzCar 5 · ritmo_dias 2)');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'elegirMejorPosteoSemana') === 6, 'A13 · frentes ajenos intactos en server.js (server.js solo cambia el sello)');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35971;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-precarga-'));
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
    const reg = await req('POST', '/api/auth/register', { email: 'precarga@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de la suite');
    const hoyYmd = ymdInTz(new Date(), TZ);
    const mananaYmd = shiftYmd(hoyYmd, 1);
    let hoyId = 0, mananaId = 0;
    {
      const db = new DatabaseSync(dbPath);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (uid, row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get('precarga@test.local');
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
      catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
      const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
      const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
      for (let d = 1; d <= 12; d++) {
        ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_pre_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01', TZ), approval: 'approved' });
      }
      hoyId = ins(uid, { user_id: uid, image_path: '/media/es-1.jpg', caption: 'El posteo de hoy', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto' });
      mananaId = ins(uid, { user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(mananaYmd, '19:00', TZ), approval: 'auto' });
      db.close();
    }
    ok(hoyId > 0 && mananaId > 0, 'C3 · siembra: 12 publicados + hoy y mañana programados');
    const bundle = await (await fetch(`${BASE}/app.js?v=${EXP_V}`)).text();
    ok(bundle.includes(`const PZ_BUILD = '${EXP_BUILD}'`) && (CONTROL ? !bundle.includes('PZ_PRELOAD_SCREENS') : bundle.includes('PZ_PRELOAD_SCREENS')), `C4 · el bundle servido es el ${CONTROL ? 'de la base (sin el sistema de precarga)' : 'del lote (con el sistema de precarga)'}`);

    console.log('\n— D. Chromium: la navegación llega con todo cargado —');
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
    async function esperarEval(pg, fn, arg, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn, arg)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }

    const ctx = await browser.newContext(ctxOpts);
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    const reqs = [];
    pg.on('request', (r) => {
      try { const u = new URL(r.url()); reqs.push({ path: u.pathname, t: Date.now(), m: r.method() }); } catch (e) {}
    });
    const tiene = (desde, pred) => reqs.some((x) => x.t >= desde && pred(x));
    const contar = (desde, pred) => reqs.filter((x) => x.t >= desde && pred(x)).length;

    await pg.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await pg.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(pg);
    await despedirBienvenida(pg);
    await pg.screenshot({ path: path.join(QA, '01-inicio.png') }).catch(() => {});

    // D1/D2 · la precarga ociosa corre sola, sin navegar a ningún lado.
    const t0 = Date.now();
    const chunksEsp = ['chunk-analisis', 'chunk-ajustes', 'chunk-terminos', 'chunk-creator', 'chunk-flyer', 'chunk-reel'];
    let completo = false;
    while (Date.now() - t0 < 30000) {
      if (chunksEsp.every((c) => tiene(0, (x) => x.path.includes(c))) && tiene(0, (x) => x.path === '/api/autopilot')) { completo = true; break; }
      await pg.waitForTimeout(600);
    }
    ok(chunksEsp.every((c) => tiene(0, (x) => x.path.includes(c))), 'D1 · sin navegar, la app ya trajo TODOS los chunks de cliente (analisis, ajustes, terminos, creator, flyer, reel)', 'faltan: ' + chunksEsp.filter((c) => !tiene(0, (x) => x.path.includes(c))).join(','));
    ok(tiene(0, (x) => x.path === '/api/autopilot') && tiene(0, (x) => x.path === '/api/settings/ritmo') && tiene(0, (x) => x.path === '/api/oficina/bandeja'), 'D2 · sin navegar, ya están los datos de Autopilot, Ritmo y Bandeja (en la caché GET)');

    // D8 · Bandeja entra sin pedir su dato (sale de la caché).
    const tBand = Date.now();
    await pg.evaluate(() => { location.hash = '#/app/bandeja'; });
    await pg.waitForTimeout(3000);
    ok(contar(tBand, (x) => x.path === '/api/oficina/bandeja') === 0, 'D8 · Bandeja abre sin un solo pedido nuevo de su dato (estaba precargado)', 'pedidos tras navegar: ' + contar(tBand, (x) => x.path === '/api/oficina/bandeja'));
    await pg.screenshot({ path: path.join(QA, '02-bandeja.png') }).catch(() => {});

    // D3 · Ajustes → Autopilot entra completo, sin chunk ni dato nuevo.
    const tAj = Date.now();
    await pg.evaluate(() => { location.hash = '#/app/ajustes'; });
    await esperarEval(pg, () => !!document.getElementById('ajsec-auto'), null, 10000);
    await pg.evaluate(() => { try { ajNav('auto'); } catch (e) {} }).catch(() => {});
    const btnListo = await esperarEval(pg, () => {
      const b = document.getElementById('btnAutopilotToggle');
      return !!b && /Activado|Activar/.test(b.textContent || '') && !/Cargando/.test(b.textContent || '');
    }, null, 10000);
    ok(btnListo, 'D3a · la tarjeta Autopilot muestra su estado real al entrar (nada de «Cargando…»)');
    ok(contar(tAj, (x) => x.path === '/api/autopilot' && x.m === 'GET') === 0 && contar(tAj, (x) => x.path.includes('chunk-ajustes')) === 0, 'D3b · entrar a Autopilot no pidió ni el chunk ni el dato: salió de la precarga', 'GET autopilot tras entrar: ' + contar(tAj, (x) => x.path === '/api/autopilot' && x.m === 'GET'));
    await pg.screenshot({ path: path.join(QA, '03-autopilot-al-entrar.png') }).catch(() => {});

    // D6 · el interruptor de Publicación se mueve EN EL ACTO (POST demorado 900 ms).
    await pg.route('**/api/autopilot', async (route) => {
      const rq = route.request();
      if (rq.method() === 'POST') { await new Promise((r) => setTimeout(r, 900)); }
      await route.continue().catch(() => {});
    });
    const lblAntes = await pg.evaluate(() => (document.getElementById('btnAutopilotToggle') || {}).textContent || '');
    await pg.click('#btnAutopilotToggle');
    await pg.waitForTimeout(300);
    const lblActo = await pg.evaluate(() => (document.getElementById('btnAutopilotToggle') || {}).textContent || '');
    ok(lblAntes.trim() !== lblActo.trim() && /Activado|Activar/.test(lblActo), 'D6a · con la red demorada, el interruptor de Publicación ya se dio vuelta a los 300 ms del toque', `antes="${lblAntes.trim()}" a los 300ms="${lblActo.trim()}"`);
    await pg.waitForTimeout(2200);
    const verdad = await pg.evaluate(async () => { const r = await fetch('/api/autopilot', { credentials: 'same-origin' }); const j = await r.json(); return !!j.enabled; }).catch(() => null);
    const lblFinal = await pg.evaluate(() => (document.getElementById('btnAutopilotToggle') || {}).textContent || '');
    ok(verdad !== null && (verdad ? /Activado/.test(lblFinal) : /Activar/.test(lblFinal) && !/Activado/.test(lblFinal)), 'D6b · al volver la respuesta, lo pintado coincide con la verdad del servidor', `server=${verdad} final="${lblFinal.trim()}"`);
    await pg.unroute('**/api/autopilot').catch(() => {});

    // D7 · Ritmo: toque optimista y reversa honesta si el servidor rechaza.
    await pg.evaluate(() => { try { ajNav('ritmo'); } catch (e) {} }).catch(() => {});
    const hayToggles = await esperarEval(pg, () => document.querySelectorAll('[data-ritmo-dia]').length === 7, null, 10000);
    ok(hayToggles, 'D7a · la pantalla de Ritmo muestra sus 7 interruptores');
    await pg.route('**/api/settings/ritmo', async (route) => {
      if (route.request().method() === 'POST') { await new Promise((r) => setTimeout(r, 900)); await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'falla_simulada' }) }).catch(() => {}); return; }
      await route.continue().catch(() => {});
    });
    const estado0 = await pg.evaluate(() => [...document.querySelectorAll('[data-ritmo-dia]')].map((b) => b.classList.contains('on')));
    const idxOn = estado0.findIndex(Boolean);
    await pg.evaluate((i) => { const b = document.querySelectorAll('[data-ritmo-dia]')[i]; if (b) b.click(); }, idxOn);
    await pg.waitForTimeout(300);
    const estadoActo = await pg.evaluate(() => [...document.querySelectorAll('[data-ritmo-dia]')].map((b) => b.classList.contains('on')));
    ok(estadoActo[idxOn] === false, 'D7b · el interruptor de Ritmo se apagó en el acto, antes de que el servidor responda');
    await pg.waitForTimeout(2200);
    const estadoFinal = await pg.evaluate(() => [...document.querySelectorAll('[data-ritmo-dia]')].map((b) => b.classList.contains('on')));
    const avisoVisible = await pg.evaluate(() => { const a = document.getElementById('ritmoAviso'); return !!a && a.style.display !== 'none' && (a.textContent || '').length > 3; });
    ok(estadoFinal[idxOn] === true && avisoVisible, 'D7c · el servidor rechazó (500) y el interruptor volvió a su estado real, con el aviso visible: reversa honesta');
    await pg.unroute('**/api/settings/ritmo').catch(() => {});
    await pg.screenshot({ path: path.join(QA, '04-ritmo-reversa.png') }).catch(() => {});

    // D4/D5 · intención y feedback sobre una casilla del Inicio.
    await pg.evaluate(() => { location.hash = '#/app/inicio'; });
    await pg.waitForSelector('#inicioView', { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(1200);
    // La casilla a probar: una cuyo detalle NUNCA se pidió todavía (si el
    // dato ya estuviera en la caché, la intención no necesita red y el
    // pedido no se vería: la prueba elige el caso que sí o sí paga red
    // cuando nadie precarga).
    const pedidosPrevios = new Set(reqs.filter((x) => x.path.startsWith('/api/posts/')).map((x) => x.path));
    const tile = await pg.evaluate((previos) => {
      const els = [...document.querySelectorAll('.hf-tile[data-post-id], .fp-tile[data-post-id], [data-post-id]')];
      const el = els.find((e) => e.dataset && e.dataset.postId && !previos.includes('/api/posts/' + e.dataset.postId)) || els[0];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      return el.dataset ? el.dataset.postId : null;
    }, [...pedidosPrevios]);
    ok(!!tile, 'D4a · el Inicio tiene una casilla de posteo para probar el toque', 'sin casilla');
    if (tile) {
      const tInt = Date.now();
      const pressOk = await pg.evaluate((id) => {
        const el = document.querySelector(`[data-post-id="${id}"]`);
        if (!el) return null;
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
        return el.classList.contains('pz-press');
      }, tile);
      ok(pressOk === true, 'D5 · al apoyar el dedo, la casilla gana .pz-press en el acto (el toque se siente)');
      let pidio = false;
      for (let i = 0; i < 8 && !pidio; i++) { pidio = tiene(tInt, (x) => x.path === '/api/posts/' + tile); if (!pidio) await pg.waitForTimeout(350); }
      ok(pidio, 'D4b · sin navegar, el pointerdown ya salió a buscar el dato del posteo (precarga por intención)');
      await pg.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true })));
    }

    // D9 · la función de precarga del posteo trae su imagen héroe (la de mañana, que la grilla no cargó a 640).
    const heroOk = await pg.evaluate((id) => typeof pzPreloadPost === 'function' ? (pzPreloadPost(id, ''), true) : false, mananaId).catch(() => false);
    let heroReq = false;
    if (heroOk) {
      const tH = Date.now() - 50;
      for (let i = 0; i < 8 && !heroReq; i++) { heroReq = tiene(tH, (x) => x.path.includes('es-2@640.webp')); if (!heroReq) await pg.waitForTimeout(350); }
    }
    ok(heroOk && heroReq, 'D9 · pzPreloadPost trae el dato y la imagen héroe (640) del posteo antes de abrirlo');

    ok(pageErrors.length === 0, 'D10 · sin errores de página en toda la navegación', pageErrors.slice(0, 3).join(' | '));
    await pg.screenshot({ path: path.join(QA, '05-inicio-final.png') }).catch(() => {});
    await browser.close().catch(() => {});
  } catch (e) {
    ok(false, '§C/D sin excepciones', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-300));
  } finally {
    await kill();
  }
  console.log(`\n=== PRECARGA-TOTAL ${CONTROL ? '(CONTROL base v1471)' : '(lote v1473)'}: ${pass} ok · ${fail} mal ===`);
  process.exit(fail ? 1 : 0);
})();
