/* Suite REAL · LOTE ARRANQUE-ACOTADO (v1534) — Chromium headless (CDP) contra
   un servidor local que simula los dos cuelgues del rechazo de Apple:
   1) el bundle /app.js queda COLGADO para siempre (ni error ni llegada);
   2) el bundle llega pero /api/auth/me queda COLGADO para siempre.
   Vara: (1) la espera termina en la pantalla terminal pintada a los 40 s;
         (2) el login PINTA igual, en segundos, sin esperar a la sesión.
   Control: la base v1532 reprueba ambos (spinner eterno / login que no pinta).
   Uso: node test-lote-arranque-acotado-real.js */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HERE = __dirname;
const PUB_REF = path.join(HERE, '..', 'arranque-login-app-build', 'release', 'public'); // árbol v1532 (estáticos)
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';

let ok = 0, mal = 0;
const check = (n, c, x) => { if (c) { ok++; console.log('  ok  ' + n); } else { mal++; console.log('  MAL ' + n + (x ? ' — ' + x : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- servidor stub: sirve el árbol real con cuelgues a pedido ---------- */
function startServer(mode, filesRoot) {
  const idxRaw = fs.readFileSync(path.join(filesRoot, 'public', 'index.html'), 'utf8');
  const build = filesRoot.includes('release') && mode !== 'base' ? '20261105-v1534' : '20261105-v1532';
  const idx = idxRaw.split('__POSTY_BUILD__').join(build);
  const appjs = fs.readFileSync(path.join(filesRoot, 'public', 'app.js'));
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/' || u === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(idx); return; }
    if (u === '/app.js') {
      if (mode === 'hang-bundle') return; // cuelgue total: nunca responde
      res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(appjs); return;
    }
    if (u === '/api/auth/me') {
      if (mode === 'hang-api') return; // cuelgue total
      res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"user":null}'); return;
    }
    if (u === '/api/version') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, build })); return; }
    if (u.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
    const f = path.join(PUB_REF, u);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200); res.end(fs.readFileSync(f)); return; }
    res.writeHead(404); res.end('nf');
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port })));
}

/* ---------- cliente CDP mínimo ---------- */
async function cdpSession(chromeProc) {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    chromeProc.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
    setTimeout(() => reject(new Error('sin DevTools ws')), 15000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId);
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  return { send, sessionId, evalJs, close: () => ws.close() };
}

async function runScenario(name, mode, filesRoot, hash, waitMs, probe) {
  const { srv, port } = await startServer(mode, filesRoot);
  const proc = spawn(CHROME, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', '--window-size=820,1180', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const c = await cdpSession(proc);
    await c.send('Page.enable', {}, c.sessionId);
    await c.send('Runtime.enable', {}, c.sessionId);
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` }, c.sessionId);
    const t0 = Date.now();
    let val;
    while (Date.now() - t0 < waitMs) { val = await c.evalJs(probe); if (val) break; await sleep(1000); }
    return { val, elapsed: Date.now() - t0 };
  } finally { try { proc.kill('SIGKILL'); } catch (e) {} srv.close(); }
}

(async () => {
  const REL = path.join(HERE, 'release');
  const BASE = path.join(HERE, 'base');

  console.log('== REAL 1 · bundle colgado para siempre (release v1534) ==');
  {
    const r = await runScenario('hang-bundle', 'hang-bundle', REL, '#/app/inicio', 55000,
      `(() => { if ((document.title || '').indexOf('Posty') === -1) return ''; const b = document.getElementById('posty-boot'); if (!b) return 'boot-gone'; if (b.classList.contains('pz-boot-terminal')) { const t = b.querySelector('.pz-boot-txt'); const rb = document.getElementById('pz-boot-retry'); return 'terminal:' + (t ? t.textContent : '') + '|btn:' + (rb ? String(rb.hidden) : 'none'); } return ''; })()`);
    check('R1 la espera termina en pantalla terminal pintada (≤55 s)', typeof r.val === 'string' && r.val.startsWith('terminal:'), 'val=' + r.val);
    check('R2 el texto terminal es el final (no «seguimos cargando») y el botón está visible', typeof r.val === 'string' && /No pudimos cargar Posty/.test(r.val) && /btn:false/.test(r.val), 'val=' + r.val);
    console.log('     (terminal a los ~' + Math.round(r.elapsed / 1000) + ' s)');
  }

  console.log('== REAL 1c · control base v1532, mismo cuelgue ==');
  {
    const r = await runScenario('hang-bundle-base', 'hang-bundle', BASE, '#/app/inicio', 48000,
      `(() => { if ((document.title || '').indexOf('Posty') === -1) return ''; const b = document.getElementById('posty-boot'); if (!b) return 'boot-gone'; return b.classList.contains('pz-boot-terminal') ? 'terminal' : ''; })()`);
    check('R1c (control) la base NO conoce estado terminal: sigue esperando a los 48 s', !r.val, 'val=' + r.val);
  }

  console.log('== REAL 2 · /api/auth/me colgado para siempre (release v1534) ==');
  {
    const r = await runScenario('hang-api', 'hang-api', REL, '#/login', 25000,
      `(() => { const f = document.getElementById('f_email'); const b = document.getElementById('posty-boot'); const libre = !b || b.classList.contains('pz-magic-out') || getComputedStyle(b).opacity === '0'; return (f && libre) ? 'login-pintado' : ''; })()`);
    check('R3 el login PINTA aunque la sesión nunca responda (≤25 s)', r.val === 'login-pintado', 'val=' + r.val + ' t=' + Math.round(r.elapsed / 1000) + 's');
    console.log('     (login a los ~' + Math.round(r.elapsed / 1000) + ' s con /api/auth/me colgado)');
  }

  console.log('== REAL 2c · control base v1532, mismo cuelgue de API ==');
  {
    const r = await runScenario('hang-api-base', 'hang-api', BASE, '#/login', 20000,
      `(() => { const f = document.getElementById('f_email'); return f ? 'login-pintado' : ''; })()`);
    check('R3c (control) en la base el login NO pinta con la API colgada (espera a refreshSession)', !r.val, 'val=' + r.val);
  }

  console.log('\nTOTAL REAL: ' + ok + ' ok · ' + mal + ' mal');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('ERROR', e); process.exit(2); });
