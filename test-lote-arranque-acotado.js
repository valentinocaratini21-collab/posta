/* Suite LOTE ARRANQUE-ACOTADO (v1534 provisorio)
   Vara: la espera de arranque TERMINA siempre en una pantalla pintada.
   - Reintentos del bundle ACOTADOS (máx. 3), vengan del error o del cuelgue.
   - Vigilante de estancamiento: un bundle que cuelga sin error se reinyecta.
   - Plazo final 40 s: pantalla pintada y quieta + botón Reintentar manual.
   - El login se pinta ANTES de resolver la sesión (paint-first en app.js).
   Control: la misma batería contra la base v1532 tiene que FALLAR en los
   puntos del defecto (reintentos sin tope, sin vigilante, sin terminal).
   Uso: node test-lote-arranque-acotado.js [release|base]  (sin arg: ambas) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HERE = __dirname;
let ok = 0, mal = 0;
const check = (name, cond, extra) => {
  if (cond) { ok++; console.log('  ok  ' + name); }
  else { mal++; console.log('  MAL ' + name + (extra ? ' — ' + extra : '')); }
};

/* ============ extracción de la guarda desde el index ============ */
function extractGuard(html) {
  // La guarda es el <script> inline que contiene 'posty-boot' y 'pzRetry'.
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const g = blocks.find(b => b.includes('pz-boot-retry') && b.includes('pzScheduleRetry'));
  if (!g) throw new Error('guarda no encontrada');
  return g;
}

