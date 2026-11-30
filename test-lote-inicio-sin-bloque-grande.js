#!/usr/bin/env node
/* LOTE INICIO-SIN-BLOQUE-GRANDE (dueño 30/11 ~08:22, chat Posty CM,
   con captura de su Inicio en vivo: «¿qué opinás si el inicio es
   así y el posteo del día en grande arriba de todo lo sacamos?» →
   veredicto a favor → «Dale, sacalo»).
   REVIERTE su orden del 29/11 21:32 (POSTEO-DEL-DIA-ARRIBA,
   v1431): el bloque grande duplicaba en la misma pantalla lo que
   ya es la primera casilla de la grilla.
   EL CAMBIO (solo composición de inicioView):
   - Sale el bloque grande del posteo del día (hoyBloqueHTML /
     pzHoyHoyHTML como primer hijo de #inicioView).
   - El Inicio queda: tira de la semana → perfil → grilla. Nada
     más arriba.
   - El posteo del día sigue siendo la PRIMERA casilla de la
     grilla (orden por salida) con su marca «HOY» — no se toca.
   - La pantalla de detalle queda INTACTA: marco de Instagram,
     su píldora de salida, su cuenta regresiva donde va y su
     tira de cambios (este lote no la toca: el diff lo prueba).
   - La tarjeta de chat general NO vuelve (orden 29/11 17:41).
   - pzHoyHoyHTML y pzHoyCardHTML quedan definidos.
   §A estáticos · §C boot real + API · §D Chromium táctil (feed
   LARGO: el Inicio abre directo en semana+perfil+grilla sin
   bloque ni hueco, primera casilla = hoy con marca, toque que
   abre el detalle completo, cuenta sin posteo de hoy, cuenta EN,
   QA 390px).
   NOTA DE SIEMBRA: la zona de las cuentas semilla es
   America/Los_Angeles para que el posteo de hoy (19:00 de la
   cuenta) quede en el futuro durante la corrida.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-inicio-sin-bloque-grande');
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
ok(SRV.includes("const BUILD_ID = '20261105-v1435'"), 'A1 · BUILD de server.js en v1435');
ok(APP.includes("const PZ_BUILD = '20261105-v1435'"), 'A2 · PZ_BUILD de app.js en v1435 (paridad)');
ok(IDX.includes('app.js?v=1016'), 'A3 · index ES sirve app.js?v=1016');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261433 en AMBOS index (este lote no toca styles.css)');
ok(!APP.includes('const hoyBloqueHTML') && !APP.includes('${hoyBloqueHTML}') && !APP.includes('pzHoyHoyHTML(hoyPostR1'), 'A5 · inicioView YA NO compone ni rinde el bloque grande del posteo del día');
{
  const iDiv = APP.indexOf('<div id="inicioView" class="hf-wrap');
  const iTagEnd = iDiv > -1 ? APP.indexOf('>', iDiv) : -1;
  const iTira = APP.indexOf('${hoyTiraTopHTML}');
  const iCols = APP.indexOf('<div class="iwp-cols">');
  const iGrid = APP.indexOf('${gridHTML}');
  ok(iDiv > -1 && iTira > iTagEnd && iCols > iTira && iGrid > iCols, 'A6 · la composición del Inicio es tira de la semana → columnas (perfil + grilla), sin bloque del día en el medio');
}
ok(!APP.includes('const chatGeneralHTML') && !APP.includes('${chatGeneralHTML}'), 'A7 · la tarjeta general de chat sigue AFUERA del Inicio (orden 17:41 intacta)');
ok(APP.includes('function pzHoyHoyHTML(p, o)') && APP.includes('function pzHoyCardHTML(p, o)') && APP.includes('function iwpChatCardHTML(en)'), 'A8 · pzHoyHoyHTML, pzHoyCardHTML e iwpChatCardHTML siguen definidos');
ok(APP.includes("pzHoyCardHTML(p, { hero: true, sinCuando: true, en, tz, prop: null })"), 'A9 · la pantalla del detalle sigue componiendo su héroe (marco IG) como en v1414');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1828, 'A10 · censo de funciones de app.js: 1828 (M78 · sin funciones nuevas ni borradas: sale una instancia, no una función)', 'conteo=' + fns.size);
}

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35851;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-sin-bloque-'));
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
    const email = 'feedlargo@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de feed largo');
    const email2 = 'feedsin@test.local';
    const reg2 = await req('POST', '/api/auth/register', { email: email2, password: 'secreta123' });
    const cab2 = String(reg2.setCookie).split(';')[0];
    const cname2 = cab2.split('=')[0], cvalue2 = cab2.slice(cname2.length + 1);
    ok(!!cvalue2, 'C3 · registro de la cuenta sin posteo de hoy');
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
    const bundle = await (await fetch(`${BASE}/app.js?v=1016`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1435'") && !bundle.includes('const hoyBloqueHTML') && !bundle.includes('const chatGeneralHTML'), 'C5 · el bundle servido es el del lote (SIN bloque del día en el Inicio; la tarjeta de chat sigue sin componerse)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1016'), 'C6 · el index servido (con sesión) apunta a app.js?v=1016');

    console.log('\n— D. Chromium táctil: el Inicio abre en el feed, el día vive en su casilla —');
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
    const estructura = (pg) => pg.evaluate((ids) => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const tira = q('#pzHoyTira');
      const head = q('.hf-head');
      const grid = q('.hf-grid');
      const tiles = qa('#inicioView .hf-grid .hf-tile[data-post-id]');
      const primera = tiles.length ? tiles[0] : null;
      const tileHoy = q(`.hf-tile[data-post-id="${ids.hoy}"]`);
      const detTira = q('.pz-hoy-tira-detalle');
      const apv = q('.apv-wrap');
      return {
        hash: location.hash,
        scrollY: window.scrollY,
        inicioView: vis(q('#inicioView')),
        bloque: !!q('#inicioView .pz-hoy-hoy'),
        tiraTop: tira ? tira.getBoundingClientRect().top : null,
        headTop: head ? head.getBoundingClientRect().top : null,
        gridTop: grid ? grid.getBoundingClientRect().top : null,
        perfilHead: !!head,
        grilla: qa('.hf-grid').length,
        tiles: tiles.length,
        primeraId: primera ? primera.getAttribute('data-post-id') : '',
        primeraTop: primera ? primera.getBoundingClientRect().top : null,
        primeraLeft: primera ? primera.getBoundingClientRect().left : null,
        tileHoy: !!tileHoy,
        tileHoyBadge: !!(tileHoy && tileHoy.querySelector('.hf-hoy-bar')), // (re-pin MARCA-HOY-BARRA v1440: la marca del día es la barra marino al pie)
        tiraSemana: !!tira,
        tiraDetalleHoy: !!(detTira && detTira.getAttribute('data-pz-hoy-detalle') === String(ids.hoy)),
        chatCard: !!q('#inicioView .iwp-chat'),
        marcoEnDetalle: !!q('.apv-wrap .pz-ig'),
        apvTexto: apv ? apv.textContent.replace(/\s+/g, ' ').slice(0, 400) : '',
        apvPill: apv && apv.querySelector('.apv-pill') ? apv.querySelector('.apv-pill').textContent.replace(/\s+/g, ' ').trim() : '',
        apvActos: !!(apv && apv.querySelector('[data-pz-hoy-editar]') && apv.querySelector('[data-pz-hoy-frenar]') && apv.querySelector('[data-pz-hoy-eliminar]')),
        vozEnDetalle: !!(apv && apv.querySelector('.pz-voz-input') && apv.querySelector('[data-pz-voz-send]')),
      };
    }, { hoy: hoyId });

    // (1) Feed largo: el Inicio abre directo en el feed, sin bloque.
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page);
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    const eIni = await estructura(page);
    ok(!eIni.bloque && eIni.inicioView && eIni.scrollY === 0, 'D1 · con posteo del día armado y feed largo, el Inicio abre SIN el bloque grande (no existe .pz-hoy-hoy en el Inicio)', JSON.stringify(eIni));
    ok(eIni.tiraTop !== null && eIni.tiraTop < 844 && eIni.headTop !== null && eIni.gridTop !== null && eIni.tiraTop < eIni.headTop && eIni.headTop < eIni.gridTop, 'D2 · lo primero que se ve es la tira de la semana, después el perfil y la grilla — en ese orden y dentro del primer viewport la tira', JSON.stringify({ t: eIni.tiraTop, h: eIni.headTop, g: eIni.gridTop }));
    ok(eIni.primeraId === String(hoyId) && eIni.tileHoyBadge, 'D3 · la PRIMERA casilla de la grilla es el posteo de hoy, con su marca HOY', JSON.stringify(eIni));
    ok(eIni.tiraSemana && eIni.perfilHead && eIni.grilla === 1 && eIni.tiles >= 15 && eIni.tiraDetalleHoy, 'D4 · el feed está COMPLETO: tira (con su tarjeta del día), perfil y la grilla larga entera', JSON.stringify({ tiles: eIni.tiles, tira: eIni.tiraSemana, head: eIni.perfilHead }));
    ok(!eIni.chatCard, 'D5 · la tarjeta de chat general sigue AFUERA del Inicio', JSON.stringify(eIni));
    await page.screenshot({ path: path.join(QA, 'inicio-sin-bloque-viewport.png') });
    await page.screenshot({ path: path.join(QA, 'inicio-sin-bloque-full.png'), fullPage: true });

    // (2) Tocar la casilla de hoy abre su detalle COMPLETO.
    await despedirBienvenida(page);
    await despedirCelebracion(page);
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
    const eDet = await estructura(page);
    ok(tapOk && fueDetalle && eDet.marcoEnDetalle && !eDet.inicioView, 'D6 · tocar la casilla de hoy abre su pantalla de detalle (marco de Instagram, v1414 intacta)', JSON.stringify(eDet));
    // La píldora de salida del detalle es la de v1414 para un
    // programado en automático: «Sale solo a las 19:00» (apvPill);
    // la cuenta regresiva («Sale en X h») es la rama pending de la
    // misma píldora. Este lote no toca esa pantalla: se afirma que
    // su contenido vigente llega entero — píldora de salida, tira
    // de cambios y fila de acciones.
    ok(/Sale solo a las 19:00/.test(eDet.apvPill) && eDet.vozEnDetalle && eDet.apvActos, 'D7 · el detalle conserva TODO lo suyo: píldora de salida («Sale solo a las 19:00»), tira de cambios y fila de acciones (Editar/Frenar/Eliminar)', JSON.stringify({ pill: eDet.apvPill, voz: eDet.vozEnDetalle, actos: eDet.apvActos }));
    await page.screenshot({ path: path.join(QA, 'detalle-desde-la-casilla.png'), fullPage: true });

    // (3) Volver → el Inicio sin bloque otra vez.
    await despedirBienvenida(page);
    await despedirCelebracion(page);
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 15000);
    await page.waitForTimeout(500);
    const eBack = await estructura(page);
    ok(eBack.inicioView && !eBack.bloque && eBack.grilla === 1 && eBack.primeraId === String(hoyId) && !eBack.chatCard, 'D8 · volver cae en el Inicio sin bloque, con el posteo de hoy primero en la grilla', JSON.stringify(eBack));

    // (4) Cuenta SIN posteo de hoy: abre con el feed, sin bloque ni hueco.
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
    ok(eSin.inicio && eSin.head && eSin.tira && !eSin.bloque && !eSin.chat, 'D9 · sin posteo de hoy: el Inicio abre con el feed, sin bloque ni hueco, sin tarjeta de chat', JSON.stringify(eSin));
    await page2.screenshot({ path: path.join(QA, 'inicio-sin-posteo-de-hoy.png'), fullPage: true });

    // (5) Cuenta EN: la misma composición, sin bloque, hoy primero.
    const ctx3 = await browser.newContext(ctxOpts);
    await ctx3.addCookies([{ name: cname3, value: cvalue3, url: BASE }]);
    const page3 = await ctx3.newPage();
    page3.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page3.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page3.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays(page3);
    await despedirBienvenida(page3);
    await despedirCelebracion(page3);
    await esperarEval(page3, () => !!document.querySelector('#inicioView .hf-grid'), null, 20000);
    await page3.waitForTimeout(600);
    const eEn = await page3.evaluate((id) => {
      const tiles = [...document.querySelectorAll('#inicioView .hf-grid .hf-tile[data-post-id]')];
      const primera = tiles.length ? tiles[0] : null;
      const tileHoy = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      return {
        bloque: !!document.querySelector('#inicioView .pz-hoy-hoy'),
        tira: !!document.querySelector('#pzHoyTira'),
        head: !!document.querySelector('.hf-head'),
        primeraId: primera ? primera.getAttribute('data-post-id') : '',
        badge: !!(tileHoy && tileHoy.querySelector('.hf-hoy-bar')), // (re-pin MARCA-HOY-BARRA v1440)
        chat: !!document.querySelector('#inicioView .iwp-chat'),
      };
    }, hoyIdEn);
    ok(!eEn.bloque && eEn.tira && eEn.head && eEn.primeraId === String(hoyIdEn) && eEn.badge && !eEn.chat, 'D10 · la cuenta EN compone igual: sin bloque grande, hoy primero en la grilla con su marca, sin tarjeta de chat', JSON.stringify(eEn));
    await page3.screenshot({ path: path.join(QA, 'inicio-sin-bloque-en.png'), fullPage: true });

    ok(pageErrors.length === 0, 'D11 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nINICIO-SIN-BLOQUE-GRANDE: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
