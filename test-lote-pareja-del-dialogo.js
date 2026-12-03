#!/usr/bin/env node
// LOTE PAREJA-DEL-DIALOGO v1507 — el dueño filmando el video de
// Meta, 3/12 01:01 y 01:04 ART: la validación de «pareja cruzada»
// del callback unificado (de CONEXION-SIN-VENCIMIENTO v1504)
// rechazó DOS conexiones legítimas seguidas y no se guardó nada
// (evento ig_ads_callback clausula:pareja_cruzada, 04:01:59 UTC):
// · Toma 01:01 — desde el espacio EN eligió en el diálogo FLB:
//   Page «Posty.» + IG @postycommunitymanager (el de su sesión,
//   sumado al portfolio ese día) + cuenta Posty. Meta confirmó
//   «connected»; la vuelta cayó en el toast de pareja cruzada.
// · Toma 01:04 — siguió la combinación «segura»: Page «Posty ES» +
//   el mismo IG inglés. Rechazada IGUAL: con la enumeración real
//   de CAPTURA-ACTIVOS-PORTFOLIO (v1506), AMBAS Páginas del
//   portfolio se leen con el IG vinculado = el español; ninguna
//   Página trae vinculado el IG inglés, así que el emparejamiento
//   por username nunca dispara y la Página capturada sale del
//   respaldo con el username del otro espacio. Antes de v1506 la
//   misma elección pasaba (00:41, clausula:ok) porque la
//   enumeración volvía vacía y la validación no tenía contra qué
//   comparar: v1506 le dio datos reales a una validación con la
//   asunción equivocada (que el IG del perfil es el vinculado a
//   la Página elegida).
//
// EL DEFECTO: el diálogo de Meta permite elegir Página e
// Instagram como activos INDEPENDIENTES, y ambos son del mismo
// dueño y del mismo portfolio: la elección explícita del IG en
// el diálogo es la señal autoritativa. La guarda nació para no
// guardar conexiones cuyo IG es de OTRO (ajeno); este caso es el
// IG PROPIO elegido explícitamente, y la guarda lo mataba.
//
// EL ARREGLO:
// · La validación acepta cuando el IG del perfil de la sesión
//   está ENTRE los activos otorgados/enumerados del portfolio
//   (por username — la identidad que cruza grafos — sobre la
//   enumeración que v1506 trae por los bordes del portfolio:
//   assets.igAccounts + los IG vinculados a las Páginas
//   enumeradas), aunque la Página elegida tenga vinculado otro
//   IG del mismo portfolio. La captura guarda la Página elegida
//   y el IG del perfil queda entre los activos de la conexión
//   (ig_account_ids / ig_accounts traen todos los enumerados),
//   así la puerta del espacio (adsReadiness, por username) pasa.
// · La pareja cruzada sigue rechazando SOLO cuando el IG del
//   perfil NO aparece entre los activos otorgados (el ajeno
//   real), y su toast se reescribió claro y accionable en ES+EN:
//   nombra los dos @, dice que el suyo todavía no forma parte
//   del negocio y da el camino exacto en Business Settings o la
//   Página alternativa.
//
// FRENTE 2 (la misma sesión de filmación, 04:08 UTC): conectando
// desde la cuenta ES (12), la conexión se guardó PERFECTA vía
// completar-desde-la-fila (v1505) — pero la app volvió del flujo
// mostrando el ESPACIO INGLÉS (138): la sesión del contexto de
// vuelta era la del 138 y la app quedó en ese espacio (la Ads
// listaba los posteos del IG inglés, «We couldn't load your
// posts»). El mecanismo real: el espacio activo ES el userId de
// la sesión (lo guarda /api/spaces/switch y lo restaura el SPA
// al cargar vía /api/spaces y /api/me). El arreglo NO muta la
// sesión ajena en el callback (invariante v1505): la
// confirmación deja una pista de un solo uso (pzAdsReancla)
// SOLO si la sesión de la vuelta es otro espacio del MISMO
// login, y su botón pasa por GET /api/ig/unified/aterrizar, que
// hace el cambio de espacio con la disciplina del propio switch
// de la app y entra al SPA en el espacio del dueño de la fila
// con su igads=ok. Sesión de otro login: sin pista, botón a '/'
// como siempre, y su espacio jamás se toca.
//
// Control: PAREJA_DD_CONTROL=1 contra la base v1506 → reproduce
// el rechazo de las 01:01/01:04 (igads=error con el texto viejo,
// sin fila, evento clausula:pareja_cruzada).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-pareja-del-dialogo.js
// (puerto: PAREJA_DD_PORT, def. 35996)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.PAREJA_DD_PORT || 35996);
const CONTROL = process.env.PAREJA_DD_CONTROL === '1';
const ADMIN_TOKEN = 'testtoken-pareja-dd';

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name); console.log('  ✗', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}
function bodyOf(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const j = src.indexOf('\n});', i);
  return j < 0 ? '' : src.slice(i, j + 4);
}

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const sello = CONTROL ? '20261105-v1506' : '20261105-v1508';
  const qv = CONTROL ? 'app.js?v=1076' : 'app.js?v=1078';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);
  const cb = bodyOf(srv, "app.get('/api/ig/unified/callback'");
  t(cb.length > 500, 'A4 · el cuerpo del callback unificado se pudo extraer');
  if (!CONTROL) {
    t(cb.includes('const perfilEntreActivos') && cb.includes('assets.igAccounts') && cb.includes('!perfilEntreActivos'), 'A5 · [FIX] la validación calcula el IG del perfil entre los activos otorgados (por username) y lo exige para frenar');
    t(cb.includes('todavía no forma parte de este negocio') && cb.includes('Activos del negocio → Perfiles de Instagram → Agregar'), 'A6 · [FIX] el toast de pareja cruzada en ES es claro y accionable (nombra el problema y el camino exacto)');
    t(cb.includes("isn't part of this business yet") && cb.includes('Business assets → Instagram profiles → Add'), 'A7 · [FIX] el toast de pareja cruzada en EN es claro y accionable');
    t(!cb.includes('linked to a different Instagram') && !cb.includes('desvinculá el otro Instagram'), 'A8 · [FIX] el texto confuso anterior ya no está en el callback');
    t(cb.includes("_cbRegistrar('pareja_cruzada')"), 'A9 · la guarda conserva su observabilidad (evento clausula:pareja_cruzada)');
    t(cb.includes('_prepararReancla') && cb.includes('pzAdsReancla') && cb.includes("'/api/ig/unified/aterrizar'"), 'A10 · [FIX·F2] el callback prepara la re-ancla (pista en la sesión de la vuelta, solo misma familia) y la confirmación la usa');
    const at = bodyOf(srv, "app.get('/api/ig/unified/aterrizar'");
    t(at.length > 300 && at.includes('PZ_SESSION_FLIPS') && at.includes('login_spaces') && at.includes('delete req.session.pzAdsReancla'), 'A11 · [FIX·F2] el aterrizaje existe: un solo uso, validación de familia y registro anti-reversión, como el switch de la app');
  } else {
    t(!cb.includes('perfilEntreActivos'), 'A5c · control: la validación NO conoce la aceptación por activos otorgados');
    t(cb.includes('linked to a different Instagram') && cb.includes('desvinculá el otro Instagram'), 'A6c · control: el toast es el texto confuso anterior');
    t(cb.includes("if (page && !pagePorUsername && pubUserCb"), 'A7c · control: la condición de rechazo es la de v1504 (sin la salida por activos)');
    t(!srv.includes('unified/aterrizar') && !srv.includes('pzAdsReancla'), 'A8c · control: no hay aterrizaje ni pista de re-ancla (la vuelta queda en el espacio de la sesión que vuelve)');
  }
}

