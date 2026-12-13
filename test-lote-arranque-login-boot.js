/* Suite LOTE ARRANQUE-LOGIN-BOOT
   PrimeTestLab R4851672 (Pixel 7 Pro, Android 17): arranque fresco sin
   sesión queda en «Está tardando un poco más… seguimos cargando» 3 min,
   sin login y sin pantalla terminal/Reintentar. M-01: texto en español
   con el teléfono en inglés.
   Vara: sin sesión, el boot se retira y el login queda visible; si el
   boot sigue en el DOM a los 40 s, la terminal con Reintentar aparece
   igual (aunque __pzAppPainted esté marcado); el idioma de la espera
   sigue al dispositivo si no hay preferencia guardada.
   Uso: node test-lote-arranque-login-boot.js [release] */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, process.argv[2] || '.');
let ok = 0, mal = 0;
const check = (name, cond, extra) => {
  if (cond) { ok++; console.log('  ok  ' + name); }
  else { mal++; console.log('  MAL ' + name + (extra ? ' — ' + extra : '')); }
};

const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

function extractGuard(h) {
  const blocks = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const g = blocks.find(b => b.includes('pz-boot-retry') && b.includes('pzScheduleRetry'));
  if (!g) throw new Error('guarda no encontrada');
  return g;
}
function extractBootSplashOff(src) {
  const i = src.indexOf('function bootSplashOff(');
  if (i < 0) throw new Error('bootSplashOff no encontrada');
  const j = src.indexOf('\nlet PZ_VER_WEB_ONCE', i);
  return src.slice(i, j);
}

function runScenario(opts = {}) {
  let now = 0, seq = 0;
  const timers = new Map();
  const setTimeoutFake = (fn, ms) => { const id = ++seq; timers.set(id, { at: now + (ms || 0), fn }); return id; };
  const clearTimeoutFake = (id) => timers.delete(id);
  const advance = (ms) => {
    const target = now + ms;
    for (;;) {
      let next = null;
      for (const [id, tm] of timers) { if (tm.at <= target && (!next || tm.at < next.tm.at)) next = { id, tm }; }
      if (!next) break;
      timers.delete(next.id); now = next.tm.at; next.tm.fn();
    }
    now = target;
  };
  const mkStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const localStorageFake = mkStorage();
  if (opts.pref) localStorageFake.setItem('posty-lang', opts.pref);

  const classes = new Set();
  const txtEl = { textContent: 'Cargando…' };
  const btnEl = { textContent: 'Reintentar', hidden: true, addEventListener: () => {} };
  const stageEl = { remove: () => {} };
  let bootRemoved = false;
  const bootEl = {
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    querySelector: sel => (sel === '.pz-boot-txt' ? txtEl : sel === '.pzsp-stage' ? stageEl : null),
    remove: () => { bootRemoved = true; },
    parentNode: {},
    addEventListener: () => {},
    style: {},
  };
  const origScript = { tagName: 'SCRIPT', src: 'https://postycommunitymanager.com/app.js?v=1104', remove() {} };
  const appended = [];
  const documentFake = {
    getElementById: id => (id === 'posty-boot' ? (bootRemoved ? null : bootEl) : id === 'pz-boot-retry' ? btnEl : null),
    querySelectorAll: sel => (sel === 'script' ? [origScript, ...appended] : []),
    createElement: tag => { const el = { tagName: String(tag).toUpperCase(), src: '', remove() {} }; return el; },
    body: { appendChild: el => { appended.push(el); return el; } },
    documentElement: { classList: { add: () => {}, remove: () => {} } },
  };
  const sandbox = {
    console,
    document: documentFake,
    navigator: { language: opts.deviceLang || 'en-US', standalone: false },
    location: { hash: '#/app/inicio', href: 'https://postycommunitymanager.com/#/app/inicio', reload: () => {} },
    sessionStorage: mkStorage(),
    localStorage: localStorageFake,
    matchMedia: () => ({ matches: false }),
    performance: { now: () => now },
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
  };
  sandbox.window = sandbox;
  sandbox.window.Capacitor = { isNativePlatform: () => true };
  sandbox.window.__pzAppCtx = true;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(extractGuard(html), sandbox);
  vm.runInContext(extractBootSplashOff(appJs), sandbox);
  return {
    sandbox, advance, classes, txtEl, btnEl,
    bootGone: () => bootRemoved,
    setHash: h => { sandbox.location.hash = h; },
    callOff: (arg) => vm.runInContext('bootSplashOff(' + (arg === undefined ? '' : JSON.stringify(arg)) + ')', sandbox),
  };
}

