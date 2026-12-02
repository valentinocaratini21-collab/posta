// test-lote-recomendacion-siempre.js — LOTE RECOMENDACION-SIEMPRE v1475
// (orden del dueño 1/12 14:07, con captura de la pantalla Ads de la
// casa ES: el panel «IMPULSAR UN POSTEO» mostraba «Todavía no hay un
// posteo con resultados reales para recomendar…» y su orden: «aca
// deberia aparecer siempre un posteo recomendado»).
//
// La regla fuerte v1406+v1463 NO se toca: elegirMejorPosteoSemana
// sigue exigiendo ≥1,5× el promedio de 30 días. Lo nuevo es el NIVEL
// DE RESPALDO de la fuente con nivel elegirRecomendacionSemana
// (server.js): sin ganador fuerte, el mejor posteo reciente por el
// mismo puntaje y la misma higiene de dato real, excluyendo el que ya
// está impulsado. SOLO lo consume la pantalla Ads (marca `recomendado`
// + `respaldo` del picker de elegibles). La push del martes y la carta
// de Estrategia siguen con piso fuerte (mejor-posteo no cambia).
//
// §A · estáticos: sellos, la función con nivel, la marca en
//      ads-billetera, las líneas honestas ES/EN en app.js, el censo de
//      funciones y la fuente fuerte intacta.
// §B · la función pura extraída del server.js del árbol: matriz de
//      casos (fuerte / respaldo / exclusión / ampliación a 30 días /
//      menos de 3 medidos / sin datos / inmaduro).
// §C · boot real + siembra (node:sqlite) + HTTP: cuenta «casa» sin
//      ganador fuerte con el mejor posteo IMPULSADO ⇒ elegibles marca
//      el segundo como recomendado+respaldo y mejor-posteo sigue null;
//      cuenta con ganador fuerte ⇒ recomendado sin respaldo y
//      mejor-posteo lo devuelve; cuenta vacía ⇒ nada, como hoy.
// §D · Chromium real: pzAdsHTML con los payloads REALES de elegibles
//      de §C — la tarjeta del respaldo dice su línea honesta con los
//      números reales (y no el estado vacío ni «tu mejor posteo de la
//      semana»); la del fuerte conserva su línea de siempre. Capturas
//      en qa-recomendacion-siempre/.
//
// Uso: node test-lote-recomendacion-siempre.js — sale 0 si pasa.
// Control: RS_TREE=<árbol base v1474> RS_BUILD=20261105-v1474
// RS_V=1048 node test-lote-recomendacion-siempre.js — los puntos del
// defecto caen en §B (la función no existe) y §C/§D (sin respaldo).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = process.env.RS_TREE ? path.resolve(process.env.RS_TREE) : __dirname;
const EXP_BUILD = process.env.RS_BUILD || '20261105-v1475';
const EXP_V = process.env.RS_V || '1049';
const EXP_STYLES = process.env.RS_STYLES || '20261474';
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + String(extra).slice(0, 300) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cnt = (s, sub) => s.split(sub).length - 1;

// ================= §A · estáticos =================
console.log('\n— A. Estáticos —');
const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const srvJs = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const bilJs = fs.readFileSync(path.join(ROOT, 'ads-billetera.js'), 'utf8');
const idxEs = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const idxEn = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const anaJs = fs.readFileSync(path.join(ROOT, 'public', 'chunk-analisis.js'), 'utf8');

