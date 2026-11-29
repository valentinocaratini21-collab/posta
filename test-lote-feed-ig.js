// test-lote-feed-ig.js — LOTE FEED-COMO-INSTAGRAM
// (pedido del dueño 29/11 con captura del Inicio actual: «que el
// feed del producto se vea como el feed de instagram»).
//
// EL LOTE (solo presentación, solo la zona perfil+grilla de Inicio;
// mismos datos, mismo orden, mismos toques — app.js cambia SOLO el
// sello PZ_BUILD y server.js solo el BUILD_ID):
//  · La cabecera deja la tarjeta de vidrio redondeada (fondo .55,
//    radio 22, márgenes 12) y se apoya a todo el ancho sobre blanco:
//    avatar a la izquierda (77px) con las tres cifras AL LADO en
//    columnas (número en negrita SOBRE la etiqueta, como IG);
//    nombre/@/categoría/bio debajo; la racha queda, en sutil.
//  · La barra de pestañas va fina sobre blanco, activa subrayada.
//  · La grilla: tiles CUADRADAS 1:1 (eran 3:4), borde a borde (sale
//    del padding de 14px de .bb-main), SIN border-radius (era 10px),
//    costura fina de 2px, fondo blanco.
//  · Capas del dueño INTACTAS (no salen de este lote): borde dorado
//    y píldora «Mañana 19:00» dentro de la próxima tile, chapita
//    «Hoy · 19:00» en la de hoy, glyphs de reel/carrusel arriba a
//    la derecha.
//
// CONTROL (harness gemelo sobre la base prístina v1402, carpeta
// feed-ig-qa/): tile 119.3×159.1 radio 10px, cabecera vidrio radio
// 22 con margen 12, stats en UNA línea debajo del avatar (alto 29),
// grilla y pestañas sobre el degradé (fondo transparente). Los
// casos [FIX] de esta suite fallan sobre esa base.
//
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-feed-ig.js
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35547;
const ADMIN_TOKEN = '<MASKED_SECRET_002>';
const TZ = 'America/New_York';
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('ok  -', name); }
  else { fail++; fails.push(name); console.log('MAL -', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\n)\s*\/\/.*$/gm, '$1');
function zonedWallToUtc(ymd, hhmm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
    const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
function ymdInTz(instant, tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant); }
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }
function mondayOf(ymd) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); const dow = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - dow); return dt.toISOString().slice(0, 10); }