/* 1) Arranque fresco sin sesión: render rebota a #/login y llama
      bootSplashOff() (rama no-#/app). El boot tiene que salir. */
{
  const s = runScenario({ deviceLang: 'en-US' });
  s.advance(2000); // magia cumplida, app sin pintar: modo espera
  s.setHash('#/login');
  s.callOff();    // login pintado debajo
  s.advance(180000); // 3 minutos del reporte
  check('login sin sesión: el boot se retira (login visible)', s.bootGone(),
    'boot sigue en DOM, txt="' + s.txtEl.textContent + '", retry hidden=' + s.btnEl.hidden);
}

/* 2) Defensa terminal: aunque __pzAppPainted esté marcado, si el boot
      sigue en el DOM a los 40 s aparece Reintentar. */
{
  const s = runScenario({ deviceLang: 'en-US' });
  s.sandbox.__pzAppPainted = true; // marca puesta con el boot todavía puesto
  s.advance(45000);
  check('terminal 40s: Reintentar visible aunque painted esté marcado',
    s.btnEl.hidden === false && s.classes.has('pz-boot-terminal'),
    'retry hidden=' + s.btnEl.hidden + ' classes=' + [...s.classes].join(','));
  check('terminal 40s: texto en inglés con teléfono en inglés (M-01)',
    /couldn't load/i.test(s.txtEl.textContent), 'txt="' + s.txtEl.textContent + '"');
}

/* 3) Idioma de la espera lenta: sin preferencia manda el dispositivo;
      con preferencia guardada manda la preferencia. */
{
  const s = runScenario({ deviceLang: 'en-US' });
  s.advance(13000);
  check('espera lenta en inglés sin preferencia (M-01)',
    /taking a bit longer/i.test(s.txtEl.textContent), 'txt="' + s.txtEl.textContent + '"');
  const s2 = runScenario({ deviceLang: 'en-US', pref: 'es' });
  s2.advance(13000);
  check('espera lenta respeta preferencia es guardada',
    /tardando un poco/i.test(s2.txtEl.textContent), 'txt="' + s2.txtEl.textContent + '"');
}

/* 4) Inicio con esqueleto: el boot se sostiene hasta Inicio listo
      (presentación única) y sale al estar listo. */
{
  const s = runScenario({ deviceLang: 'es-AR' });
  s.advance(2000);
  // pzPaintSkeleton('inicio') debe pedir la retención explícita
  check('pzPaintSkeleton retiene solo para inicio',
    /bootSplashOff\(tab === 'inicio'\)/.test(appJs));
  s.callOff(true);
  check('inicio: boot retenido con esqueleto', !s.bootGone());
  s.sandbox.__pzInicioReady = true;
  s.callOff();
  s.advance(1000);
  check('inicio listo: boot retirado', s.bootGone());
}

/* 5) Pantalla final en ruta inicio (offline sin sesión): bootSplashOff()
      sin retención lo retira, no queda tapando el offline. */
{
  const s = runScenario({ deviceLang: 'es-AR' });
  s.advance(2000);
  s.callOff(); // offlineView pintada
  s.advance(1000);
  check('offline en ruta inicio: boot retirado', s.bootGone());
}

console.log('\n' + ok + ' ok · ' + mal + ' MAL');
process.exit(mal ? 1 : 0);