// ---------------------------------------------------------------- Meta simulado
// Modela la casa tal como la lee v1506 en producción:
// · /{biz}/instagram_accounts trae AMBOS IG del portfolio (el
//   inglés sumado hoy): el IG del perfil SÍ es un activo otorgado.
// · Las Páginas se leen con el IG vinculado = el ESPAÑOL en
//   cualquier Página que traiga vínculo legible (ninguna trae el
//   inglés): el emparejamiento por username nunca dispara.
// · /me/accounts trae SOLO la Página elegida en el diálogo (la
//   asignada al system user); el borde owned_pages trae las dos,
//   la no elegida sin vínculo legible → la Página capturada sale
//   del respaldo «única con IG» y es LA ELEGIDA, con username A.
const STUB = `'use strict';
const fs = require('fs');
const realFetch = globalThis.fetch;
const EXPECT = process.env.MOCK_META_EXPECT_FILE || '';
const MEF = process.env.MOCK_META_ME_PAGES_FILE || '';
const OWNEDF = process.env.MOCK_META_OWNED_PAGES_FILE || '';
function jres(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
const ACT = { id: 'act_123456', account_id: '123456', name: 'Cuenta Publicitaria Test', currency: 'USD', account_status: 1, business: { id: 'BIZ-TEST' } };
const IGS = [{ id: 'IG-ES-1', username: 'negocio.es' }, { id: 'IG-EN-1', username: 'negocio.en' }];
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return []; } };
globalThis.fetch = async function (url, opts) {
  const u = String(url && url.url ? url.url : url);
  let p = null; try { p = new URL(u); } catch (e) {}
  const host = p ? p.hostname : ''; const pth = p ? p.pathname : '';
  if (host.includes('facebook.com') || host.includes('instagram.com')) {
    if (opts && String(opts.method || '').toUpperCase() === 'POST') {
      return jres({ error: { message: '(stub) escritura no modelada', type: 'OAuthException', code: 100 } }, 400);
    }
    if (pth.endsWith('/oauth/access_token')) {
      const redirectUri = p.searchParams.get('redirect_uri');
      let expected = ''; try { expected = fs.readFileSync(EXPECT, 'utf8').trim(); } catch (e) {}
      if (!redirectUri || redirectUri !== expected) {
        return jres({ error: { message: 'Error validating verification code.', type: 'OAuthException', code: 100 } }, 400);
      }
      return jres({ access_token: '<secret>' });
    }
    if (pth.endsWith('/me/adaccounts')) return jres({ data: [ACT] });
    if (pth.endsWith('/me/businesses')) return jres({ data: [{ id: 'BIZ-TEST', name: 'Portfolio Test' }] });
    if (pth.endsWith('/BIZ-TEST/owned_ad_accounts')) return jres({ data: [ACT] });
    if (pth.endsWith('/BIZ-TEST/client_ad_accounts')) return jres({ data: [] });
    if (pth.endsWith('/me/accounts')) return jres({ data: readJson(MEF) });
    if (pth.endsWith('/BIZ-TEST/owned_pages')) return jres({ data: readJson(OWNEDF) });
    if (pth.endsWith('/BIZ-TEST/client_pages')) return jres({ data: [] });
    if (pth.endsWith('/BIZ-TEST/instagram_accounts')) return jres({ data: IGS });
    if (pth.endsWith('/act_123456/instagram_accounts')) return jres({ data: IGS });
    if (pth.endsWith('/act_123456')) return jres({ id: 'act_123456', currency: 'USD', business: { id: 'BIZ-TEST' } });
    if (/\\/me$/.test(pth)) return jres({ id: 'SUAT-USER', name: 'Integration User' });
    return jres({ data: [] });
  }
  return realFetch(url, opts);
};
`;
const PAGINA_IG = (id, name, igId, igUser) => ({ id, name, instagram_business_account: { id: igId, username: igUser } });
const PAGINA_SIN_IG = (id, name) => ({ id, name });

