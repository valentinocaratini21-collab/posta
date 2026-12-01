// LOTE CURA-DE-VERSION-EN-SESION-Y-BARRA-FIJA v1460 — suite propia.
// Dos defectos del dueño (30/11 23:03, sobre v1456 vivo):
//  (1) El bloque del posteo del día seguía arriba del feed tras salir.
//      Diagnóstico probado acá: la máquina del bloque está bien (con la
//      forma real de la casa — publicado hoy + historia compañera armada
//      + sin feed de mañana — NO hay bloque); el teléfono del dueño corre
//      un bundle viejo y la guarda de versión detectaba el build nuevo
//      pero difería la cura a una apertura en frío que en iOS no llega.
//      El lote completa la cura EN SESIÓN sobre Inicio (asentada, una
//      vez por build, anti-loop compartido con la auto-cura del <head>).
//  (2) La barra inferior (Inicio · Subir · Ads) quedaba a mitad de
//      pantalla al deslizar: su backdrop-filter glass se recompone en
//      WebKit contra el contenido que pasa por debajo en cada cuadro
//      del scroll (la misma causa que BLUR-DESK sacó de esta barra en
//      escritorio). El lote le saca el backdrop-filter también en el
//      teléfono, con el fondo casi opaco que ya compensaba en escritorio.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
let okN = 0, malN = 0;
const ok = (cond, nombre, extra) => { if (cond) { okN++; console.log('  ok', nombre); } else { malN++; console.log('  MAL', nombre, extra !== undefined ? '→ ' + String(extra).slice(0, 240) : ''); } };
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('— A. Estáticos: sellos, la completación en sesión, la barra sin vidrio, censo —');
ok(SRV.includes("const BUILD_ID = '20261105-v1460'") || SRV.includes('20261105-v1460'), 'A1 · BUILD_ID v1460 en server.js');
ok(APP.includes("const PZ_BUILD = '20261105-v1460'"), 'A2 · PZ_BUILD v1460 en paridad en app.js');
ok(IDX.includes('app.js?v=1034') && !IDX.includes('app.js?v=1033'), 'A3 · index ES apunta a app.js?v=1034');
ok(IDX.includes('styles.css?v=20261460') && IDXEN.includes('styles.css?v=20261460'), 'A4 · styles.css?v=20261460 en AMBOS index (ES y EN)');
ok(APP.includes('function pzCuraEnSesion(') && APP.includes('function pzCuraEnSesionCondiciones(') && APP.includes('function pzVGuardCompletarSiDifirio('), 'A5 · la completación en sesión existe (pzCuraEnSesion + condiciones + puente)');
ok(cnt(APP, 'pzVGuardCompletarSiDifirio(') >= 3, 'A6 · el puente se llama desde ApplyPending y desde pzVersionGuard (def + 2 llamadas)', cnt(APP, 'pzVGuardCompletarSiDifirio('));
ok(APP.includes("localStorage.getItem('posty_cure_next')") && APP.includes('pzVersionGuardApplyPending'), 'A7 · ApplyPending consume también la marca posty_cure_next en sesión');
ok(APP.includes("sessionStorage.getItem('posty_shell_heal_' + build)") && APP.includes("sessionStorage.setItem('pz_vguard_' + build"), 'A8 · anti-loop compartido: la completación respeta y escribe AMBAS marcas de sesión (head + guarda)');
ok(APP.includes('__pzUltimaRestauracion') && APP.includes('< 3000'), 'A9 · freno VOLVER-SIN-TRABAR: ventana frágil de 3 s desde la restauración antes de navegar');
ok(APP.includes('pzResumeOverlayOpen') && APP.includes('pzCuraEnSesionCondiciones'), 'A10 · frenos al disparar: sin hoja/modal abierto y sin texto en curso (condiciones revalidadas)');
ok(cnt(APP, 'posty_cure_next') >= 4 && APP.includes('pzVGuardReload'), 'A11 · la deferral de siempre queda intacta (pzVGuardReload y sus marcas no se tocaron de fondo)', cnt(APP, 'posty_cure_next'));
const bloqueBarra = CSS.slice(CSS.lastIndexOf('CURA-DE-VERSION-EN-SESION-Y-BARRA-FIJA'));
ok(bloqueBarra.includes('@media(max-width:760px)') && bloqueBarra.includes('.bb-bar') && bloqueBarra.includes('backdrop-filter:none') && bloqueBarra.includes('rgba(255,255,255,.96)'), 'A12 · styles: la barra fija sin backdrop-filter en teléfono (≤760px) con el fondo compensado .96');
ok(CSS.includes('@media(min-width:761px)') && CSS.includes('BLUR-DESK'), 'A13 · el corte de escritorio de BLUR-DESK sigue intacto');
ok(cnt(SRV, 'hora_posteo') === 8 && cnt(SRV, 'ritmo_dias') === 6 && cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'creado_en_revision') === 4 && cnt(SRV, 'stampFounder') === 6 && cnt(SRV, 'REFERRALS_NEEDED') === 7, 'A14 · censo server.js idéntico a la base v1457 verificada por diff (hora 8 · ritmo 6 · pausar 3 · revision 4 · founder 6 · referidos 7)');
ok(cnt(APP, 'ritmo_dias') === 2 && cnt(APP, 'pzInicio') === 28 && cnt(APP, 'todos los meses') === 4 && cnt(APP, 'próxima factura') === 0, 'A15 · censo app.js idéntico a la base verificada por diff (ritmo 2 · pzInicio 28 · copy referidos recurrente vivo 4/0)');
{
  const defs = new Set([...APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)/g)].map((m) => m[1]));
  ok(defs.size === 1834, 'A16 · funciones definidas en app.js: 1834 (1831 de la base re-basada v1459 = 1829 + las 2 de pushes-semanales, + las 3 del lote, ninguna perdida)', defs.size);
  ok(['pzCuraEnSesion', 'pzCuraEnSesionCondiciones', 'pzVGuardCompletarSiDifirio'].every((f) => defs.has(f) && cnt(APP, f + '(') >= 2), 'A17 · las 3 funciones nuevas están definidas y llamadas (auditoría de llamadas)');
}

