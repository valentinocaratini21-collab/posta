// test-lote-arranque-sin-error.js — LOTE ARRANQUE-SIN-ERROR (3/12):
// rechazo de Apple Guideline 2.1.0 sobre el build 12: el revisor, con
// el teléfono en modo SOS (sin servicio), abrió la app, el index cargó
// pero el arranque no completó en 20 s y la guarda APERTURA-SALIDA
// retiró el boot y dejó la tarjeta «No pudimos abrir tu Posty / Algo
// tardó demasiado en cargar. Probá de nuevo. [Reintentar]» como estado
// final — Apple lo leyó como «launches to an error message».
// Este lote: la tarjeta de los 20 s MUERE. Una conexión lenta nunca
// termina en pantalla de error: la espera sigue como CARGA (aviso
// suave a los 12 s), si el bundle /app.js FALLA se reinyecta solo con
// backoff (4/8/16/32/45 s, sin tope) hasta que la app pinta, si el
// bundle sigue en vuelo la app monta sola cuando llega, y a los 75 s
// la espera suma su estado largo («tu conexión está lenta») con el
// botón Reintentar como ATAJO — nunca como única salida.
// Harness: Node + VM con DOM y reloj falsos; se extrae el script REAL
// de la guarda desde el index servido y se lo corre contra escenarios.
// Uso: node test-lote-arranque-sin-error.js [root] [baseRoot]
//   baseRoot (opcional): árbol de la base viva para el control que
//   reproduce la firma de la captura (la tarjeta a los 20 s).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || __dirname;
const baseRoot = process.argv[3] || null;
const read = (r, p) => fs.readFileSync(path.join(r, p), 'utf8');

let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; } else { bad++; console.log('✗ ' + name); } };

function guardScript(html) {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  return blocks.find((b) => b.includes('pz-boot-lento') && b.includes('__pzSplash')) || null;
}

function makeWorld(html, opts) {
  opts = opts || {};
  const src = guardScript(html);
  if (!src) throw new Error('no se encontró el script de la guarda');
  const txtEl = { textContent: 'Cargando…' };
  const stageEl = { remove() {} };
  const btnEl = { hidden: true, _click: null, addEventListener(ev, fn) { if (ev === 'click') this._click = fn; } };
  const classes = new Set();
  let bootRemoved = false;
  const bootHandlers = {};
  const bootEl = {
    style: {},
    parentNode: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    querySelector: (sel) => (sel === '.pz-boot-txt' ? txtEl : sel === '.pzsp-stage' ? stageEl : null),
    addEventListener: (ev, fn) => { (bootHandlers[ev] = bootHandlers[ev] || []).push(fn); },
    remove: () => { bootRemoved = true; },
  };
  const appEl = { innerHTML: '' };
  const appended = [];
  const documentFake = {
    getElementById: (id) => {
      if (id === 'posty-boot') return bootRemoved ? null : bootEl;
      if (id === 'app') return appEl;
      if (id === 'pz-boot-retry') return btnEl;
      return null;
    },
    querySelector: () => null,
    createElement: (tag) => ({ tagName: String(tag).toUpperCase(), src: '', async: false }),
    body: { appendChild: (el) => { appended.push(el); return el; } },
    documentElement: { appendChild: (el) => { appended.push(el); return el; }, classList: { add() {} } },
  };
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
  let reloadCount = 0;
  const mkStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const localStorageFake = mkStorage();
  if (opts.langEn) localStorageFake.setItem('posty-lang', 'en');
  const winListeners = [];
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
    advance, txtEl, btnEl, appEl, appended, classes,
    bootGone: () => bootRemoved,
    reloads: () => reloadCount,
    tapBoot: () => { (bootHandlers.pointerdown || []).forEach((f) => f()); },
    scriptError: (srcUrl) => { const ev = { target: { tagName: 'SCRIPT', src: srcUrl } }; winListeners.filter((l) => l.ev === 'error').forEach((l) => l.fn(ev)); },
    paint: () => { sandbox.__pzAppPainted = true; bootEl.remove(); },
  };
}

const idx = read(root, 'public/index.html');

// ---------- A · arranque lento: el bundle llega a los 25 s ----------
{
  const w = makeWorld(idx);
  w.advance(12000);
  t('A1 a los 12 s la línea es el aviso suave de carga (ES)', w.txtEl.textContent === 'Está tardando un poco más… seguimos cargando');
  w.advance(8000); // t = 20 s: la vieja tarjeta aparecía acá
  t('A2 a los 20 s NO hay tarjeta de error en #app', w.appEl.innerHTML === '' && !w.appEl.innerHTML.includes('No pudimos abrir'));
  t('A3 a los 20 s el boot sigue puesto (sigue cargando)', !w.bootGone());
  w.tapBoot();
  t('A4 tocar la espera ya NO recarga (la salida es automática)', w.reloads() === 0);
  w.advance(5000); // t = 25 s: el bundle por fin llega
  w.paint();
  w.advance(90000);
  t('A5 cuando el bundle llega, la app monta y no queda resto de la guarda', w.appEl.innerHTML === '' && w.appended.length === 0);
}

