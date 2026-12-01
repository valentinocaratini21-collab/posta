// test-lote-encabezado-fijo-post.js — LOTE ENCABEZADO-FIJO-POST v1470
// (video del dueño 1/12 12:33 sobre la pantalla del posteo: «la parte
// de arriba tiene que estar fija arriba» + precisión: «Esto sucede
// cuando aprieto en el posteo del dia y me lleva a la otra pantalla»).
//
// Diagnóstico: en la pantalla del posteo (#/app/post/:id, raíz
// .apv-wrap de approvalPostView con el héroe pzHoyCardHTML) el
// contenido — el reel del héroe — se ve POR ENCIMA de la barra del
// shell (.pz-shell-head) al deslizar. La barra es fixed global desde
// HEADER-FIJO v1368, pero en esta pantalla nada la reafirma contra
// los modos de falla iOS de la casa: en la cáscara web (.app-shell)
// conserva el fondo translúcido rgba(255,255,255,.88) +
// backdrop-filter blur(12px) que SCROLL-ADS-REPAINT v1341 solo limpió
// dentro de .bb-app, y la capa de video se compone por su cuenta al
// deslizar — la misma divergencia que ADS-CABECERA-FIJA curó acotada
// a Ads con :has(.pz-ads).
//
// Arreglo (espejo de ADS-CABECERA-FIJA, acotado a .apv-wrap): la barra
// de la pantalla del posteo queda clavada — fixed reafirmado, top:0,
// fondo blanco opaco, SIN backdrop-filter y capa de composición
// propia translateZ(0) — en LAS DOS cáscaras. Inicio no se toca (su
// barra relative es decisión del dueño); fuera del detalle, cero
// cambios (la regla solo vive bajo :has(.apv-wrap)).
//
// §A · estáticos sobre el árbol. §B · Chromium real sobre el boot
// local: la pantalla del posteo compuesta con las funciones reales
// del bundle (pzShellHeadHTML + pzHoyCardHTML), en TRES posiciones de
// scroll (arriba · mitad · abajo): la barra clavada en top:0, opaca,
// sin blur, y el punto sobre la barra es la barra (nada la tapa). El
// control sin .apv-wrap devuelve la barra translúcida de la base:
// la regla es de esta pantalla y de ninguna otra.
//
// Uso: node test-lote-encabezado-fijo-post.js — sale 0 si pasa.
// QA_SHOT=<ruta.png> cambia dónde se guarda la captura a mitad de
// scroll.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const SHOT = process.env.QA_SHOT || path.join(ROOT, 'encabezado-fijo-post-scroll.png');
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