// ---------- §C/D: boot real + Chromium ----------
console.log('\n— C. Boot real —');
const NM = '/home/hatch/workspace/posta/node_modules';
const { DatabaseSync } = require('node:sqlite');
const PORT = 35931;
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = 'America/Argentina/Buenos_Aires';
const SERIE = '/home/hatch/workspace/your_files/serie-posty/semana-malvon/orden-final';
const OUTD = path.join(ROOT, 'qa-cura-barra');
fs.mkdirSync(OUTD, { recursive: true });
function zonedWallToUtc(ymd, hhmmss, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm, ss] = hhmmss.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm, ss || 0);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute), Number(p.second));
    const diff = Date.UTC(y, m - 1, d, hh, mm, ss || 0) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
const ymdInTz = (instant, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-cura-barra-'));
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
    ok(ver.build === '20261105-v1460', 'C1 · /api/version sirve v1460', JSON.stringify(ver));
    const bundle = await (await fetch(`${BASE}/app.js?v=1034`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1460'") && bundle.includes('function pzCuraEnSesion('), 'C2 · el bundle servido es el del lote (PZ_BUILD v1460 + completación en sesión)');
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
    const cE = await mkCuenta('formareal@test.local');
    const cF = await mkCuenta('traspaso@test.local');
    const cG = await mkCuenta('pendiente@test.local');
    ok(!!cE.cvalue && !!cF.cvalue && !!cG.cvalue, 'C3 · registro de las 3 cuentas (forma real · traspaso · hoy pendiente)');
    const hoyYmd = ymdInTz(new Date(), TZ);
    let idPubE = 0, idPubF = 0, idManF = 0, idHoyG = 0;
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
        db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('posty.communitymanager', 'Posty', 'Marketing', uid);
        const payload = { username: 'posty.communitymanager', name: 'Posty', pic: '/media/es-6.jpg', bio: 'Tu community manager', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'posty.communitymanager', JSON.stringify(payload), Date.now());
        return uid;
      };
      const pasados = (uid, tag) => {
        const imgs = ['es-4.jpg', 'es-5.jpg', 'es-6.jpg'];
        for (let d = 1; d <= 12; d++) ins(uid, { user_id: uid, image_path: '/media/' + imgs[d % 3], caption: 'Pieza publicada ' + tag + ' ' + d, status: 'published', media_type: 'image', ig_media_id: 'igm_cura_' + tag + '_' + d, scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:00:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -d), '19:01:00', TZ), approval: 'approved' });
      };
      // E · FORMA REAL de la casa: publicado hoy (00:00:30 ART) + historia
      // compañera scheduled mañana 00:00:31 + SIN feed de mañana.
      const uidE = seedUser('formareal@test.local');
      pasados(uidE, 'e');
      idPubE = ins(uidE, { user_id: uidE, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos.', status: 'published', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg', '/media/es-4.jpg', '/media/es-5.jpg']), ig_media_id: 'igm_cura_hoy_e', scheduled_at: zonedWallToUtc(hoyYmd, '00:00:30', TZ), published_at: zonedWallToUtc(hoyYmd, '00:05:00', TZ), approval: 'approved' });
      ins(uidE, { user_id: uidE, image_path: '/media/es-1.jpg', caption: 'Te escriben. Respondemos.', status: 'scheduled', media_type: 'story', tipo: 'story', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '00:00:31', TZ), approval: 'auto' });
      // F · traspaso: publicado hoy + feed de mañana armado.
      const uidF = seedUser('traspaso@test.local');
      pasados(uidF, 'f');
      idPubF = ins(uidF, { user_id: uidF, image_path: '/media/es-2.jpg', caption: 'El posteo de hoy, ya en la calle', status: 'published', media_type: 'image', ig_media_id: 'igm_cura_hoy_f', scheduled_at: zonedWallToUtc(hoyYmd, '00:00:30', TZ), published_at: zonedWallToUtc(hoyYmd, '00:05:00', TZ), approval: 'approved' });
      idManF = ins(uidF, { user_id: uidF, image_path: '/media/es-3.jpg', caption: 'El posteo de mañana, ya listo', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00:00', TZ), approval: 'auto' });
      // G · hoy pendiente: programado para hoy 23:55.
      const uidG = seedUser('pendiente@test.local');
      pasados(uidG, 'g');
      idHoyG = ins(uidG, { user_id: uidG, image_path: '/media/es-1.jpg', caption: 'El posteo de hoy, por salir', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(hoyYmd, '23:55:00', TZ), approval: 'auto' });
      db.close();
    }

    console.log('\n— D. Chromium: el bloque, la barra y la cura en sesión —');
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
    async function abrirSesion(ck, hash) {
      const ctx = await browser.newContext(ctxOpts);
      await ctx.addCookies([{ name: ck.cname, value: ck.cvalue, url: BASE }]);
      const pg = await ctx.newPage();
      pg.on('pageerror', (e) => { pg.__errs = (pg.__errs || []).concat(String(e).slice(0, 160)); });
      await pg.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
      await pg.waitForTimeout(3200);
      // Cerrar festejos/hojas de bienvenida (Seguir/Empezar/X), como en las suites hermanas.
      for (let k = 0; k < 8; k++) {
        const quedan = await pg.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200 && cs.display !== 'none' && !el.closest('.bb-bar'); }).length).catch(() => 0);
        if (!quedan) break;
        await pg.evaluate(() => {
          const hit = (el) => { try { el.click(); } catch (e) {} };
          const b = [...document.querySelectorAll('button, [role="button"], a')].find((x) => /^(seguir|empezar|entendido|continuar|vamos|ok)$/i.test((x.textContent || '').trim()));
          if (b) { hit(b); return; }
          const wsk = document.querySelector('#pzWelcomeSkip'); if (wsk) { hit(wsk); return; }
          const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
          if (ov) { const bb = [...ov.querySelectorAll('button, a')].find((x) => /después|ahora no|omitir|saltar|later|skip/i.test(x.textContent)); if (bb) hit(bb); else ov.remove(); }
        }).catch(() => {});
        await pg.waitForTimeout(650);
      }
      await pg.waitForTimeout(600);
      return { ctx, pg };
    }
    // D1 · forma real ⇒ SIN bloque (el diagnóstico del defecto 1).
    {
      const { ctx, pg } = await abrirSesion(cE, '/app/inicio');
      const r = await pg.evaluate(() => ({ bloque: !!document.querySelector('.pz-hoy-hoy'), errores: 0 }));
      ok(!r.bloque, 'D1 · forma real (publicado hoy + historia compañera armada + sin feed de mañana): el bloque NO aparece');
      ok(!(pg.__errs || []).length, 'D1b · sin errores de página en Inicio', (pg.__errs || []).join(' | '));
      await pg.screenshot({ path: path.join(OUTD, 'inicio-sin-bloque.png') });
      // D2 · la barra: sin backdrop-filter en teléfono + pegada al fondo tras scroll completo.
      const barra = await pg.evaluate(async () => {
        const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
        const bar0 = document.querySelector('.bb-bar');
        const cs = getComputedStyle(bar0);
        const muestras = [];
        const total = document.documentElement.scrollHeight;
        for (let y = 0; y <= total; y += 160) {
          window.scrollTo(0, y);
          await sleep(45);
          const b = document.querySelector('.bb-bar');
          if (b) { const rr = b.getBoundingClientRect(); if (rr.height > 0) muestras.push(Math.round(window.innerHeight - rr.bottom)); }
        }
        window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(500);
        const b = document.querySelector('.bb-bar');
        const rr = b.getBoundingClientRect();
        return { bf: cs.backdropFilter, pos: cs.position, muestras, gapFinal: Math.round(window.innerHeight - rr.bottom), docH: total };
      });
      ok(barra.bf === 'none', 'D2 · la barra fija NO usa backdrop-filter en el teléfono (causa iOS fuera)', barra.bf);
      ok(barra.pos === 'fixed' && barra.muestras.every((g) => g === 0) && barra.gapFinal === 0, 'D3 · la barra queda pegada al borde inferior durante TODO el scroll y al fondo (medido, muestras=' + barra.muestras.length + ')', JSON.stringify({ max: Math.max(...barra.muestras, 0), gapFinal: barra.gapFinal }));
      await pg.screenshot({ path: path.join(OUTD, 'inicio-fondo-barra.png') });
      await ctx.close();
    }
    // D4 · traspaso ⇒ bloque del PRÓXIMO con la pieza de mañana (no la de hoy).
    {
      const { ctx, pg } = await abrirSesion(cF, '/app/inicio');
      const r = await pg.evaluate((ids) => {
        const b = document.querySelector('.pz-hoy-hoy');
        return { bloque: !!b, texto: b ? b.innerText.replace(/\s+/g, ' ').slice(0, 160) : '', idsEnBloque: b ? [...b.querySelectorAll('[data-post-id]')].map((e) => e.getAttribute('data-post-id')) : [], ids };
      }, { hoy: String(idPubF), man: String(idManF) });
      ok(r.bloque && /PRÓXIMO/i.test(r.texto) && r.idsEnBloque.includes(r.ids.man) && !r.idsEnBloque.includes(r.ids.hoy), 'D4 · publicado hoy + próximo de feed armado: el bloque es «EL PRÓXIMO POSTEO» con la pieza de mañana', JSON.stringify(r).slice(0, 220));
      await ctx.close();
    }
    // D5 · hoy pendiente ⇒ bloque de hoy.
    {
      const { ctx, pg } = await abrirSesion(cG, '/app/inicio');
      const r = await pg.evaluate(() => { const b = document.querySelector('.pz-hoy-hoy'); return { bloque: !!b, texto: b ? b.innerText.replace(/\s+/g, ' ').slice(0, 120) : '' }; });
      ok(r.bloque && /POSTEO DE HOY/i.test(r.texto), 'D5 · hoy pendiente: el bloque «EL POSTEO DE HOY» aparece como siempre', JSON.stringify(r).slice(0, 160));
      await ctx.close();
    }
    // D6 · LA CURA EN SESIÓN: cliente pintado en Inicio + servidor adelante
    // (interceptado) ⇒ UNA navegación ?fresh=, asentada (≥1,2 s desde la
    // detección), y ninguna segunda (anti-loop). Antes del lote: cero
    // navegaciones (la cura quedaba diferida a una apertura en frío).
    {
      const ctx = await browser.newContext(ctxOpts);
      await ctx.addCookies([{ name: cE.cname, value: cE.cvalue, url: BASE }]);
      const pg = await ctx.newPage();
      let tVg = 0;
      const navs = [];
      pg.on('request', (rq) => { if (rq.resourceType() === 'document') navs.push({ url: rq.url(), t: Date.now() }); });
      await pg.route('**/api/version**', async (route) => {
        const u = route.request().url();
        if (u.includes('shellcheck')) { await route.continue(); return; }
        if (u.includes('vg=') && !tVg) tVg = Date.now();
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, build: '20261105-v9999' }) });
      });
      await pg.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
      // Esperar a que la guarda detecte (pide ?vg=) y la cura complete.
      let navFresca = null;
      for (let i = 0; i < 30 && !navFresca; i++) {
        await pg.waitForTimeout(500);
        navFresca = navs.find((n) => n.url.includes('fresh=20261105-v9999')) || null;
        if (!tVg && i > 10) break;
      }
      ok(!!navFresca, 'D6 · con la app pintada en Inicio y el servidor adelante, la cura COMPLETA en sesión: navega una vez con ?fresh=<build nuevo>');
      if (navFresca && tVg) ok(navFresca.t - tVg >= 1200, 'D7 · la navegación es ASENTADA (≥1,2 s desde la detección; nunca en el instante frágil)', (navFresca.t - tVg) + 'ms');
      await pg.waitForTimeout(6000);
      const frescas = navs.filter((n) => n.url.includes('fresh='));
      ok(frescas.length === 1, 'D8 · anti-loop: exactamente UNA navegación con sello fresco en toda la sesión', frescas.length);
      await ctx.close();
    }
    // D9 · fuera de Inicio la deferral sigue: en Ads NO se navega en caliente.
    {
      const ctx = await browser.newContext(ctxOpts);
      await ctx.addCookies([{ name: cE.cname, value: cE.cvalue, url: BASE }]);
      const pg = await ctx.newPage();
      const navs = [];
      pg.on('request', (rq) => { if (rq.resourceType() === 'document') navs.push(rq.url()); });
      await pg.route('**/api/version**', async (route) => {
        const u = route.request().url();
        if (u.includes('shellcheck')) { await route.continue(); return; }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, build: '20261105-v9999' }) });
      });
      await pg.goto(`${BASE}/#/app/ads`, { waitUntil: 'load' });
      await pg.waitForTimeout(9000);
      const pend = await pg.evaluate(() => { try { return sessionStorage.getItem('pz_vguard_pending'); } catch (e) { return null; } }).catch(() => null);
      ok(!navs.some((u) => u.includes('fresh=')) && pend === '20261105-v9999', 'D9 · en Ads la cura queda DIFERIDA como siempre (sin navegación en caliente; pendiente registrado)', JSON.stringify({ navs: navs.length, pend }));
      await ctx.close();
    }
    await browser.close();
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nRESULTADO: ${okN} ok / ${malN} mal`);
  process.exit(malN ? 1 : 0);
})().catch((e) => { console.error('FALLO SUITE:', e.message); process.exit(1); });
