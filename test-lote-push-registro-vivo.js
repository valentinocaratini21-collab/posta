#!/usr/bin/env node
// LOTE PUSH-REGISTRO-VIVO v1500 — el arreglo del callejón de registro
// de push diagnosticado el 2026-12-02 (continuación de la emergencia
// del dueño: «no me están llegando ninguna push… importantísimo»).
//
// EL CALLEJÓN (base v1497): la marca local pz-native-token se escribe
// tras un POST ok a /api/push/subscribe y NADA la invalida cuando la
// fila desaparece del servidor (purga admin, o un 410/BadDeviceToken
// que push.js borra al enviar). El estado de Ajustes se calculaba de
// esa marca (permiso + marca = «✓ Notificaciones activadas en tu
// celu.») sin consultar al servidor — aunque la MISMA respuesta de
// notify-prefs ya trae has_native_push_sub — y el botón «Registrar
// este teléfono» solo existe en estado unregistered, que exige marca
// AUSENTE: con la marca presente no hay botón en ninguna parte. Al
// volver a primer plano no corría ningún re-registro (solo el flush
// del pendiente), y el throttle de pzPushRefreshOnOpen estampaba
// ANTES del chequeo de permiso: un sin_permiso por carrera con el
// arranque consumía la ventana de 60 s.
//
// EL ARREGLO (3 piezas, sin ampliar alcance):
// 1 · ESTADO DESDE EL SERVIDOR: en loadNotifyPrefs (chunk-ajustes),
//     con permiso concedido manda r.has_native_push_sub: permiso sin
//     fila → unregistered → se rinde #ajPushOff con «Registrar este
//     teléfono» y el handler actúa sobre ese estado renderizado
//     (dsEff). La fila del menú (paintNotifRow) comparte el criterio.
//     Solo nativo: en web sigue el estado del dispositivo.
// 2 · RE-REGISTRO AL VOLVER: el listener visibilitychange de
//     pzNativeBoot, además del flush, llama pzPushRefreshOnOpen()
//     con permiso concedido (su throttle lo regula); y la estampa
//     PZ_PUSH_REFRESH_AT se mueve DESPUÉS del chequeo de permiso.
// 3 · INVALIDACIÓN: derivado «sin fila» → se borra pz-native-token.
//
// Control: PUSH_REG_CONTROL=1 PUSH_REG_TREE=<árbol base v1497> →
// reproduce el callejón entero en Chromium real: marca presente +
// fila purgada ⇒ la base pinta «Activadas» sin botón, la reanudación
// no crea fila y el sin_permiso se come la ventana del throttle.
// Uso: node test-lote-push-registro-vivo.js  (puerto: PUSH_REG_PORT, def. 36011)
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.PUSH_REG_CONTROL === '1';
const PORT = Number(process.env.PUSH_REG_PORT || 36011);
const TREE = process.env.PUSH_REG_TREE ? path.resolve(process.env.PUSH_REG_TREE) : __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');
const MARK = '1'.repeat(64);   // marca local «vieja» (pz-native-token) sin fila detrás
const TOK_NEW = '2'.repeat(64); // token que el plugin entrega al registrar por el botón
const TOK_B = '3'.repeat(64);   // fila sembrada del escenario B
const TOK_D = '4'.repeat(64);   // token del escenario D (registro al boot)
const TOK_F = '5'.repeat(64);   // token del escenario F (throttle)