ok(srvJs.includes(`const BUILD_ID = '${EXP_BUILD}';`), `A1 · BUILD_ID ${EXP_BUILD} en server.js`);
ok(appJs.includes(`const PZ_BUILD = '${EXP_BUILD}';`), `A2 · PZ_BUILD ${EXP_BUILD} en app.js (paridad)`);
ok(idxEs.includes(`app.js?v=${EXP_V}`), `A3 · index ES sirve app.js?v=${EXP_V}`);
ok(idxEs.includes(`styles.css?v=${EXP_STYLES}`) && idxEn.includes(`styles.css?v=${EXP_STYLES}`), `A4 · styles?v=${EXP_STYLES} en AMBOS index (el lote no toca styles.css)`);
{
  const fns = new Set();
  for (const m of appJs.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1840, 'A5 · censo de funciones de app.js: 1840/1840 (M78 · el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
ok(srvJs.includes('function elegirRecomendacionSemana(rows, ahoraMs, excluirIds)'), 'A6 · la fuente con nivel existe en server.js');
ok(srvJs.includes('elegirRecomendacionSemana(rows, Date.now(), impulsados)'), 'A7 · el picker de elegibles consume la fuente con nivel con el conjunto de impulsados');
ok(srvJs.includes("respaldo: recSemana.nivel === 'respaldo'"), 'A8 · el nivel respaldo viaja a elegiblesParaAds por opts');
ok(bilJs.includes('respaldo: !!(opts && opts.respaldo)'), 'A9 · ads-billetera marca respaldo solo en el recomendado');
ok(appJs.includes('respaldo: !!p.respaldo,'), 'A10 · pzBoostNormPost conserva la marca respaldo');
ok(appJs.includes('El que más rindió de tus posteos recientes') && appJs.includes('The best performer among your recent posts'), 'A11 · la línea honesta del respaldo existe en ES y EN');
ok(appJs.includes('Este fue tu mejor posteo de la semana') && appJs.includes('El mejor de tu semana'), 'A12 · las líneas del nivel fuerte quedan intactas');
// La fuente fuerte y sus superficies de piso fuerte, sin tocar:
ok(srvJs.includes('if (!(score(top) >= REC_DESTAQUE * prom)) return null;'), 'A13 · elegirMejorPosteoSemana conserva su corte de destaque');
{
  const ep = srvJs.slice(srvJs.indexOf("app.get('/api/estrategia/mejor-posteo'"), srvJs.indexOf("app.get('/api/ads/config'"));
  ok(ep.includes('elegirMejorPosteoSemana(filtrarPosteosVivos(rows, vivo))') && !ep.includes('elegirRecomendacionSemana'), 'A14 · /api/estrategia/mejor-posteo sigue SOLO con el nivel fuerte (carta e Inicio no cambian)');
  const push = srvJs.slice(srvJs.indexOf('async function mejorPosteoSemanaDe'), srvJs.indexOf("app.get('/api/estrategia/mejor-posteo'"));
  ok(push.includes('elegirMejorPosteoSemana(filtrarPosteosVivos(rows, vivo))') && !push.includes('elegirRecomendacionSemana'), 'A15 · mejorPosteoSemanaDe (push del martes) sigue SOLO con el nivel fuerte');
}
ok(anaJs.includes('const defecto = tieneMejor ? d.mejor.post_id : 0;'), 'A16 · Estrategia: la pre-selección sigue saliendo solo de mejor-posteo (sin respaldo)');

// ================= §B · función pura =================
console.log('\n— B. La función con nivel (extraída del árbol) —');
function cargarFunciones() {
  const desde = srvJs.indexOf('const REC_DESTAQUE = 1.5;');
  const hasta = srvJs.indexOf('// (LOTE PUSHES-SEMANALES');
  if (desde < 0 || hasta < 0 || hasta <= desde) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(srvJs.slice(desde, hasta) + '\nthis.__f = { elegirMejorPosteoSemana, elegirRecomendacionSemana: (typeof elegirRecomendacionSemana === "function" ? elegirRecomendacionSemana : null) };', ctx);
  return ctx.__f;
}
const F = cargarFunciones();
const AHORA = Date.now();
const iso = (dias) => new Date(AHORA - dias * 86400 * 1000).toISOString();
const R = (id, dias, reach, likes, saved, shares) => ({ id, published_at: iso(dias), reach, likes, comments: 1, saved, shares });
if (!F || !F.elegirRecomendacionSemana) {
  ok(false, 'B0 · elegirRecomendacionSemana extraíble del server.js del árbol', 'la función no existe en este árbol (el defecto)');
} else {
  const fuerte = F.elegirMejorPosteoSemana([R(1, 3, 1000, 200, 80, 50), R(2, 4, 100, 10, 2, 1), R(3, 12, 120, 12, 3, 2), R(4, 15, 90, 9, 2, 1)], AHORA);
  ok(fuerte && fuerte.id === 1, 'B1 · con destaque, el nivel fuerte elige al ganador de siempre');
  const recF = F.elegirRecomendacionSemana([R(1, 3, 1000, 200, 80, 50), R(2, 4, 100, 10, 2, 1), R(3, 12, 120, 12, 3, 2), R(4, 15, 90, 9, 2, 1)], AHORA);
  ok(recF.nivel === 'fuerte' && recF.posteo.id === 1, 'B2 · la fuente con nivel devuelve nivel fuerte y el mismo posteo');
  // Casa: 5 medidos parejos (promedio 118,4 · corte 177,6), el mayor (140) impulsado.
  const casa = [R(101, 3, 100, 20, 5, 3), R(102, 4, 90, 15, 4, 2), R(103, 5, 120, 25, 6, 4), R(104, 10, 110, 22, 5, 3), R(105, 6, 125, 28, 8, 7)];
  ok(F.elegirMejorPosteoSemana(casa, AHORA) === null, 'B3 · la cuenta de la casa NO tiene ganador fuerte (la regla de siempre)');
  const recCasa = F.elegirRecomendacionSemana(casa, AHORA, new Set([105]));
  ok(recCasa.nivel === 'respaldo' && recCasa.posteo.id === 103, 'B4 · respaldo: el mejor reciente SIN el impulsado (103, no 105)', JSON.stringify(recCasa.posteo && recCasa.posteo.id));
  const recSinExcl = F.elegirRecomendacionSemana(casa, AHORA, new Set());
  ok(recSinExcl.nivel === 'respaldo' && recSinExcl.posteo.id === 105, 'B5 · sin exclusión, el respaldo sería el de mayor puntaje (105): la exclusión es la que manda');
  ok(F.elegirRecomendacionSemana(casa, AHORA, new Set([101, 102, 103, 104, 105])).posteo === null, 'B6 · todo el conjunto impulsado ⇒ sin candidato (no se inventa)');
  const recPocos = F.elegirRecomendacionSemana([R(7, 5, 300, 40, 10, 5)], AHORA, new Set());
  ok(recPocos.nivel === 'respaldo' && recPocos.posteo.id === 7, 'B7 · con menos de 3 medidos hay respaldo igual (el piso de 3 es del promedio fuerte)');
  const recViejo = F.elegirRecomendacionSemana([R(8, 15, 300, 40, 10, 5), R(9, 20, 100, 10, 2, 1)], AHORA, new Set());
  ok(recViejo.nivel === 'respaldo' && recViejo.posteo.id === 8, 'B8 · sin candidato en 7 días, el respaldo amplía a los 30 días');
  ok(F.elegirRecomendacionSemana([R(10, 5, 0, 0, 0, 0)], AHORA, new Set()).posteo === null, 'B9 · posteo publicado SIN datos reales ⇒ sin candidato (el estado vacío queda para este caso)');
  ok(F.elegirRecomendacionSemana([R(11, 1, 500, 90, 20, 10)], AHORA, new Set()).posteo === null, 'B10 · posteo de menos de 48 h ⇒ todavía no es candidato');
  ok(F.elegirRecomendacionSemana([], AHORA, new Set()).posteo === null, 'B11 · cuenta sin posteos ⇒ sin candidato');
  const recFuerteExcl = F.elegirRecomendacionSemana([R(1, 3, 1000, 200, 80, 50), R(2, 4, 100, 10, 2, 1), R(3, 12, 120, 12, 3, 2), R(4, 15, 90, 9, 2, 1)], AHORA, new Set([1]));
  ok(recFuerteExcl.nivel === 'fuerte' && recFuerteExcl.posteo.id === 1, 'B12 · la exclusión es SOLO del respaldo: el nivel fuerte no cambia (como manda el alcance)');
}

// ================= §C · boot real + HTTP =================
console.log('\n— C. Boot real, siembra y endpoints —');
const PORT = 34777;
const SECRET = 'lote-recomendacion-siempre-secret';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-recsiempre-'));
function signSid(sid) { return sid + '.' + crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, ''); }
const cookieFor = (sid) => 'connect.sid=' + encodeURIComponent('s:' + signSid(sid));
async function api(sid, method, p) {
  const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { Cookie: cookieFor(sid), 'Content-Type': 'application/json' } });
  let j = null; try { j = await r.json(); } catch (e) {}
  return { status: r.status, json: j };
}
function mondayKeyNY(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (ty) => parts.find((p) => p.type === ty).value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return new Date(Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day')) - ((wd + 6) % 7))).toISOString().slice(0, 10);
}
let payloadA = null, payloadB = null;
async function parteC() {
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: path.join(tmpDir, 'media'), SESSION_SECRET: SECRET, NODE_PATH: '/home/hatch/workspace/posta/node_modules', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', FAL_KEY: '', SUPERVISION_HOOK_URL: '' };
  const srv = spawn('node', ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); up = r.ok; } catch (e) {} if (!up) await sleep(500); }
    ok(up, 'C0 · el servidor del árbol bootea', out.slice(-200));
    if (!up) return;
    const ver = await api('x', 'GET', '/api/version');
    ok(ver.json && ver.json.build === EXP_BUILD, `C1 · /api/version sirve ${EXP_BUILD}`, JSON.stringify(ver.json));
    // Siembra: 1 = casa (sin fuerte, el mejor impulsado) · 2 = con
    // ganador fuerte · 3 = vacía.
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const post = (id, uid, dias, caption) => db.prepare(`INSERT INTO posts (id, user_id, image_path, caption, status, published_at, ig_media_id, week_key, media_type) VALUES (?, ?, '/foto-equipo.jpg', ?, 'published', ?, ?, ?, 'image')`)
      .run(id, uid, caption, iso(dias), 'ig' + id, mondayKeyNY(new Date(Date.now() - dias * 86400 * 1000)));
    const met = (id, reach, likes, comments, saved, shares) => db.prepare(`INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)`).run(id, reach, likes, comments, saved, shares);
    const sesion = (uid) => {
      const sid = 'rs-sid-' + uid;
      db.prepare(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)`)
        .run(sid, JSON.stringify({ cookie: { originalMaxAge: 7 * 24 * 3600 * 1000, httpOnly: true, path: '/' }, userId: uid }), Date.now() + 7 * 24 * 3600 * 1000);
      return sid;
    };
    for (const uid of [1, 2, 3]) {
      db.prepare(`INSERT INTO users (id, email, password_hash) VALUES (?, ?, 'x')`).run(uid, 'rs' + uid + '@example.com');
      db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (?, 'America/New_York')`).run(uid);
    }
    post(101, 1, 3, 'casa reciente uno'); met(101, 100, 20, 2, 5, 3);
    post(102, 1, 4, 'casa reciente dos'); met(102, 90, 15, 1, 4, 2);
    post(103, 1, 5, 'casa el respaldo'); met(103, 120, 25, 3, 6, 4);
    post(104, 1, 10, 'casa diez dias'); met(104, 110, 22, 2, 5, 3);
    post(105, 1, 6, 'casa el impulsado'); met(105, 125, 28, 3, 8, 7);
    db.prepare(`INSERT INTO ad_boosts (user_id, post_id, ig_media_id, status) VALUES (1, 105, 'ig105', 'active')`).run();
    post(201, 2, 3, 'fuerte el ganador'); met(201, 1000, 200, 20, 80, 50);
    post(202, 2, 4, 'fuerte comun'); met(202, 100, 10, 1, 2, 1);
    post(203, 2, 12, 'fuerte doce'); met(203, 120, 12, 2, 3, 2);
    post(204, 2, 15, 'fuerte quince'); met(204, 90, 9, 1, 2, 1);
    const s1 = sesion(1), s2 = sesion(2), s3 = sesion(3);
    db.close();

    const sinAuth = await fetch(`http://127.0.0.1:${PORT}/api/ads/billetera/elegibles`);
    ok(sinAuth.status === 401, 'C2 · elegibles sin sesión → 401', String(sinAuth.status));

    const mjA = await api(s1, 'GET', '/api/estrategia/mejor-posteo');
    ok(mjA.json && mjA.json.ok && mjA.json.mejor === null, 'C3 · casa: mejor-posteo sigue NULL (el piso fuerte de carta/Inicio no se movió)', JSON.stringify(mjA.json && mjA.json.mejor));
    const elA = await api(s1, 'GET', '/api/ads/billetera/elegibles');
    payloadA = elA.json;
    const eA = (elA.json && elA.json.elegibles) || [];
    const e103 = eA.find((e) => e.post_id === 103);
    ok(!!e103 && e103.recomendado === true && e103.respaldo === true, 'C4 · casa: elegibles marca el 103 como recomendado DE RESPALDO', JSON.stringify(e103));
    ok(!eA.some((e) => e.post_id === 105), 'C5 · casa: el impulsado (105) no está entre los elegibles');
    ok(eA.filter((e) => e.recomendado).length === 1, 'C6 · casa: hay UN solo recomendado');
    const elA2 = await api(s1, 'GET', '/api/ads/billetera/elegibles?incluir_impulsados=1');
    const eA2 = (elA2.json && elA2.json.elegibles) || [];
    const e105 = eA2.find((e) => e.post_id === 105);
    ok(!!e105 && e105.ya_impulsado === true && !e105.recomendado, 'C7 · casa con incluir_impulsados: el 105 se ve como ya impulsado y NO es el recomendado', JSON.stringify(e105));
    ok(!!(eA2.find((e) => e.post_id === 103) || {}).respaldo, 'C8 · casa con incluir_impulsados: el recomendado sigue siendo el respaldo 103');

    const mjB = await api(s2, 'GET', '/api/estrategia/mejor-posteo');
    ok(mjB.json && mjB.json.mejor && mjB.json.mejor.post_id === 201, 'C9 · fuerte: mejor-posteo devuelve el ganador 201', JSON.stringify(mjB.json && mjB.json.mejor));
    const elB = await api(s2, 'GET', '/api/ads/billetera/elegibles');
    payloadB = elB.json;
    const e201 = ((elB.json && elB.json.elegibles) || []).find((e) => e.post_id === 201);
    ok(!!e201 && e201.recomendado === true && !e201.respaldo, 'C10 · fuerte: elegibles marca el 201 recomendado SIN respaldo', JSON.stringify(e201));

    const elC = await api(s3, 'GET', '/api/ads/billetera/elegibles');
    ok(elC.json && Array.isArray(elC.json.elegibles) && elC.json.elegibles.length === 0, 'C11 · cuenta vacía: elegibles vacío (el estado «Todavía no hay…» queda solo para ella)');
    const errLines = out.split('\n').filter((l) => /^(Error|TypeError|ReferenceError)|Uncaught/i.test(l.trim()));
    ok(errLines.length === 0, 'C12 · 0 errores en la salida del boot', errLines.slice(0, 3).join(' | '));
    return srv;
  } catch (e) {
    ok(false, 'C · boot/HTTP', e.message);
    try { srv.kill('SIGTERM'); } catch (err) {}
    return null;
  }
}