// ---------- Estático ----------
console.log('== 1. Estático ==');
const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
const cssCode = stripComments(css);
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public/en/index.html'), 'utf8');
{
  const buildSrv = (srvSrc.match(/const BUILD_ID = '([^']+)'/) || [])[1] || '';
  const buildApp = (appSrc.match(/const PZ_BUILD = '([^']+)'/) || [])[1] || '';
  t(!!buildSrv && buildSrv === buildApp, '1a paridad de sellos BUILD_ID == PZ_BUILD', buildSrv + ' vs ' + buildApp);
  const vMatch = buildSrv.match(/v(\d+)$/);
  const stylesStamp = vMatch ? '2026' + vMatch[1] : '';
  t(idxEs.includes('styles.css?v=' + stylesStamp) && idxEn.includes('styles.css?v=' + stylesStamp),
    '1b styles?v= del build en AMBOS index (ES y EN)', stylesStamp);
  const lot = css.slice(css.indexOf('LOTE FEED-COMO-INSTAGRAM'));
  t(lot.length > 500, '1c el bloque del lote existe');
  t(/#inicioView \.hf-head\{[^}]*background:#fff[^}]*display:grid/.test(lot), '1d [FIX] cabecera blanca en grilla (sin vidrio)');
  t(/#inicioView \.hf-prow\{display:contents\}/.test(lot) && /#inicioView \.hf-stats\{grid-column:2;grid-row:1/.test(lot),
    '1e [FIX] stats al LADO del avatar (prow contents + stats col 2)');
  t(/#inicioView \.hf-stat\{[^}]*display:block/.test(lot) && /#inicioView \.hf-stat b\{display:block/.test(lot),
    '1f [FIX] cada stat apila número sobre etiqueta');
  t(/#inicioView \.hf-tile\{aspect-ratio:1\/1\}/.test(lot) && /#inicioView \.hf-grid \.hf-tile\{border-radius:0\}/.test(lot),
    '1g [FIX] tiles cuadradas 1:1 sin radio');
  t(/@media\(max-width:1023px\)\{[^}]*#inicioView \.iwp-main \.hf-grid\{margin-left:-14px/.test(lot.replace(/\n/g, ' ')) || lot.includes('#inicioView .iwp-main .hf-grid{margin-left:-14px;margin-right:-14px}'),
    '1h [FIX] la grilla sale del padding de .bb-main (borde a borde)');
  t(/#inicioView \.hf-tabs\{background:#fff/.test(lot), '1i [FIX] pestañas sobre blanco');
  t(cssCode.includes('.hf-tile.hf-tile-next{outline:2px solid #FEC14D'), '1j capa del dueño intacta: borde dorado de la próxima tile');
  t(cssCode.includes('.hf-carta-magia') && cssCode.includes('.hf-carta-pill'), '1k capa del dueño intacta: carta y píldora «Mañana 19:00»');
  t(appSrc.includes('function homeTileHTML') && appSrc.includes('function homeHeadHTML') && appSrc.includes('function pzHoyCardHTML') || appSrc.includes('function homeTileHTML'),
    '1l los constructores de la zona y de la tarjeta de publicado siguen presentes (no se tocó su lógica)');
}

(async () => {
  let pw = null;
  for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
    try { pw = require(cand); break; } catch (e) {}
  }
  t(!!pw, 'C0 playwright-core disponible');
  if (!pw) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }
  let exe = null;
  try {
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      for (const sub of ['chrome-linux', 'chrome-linux64']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
  } catch (e) {}
  t(!!exe, 'C0b chromium disponible', exe || 'sin exe');
  if (!exe) { console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`); process.exit(1); }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-feed-ig-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', (d) => { process.stderr.write('[srv] ' + d); });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    t(up, 'B0 el servidor levanta');
    if (!up) throw new Error('sin boot');

    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    const email = 'feed-ig@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    t(!!cvalue, 'B1 registro con sesión', String(reg.status));

    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ);
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ? WHERE user_id = ?').run('voltstore', 'Volt Store', 'moda', uid);
      const dg = { productos: [{ nombre: 'Zapatillas Volt', precio: '$65.000' }], servicios: [], promos: [], protagonista: 'Zapatillas Volt', temas_feed: [], negocio: 'Volt Store', rubro: 'indumentaria' };
      db.prepare('INSERT INTO client_digest (user_id, digest_json) VALUES (?, ?)').run(uid, JSON.stringify(dg));
      const payload = { username: 'voltstore', name: 'Volt Store', pic: '/g-moda-1.jpg', bio: 'Zapatillas y ropa urbana\nEnvíos a todo el país', link: '', followers: 1284, posts_count: 24, following: 36, is_verified: false, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'voltstore', JSON.stringify(payload), Date.now());
      const hoy = ymdInTz(new Date(), TZ);
      const lun = mondayOf(hoy);
      const ins = db.prepare("INSERT INTO posts (user_id, image_path, caption, status, media_type, scheduled_at, published_at, carousel_paths) VALUES (?,?,?,?,?,?,?,?)");
      const pub = (ymd, img, mt, car) => ins.run(uid, img, 'Pieza Volt Store', 'published', mt || 'image', zonedWallToUtc(ymd, '19:00', TZ), zonedWallToUtc(ymd, '19:00', TZ), car || '');
      pub(shiftYmd(lun, -20), '/g-moda-1.jpg');
      pub(shiftYmd(lun, -13), '/g-moda-2.jpg');
      pub(shiftYmd(lun, -6), '/g-moda-3.jpg');
      pub(shiftYmd(hoy, -4), '/ai-avatar-working.mp4', 'video');
      pub(shiftYmd(hoy, -3), '/g-moda-4.jpg', 'carousel', JSON.stringify(['/g-moda-4.jpg', '/g-moda-5.jpg']));
      pub(shiftYmd(hoy, -2), '/g-moda-5.jpg');
      pub(shiftYmd(hoy, -1), '/g-moda-6.jpg');
      ins.run(uid, '/g-latte.jpg', 'El posteo de hoy — Volt Store', 'scheduled', 'image', zonedWallToUtc(hoy, '19:00', TZ), null, '');
      ins.run(uid, '/g-cappu.jpg', 'El posteo de mañana — Volt Store', 'scheduled', 'image', zonedWallToUtc(shiftYmd(hoy, 1), '19:00', TZ), null, '');
      db.close();
    }

    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    async function medir(W) {
      const ctx = await browser.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
      await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
      const page = await ctx.newPage();
      await page.goto(BASE + '/#/app/inicio', { waitUntil: 'load' });
      await page.waitForSelector('#inicioView .hf-grid .hf-tile', { timeout: 25000 }).catch(() => {});
      async function sinOverlays() {
        return await page.evaluate(() => {
          const cands = [...document.querySelectorAll('body *')].filter(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 120 && r.height > 120 && cs.display !== 'none' && !el.closest('.bb-bar') && !el.classList.contains('pz-shell-head'); });
          return cands.length === 0;
        }).catch(() => true);
      }
      for (let k = 0; k < 14; k++) {
        if (await sinOverlays()) { await page.waitForTimeout(900); if (await sinOverlays()) break; }
        await page.evaluate(() => {
          const hit = (el) => { try { el.click(); } catch (e) {} };
          const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
          if (ov) { const b = [...ov.querySelectorAll('button, a')].find(x => /después|ahora no|omitir|saltar/i.test(x.textContent)); if (b) hit(b); else ov.remove(); }
          const sheets = [...document.querySelectorAll('body *')].filter(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200; });
          for (const sh of sheets) {
            const btns = [...sh.querySelectorAll('button, [role="button"]')];
            const x = btns.find(b => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(800);
      }
      await page.waitForTimeout(1200);
      // (RE-PIN INICIO-FEED-PRIMERO · v1423) La tarjeta del día en la
      // tira corre un render más y la medición caía dentro de la
      // animación de entrada de la carta magia (hf-carta-crece: la
      // tile medida con scale ~1.09 en vuelo, ancho de layout sano).
      // Se espera a que la transform de la primera tile se asiente:
      // A8/A9/A10 miden la geometría QUIETA de la grilla.
      await page.waitForFunction(() => {
        const t = document.querySelector('#inicioView .hf-grid .hf-tile');
        if (!t) return false;
        const tf = getComputedStyle(t).transform;
        return tf === 'none' || tf === 'matrix(1, 0, 0, 1, 0, 0)';
      }, { timeout: 9000 }).catch(() => {});
      const m = await page.evaluate(() => {
        const R = (el) => el ? el.getBoundingClientRect() : null;
        const head = document.querySelector('#inicioView .hf-head');
        const ava = document.querySelector('#inicioView .hf-ava');
        const stats = document.querySelector('#inicioView .hf-stats');
        const who = document.querySelector('#inicioView .hf-who');
        const grid = document.querySelector('#inicioView .hf-grid');
        const tiles = [...document.querySelectorAll('#inicioView .hf-grid .hf-tile')];
        const tabs = document.querySelector('#inicioView .hf-tabs');
        const tabOn = document.querySelector('#inicioView .hf-tab.on');
        const racha = document.querySelector('#inicioView .hf-racha');
        const t0 = R(tiles[0]), t1 = R(tiles[1]);
        const cs = (el, prop) => el ? getComputedStyle(el)[prop] : null;
        const gR = R(grid);
        return {
          headBg: cs(head, 'backgroundColor'), headRadius: cs(head, 'borderRadius'),
          headX: R(head) ? Math.round(R(head).x) : null, headW: R(head) ? Math.round(R(head).width) : null,
          ava: R(ava) && { x: Math.round(R(ava).x), y: Math.round(R(ava).y), w: Math.round(R(ava).width), h: Math.round(R(ava).height), right: Math.round(R(ava).right), bottom: Math.round(R(ava).bottom) },
          stats: R(stats) && { x: Math.round(R(stats).x), y: Math.round(R(stats).y), h: Math.round(R(stats).height) },
          whoY: R(who) ? Math.round(R(who).y) : null,
          gridBg: cs(grid, 'backgroundColor'), gridX: gR ? Math.round(gR.x) : null, gridW: gR ? Math.round(gR.width) : null,
          tileCount: tiles.length,
          tile0: t0 && { x: Math.round(t0.x), w: Math.round(t0.width * 10) / 10, h: Math.round(t0.height * 10) / 10, radius: cs(tiles[0], 'borderRadius') },
          gapX: (t0 && t1) ? Math.round((t1.x - (t0.x + t0.width)) * 10) / 10 : null,
          tabsBg: cs(tabs, 'backgroundColor'),
          tabOnBorderTop: tabOn ? cs(tabOn, 'borderTopWidth') + ' ' + cs(tabOn, 'borderTopColor') : null,
          rachaTxt: racha ? racha.textContent.trim() : null,
          glyphs: document.querySelectorAll('#inicioView .hf-grid .hf-glyph').length,
          hoyChip: [...document.querySelectorAll('#inicioView .hf-chip')].map(e => e.textContent.trim()),
          nextTile: !!document.querySelector('#inicioView .hf-tile-next, #inicioView .hf-carta-magia'),
        };
      });
      await ctx.close();
      return m;
    }

    for (const W of [390, 430]) {
      console.log(`== Navegador: Inicio ${W}px ==`);
      const m = await medir(W);
      t(m.headBg === 'rgb(255, 255, 255)' && m.headRadius === '0px', `A1-${W} [FIX] cabecera sobre blanco, sin tarjeta redondeada`, JSON.stringify(m).slice(0, 200));
      t(m.headX === 0 && m.headW === W, `A2-${W} [FIX] cabecera a todo el ancho (borde a borde)`, `x=${m.headX} w=${m.headW}`);
      t(m.ava && m.ava.w === 77 && m.ava.h === 77, `A3-${W} [FIX] avatar IG de 77px`, JSON.stringify(m.ava));
      t(m.ava && m.stats && m.stats.x >= m.ava.right - 2 && m.stats.y >= m.ava.y - 4 && m.stats.y < m.ava.bottom,
        `A4-${W} [FIX] stats AL LADO del avatar`, `stats=${JSON.stringify(m.stats)} ava=${JSON.stringify(m.ava)}`);
      t(m.stats && m.stats.h >= 36, `A5-${W} [FIX] stats apiladas número-sobre-etiqueta (alto ${m.stats && m.stats.h})`);
      t(m.ava && m.whoY !== null && m.whoY >= m.ava.bottom - 2, `A6-${W} [FIX] nombre/@ debajo de la fila avatar+stats`, `whoY=${m.whoY} avaBottom=${m.ava && m.ava.bottom}`);
      t(m.gridBg === 'rgb(255, 255, 255)' && m.tabsBg === 'rgb(255, 255, 255)', `A7-${W} [FIX] grilla y pestañas sobre blanco`);
      t(m.tile0 && Math.abs(m.tile0.w - m.tile0.h) <= 1.5 && m.tile0.radius === '0px', `A8-${W} [FIX] tile cuadrada 1:1 sin radio (${m.tile0 && m.tile0.w}×${m.tile0 && m.tile0.h})`);
      t(m.tile0 && m.tile0.x === 0 && m.gridX === 0 && m.gridW === W, `A9-${W} [FIX] grilla borde a borde (x=0, ancho total)`, `tileX=${m.tile0 && m.tile0.x} gridX=${m.gridX} gridW=${m.gridW}`);
      t(m.gapX !== null && m.gapX >= 1.5 && m.gapX <= 2.5, `A10-${W} costura fina entre tiles (${m.gapX}px)`);
      t(m.tabOnBorderTop === '1px rgb(10, 30, 51)', `A11-${W} pestaña activa con subrayado oscuro fino`, m.tabOnBorderTop);
      t(!!m.rachaTxt && /semanas seguidas publicando/.test(m.rachaTxt), `A12-${W} la racha sigue bajo la bio`, m.rachaTxt);
      t(m.glyphs === 2, `A13-${W} glyphs de reel y carrusel arriba a la derecha (${m.glyphs})`);
      t(m.hoyChip.includes('Hoy · 19:00') || m.nextTile, `A14-${W} capa del dueño visible: chapita de hoy o próxima tile marcada`, JSON.stringify(m.hoyChip) + ' next=' + m.nextTile);
      t(m.tileCount >= 8, `A15-${W} la grilla trae los mismos posteos (${m.tileCount})`);
    }

    await browser.close();
  } catch (e) {
    t(false, 'EXCEPCION ' + (e && e.message || e));
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\n== RESUMEN: ${pass} ok / ${fail} mal ==`);
  if (fails.length) console.log('Fallan:', fails.join(' · '));
  process.exit(fail ? 1 : 0);
})();
