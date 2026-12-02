// test-lote-recomendacion-unica.js — LOTE RECOMENDACION-UNICA v1463
// (pedido Valentino 30/11 23:53 + 23:56: la tarjeta que recomienda un
// posteo para impulsar mostraba siempre el ÚLTIMO posteo publicado y
// con su caption como texto. La recomendación sale de UNA sola fuente
// — elegirMejorPosteoSemana (GET /api/estrategia/mejor-posteo y la
// marca `recomendado` de /api/ads/billetera/elegibles) —; sin ganador
// NO se recomienda ninguno, y el texto de la tarjeta que recomienda es
// el MOTIVO con su dato real, nunca el caption; el posteo se
// identifica por su miniatura.)
//
// §A · estáticos sobre el árbol: el fallback al primer elegible murió;
// la fuente única del servidor sigue intacta; sellos del lote.
// §B · comportamiento en página (Chromium real sobre el boot local del
// árbol, CDP sin dependencias): pzBoostLoad con elegibles simulados —
// sin ganador no pre-selecciona; con ganador pre-selecciona ESE;
// ganador ya impulsado no cae al siguiente; la elección manual previa
// se conserva — y pzAdsHTML sin posteo muestra el estado honesto sin
// anunciar «POSTY RECOMIENDA». §C · la tarjeta del día de Hoy: ganador
// ⇒ etiqueta + motivo con dato real y sin caption; no ganador con
// botón ⇒ título = el día, sin caption; sin dato de alcance ⇒ motivo
// genérico honesto; programado sin botón ⇒ su título de siempre.
//
// Uso: node test-lote-recomendacion-unica.js — sale 0 si pasa.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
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
const idxEs = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

ok(!appJs.includes('primero ? pzBoostKey(primero)'), 'A1 · el fallback al primer elegible (el último publicado) no existe más');
ok(appJs.includes("s.selId = rec ? pzBoostKey(rec) : '';"), 'A2 · la pre-selección automática es solo el recomendado');
ok(appJs.includes('LOTE RECOMENDACION-UNICA'), 'A3 · marca del lote en app.js');
ok(srvJs.includes('elegirMejorPosteoSemana'), 'A4 · la fuente única sigue en el servidor');
ok(/elegibles[\s\S]{0,400}mejor/.test(srvJs) || srvJs.includes('mejor ? mejor.id : null') || srvJs.includes('mejorId'), 'A5 · elegibles marca recomendado desde el ganador de la fuente única');
ok(srvJs.includes("const BUILD_ID = '20261105-v1463';"), 'A6 · BUILD_ID v1463');
ok(appJs.includes("const PZ_BUILD = '20261105-v1463';"), 'A7 · PZ_BUILD v1463 (paridad)');
ok(idxEs.includes('app.js?v=1038'), 'A8 · ?v=1038 en el index que carga app.js (el EN es estático y no lo carga)');
const chunkAna = fs.readFileSync(path.join(ROOT, 'public', 'chunk-analisis.js'), 'utf8');
ok(!chunkAna.includes('elegibles[0] ? elegibles[0].post_id : 0'), 'A9 · chunk Estrategia: el defecto ya no cae a elegibles[0] (el último publicado)');
ok(chunkAna.includes('const defecto = tieneMejor ? d.mejor.post_id : 0;'), 'A10 · chunk Estrategia: sin ganador, la selección por defecto es 0 (ninguna)');
const recFn = chunkAna.slice(chunkAna.indexOf('function anaRecomendacionHTML'), chunkAna.indexOf('function anaRecAplicar'));
ok(!recFn.includes('anaCortarCaption'), 'A11 · la tarjeta de recomendación de la carta no muestra el caption del posteo');