// ================= §D · Chromium: la tarjeta =================
const CDP = 9231;
const CHROME = path.join(os.homedir(), '.cache', 'ms-playwright', 'chromium-1248', 'chrome-linux64', 'chrome');
async function parteD() {
  console.log('\n— D. La tarjeta de Ads en Chromium —');
  if (!payloadA || !payloadB) { ok(false, 'D0 · hay payloads reales de §C para rendir'); return; }
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${CDP}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let targets = null;
    for (let i = 0; i < 40 && !targets; i++) { try { const r = await fetch(`http://127.0.0.1:${CDP}/json/list`); if (r.ok) targets = await r.json(); } catch (e) {} if (!targets) await sleep(250); }
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    let seq = 0; const pending = new Map();
    ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params = {}) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : null;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 1100, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) { ready = await evaluate(`typeof pzBoostLoad === 'function' && typeof pzAdsHTML === 'function'`).catch(() => false); if (!ready) await sleep(500); }
    ok(ready, 'D1 · el bundle del árbol cargó y expone las funciones de Ads');
    if (!ready) return;
    const qaDir = path.join(ROOT, 'qa-recomendacion-siempre');
    fs.mkdirSync(qaDir, { recursive: true });
    const rendir = async (payload, nombre) => {
      await evaluate(`(() => {
        const elig = ${JSON.stringify(payload)};
        elig.ads_ready = true;
        const router = (u) => {
          if (u.includes('/api/ads/billetera/elegibles')) return elig;
          if (u.includes('/api/ads/billetera')) return { ok: true, balance_cents: 2200, currency: 'USD', montos_usd: [20, 50, 100], billing_provider: null };
          if (u.includes('/api/ads/boosts')) return { ok: true, boosts: [] };
          return { ok: true };
        };
        api.get = async (u) => router(u);
        api.req = async (m, u) => router(u);
        return true;
      })()`);
      const html = await evaluate(`(async () => { pzBoostState = null; await pzBoostLoad(); const h = pzAdsHTML(); document.body.innerHTML = '<div style="max-width:400px;margin:0 auto;padding:12px">' + h + '</div>'; return h; })()`);
      await sleep(400);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot.result && shot.result.data) fs.writeFileSync(path.join(qaDir, nombre), Buffer.from(shot.result.data, 'base64'));
      return html;
    };
    const hA = await rendir(payloadA, 'ads-respaldo-casa.png');
    ok(hA.includes('Posty recomienda impulsar este posteo'), 'D2 · respaldo: la tarjeta anuncia «Posty recomienda impulsar este posteo» (copy COPY-IMPULSAR v1480)');
    ok(hA.includes('El que más rindió de tus posteos recientes') && hA.includes('120 de alcance'), 'D3 · respaldo: la línea honesta con los números reales del 103', hA.slice(0, 200));
    ok(!hA.includes('Todavía no hay un posteo'), 'D4 · respaldo: el estado vacío de la captura del dueño NO aparece');
    ok(!hA.includes('Este fue tu mejor posteo de la semana') && !hA.includes('El mejor de tu semana'), 'D5 · respaldo: ninguna línea del nivel fuerte se le atribuye');
    const lineaEN = await evaluate(`(() => { const p = (pzBoostState.elegibles || []).find((e) => e.recomendado); if (!p) return ''; ME = { lang: 'en' }; const t = pzAdsRecLinea(p); ME = null; return t; })()`);
    ok(lineaEN.includes('The best performer among your recent posts'), 'D6 · respaldo EN: «The best performer among your recent posts»', lineaEN);
    const hB = await rendir(payloadB, 'ads-fuerte.png');
    ok(hB.includes('Este fue tu mejor posteo de la semana') && hB.includes('1000 de alcance'), 'D7 · fuerte: la tarjeta conserva su línea de siempre con sus números', hB.slice(0, 200));
    ok(!hB.includes('El que más rindió de tus posteos recientes'), 'D8 · fuerte: la línea del respaldo NO aparece');
  } catch (e) {
    ok(false, 'D · Chromium', e.message);
  } finally {
    try { chrome.kill('SIGTERM'); } catch (e) {}
  }
}

(async () => {
  const srv = await parteC();
  await parteD();
  if (srv) { try { srv.kill('SIGTERM'); } catch (e) {} }
  await sleep(300);
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  console.log(`\ntest-lote-recomendacion-siempre: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('excepción', e); process.exit(1); });