// ---------------------------------------------------------------- A · estática
function span(src, startNeedle, fname) {
  const i = src.indexOf(startNeedle);
  assert(i >= 0, fname + ': arranque no encontrado');
  const j = src.indexOf('\n}\n', i);
  assert(j >= 0, fname + ': cierre no encontrado');
  return src.slice(i, j + 3);
}
function parteA() {
  console.log('— A · fuentes —');
  const srvJs = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
  const ajJs = fs.readFileSync(path.join(TREE, 'public', 'chunk-ajustes.js'), 'utf8');
  const idxEs = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');
  const refresh = span(appJs, 'async function pzPushRefreshOnOpen()', 'pzPushRefreshOnOpen');
  const boot = span(appJs, 'async function pzNativeBoot()', 'pzNativeBoot');
  const vis = boot.slice(boot.indexOf("addEventListener('visibilitychange'"));
  const lnp = span(ajJs, 'const loadNotifyPrefs', 'loadNotifyPrefs');

  if (!CONTROL) {
    ok('A1 · BUILD_ID v1500 en server.js', srvJs.includes("const BUILD_ID = '20261105-v1500';"));
    ok('A2 · PZ_BUILD v1500 en app.js (paridad)', appJs.includes("const PZ_BUILD = '20261105-v1500';"));
    ok('A3 · app.js?v=1070 en el index ES', idxEs.includes('app.js?v=1070'));
    ok('A4 · pzPushRefreshOnOpen: el chequeo de permiso va ANTES de estampar el freno',
      refresh.indexOf("pzNativePermState() !== 'granted'") >= 0
      && refresh.indexOf("pzNativePermState() !== 'granted'") < refresh.indexOf('PZ_PUSH_REFRESH_AT = now;'),
      refresh.slice(0, 400));
    ok('A5 · visibilitychange: además del flush, re-registro con permiso concedido',
      vis.includes('pzNativeFlushPendiente()') && vis.includes('pzPushRefreshOnOpen()')
      && vis.includes("pzNativePermState() === 'granted'"), vis.slice(0, 300));
    ok('A6 · loadNotifyPrefs deriva el estado del servidor (dsEff con has_native_push_sub)',
      lnp.includes('let dsEff = ds0;') && lnp.includes('if (ajPushNativeOn(r))')
      && lnp.includes("dsEff = { kind: 'unregistered', native: true };")
      && lnp.includes("dsEff = { kind: 'on', native: true };"), '');
    ok('A7 · invalidación: derivado sin fila ⇒ se borra la marca local',
      lnp.includes("localStorage.removeItem('pz-native-token')"));
    ok('A8 · la fila del menú y el bloque pintan el estado efectivo (paintNotifRow(dsEff))',
      lnp.includes('paintNotifRow(dsEff);') && lnp.includes("if (dsEff && dsEff.kind === 'unregistered')"));
    ok('A9 · el botón actúa sobre el estado renderizado (dsB = dsEff || ajDevState())',
      lnp.includes('const dsB = dsEff || ajDevState();'));
    ok('A10 · el servidor no se tocó: notify-prefs sigue trayendo has_native_push_sub',
      srvJs.includes('has_native_push_sub: nativeSubs > 0'));
  } else {
    ok('A1c · control: BUILD_ID v1497 en la base', srvJs.includes("const BUILD_ID = '20261105-v1497';"));
    ok('A2c · control: la base estampa el freno ANTES del chequeo de permiso',
      refresh.indexOf('PZ_PUSH_REFRESH_AT = now;') >= 0
      && refresh.indexOf('PZ_PUSH_REFRESH_AT = now;') < refresh.indexOf("pzNativePermState() !== 'granted'"));
    ok('A3c · control: visibilitychange solo reintenta el pendiente (sin re-registro)',
      vis.includes('pzNativeFlushPendiente()') && !vis.includes('pzPushRefreshOnOpen()'));
    ok('A4c · control: el estado sale de la marca local (nativeOn = ds0.kind === \'on\')',
      lnp.includes("const nativeOn = ds0 ? (ds0.kind === 'on') : ajPushNativeOn(r);")
      && !lnp.includes('dsEff'));
    ok('A5c · control: nada invalida la marca en loadNotifyPrefs',
      !lnp.includes("localStorage.removeItem('pz-native-token')"));
  }
}