// ---------- B · arranque muy lento: el bundle llega a los 80 s ----------
{
  const w = makeWorld(idx);
  w.advance(75000);
  t('B1 a los 75 s el boot sigue puesto, sin tarjeta de error', !w.bootGone() && w.appEl.innerHTML === '');
  t('B2 a los 75 s la espera está en su estado largo', w.classes.has('pz-boot-largo'));
  t('B3 la línea larga dice que la conexión está lenta y que seguimos cargando', w.txtEl.textContent === 'Tu conexión está lenta — seguimos cargando tu Posty');
  t('B4 el botón Reintentar aparece como atajo en el estado largo', w.btnEl.hidden === false && typeof w.btnEl._click === 'function');
  w.btnEl._click();
  t('B5 el botón Reintentar recarga (atajo manual)', w.reloads() === 1);
  w.advance(5000); // t = 80 s
  w.paint();
  w.advance(60000);
  t('B6 llegada tardía del bundle: monta sola, sin reintentos espurios', w.appended.length === 0 && w.appEl.innerHTML === '');
}

// ---------- C · el bundle FALLA: reintento automático con backoff ----------
{
  const w = makeWorld(idx);
  w.advance(3000);
  w.scriptError('https://postycommunitymanager.com/app.js?v=1087');
  w.advance(3999);
  t('C1 tras el error, el reintento espera su backoff (no es instantáneo)', w.appended.length === 0);
  w.advance(1); // backoff 1: 4 s
  t('C2 a los 4 s el bundle se reinyecta solo (pzretry=1)', w.appended.length === 1 && w.appended[0].src.includes('/app.js') && w.appended[0].src.includes('pzretry=1'));
  w.scriptError(w.appended[0].src);
  w.advance(8000); // backoff 2: 8 s
  t('C3 el segundo fallo reinyecta con backoff mayor (pzretry=2)', w.appended.length === 2 && w.appended[1].src.includes('pzretry=2'));
  t('C4 durante los reintentos jamás apareció la tarjeta de error', w.appEl.innerHTML === '');
  w.paint();
  w.scriptError('https://postycommunitymanager.com/app.js?v=1087');
  w.advance(120000);
  t('C5 con la app pintada, los reintentos se detienen', w.appended.length === 2);
}

// ---------- E · arranque sano: nada cambia ----------
{
  const w = makeWorld(idx);
  w.advance(1000);
  w.paint();
  w.advance(120000);
  t('E1 arranque sano: sin reintentos, sin recargas, sin tarjeta', w.appended.length === 0 && w.reloads() === 0 && w.appEl.innerHTML === '');
  t('E2 arranque sano: la línea nunca pasó al aviso suave', w.txtEl.textContent === 'Cargando…');
}

// ---------- F · textos en inglés (preferencia posty-lang=en) ----------
{
  const w = makeWorld(idx, { langEn: true });
  w.advance(12000);
  t('F1 aviso suave EN', w.txtEl.textContent === "It's taking a bit longer… still loading");
  w.advance(63000);
  t('F2 línea larga EN', w.txtEl.textContent === "Your connection is slow — still loading your Posty");
  t('F3 EN: tampoco hay tarjeta de error a los 75 s', w.appEl.innerHTML === '');
}

// ---------- G · estáticos sobre el release ----------
t('G1 la tarjeta «No pudimos abrir tu Posty» no existe más en el index', !idx.includes('No pudimos abrir tu Posty'));
t('G2 el subtítulo «Algo tardó demasiado en cargar» no existe más', !idx.includes('Algo tardó demasiado en cargar'));
t('G3 la orden «tocá para reintentar» no existe más', !idx.includes('tocá para reintentar'));
t('G4 la guarda nueva está: estado largo + reintento del bundle', idx.includes('pz-boot-largo') && idx.includes('pzretry') && idx.includes('pz-boot-retry'));
t('G5 la espera se dice como carga: «seguimos cargando»', idx.includes('seguimos cargando'));
{
  const heal = (s) => { const a = s.indexOf('Auto-cura de cáscara'); const b = s.indexOf('</script>', a); return a > -1 && b > a ? s.slice(a, b) : ''; };
  t('G6 el bloque de auto-cura está identificado en el release', heal(idx).length > 500);
  if (baseRoot) {
    const bIdx = read(baseRoot, 'public/index.html');
    t('G7 auto-cura de cáscara byte-idéntica a la base (no se tocó)', heal(idx) === heal(bIdx));
    // ---------- D · CONTROL sobre la base viva: la firma de la captura ----------
    const w = makeWorld(bIdx);
    w.advance(12000);
    t('D1 control base: a los 12 s la línea era «tocá para reintentar»', w.txtEl.textContent === 'Está tardando… tocá para reintentar');
    w.advance(8000);
    t('D2 control base: a los 20 s la base SÍ dejaba la tarjeta de la captura', w.appEl.innerHTML.includes('No pudimos abrir tu Posty') && w.bootGone());
    // diff de líneas app.js / server.js reducido a los sellos
    const lineDiff = (r1, r2, p) => {
      const a = read(r1, p).split('\n'), b = read(r2, p).split('\n');
      if (a.length !== b.length) return ['__len__'];
      const d = [];
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(a[i] + ' ||| ' + b[i]);
      return d;
    };
    const dApp = lineDiff(root, baseRoot, 'public/app.js');
    t('G8 app.js difiere de la base SOLO en la línea PZ_BUILD', dApp.length === 1 && dApp[0].includes('PZ_BUILD'));
    const dSrv = lineDiff(root, baseRoot, 'server.js');
    t('G9 server.js difiere de la base SOLO en la línea BUILD_ID', dSrv.length === 1 && dSrv[0].includes('BUILD_ID'));
  }
}

console.log(`test-lote-arranque-sin-error: ${ok} ok · ${bad} mal`);
process.exit(bad ? 1 : 0);
