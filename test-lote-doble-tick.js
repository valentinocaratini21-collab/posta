// test-lote-doble-tick.js — LOTE DOBLE-TICK v1472
// (orden del dueño 1/12 12:25 con captura del chat de cambios del
// posteo 844: «Apenas se envia un mensaje, tiene que aparecer doble
// tick y recibido» — su mensaje enviado mostraba UNA sola tilde).
//
// Defecto: el mensaje propio del cliente no mostraba su entrega.
// En la tira de cambios (pzVozMsgHTML) la burbuja nacía con ✓ simple
// y el ✓✓ esperaba a que Posty revisara el pedido (visto, 26/11);
// el guardado del hilo (pzVozCerrar) pintaba antes de guardar y se
// comía el error del POST: sin acuse real detrás del tilde. En el
// chat principal (chatMsgHtml) la burbuja propia no tenía estado.
// Arreglo: ✓✓ + «Recibido» (EN «Delivered») apenas el servidor acusa
// — en la tira, el ok del POST /api/chat/hilo/log (o el mensaje ya
// persistido al cargar el hilo); en el chat principal, la vuelta del
// POST del intercambio (pzChatMarcarRecibido) o el mensaje persistido
// (pzChatMsgFull). Si el envío falla: sin «Recibido», sin acuse falso.
// Sin tilde de «leído».
//
// §A · estáticos sobre el árbol. §B · comportamiento en Chromium real
// sobre el boot local del árbol (CDP sin dependencias): renders de
// ambos componentes, el flujo de la tira con el acuse stubbeado
// (ok / rechazo / ok:false) y la costura de acuse del chat principal,
// + captura del chat con el doble tick visible.
//
// Uso: node test-lote-doble-tick.js — sale 0 si pasa.
// QA_SHOT=<ruta.png> cambia dónde se guarda la captura.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const SHOT = process.env.QA_SHOT || path.join(ROOT, 'doble-tick-chat.png');
const PORT = Number(process.env.PORT_TEST || 34768);
const CDP = Number(process.env.CDP_TEST || 9268);
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + String(extra).slice(0, 300) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ================= §A · estáticos =================
console.log('\n— A. Estáticos —');
const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const srvJs = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

function fnBody(src, name) {
  const i = src.indexOf('function ' + name);
  if (i < 0) return '';
  const j = src.indexOf('{', i);
  let d = 0, k = j;
  while (k < src.length) {
    const c = src[k];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) break; }
    k++;
  }
  return src.slice(i, k + 1);
}

ok(srvJs.includes("const BUILD_ID = '20261105-v1472';"), 'A1 · BUILD_ID v1472');
ok(appJs.includes("const PZ_BUILD = '20261105-v1472';"), 'A2 · PZ_BUILD v1472 (paridad)');
ok(idxEs.includes('app.js?v=1046') && !idxEs.includes('app.js?v=1045'), 'A3 · index ES con app.js?v=1046');
ok(idxEs.includes('styles.css?v=20261472') && idxEn.includes('styles.css?v=20261472') && !idxEs.includes('styles.css?v=20261470') && !idxEn.includes('styles.css?v=20261470'), 'A4 · styles?v=20261472 en AMBOS index (mismo valor)');

const bChatMsg = fnBody(appJs, 'chatMsgHtml');
ok(bChatMsg.includes('function chatMsgHtml(role, text, ts, id, reply, cap, photos, post, st)'), 'A5 · chatMsgHtml recibe el estado como 9º argumento');
ok(bChatMsg.includes('data-estado="recibido"') && bChatMsg.includes("'Delivered' : 'Recibido'") && bChatMsg.includes('✓✓'), 'A6 · chatMsgHtml rinde ✓✓ + «Recibido»/«Delivered» con el estado');
ok((bChatMsg.match(/estadoHtml/g) || []).length >= 3, 'A7 · el estado se pinta en las ramas de burbuja propia (fotos/posteo y texto)');

const bFull = fnBody(appJs, 'pzChatMsgFull');
ok(bFull.includes('m.recibido') && bFull.includes('Number(m.id) > 0') && bFull.includes("'recibido'"), 'A8 · pzChatMsgFull marca recibido el mensaje propio con acuse o ya persistido (id del servidor)');

