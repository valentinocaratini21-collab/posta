#!/usr/bin/env node
// LOTE CONEXION-ADS-TITULAR v1503 — bug del dueño 2026-12-02 16:10 ART
// (video de su pantalla): desde su espacio EN tocó conectar Ads, Meta
// completó el diálogo, el toast dijo «conectada» (igads=ok)… y ninguna
// pantalla mostró la conexión. La cuenta quedó «no conectada» con la
// conexión existiendo en la base.
//
// LA TRAZA (base v1502, por archivo y línea):
// · El callback unificado (GET /api/ig/unified/callback) guardaba la
//   fila de ig_ads_connections y el settings.ig_page_id bajo
//   req.session.userId CRUDO — el ESPACIO (138).
// · TODAS las lecturas buscan bajo el TITULAR: GET /api/ads/config →
//   adsConexionDetalle(pzAdsTitularId(uid)) (server.js:15476), porque
//   el modelo declarado del propio código (ADS-ESPACIOS) es «la
//   billetera y la conexión publicitaria son del LOGIN, no del
//   espacio». La fila del 16:10 quedó huérfana bajo 138: status ok,
//   primary = cuenta Posty 29027789776849841, timestamp fresco —
//   invisible para siempre.
// · Es la asimetría espejo del disconnect que v1496 corrigió (su
//   DELETE sí resuelve titular, server.js:15492).
// · La misma familia: el DELETE de «negocio anterior» del callback
//   de IG (server.js:31147) y la lectura cruda de GET /api/ads/boosts
//   (server.js:17869) usaban la sesión sin resolver titular.
// · Idioma: las tres ramas del toast de resultado (app.js
//   handleIgAdsResult) eran literales ES hardcodeados — la cuenta EN
//   veía el resultado de su conexión en español; los literales de
//   error del callback (access_denied + página de vencimiento)
//   también.
//
// EL ARREGLO:
// · El callback unificado resuelve el titular ANTES del INSERT y del
//   UPDATE settings.ig_page_id; la validación de identidad/state
//   sigue sobre la sesión. Invariante tras guardar: una sola fila por
//   login (las hermanas bajo espacios se reemplazan).
// · getAdsConnection resuelve el titular en TODA lectura y ADOPTA la
//   huérfana: si el titular no tiene fila y un espacio del mismo
//   login sí, la fila pasa al titular en la primera lectura — la
//   conexión real del 16:10 queda visible sin reconectar.
// · DELETE del callback de IG y lectura de /api/ads/boosts resuelven
//   el titular.
// · Toast igads por gzT (ES+EN); literales de error del callback por
//   langOfUser.
//
// Control: CONEXION_ADS_CONTROL=1 contra la base v1502 → reproduce el
// caso entero (la conexión del espacio queda huérfana e invisible en
// ambos espacios, la huérfana sembrada no se adopta, el error al EN
// sale en español).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-conexion-ads-titular.js
// (puerto: CONEXION_ADS_PORT, def. 35996)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.CONEXION_ADS_PORT || 35996);
const CONTROL = process.env.CONEXION_ADS_CONTROL === '1';
const IG_USER = 'IGUSER-DE-PRUEBA';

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
  const sello = CONTROL ? '20261105-v1502' : '20261105-v1507';
  const qv = CONTROL ? 'app.js?v=1072' : 'app.js?v=1077';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);

  const cb = bodyOf(srv, "app.get('/api/ig/unified/callback'");
  t(cb.length > 500, 'A4 · el cuerpo del callback unificado se pudo extraer');
  const getConn = bodyOf(srv, 'function getAdsConnection(userId)');
  t(getConn.length > 200, 'A5 · el cuerpo de getAdsConnection se pudo extraer');
  const toastBody = bodyOf(app, 'function handleIgAdsResult()');
  t(toastBody.length > 200, 'A6 · el cuerpo de handleIgAdsResult se pudo extraer');

  if (!CONTROL) {
    t(cb.includes('const tid = pzAdsTitularId(uid);') && cb.includes('.run(tid, suat,'), 'A7 · [FIX] el callback guarda la fila bajo el TITULAR');
    t(cb.includes('adsAdoptarHuerfana(tid);'), 'A8 · [FIX] el callback adopta la huérfana previa antes de guardar');
    t(cb.includes('UPDATE settings SET ig_page_id=?, updated_at=datetime(\'now\') WHERE user_id=?`).run(page.id, tid)'), 'A9 · [FIX] settings.ig_page_id se guarda bajo el titular');
    t(getConn.includes('const tid = pzAdsTitularId(userId);') && getConn.includes('adsAdoptarHuerfana(tid);'), 'A10 · [FIX] toda lectura resuelve titular y adopta la huérfana');
    t(srv.includes("DELETE FROM ig_ads_connections WHERE user_id=?').run(pzAdsTitularId(req.session.userId))"), 'A11 · [FIX] el descarte del callback de IG resuelve el titular');
    t(srv.includes('getAdsConnection(pzAdsTitularId(req.session.userId))'), 'A12 · [FIX] /api/ads/boosts lee la conexión del titular');
    t(toastBody.includes("gzT('✅ <b>¡Cuenta publicitaria conectada!</b>") && toastBody.includes('Ad account connected!') && toastBody.includes('The ad account is missing.') && toastBody.includes('Your ad account could not be connected.'), 'A13 · [FIX] el toast igads pasa por gzT (ES+EN, las tres ramas)');
    t(cb.includes("'You denied access. Try again and tap \"Allow\".'") && cb.includes("'The connection expired 😅'"), 'A14 · [FIX] los literales de error del callback salen en el idioma de la cuenta');
  } else {
    t(cb.includes('.run(uid, suat,') && !cb.includes('pzAdsTitularId(uid)'), 'A7c · control: el callback guarda bajo la SESIÓN (la huérfana, en la fuente)');
    t(!srv.includes('function adsAdoptarHuerfana'), 'A8c · control: no existe adopción de huérfanas');
    t(getConn.includes('WHERE user_id = ?\').get(userId)'), 'A9c · control: getAdsConnection lee el id crudo');
    t(srv.includes("DELETE FROM ig_ads_connections WHERE user_id=?').run(req.session.userId)"), 'A10c · control: el descarte del callback de IG usa la sesión cruda');
    t(toastBody.includes("toast('✅ <b>¡Cuenta publicitaria conectada!</b>") && !toastBody.includes('gzT('), 'A11c · control: el toast igads es literal ES hardcodeado');
  }
}

