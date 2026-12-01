// test-lote-bordes-marco-ig.js — LOTE BORDES-MARCO-IG v1465
// (captura del dueño 1/12 11:35 sobre el posteo 844: «los bordes estan
// mal... tapan el @ y el caption del posteo»).
//
// Defecto 1 · la capa de fondo difuminado del reel (.pz-hoy-hero-bg,
// blur + scale(1.3)) se escapa de su caja SOLO en el marco de
// Instagram del detalle: .pz-ig-media era el único de los tres
// contenedores sin overflow:hidden (.pz-hoy-hero-media y .apv-media
// sí recortan) y la capa fugada pintaba sobre la cabecera (el @) y el
// pie (acciones y caption). Arreglo: .pz-ig-media gana overflow:hidden
// + styles?v= nuevo en AMBOS index.
// Defecto 2 · la píldora «Se postea hoy · HH:MM» rendía la hora en la
// zona del aparato guardada en settings (pcTz = SETTINGS.timezone)
// mientras el servidor publica por la zona del negocio
// (zonaDelNegocio, país primero) y /api/auth/me ya expone
// zona_posteo, que el cliente no leía: el 844, armado a las 19:00 de
// Buenos Aires (22:00Z), mostraba «17:00» (Nueva York). Arreglo:
// pcTz() prefiere ME.zona_posteo; respaldo settings; respaldo BA.
//
// §A · estáticos sobre el árbol. §B · comportamiento en Chromium real
// sobre el boot local del árbol (CDP sin dependencias): precedencia
// de pcTz, la píldora del instante del 844 y el marco del reel
// contenido (overflow computado + elementFromPoint sobre el @ y el
// caption + captura).
//
// Uso: node test-lote-bordes-marco-ig.js — sale 0 si pasa.
// QA_SHOT=<ruta.png> cambia dónde se guarda la captura del marco.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const SHOT = process.env.QA_SHOT || path.join(ROOT, 'bordes-marco-detalle-reel.png');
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

ok(css.includes('.pz-ig-media{position:relative;overflow:hidden}'), 'A1 · .pz-ig-media recorta su contenido (overflow:hidden)');
ok(!css.includes('.pz-ig-media{position:relative}'), 'A2 · la regla sin recorte no existe más');
ok(css.includes('.pz-hoy-hero-bg{position:absolute;inset:0;background-size:cover;background-position:center;filter:blur(26px) brightness(.52) saturate(1.15);transform:scale(1.3)}'), 'A3 · la capa difuminada queda como estaba: el arreglo es el contenedor, no la capa');
ok(css.includes('.pz-hoy-hero-media{position:relative;border-radius:16px;overflow:hidden'), 'A4 · el héroe de Inicio sigue recortando (hermano sano intacto)');
ok(css.includes('.apv-media{border-radius:18px;overflow:hidden'), 'A5 · la vista de aprobación sigue recortando (hermano sano intacto)');
ok(idxEs.includes('styles.css?v=20261465') && !idxEs.includes('styles.css?v=20261460'), 'A6 · index ES con styles?v=20261465');
ok(idxEn.includes('styles.css?v=20261465') && !idxEn.includes('styles.css?v=20261460'), 'A7 · index EN con styles?v=20261465 (mismo valor que el ES)');
ok(idxEs.includes('app.js?v=1040') && !idxEs.includes('app.js?v=1038'), 'A8 · index ES con app.js?v=1040');
ok(srvJs.includes("const BUILD_ID = '20261105-v1465';"), 'A9 · BUILD_ID v1465');
ok(appJs.includes("const PZ_BUILD = '20261105-v1465';"), 'A10 · PZ_BUILD v1465 (paridad)');
const pcTzBody = appJs.slice(appJs.indexOf('function pcTz()'), appJs.indexOf('function pcParseDate'));
ok(pcTzBody.includes('ME.zona_posteo') && pcTzBody.indexOf('ME.zona_posteo') < pcTzBody.indexOf('SETTINGS.timezone'), 'A11 · pcTz prefiere ME.zona_posteo sobre SETTINGS.timezone');
ok(srvJs.includes('zona_posteo: userTz(user.id)'), 'A12 · el servidor sigue exponiendo zona_posteo (la fuente que el cliente ahora lee)');
const fnDefs = new Set([...appJs.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\(/g)].map((m) => m[1]));
ok(fnDefs.size === 1834, 'A13 · censo de funciones definidas: 1834 (idéntico a la base v1463)', 'conteo=' + fnDefs.size);
ok(['pcTz', 'pzHoyPillSalida', 'pzHoyHoraCorta', 'pzHoyCuandoCorto', 'pzHoyHoyHTML', 'pzHoyTiraDetalleHTML', 'pzHoyMarcoIGHTML', 'pzHoyCardHTML'].every((f) => fnDefs.has(f)), 'A14 · la familia de Hoy (píldora, marco, tarjetas) existe definida en el bundle');

// ================= §B · página real =================
const PORT = 34731;
const CDP = 9231;
const CHROME = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux64', 'chrome');

