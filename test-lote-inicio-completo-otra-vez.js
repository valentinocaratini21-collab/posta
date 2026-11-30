#!/usr/bin/env node
/* LOTE INICIO-COMPLETO-OTRA-VEZ (dueño 29/11 16:45, chat Posty CM,
   textual: «ahora me aparece el feed arriba, pero no me aparece el
   post del dia abajo + el chat como estaba antes»). INICIO-FEED-
   PRIMERO (v1423) había sacado el héroe «EL POSTEO DE HOY» de la
   columna del Inicio y el feed quedó arriba — eso le gustó y QUEDA.
   Pero el Inicio quedó sin el posteo del día como bloque y sin
   ninguna puerta de chat: la tarjeta general (iwpChatCardHTML) se
   suprimía con CHAT-NO-REPETIDO (v1353) cuando había posteo del día,
   porque el héroe traía su propia puerta (pzVozStripHTML) — al salir
   el héroe, esa puerta también salió.
   EL CAMBIO DE v1427 (solo composición de inicioView):
   - Debajo del feed vuelve el bloque del posteo del día
     (pzHoyHoyHTML como hoyBloqueHTML) y la tarjeta general de chat
     se monta SIEMPRE (chatGeneralHTML): muere CHAT-NO-REPETIDO.
   (ACTUALIZACIÓN DE VERDAD · LOTE INICIO-SIN-TARJETA-DIA · v1429 ·
   29/11 17:39+17:41: el dueño VIO el Inicio de v1427 y ordenó
   sacar AMBAS piezas — textual: «Quiero que elimines esa parte en
   la pantalla de inicio porque ya la información está en el feed
   con la muestra de que sale el posteo nuevo» y «El chat de abajo
   tambien esta de mas». Las aserciones centrales de esta suite
   quedan SUPERADAS y se reescriben a la verdad vigente, sin
   borrarlas en silencio: el Inicio es SOLO el feed — sin bloque
   del día y sin tarjeta de chat —; el posteo vive en su pantalla
   propia (v1414, intacta) y el chat en la suya (#/app/chat). Los
   pins de sello van a v1429.)
   (ACTUALIZACIÓN DE VERDAD · LOTE POSTEO-DEL-DIA-ARRIBA · v1431 ·
   29/11 21:32: el dueño corrigió — el posteo del día va ARRIBA del
   feed porque con un feed largo la casilla queda enterrada. El
   bloque del día vuelve al Inicio como PRIMER elemento (A5/A6/A9/
   D3/D7 lo afirman presente y primero); la tarjeta de chat sigue
   afuera (verdad de v1429 que no se revierte). La semilla pasa a
   America/Los_Angeles para que las 19:00 de hoy queden en el
   futuro en corridas nocturnas. Los pins van a v1431.)
   §A estáticos · §B VM (iwpChatCardHTML real, sigue definida) ·
   §C boot real + API · §D Chromium táctil (Inicio solo feed +
   detalle intacto + chat en su pantalla + QA a 390px).    (RE-PIN LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: los carruseles
   del producto pierden las flechitas y pasan a deslizamiento nativo
   con snap; la composición que esta suite verifica no cambia. Los
   pins de sello van a v1433 / app.js?v=1016 / styles?v=20261433 —
   este lote SÍ toca styles.css: salen las reglas de flechas.)
   (RE-PIN · LOTE RITMO-DE-POSTEOS-EN-AJUSTES · v1434 · 29/11: los pins
   de sello van a v1434 y app.js?v=1016. El lote suma la sección «Ritmo
   de posteos» en Ajustes y el respeto del ritmo en agenda/día/conserje;
   styles.css no se toca (styles?v=20261433 es el de v1433). Las verdades
   de fondo de esta suite no cambian.)
   (RE-PIN · LOTE INICIO-SIN-BLOQUE-GRANDE · v1435 · 30/11: los pins
   de sello van a v1435 y app.js?v=1016. El dueño revirtió su orden
   del 29/11 21:32 (con captura de su Inicio en vivo: «Dale,
   sacalo»): el bloque grande del posteo del día SALE del Inicio;
   el Inicio queda tira de la semana → perfil → grilla, con el
   posteo del día como primera casilla con su marca HOY y su
   pantalla de detalle intacta. Las aserciones que pineaban el
   bloque en el Inicio se invierten declarando la superseción;
   las de lo que sigue vivo (detalle, marca HOY, orden de
   grilla, tarjeta de chat afuera) no se tocan. styles.css no se
   toca (styles?v=20261433).)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-inicio-completo-otra-vez');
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
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261410 en AMBOS index (v1433 toca styles.css: salen las flechas)');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
ok(CSS.includes('#inicioView>.iwp-chat{display:block'), 'A4b · la regla de visibilidad de v1427 queda en el CSS (inocua: la tarjeta no se monta en el Inicio)');
ok(!APP.includes('pzHoyHoyHTML(hoyPostR1'), 'A5 · [v1435] inicioView NO compone el bloque del posteo del día (INICIO-SIN-BLOQUE-GRANDE: vuelve la verdad de v1429)');
ok(!APP.includes('const hoyBloqueHTML'), 'A6 · [v1435] el compuesto hoyBloqueHTML no está en inicioView');
ok(!APP.includes('const chatGeneralHTML'), 'A7 · la tarjeta general de chat sigue SIN componerse en inicioView (vive en su pantalla propia)');
ok(!APP.includes("HF_VISITOR || hoyPostR1 ? '' : iwpChatCardHTML(enHome)"), 'A8 · la supresión CHAT-NO-REPETIDO sigue muerta (no volvió ninguna forma de la tarjeta al Inicio)');
{
  const iGrid = APP.indexOf('${gridHTML}');
  const iBloque = APP.indexOf('${hoyBloqueHTML}');
  const iChat = APP.indexOf('${chatGeneralHTML}');
  ok(iGrid > 0 && iBloque === -1 && iChat === -1, 'A9 · [v1435] el retorno de inicioView NO rinde el bloque del día en ninguna parte; la grilla sí, y la tarjeta de chat en ninguna parte', `grid=${iGrid} bloque=${iBloque} chat=${iChat}`);
}
ok(APP.includes('function pzHoyHoyHTML(p, o)') && APP.includes('function pzHoyCardHTML(p, o)') && APP.includes('function iwpChatCardHTML(en)'), 'A10 · pzHoyHoyHTML, pzHoyCardHTML e iwpChatCardHTML siguen definidos');
ok(APP.includes("pzHoyCardHTML(p, { hero: true, sinCuando: true, en, tz, prop: null })"), 'A11 · la pantalla del detalle sigue componiendo su héroe (marco IG) como en v1414');

// ---------- §B: VM con iwpChatCardHTML real ----------
console.log('\n— B. VM: la tarjeta general de chat (definición viva; ya no se monta en el Inicio) —');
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
{
  const sb = { console };
  vm.createContext(sb);
  vm.runInContext(extractFn(APP, 'iwpChatCardHTML'), sb);
  const hEs = vm.runInContext('iwpChatCardHTML', sb)(false);
  ok(hEs.includes('iwp-chat') && hEs.includes('Escribile a Posty') && hEs.includes('pzChatGeneralAbrir()'), 'B1 · la tarjeta ES se sigue componiendo igual (la función no se rompió)', hEs.slice(0, 120));
  const hEn = vm.runInContext('iwpChatCardHTML', sb)(true);
  ok(hEn.includes('Write to Posty'), 'B2 · la tarjeta EN habla inglés');
}

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35821;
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-inicio-completo-'));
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
    // Cuenta 1: semana viva con posteo de hoy (carrusel 19:00, como el 830 de la casa).
    const email = 'completo@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta con posteo de hoy');
    // Cuenta 2: con feed (un publicado de ayer) pero SIN posteo de hoy.
    const email2 = 'completosin@test.local';
    const reg2 = await req('POST', '/api/auth/register', { email: email2, password: 'secreta123' });
    const cab2 = String(reg2.setCookie).split(';')[0];
    const cname2 = cab2.split('=')[0], cvalue2 = cab2.slice(cname2.length + 1);
    ok(!!cvalue2, 'C3 · registro de la cuenta sin posteo de hoy');
    let hoyId = 0;
    const hoyYmd = ymdInTz(new Date(), TZ);
    {
      const db = new DatabaseSync(dbPath);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (uid, row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      const seedUser = (em) => {
        const u = db.prepare('SELECT id FROM users WHERE email = ?').get(em);
        const uid = Number(u.id);
        db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
        try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
        catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
        db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
        db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
        const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo\nPan dulce todo el año', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
        return uid;
      };
      const uid = seedUser(email);
      ins(uid, { user_id: uid, image_path: '/media/es-3.jpg', caption: 'El pan dulce, recién salido', status: 'published', media_type: 'image', ig_media_id: 'igm_ayer_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      ins(uid, { user_id: uid, image_path: '/media/es-4.jpg', caption: 'La torta de pera', status: 'published', media_type: 'image', ig_media_id: 'igm_torta_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -3), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -3), '19:01', TZ), approval: 'approved' });
      hoyId = ins(uid, { user_id: uid, image_path: '/media/es-1.jpg', caption: 'Una semana de Malvón — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      ins(uid, { user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      const uid2 = seedUser(email2);
      ins(uid2, { user_id: uid2, image_path: '/media/es-5.jpg', caption: 'El salón de ayer', status: 'published', media_type: 'image', ig_media_id: 'igm_salon_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      db.close();
    }
    const cookie = `${cname}=${cvalue}`;
    const bundle = await (await fetch(`${BASE}/app.js?v=1016`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1435'") && !bundle.includes('pzHoyHoyHTML(hoyPostR1') && !bundle.includes('const chatGeneralHTML'), 'C4 · el bundle servido es el de v1435 (sin el bloque del día; la tarjeta de chat sigue afuera)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1016'), 'C5 · el index servido (con sesión) apunta a app.js?v=1016');

    console.log('\n— D. Chromium táctil: el posteo del día arriba, el feed debajo (verdad v1431) —');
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
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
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
            const start = btns.find((b) => /empezar mi prueba|start my trial/i.test(b.textContent));
            if (start) { hit(start); continue; }
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(700);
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
    const estructura = () => page.evaluate((ids) => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const tileHoy = q(`.hf-tile[data-post-id="${ids.hoy}"]`);
      const detTira = q('.pz-hoy-tira-detalle');
      return {
        hash: location.hash,
        inicioView: vis(q('#inicioView')),
        perfilHead: !!q('.hf-head'),
        grilla: qa('.hf-grid').length,
        tiles: qa('.hf-tile[data-post-id]').length,
        tileHoy: !!tileHoy,
        tileHoyBadge: !!(tileHoy && tileHoy.querySelector('.hf-hoy-bar')), // (re-pin MARCA-HOY-BARRA v1440)
        tiraSemana: !!q('#pzHoyTira'),
        tiraDetalleHoy: !!(detTira && detTira.getAttribute('data-pz-hoy-detalle') === String(ids.hoy)),
        bloque: !!q('#inicioView .pz-hoy-hoy'),
        marcoEnInicio: !!q('#inicioView .pz-ig'),
        chat: !!q('#inicioView .iwp-chat'),
        marcoEnDetalle: !!q('.apv-wrap .pz-ig'),
      };
    }, { hoy: hoyId });

    // (1) El Inicio: el bloque del día ARRIBA, el feed debajo.
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays();
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page.waitForTimeout(600);
    const eIni = await estructura();
    ok(eIni.inicioView && eIni.perfilHead && eIni.grilla === 1 && eIni.tiles >= 3 && eIni.tiraSemana, 'D1 · el feed sigue debajo, intacto: tira, perfil y grilla como en INICIO-FEED-PRIMERO', JSON.stringify(eIni));
    ok(eIni.tileHoy && eIni.tileHoyBadge && eIni.tiraDetalleHoy, 'D2 · la casilla de hoy en la grilla y la tarjeta del día en la tira, intactas', JSON.stringify(eIni));
    ok(!eIni.bloque && !eIni.marcoEnInicio, 'D3 · [v1435] el bloque del posteo del día NO está en el Inicio: ni bloque ni marco (vuelve la verdad de v1429)', JSON.stringify(eIni));
    ok(!eIni.chat, 'D4 · la tarjeta general de chat sigue SIN estar en el Inicio', JSON.stringify(eIni));
    await page.screenshot({ path: path.join(QA, 'inicio-solo-feed.png'), fullPage: true });

    // (2) La casilla de hoy sigue abriendo la pantalla propia (v1414 intacta).
    let centroTile = null;
    for (let i = 0; i < 6 && !centroTile; i++) {
      const c = await page.evaluate((id) => {
        const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
        if (!t) return null;
        try { t.scrollIntoView({ block: 'center' }); } catch (e) {}
        const r0 = t.getBoundingClientRect();
        try { window.scrollTo({ top: Math.max(0, r0.top + window.scrollY - window.innerHeight / 2 + r0.height / 2), behavior: 'instant' }); } catch (e) {}
        const r = t.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        const el = document.elementFromPoint(x, y);
        return (el && el.closest && el.closest(`.hf-tile[data-post-id="${id}"]`)) ? { x, y } : null;
      }, hoyId);
      if (c) centroTile = c; else await page.waitForTimeout(400);
    }
    ok(!!centroTile, 'D5 · la casilla de hoy es tocable en la grilla');
    await page.touchscreen.tap(centroTile.x, centroTile.y);
    await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 15000);
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const eHoy = await estructura();
    ok(eHoy.marcoEnDetalle && !eHoy.inicioView, 'D6 · la pantalla propia del posteo sigue intacta (v1414): marco sí, Inicio no', JSON.stringify(eHoy));

    // (3) Volver → el Inicio sin bloque del día (v1435).
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 15000);
    await page.waitForTimeout(500);
    const eBack = await estructura();
    ok(eBack.inicioView && eBack.grilla === 1 && !eBack.bloque && !eBack.chat, 'D7 · [v1435] volver cae en el Inicio sin bloque del día y sin tarjeta de chat', JSON.stringify(eBack));

    // (4) El chat general sigue accesible por su puerta de siempre
    // (pzChatGeneralAbrir abre la hoja del chat sobre el Inicio; la
    // ruta #/app/chat rebota a Inicio por diseño desde TAB-SUBIR).
    await page.evaluate(() => { try { pzChatGeneralAbrir(); } catch (e) {} });
    const hojaOk = await esperarEval(page, () => { const sh = document.querySelector('#mzSheet'); return !!sh && !sh.hidden && !!sh.querySelector('#chatCard'); }, null, 15000);
    ok(hojaOk, 'D8 · el chat general sigue accesible: su puerta abre la hoja del chat sobre el Inicio');
    await page.evaluate(() => { const x = document.querySelector('#mzSheetX'); if (x) x.click(); });
    await page.waitForTimeout(500);

    // (5) Cuenta SIN posteo de hoy: Inicio sano, solo feed.
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx2.addCookies([{ name: cname2, value: cvalue2, url: BASE }]);
    const page3 = await ctx2.newPage();
    page3.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page3.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page3.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await page3.waitForTimeout(3000);
    const eSin = await page3.evaluate(() => ({
      inicio: !!document.querySelector('#inicioView'),
      head: !!document.querySelector('.hf-head'),
      bloque: !!document.querySelector('#inicioView .pz-hoy-hoy'),
      chat: !!document.querySelector('#inicioView .iwp-chat'),
    }));
    ok(eSin.inicio && eSin.head && !eSin.bloque && !eSin.chat, 'D9 · sin posteo de hoy: Inicio sano, solo feed, sin huecos', JSON.stringify(eSin));
    await page3.screenshot({ path: path.join(QA, 'inicio-sin-posteo-de-hoy.png'), fullPage: true });
    ok(pageErrors.length === 0, 'D10 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nINICIO-COMPLETO-OTRA-VEZ: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
