#!/usr/bin/env node
/* LOTE POSTEO-HOY-ARRIBA-YA-SALIO (v1452 · decisión del dueño
   30/11 21:23 ART, chat Posty, sobre captura de su Inicio en vivo).
   TRES PARTES, un solo lote, todas en Inicio/grilla:
   1. VUELVE EL BLOQUE DEL POSTEO DEL DÍA ARRIBA DEL FEED —
      REVIERTE v1435 (INICIO-SIN-BLOQUE-GRANDE, de hoy 08:22) por
      decisión nueva del dueño tras un día sin el bloque: «quiero
      volver a poner el post de hoy arriba del feed, me parece que
      ayuda a darle valor al post de hoy». El Inicio queda: tira
      de la semana → BLOQUE → perfil → grilla. NO es el bloque
      viejo textual de v1431: es el escenario del posteo del día
      con su ESTADO (parte 2). La tarjeta de chat general NO
      vuelve (orden 29/11 17:41 intacta). El toque en el bloque
      lleva al detalle del posteo.
   2. AVISO «YA SALIÓ» CON ESTADO ÚNICO — máquina de estados con
      UN solo protagonista: antes de salir, el bloque muestra el
      posteo de hoy con su cuenta regresiva y su píldora «Se
      postea hoy · <hora configurada>» (HORA-DEL-NEGOCIO), y su
      casilla lleva la pastillita de vidrio «HOY · <hora>» (v1447,
      intacta); cuando SALE, la casilla cambia su pastilla por la
      de vidrio verde «YA SALIÓ» (EN «POSTED»).
      (CORRECCIÓN v1456 · dueño 30/11 22:11, el mismo día: «Una
      vez que sale el posteo del día, no tiene que aparecer el
      posteo de hoy, arriba del feed. Eso sacalo. Solamente
      aparece a partir de cuando el próximo posteo está
      disponible.») El bloque YA NO muestra el posteo publicado:
      al salir el de hoy, el bloque DESAPARECE del Inicio y solo
      vuelve cuando el próximo está armado — ya como próximo. Si
      el próximo ya está listo al salir el de hoy, el bloque pasa
      directo a él y el publicado queda como casilla normal, sin
      pastilla «YA SALIÓ» (el traspaso apaga la marca, como en
      v1452). La pastilla verde de la CASILLA no se toca. ES+EN.
   3. GRILLA SIN MODO OSCURO — sale la atenuación de los
      publicados (.hf-tile.pub con brightness(.58), v334): la
      grilla se ve como el feed real de Instagram, a brillo
      completo; el estado lo cuentan las pastillas, no el
      oscurecimiento. El marco dorado de la casilla del día y la
      pastillita de vidrio no se tocan. La gemela .fp-tile.pub del
      planner de Semana NO se toca (otra superficie).
   §A estáticos · §C boot real + API · §D Chromium (los tres
   estados del bloque + la pastilla en la casilla + el traspaso +
   brillo pleno medido por estilo computado + el detalle al
   tocar el bloque).
   NOTA DE SIEMBRA: zona America/Los_Angeles — el posteo de hoy
   «por salir» es a las 19:00 de la cuenta (futuro durante la
   corrida de la noche ART) y el «ya salido» se publicó hoy a las
   09:05 de la cuenta (pasado, mismo día).
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-posteo-hoy-arriba');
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

console.log('\n— A. Estáticos: sellos, forma, censos y frentes —');
ok(SRV.includes("const BUILD_ID = '20261105-v1456'"), 'A1 · BUILD de server.js en v1456');
ok(APP.includes("const PZ_BUILD = '20261105-v1456'"), 'A2 · PZ_BUILD de app.js en v1456 (paridad)');
ok(IDX.includes('app.js?v=1032'), 'A3 · index ES sirve app.js?v=1032');
ok(IDX.includes('styles.css?v=20261452') && IDXEN.includes('styles.css?v=20261452'), 'A4 · styles?v=20261452 en AMBOS index (este lote NO toca styles.css: el sello de v1452 queda)');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1829, 'A5 · censo de funciones de app.js: 1829 (M78 · el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
{
  const iTira = APP.indexOf('${hoyTiraTopHTML}');
  const iBloque = APP.indexOf('${hoyBloqueHTML}');
  const iCols = APP.indexOf('<div class="iwp-cols">');
  ok(cnt(APP, '${hoyBloqueHTML}') === 1 && iTira > -1 && iBloque > iTira && iCols > iBloque, 'A6 · composición del Inicio: la tira de la semana → el bloque del día → las columnas (perfil+grilla), en ese orden y una sola vez');
}
ok(!CSS.includes('.hf-tile.pub img,.hf-tile.pub video{filter:brightness(.58) saturate(.85)}') && CSS.includes('La atenuación de los publicados SALE'), 'A7 · GRILLA SIN MODO OSCURO: la regla que atenuaba los publicados de la home (.hf-tile.pub con brightness(.58)) SALIÓ de styles.css y el comentario del lote lo registra (la cita histórica de la regla, en un comentario viejo, no es una regla)');
ok(CSS.includes('.fp-tile.pub img,.fp-tile.pub video{filter:brightness(.58) saturate(.85)}'), 'A8 · la gemela del planner de Semana (.fp-tile.pub) queda INTACTA — otra superficie, fuera del lote (declarado)');
{
  const i = CSS.indexOf('.hf-hoy-pill{');
  const regla = i > -1 ? CSS.slice(i, CSS.indexOf('}', i)) : '';
  ok(regla.includes('backdrop-filter:blur(') && regla.includes('border:1px solid rgba(255,255,255') && regla.includes('border-radius:999px') && regla.includes('left:50%'), 'A9 · la pastilla de vidrio de v1447 queda INTACTA (blur, borde fino blanco, cápsula, centrada)');
  ok(CSS.includes('.hf-hoy-pill-salio{') && CSS.includes('rgba(14,92,50'), 'A10 · la variante «YA SALIÓ» existe: mismo vidrio con tinte verde (solo cambia fondo y borde)');
}
ok(APP.includes('hf-hoy-pill hf-hoy-pill-salio') && APP.includes("t.salio = true") && APP.includes('salioPost'), 'A11 · app.js: la marca t.salio nace en homeGridCompose y la casilla la pinta con la pastilla de vidrio + su variante verde');
ok(APP.includes('EL PRÓXIMO POSTEO') && APP.includes('bloqueEstadoR1') && !APP.includes("estado === 'salio'") && !APP.includes('pubHoyR1') && !APP.includes('YA SALIÓ \\u2713') && !APP.includes('POSTED \\u2713'), 'A12 · app.js: el bloque SOLO tiene estado por-salir (hoy/próximo) — el estado publicado de v1452 SALIÓ entero (sin rama, sin cómputo del publicado, sin píldora «YA SALIÓ ✓»/«POSTED ✓» de bloque)');
ok(APP.includes('bloquePostR1.id') && APP.includes('data-pz-cuenta-sale'), 'A13 · el protagonista del bloque se registra para «Cambialo» (PZ_HOY_POSTS) y la cuenta regresiva usa el span que mueve el tick');
ok(cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'scroll-snap-type') === 3, 'A14 · frente CARRUSEL intacto (flecha 14 · pzCar 5 · scroll-snap-type 3)');
ok(cnt(APP, 'ritmo_dias') === 2 && cnt(SRV, 'ritmo_dias') === 6, 'A15 · frente RITMO intacto (ritmo_dias 2 en app.js · 6 en server.js)');
ok(cnt(APP, 'pzInicio') === 28, 'A16 · frente INICIO intacto (pzInicio 28 en app.js)');
ok(cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'creado_en_revision') === 4, 'A17 · frente ADS intacto en server.js (pausar-impulso 3 · creado_en_revision 4)');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'stampFounder') === 6, 'A18 · frentes HORA y PUERTA/FUNDADOR intactos en server.js (hora_posteo 8 · stampFounder 6)');
ok(APP.includes('hf-tile-next') && CSS.includes('.hf-tile.hf-tile-next') && CSS.includes('#FEC14D'), 'A19 · el marco dorado de la casilla del día sigue definido e intacto');

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35883;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-hoy-arriba-'));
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
    ok(ver.build === '20261105-v1456', 'C1 · /api/version sirve v1456', JSON.stringify(ver));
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
    const cA = await mkCuenta('arribaantes@test.local');
    const cB = await mkCuenta('arribasalio@test.local');
    const cC = await mkCuenta('arribatranspasa@test.local');
    const cD = await mkCuenta('postedtoday@test.local');
    ok(!!cA.cvalue && !!cB.cvalue && !!cC.cvalue && !!cD.cvalue, 'C2 · registro de las 4 cuentas (antes de salir · ya salió · traspaso · EN posted)');
    const hoyYmd = ymdInTz(new Date(), TZ);
    let hoyIdA = 0, salioIdB = 0, salioIdC = 0, salioIdD = 0;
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
        for (let d = 1; d <= 15; d++) {
          ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + tag + ' ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_arriba_' + tag + '_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01', TZ), approval: 'approved' });
        }
      };
      const publicadoHoy = (uid, img, cap) => ins(uid, { user_id: uid, image_path: img, caption: cap, status: 'published', media_type: 'image', ig_media_id: 'igm_arriba_hoy_' + uid, scheduled_at: zonedWallToUtc(hoyYmd, '09:00', TZ), published_at: zonedWallToUtc(hoyYmd, '09:05', TZ), approval: 'approved' });
      // A · por salir: hoy 19:00 programado + mañana programado.
      const uidA = seedUser('arribaantes@test.local');
      pasados(uidA, 'a');
      hoyIdA = ins(uidA, { user_id: uidA, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      ins(uidA, { user_id: uidA, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      // B · ya salió: hoy publicado a las 09:05, SIN próximo.
      const uidB = seedUser('arribasalio@test.local');
      pasados(uidB, 'b');
      salioIdB = publicadoHoy(uidB, '/media/es-2.jpg', 'El posteo de hoy, ya en la calle');
      // C · traspaso: hoy publicado + mañana ya listo.
      const uidC = seedUser('arribatranspasa@test.local');
      pasados(uidC, 'c');
      salioIdC = publicadoHoy(uidC, '/media/es-3.jpg', 'El posteo de hoy, ya en la calle');
      ins(uidC, { user_id: uidC, image_path: '/media/es-1.jpg', caption: 'El posteo de mañana, ya listo', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      // D · EN: hoy publicado, sin próximo.
      const uidD = seedUser('postedtoday@test.local', 'en');
      pasados(uidD, 'd');
      salioIdD = publicadoHoy(uidD, '/media/es-4.jpg', 'Today\u2019s post, already out');
      db.close();
    }
    const bundle = await (await fetch(`${BASE}/app.js?v=1032`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1456'") && bundle.includes('hf-hoy-pill-salio') && bundle.includes('YA SALIÓ') && bundle.includes('${hoyBloqueHTML}') && !bundle.includes('pubHoyR1'), 'C3 · el bundle servido es el del lote (bloque solo por-salir + pastilla «YA SALIÓ» de la casilla, sin estado publicado)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: `${cA.cname}=${cA.cvalue}` } })).text();
    ok(idxHtml.includes('app.js?v=1032') && idxHtml.includes('styles.css?v=20261452'), 'C4 · el index servido (con sesión) apunta a app.js?v=1032 y styles.css?v=20261452');

    console.log('\n— D. Chromium: el bloque con estado, la pastilla y el brillo —');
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
    const medirBloque = (pg) => pg.evaluate(() => {
      const b = document.querySelector('#inicioView > .pz-hoy-hoy');
      const tira = document.querySelector('#inicioView #pzHoyTira');
      const cols = document.querySelector('#inicioView .iwp-cols');
      const grid = document.querySelector('#inicioView .hf-grid');
      const FOL = Node.DOCUMENT_POSITION_FOLLOWING;
      const txt = (el) => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      return {
        existe: !!b,
        titulo: txt(b && b.querySelector('.pz-hoy-hoy-head h3')),
        pill: txt(b && b.querySelector('.pz-hoy-hoy-pill')),
        cuenta: txt(b && b.querySelector('[data-pz-cuenta-sale]')),
        hayDetalle: !!(b && b.querySelector('[data-pz-hoy-detalle]')),
        despuesDeTira: !!(tira && b && (tira.compareDocumentPosition(b) & FOL)),
        antesDeCols: !!(cols && b && (b.compareDocumentPosition(cols) & FOL)),
        antesDeGrilla: !!(grid && b && (b.compareDocumentPosition(grid) & FOL)),
        chatCard: !!document.querySelector('#inicioView .iwp-chat'),
      };
    });
    const medirCasilla = (pg, id) => pg.evaluate((pid) => {
      const tile = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${pid}"]`);
      if (!tile) return { tile: false };
      const pillHoy = tile.querySelector('.hf-hoy-pill:not(.hf-hoy-pill-salio)');
      const pillSalio = tile.querySelector('.hf-hoy-pill-salio');
      const media = tile.querySelector('img, video');
      const csP = pillSalio ? getComputedStyle(pillSalio) : null;
      return {
        tile: true,
        pillHoy: pillHoy ? pillHoy.textContent.replace(/\s+/g, ' ').trim() : '',
        pillSalio: pillSalio ? pillSalio.textContent.replace(/\s+/g, ' ').trim() : '',
        salioBg: csP ? csP.backgroundColor : '',
        salioBackdrop: csP ? (csP.backdropFilter || csP.webkitBackdropFilter || '') : '',
        filtroMedia: media ? getComputedStyle(media).filter : '(sin media)',
        clases: tile.className,
      };
    }, id);
    const brilloGrilla = (pg) => pg.evaluate(() => {
      const medias = [...document.querySelectorAll('#inicioView .hf-grid .hf-tile img, #inicioView .hf-grid .hf-tile video')];
      const filtros = medias.map((m) => getComputedStyle(m).filter);
      return { n: medias.length, todasNone: filtros.every((f) => f === 'none'), distintas: [...new Set(filtros)] };
    });

    // (A) ANTES DE SALIR: el bloque muestra el posteo de hoy con su
    // píldora de salida y su cuenta regresiva; la casilla lleva la
    // pastilla de vidrio HOY intacta; ninguna pastilla «YA SALIÓ».
    {
      const { ctx, pg } = await abrirCuenta(cA);
      const bl = await medirBloque(pg);
      ok(bl.existe && bl.despuesDeTira && bl.antesDeCols && bl.antesDeGrilla, 'D1 · el bloque del día VOLVIÓ al Inicio, en su orden: tira de la semana → bloque → perfil/grilla (hijo directo de #inicioView)', JSON.stringify(bl));
      ok(bl.titulo === 'EL POSTEO DE HOY' && bl.pill === 'Se postea hoy · 19:00', 'D2 · antes de salir: el bloque dice «EL POSTEO DE HOY» con la píldora «Se postea hoy · 19:00» (la hora configurada de la cuenta)', JSON.stringify(bl));
      ok(/^sale en .+/.test(bl.cuenta || ''), 'D3 · la cuenta regresiva vive en la cabecera del bloque («sale en …», la mueve el tick)', JSON.stringify(bl));
      ok(!bl.chatCard, 'D4 · la tarjeta de chat general sigue AFUERA del Inicio (orden 29/11 17:41 intacta)', JSON.stringify(bl));
      const ca = await medirCasilla(pg, hoyIdA);
      ok(ca.tile && ca.pillHoy === 'HOY · 19:00' && !ca.pillSalio, 'D5 · la casilla de hoy lleva la pastilla de vidrio «HOY · 19:00» de v1447, intacta, y ninguna de «ya salió»', JSON.stringify(ca));
      const br = await brilloGrilla(pg);
      ok(br.n >= 3 && br.todasNone, 'D6 · la grilla de la cuenta A está a BRILLO COMPLETO: ninguna media lleva filtro (filter: none en todas)', JSON.stringify(br));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, 'inicio-antes-es.png') });
      // Tocar la media del bloque abre el detalle del posteo.
      let fueDetalle = false;
      if (bl.hayDetalle) {
        await pg.evaluate(() => { const m = document.querySelector('#inicioView > .pz-hoy-hoy [data-pz-hoy-detalle]'); if (m) m.click(); });
        fueDetalle = await esperarEval(pg, (id) => location.hash === '#/app/post/' + id, hoyIdA, 10000);
      }
      ok(bl.hayDetalle && fueDetalle, 'D7 · tocar la pieza del bloque abre la pantalla de detalle del posteo de hoy', JSON.stringify({ hayDetalle: bl.hayDetalle, fueDetalle }));
      await ctx.close();
    }

    // (B) YA SALIÓ (corrección v1456): el bloque DESAPARECE del
    // Inicio — semana → perfil → grilla, sin hueco — y la casilla
    // cambia su pastilla por la de vidrio verde (no se toca).
    {
      const { ctx, pg } = await abrirCuenta(cB);
      const bl = await medirBloque(pg);
      const sinBloque = await pg.evaluate(() => !document.querySelector('#inicioView .pz-hoy-hoy'));
      const ordenSinBloque = await pg.evaluate(() => {
        const tira = document.querySelector('#inicioView #pzHoyTira');
        const cols = document.querySelector('#inicioView .iwp-cols');
        return !!(tira && cols && (tira.compareDocumentPosition(cols) & Node.DOCUMENT_POSITION_FOLLOWING));
      });
      ok(!bl.existe && sinBloque, 'D8 · ya salió y sin próximo listo: el bloque DESAPARECE del Inicio por completo (ni «YA SALIÓ» ni el posteo de hoy arriba del feed — corrección del dueño 30/11 22:11)', JSON.stringify({ bl, sinBloque }));
      ok(ordenSinBloque, 'D8b · sin bloque, el Inicio queda semana → perfil/grilla pegados, sin hueco', JSON.stringify({ ordenSinBloque }));
      const cb = await medirCasilla(pg, salioIdB);
      ok(cb.tile && cb.pillSalio === 'YA SALIÓ' && !cb.pillHoy, 'D9 · la casilla del posteo que salió cambia su pastilla por la de vidrio «YA SALIÓ» (la de HOY ya no está)', JSON.stringify(cb));
      ok(/blur\(/.test(cb.salioBackdrop || '') && /rgba\(14, 92, 50/.test(cb.salioBg || ''), 'D10 · la pastilla «YA SALIÓ» es el mismo vidrio (blur activo) con el tinte verde medido por estilo computado', JSON.stringify(cb));
      const br = await brilloGrilla(pg);
      ok(br.n >= 3 && br.todasNone && cb.filtroMedia === 'none', 'D11 · la grilla de la cuenta B está a BRILLO COMPLETO: ni los publicados ni los programados llevan filtro oscuro', JSON.stringify({ br, filtro: cb.filtroMedia }));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, 'inicio-despues-es.png') });
      await pg.evaluate((id) => { const t = document.querySelector(`#inicioView .hf-grid .hf-tile[data-post-id="${id}"]`); if (t) t.scrollIntoView({ block: 'center' }); }, salioIdB);
      await pg.waitForTimeout(600);
      await pg.screenshot({ path: path.join(QA, 'grilla-brillo-es.png') });
      await ctx.close();
    }

    // (C) TRASPASO: hoy ya salió PERO el próximo ya está listo —
    // el bloque pasa al próximo y el publicado queda normal.
    {
      const { ctx, pg } = await abrirCuenta(cC);
      const bl = await medirBloque(pg);
      ok(bl.existe && bl.titulo === 'EL PRÓXIMO POSTEO' && bl.pill === 'Se postea mañana · 19:00', 'D12 · con el próximo listo, el bloque pasa a él: «EL PRÓXIMO POSTEO» · «Se postea mañana · 19:00» (el aviso se apaga)', JSON.stringify(bl));
      const cc = await medirCasilla(pg, salioIdC);
      const sinSalio = await pg.evaluate(() => !!document.querySelector('#inicioView .hf-hoy-pill-salio'));
      ok(cc.tile && !cc.pillSalio && !sinSalio, 'D13 · el posteo publicado queda como casilla normal, sin pastilla «YA SALIÓ», en todo el Inicio', JSON.stringify({ cc, sinSalio }));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, 'inicio-traspaso-es.png') });
      await ctx.close();
    }

    // (D) EN: el espejo también pierde el bloque al salir el
    // posteo; la casilla conserva su pastilla «POSTED».
    {
      const { ctx, pg } = await abrirCuenta(cD);
      const bl = await medirBloque(pg);
      ok(!bl.existe, 'D14 · EN: ya salió — el bloque desaparece también en el espejo (nada de «POSTED ✓» arriba del feed)', JSON.stringify(bl));
      const cd = await medirCasilla(pg, salioIdD);
      ok(cd.tile && cd.pillSalio === 'POSTED' && !cd.pillHoy, 'D15 · EN: la casilla lleva la pastilla de vidrio «POSTED»', JSON.stringify(cd));
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: path.join(QA, 'inicio-posted-en.png') });
      await ctx.close();
    }

    ok(pageErrors.length === 0, 'D16 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nPOSTEO-HOY-ARRIBA-YA-SALIO + BLOQUE-SALE-AL-SALIR (v1456): ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
