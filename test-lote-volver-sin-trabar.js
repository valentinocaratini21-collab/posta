'use strict';
/* test-lote-volver-sin-trabar.js — LOTE VOLVER-SIN-TRABAR (29/11).
 * Reporte del dueño (iPhone, PWA): sale a otra app y al volver sin
 * cerrar Posty, la app queda DURA — se ve normal pero no desliza ni
 * responde, no se recupera sola, hay que cerrarla y reabrirla.
 * El mapa del regreso dejó dos mecanismos con esa firma exacta:
 *  (1) el velo invisible del boot: #posty-boot.pz-magic atrapa toques
 *      (pointer-events:auto) y su salida .pz-magic-out solo baja la
 *      opacidad; el nodo se retira con un setTimeout de 300 ms que la
 *      suspensión de iOS puede descartar → velo invisible eterno.
 *  (2) el auto-update legado (pzAutoUpdate.chequear) hacía
 *      location.reload() EN el evento de vuelta si el servidor iba un
 *      build adelante; esa navegación pasa por el fetch de navegación
 *      del service worker, sin timeout: si se cuelga, iOS muestra la
 *      foto de la app muerta para siempre.
 * La cura: auto-cura del regreso registrada PRIMERO (pzResumeHeal:
 * retira el resto del boot ya fundido/cumplido y suelta el bloqueo
 * de scroll SOLO si ninguna hoja/modal/visor está abierto de verdad),
 * el fundido del boot suelta los toques en el acto (pointer-events
 * none en sp.finish y en bootSplashOff), el auto-update difiere por
 * los canales de la guarda (cure_next + pendiente) en vez de navegar,
 * y la guarda gana timeout duro y la prohibición de navegar en un
 * documento restaurado del bfcache.
 *
 * §A estáticos · §B las funciones reales de la cura en Chromium
 * (trabada se cura / hoja abierta conserva su bloqueo / arranque en
 * frío intacto) · §C boot real del servidor: vuelta con build nuevo
 * (no recarga, difiere) y vuelta con /api/version colgado (la guarda
 * se asienta por su timeout y la pantalla sigue viva).
 * En la base prístina v1406 los casos [FIX] fallan.
 * Uso: node test-lote-volver-sin-trabar.js — sale 0 si todo pasa.
 *   TR_TREE=<dir>  árbol a probar (por defecto, este directorio)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const TREE = path.resolve(process.env.TR_TREE || __dirname);
const SRV = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

let okN = 0, badN = 0;
const t = (cond, name, extra) => {
  if (cond) { okN++; console.log('ok  -', name); }
  else { badN++; console.log('✗', name, extra ? String(extra).slice(0, 300) : ''); }
};
function extraer(src, nombre) {
  let i = src.indexOf('function ' + nombre + '(');
  if (i < 0) return null;
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  if (j < 0) return null;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  return null;
}
const bloque = (src, desde, hasta) => {
  const i0 = src.indexOf(desde); if (i0 < 0) return '';
  const i1 = src.indexOf(hasta, i0 + desde.length);
  return src.slice(i0, i1 > i0 ? i1 : i0 + 8000);
};

// ---------- §A: estáticos ----------
console.log('— §A: estáticos');
t(SRV.includes("const BUILD_ID = '20261105-v1408'"), '§A: BUILD_ID v1408 en server.js');
t(APP.includes("const PZ_BUILD = '20261105-v1408'"), '§A: PZ_BUILD v1408 en paridad en app.js');
t(INDEX.includes('/app.js?v=992'), '§A [FIX]: index ES sirve app.js?v=992');
{
  const au = bloque(APP, '(function pzAutoUpdate()', 'setInterval(chequear');
  t(au.length > 500, '§A: bloque pzAutoUpdate localizado');
  t(!au.includes('location.reload();'), '§A [FIX]: el auto-update ya NO navega (sin location.reload)');
  t(au.includes("localStorage.setItem('posty_cure_next', vivo)"), '§A [FIX]: el auto-update difiere por cure_next');
  t(au.includes("sessionStorage.setItem('pz_vguard_pending', vivo)"), '§A [FIX]: el auto-update difiere por el pendiente de la guarda');
  t(au.includes('AbortSignal.timeout(8000)'), '§A [FIX]: el fetch del auto-update tiene timeout duro de 8 s');
}
{
  const vg = extraer(APP, 'pzVersionGuard') || '';
  t(vg.includes('AbortSignal.timeout(10000)'), '§A [FIX]: la guarda de versión tiene timeout duro de 10 s');
  const rl = extraer(APP, 'pzVGuardReload') || '';
  t(rl.includes('window.__pzBfRestored === true'), '§A [FIX]: pzVGuardReload jamás navega en un documento restaurado del bfcache');
  t(rl.indexOf('__pzBfRestored') < rl.indexOf('__pzAppPainted'), '§A [FIX]: el freno bfcache va ANTES del camino de recarga');
}
t(typeof extraer(APP, 'pzResumeHeal') === 'string', '§A [FIX]: pzResumeHeal existe');
t(typeof extraer(APP, 'pzResumeOverlayOpen') === 'string', '§A [FIX]: pzResumeOverlayOpen existe');
t(APP.includes('window.__pzBfRestored = true'), '§A [FIX]: el pageshow persistido marca __pzBfRestored');
{
  const iHeal = APP.indexOf('function pzResumeHeal');
  const iAuto = APP.indexOf('(function pzAutoUpdate()');
  const iIdent = APP.indexOf("window.addEventListener('pageshow', () => { try { pzRevalidateIdentity(); }");
  t(iHeal > 0 && iAuto > 0 && iHeal < iAuto, '§A [FIX]: la cura se registra ANTES que el auto-update');
  t(iIdent > 0 && iHeal < iIdent, '§A [FIX]: la cura se registra ANTES que los listeners de identidad/versión');
}
{
  const fin = bloque(INDEX, 'sp.finish = function', 'boot.addEventListener');
  t(fin.includes("boot.style.pointerEvents = 'none'"), '§A [FIX]: el fundido de la magia suelta los toques en el acto (index)');
  const bso = extraer(APP, 'bootSplashOff') || '';
  t(bso.includes("b.style.pointerEvents = 'none'"), '§A [FIX]: el fundido del modo espera suelta los toques en el acto (bootSplashOff)');
  const heal = extraer(APP, 'pzResumeHeal') || '';
  t(heal.includes("classList.contains('pz-magic-out')"), '§A [FIX]: la cura retira el resto del boot ya fundido');
  t(heal.includes('pzResumeOverlayOpen()'), '§A [FIX]: la cura consulta el inventario de hojas abiertas antes de soltar un bloqueo');
}

// ---------- §B: la cura real en Chromium ----------
const { chromium } = require('/home/hatch/workspace/posty-stores/tools/node_modules/playwright-core');
async function seccionB() {
  console.log('— §B: pzResumeHeal real en Chromium');
  const i0 = APP.indexOf('function pzResumeOverlayOpen');
  const i1 = APP.indexOf('// (LOTE AUTO-UPDATE');
  const slice = (i0 >= 0 && i1 > i0) ? APP.slice(i0, i1) : '';
  t(slice.length > 1500, '§B [FIX]: slice de la cura extraído de app.js', 'len=' + slice.length);
  if (!slice) return;
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(`<!DOCTYPE html><html><head><style>body{margin:0} #tall{height:3000px}</style></head>
      <body><div id="tall"></div><button id="btn" style="position:fixed;bottom:10px;left:10px">tocar</button>
      <script>window.__clicks = 0; document.getElementById('btn').addEventListener('click', () => { window.__clicks++; });</script></body></html>`);
    await page.evaluate((code) => { window.HF_DETAIL = null; eval(code); }, slice);
    // (a) vuelta con resto del boot fundido + bloqueo de scroll trabado:
    // tras pageshow, el velo se va, el scroll vuelve y los toques llegan.
    const a = await page.evaluate(() => {
      window.__pzAppPainted = true;
      const boot = document.createElement('div');
      boot.id = 'posty-boot';
      boot.className = 'pz-magic pz-magic-out';
      boot.setAttribute('style', 'position:fixed;inset:0;z-index:9999;pointer-events:auto;opacity:0');
      document.body.appendChild(boot);
      document.body.style.overflow = 'hidden';
      window.dispatchEvent(new Event('pageshow'));
      const bootGone = !document.getElementById('posty-boot');
      const lockOff = document.body.style.overflow === '';
      window.scrollTo(0, 600);
      const scrolled = (window.scrollY || 0) > 100;
      document.getElementById('btn').click();
      return { bootGone, lockOff, scrolled, clicks: window.__clicks };
    });
    t(a.bootGone, '§B [FIX]: (a) el resto invisible del boot se retira en la vuelta');
    t(a.lockOff, '§B [FIX]: (a) el bloqueo de scroll trabado se suelta en la vuelta');
    t(a.scrolled && a.clicks === 1, '§B [FIX]: (a) tras la cura la vista desliza y los toques llegan', JSON.stringify(a));
    // (b) hoja abierta de verdad: su bloqueo SOBREVIVE a la vuelta.
    const b = await page.evaluate(() => {
      const ov = document.createElement('div');
      ov.className = 'modal-ov';
      ov.id = 'hoja-real';
      document.body.appendChild(ov);
      document.body.style.overflow = 'hidden';
      window.dispatchEvent(new Event('pageshow'));
      const survives = document.body.style.overflow === 'hidden' && !!document.getElementById('hoja-real');
      ov.remove();
      document.body.style.overflow = '';
      return { survives };
    });
    t(b.survives, '§B [FIX]: (b) con una hoja abierta de verdad, su bloqueo sobrevive a la vuelta');
    // (b2) clases de hoja sin su hoja: se limpian; con su hoja, quedan.
    const b2 = await page.evaluate(() => {
      document.body.classList.add('hf-sv-open');
      document.body.classList.add('mz-sheet-open');
      const sh = document.createElement('div');
      sh.id = 'mzSheet'; sh.hidden = true;
      document.body.appendChild(sh);
      window.dispatchEvent(new Event('pageshow'));
      const staleOut = !document.body.classList.contains('hf-sv-open') && !document.body.classList.contains('mz-sheet-open');
      // ahora la hoja del chat abierta de verdad:
      sh.hidden = false;
      document.body.classList.add('mz-sheet-open');
      window.dispatchEvent(new Event('pageshow'));
      const legitKeeps = document.body.classList.contains('mz-sheet-open');
      sh.remove();
      document.body.classList.remove('mz-sheet-open');
      return { staleOut, legitKeeps };
    });
    t(b2.staleOut, '§B [FIX]: (b2) las clases de bloqueo sin su hoja se limpian en la vuelta');
    t(b2.legitKeeps, '§B [FIX]: (b2) la clase con su hoja abierta queda intacta');
    // (c) arranque en frío: la magia sonando NO se toca.
    const c = await page.evaluate(() => {
      window.__pzAppPainted = false;
      window.__pzSplash = { t0: performance.now(), done: false };
      const boot = document.createElement('div');
      boot.id = 'posty-boot';
      boot.className = 'pz-magic';
      document.body.appendChild(boot);
      window.dispatchEvent(new Event('pageshow'));
      const alive = !!document.getElementById('posty-boot');
      boot.remove();
      window.__pzSplash = null;
      return { alive };
    });
    t(c.alive, '§B: (c) en frío, con la magia sonando, la cura no toca el boot');
  } finally {
    await browser.close();
  }
}

// ---------- §C: boot real — vuelta con build nuevo y con endpoint colgado ----------
const PORT = 34777;
const SECRET = 'lote-volver-sin-trabar-secret';
const crypto = require('crypto');
function signSid(sid) { return sid + '.' + crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, ''); }
async function seccionC() {
  console.log('— §C: boot real + Chromium');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'volver-sin-trabar-'));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), ADMIN_TOKEN: 'boot-admin-vs',
    SESSION_SECRET: SECRET,
    NODE_PATH: '/home/hatch/workspace/posta/node_modules',
  };
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) up = true; } catch (e) {}
  }
  t(up, '§C: el servidor levanta con el lote (puerto ' + PORT + ')');
  if (!up) { try { child.kill('SIGKILL'); } catch (e) {} return; }
  // Siembra mínima (patrón de la casa): un usuario con sesión viva para
  // pasar la puerta de lista de espera — el anónimo recibe la página
  // «abre el 1° de febrero» y app.js ni siquiera carga.
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    db.prepare(`INSERT INTO users (id, email, password_hash) VALUES (1, 'volver@example.com', 'x')`).run();
    db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (1, 'America/New_York')`).run();
    db.prepare(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)`)
      .run('volver-sid-1', JSON.stringify({ cookie: { originalMaxAge: 7 * 24 * 3600 * 1000, httpOnly: true, path: '/' }, userId: 1 }), Date.now() + 7 * 24 * 3600 * 1000);
    db.close();
    t(true, '§C: siembra de usuario + sesión ok');
  } catch (e) { t(false, '§C: siembra de usuario + sesión ok', e && e.message); }
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addCookies([{ name: 'connect.sid', value: encodeURIComponent('s:' + signSid('volver-sid-1')), domain: '127.0.0.1', path: '/' }]);
    const page = await ctx.newPage();
    let mode = 'pass';
    await page.route('**/api/version*', (route) => {
      if (mode === 'pass') return route.continue();
      if (mode === 'hang') return; // nunca se asienta: la respuesta queda colgada
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, build: '20261105-v9999' }) });
    });
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 30000 });
    let painted = false;
    for (let i = 0; i < 40 && !painted; i++) {
      await new Promise((r) => setTimeout(r, 500));
      painted = await page.evaluate(() => window.__pzAppPainted === true).catch(() => false);
    }
    t(painted, '§C: (c) el arranque en frío pinta la app como siempre');
    let bootGone = false;
    for (let i = 0; i < 24 && !bootGone; i++) {
      await new Promise((r) => setTimeout(r, 500));
      bootGone = await page.evaluate(() => !document.getElementById('posty-boot')).catch(() => false);
    }
    t(bootGone, '§C: (c) el boot se retira en el arranque en frío, sin cambios');
    // (a) la vuelta encuentra resto del boot + bloqueo trabado: se cura sola.
    const a = await page.evaluate(() => {
      window.__marker = 'vivo';
      // Fuera de la foto cualquier overlay propio de la sesión sembrada
      // (vencimiento/invitado): la cura respeta los abiertos de verdad
      // y este caso prueba el resto trabado, no una hoja viva.
      document.querySelectorAll('.modal-ov, .pz-exp-overlay').forEach((el) => el.remove());
      const boot = document.createElement('div');
      boot.id = 'posty-boot';
      boot.className = 'pz-magic pz-magic-out';
      boot.setAttribute('style', 'position:fixed;inset:0;z-index:9999;pointer-events:auto;opacity:0');
      document.body.appendChild(boot);
      document.body.style.overflow = 'hidden';
      window.dispatchEvent(new Event('pageshow'));
      return {
        bootGone: !document.getElementById('posty-boot'),
        lockOff: document.body.style.overflow === '',
        marker: window.__marker,
      };
    });
    t(a.bootGone && a.lockOff && a.marker === 'vivo', '§C [FIX]: (a) la vuelta cura el velo trabado y el scroll, sin recargar', JSON.stringify(a));
    // (a2) vuelta con build NUEVO en el servidor: NO recarga — difiere.
    mode = 'new';
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await new Promise((r) => setTimeout(r, 1800));
    const a2 = await page.evaluate(() => ({
      marker: window.__marker,
      cure: localStorage.getItem('posty_cure_next'),
      pend: sessionStorage.getItem('pz_vguard_pending'),
    })).catch((e) => ({ err: String(e) }));
    t(a2.marker === 'vivo', '§C [FIX]: (a2) con build nuevo al volver, la app NO recarga (sigue viva)', JSON.stringify(a2));
    t(a2.cure === '20261105-v9999' || a2.pend === '20261105-v9999', '§C [FIX]: (a2) la actualización queda diferida por los canales de la guarda', JSON.stringify(a2));
    // (a3) endpoint colgado: la guarda se asienta por su timeout y la pantalla sigue viva.
    mode = 'hang';
    await page.evaluate(() => {
      window.__vgDone = false;
      try { PZ_VGUARD_LAST = 0; } catch (e) {}
      pzVersionGuard().then(() => { window.__vgDone = true; }).catch(() => { window.__vgDone = true; });
    });
    let settled = false;
    for (let i = 0; i < 32 && !settled; i++) {
      await new Promise((r) => setTimeout(r, 500));
      settled = await page.evaluate(() => window.__vgDone === true).catch(() => false);
    }
    t(settled, '§C [FIX]: (a3) con /api/version colgado, la guarda se asienta por su timeout (10 s)');
    const alive = await page.evaluate(() => {
      window.scrollTo(0, 300);
      return { marker: window.__marker, y: window.scrollY || document.documentElement.scrollTop || 0 };
    }).catch((e) => ({ err: String(e) }));
    t(alive.marker === 'vivo', '§C [FIX]: (a3) tras el chequeo colgado la app sigue viva y sin recargar', JSON.stringify(alive));
    mode = 'pass';
    await ctx.close();
  } finally {
    await browser.close();
    try { child.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

(async () => {
  try { await seccionB(); } catch (e) { t(false, '§B: la sección B corre sin explotar', e && e.message); }
  try { await seccionC(); } catch (e) { t(false, '§C: la sección C corre sin explotar', e && e.message); }
  console.log(`\nvolver-sin-trabar: ${okN} ok · ${badN} mal`);
  process.exit(badN ? 1 : 0);
})();
