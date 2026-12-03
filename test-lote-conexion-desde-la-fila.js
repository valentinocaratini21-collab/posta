#!/usr/bin/env node
// LOTE CONEXION-DESDE-LA-FILA v1505 — diagnóstico 2026-12-03 00:23
// (el dueño esperando para filmar el video de Meta): el callback
// unificado bloqueaba la conexión cuando la sesión del contexto de
// vuelta (navegador incrustado/Safari, tarro de cookies distinto
// del WebView) era de OTRO usuario que el dueño de la fila del
// state. La fila llegaba VIVA, pero sin adopción la comparación de
// state caía en «vencida» ANTES del canje: Meta confirmaba
// «connected» y Posty no guardaba nada — y la rama de rechazo no
// registraba NADA, así que la vuelta fallida era invisible en el
// servidor. Pasó el 16/11, el 2/12 23:53 y el 3/12 00:17 (lanzado
// desde el login 12, la vuelta con la sesión del 138).
//
// EL ARREGLO:
// · Completar desde la fila: con code válido y fila existente
//   (viva, o vencida dentro de la tolerancia), el dueño de la
//   conexión es fila.user_id AUNQUE la sesión presente sea ajena.
//   Sin mutar la sesión ajena: no hay adopción ni redirect a su
//   SPA — se completa el canje (que valida el code contra Meta),
//   la enumeración y el guardado bajo el titular del dueño de la
//   fila, y se aterriza en una página de confirmación en SU
//   idioma. Sesión del dueño o sin sesión: el camino de siempre.
//   La fila sigue de un solo uso; el replay sigue muerto.
// · Observabilidad: cada llegada al callback deja el evento
//   ig_ads_callback (fila, sesión vs dueño, cláusula, code) +
//   console.error en el rechazo; visible en
//   GET /api/admin/ads/conexiones (ultimos_callbacks).
// · Rescate en la app (chunk-ajustes): estampa del intento al
//   conectar y «Seguir conectando» en la zona de Ads si el
//   cliente volvió sin resultado y la cuenta sigue sin conectar.
//
// Control: CONEXION_DLF_CONTROL=1 contra la base v1504 → el caso
// real se reproduce entero (400 «La conexión venció», sin fila).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-conexion-desde-la-fila.js
// (puerto: CONEXION_DLF_PORT, def. 35996)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.CONEXION_DLF_PORT || 35996);
const CONTROL = process.env.CONEXION_DLF_CONTROL === '1';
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

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const chk = fs.readFileSync(path.join(ROOT, 'public', 'chunk-ajustes.js'), 'utf8');
  const sello = CONTROL ? '20261105-v1504' : '20261105-v1509';
  const qv = CONTROL ? 'app.js?v=1074' : 'app.js?v=1079';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);

  const cb = bodyOf(srv, "app.get('/api/ig/unified/callback'");
  t(cb.length > 500, 'A4 · el cuerpo del callback unificado se pudo extraer');
  if (!CONTROL) {
    t(cb.includes('_desdeLaFila') && cb.includes('_filaRow.user_id'), 'A5 · [FIX] completar desde la fila: el dueño sale de fila.user_id');
    t(cb.includes('if (!_desdeLaFila && (') , 'A6 · [FIX] la puerta de vencimiento no rechaza cuando se completa desde la fila');
    t(cb.includes('_cbRegistrar') && cb.includes("'ig_ads_callback'"), 'A7 · [FIX] observabilidad: evento ig_ads_callback con su registrador');
    t(cb.includes("console.error('[ig/unified/callback] vuelta rechazada (vencida): fila'"), 'A8 · [FIX] la rama de rechazo deja console.error');
    t(cb.includes('¡Ya quedó conectado! ✓') && cb.includes('Connected ✓'), 'A9 · [FIX] página de confirmación ES+EN para la vuelta desde la fila');
    t(cb.includes('const uid = _uidFila;') && cb.includes('_filaRow.redirect_uri'), 'A10 · [FIX] el completado corre con el dueño de la fila y SU redirect_uri persistido');
    t(srv.includes('ultimos_callbacks') && srv.includes("event = 'ig_ads_callback'"), 'A11 · [FIX] el read admin expone los callbacks (ultimos_callbacks)');
    t(chk.includes("localStorage.setItem('pz_ads_attempt_at'") && chk.includes('btnAdsRetomar') && chk.includes('Seguir conectando'), 'A12 · [FIX] rescate en la app: estampa del intento + «Seguir conectando» en la zona');
  } else {
    t(!cb.includes('_desdeLaFila'), 'A5c · control: no existe completar desde la fila');
    t(!cb.includes('ig_ads_callback'), 'A6c · control: la puerta no registra eventos');
    t(!cb.includes('¡Ya quedó conectado!'), 'A7c · control: no hay página de confirmación');
    t(!srv.includes('ultimos_callbacks'), 'A8c · control: el read admin no expone callbacks');
    t(!chk.includes('pz_ads_attempt_at'), 'A9c · control: la app no estampa el intento ni ofrece rescate');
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
      if (p.searchParams.get('code') === 'CODE-MALO') {
        return jres({ error: { message: 'Error validating verification code.', type: 'OAuthException', code: 100 } }, 400);
      }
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
  console.log('— B · boot: el caso real de las 00:17 y sus guardas —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conexion-desde-la-fila-'));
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
  async function goFlow(cookie) {
    const go = await rawReq(PORT, '/api/ig/unified/go', 'hosta.test', cookie);
    if (go.status !== 302) throw new Error('/go no redirigió: ' + go.status);
    const dlg = new URL(go.location);
    fs.writeFileSync(expectFile, dlg.searchParams.get('redirect_uri') || '');
    return dlg.searchParams.get('state') || '';
  }
  const vencerState = (state) => { const db = dbW(); db.prepare('UPDATE oauth_states SET expires_at = 1 WHERE state = ?').run(state); db.close(); };
  const filaDe = (uid) => { const db = dbR(); const r = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(uid); db.close(); return r; };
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
    const ckDuenio = await mk('duenio@t.dev'), ckOtro = await mk('otro@t.dev'), ckDuenio2 = await mk('duenio2@t.dev');
    let DUENIO, OTRO, DUENIO2;
    {
      const db = dbW();
      const id = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
      DUENIO = id('duenio@t.dev'); OTRO = id('otro@t.dev'); DUENIO2 = id('duenio2@t.dev');
      db.prepare("UPDATE users SET lang = 'en' WHERE id = ?").run(OTRO);
      const prof = (uid, ig) => db.prepare(`INSERT INTO profiles (user_id, ig_username) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username`).run(uid, ig);
      prof(DUENIO, 'negocio.es'); prof(OTRO, 'negocio.en'); prof(DUENIO2, 'negocio2.es');
      db.close();
    }
    t(!!DUENIO && !!OTRO && !!DUENIO2 && DUENIO !== OTRO, 'B1 · semilla: el dueño (ES), el otro usuario (EN) y un segundo dueño', `${DUENIO}/${OTRO}/${DUENIO2}`);

    // ---------- CASO REAL · fila viva + sesión AJENA + code válido (00:17) ----------
    // Lanzado desde el dueño; la vuelta cae con la sesión del OTRO
    // (el tarro de cookies del navegador incrustado). Meta ya
    // confirmó del otro lado: acá llega code + state.
    setPages([PAGINA_IG('PAGE-ES', 'Página ES', 'IG-ES-1', 'negocio.es')]);
    const st1 = await goFlow(ckDuenio);
    const cb1 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st1)}`, 'hosta.test', ckOtro);
    if (!CONTROL) {
      t(cb1.status === 200 && cb1.text.includes('¡Ya quedó conectado!') && cb1.text.includes('lang="es"'), 'B2 · [FIX] la vuelta con sesión ajena COMPLETA: página de confirmación en el idioma del DUEÑO de la fila (ES, no el EN de la sesión presente)', String(cb1.status) + ' ' + cb1.text.slice(0, 100));
      const rowD = filaDe(DUENIO), rowO = filaDe(OTRO);
      t(!!rowD && rowD.status === 'ok' && rowD.primary_ad_account_id === '123456' && rowD.fb_page_id === 'PAGE-ES', 'B3 · [FIX] la conexión quedó guardada bajo el dueño de la fila', rowD ? rowD.status + '/' + rowD.fb_page_id : 'sin fila');
      t(!rowO, 'B4 · [FIX] bajo la sesión ajena NO quedó nada (su identidad no se tocó)');
      const cfgOtro = await req('GET', '/api/ads/config', null, ckOtro);
      t(cfgOtro.status === 200 && !(cfgOtro.json && cfgOtro.json.conexion), 'B5 · [FIX] la sesión ajena sigue siendo la suya: su config lee SIN conexión (no hubo adopción)', JSON.stringify(cfgOtro.json || {}).slice(0, 160));
    } else {
      t(cb1.status === 400 && (cb1.text.includes('La conexión venció') || cb1.text.includes('The connection expired')), 'B2c · control: la vuelta con sesión ajena muere en la página de vencimiento (el bloqueo de las 00:17; el idioma sale de la sesión ajena, otra cara del mismo bug)', String(cb1.status));
      t(!filaDe(DUENIO), 'B3c · control: no se guardó nada bajo el dueño');
    }

    // ---------- GUARDA · replay con el mismo state (fila ya usada) ----------
    const cb1b = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st1)}`, 'hosta.test', ckOtro);
    t(cb1b.status === 400 && (cb1b.text.includes('conexión venció') || cb1b.text.includes('connection expired')), 'B6 · el replay con la fila usada NO completa desde la fila (400 vencida)', String(cb1b.status));

    // ---------- GUARDA · code inválido con sesión ajena: no guarda ----------
    const st2 = await goFlow(ckDuenio2);
    const cb2 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-MALO&state=${encodeURIComponent(st2)}`, 'hosta.test', ckOtro);
    if (!CONTROL) {
      t(cb2.status === 200 && cb2.text.includes('Algo salió mal'), 'B7 · [FIX] code inválido: el canje lo rechaza Meta y la vuelta aterriza en página de error (sin redirect al SPA ajeno)', String(cb2.status));
      t(!filaDe(DUENIO2), 'B8 · [FIX] con code inválido NO se guardó nada');
    } else {
      t(cb2.status === 400 && !filaDe(DUENIO2), 'B7c · control: code inválido con sesión ajena también muere en la puerta, sin guardar', String(cb2.status));
    }

    // ---------- CASO · fila VENCIDA (tolerancia) + sesión ajena ----------
    setPages([PAGINA_IG('PAGE-ES2', 'Página ES 2', 'IG-ES-2', 'negocio2.es')]);
    const st3 = await goFlow(ckDuenio2);
    vencerState(st3);
    const cb3 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-3&state=${encodeURIComponent(st3)}`, 'hosta.test', ckOtro);
    if (!CONTROL) {
      const rowD2 = filaDe(DUENIO2);
      t(cb3.status === 200 && cb3.text.includes('¡Ya quedó conectado!') && !!rowD2 && rowD2.fb_page_id === 'PAGE-ES2', 'B9 · [FIX] fila vencida dentro de la tolerancia + sesión ajena: completa desde la fila igual', String(cb3.status));
    } else {
      t(cb3.status === 400 && !filaDe(DUENIO2), 'B9c · control: fila vencida + sesión ajena = vencida, sin guardar', String(cb3.status));
    }

    // ---------- CAMINO FELIZ intacto · sesión del dueño ----------
    setPages([PAGINA_IG('PAGE-EN', 'Página EN', 'IG-EN-1', 'negocio.en')]);
    const st4 = await goFlow(ckOtro);
    const cb4 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-4&state=${encodeURIComponent(st4)}`, 'hosta.test', ckOtro);
    const rowO2 = filaDe(OTRO);
    t(cb4.status === 302 && cb4.location.includes('igads=ok') && !!rowO2 && rowO2.fb_page_id === 'PAGE-EN', 'B10 · el camino feliz sigue intacto: sesión del dueño ⇒ redirect igads=ok y su fila', cb4.location.slice(0, 120));

    // ---------- Observabilidad admin ----------
    const adm = await req('GET', `/api/admin/ads/conexiones?token=${ADMIN_TOKEN}`, null, null);
    if (!CONTROL) {
      const cbs = (adm.json && adm.json.ultimos_callbacks) || [];
      const evFila = cbs.find(e => String(e.meta || '').includes('clausula:desde_la_fila') && String(e.meta || '').includes(`dueno:${DUENIO}`) && String(e.meta || '').includes(`ses:${OTRO}`));
      const evRechazo = cbs.find(e => String(e.meta || '').includes('clausula:rechazo_vencida'));
      t(adm.status === 200 && !!evFila, 'B11 · [FIX] el evento ig_ads_callback del completado desde la fila se lee en el admin (dueño/sesión/cláusula)', JSON.stringify(evFila || {}).slice(0, 200));
      t(!!evRechazo, 'B12 · [FIX] el rechazo del replay también dejó su evento (la puerta ya no es invisible)', JSON.stringify(evRechazo || {}).slice(0, 200));
      t(!adm.text.includes('SUAT-DE-PRUEBA'), 'B13 · [FIX] el read admin sigue sin exponer el SUAT crudo');
    } else {
      t(adm.status === 200 && adm.json && adm.json.ultimos_callbacks === undefined, 'B11c · control: el read admin no expone callbacks (la puerta era invisible)', String(adm.status));
    }
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  t(fs.existsSync(path.join(ROOT, 'data')) === dataDirAntes, 'B14 · el boot no creó data/ en el árbol');
}

(async () => {
  parteA();
  await parteB();
  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  if (fails.length) { console.log('FALLAS:\n- ' + fails.join('\n- ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('ERROR FATAL:', e); process.exit(2); });
