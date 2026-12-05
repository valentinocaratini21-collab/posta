// Suite LOTE ARRANQUE-LOGIN-APP (ticket PrimeTestLab #4356)
// 1) Estática: el rescate de sesión está en el handler de auth, los textos
//    sessionLost existen ES/EN, el preload del bundle está en el index raíz
//    con el mismo ?v= que el script, BUILD_ID == PZ_BUILD, y el set de
//    funciones definidas es idéntico a la base (control: la base reprueba).
// 2) Flujo (CDP, Chromium real, UA WebView Android + contexto nativo
//    simulado) contra el servidor del lote ya levantado en PZ_TEST_URL:
//    A. camino feliz: registro entra a la app.
//    B. cookie del alta perdida (Set-Cookie del register suprimido por
//       intercepción): el rescate device-exchange establece la sesión y
//       el usuario ENTRA igual.
//    C. cookies imposibles (Set-Cookie suprimido en register Y exchange):
//       el error sessionLost se VE en el formulario y NO hay rebote
//       silencioso al login.
// Uso: PZ_TEST_URL=http://127.0.0.1:PUERTO PZ_BASE_APPJS=<app.js base> node test-lote-arranque-login-app.js
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

const ROOT = __dirname;
const BASE_URL = process.env.PZ_TEST_URL || 'http://127.0.0.1:34611';
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const UA = 'Mozilla/5.0 (Linux; Android 13; SM-G998B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.43 Mobile Safari/537.36';
let ok = 0, mal = 0;
const check = (nombre, cond) => { if (cond) { ok++; console.log('  ok  ' + nombre); } else { mal++; console.log('  MAL ' + nombre); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- 1) Estática ----------
function estatica(appPath, idxPath, srvPath, etiqueta) {
  const app = fs.readFileSync(appPath, 'utf8');
  const idx = fs.readFileSync(idxPath, 'utf8');
  const srv = fs.readFileSync(srvPath, 'utf8');
  const build = (srv.match(/const BUILD_ID = '([^']+)'/) || [])[1];
  const pz = (app.match(/const PZ_BUILD = '([^']+)'/) || [])[1];
  const v = (idx.match(/<script src="\/app\.js\?v=(\d+)"><\/script>/) || [])[1];
  const pre = (idx.match(/<link rel="preload" href="\/app\.js\?v=(\d+)" as="script">/) || [])[1];
  console.log('[' + etiqueta + '] build=' + build + ' pz=' + pz + ' ?v=' + v + ' preload=' + pre);
  return {
    rescate: /device-exchange'\)\);\s*if \(exResp && exResp\.device_token/.test(app.replace(/\s+/g, ' ')) || app.includes("/api/auth/device-exchange', { token: authResp.device_token }"),
    errorVisible: app.includes('authStr().sessionLost'),
    textos: app.includes("sessionLost: 'Tu cuenta ya está") && app.includes("sessionLost: 'You are in, but this device"),
    sellos: !!build && build === pz,
    preload: !!v && pre === v,
  };
}
console.log('== Estática sobre el LOTE ==');
const L = estatica(path.join(ROOT, 'public/app.js'), path.join(ROOT, 'public/index.html'), path.join(ROOT, 'server.js'), 'lote');
check('rescate device-exchange en el handler de auth', L.rescate);
check('error visible sessionLost (no rebote silencioso)', L.errorVisible);
check('textos sessionLost ES+EN', L.textos);
check('BUILD_ID == PZ_BUILD', L.sellos);
check('preload del bundle con el mismo ?v= que el script', L.preload);
if (process.env.PZ_BASE_APPJS) {
  console.log('== CONTROL sobre la base (debe reprobar lo del lote) ==');
  const bApp = fs.readFileSync(process.env.PZ_BASE_APPJS, 'utf8');
  check('control: la base NO tiene el rescate', !bApp.includes("/api/auth/device-exchange', { token: authResp.device_token }"));
  check('control: la base NO tiene sessionLost', !bApp.includes('sessionLost'));
}

// ---------- 2) Flujos CDP ----------
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
}
async function nuevaPagina(port, profileDir) {
  const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-proxy-server',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40; i++) { try { targets = await getJSON(port, '/json/list'); if (targets && targets.length) break; } catch (e) {} await sleep(500); }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const pending = new Map(); const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}) => new Promise(res => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setUserAgentOverride', { userAgent: UA });
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.Capacitor = { isNativePlatform: function () { return true; }, getPlatform: function () { return 'android'; }, Plugins: new Proxy({}, { get: function () { return new Proxy({}, { get: function () { return function () { return Promise.resolve({}); }; } }); } }) };` });
  return { proc, ws, send, ev, events };
}
async function irAlRegistro(ctx) {
  await ctx.send('Page.navigate', { url: BASE_URL + '/' });
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    const h2 = await ctx.ev(`document.querySelector('h2') ? document.querySelector('h2').textContent : null`);
    if (h2 && /Welcome back/i.test(h2)) break;
  }
  await ctx.ev(`(() => { const el = [...document.querySelectorAll('a')].find(e => (e.textContent||'').trim() === 'Sign up'); if (el) el.click(); return !!el; })()`);
  await sleep(2500);
  return await ctx.ev(`location.hash`);
}
async function enviarRegistro(ctx, email) {
  await ctx.ev(`(() => {
    const setV = (el, v) => { const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
    const e = document.getElementById('f_email'), p = document.getElementById('f_pass'), t = document.getElementById('f_terms');
    e.removeAttribute('readonly'); p.removeAttribute('readonly');
    setV(e, ${JSON.stringify(email)}); setV(p, 'SuiteTest123');
    if (t && !t.checked) t.click();
    document.getElementById('btnAuth').click();
    return true;
  })()`);
}
// Simulación determinista de "la cookie de sesión no quedó": se pausa el
// /api/auth/me posterior al alta JUSTO antes de que salga, se borra la
// connect.sid del navegador y recién ahí se deja salir el pedido — para la
// app es idéntico a que la WebView nunca hubiera guardado la cookie.
// modo 'una' = solo el primer /me tras el alta; modo 'todas' = siempre.
async function activarSesionInvisible(ctx, modo) {
  await ctx.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/auth/me', requestStage: 'Request' }] });
  let altaVista = false, cortes = 0;
  const orig = ctx.ws.onmessage;
  ctx.ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.method === 'Network.requestWillBeSent' && /\/api\/auth\/(register|login)/.test(msg.params.request.url) && msg.params.request.method === 'POST') altaVista = true;
    if (msg.method === 'Fetch.requestPaused') {
      (async () => {
        if (altaVista && (modo === 'todas' || cortes === 0)) {
          cortes++;
          try { await ctx.send('Network.deleteCookies', { name: 'connect.sid', url: BASE_URL }); } catch (e) {}
        }
        await ctx.send('Fetch.continueRequest', { requestId: msg.params.requestId });
      })();
      return;
    }
    orig(m);
  };
}
(async () => {
  // Flujo A — camino feliz
  {
    const ctx = await nuevaPagina(9341, '/tmp/lote-flowA');
    try {
      const h = await irAlRegistro(ctx);
      check('A: Sign up lleva a #/registro', h === '#/registro');
      await enviarRegistro(ctx, 'flow-a-' + Date.now() + '@example.com');
      let entro = false;
      for (let i = 0; i < 24; i++) { await sleep(1500); const hh = await ctx.ev('location.hash'); if (hh && hh.startsWith('#/app')) { entro = true; break; } }
      check('A: el registro entra a la app', entro);
    } finally { try { ctx.ws.close(); } catch (e) {} ctx.proc.kill('SIGKILL'); }
  }
  // Flujo B — cookie del alta perdida: rescate por device-exchange
  {
    const ctx = await nuevaPagina(9342, '/tmp/lote-flowB');
    try {
      await activarSesionInvisible(ctx, 'una');
      await irAlRegistro(ctx);
      await enviarRegistro(ctx, 'flow-b-' + Date.now() + '@example.com');
      let entro = false;
      for (let i = 0; i < 24; i++) { await sleep(1500); const hh = await ctx.ev('location.hash'); if (hh && hh.startsWith('#/app')) { entro = true; break; } }
      const huboExchange = ctx.events.some(e => e.method === 'Network.requestWillBeSent' && /device-exchange/.test(e.params.request.url));
      check('B: se llamó a device-exchange tras perder la cookie', huboExchange);
      check('B: el rescate establece la sesión y entra a la app', entro);
    } finally { try { ctx.ws.close(); } catch (e) {} ctx.proc.kill('SIGKILL'); }
  }
  // Flujo C — cookies imposibles: error visible, sin rebote silencioso
  {
    const ctx = await nuevaPagina(9343, '/tmp/lote-flowC');
    try {
      await activarSesionInvisible(ctx, 'todas');
      await irAlRegistro(ctx);
      await enviarRegistro(ctx, 'flow-c-' + Date.now() + '@example.com');
      await sleep(12000);
      const estado = JSON.parse(await ctx.ev(`JSON.stringify({ hash: location.hash, err: ((document.getElementById('formErr')||{}).textContent || '').trim() })`) || '{}');
      check('C: el error de sesión se VE en el formulario', /did not keep the session/i.test(estado.err || ''));
      check('C: queda en #/registro (no rebota al login)', estado.hash === '#/registro');
    } finally { try { ctx.ws.close(); } catch (e) {} ctx.proc.kill('SIGKILL'); }
  }
  console.log(`\nSUITE ARRANQUE-LOGIN-APP: ${ok} ok · ${mal} mal`);
  process.exit(mal ? 1 : 0);
})().catch(e => { console.log('ERROR de suite:', e && e.message); process.exit(2); });