// ---------------------------------------------------------------- Meta simulado (preload, patrón ADS-CONEXION-PERSISTE)
const STUB = `'use strict';
const fs = require('fs');
const realFetch = globalThis.fetch;
const EXPECT = process.env.MOCK_META_EXPECT_FILE || '';
const LOG = process.env.MOCK_META_LOG || '';
function log(o) { try { fs.appendFileSync(LOG, JSON.stringify(o) + '\\n'); } catch (e) {} }
function jres(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
globalThis.fetch = async function (url, opts) {
  const u = String(url && url.url ? url.url : url);
  let p = null; try { p = new URL(u); } catch (e) {}
  const host = p ? p.hostname : ''; const pth = p ? p.pathname : '';
  if (host.includes('facebook.com') || host.includes('instagram.com')) {
    if (pth.endsWith('/oauth/access_token')) {
      const redirectUri = p.searchParams.get('redirect_uri');
      log({ kind: 'exchange', redirect_uri: redirectUri });
      let expected = ''; try { expected = fs.readFileSync(EXPECT, 'utf8').trim(); } catch (e) {}
      if (!redirectUri || redirectUri !== expected) {
        return jres({ error: { message: 'Error validating verification code.', type: 'OAuthException', code: 100 } }, 400);
      }
      return jres({ access_token: 'SUAT-DE-PRUEBA' });
    }
    if (pth.endsWith('/me/adaccounts')) return jres({ data: [{ id: 'act_123456', account_id: '123456', name: 'Cuenta Publicitaria Test', currency: 'USD', account_status: 1, business: { id: 'BIZ-TEST' } }] });
    if (pth.endsWith('/me/accounts')) return jres({ data: [{ id: 'PAGE-TEST', name: 'Página Test', instagram_business_account: { id: '${IG_USER}' } }] });
    if (/\\/me$/.test(pth)) return jres({ id: 'SUAT-USER', name: 'Integration User' });
    return jres({ data: [] });
  }
  return realFetch(url, opts);
};
`;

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
  console.log('— B · boot: conectar desde el espacio, leer desde los dos —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'conexion-ads-titular-'));
  const stubPath = path.join(tmpDir, 'stub-meta.js');
  const expectFile = path.join(tmpDir, 'expected-redirect.txt');
  const logFile = path.join(tmpDir, 'meta-log.jsonl');
  fs.writeFileSync(stubPath, STUB);
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), NODE_PATH: NM,
    OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test',
    META_FLB_CONFIG_ID: 'cfg-posty-test',
    META_FLB_APP_ID: 'FBAPP999', META_FLB_APP_SECRET: 'fb-secret-test',
    MOCK_META_EXPECT_FILE: expectFile, MOCK_META_LOG: logFile,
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
  const dbR = () => new DatabaseSync(dbPath, { readOnly: true });
  try {
    let up = false;
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) { up = true; break; } } catch (e) {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    t(up, 'B0 · el boot levanta', bootLog.slice(-300));
    if (!up) throw new Error('sin boot');
    t(!!(await fetch(`http://127.0.0.1:${PORT}/api/version`).then(r => r.json()).catch(() => null)), 'B0b · /api/version responde');

    // Dos logins, cada uno con su espacio: (T1,S1) para el guardado,
    // (T2,S2) para la adopción. S1 y S2 quedan en inglés.
    const mk = async (email) => {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      return String(reg.setCookie).split(';')[0];
    };
    const ckT1 = await mk('titular1@t.dev'), ckS1 = await mk('espacio1@t.dev');
    const ckT2 = await mk('titular2@t.dev'), ckS2 = await mk('espacio2@t.dev');
    t(!!ckT1 && !!ckS1 && !!ckT2 && !!ckS2, 'B1 · los cuatro usuarios registran con cookie');

    let T1, S1, T2, S2;
    {
      const db = new DatabaseSync(dbPath);
      const id = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
      T1 = id('titular1@t.dev'); S1 = id('espacio1@t.dev'); T2 = id('titular2@t.dev'); S2 = id('espacio2@t.dev');
      db.exec("CREATE TABLE IF NOT EXISTS login_spaces (login_user_id INTEGER NOT NULL, space_user_id INTEGER NOT NULL, kind TEXT DEFAULT 'negocio', created_at TEXT, PRIMARY KEY (login_user_id, space_user_id))");
      db.prepare('INSERT INTO login_spaces (login_user_id, space_user_id, kind) VALUES (?, ?, ?)').run(T1, S1, 'negocio');
      db.prepare('INSERT INTO login_spaces (login_user_id, space_user_id, kind) VALUES (?, ?, ?)').run(T2, S2, 'negocio');
      db.prepare("UPDATE users SET lang = 'en' WHERE id IN (?, ?)").run(S1, S2);
      // El espacio S1 ya tiene su Instagram conectado (como el EN del dueño).
      db.prepare(`INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET ig_user_id = excluded.ig_user_id, ig_access_token = excluded.ig_access_token`)
        .run(S1, IG_USER, 'token-de-prueba');
      // El titular T1 existe como cuenta armada: tiene su fila de
      // settings (como el 12 en producción) — es la que recibe el
      // ig_page_id de la captura.
      db.prepare(`INSERT INTO settings (user_id, ig_user_id) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING`)
        .run(T1, IG_USER);
      // La huérfana del par 2: conexión real guardada bajo el ESPACIO.
      db.prepare(`INSERT INTO ig_ads_connections (user_id, suat, client_business_id, config_id, ig_account_ids, ig_accounts, fb_page_id, fb_page_name, ad_accounts, primary_ad_account_id, ad_currency, status, connected_at)
        VALUES (?, 'SUAT-HUERFANA', 'BIZ-H', 'cfg-posty-test', '[]', '[]', 'PAGE-HUERFANA', 'Página Huérfana', ?, '999888', 'USD', 'ok', datetime('now'))`)
        .run(S2, JSON.stringify([{ account_id: '999888', name: 'Cuenta Huérfana', currency: 'USD', account_status: 1 }]));
      db.close();
    }
    t(!!T1 && !!S1 && !!T2 && !!S2 && T1 !== S1, 'B2 · semilla: login + espacio vinculados, huérfana bajo el espacio 2', `${T1}/${S1}/${T2}/${S2}`);

    // ---- El guardado: el ESPACIO S1 conecta Ads (el caso del dueño).
    const go = await rawReq(PORT, '/api/ig/unified/go', 'hosta.test', ckS1);
    t(go.status === 302 && go.location.includes('facebook.com/v26.0/dialog/oauth'), 'B3 · /go desde el espacio redirige al diálogo FLB', String(go.status));
    const dlg = new URL(go.location);
    const state = dlg.searchParams.get('state') || '';
    fs.writeFileSync(expectFile, dlg.searchParams.get('redirect_uri') || '');
    const cb = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-DE-PRUEBA&state=${encodeURIComponent(state)}`, 'hosta.test', ckS1);
    t(cb.status === 302 && cb.location.includes('igads=ok'), 'B4 · la vuelta del espacio cae igads=ok (Meta confirmó)', cb.location.slice(0, 160));

    {
      const db = dbR();
      const rowT = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(T1);
      const rowS = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(S1);
      const setT = db.prepare('SELECT ig_page_id FROM settings WHERE user_id = ?').get(T1);
      if (!CONTROL) {
        t(!!rowT && rowT.primary_ad_account_id === '123456' && rowT.status === 'ok', 'B5 · [FIX] la fila quedó bajo el TITULAR (cuenta primaria + status ok)', rowT ? rowT.primary_ad_account_id + '/' + rowT.status : 'sin fila en el titular');
        t(!rowS, 'B6 · [FIX] ninguna fila bajo el espacio que conectó');
        t(!!setT && setT.ig_page_id === 'PAGE-TEST', 'B7 · [FIX] settings.ig_page_id quedó bajo el titular', setT ? setT.ig_page_id : 'sin settings');
      } else {
        t(!!rowS && rowS.primary_ad_account_id === '123456' && rowS.status === 'ok', 'B5c · control: la fila quedó bajo el ESPACIO (la huérfana del dueño, reproducida)');
        t(!rowT, 'B6c · control: el titular no tiene fila');
      }
      db.close();
    }

    // ---- La lectura: el estado se ve desde los DOS espacios.
    const cfgS = await req('GET', '/api/ads/config', null, ckS1);
    const cfgT = await req('GET', '/api/ads/config', null, ckT1);
    if (!CONTROL) {
      t(!!cfgS.json && !!cfgS.json.conexion && cfgS.json.conexion.ad_account_id === '123456', 'B8 · [FIX] /api/ads/config desde el ESPACIO lee la conexión', JSON.stringify(cfgS.json && cfgS.json.conexion).slice(0, 160));
      t(!!cfgT.json && !!cfgT.json.conexion && cfgT.json.conexion.ad_account_id === '123456', 'B9 · [FIX] /api/ads/config desde el TITULAR lee la misma conexión');
    } else {
      t(!!cfgS.json && cfgS.json.conexion === null, 'B8c · control: desde el espacio que conectó, la conexión es INVISIBLE (la pantalla del dueño)');
      t(!!cfgT.json && cfgT.json.conexion === null, 'B9c · control: desde el titular también es invisible');
    }

    // ---- La adopción: la huérfana del par 2 se vuelve visible sola.
    const cfgS2 = await req('GET', '/api/ads/config', null, ckS2);
    {
      const db = dbR();
      const rowT2 = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(T2);
      const rowS2 = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(S2);
      if (!CONTROL) {
        t(!!cfgS2.json && !!cfgS2.json.conexion && cfgS2.json.conexion.ad_account_id === '999888', 'B10 · [FIX] la huérfana se adopta al leer: el espacio la ve conectada', JSON.stringify(cfgS2.json && cfgS2.json.conexion).slice(0, 160));
        t(!!rowT2 && rowT2.primary_ad_account_id === '999888' && !rowS2, 'B11 · [FIX] la fila pasó al titular (UPDATE del user_id), sin copia bajo el espacio');
      } else {
        t(!!cfgS2.json && cfgS2.json.conexion === null, 'B10c · control: la huérfana sembrada sigue invisible');
        t(!rowT2 && !!rowS2, 'B11c · control: la fila sigue bajo el espacio, sin adoptar');
      }
      db.close();
    }

    // ---- /api/ads/boosts con la sesión del espacio: camino del titular.
    const boosts = await req('GET', '/api/ads/boosts', null, ckS2);
    t(boosts.status === 200 && !!boosts.json && boosts.json.ok === true, 'B12 · /api/ads/boosts responde ok desde el espacio (lee por el titular)', String(boosts.status));

    // ---- El error de Meta en el idioma de la cuenta.
    const errEn = await rawReq(PORT, '/api/ig/unified/callback?error=access_denied&state=sin-state', 'hosta.test', ckS1);
    const msgEn = decodeURIComponent((errEn.location.split('msg=')[1] || '').split('&')[0] || '');
    const errEs = await rawReq(PORT, '/api/ig/unified/callback?error=access_denied&state=sin-state', 'hosta.test', ckT1);
    const msgEs = decodeURIComponent((errEs.location.split('msg=')[1] || '').split('&')[0] || '');
    if (!CONTROL) {
      t(msgEn.includes('You denied access'), 'B13 · [FIX] el error al espacio EN sale en inglés', msgEn.slice(0, 80));
      t(msgEs.includes('Denegaste el acceso'), 'B14 · [FIX] el error a la cuenta ES sale en español', msgEs.slice(0, 80));
    } else {
      t(msgEn.includes('Denegaste el acceso'), 'B13c · control: el error al EN sale en español (la fuga, reproducida)', msgEn.slice(0, 80));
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