// Instante «hoy 19:00 en Buenos Aires» (UTC-3 todo el año): el del 844.
function hoy19BA() {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return hoy + 'T22:00:00.000Z';
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-bordes-'));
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
      ready = await evaluate(`typeof pcTz === 'function' && typeof pzHoyPillSalida === 'function' && typeof pzHoyMarcoIGHTML === 'function'`).catch(() => false);
      if (!ready) await sleep(500);
    }
    ok(ready, 'B1 · el bundle cargó y expone las funciones del lote');

    // --- la zona de la píldora ---
    const tzConZona = await evaluate(`(function(){ ME = { zona_posteo: 'America/Argentina/Buenos_Aires', lang: 'es' }; SETTINGS = { timezone: 'America/New_York' }; return pcTz(); })()`);
    ok(tzConZona === 'America/Argentina/Buenos_Aires', 'B2 · con zona_posteo del negocio (BA) y settings del aparato (NY), pcTz devuelve la del negocio', tzConZona);
    const tzSinZona = await evaluate(`(function(){ ME = { lang: 'es' }; return pcTz(); })()`);
    ok(tzSinZona === 'America/New_York', 'B3 · sin zona_posteo en el payload, pcTz cae a settings (respaldo de siempre)', tzSinZona);
    const tzZonaMala = await evaluate(`(function(){ ME = { zona_posteo: 'Marte/Olympus', lang: 'es' }; return pcTz(); })()`);
    ok(tzZonaMala === 'America/New_York', 'B4 · una zona_posteo inválida se ignora y cae al respaldo', tzZonaMala);
    const hora = await evaluate(`(function(){ ME = { zona_posteo: 'America/Argentina/Buenos_Aires', lang: 'es' }; SETTINGS = { timezone: 'America/New_York' }; return pzHoyHoraCorta('2026-12-01T22:00:00.000Z', pcTz(), false); })()`);
    ok(hora === '19:00', 'B5 · el instante del 844 (22:00Z) se rinde 19:00 con la zona del negocio', hora);
    const horaControl = await evaluate(`pzHoyHoraCorta('2026-12-01T22:00:00.000Z', 'America/New_York', false)`);
    ok(horaControl === '17:00', 'B6 · control: el mismo instante en la zona del aparato rinde 17:00 (el defecto de la captura)', horaControl);
    const pill = await evaluate(`(function(){ ME = { zona_posteo: 'America/Argentina/Buenos_Aires', lang: 'es' }; SETTINGS = { timezone: 'America/New_York' }; PROFILE = { ig_connected: 1, ig_username: 'posty.communitymanager' }; return pzHoyPillSalida({ scheduled_at: '${hoy19BA()}', status: 'scheduled', approval: 'auto' }, pcTz(), false); })()`);
    ok(pill === 'Se postea hoy · 19:00', 'B7 · la píldora del posteo de hoy dice «Se postea hoy · 19:00»', pill);

    // --- el marco del reel, contenido ---
    const frame = await evaluate(`(function(){
      PROFILE = { ig_connected: 1, ig_username: 'posty.communitymanager' };
      const p = { id: 844, media_type: 'video', status: 'scheduled', approval: 'auto',
        image_path: '/qa-fake-reel.mp4', cover_path: '/qa-cover.jpg',
        caption: '¿Quién tiene tiempo de postear todos los días? Posty sí. Así de simple funciona: descargás la app, conectás tu Instagram y listo.',
        scheduled_at: '${hoy19BA()}' };
      const html = pzHoyMarcoIGHTML(p, { en: false, tz: pcTz() });
      const wrap = document.createElement('div');
      wrap.id = 'qa-frame-wrap';
      wrap.style.cssText = 'background:#fff;padding:14px 12px;border-radius:18px;max-width:366px;margin:10px auto;';
      wrap.innerHTML = html;
      document.body.style.background = '#EDEAE2';
      document.body.innerHTML = '';
      document.body.appendChild(wrap);
      const media = wrap.querySelector('.pz-ig-media');
      const bg = wrap.querySelector('.pz-hoy-hero-bg');
      const user = wrap.querySelector('.pz-ig-user');
      const cap = wrap.querySelector('.pz-ig-cap');
      const hit = (el) => { if (!el) return 'sin-elemento'; const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(8, r.height / 2)); return t ? (t.className && t.className.baseVal !== undefined ? '' : String(t.className)) + '|' + t.tagName : 'nada'; };
      return {
        hayMedia: !!media, hayBg: !!(bg && media && media.contains(bg)),
        overflow: media ? getComputedStyle(media).overflow : 'sin-media',
        hitUser: hit(user), hitCap: hit(cap),
        mediaRect: media ? JSON.stringify(media.getBoundingClientRect()) : ''
      };
    })()`);
    ok(frame && frame.hayMedia && frame.hayBg, 'B8 · el marco del reel se rinde con su capa difuminada dentro de .pz-ig-media');
    ok(frame && frame.overflow === 'hidden', 'B9 · el overflow computado de .pz-ig-media es hidden', frame && frame.overflow);
    ok(frame && !/pz-hoy-hero-bg/.test(frame.hitUser || ''), 'B10 · sobre el @ manda la cabecera, no la capa difuminada', frame && frame.hitUser);
    ok(frame && !/pz-hoy-hero-bg/.test(frame.hitCap || ''), 'B11 · sobre el caption manda el caption, no la capa difuminada', frame && frame.hitCap);

    // --- captura del marco ya contenido ---
    await sleep(600);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot && shot.result && shot.result.data) {
      fs.writeFileSync(SHOT, Buffer.from(shot.result.data, 'base64'));
      ok(fs.statSync(SHOT).size > 10000, 'B12 · captura del detalle guardada (' + SHOT + ')');
    } else ok(false, 'B12 · captura del detalle guardada', 'sin data');
  } catch (e) {
    ok(false, 'B · corrida de página sin excepciones', e && e.message);
  } finally {
    try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

main().then(() => {
  console.log(`\n== test-lote-bordes-marco-ig: ${pass} ok · ${fail} MAL ==`);
  process.exit(fail ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
