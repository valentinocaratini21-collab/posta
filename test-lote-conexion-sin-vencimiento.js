#!/usr/bin/env node
// LOTE CONEXION-SIN-VENCIMIENTO v1504 — orden del dueño 2026-12-02
// 23:58 («hay que corregir esto para que no le pase lo mismo a
// nuestros clientes»), tras el caso de las 23:53: el flujo FLB
// completo (diálogo lento de Meta + selección manual de activos)
// terminó en «La conexión venció» y NO se guardó nada — y la página
// salió en español con la interfaz de la cuenta en inglés.
//
// LOS TRES CASOS DE HOY QUE LA SUITE REPRODUCE (control) Y CIERRA:
// · (1) Vencimiento a mitad de flujo: el state OAuth vencía a los
//   30 min y el callback lo trataba como muerte definitiva aunque
//   Meta hubiera autorizado y el code fuera válido.
// · (2) La vuelta pinta estado viejo / idioma fugado: la página de
//   vencimiento resolvía el idioma SOLO de la sesión (sin sesión →
//   español por default, la fuga del 23:53) y era un callejón sin
//   salida; y del lado app, handleIgAdsResult solo mostraba el
//   toast — la vista quedaba pintada con el estado de antes de
//   conectar (diagnóstico 16:51). El cambio de espacio, encima,
//   dejaba estado mezclado entre espacios (CAMBIO-CUENTA).
// · (3) Pareja cruzada: el callback NO validaba que el IG vinculado
//   a la Página capturada fuera el de la cuenta — con las Páginas
//   de la casa cruzadas en Meta («Posty.» ↔ IG español, «Posty ES»
//   ↔ IG inglés) una captura por respaldo guardaba la pareja del
//   otro espacio con toast ok.
//
// EL ARREGLO:
// · TTL del state 30 min → 2 h + tolerancia en el callback: fila
//   vencida NO usada + code válido + sesión del dueño (o sin sesión
//   en conflicto) + fila de menos de 24 h ⇒ se completa igual. La
//   fila usada sigue muerta (replay) y el canje sigue validando el
//   code contra Meta.
// · La página de vencimiento sale en el idioma del DUEÑO efectivo
//   (sesión, o el dueño de la fila si la vuelta cayó sin sesión) y
//   trae «Seguir conectando» (un toque, state fresco) — ya no es un
//   callejón. La landing de error del /go también sale por idioma.
// · handleIgAdsResult: tras el toast, refreshSession(true) +
//   re-render + adsZoneLoad() — el estado pintado sale de un fetch
//   nuevo. pzSpacesCambiar: location.reload() tras el switch ok.
// · Validación de IG en el callback: Página capturada por respaldo
//   con IG vinculado distinto del de la cuenta ⇒ NO guarda,
//   igads=error con mensaje propio en el idioma de la cuenta. El
//   emparejamiento positivo por username pasa siempre.
// · Observabilidad: GET /api/admin/ads/conexiones (filas sin el
//   SUAT + último ig_ads_connected por usuario).
//
// Control: CONEXION_SV_CONTROL=1 contra la base v1503 → reproduce
// los tres casos (vencido sin guardar, página en español sin botón,
// pareja cruzada guardada con ok).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-conexion-sin-vencimiento.js
// (puerto: CONEXION_SV_PORT, def. 35997)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.CONEXION_SV_PORT || 35997);
const CONTROL = process.env.CONEXION_SV_CONTROL === '1';
const ADMIN_TOKEN = 'admin-test-token';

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
function bodyOfFn(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  const j = src.indexOf('\n}\n', i);
  return j < 0 ? '' : src.slice(i, j + 3);
}

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const sello = CONTROL ? '20261105-v1503' : '20261105-v1509';
  const qv = CONTROL ? 'app.js?v=1073' : 'app.js?v=1079';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);

  const cb = bodyOf(srv, "app.get('/api/ig/unified/callback'");
  t(cb.length > 500, 'A4 · el cuerpo del callback unificado se pudo extraer');
  const toastBody = bodyOfFn(app, 'function handleIgAdsResult()');
  t(toastBody.length > 200, 'A5 · el cuerpo de handleIgAdsResult se pudo extraer', String(toastBody.length));
  const switchBody = bodyOfFn(app, 'async function pzSpacesCambiar(uid)');
  t(switchBody.length > 200, 'A6 · el cuerpo de pzSpacesCambiar se pudo extraer', String(switchBody.length));

  if (!CONTROL) {
    t(srv.includes('const OAUTH_STATE_TTL_MS = 2 * 60 * 60 * 1000;') && srv.includes('now + OAUTH_STATE_TTL_MS'), 'A7 · [FIX] TTL del state OAuth = 2 h y saveOAuthState lo usa');
    t(srv.includes('function peekOAuthState(state, flow)'), 'A8 · [FIX] peekOAuthState existe (fila cruda sin consumir)');
    t(cb.includes('_oauthAdsTolerado') && cb.includes('_oauthAds.expired && _oauthAds.row && code'), 'A9 · [FIX] el callback tolera la fila vencida con code válido');
    t(cb.includes("label: _adsEn ? 'Keep connecting' : 'Seguir conectando'") && cb.includes("href: '/api/ig/unified/go'"), 'A10 · [FIX] la página de vencimiento trae «Seguir conectando» al /go');
    t(cb.includes('const _adsLangUid = req.session.userId'), 'A11 · [FIX] el idioma del callback se resuelve del dueño efectivo (sesión o fila)');
    t(cb.includes('pagePorUsername') && cb.includes('perfilEntreActivos') && cb.includes('todavía no forma parte de este negocio') && cb.includes("isn't part of this business yet"), 'A12 · [FIX] validación de IG cruzado con mensaje propio ES+EN (re-anclada por PAREJA-DEL-DIALOGO v1507: la aceptación es por el IG del perfil entre los activos otorgados y el texto del rechazo se reescribió claro y accionable)');
    t(srv.includes("app.get('/api/admin/ads/conexiones'"), 'A13 · [FIX] read admin de conexiones existe');
    t(toastBody.includes('refreshSession(true)') && toastBody.includes('adsZoneLoad()'), 'A14 · [FIX] handleIgAdsResult refresca sesión y re-pide la zona de Ads');
    t(switchBody.includes('location.reload()') && !switchBody.includes('pzInicioSnapGet') && !switchBody.includes('CAMBIO EN EL LUGAR'), 'A15 · [FIX] el switch recarga completo y ya no intercambia en el lugar');
  } else {
    t(srv.includes('now + 30 * 60 * 1000'), 'A7c · control: el TTL del state es 30 min');
    t(!srv.includes('peekOAuthState'), 'A8c · control: no hay peek de la fila');
    t(!cb.includes('_oauthAdsTolerado'), 'A9c · control: el callback no tolera vencimientos');
    t(!cb.includes('Seguir conectando'), 'A10c · control: la página de vencimiento es un callejón (sin botón de retoma)');
    t(!cb.includes('pagePorUsername'), 'A11c · control: no hay validación de IG cruzado');
    t(!srv.includes("app.get('/api/admin/ads/conexiones'"), 'A12c · control: no hay read admin de conexiones');
    t(!toastBody.includes('refreshSession(true)'), 'A13c · control: handleIgAdsResult solo muestra el toast');
    t(!switchBody.includes('location.reload()'), 'A14c · control: el switch intercambia en el lugar (sin recarga)');
  }
}