// ------------------------------------------------------------- B · boot + semilla
function seedDir(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    try { db.exec("ALTER TABLE push_subscriptions ADD COLUMN transport TEXT NOT NULL DEFAULT 'webpush'"); } catch (e) {}
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id) => db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, business_country) VALUES (?, ?, ?, 'posty', 'trial', 'es', 1, 'AR')").run(id, 'reg' + id + '@t.dev', hash);
    [910, 911, 912, 913, 914].forEach(ins);
    db.prepare("INSERT INTO push_subscriptions (user_id, endpoint, keys_json, transport) VALUES (?, ?, '{}', 'apns')").run(911, ${JSON.stringify(TOK_B)});
    console.log('seed ok');
  `;
  fs.mkdirSync(dataDir, { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function parteBC() {
  console.log('— B/C · boot real + Chromium: el callejón y su arreglo, escenario por escenario —');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-reg-'));
  seedDir(dataDir);
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const serverPid = child.pid;
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  const j = async (url, opts) => { const r = await fetch(base + url, opts); const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, body: b, headers: r.headers }; };

  const login = async (uid) => {
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'reg' + uid + '@t.dev', password: 'clave-prueba-1' }) });
    const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
    const pairs = sc.map((c) => String(c).split(';')[0]).filter(Boolean);
    return { status: r.status, cookie: pairs.join('; '), pairs };
  };
  const nativeOn = async (cookie) => {
    const r = await j('/api/settings/notify-prefs', { headers: { Cookie: cookie } });
    return r.body && r.body.has_native_push_sub === true;
  };
  const waitNative = async (cookie, want, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if ((await nativeOn(cookie)) === want) return true; await sleep(500); }
    return (await nativeOn(cookie)) === want;
  };

  let browser = null;
  try {
    let ver = null;
    for (let i = 0; i < 200 && !ver; i++) {
      try { const r = await j('/api/version'); if (r.status === 200 && r.body) ver = r.body; } catch (e) {}
      if (!ver) await sleep(400);
    }
    ok('B1 · el servidor levanta y /api/version responde', !!ver, log.slice(-300));
    if (!ver) return;
    ok('B2 · BUILD servido = ' + (CONTROL ? 'v1497 (base)' : 'v1500'), ver.build === (CONTROL ? '20261105-v1497' : '20261105-v1500'), ver.build);

    let pw = null;
    for (const cand of ['/tmp/pw-boot/node_modules/playwright-core',
      path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core')]) {
      try { pw = require(cand); break; } catch (e) { /* siguiente */ }
    }
    ok('C0 · playwright-core disponible', !!pw);
    if (!pw) return;
    let exe = '';
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      if (!dir.startsWith('chromium')) continue;
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = path.join(basePw, dir, sub);
        if (fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
    browser = await pw.chromium.launch({ executablePath: exe || undefined, args: ['--no-sandbox'] });

    const mkPage = async (uid, cfg) => {
      const li = await login(uid);
      assert(li.status === 200 && li.pairs.length, 'login ' + uid + ' → ' + li.status);
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addCookies(li.pairs.map((pr) => {
        const k = pr.indexOf('=');
        return { name: pr.slice(0, k), value: pr.slice(k + 1), url: base + '/' };
      }));
      const page = await ctx.newPage();
      await page.addInitScript((c) => {
        const listeners = {};
        window.__pn = { calls: { register: 0 }, listeners };
        window.__PN_HOLD = !!c.hold;
        window.__PN_TOKEN = c.token;
        const PN = {
          addListener: (name, cb) => { (listeners[name] = listeners[name] || []).push(cb); return Promise.resolve({ remove: () => {} }); },
          checkPermissions: async () => ({ receive: 'granted' }),
          requestPermissions: async () => ({ receive: 'granted' }),
          register: async () => {
            window.__pn.calls.register++;
            if (!window.__PN_HOLD) {
              const tok = window.__PN_TOKEN;
              setTimeout(() => { (listeners.registration || []).forEach((cb) => { try { cb({ value: tok }); } catch (e) {} }); }, 30);
            }
          },
        };
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { PushNotifications: PN } };
      }, cfg);
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__pzNativeWired === true && typeof pzPushRefreshOnOpen === 'function', null, { timeout: 30000 });
      return { ctx, page, cookie: li.cookie };
    };
    const disp = async (page, sel) => page.evaluate((s) => {
      const el = document.querySelector(s);
      return el ? getComputedStyle(el).display : 'missing';
    }, sel);
    const openNotif = async (page) => {
      const resp = page.waitForResponse((r) => r.url().includes('/api/settings/notify-prefs'), { timeout: 30000 });
      await page.goto(base + '/#/app/ajustes?notif=1');
      await resp;
      await sleep(600);
    };

    // ---- Escenario A · permiso + marca presente + servidor SIN fila
    {
      const { ctx, page } = await mkPage(910, { token: TOK_NEW, hold: true });
      await page.evaluate((m) => { localStorage.setItem('pz-native-token', m); }, MARK);
      await openNotif(page);
      const st = await page.evaluate(() => ({
        off: getComputedStyle(document.querySelector('#ajPushOff')).display,
        on: getComputedStyle(document.querySelector('#ajPushOn')).display,
        btn: (document.querySelector('#btnPushEnable') || {}).textContent || '',
        chip: (document.querySelector('#rsNotifChip') || {}).textContent || '',
        mark: localStorage.getItem('pz-native-token'),
      }));
      if (!CONTROL) {
        ok('C-A1 · (a) sin fila en el servidor: se rinde el bloque del botón (#ajPushOff) y #ajPushOn queda oculto',
          st.off !== 'none' && st.on === 'none', st);
        ok('C-A2 · (a) el botón dice «Registrar este teléfono»', st.btn.includes('Registrar este teléfono'), st.btn);
        ok('C-A3 · (a) la fila del menú pinta «Sin registrar» (mismo criterio que el bloque)', st.chip.includes('Sin registrar'), st.chip);
        ok('C-A4 · (e) la marca local quedó invalidada al derivar «sin fila»', st.mark === null, st.mark);
      } else {
        ok('C-A1c · control: la base pinta «activadas» (#ajPushOn) con la marca, sin fila detrás',
          st.on !== 'none' && st.off === 'none', st);
        ok('C-A2c · control: la fila del menú dice «Activadas» y no hay botón a la vista',
          st.chip.includes('Activadas'), st.chip);
        ok('C-A3c · control: la marca sigue intacta (nada la invalida)', st.mark === MARK, st.mark);
      }
      await ctx.close();
    }

    // ---- Escenario B · permiso + servidor CON fila → «on» como hoy
    {
      const { ctx, page } = await mkPage(911, { token: TOK_NEW, hold: true });
      await page.evaluate((m) => { localStorage.setItem('pz-native-token', m); }, TOK_B);
      await openNotif(page);
      const st = await page.evaluate(() => ({
        off: getComputedStyle(document.querySelector('#ajPushOff')).display,
        on: getComputedStyle(document.querySelector('#ajPushOn')).display,
        chip: (document.querySelector('#rsNotifChip') || {}).textContent || '',
      }));
      ok('C-B1 · (b) con fila en el servidor: estado «on» como hoy (#ajPushOn visible, chip «Activadas»)',
        st.on !== 'none' && st.off === 'none' && st.chip.includes('Activadas'), st);
      await ctx.close();
    }

    // ---- Escenario C · el botón en unregistered registra y crea la fila
    {
      const { ctx, page, cookie } = await mkPage(912, { token: TOK_NEW, hold: true });
      await page.evaluate((m) => { localStorage.setItem('pz-native-token', m); }, MARK);
      await openNotif(page);
      if (!CONTROL) {
        await page.evaluate(() => { window.__PN_HOLD = false; });
        // Click por DOM: el botón lleva animación continua y el click
        // «estable» de Playwright nunca se asienta; la visibilidad ya
        // quedó afirmada en C-A1/C-A2 (display + texto renderizados).
        await page.evaluate(() => { document.querySelector('#btnPushEnable').click(); });
        let onVisible = false;
        try {
          await page.waitForFunction(() => {
            const el = document.querySelector('#ajPushOn');
            return el && getComputedStyle(el).display !== 'none';
          }, null, { timeout: 20000 });
          onVisible = true;
        } catch (e) {}
        ok('C-C1 · (c) tocar «Registrar este teléfono» corre pzNativeSubscribe y la pantalla pasa a «on»', onVisible);
        ok('C-C2 · (c) la fila quedó creada en el servidor (has_native_push_sub)', await waitNative(cookie, true, 10000));
      } else {
        const vis = await disp(page, '#btnPushEnable');
        ok('C-C1c · control: el botón existe en el DOM pero su bloque está oculto — no hay forma de registrar (el callejón)',
          vis === 'none' || await page.evaluate(() => {
            const b = document.querySelector('#ajPushOff');
            return !b || getComputedStyle(b).display === 'none';
          }), vis);
        ok('C-C2c · control: el servidor sigue sin fila para el usuario', (await nativeOn(cookie)) === false);
      }
      await ctx.close();
    }

    // ---- Escenario D · purga + volver a primer plano ⇒ la fila se repone sola
    {
      const { ctx, page, cookie } = await mkPage(913, { token: TOK_D, hold: false });
      ok('C-D0 · el registro al boot creó la fila (precondición)', await waitNative(cookie, true, 20000));
      // Precondición del callejón: SIN token pendiente vivo. Al boot
      // hay dos register() en carrera (el de pzNativeBoot y el del
      // refresco) y el POST de uno puede quedar pendiente por un 401
      // de arranque; ese pendiente SÍ se reintenta al volver en
      // ambos árboles y taparía la diferencia. Se drena acá: el caso
      // del dueño es token entregado y confirmado, fila caída después.
      const drenado = await page.evaluate(async () => {
        const t0 = Date.now();
        while (Date.now() - t0 < 15000) {
          let pend = null;
          try { pend = pzNativePendGet(); } catch (e) {}
          if (!pend) return true;
          try { PZ_NATIVE_FLUSH_AT = 0; } catch (e) {}
          try { await pzNativeFlushPendiente(); } catch (e) {}
          await new Promise((r) => setTimeout(r, 400));
        }
        return false;
      });
      ok('C-D0b · sin token pendiente vivo antes de la purga (el callejón puro)', drenado);
      // Aquietar la página: el render de Inicio puede disparar un
      // refreshSession tardío (su pzPushRefreshOnOpen registraría en
      // AMBOS árboles y taparía la diferencia). Se espera a que las
      // llamadas a register() queden estables y se envuelve register
      // con una sonda de pila: si tras la purga algo registra, la
      // pila dice quién fue.
      const quieto = await page.evaluate(async () => {
        try {
          const PN = window.Capacitor.Plugins.PushNotifications;
          const orig = PN.register.bind(PN);
          window.__regStacks = [];
          PN.register = async (...a) => { try { window.__regStacks.push(String(new Error().stack || '').slice(0, 1600)); } catch (e) {} return orig(...a); };
        } catch (e) {}
        let prev = -1;
        const t0 = Date.now();
        while (Date.now() - t0 < 20000) {
          const n = window.__pn.calls.register;
          if (n === prev) return true;
          prev = n;
          await new Promise((r) => setTimeout(r, 1500));
        }
        return false;
      });
      ok('C-D0c · la página quedó quieta (sin register() tardíos en vuelo)', quieto);
      const purge = await j('/api/admin/push/purge?token=test-admin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 913, transport: 'apns' }),
      });
      ok('C-D1 · la purga admin borra la fila APNs (deleted.apns = 1)',
        purge.status === 200 && purge.body && purge.body.deleted && purge.body.deleted.apns === 1, purge.body);
      ok('C-D2 · tras la purga el servidor queda sin fila', (await nativeOn(cookie)) === false);
      // Aislar el listener DEL LOTE: la base trae OTRO camino a
      // pzPushRefreshOnOpen al volver — el listener del corte de
      // prueba (PLAN-ÚNICO-PAYWALL) llama refreshSession(true) en
      // cada vuelta y refreshSession termina en el refresco. Ese
      // camino existe en AMBOS árboles (es de v1491, no de este
      // lote) y en el teléfono real del dueño NO repuso la fila
      // (salud 14:08: apns 0 tras abrir la app). Acá se lo retiene
      // en los dos modos para medir solo el listener de push: la
      // diferencia base↔release queda atribuida a la pieza 2.
      await page.evaluate(() => {
        try { window.refreshSession = async () => {}; } catch (e) {}
        try { PZ_PUSH_REFRESH_AT = 0; } catch (e) {} // la ventana de 60 s ya pasó (simulado)
        document.dispatchEvent(new Event('visibilitychange'));
      });
      if (!CONTROL) {
        const backD = await waitNative(cookie, true, 20000);
        const stacksD = await page.evaluate(() => window.__regStacks || []).catch(() => []);
        ok('C-D3 · (d) al volver a primer plano el refresh repone la fila sin reiniciar la app',
          backD, backD ? undefined : stacksD);
      } else {
        await sleep(4000);
        const stacksD = await page.evaluate(() => window.__regStacks || []).catch(() => []);
        ok('C-D3c · control: la reanudación NO crea fila en la base (solo reintentaba el pendiente)',
          (await nativeOn(cookie)) === false, stacksD);
      }
      await ctx.close();
    }

    // ---- Escenario F · un sin_permiso NO consume la ventana del throttle
    {
      const { ctx, page, cookie } = await mkPage(914, { token: TOK_F, hold: true });
      const out = await page.evaluate(async () => {
        const res = {};
        try { PZ_PUSH_REFRESH_AT = 0; } catch (e) {}
        try { PZ_NATIVE_PERM = 'prompt'; } catch (e) { res.permErr = String(e); }
        res.r1 = await pzPushRefreshOnOpen();
        try { PZ_NATIVE_PERM = 'granted'; } catch (e) {}
        window.__PN_HOLD = false;
        res.regBefore = window.__pn.calls.register;
        res.r2 = await pzPushRefreshOnOpen();
        res.regAfter = window.__pn.calls.register;
        return res;
      });
      if (!CONTROL) {
        ok('C-F1 · (f) el primer intento sin permiso sincronizado devuelve sin_permiso',
          !!out.r1 && out.r1.reason === 'sin_permiso', out);
        ok('C-F2 · (f) el segundo intento, ya con permiso y DENTRO de los 60 s, registra (no muere en «reciente»)',
          !!out.r2 && out.r2.ok === true && out.regAfter > out.regBefore, out);
        ok('C-F3 · (f) la fila del segundo intento llegó al servidor', await waitNative(cookie, true, 15000));
      } else {
        ok('C-F1c · control: el primer intento devuelve sin_permiso…',
          !!out.r1 && out.r1.reason === 'sin_permiso', out);
        ok('C-F2c · control: …pero la estampa ya se consumió: el segundo intento muere en «reciente» sin llamar a register()',
          !!out.r2 && out.r2.reason === 'reciente' && out.regAfter === out.regBefore, out);
        ok('C-F3c · control: sin fila en el servidor', (await nativeOn(cookie)) === false);
      }
      await ctx.close();
    }
  } catch (e) {
    ok('B/C sin excepción', false, String((e && e.message) || e));
  } finally {
    if (browser) { try { await browser.close(); } catch (e) {} }
    try { child.kill('SIGTERM'); } catch (e) {}
    await sleep(1200);
    let vivo = true;
    try { process.kill(serverPid, 0); } catch (e) { vivo = false; }
    if (vivo) { try { process.kill(serverPid, 'SIGKILL'); } catch (e) {} await sleep(400); }
  }

  // ---- E · la DB es la verdad final
  console.log('— E · filas finales en la DB —');
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
    const rows = (uid) => db.prepare("SELECT endpoint FROM push_subscriptions WHERE user_id = ? AND transport = 'apns' ORDER BY endpoint").all(uid).map((r) => r.endpoint);
    ok('E1 · 910 (escenario A): ninguna fila — mirar Ajustes no registra nada', JSON.stringify(rows(910)) === '[]', rows(910));
    ok('E2 · 911 (escenario B): su fila sembrada intacta', JSON.stringify(rows(911)) === JSON.stringify([TOK_B]), rows(911));
    if (!CONTROL) {
      ok('E3 · 912 (escenario C): la fila es el token que entregó el plugin al tocar el botón', JSON.stringify(rows(912)) === JSON.stringify([TOK_NEW]), rows(912));
      ok('E4 · 913 (escenario D): la fila se repuso tras la purga con el token del dispositivo', JSON.stringify(rows(913)) === JSON.stringify([TOK_D]), rows(913));
      ok('E5 · 914 (escenario F): la fila es del segundo intento (el que la base perdía)', JSON.stringify(rows(914)) === JSON.stringify([TOK_F]), rows(914));
    } else {
      ok('E3c · control: 912/913/914 sin filas — el callejón completo, en la DB',
        JSON.stringify(rows(912)) === '[]' && JSON.stringify(rows(913)) === '[]' && JSON.stringify(rows(914)) === '[]',
        { u912: rows(912), u913: rows(913), u914: rows(914) });
    }
    db.close();
  } catch (e) { ok('E · lectura de DB sin excepción', false, String((e && e.message) || e)); }
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) {}
}

(async () => {
  console.log((CONTROL ? 'CONTROL (base v1497)' : 'RELEASE v1500') + ' · LOTE PUSH-REGISTRO-VIVO · árbol: ' + TREE);
  parteA();
  await parteBC();
  console.log(`\nRESULTADO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SUITE ERROR:', e); process.exit(2); });