const reglaPost = /\.bb-app:has\(\.apv-wrap\) \.pz-shell-head,\s*\.app-shell:has\(\.apv-wrap\) \.pz-shell-head\{position:fixed;top:0;-webkit-backdrop-filter:none;backdrop-filter:none;background:#fff;-webkit-transform:translateZ\(0\);transform:translateZ\(0\)\}/;
ok(reglaPost.test(css), 'A1 · la regla del lote: barra clavada y opaca bajo :has(.apv-wrap) en las dos cáscaras');
ok(css.includes('.bb-app:has(.pz-ads) .pz-shell-head,'), 'A2 · la regla hermana de Ads (ADS-CABECERA-FIJA) sigue intacta');
ok(css.includes('.bb-app.bb-glass-inicio .pz-shell-head{position:relative;'), 'A3 · la barra de Inicio sigue relative (decisión del dueño, no se toca)');
ok(css.includes('.pz-shell-head{position:fixed;top:0;left:0;right:0;z-index:50;background:rgba(255,255,255,.88);backdrop-filter:blur(12px)'), 'A4 · la regla base global de la barra queda como estaba (el arreglo es el refuerzo acotado)');
ok(idxEs.includes('styles.css?v=20261470'), 'A5 · index ES con styles?v=20261470');
ok(idxEn.includes('styles.css?v=20261470'), 'A6 · index EN con styles?v=20261470 (mismo valor que el ES)');
ok(idxEs.includes('app.js?v=1044'), 'A7 · index ES con app.js?v=1044');
ok(srvJs.includes("const BUILD_ID = '20261105-v1470';"), 'A8 · BUILD_ID v1470');
ok(appJs.includes("const PZ_BUILD = '20261105-v1470';"), 'A9 · PZ_BUILD v1470 (paridad)');
const fnDefs = new Set([...appJs.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\(/g)].map((m) => m[1]));
ok(fnDefs.size === 1834, 'A10 · censo de funciones definidas: 1834 (idéntico a la base v1467 — app.js solo cambia el sello)', 'conteo=' + fnDefs.size);
ok(['pzShellHeadHTML', 'approvalPostView', 'pzHoyCardHTML', 'pzHoyMarcoIGHTML'].every((f) => fnDefs.has(f)), 'A11 · la familia de la pantalla (shell, detalle, héroe, marco) existe definida en el bundle');

// ================= §B · página real =================
const PORT = 34770;
const CDP = 9270;
const CHROME = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux64', 'chrome');

function hoy19BA() {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return hoy + 'T22:00:00.000Z';
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-encabezado-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  const srv = spawn('node', ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  let chrome = null;
  try {
    let up = false;
    for (let i = 0; i < 120 && !up; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); up = r.ok; } catch (e) {}
      if (!up) await sleep(500);
    }
    ok(up, 'B0 · el servidor del árbol bootea');
    if (!up) return;

    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${CDP}`, 'about:blank'], { stdio: 'ignore' });
    let targets = null;
    for (let i = 0; i < 120 && !targets; i++) {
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
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await evaluate(`typeof pzShellHeadHTML === 'function' && typeof pzHoyCardHTML === 'function'`).catch(() => false);
      if (!ready) await sleep(500);
    }
    ok(ready, 'B1 · el bundle cargó y expone las funciones de la pantalla');

    // --- la pantalla del posteo, compuesta con las piezas reales ---
    const armado = await evaluate(`(function(){
      ME = { lang: 'es', zona_posteo: 'America/Argentina/Buenos_Aires' };
      PROFILE = { ig_connected: 1, ig_username: 'posty.communitymanager' };
      SETTINGS = { timezone: 'America/Argentina/Buenos_Aires' };
      const p = { id: 844, media_type: 'video', status: 'scheduled', approval: 'auto',
        image_path: '/qa-fake-reel.mp4', cover_path: '/qa-cover.jpg',
        caption: '¿Quién tiene tiempo de postear todos los días? Posty sí. Así de simple funciona: descargás la app, conectás tu Instagram y listo.',
        scheduled_at: '${hoy19BA()}' };
      let hero = '';
      try { hero = pzHoyCardHTML(p, { hero: true, sinCuando: true, en: false, tz: 'America/Argentina/Buenos_Aires', prop: null }); } catch (e) { hero = '<div style="height:600px;background:#0A1E33;color:#fff">reel</div>'; }
      const relleno = '<div style="height:1500px"></div>';
      document.body.innerHTML = '<div class="app-shell" id="qaShell">'
        + pzShellHeadHTML('post')
        + '<main class="main"><div class="apv-wrap" id="qaApv">'
        + '<a class="apv-back" href="#/app/inicio">← Inicio</a>'
        + hero + relleno
        + '</div></main></div>';
      window.scrollTo(0, 0);
      return { hayBarra: !!document.querySelector('.pz-shell-head'), hayApv: !!document.querySelector('.apv-wrap'), hayHero: hero.length > 100 };
    })()`);
    ok(armado && armado.hayBarra && armado.hayApv && armado.hayHero, 'B2 · la pantalla del posteo se compone (barra + .apv-wrap + héroe)');

    const medir = () => evaluate(`(function(){
      const h = document.querySelector('.pz-shell-head');
      if (!h) return null;
      const cs = getComputedStyle(h);
      const r = h.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + Math.min(20, r.height / 2);
      const hit = document.elementFromPoint(cx, cy);
      return { pos: cs.position, top: r.top, bg: cs.backgroundColor, bf: cs.backdropFilter, wbf: cs.webkitBackdropFilter, tr: cs.transform,
        hitEnBarra: !!(hit && (hit === h || h.contains(hit))), scrollY: window.scrollY };
    })()`);

    const posiciones = [[0, 'arriba'], [600, 'mitad'], [99999, 'abajo']];
    let n = 3;
    for (const [y, nombre] of posiciones) {
      await evaluate(`window.scrollTo(0, ${y});`);
      await sleep(250);
      const m = await medir();
      n++;
      ok(m && m.pos === 'fixed' && Math.abs(m.top) < 1, `B${n} · scroll ${nombre}: la barra queda clavada (position fixed, top 0)`, m && (m.pos + ' top=' + m.top + ' y=' + m.scrollY));
      n++;
      ok(m && m.bg === 'rgb(255, 255, 255)' && m.bf === 'none' && m.tr !== 'none', `B${n} · scroll ${nombre}: la barra es opaca, sin blur y con su capa propia`, m && (m.bg + ' bf=' + m.bf + ' tr=' + m.tr));
      n++;
      ok(m && m.hitEnBarra, `B${n} · scroll ${nombre}: sobre la barra manda la barra — el contenido pasa debajo`, m && String(m.hitEnBarra));
      if (nombre === 'mitad') {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        if (shot && shot.result && shot.result.data) fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
      }
    }
    ok(fs.existsSync(SHOT) && fs.statSync(SHOT).size > 10000, 'B12 · captura a mitad de scroll guardada (' + SHOT + ')');

    // --- control de alcance: sin .apv-wrap, la barra vuelve a la base ---
    const control = await evaluate(`(function(){
      document.querySelectorAll('.apv-wrap').forEach((el) => { el.classList.remove('apv-wrap'); el.classList.add('qa-sin-apv'); });
      const quedan = document.querySelectorAll('.apv-wrap').length;
      window.scrollTo(0, 600);
      const h = document.querySelector('.pz-shell-head');
      const cs = getComputedStyle(h);
      return { bg: cs.backgroundColor, bf: cs.backdropFilter, quedan };
    })()`);
    ok(control && control.quedan === 0 && (control.bf !== 'none' || control.bg !== 'rgb(255, 255, 255)'), 'B13 · control: sin .apv-wrap la barra vuelve a su forma base (translúcida o con blur) — el refuerzo es solo de esta pantalla', control && (control.bg + ' bf=' + control.bf + ' quedan=' + control.quedan));
  } catch (e) {
    ok(false, 'B · corrida de página sin excepciones', e && e.message);
  } finally {
    try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

main().then(() => {
  console.log(`\n== test-lote-encabezado-fijo-post: ${pass} ok · ${fail} MAL ==`);
  process.exit(fail ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