// ---------------------------------------------------------------- Meta simulado
const STUB = `'use strict';
const fs = require('fs');
const realFetch = globalThis.fetch;
const EXPECT = process.env.MOCK_META_EXPECT_FILE || '';
const PAGESF = process.env.MOCK_META_PAGES_FILE || '';
function jres(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
globalThis.fetch = async function (url, opts) {
  const u = String(url && url.url ? url.url : url);
  let p = null; try { p = new URL(u); } catch (e) {}
  const host = p ? p.hostname : ''; const pth = p ? p.pathname : '';
  if (host.includes('facebook.com') || host.includes('instagram.com')) {
    if (pth.endsWith('/oauth/access_token')) {
      const redirectUri = p.searchParams.get('redirect_uri');
      let expected = ''; try { expected = fs.readFileSync(EXPECT, 'utf8').trim(); } catch (e) {}
      if (!redirectUri || redirectUri !== expected) {
        return jres({ error: { message: 'Error validating verification code.', type: 'OAuthException', code: 100 } }, 400);
      }
      return jres({ access_token: 'SUAT-DE-PRUEBA' });
    }
    if (pth.endsWith('/me/adaccounts')) return jres({ data: [{ id: 'act_123456', account_id: '123456', name: 'Cuenta Publicitaria Test', currency: 'USD', account_status: 1, business: { id: 'BIZ-TEST' } }] });
    if (pth.endsWith('/me/accounts')) {
      let pages = []; try { pages = JSON.parse(fs.readFileSync(PAGESF, 'utf8')); } catch (e) {}
      return jres({ data: pages });
    }
    if (/\\/me$/.test(pth)) return jres({ id: 'SUAT-USER', name: 'Integration User' });
    return jres({ data: [] });
  }
  return realFetch(url, opts);
};
`;
const PAGINA_IG = (id, name, igId, igUser) => ({ id, name, instagram_business_account: { id: igId, username: igUser } });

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
  console.log('— B · boot: los tres casos de hoy —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conexion-sin-vencimiento-'));
  const stubPath = path.join(tmpDir, 'stub-meta.js');
  const expectFile = path.join(tmpDir, 'expected-redirect.txt');
  const pagesFile = path.join(tmpDir, 'pages.json');
  fs.writeFileSync(stubPath, STUB);
  const setPages = (pages) => fs.writeFileSync(pagesFile, JSON.stringify(pages));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), NODE_PATH: NM,
    OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', ADMIN_TOKEN,
    META_FLB_CONFIG_ID: 'cfg-posty-test',
    META_FLB_APP_ID: 'FBAPP999', META_FLB_APP_SECRET: 'fb-secret-test',
    MOCK_META_EXPECT_FILE: expectFile, MOCK_META_PAGES_FILE: pagesFile,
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
  // Un /go completo: devuelve el state del diálogo.
  async function goFlow(cookie) {
    const go = await rawReq(PORT, '/api/ig/unified/go', 'hosta.test', cookie);
    if (go.status !== 302) throw new Error('/go no redirigió: ' + go.status);
    const dlg = new URL(go.location);
    fs.writeFileSync(expectFile, dlg.searchParams.get('redirect_uri') || '');
    return dlg.searchParams.get('state') || '';
  }
  const vencerState = (state) => { const db = dbW(); db.prepare('UPDATE oauth_states SET expires_at = 1 WHERE state = ?').run(state); db.close(); };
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
    const ckES = await mk('dueno.es@t.dev'), ckEN = await mk('dueno.en@t.dev');
    let UES, UEN;
    {
      const db = dbW();
      const id = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
      UES = id('dueno.es@t.dev'); UEN = id('dueno.en@t.dev');
      db.prepare("UPDATE users SET lang = 'en' WHERE id = ?").run(UEN);
      db.prepare(`INSERT INTO profiles (user_id, ig_username) VALUES (?, 'negocio.es')
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username`).run(UES);
      db.prepare(`INSERT INTO profiles (user_id, ig_username) VALUES (?, 'negocio.en')
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username`).run(UEN);
      db.close();
    }
    t(!!UES && !!UEN && UES !== UEN, 'B1 · semilla: cuenta ES y cuenta EN con su IG de perfil', `${UES}/${UEN}`);

    // ---------- CASO 1 · el vencimiento a mitad de flujo (23:53) ----------
    setPages([PAGINA_IG('PAGE-ES', 'Página ES', 'IG-ES-1', 'negocio.es')]);
    const st1 = await goFlow(ckES);
    vencerState(st1); // el diálogo tardó más que el TTL: la fila venció sin usarse
    const cb1 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st1)}`, 'hosta.test', ckES);
    {
      const db = dbR();
      const row = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(UES);
      if (!CONTROL) {
        t(cb1.status === 302 && cb1.location.includes('igads=ok'), 'B2 · [FIX] con el state vencido y el code válido, la conexión se completa igual (igads=ok)', cb1.location.slice(0, 140) || String(cb1.status));
        t(!!row && row.status === 'ok' && row.primary_ad_account_id === '123456' && row.fb_page_id === 'PAGE-ES', 'B3 · [FIX] la fila quedó guardada (nada se perdió en el vencimiento)', row ? row.status + '/' + row.fb_page_id : 'sin fila');
      } else {
        t(cb1.status === 400 && cb1.text.includes('La conexión venció'), 'B2c · control: el state vencido mata la vuelta (400 «La conexión venció»), como a las 23:53', String(cb1.status));
        t(!row, 'B3c · control: no se guardó nada');
      }
      db.close();
    }

    // ---------- CASO 1b · el replay sigue muerto ----------
    const cb1b = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st1)}`, 'hosta.test', ckES);
    t(cb1b.status === 400 && cb1b.text.includes('conexión venció') || cb1b.text.includes('connection expired'), 'B4 · el segundo golpe con el mismo state NO pasa (replay = vencido)', String(cb1b.status));
    if (!CONTROL) t(cb1b.text.includes('Seguir conectando') && cb1b.text.includes('/api/ig/unified/go'), 'B5 · [FIX] la página de vencimiento ofrece «Seguir conectando» (un toque al /go)');
    else t(!cb1b.text.includes('Seguir conectando'), 'B5c · control: la página no ofrece salida');

    // ---------- CASO 2 · la fuga de idioma sin sesión (la cuenta EN) ----------
    const st2 = await goFlow(ckEN);
    vencerState(st2);
    const cb2 = await rawReq(PORT, `/api/ig/unified/callback?state=${encodeURIComponent(st2)}`, 'hosta.test', null); // sin cookie, sin code
    if (!CONTROL) {
      t(cb2.status === 400 && cb2.text.includes('The connection expired') && cb2.text.includes('Keep connecting') && cb2.text.includes('lang="en"'), 'B6 · [FIX] sin sesión, la página sale en el idioma del dueño de la fila (EN) y con salida', cb2.text.slice(0, 120));
    } else {
      t(cb2.status === 400 && cb2.text.includes('La conexión venció') && cb2.text.includes('lang="es"'), 'B6c · control: sin sesión la página sale en español aunque la cuenta es EN (la fuga del 23:53)', cb2.text.slice(0, 120));
    }

    // ---------- CASO 3 · la pareja cruzada ----------
    // Meta comparte dos Páginas: la única con IG es «Posty.» pero su
    // IG vinculado es negocio.es — el del OTRO. La sesión es la EN.
    setPages([PAGINA_IG('PAGE-CRUZADA', 'Posty.', 'IG-ES-1', 'negocio.es'), { id: 'PAGE-OTRA', name: 'Otra', instagram_business_account: null }]);
    const st3 = await goFlow(ckEN);
    const cb3 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-3&state=${encodeURIComponent(st3)}`, 'hosta.test', ckEN);
    const msg3 = decodeURIComponent((cb3.location.split('msg=')[1] || '').split('&')[0] || '');
    {
      const db = dbR();
      const rowEN = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(UEN);
      if (!CONTROL) {
        t(cb3.status === 302 && cb3.location.includes('igads=error') && msg3.includes("isn't part of this business yet") && msg3.includes('@negocio.es') && msg3.includes('@negocio.en'), 'B7 · [FIX] la pareja cruzada NO se guarda: igads=error con el motivo en el idioma de la cuenta', cb3.location.slice(0, 160));
        t(!rowEN, 'B8 · [FIX] la cuenta EN sigue sin fila (quedó como estaba)');
      } else {
        t(cb3.status === 302 && cb3.location.includes('igads=ok'), 'B7c · control: la pareja cruzada se guarda con toast ok', cb3.location.slice(0, 140));
        t(!!rowEN && rowEN.fb_page_id === 'PAGE-CRUZADA', 'B8c · control: la fila quedó atada a la Página del otro IG');
      }
      db.close();
    }

    // ---------- CASO 3b · emparejamiento positivo con nombre cruzado (la casa) ----------
    // «Posty ES» trae vinculado el IG de ESTA cuenta (negocio.en):
    // el nombre de la Página es el del otro idioma, pero el IG es el
    // propio — el emparejamiento por username manda y pasa.
    setPages([PAGINA_IG('PAGE-POSTY', 'Posty.', 'IG-ES-1', 'negocio.es'), PAGINA_IG('PAGE-POSTYES', 'Posty ES', 'IG-EN-1', 'negocio.en')]);
    const st4 = await goFlow(ckEN);
    const cb4 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-4&state=${encodeURIComponent(st4)}`, 'hosta.test', ckEN);
    {
      const db = dbR();
      const rowEN = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(UEN);
      t(cb4.status === 302 && cb4.location.includes('igads=ok'), 'B9 · el emparejamiento positivo por username conecta (igads=ok)', cb4.location.slice(0, 140));
      t(!!rowEN && rowEN.fb_page_id === 'PAGE-POSTYES' && rowEN.fb_page_name === 'Posty ES', 'B10 · la Página capturada es la del IG propio (Posty ES), no la del nombre lindo', rowEN ? rowEN.fb_page_id : 'sin fila');
      db.close();
    }

    // ---------- Observabilidad admin ----------
    const adm = await req('GET', `/api/admin/ads/conexiones?token=${ADMIN_TOKEN}`, null, null);
    const admSin = await req('GET', '/api/admin/ads/conexiones', null, null);
    if (!CONTROL) {
      const filaES = adm.json && (adm.json.conexiones || []).find(c => c.user_id === UES);
      t(adm.status === 200 && !!filaES && filaES.status === 'ok' && filaES.fb_page_name === 'Página ES' && filaES.primary_ad_account_id === '123456' && filaES.suat_presente === true, 'B11 · [FIX] el read admin expone la fila (dueño, estado, Página, primaria, SUAT presente)', JSON.stringify(filaES || {}).slice(0, 200));
      t(!adm.text.includes('SUAT-DE-PRUEBA'), 'B12 · [FIX] el read admin NUNCA expone el SUAT crudo');
      const ult = adm.json && (adm.json.ultimas_conexiones || []).find(u => u.user_id === UES);
      t(!!ult && ult.status === 'ok', 'B13 · [FIX] el último ig_ads_connected por usuario se lee del funnel', JSON.stringify(ult || {}));
      t(admSin.status === 403, 'B14 · [FIX] sin token, el read admin es 403', String(admSin.status));
    } else {
      t(adm.status === 404, 'B11c · control: el read admin de conexiones no existe (404)', String(adm.status));
    }
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  t(fs.existsSync(path.join(ROOT, 'data')) === dataDirAntes, 'B15 · el boot no creó data/ en el árbol');
}

(async () => {
  parteA();
  await parteB();
  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  if (fails.length) { console.log('FALLAS:\n- ' + fails.join('\n- ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('ERROR FATAL:', e); process.exit(2); });
