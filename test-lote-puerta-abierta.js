#!/usr/bin/env node
/* LOTE PUERTA-ABIERTA (decisión del dueño 30/11 ~11:52 + adenda
   ~11:59, chat Posty CM): cae el MODO LISTA del lanzamiento y la
   entrada de la prueba queda DIRECTA, sin onboarding.
   EL CAMBIO:
   - La puerta visual de lista (waitlist gate) queda DESMONTADA de
     server.js: la home pública vuelve a ser el website completo
     (ES y EN) y /lista-espera redirige a la home (las rutas de
     registro quedan vivas como registro durable).
   - modo-lista queda abierto por default de forma durable: solo un
     PUERTA_MODO=lista explícito lo reactivaría.
   - La copia viva de las landings (index ES corto, index EN largo y
     la plantilla ES de app.js) y del login invita a la PRUEBA
     gratis de 3 días; ningún texto promete lista ni fechas falsas.
   - ENTRADA DIRECTA: /prueba y /en/prueba piden solo @ + email +
     website; salieron la estrella, la pregunta del fundamento y el
     picker de idioma. En el servidor, la duda del fundamento
     (falta_pregunta) y la duda de idioma (falta_idioma_marca) ya NO
     detienen la generación de la entrada pública: la duda queda en
     el digest (duda_puerta) y el idioma cae a la página con fuente
     'unconfirmed'. falta_producto se mantiene como la parada
     honesta de la generación automática, pero el stream público
     sin evidencia sale por la línea-mano (done, semana en armado)
     y la ENTRADA se completa igual por guest/start: la fila
     invitada queda con 0 posteos y la semana aparece a medida
     que se carga.
   - La promesa al ya inscripto queda intacta: stampFounder (los
     primeros 50 pagos congelan precio fundador) y las tablas
     lista_espera/waitlist no se tocan.
   §A estáticos · §C boot real + API + stream · §D Chromium 390px.
   CUENTA DECLARADA de la corrida controlada: guest @puertaqa
   (device suite-puerta-device-1, email puerta-qa@test.local) en el
   boot efímero de esta suite — ninguna cuenta real se toca.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-puerta-abierta');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
const PRU = fs.readFileSync(path.join(ROOT, 'public', 'prueba.html'), 'utf8');
const PRUEN = fs.readFileSync(path.join(ROOT, 'public', 'en-prueba.html'), 'utf8');
const ML = fs.readFileSync(path.join(ROOT, 'modo-lista.js'), 'utf8');
const WL = fs.readFileSync(path.join(ROOT, 'waitlist.js'), 'utf8');
const cnt = (s, sub) => s.split(sub).length - 1;

console.log('\n— A. Estáticos: sellos, puerta caída, entrada directa, censos —');
ok(SRV.includes("const BUILD_ID = '20261105-v1444'"), 'A1 · BUILD de server.js en v1444 (re-estampado por monotonicidad sobre v1443)');
ok(APP.includes("const PZ_BUILD = '20261105-v1444'"), 'A2 · PZ_BUILD de app.js en v1444 (paridad)');
ok(IDX.includes('app.js?v=1024'), 'A3 · index ES sirve app.js?v=1024');
ok(cnt(SRV, 'app.use(waitlist.createWaitlistGate())') === 0 && SRV.includes('DESMONTADO'), 'A4 · el gate visual de lista está DESMONTADO de server.js');
ok(SRV.includes('waitlist.registerWaitlistRoutes(app, db)'), 'A5 · las rutas de la lista quedan registradas (registro durable + redirect)');
ok(WL.includes('function waitlistPhaseOf(d)') && WL.includes("return 'normal';"), 'A6 · waitlistPhaseOf devuelve siempre normal (la ventana no vuelve a disparar)');
ok(ML.includes("String(process.env.PUERTA_MODO || 'normal')") && ML.includes("=== 'lista'"), 'A7 · modo-lista: default abierto durable, solo PUERTA_MODO=lista explícito lo reactiva');
ok(SRV.includes('function stampFounder') && cnt(SRV, 'founder_price') >= 3 && SRV.includes('FOUNDERS_TOTAL'), 'A8 · la promesa fundador (stampFounder + founder_price) intacta');
ok(cnt(SRV, 'falta_pregunta: true') === 0 && cnt(SRV, 'duda_puerta') >= 2, 'A9 · falta_pregunta ya no se devuelve: la duda queda en el digest (duda_puerta, sync + stream)');
ok(cnt(SRV, 'falta_idioma_marca: true') === 0 && cnt(SRV, "post_lang_source = 'unconfirmed'") >= 1, 'A10 · falta_idioma_marca ya no se devuelve: el idioma cae a la página sin confirmar');
for (const [tag, P] of [['ES', PRU], ['EN', PRUEN]]) {
  ok(!P.includes('id="fStarWrap"') && !P.includes('id="fAskWrap"') && !P.includes('id="fLangWrap"') && !P.includes('id="fListaOk"'), `A11${tag} · prueba ${tag}: salieron los bloques de pregunta (estrella/duda/idioma) y la tarjeta de lista`);
  ok(!P.includes('MODO_LISTA') && !P.includes('need_star') && !P.includes('need_question') && !P.includes('need_lang') && P.includes("'sin_semana'"), `A12${tag} · prueba ${tag}: sin modo lista ni outcomes de pregunta; el camino sin evidencia es 'sin_semana'`);
  ok(!P.includes('February') && !P.includes('febrero'), `A13${tag} · prueba ${tag}: cero fechas de apertura falsas`);
}
ok(!IDX.includes('Sumate a la lista') && !IDX.includes('1° de febrero') && IDX.includes('Probá gratis') && IDX.includes('Quiero mi prueba gratis'), 'A14 · index ES: la acción es la prueba, sin lista ni febrero');
ok(!IDXEN.includes('February 1') && !IDXEN.includes('Join the waitlist') && IDXEN.includes('Try it free') && IDXEN.includes('I want my free trial'), 'A15 · index EN: la acción es la prueba, sin lista ni February');
ok(APP.includes("trialCta: 'Probá gratis'") && APP.includes("trialCta: 'Try it free'") && !APP.includes('Las pruebas abren el 1° de febrero') && !APP.includes('Trials open on February 1'), 'A16 · app.js: login ES/EN invita a la prueba; la plantilla ES sin lista ni febrero');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1829, 'A17 · censo de funciones de app.js: 1829 (M78 · el lote no agrega ni borra funciones)', 'conteo=' + fns.size);
}
ok(cnt(APP, 'flecha') === 14 && cnt(APP, 'pzCar') === 5 && cnt(APP, 'scroll-snap-type') === 3 && cnt(CSS, 'scroll-snap-type') === 12, 'A18 · frente CARRUSEL intacto (flecha 14 · pzCar 5 · snap 3 app.js / 12 styles.css)');
ok(cnt(APP, 'ritmo_dias') === 2 && cnt(SRV, 'ritmo_dias') === 6, 'A19 · frente RITMO intacto (ritmo_dias 2 en app.js · 6 en server.js)');
ok(cnt(APP, 'pzInicio') === 28, 'A20 · frente INICIO intacto (pzInicio 28 en app.js)');
ok(cnt(SRV, 'pausar-impulso') === 3 && cnt(SRV, 'creado_en_revision') === 4, 'A21 · frente ADS intacto en server.js (pausar-impulso 3 · creado_en_revision 4)');
ok(cnt(APP, 'hf-hoy-bar') === 1 && cnt(APP, 'hf-hoy-badge') === 0, 'A22 · frente MARCA-HOY intacto (hf-hoy-bar 1 · hf-hoy-badge 0 en app.js)');
ok(cnt(SRV, 'hora_posteo') === 8, 'A23 · frente HORA intacto (hora_posteo 8 en server.js, base v1443)');

// ---------- §C/D: boot real + API + stream + Chromium ----------
console.log('\n— C. Boot real: puerta abierta de punta a punta —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35893;
const WEBPORT = 35894;
const BASE = `http://127.0.0.1:${PORT}`;

(async () => {
  // Web ficticia que declara un tercer idioma (caso falta_idioma_marca).
  const fakeWeb = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html lang="de"><head><title>Test Betrieb</title></head><body>Willkommen bei uns.</body></html>');
  });
  await new Promise((r) => fakeWeb.listen(WEBPORT, '127.0.0.1', r));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-puerta-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM };
  delete env.PUERTA_MODO;
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  child.stdout.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} try { fakeWeb.close(); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    if (!up) throw new Error('sin boot: ' + srvLog.slice(-400));
    const ver = await (await fetch(`${BASE}/api/version`)).json();
    ok(ver.build === '20261105-v1444', 'C1 · /api/version sirve v1444', JSON.stringify(ver));

    const modo = await (await fetch(`${BASE}/api/puerta/modo?lang=es`)).json();
    ok(modo && modo.modo === 'normal', 'C2 · /api/puerta/modo responde normal (sin PUERTA_MODO en el entorno)', JSON.stringify(modo));

    const home = await (await fetch(`${BASE}/`)).text();
    ok(home.includes('Probá gratis') && home.includes('Quiero mi prueba gratis') && !home.includes('Posty abre el 1° de febrero') && !home.includes('Mañana se abre') && !home.includes('Sumate a la lista'), 'C3 · la home ES servida es el website completo con CTA de prueba (sin bloque-puerta)');
    const homeEn = await (await fetch(`${BASE}/en`)).text();
    ok(homeEn.includes('Try it free') && !homeEn.includes('Join the waitlist') && !homeEn.includes('Posty opens on February 1') && !homeEn.includes('Opens tomorrow'), 'C4 · la home EN servida es el website completo con CTA de prueba (sin bloque-puerta)');

    const redir = await fetch(`${BASE}/lista-espera`, { redirect: 'manual' });
    ok(redir.status === 302 && (redir.headers.get('location') || '') === '/', 'C5 · /lista-espera redirige a la home (302 → /)', redir.status + ' ' + redir.headers.get('location'));
    const redirEn = await fetch(`${BASE}/en/lista-espera`, { redirect: 'manual' });
    ok(redirEn.status === 302 && ['/en', '/en/'].includes(redirEn.headers.get('location') || ''), 'C6 · /en/lista-espera redirige a /en', redirEn.status + ' ' + redirEn.headers.get('location'));

    const pru = await (await fetch(`${BASE}/prueba`)).text();
    ok(pru.includes('id="fIg"') && pru.includes('id="fEmail"') && !pru.includes('id="fStarWrap"') && !pru.includes('id="fAskWrap"') && !pru.includes('id="fLangWrap"'), 'C7 · /prueba servida: solo los datos de entrada, sin bloques de pregunta');

    async function req(method, p, body) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    // El registro de la lista sigue vivo como registro (no como puerta).
    const wl = await req('POST', '/api/waitlist', { email: 'registro-vivo@test.local', lang: 'es' });
    ok(wl.status === 200 && wl.json && wl.json.ok === true, 'C8 · POST /api/waitlist sigue registrando (la lista vive como registro, no como puerta)', wl.status + ' ' + wl.text.slice(0, 120));

    // EL STREAM SIN EVIDENCIA (el flujo real del front: primero se
    // arma, después guest/start): sin productos ni rubro, el stream
    // NO pregunta nada — sale por la línea-mano y termina en done.
    async function stream(fields) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 240000);
      try {
        const r = await fetch(`${BASE}/api/trial/generate-stream`, { method: 'POST', body: fd, signal: ctl.signal });
        return await r.text();
      } finally { clearTimeout(to); }
    }
    const s1 = await stream({ business: 'Puerta QA', ig: 'puertaqa', category: 'otro', country: 'AR', tone: 'vos', lang: 'es', producto_mix: 'todo' });
    ok(s1.includes('event: done') && !s1.includes('falta_pregunta') && !s1.includes('falta_idioma_marca'), 'C9 · stream sin evidencia: termina en done (línea-mano) SIN detenerse en pregunta ni idioma', s1.slice(-260));
    const s2 = await stream({ business: 'Puerta QA', ig: 'puertaqa', category: 'otro', country: 'AR', tone: 'vos', lang: 'es', producto_mix: 'todo', web: `http://127.0.0.1:${WEBPORT}/` });
    ok(!s2.includes('falta_idioma_marca') && !s2.includes('falta_pregunta') && (s2.includes('event: done') || s2.includes('cached')), 'C10 · stream con web en tercer idioma (de): NO detiene por idioma ni por duda', s2.slice(-260));

    // LA ENTRADA PÚBLICA COMPLETA: guest/start sin puerta del
    // operador, con la caché del stream ya armada (como el front).
    const gs = await req('POST', '/api/guest/start', { ig: 'puertaqa', email: 'puerta-qa@test.local', domain: '', sin_web: 1, device: 'suite-puerta-device-1', lang: 'es', tz: 'America/Argentina/Buenos_Aires' });
    ok((gs.status === 200 || gs.status === 202) && gs.json && !gs.json.modo_lista && (gs.json.ok === true || gs.json.week_pending === true || gs.json.session === true), 'C11 · guest/start público entra SIN modo lista (la puerta del operador cayó): sesión abierta, semana en armado', gs.status + ' ' + gs.text.slice(0, 160));
    {
      const db = new DatabaseSync(dbPath);
      const g = db.prepare('SELECT id FROM users WHERE is_guest = 1').get();
      ok(!!g, 'C12 · la fila invitada de la corrida quedó creada (@puertaqa, declarada; la semana se completa por la línea-mano)');
      let enLista = -1;
      try { enLista = Number(db.prepare('SELECT COUNT(*) c FROM lista_espera WHERE email = ?').get('puerta-qa@test.local').c); } catch (e) {}
      ok(enLista === 0, 'C13 · la entrada NO anotó al negocio en lista_espera (entró a la prueba, no a la lista)', 'lista_espera=' + enLista);
      db.close();
    }

    console.log('\n— D. Chromium 390px: la entrada sin preguntas, a ojo —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      const cand = path.join(basePw, dir, 'chrome-linux', 'chrome');
      if (fs.existsSync(cand)) { exe = cand; break; }
      const cand2 = path.join(basePw, dir, 'chrome-linux64', 'chrome');
      if (fs.existsSync(cand2)) { exe = cand2; break; }
    }
    const browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${BASE}/prueba`, { waitUntil: 'networkidle', timeout: 60000 });
    const d1 = await page.evaluate(() => ({
      ig: !!document.getElementById('fIg'), web: !!document.getElementById('fWeb'), email: !!document.getElementById('fEmail'),
      star: !!document.getElementById('fStar'), ask: !!document.getElementById('fAskWrap'), lang: !!document.getElementById('fLangWrap'),
      btn: (document.getElementById('btnGo') || {}).textContent || '',
    }));
    ok(d1.ig && d1.web && d1.email && !d1.star && !d1.ask && !d1.lang && d1.btn.includes('Ver mi semana planeada'), 'D1 · /prueba en 390px: solo @ + web + email; ningún campo de pregunta existe en el DOM', JSON.stringify(d1));
    await page.screenshot({ path: path.join(QA, 'd1-prueba-es.png') });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 60000 });
    const d2 = await page.evaluate(() => document.body.innerText.slice(0, 4000));
    ok(d2.includes('Probá gratis') && !d2.includes('Posty abre el 1° de febrero') && !d2.includes('Mañana se abre'), 'D2 · la home ES en 390px muestra el website (CTA de prueba visible, sin bloque-puerta)');
    await page.screenshot({ path: path.join(QA, 'd2-home-es.png') });
    await page.goto(`${BASE}/en`, { waitUntil: 'networkidle', timeout: 60000 });
    const d3 = await page.evaluate(() => document.body.innerText.slice(0, 4000));
    ok(d3.includes('Try it free') && !d3.includes('Join the waitlist'), 'D3 · la home EN en 390px muestra el website (CTA de prueba visible, sin lista)');
    await page.screenshot({ path: path.join(QA, 'd3-home-en.png') });
    await browser.close();
  } catch (e) {
    fail++; console.log('  MAL · excepción:', e && e.message);
    console.log(srvLog.slice(-600));
  } finally {
    await kill();
  }
  console.log(`\nRESULTADO PUERTA-ABIERTA: ${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
})();