/* ============ harness DOM/timers falso (patrón de la suite v1519) ============ */
function runGuard(html, opts = {}) {
  const src = extractGuard(html);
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
  if (opts.langEn) localStorageFake.setItem('posty-lang', 'en');

  const classes = new Set();
  const txtEl = { textContent: 'Cargando…' };
  const btnEl = { textContent: 'Reintentar', hidden: true, _click: null, addEventListener: (ev, fn) => { if (ev === 'click') btnEl._click = fn; } };
  let bootRemoved = false;
  const bootEl = {
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    querySelector: sel => (sel === '.pz-boot-txt' ? txtEl : null),
    remove: () => { bootRemoved = true; },
    style: {},
  };
  // script original de app.js presente en el documento
  const origScript = { tagName: 'SCRIPT', src: 'https://postycommunitymanager.com/app.js?v=' + (opts.v || '1099'), removed: false, remove() { this.removed = true; } };
  const appended = [];
  const documentFake = {
    getElementById: id => (id === 'posty-boot' ? (bootRemoved ? null : bootEl) : id === 'pz-boot-retry' ? btnEl : null),
    querySelectorAll: sel => (sel === 'script' ? [origScript, ...appended] : []),
    createElement: tag => { const el = { tagName: String(tag).toUpperCase(), src: '', removed: false, remove() { this.removed = true; } }; return el; },
    body: { appendChild: el => { appended.push(el); return el; } },
    documentElement: { classList: { add: () => {}, remove: () => {} } },
  };
  const winListeners = [];
  let reloadCount = 0;
  const sandbox = {
    console,
    document: documentFake,
    navigator: {},
    location: { hash: '#/app/inicio', href: 'https://postycommunitymanager.com/', reload: () => { reloadCount++; } },
    sessionStorage: mkStorage(),
    localStorage: localStorageFake,
    performance: { now: () => now },
    setTimeout: setTimeoutFake, clearTimeout: clearTimeoutFake,
    setInterval: setTimeoutFake, clearInterval: clearTimeoutFake,
    matchMedia: () => ({ matches: false }),
    addEventListener: (ev, fn) => { winListeners.push({ ev, fn }); },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return {
    advance, txtEl, btnEl, classes, appended, origScript,
    bootGone: () => bootRemoved,
    reloads: () => reloadCount,
    scriptError: (srcUrl) => { const ev = { target: { tagName: 'SCRIPT', src: srcUrl } }; winListeners.filter(l => l.ev === 'error').forEach(l => l.fn(ev)); },
    paint: () => { sandbox.__pzAppPainted = true; bootEl.remove(); },
    clickRetry: () => { if (btnEl._click) btnEl._click(); },
  };
}

const APPJS_SRC = 'https://postycommunitymanager.com/app.js?v=1099';

function battery(label, root, isBase) {
  console.log('\n== ' + label + ' ==');
  const idx = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');

  /* A · bundle COLGADO (ni error ni llegada): el vigilante reinyecta a los 20 s
         y el plazo final pinta la pantalla terminal a los 40 s. */
  {
    const h = runGuard(idx);
    h.advance(19000);
    check('A1 a los 19 s el bundle colgado sigue sin reinyección', h.appended.length === 0);
    h.advance(2000); // t=21 s: pasó el vigilante (20 s)
    if (!isBase) {
      check('A2 vigilante (20 s): el script colgado se retira y se reinyecta 1 vez', h.origScript.removed === true && h.appended.length === 1, 'appended=' + h.appended.length + ' removed=' + h.origScript.removed);
    } else {
      check('A2 (control base) sin vigilante: nada se reinyecta ante el cuelgue', h.appended.length === 0);
    }
    h.advance(20000); // t=41 s: pasó el plazo final (40 s)
    if (!isBase) {
      check('A3 plazo final (40 s): clase terminal puesta', h.classes.has('pz-boot-terminal'));
      check('A4 texto terminal pintado (no dice «seguimos cargando»)', /No pudimos cargar Posty/.test(h.txtEl.textContent) && !/seguimos cargando/.test(h.txtEl.textContent), h.txtEl.textContent);
      check('A5 botón Reintentar visible en el estado terminal', h.btnEl.hidden === false);
      const nApp = h.appended.length;
      h.advance(300000); // 5 minutos más: nada puede seguir girando solo
      check('A6 tras el terminal no hay más reinyecciones (espera acotada)', h.appended.length === nApp, 'appended=' + h.appended.length);
      h.clickRetry();
      check('A7 el botón Reintentar recarga (salida manual real)', h.reloads() === 1);
    } else {
      check('A3 (control base) a los 41 s NO hay estado terminal', !h.classes.has('pz-boot-terminal'));
    }
  }

  /* B · bundle que FALLA con error, siempre: reintentos acotados a 3. */
  {
    const h = runGuard(idx);
    h.scriptError(APPJS_SRC);            // error inicial → reintento en 4 s
    h.advance(4500);                       // reinyecta #1
    h.scriptError(APPJS_SRC);            // error → reintento en 8 s
    h.advance(8500);                       // reinyecta #2
    h.scriptError(APPJS_SRC);            // error → reintento en 16 s
    h.advance(16500);                      // reinyecta #3
    const n3 = h.appended.length;
    h.scriptError(APPJS_SRC);            // error otra vez
    h.advance(120000);                     // mucho tiempo: la base seguiría (32 s, 45 s, 45 s…)
    if (!isBase) {
      check('B1 reinyecciones acotadas a 3', n3 === 3, 'n3=' + n3);
      check('B2 cumplido el tope no se reinyecta nunca más', h.appended.length === 3, 'appended=' + h.appended.length);
    } else {
      check('B1 (control base) los reintentos NO tienen tope (>3)', h.appended.length > 3, 'appended=' + h.appended.length);
    }
  }

  /* C · arranque sano: el bundle llega a los 25 s y pinta; el terminal nunca aparece. */
  {
    const h = runGuard(idx);
    h.advance(25000);
    h.paint();
    h.advance(60000);
    check('C1 bundle tardío (25 s) monta solo y el terminal nunca aparece', h.bootGone() && !h.classes.has('pz-boot-terminal'));
  }

  /* D · el bundle llega DESPUÉS del plazo final (50 s): la app pinta igual y retira el boot. */
  if (!isBase) {
    const h = runGuard(idx);
    h.advance(45000);
    check('D1 a los 45 s el estado terminal está pintado', h.classes.has('pz-boot-terminal'));
    h.paint();
    check('D2 llegada tardía (50 s): la app pinta y retira el boot igual', h.bootGone());
  }

  /* E · textos EN del estado terminal. */
  if (!isBase) {
    const h = runGuard(idx, { langEn: true });
    h.advance(41000);
    check('E1 terminal EN: «We couldn\'t load Posty… tap Retry» + botón Retry', /We couldn't load Posty/.test(h.txtEl.textContent) && h.btnEl.textContent === 'Retry', h.txtEl.textContent);
  }
}

function structural(label, root, isBase) {
  console.log('\n== estructurales · ' + label + ' ==');
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  // paint-first: authView se asigna ANTES de la llamada a refreshSession dentro de la rama login
  const iBranch = app.indexOf("path === '#/login' || path === '#/registro'");
  const seg = app.slice(iBranch, iBranch + 2200);
  const iPaint = seg.indexOf('root.innerHTML = authView');
  const iSess = isBase ? seg.indexOf('await refreshSession()') : seg.indexOf('refreshSession().then');
  if (!isBase) {
    check('S1 el login pinta (authView) antes de pedir la sesión', iPaint > -1 && iSess > -1 && iPaint < iSess, 'paint=' + iPaint + ' sess=' + iSess);
    check('S2 la sesión se resuelve sin await bloqueante (then + postAuthLanding)', /refreshSession\(\)\.then/.test(seg));
    check('S3 sellos en paridad: BUILD_ID = PZ_BUILD = 20261105-v1534', /const BUILD_ID = '20261105-v1534'/.test(srv) && /const PZ_BUILD = '20261105-v1534'/.test(app));
    check('S4 index: preload + script en app.js?v=1099', idx.includes('<link rel="preload" href="/app.js?v=1099" as="script">') && idx.includes('<script src="/app.js?v=1099"></script>'));
    check('S5 la guarda ya no contiene el reintento «sin tope» (45 s en la tabla)', !/pzRetryDelays = \[4000, 8000, 16000, 32000, 45000\]/.test(idx));
    check('S6 CSS terminal: animaciones apagadas + botón visible', /pz-boot-terminal[^{]*\{[^}]*animation:none/.test(idx) || /#posty-boot\.pz-boot-terminal[^{]*animation/.test(idx) || idx.includes('#posty-boot.pz-boot-terminal .pz-boot-coin::before'));
  } else {
    check('S1 (control base) el login espera a la sesión antes de pintar', iSess > -1 && (iPaint === -1 || iSess < iPaint), 'paint=' + iPaint + ' sess=' + iSess);
    check('S3 (control base) sellos en v1532', /const BUILD_ID = '20261105-v1532'/.test(srv) && /const PZ_BUILD = '20261105-v1532'/.test(app));
  }
}

const which = process.argv[2];
if (!which || which === 'release') { battery('RELEASE v1534', path.join(HERE, 'release'), false); structural('RELEASE v1534', path.join(HERE, 'release'), false); }
if (!which || which === 'base') { battery('BASE v1532 (control)', path.join(HERE, 'base'), true); structural('BASE v1532 (control)', path.join(HERE, 'base'), true); }

console.log('\nTOTAL: ' + ok + ' ok · ' + mal + ' mal');
process.exit(mal ? 1 : 0);