const bAck = fnBody(appJs, 'pzChatMarcarRecibido');
ok(bAck.length > 0 && bAck.includes('msg.recibido = 1') && bAck.includes('pzChatMsgFull(msg)'), 'A9 · pzChatMarcarRecibido existe: marca el mensaje y repinta su burbuja');

// chatExchange es larga y llena de template literals con llaves: el
// cuerpo se corta entre su firma y la función siguiente, no por llaves.
const bEx = appJs.slice(appJs.indexOf('async function chatExchange'), appJs.indexOf('function pzSupervisionPoll'));
ok(bEx.includes("api.post('/api/ideas/chat'") && bEx.indexOf('pzChatMarcarRecibido(myMsg)') > bEx.indexOf("api.post('/api/ideas/chat'"), 'A10 · chatExchange marca el acuse DESPUÉS de que el POST del intercambio vuelve');
ok((bEx.match(/pzChatMarcarRecibido\(/g) || []).length === 1, 'A11 · un solo punto de acuse en chatExchange (el camino de error no marca)');

const bVozMsg = fnBody(appJs, 'pzVozMsgHTML');
ok(bVozMsg.includes('pz-voz-recibido') && bVozMsg.includes("'Delivered' : 'Recibido'") && bVozMsg.includes('m.recibido || m.visto'), 'A12 · pzVozMsgHTML rinde ✓✓ + «Recibido»/«Delivered» con acuse y ✓ simple sin acuse');

const bCerrar = fnBody(appJs, 'pzVozCerrar');
ok(bCerrar.includes("api.post('/api/chat/hilo/log'") && bCerrar.indexOf('myMsg.recibido = 1') > bCerrar.indexOf("api.post('/api/chat/hilo/log'") && bCerrar.includes('r && r.ok'), 'A13 · pzVozCerrar marca recibido SOLO con el ok del POST del hilo, después de guardar');

const bEnh = fnBody(appJs, 'pzVozEnhance');
ok(bEnh.includes('recibido: 1'), 'A14 · pzVozEnhance: lo que viene del servidor nace recibido');

ok(css.includes('.pz-voz-recibido{') && css.includes('.chat-msg-estado{') && css.includes('.chat-msg.u .chat-msg-estado{color:#FEC14D}'), 'A15 · styles: clases del estado en la tira y en el chat');

const fnDefs = new Set([...appJs.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\(/g)].map((m) => m[1]));
ok(fnDefs.size === 1835, 'A16 · censo de funciones definidas: 1835 (base 1834 + pzChatMarcarRecibido)', 'conteo=' + fnDefs.size);
ok(['chatMsgHtml', 'pzChatMsgFull', 'pzChatMarcarRecibido', 'chatExchange', 'pzVozMsgHTML', 'pzVozCerrar', 'pzVozEnhance', 'pzVozHiloPintar', 'chatHoraHtml'].every((f) => fnDefs.has(f)), 'A17 · la familia del chat (renders, envíos, acuse) existe definida en el bundle');

ok(srvJs.includes("app.post('/api/chat/hilo/log'") && srvJs.includes('res.json({ ok: true, recibo:'), 'A18 · el contrato del acuse sigue vivo en el servidor (POST /api/chat/hilo/log → ok:true)');

// ================= §B · página real =================
const CHROME = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux64', 'chrome');

async function main() {
  let ocupado = false;
  try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); ocupado = r.ok; } catch (e) {}
  ok(!ocupado, 'B0a · el puerto de la suite está libre antes de bootear');
  if (ocupado) return;

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-dobletick-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  const srv = spawn('node', ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  let chrome = null;
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); up = r.ok; } catch (e) {}
      if (!up) await sleep(500);
    }
    ok(up, 'B0 · el servidor del árbol bootea');
    if (!up) return;

    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${CDP}`, 'about:blank'], { stdio: 'ignore' });
    let targets = null;
    for (let i = 0; i < 40 && !targets; i++) {
      try { const r = await fetch(`http://127.0.0.1:${CDP}/json/list`); if (r.ok) targets = await r.json(); } catch (e) {}
      if (!targets) await sleep(250);
    }
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let seq = 0; const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : null;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      ready = await evaluate(`typeof chatMsgHtml === 'function' && typeof pzVozMsgHTML === 'function' && typeof pzVozCerrar === 'function'`).catch(() => false);
      if (!ready) await sleep(500);
    }
    ok(ready, 'B1 · la página carga el bundle con las funciones del chat');
    if (!ready) return;

    // B2 · tira: render con y sin acuse
    try {
      const r = await evaluate(`(() => {
        const con = pzVozMsgHTML({ role: 'user', text: 'cambio de prueba', recibido: 1 });
        const sin = pzVozMsgHTML({ role: 'user', text: 'cambio de prueba' });
        const visto = pzVozMsgHTML({ role: 'user', text: 'cambio de prueba', visto: 1 });
        return { con, sin, visto };
      })()`);
      ok(r.con.includes('✓✓') && r.con.includes('Recibido') && r.con.includes('pz-voz-recibido'), 'B2 · tira: mensaje con acuse muestra ✓✓ + «Recibido»');
      ok(!r.sin.includes('✓✓') && !r.sin.includes('Recibido') && r.sin.includes('✓'), 'B3 · tira: mensaje sin acuse queda con ✓ simple, sin «Recibido»');
      ok(r.visto.includes('✓✓') && r.visto.includes('Recibido'), 'B4 · tira: el mensaje ya revisado (visto) también lee recibido');
    } catch (e) { ok(false, 'B2-B4 · tira: render', e.message); }

    // B5 · tira en inglés
    try {
      const r = await evaluate(`(() => {
        const bak = (typeof ME !== 'undefined') ? ME : undefined;
        try { ME = { lang: 'en' }; } catch (e) {}
        const h = pzVozMsgHTML({ role: 'user', text: 'a change', recibido: 1 });
        try { ME = bak; } catch (e) {}
        return h;
      })()`);
      ok(typeof r === 'string' && r.includes('Delivered'), 'B5 · tira EN: el estado dice «Delivered»');
    } catch (e) { ok(false, 'B5 · tira EN', e.message); }

    // B6 · chat principal: render con y sin estado, y por pzChatMsgFull
    try {
      const r = await evaluate(`(() => {
        const ts = Date.now();
        return {
          con: chatMsgHtml('user', 'hola', ts, 0, null, null, null, null, 'recibido'),
          sin: chatMsgHtml('user', 'hola', ts),
          foto: chatMsgHtml('user', 'hola', ts, 0, null, null, ['/media/x.jpg'], null, 'recibido'),
          fullPersistido: pzChatMsgFull({ role: 'user', text: 'hola', ts, id: 123 }),
          fullOptimista: pzChatMsgFull({ role: 'user', text: 'hola', ts, id: 0 }),
          fullAcuse: pzChatMsgFull({ role: 'user', text: 'hola', ts, recibido: 1 }),
          ajeno: chatMsgHtml('assistant', 'hola', ts, 5, null, null, null, null, 'recibido')
        };
      })()`);
      ok(r.con.includes('✓✓') && r.con.includes('Recibido') && r.con.includes('chat-msg-estado'), 'B6 · chat: burbuja propia con estado muestra ✓✓ + «Recibido»');
      ok(!r.sin.includes('Recibido') && !r.sin.includes('chat-msg-estado'), 'B7 · chat: burbuja propia sin estado no muestra nada (como siempre)');
      ok(r.foto.includes('Recibido'), 'B8 · chat: el estado también va en la burbuja con fotos');
      ok(r.fullPersistido.includes('Recibido'), 'B9 · chat: el mensaje persistido (historial) nace recibido');
      ok(!r.fullOptimista.includes('Recibido'), 'B10 · chat: el mensaje optimista sin acuse todavía no dice recibido');
      ok(r.fullAcuse.includes('Recibido'), 'B11 · chat: el mensaje con acuse en vivo dice recibido');
      ok(!r.ajeno.includes('chat-msg-estado'), 'B12 · chat: los mensajes de Posty nunca llevan el estado');
    } catch (e) { ok(false, 'B6-B12 · chat: renders', e.message); }

    // B13-B15 · flujo de la tira con el acuse stubbeado
    try {
      const r = await evaluate(`(async () => {
        const strip = document.createElement('section');
        strip.setAttribute('data-pz-voz', '844');
        strip.innerHTML = '<div data-pz-voz-hilo hidden></div><div data-pz-voz-estado hidden></div>';
        document.body.appendChild(strip);
        const bak = api.post;
        const hilo = () => strip.querySelector('[data-pz-voz-hilo]').innerHTML;
        api.post = async () => ({ ok: true });
        strip._pzVozMsgs = [];
        await pzVozCerrar(strip, '844', 'quiero otro título', '');
        const conOk = hilo();
        api.post = async () => { throw new Error('red caída'); };
        strip._pzVozMsgs = [];
        await pzVozCerrar(strip, '844', 'segundo mensaje', '');
        const conRechazo = hilo();
        api.post = async () => ({ ok: false });
        strip._pzVozMsgs = [];
        await pzVozCerrar(strip, '844', 'tercer mensaje', '');
        const conOkFalso = hilo();
        api.post = bak;
        strip.remove();
        return { conOk, conRechazo, conOkFalso };
      })()`);
      ok(r.conOk.includes('✓✓') && r.conOk.includes('Recibido'), 'B13 · tira: apenas el servidor acusa (ok), la burbuja pasa a ✓✓ + «Recibido» en el acto');
      ok(!r.conRechazo.includes('Recibido') && !r.conRechazo.includes('✓✓') && r.conRechazo.includes('✓'), 'B14 · tira: si el guardado se cae, la burbuja queda con ✓ simple — sin «Recibido» falso');
      ok(!r.conOkFalso.includes('Recibido') && !r.conOkFalso.includes('✓✓'), 'B15 · tira: una respuesta sin ok tampoco marca recibido');
    } catch (e) { ok(false, 'B13-B15 · tira: flujo con acuse', e.message); }

    // B16 · costura de acuse del chat principal
    try {
      const r = await evaluate(`(() => {
        const box = document.createElement('div');
        box.id = 'chatBox'; box.className = 'chat-box';
        document.body.appendChild(box);
        const ts = Date.now();
        const msg = { role: 'user', text: 'mensaje de prueba', ts };
        CHAT.push(msg);
        chatAppendMsg(box, chatMsgHtml('user', msg.text, ts, 0), ts);
        const antes = box.innerHTML.includes('Recibido');
        pzChatMarcarRecibido(msg);
        const despues = box.innerHTML;
        box.remove();
        return { antes, despues, flag: msg.recibido === 1 };
      })()`);
      ok(r.antes === false, 'B16 · chat: antes del acuse la burbuja no dice recibido');
      ok(r.flag && r.despues.includes('✓✓') && r.despues.includes('Recibido'), 'B17 · chat: con el acuse, la misma burbuja pasa a ✓✓ + «Recibido» sin recargar');
    } catch (e) { ok(false, 'B16-B17 · chat: costura de acuse', e.message); }

    // B18 · captura: la tira tal como la ve el cliente, con el doble tick
    try {
      await evaluate(`(() => {
        const wrap = document.createElement('div');
        wrap.id = 'qaTickWrap';
        wrap.style.cssText = 'position:fixed;inset:0;background:#F7F3EC;padding:18px;z-index:99999;overflow:auto';
        wrap.innerHTML = '<section class="pz-voz" data-pz-voz="844">'
          + '<div class="pz-voz-hilo" data-pz-voz-hilo></div>'
          + '<div class="pz-voz-hint">¿Necesitás un cambio en este posteo? Escribilo acá y Posty se encarga.</div>'
          + '<div class="pz-voz-form"><input type="text" class="pz-voz-input" value="" placeholder="Escribí el cambio…"><button type="button" class="pz-voz-send">Enviar</button></div>'
          + '<div class="pz-voz-eta">Respuesta estimada: 30 minutos.</div>'
          + '</section>';
        document.body.appendChild(wrap);
        const strip = wrap.querySelector('[data-pz-voz]');
        pzVozHiloPintar(strip, [
          { role: 'assistant', text: 'dale, lo miro ahora ✨' },
          { role: 'user', text: 'lo único que cambiaría es no decir “tu agente IA” y poner solo “tu agente”', recibido: 1 }
        ]);
        return true;
      })()`);
      await sleep(400);
      const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 390, height: 460, scale: 2 } });
      if (shot.result && shot.result.data) {
        fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
        ok(fs.statSync(SHOT).size > 8000, 'B18 · captura del chat con el doble tick guardada (' + SHOT + ')');
      } else ok(false, 'B18 · captura del chat con el doble tick', 'sin datos de captura');
    } catch (e) { ok(false, 'B18 · captura', e.message); }
  } finally {
    try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.kill('SIGTERM'); } catch (e) {}
    await sleep(600);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nDOBLE-TICK: ${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('suite error:', e); process.exit(2); });