// ================= §B/C · página real =================
const PORT = 34711;
const CDP = 9224;
const CHROME = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux64', 'chrome');

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-recunica-'));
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
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      ready = await evaluate(`typeof pzBoostLoad === 'function' && typeof pzHoyTiraDetalleHTML === 'function'`).catch(() => false);
      if (!ready) await sleep(500);
    }
    ok(ready, 'B1 · el bundle del árbol cargó y expone las funciones');
    if (!ready) return;

    // Router de API simulado: elegibles configurables por caso.
    await evaluate(`(() => {
      window.__ELIG = [];
      const router = (u) => {
        if (u.includes('/api/ads/billetera/elegibles')) return { ok: true, elegibles: window.__ELIG, ads_ready: true };
        if (u.includes('/api/ads/billetera')) return { ok: true, balance_cents: 0, currency: 'USD', montos_usd: [20, 50, 100], billing_provider: null };
        if (u.includes('/api/ads/boosts')) return { ok: true, boosts: [] };
        return { ok: true };
      };
      api.get = async (u) => router(u);
      api.req = async (m, u) => router(u);
      window.__caso = async (elig, prevSel) => {
        window.__ELIG = elig;
        pzBoostState = pzBoostNewState();
        try { pzBoostImpulsados.clear(); } catch (e) {}
        if (prevSel) pzBoostState.selId = prevSel;
        const s = await pzBoostLoad();
        return { selId: s.selId, selPost: s.selPost ? s.selPost.post_id : null };
      };
      return true;
    })()`);
    const post = (id, extra) => ({ post_id: id, ig_media_id: 'ig' + id, image_path: '/media/x' + id + '.jpg', media_type: 'image', caption: 'CAP ' + id, reach: 100, likes: 5, comments: 1, saves: 0, recomendado: false, ya_impulsado: false, ...extra });

    console.log('\n— B. Pre-selección de Ads —');
    let r = await evaluate(`window.__caso([__P1, __P2])`
      .replace('__P1', JSON.stringify(post(501)))
      .replace('__P2', JSON.stringify(post(502))));
    ok(r.selPost === null && r.selId === '', 'B2 · sin ganador NO se pre-selecciona ninguno (antes caía al 501, el último publicado)', JSON.stringify(r));

    r = await evaluate(`window.__caso([__P1, __P2])`
      .replace('__P1', JSON.stringify(post(501)))
      .replace('__P2', JSON.stringify(post(502, { recomendado: true }))));
    ok(r.selPost === 502, 'B3 · con ganador se pre-selecciona EL ganador (502), no el último publicado', JSON.stringify(r));

    r = await evaluate(`window.__caso([__P1, __P2])`
      .replace('__P1', JSON.stringify(post(501)))
      .replace('__P2', JSON.stringify(post(502, { recomendado: true, ya_impulsado: true }))));
    ok(r.selPost === null && r.selId === '', 'B4 · ganador ya impulsado ⇒ sin pre-selección (no cae al siguiente)', JSON.stringify(r));

    r = await evaluate(`window.__caso([__P1, __P2], 'p501')`
      .replace('__P1', JSON.stringify(post(501)))
      .replace('__P2', JSON.stringify(post(502))));
    ok(r.selPost === 501, 'B5 · la elección manual previa del cliente se conserva', JSON.stringify(r));

    const adsVacia = await evaluate(`(() => { pzBoostState = pzBoostNewState(); pzBoostState.selPost = null; pzBoostState.elegibles = []; return pzAdsHTML(); })()`);
    ok(adsVacia.includes('Todavía no hay un posteo con resultados reales para recomendar'), 'B6 · sin posteo, la tarjeta de Ads muestra el estado honesto');
    ok(!adsVacia.includes('pz-ads-kick">Posty recomienda'), 'B7 · sin posteo, el kicker NO anuncia la recomendación (copy COPY-IMPULSAR v1480)');

    console.log('\n— C. Tarjeta del día —');
    const diaHTML = (p, mejor) => evaluate(`(() => {
      PZ_HOY_MEJOR = ${JSON.stringify(mejor)};
      const d = { idx: 0, esHoy: true, esManana: false, esPasado: false, revelado: true, post: ${JSON.stringify(p)} };
      return pzHoyTiraDetalleHTML(d, { en: false });
    })()`);
    const pubPost = (id, caption) => ({ id, status: 'published', caption, image_path: '/media/dia' + id + '.jpg', ig_media_id: 'igm' + id, ig_permalink: 'https://www.instagram.com/p/XYZ' + id + '/', ig_state: 'live', published_at: '2026-11-30 22:00:00', scheduled_at: '2026-11-30T22:00:00.000Z', approval: 'auto', media_type: 'image' });

    let h = await diaHTML(pubPost(99, 'CAPTION QUE NO VA'), { post_id: 99, reach: 1200, likes: 10, comments: 1, saved: 5, shares: 2 });
    ok(h.includes('Posty recomienda impulsar este posteo'), 'C1 · ganador: el título es la etiqueta de recomendación (copy COPY-IMPULSAR v1480)');
    ok(h.includes('llegó a 1.200 personas') && h.includes('5 guardados') && h.includes('2 compartidos'), 'C2 · ganador: el texto es el motivo con su dato real (alcance + guardados + compartidos)', h.slice(0, 300));
    ok(!h.includes('CAPTION QUE NO VA'), 'C3 · ganador: el caption NO aparece como texto');
    ok(h.includes('Impulsar'), 'C4 · ganador: conserva su botón Impulsar');

    h = await diaHTML(pubPost(98, 'CAPTION DEL ULTIMO'), null);
    ok(!h.includes('CAPTION DEL ULTIMO'), 'C5 · no ganador con botón: el caption NO es el texto de la tarjeta');
    ok(h.includes('Lunes'), 'C6 · no ganador con botón: la tarjeta nombra el día (el posteo se identifica por su miniatura)');
    ok(h.includes('Impulsar'), 'C7 · no ganador: el botón Impulsar del posteo sigue (acción del posteo, no sugerencia)');

    h = await diaHTML(pubPost(97, 'OTRO CAPTION'), { post_id: 97, reach: 0, likes: 3, comments: 0, saved: 0, shares: 0 });
    ok(h.includes('Es el posteo que más se destacó esta semana.'), 'C8 · ganador sin dato de alcance: motivo genérico honesto, sin números inventados');

    const schedPost = { id: 96, status: 'scheduled', caption: 'CAPTION PROGRAMADO VISIBLE', image_path: '/media/dia96.jpg', ig_media_id: '', ig_permalink: '', ig_state: '', published_at: null, scheduled_at: '2026-12-01T22:00:00.000Z', approval: 'auto', media_type: 'image' };
    h = await diaHTML(schedPost, null);
    ok(h.includes('CAPTION PROGRAMADO VISIBLE'), 'C9 · programado sin botón: conserva su título de siempre (el cambio es solo de la tarjeta con Impulsar)');

    console.log('\n— D. Carta de Estrategia (chunk-analisis) —');
    const chunkReady = await evaluate(`new Promise((res) => {
      if (typeof anaBilleteraConstruirDatos === 'function') return res(true);
      const sc = document.createElement('script');
      sc.src = '/chunk-analisis.js';
      sc.onload = () => res(typeof anaBilleteraConstruirDatos === 'function');
      sc.onerror = () => res(false);
      document.head.appendChild(sc);
      setTimeout(() => res(typeof anaBilleteraConstruirDatos === 'function'), 4000);
    })`);
    ok(chunkReady, 'D1 · el chunk de Estrategia carga y expone su constructor');
    if (chunkReady) {
      const armar = (mejor, prefer) => evaluate(`(() => {
        const eleg = [{ post_id: 601, image_path: '/media/e601.jpg', caption: 'E601', reach: 50, likes: 2 }, { post_id: 602, image_path: '/media/e602.jpg', caption: 'E602', reach: 80, likes: 4 }];
        const f = { d: { ok: true, mejor: ${JSON.stringify(mejor)} }, bil: { ok: true, balance_cents: 0, currency: 'USD', montos_usd: [20, 50, 100] }, elig: { ok: true, elegibles: eleg }, hoy: null, feed: { ok: true, posts: eleg } };
        const datos = anaBilleteraConstruirDatos(f, null, ${prefer ? 'true' : 'undefined'});
        return { selId: datos.selId, selPost: datos.selPost ? datos.selPost.post_id : null };
      })()`);
      let rd = await armar(null, false);
      ok(rd.selId === 0 && rd.selPost === null, 'D2 · carta sin ganador: NO pre-selecciona (antes elegía el 601, el último publicado)', JSON.stringify(rd));
      rd = await armar({ post_id: 602, image_path: '/media/e602.jpg', caption: 'E602', reach: 80, likes: 4, comments: 0, saved: 0, shares: 0 }, false);
      ok(rd.selId === 602, 'D3 · carta con ganador: pre-selecciona EL ganador', JSON.stringify(rd));
      rd = await armar(null, true);
      ok(rd.selId === 0 && rd.selPost === null, 'D4 · ni con preferReciente: sin ganador no manda «el más reciente»', JSON.stringify(rd));
      const recHTML = await evaluate(`(() => {
        anaBilleteraDatos = { mejor: { post_id: 77, caption: 'CAPTION DE LA CARTA', image_path: '/media/m77.jpg', reach: 900, likes: 9, comments: 0, saved: 0, shares: 0 }, selId: 0, selPost: null, feed: [], elegibles: [] };
        return anaRecomendacionHTML();
      })()`);
      ok(recHTML.includes('Fue el posteo que más rindió esta semana') && recHTML.includes('alcance 900'), 'D5 · la tarjeta de la carta: texto = motivo con dato real');
      ok(!recHTML.includes('CAPTION DE LA CARTA'), 'D6 · la tarjeta de la carta: el caption NO es texto de la tarjeta');
      ok(recHTML.includes('/media/m77.jpg'), 'D7 · la tarjeta de la carta: el posteo se identifica por su miniatura');
    }

    ws.close();
  } finally {
    try { if (chrome) chrome.kill('SIGTERM'); } catch (e) {}
    try { srv.kill('SIGTERM'); } catch (e) {}
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
  }
}

main().then(() => {
  console.log(`\nTOTAL: ${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
}).catch((e) => { console.log('ERROR FATAL', e && e.message); process.exit(1); });