function rawReq(port, p, host, cookie) {
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: '127.0.0.1', port, path: p, method: 'GET',
      headers: { ...(host ? { Host: host } : {}), ...(cookie ? { Cookie: cookie } : {}) } }, (res) => {
      let body = ''; res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location || '', text: body }));
    });
    r.on('error', reject); r.end();
  });
}

// ---------------------------------------------------------------- B · boot HTTP
async function parteB() {
  console.log('— B · boot: las dos tomas del dueño, la guarda y el camino feliz —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pareja-del-dialogo-'));
  const stubPath = path.join(tmpDir, 'stub-meta.js');
  const expectFile = path.join(tmpDir, 'expected-redirect.txt');
  const meFile = path.join(tmpDir, 'me-pages.json');
  const ownedFile = path.join(tmpDir, 'owned-pages.json');
  fs.writeFileSync(stubPath, STUB);
  const setEscena = (me, owned) => {
    fs.writeFileSync(meFile, JSON.stringify(me));
    fs.writeFileSync(ownedFile, JSON.stringify(owned));
  };
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), NODE_PATH: NM,
    OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', ADMIN_TOKEN,
    DESTACADO_BOOST_ENABLED: '1',
    META_ADS_TOKEN: 'tok-posty-test', META_AD_ACCOUNT_ID: '123456',
    META_FLB_CONFIG_ID: 'cfg-posty-test',
    META_FLB_APP_ID: 'FBAPP999', META_FLB_APP_SECRET: 'fb-secret-test',
    MOCK_META_EXPECT_FILE: expectFile,
    MOCK_META_ME_PAGES_FILE: meFile, MOCK_META_OWNED_PAGES_FILE: ownedFile,
  };
  const child = spawn(process.execPath, ['--require', stubPath, 'server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += String(d); });
  child.stderr.on('data', (d) => { bootLog += String(d); });
  const dataDirAntes = fs.existsSync(path.join(ROOT, 'data'));
  async function req(method, p, body, cookie) {
    const r = await fetch(`http://127.0.0.1:${PORT}${p}`, {
      method, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json, text: txt, location: r.headers.get('location') || '', setCookie: r.headers.get('set-cookie') || '' };
  }
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = path.join(tmpDir, 'posta.db');
  const dbW = () => new DatabaseSync(dbPath);
  const dbR = () => new DatabaseSync(dbPath, { readOnly: true });
  async function goFlow(cookie) {
    const go = await rawReq(PORT, '/api/ig/unified/go', 'hosta.test', cookie);
    if (go.status !== 302) throw new Error('/go no redirigió: ' + go.status);
    const dlg = new URL(go.location);
    fs.writeFileSync(expectFile, dlg.searchParams.get('redirect_uri') || '');
    return dlg.searchParams.get('state') || '';
  }
  const conectar = async (cookie) => {
    const st = await goFlow(cookie);
    return rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st)}`, 'hosta.test', cookie);
  };
  const filaDe = (uid) => { const db = dbR(); const r = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(uid); db.close(); return r; };
  const ultimoCallback = (uid) => {
    const db = dbR();
    const r = db.prepare("SELECT meta FROM funnel_events WHERE user_id = ? AND event = 'ig_ads_callback' ORDER BY id DESC LIMIT 1").get(uid);
    db.close(); return r ? String(r.meta || '') : '';
  };
  const msgDe = (cb) => decodeURIComponent((cb.location.split('msg=')[1] || '').split('&')[0] || '');
  try {
    let up = false;
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) { up = true; break; } } catch (e) {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    t(up, 'B0 · el boot levanta', bootLog.slice(-300));
    if (!up) throw new Error('sin boot');

    const mk = async (email) => {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      return String(reg.setCookie).split(';')[0];
    };
    const ckT = await mk('titular@t.dev'), ckE = await mk('espacio@t.dev');
    const ckG = await mk('ajeno.es@t.dev'), ckH = await mk('ajeno.en@t.dev');
    let T, E, G, H, postE;
    {
      const db = dbW();
      const id = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
      T = id('titular@t.dev'); E = id('espacio@t.dev'); G = id('ajeno.es@t.dev'); H = id('ajeno.en@t.dev');
      db.prepare("INSERT INTO login_spaces (login_user_id, space_user_id, kind) VALUES (?, ?, 'negocio')").run(T, E);
      db.prepare("UPDATE users SET lang = 'en' WHERE id IN (?, ?)").run(E, H);
      const prof = (uid, ig) => db.prepare(`INSERT INTO profiles (user_id, ig_username) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username`).run(uid, ig);
      prof(T, 'negocio.es'); prof(E, 'negocio.en'); prof(G, 'negocio.fuera'); prof(H, 'negocio.outside');
      const set = (uid, igid) => db.prepare(`INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, 'tok')
        ON CONFLICT(user_id) DO UPDATE SET ig_user_id = excluded.ig_user_id`).run(uid, igid);
      set(T, 'IGLOGIN-ES'); set(E, 'IGLOGIN-EN');
      const ins = db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, published_at, ig_media_id, scheduled_at) VALUES (?, '/media/x.jpg', 'post', 'published', '2026-12-01T12:00:00', ?, NULL)`);
      postE = Number(ins.run(E, 'MEDIA-EN-1').lastInsertRowid);
      db.close();
    }
    t(!!T && !!E && !!G && !!H && postE, 'B1 · semilla: titular (negocio.es) + espacio (negocio.en) + dos logins ajenos (es/en)', `${T}/${E}/${G}/${H}`);

    // ---------- TOMA 01:01 · Page «Posty.» (vínculo A) + IG del diálogo B ----------
    setEscena(
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es'), PAGINA_SIN_IG('PAGE-POSTYES', 'Posty ES')],
    );
    const cb1 = await conectar(ckE);
    const rowT1 = filaDe(T);
    const ev1 = ultimoCallback(E);
    if (!CONTROL) {
      t(cb1.status === 302 && cb1.location.includes('igads=ok'), 'B2 · [FIX] toma 01:01: Página con vínculo A + IG del diálogo B (entre los activos) ⇒ CONECTA (igads=ok)', cb1.location.slice(0, 140));
      const igIds1 = rowT1 ? JSON.parse(rowT1.ig_account_ids || '[]') : [];
      const igAccs1 = rowT1 ? JSON.parse(rowT1.ig_accounts || '[]') : [];
      t(!!rowT1 && rowT1.fb_page_id === 'PAGE-POSTY', 'B3 · [FIX] la captura guarda la Página ELEGIDA en el diálogo («Posty.») bajo el titular', rowT1 ? rowT1.fb_page_id : 'sin fila');
      t(igIds1.includes('IG-EN-1') && igAccs1.some(a => a.username === 'negocio.en' && a.id === 'IG-EN-1'), 'B4 · [FIX] el IG del perfil (B, el elegido en el diálogo) queda como IG de la conexión', rowT1 ? rowT1.ig_account_ids : 'sin fila');
      t(ev1.includes('clausula:ok'), 'B5 · [FIX] el evento del callback registra clausula:ok (no pareja_cruzada)', ev1);
      const impE = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postE, montoUSD: 20 }, ckE);
      t(!(impE.json && impE.json.motivo === 'ig_fuera_de_cuenta_publicitaria'), 'B6 · [FIX] la puerta del espacio B pasa con la conexión guardada (pertenencia por username)', JSON.stringify(impE.json || {}).slice(0, 200));
    } else {
      t(cb1.status === 302 && cb1.location.includes('igads=error') && msgDe(cb1).includes('linked to a different Instagram'), 'B2c · control: la toma 01:01 muere en pareja cruzada con el texto viejo (el rechazo de producción)', cb1.location.slice(0, 160));
      t(!rowT1, 'B3c · control: no se guardó nada bajo el titular');
      t(ev1.includes('clausula:pareja_cruzada'), 'B4c · control: el evento registra clausula:pareja_cruzada (04:01:59 UTC en producción)', ev1);
    }

    // ---------- TOMA 01:04 · la combinación «segura»: Page «Posty ES» leída con vínculo A ----------
    setEscena(
      [PAGINA_IG('PAGE-POSTYES', 'Posty ES', 'IG-ES-1', 'negocio.es')],
      [PAGINA_IG('PAGE-POSTYES', 'Posty ES', 'IG-ES-1', 'negocio.es'), PAGINA_SIN_IG('PAGE-POSTY', 'Posty.')],
    );
    const cb2 = await conectar(ckE);
    const rowT2 = filaDe(T);
    if (!CONTROL) {
      t(cb2.status === 302 && cb2.location.includes('igads=ok'), 'B7 · [FIX] toma 01:04: la Página «segura» también se lee con el vínculo A — y conecta igual, porque B está entre los activos', cb2.location.slice(0, 140));
      const igIds2 = rowT2 ? JSON.parse(rowT2.ig_account_ids || '[]') : [];
      t(!!rowT2 && rowT2.fb_page_id === 'PAGE-POSTYES' && igIds2.includes('IG-EN-1'), 'B8 · [FIX] la fila guarda la Página elegida («Posty ES») y el IG B entre sus activos', rowT2 ? `${rowT2.fb_page_id}|${rowT2.ig_account_ids}` : 'sin fila');
    } else {
      t(cb2.status === 302 && cb2.location.includes('igads=error') && msgDe(cb2).includes('linked to a different Instagram') && !filaDe(T), 'B7c · control: la combinación «segura» de las 01:04 TAMBIÉN muere en pareja cruzada y sin fila', cb2.location.slice(0, 160));
    }

    // ---------- GUARDA · el IG del perfil NO está entre los activos (el ajeno real) ----------
    setEscena(
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es'), PAGINA_SIN_IG('PAGE-POSTYES', 'Posty ES')],
    );
    const cbG = await conectar(ckG);
    const msgG = msgDe(cbG);
    t(cbG.status === 302 && cbG.location.includes('igads=error') && !filaDe(G), 'B9 · GUARDA: el IG ajeno (fuera de los activos) sigue rechazado y sin fila', cbG.location.slice(0, 140));
    if (!CONTROL) {
      t(msgG.includes('todavía no forma parte de este negocio') && msgG.includes('@negocio.fuera') && msgG.includes('@negocio.es') && msgG.includes('Perfiles de Instagram'), 'B10 · [FIX] el toast ES del rechazo nombra los dos @ y el camino exacto en Business Settings', msgG.slice(0, 220));
    } else {
      t(msgG.includes('vinculada a otro Instagram'), 'B10c · control: el toast ES es el texto anterior', msgG.slice(0, 160));
    }
    t(ultimoCallback(G).includes('clausula:pareja_cruzada'), 'B11 · la guarda conserva su rastro: evento clausula:pareja_cruzada', ultimoCallback(G));
    const cbH = await conectar(ckH);
    const msgH = msgDe(cbH);
    t(cbH.status === 302 && cbH.location.includes('igads=error') && !filaDe(H), 'B12 · GUARDA (EN): el IG ajeno en inglés también sigue rechazado y sin fila', cbH.location.slice(0, 140));
    if (!CONTROL) {
      t(msgH.includes("isn't part of this business yet") && msgH.includes('@negocio.outside') && msgH.includes('Instagram profiles'), 'B13 · [FIX] el toast EN del rechazo nombra los dos @ y el camino exacto', msgH.slice(0, 220));
    } else {
      t(msgH.includes('linked to a different Instagram'), 'B13c · control: el toast EN es el texto anterior', msgH.slice(0, 160));
    }

    // ---------- CAMINO FELIZ · emparejamiento positivo por username (intacto) ----------
    setEscena(
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
    );
    const cbT = await conectar(ckT);
    const rowT3 = filaDe(T);
    t(cbT.status === 302 && cbT.location.includes('igads=ok') && !!rowT3 && rowT3.fb_page_id === 'PAGE-POSTY', 'B14 · camino feliz intacto: el titular empareja su Página por username y conecta', cbT.location.slice(0, 140));

    // ---------- FRENTE 2 · la vuelta aterriza en el espacio que lanzó el flujo ----------
    // Lanzado por A (titular ES) con la vuelta en la sesión de B
    // (su espacio EN, mismo login): la conexión se completa desde
    // la fila (v1505) y la app tiene que aterrizar en A.
    const conectarCruzado = async (ckLanza, ckVuelve) => {
      const st = await goFlow(ckLanza);
      return rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st)}`, 'hosta.test', ckVuelve);
    };
    const espacioActual = async (ck) => { const r = await req('GET', '/api/spaces', null, ck); return r.json ? Number(r.json.current_user_id || 0) : 0; };
    setEscena(
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
      [PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es')],
    );
    t((await espacioActual(ckE)) === E, 'B16 · F2 · antes de la vuelta, la sesión del navegador está en el espacio B (el inglés)', '');
    const cbF2 = await conectarCruzado(ckT, ckE);
    const evF2 = ultimoCallback(T);
    if (!CONTROL) {
      t(cbF2.status === 200 && cbF2.text.includes('¡Ya quedó conectado!') && cbF2.text.includes('/api/ig/unified/aterrizar'), 'B17 · [FIX·F2] la confirmación (desde la fila, misma familia) trae el botón por el aterrizaje re-ancla', cbF2.text.slice(0, 160));
      t(evF2.includes('clausula:desde_la_fila'), 'B18 · [FIX·F2] el completado fue desde la fila (la sesión de la vuelta era la de B)', evF2);
      const at1 = await rawReq(PORT, '/api/ig/unified/aterrizar', 'hosta.test', ckE);
      t(at1.status === 302 && at1.location.includes('igads=ok') && at1.location.includes('#/app/ajustes'), 'B19 · [FIX·F2] el aterrizaje redirige al SPA con el resultado igads=ok (el espejo de la vuelta feliz)', at1.location.slice(0, 140));
      t((await espacioActual(ckE)) === T, 'B20 · [FIX·F2] la app aterriza en el espacio de A (el que lanzó el flujo): /api/spaces marca al titular como actual, con SU pestaña Ads', '');
      const at2 = await rawReq(PORT, '/api/ig/unified/aterrizar', 'hosta.test', ckE);
      t(at2.status === 302 && at2.location === '/', 'B21 · [FIX·F2] la pista es de UN SOLO USO: el segundo golpe al aterrizaje va a / sin tocar nada', at2.location);
    } else {
      t(cbF2.status === 200 && cbF2.text.includes('¡Ya quedó conectado!') && !cbF2.text.includes('aterrizar') && cbF2.text.includes('href="/"'), 'B17c · control: la confirmación existe (v1505) pero su botón va a / pelado — no hay re-ancla', cbF2.text.slice(0, 160));
      t((await espacioActual(ckE)) === E, 'B18c · control: tras la vuelta, la app queda en el espacio de B (el bug filmado a las 04:08 UTC)', '');
      const atC = await rawReq(PORT, '/api/ig/unified/aterrizar', 'hosta.test', ckE);
      t(!atC.location.includes('igads=ok') && (await espacioActual(ckE)) === E, 'B19c · control: el aterrizaje no existe y el espacio no se mueve', String(atC.status));
    }

    // ---------- FRENTE 2 · sesión de OTRO LOGIN: jamás se toca ----------
    setEscena(
      [PAGINA_IG('PAGE-FUERA', 'Fuera', 'IG-FUERA-1', 'negocio.fuera')],
      [PAGINA_IG('PAGE-FUERA', 'Fuera', 'IG-FUERA-1', 'negocio.fuera')],
    );
    const cbF3 = await conectarCruzado(ckG, ckH);
    t(cbF3.status === 200 && cbF3.text.includes('¡Ya quedó conectado!') && !!filaDe(G), 'B22 · F2 · con sesión de otro login la conexión igual completa desde la fila y se guarda bajo su dueño (v1505 intacto)', cbF3.text.slice(0, 120));
    if (!CONTROL) {
      t(!cbF3.text.includes('aterrizar') && cbF3.text.includes('href="/"'), 'B23 · [FIX·F2] sin pista para otra familia: el botón va a / como siempre', cbF3.text.slice(0, 160));
    }
    t((await espacioActual(ckH)) === H, 'B24 · F2 · el espacio de la sesión ajena quedó intacto (sigue en el suyo)', '');
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  t(fs.existsSync(path.join(ROOT, 'data')) === dataDirAntes, 'B25 · el boot no creó data/ en el árbol');
}

(async () => {
  parteA();
  await parteB();
  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  if (fails.length) { console.log('FALLAS:\n- ' + fails.join('\n- ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('ERROR FATAL:', e); process.exit(2); });
