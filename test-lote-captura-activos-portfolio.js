#!/usr/bin/env node
// LOTE CAPTURA-ACTIVOS-PORTFOLIO v1506 — diagnóstico 2026-12-03 00:43
// (el dueño filmando el video de Meta): la conexión de Ads guardaba
// SIN Página y SIN Instagram (fb_page_id '' · ig_account_ids []) y la
// puerta del impulso rechazaba al espacio EN con «Your Instagram
// isn't in your ad account yet», aunque el diálogo FLB había
// otorgado Página+IG explícitamente y Meta confirmó «connected».
//
// CAUSA (probada en código + producción):
// · La captura enumeraba Páginas/IG SOLO por /me/accounts con el
//   token del diálogo — un system user: ese borde solo devuelve las
//   Páginas ASIGNADAS al system user, y volvía vacío o sin
//   instagram_business_account (mismo fenómeno 18-19/11). La cuenta
//   publicitaria sí se capturaba: desde ADS-CAPTURA-CUENTA se
//   enumera por los bordes del NEGOCIO. Páginas/IG nunca recibieron
//   ese tratamiento.
// · La puerta del espacio comparaba el id de settings (grafo de
//   Instagram Login) contra los ids guardados (grafo de Meta):
//   espacios de nombres distintos, la comparación por id nunca
//   empareja (lección ADS-IG-RESOLUCION-VIVA: se empareja por
//   username). El titular nunca pasaba por esa comparación (su
//   login ES él): por eso el espacio ES impulsa hoy con la misma
//   fila vacía y el EN no.
//
// EL ARREGLO:
// · fetchClientAssets enumera Páginas/IG también por los bordes del
//   portfolio (/{biz}/owned_pages, /{biz}/client_pages,
//   /{biz}/instagram_accounts) — los mismos que el resolver del
//   creativo lee en vivo con este token en cada impulso — con
//   errores logueados (pagesError), nunca tragados.
// · La puerta del espacio verifica pertenencia por id O por
//   username (profiles.ig_username contra los usernames guardados).
// · Fila sin activos guardados (legado): la puerta resuelve en vivo
//   y la fila se auto-cura (adsBackfillActivos completa SOLO los
//   campos vacíos). Con activos guardados y sin coincidencia, la
//   guarda sigue cerrada: ese IG no fue otorgado.
//
// Control: CAPTURA_AP_CONTROL=1 contra la base v1505 → la captura
// guarda vacío y la puerta bloquea al espacio cuyo IG SÍ fue
// otorgado (el fallo de cámara del dueño).
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-captura-activos-portfolio.js
// (puerto: CAPTURA_AP_PORT, def. 35997)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.CAPTURA_AP_PORT || 35997);
const CONTROL = process.env.CAPTURA_AP_CONTROL === '1';
const ADMIN_TOKEN = 'testtoken-captura-ap';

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
  const ma = fs.readFileSync(path.join(ROOT, 'meta_ads.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const sello = CONTROL ? '20261105-v1505' : '20261105-v1507';
  const qv = CONTROL ? 'app.js?v=1075' : 'app.js?v=1077';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);
  const iFca = ma.indexOf('async function fetchClientAssets');
  const fca = iFca >= 0 ? ma.slice(iFca, iFca + 12000) : '';
  t(fca.length > 3000, 'A4 · fetchClientAssets se pudo extraer');
  const rd = bodyOf(srv, 'async function adsReadiness');
  t(rd.length > 500, 'A5 · adsReadiness se pudo extraer');
  if (!CONTROL) {
    t(fca.includes('owned_pages') && fca.includes('client_pages') && fca.includes('instagram_accounts'), 'A6 · [FIX] la captura enumera Páginas/IG por los bordes del portfolio');
    t(fca.includes('pagesError') && fca.includes('console.error'), 'A7 · [FIX] los errores de enumeración de Páginas se loguean y se devuelven (pagesError), no se tragan');
    t(rd.includes('perteneceA') && rd.includes('pubEspacio') && rd.includes('adsBackfillActivos'), 'A8 · [FIX] la puerta verifica por id o por username y auto-cura la fila vacía');
    t(srv.includes('function adsBackfillActivos'), 'A9 · [FIX] existe adsBackfillActivos (completa solo campos vacíos)');
  } else {
    t(!fca.includes('owned_pages'), 'A6c · control: la captura NO conoce los bordes del portfolio (solo /me/accounts)');
    t(!fca.includes('pagesError'), 'A7c · control: el error de /me/accounts se traga en silencio');
    t(rd.includes('idsT.has(String(igUserId))') && !rd.includes('perteneceA'), 'A8c · control: la puerta compara SOLO el id de settings contra ids del grafo de Meta');
    t(!srv.includes('adsBackfillActivos'), 'A9c · control: no hay auto-cura de filas vacías');
  }
}

// ---------------------------------------------------------------- Meta simulado
// Modela la noche del 2-3/12: /me/accounts con el token del diálogo
// vuelve VACÍO (las Páginas no están asignadas al system user) y los
// activos otorgados viven en los bordes del portfolio.
const STUB = `'use strict';
const fs = require('fs');
const realFetch = globalThis.fetch;
const EXPECT = process.env.MOCK_META_EXPECT_FILE || '';
const PAGESF = process.env.MOCK_META_PAGES_FILE || '';
function jres(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
const ACT = { id: 'act_123456', account_id: '123456', name: 'Cuenta Publicitaria Test', currency: 'USD', account_status: 1, business: { id: 'BIZ-TEST' } };
const IGS = [{ id: 'IG-ES-1', username: 'negocio.es' }, { id: 'IG-EN-1', username: 'negocio.en' }];
globalThis.fetch = async function (url, opts) {
  const u = String(url && url.url ? url.url : url);
  let p = null; try { p = new URL(u); } catch (e) {}
  const host = p ? p.hostname : ''; const pth = p ? p.pathname : '';
  if (host.includes('facebook.com') || host.includes('instagram.com')) {
    if (opts && String(opts.method || '').toUpperCase() === 'POST') {
      return jres({ error: { message: '(stub) escritura no modelada', type: 'OAuthException', code: 100 } }, 400);
    }
    if (pth.endsWith('/oauth/access_token')) {
      if (p.searchParams.get('code') === 'CODE-MALO') {
        return jres({ error: { message: 'Error validating verification code.', type: 'OAuthException', code: 100 } }, 400);
      }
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
    if (pth.endsWith('/me/accounts')) return jres({ data: [] });
    if (pth.endsWith('/BIZ-TEST/owned_pages')) {
      let pages = []; try { pages = JSON.parse(fs.readFileSync(PAGESF, 'utf8')); } catch (e) {}
      return jres({ data: pages });
    }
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
  console.log('— B · boot: captura por el portfolio, puerta por username y auto-cura —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'captura-activos-portfolio-'));
  const stubPath = path.join(tmpDir, 'stub-meta.js');
  const expectFile = path.join(tmpDir, 'expected-redirect.txt');
  const pagesFile = path.join(tmpDir, 'pages.json');
  fs.writeFileSync(stubPath, STUB);
  fs.writeFileSync(pagesFile, JSON.stringify([
    PAGINA_IG('PAGE-ES', 'Página ES', 'IG-ES-1', 'negocio.es'),
    PAGINA_IG('PAGE-EN', 'Página EN', 'IG-EN-1', 'negocio.en'),
  ]));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), NODE_PATH: NM,
    OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', ADMIN_TOKEN,
    DESTACADO_BOOST_ENABLED: '1',
    // El riel propio de Posty configurado, como en producción: sin
    // esto el endpoint frena en ads_no_configurado ANTES de la
    // puerta y el motivo ig_fuera nunca se observa.
    META_ADS_TOKEN: 'tok-posty-test', META_AD_ACCOUNT_ID: '123456',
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
  const filaDe = (uid) => { const db = dbR(); const r = db.prepare('SELECT * FROM ig_ads_connections WHERE user_id = ?').get(uid); db.close(); return r; };
  const boostsDe = (uid) => { const db = dbR(); const r = db.prepare("SELECT COUNT(*) AS n FROM ad_boosts WHERE user_id = ? AND status IN ('pending','active')").get(uid); db.close(); return Number(r.n || 0); };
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
    const ckT = await mk('titular@t.dev'), ckE = await mk('espacio@t.dev'), ckF = await mk('fuera@t.dev');
    let T, E, F, postE, postF, postT;
    {
      const db = dbW();
      const id = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
      T = id('titular@t.dev'); E = id('espacio@t.dev'); F = id('fuera@t.dev');
      db.prepare("INSERT INTO login_spaces (login_user_id, space_user_id, kind) VALUES (?, ?, 'negocio'), (?, ?, 'negocio')").run(T, E, T, F);
      const prof = (uid, ig) => db.prepare(`INSERT INTO profiles (user_id, ig_username) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username`).run(uid, ig);
      prof(T, 'negocio.es'); prof(E, 'negocio.en'); prof(F, 'negocio.fuera');
      // Los ids de settings son del grafo de Instagram Login: a
      // propósito DISTINTOS de los ids del grafo de Meta (IG-ES-1 /
      // IG-EN-1) — el cruce válido entre grafos es el username.
      const set = (uid, igid) => db.prepare(`INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, 'tok')
        ON CONFLICT(user_id) DO UPDATE SET ig_user_id = excluded.ig_user_id`).run(uid, igid);
      set(T, 'IGLOGIN-ES'); set(E, 'IGLOGIN-EN'); set(F, 'IGLOGIN-FUERA');
      const ins = db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, published_at, ig_media_id, scheduled_at) VALUES (?, '/media/x.jpg', 'post', 'published', '2026-12-01T12:00:00', ?, NULL)`);
      postE = Number(ins.run(E, 'MEDIA-EN-1').lastInsertRowid);
      postF = Number(ins.run(F, 'MEDIA-FUERA-1').lastInsertRowid);
      postT = Number(ins.run(T, 'MEDIA-ES-1').lastInsertRowid);
      db.close();
    }
    t(!!T && !!E && !!F && postE && postF && postT, 'B1 · semilla: titular + espacio otorgado (negocio.en) + espacio NO otorgado (negocio.fuera)', `${T}/${E}/${F}`);

    // ---------- CAPTURA · el diálogo otorga Página+IG; /me/accounts vacío ----------
    const st1 = await goFlow(ckT);
    const cb1 = await rawReq(PORT, `/api/ig/unified/callback?code=CODE-1&state=${encodeURIComponent(st1)}`, 'hosta.test', ckT);
    t(cb1.status === 302 && cb1.location.includes('igads=ok'), 'B2 · la conexión del titular completa (igads=ok)', cb1.location.slice(0, 120));
    const row = filaDe(T);
    if (!CONTROL) {
      const igIds = JSON.parse(row.ig_account_ids || '[]');
      const igAccs = JSON.parse(row.ig_accounts || '[]');
      t(row.fb_page_id === 'PAGE-ES', 'B3 · [FIX] la Página quedó guardada: la del IG del titular, elegida por username entre las del portfolio', row.fb_page_id);
      t(igIds.includes('IG-ES-1') && igIds.includes('IG-EN-1'), 'B4 · [FIX] ig_account_ids trae AMBOS IG otorgados en el diálogo', row.ig_account_ids);
      t(igAccs.some(a => a.username === 'negocio.en' && a.id === 'IG-EN-1' && a.page_id === 'PAGE-EN'), 'B5 · [FIX] ig_accounts trae el detalle por cuenta (id + username + Página)', row.ig_accounts.slice(0, 200));
    } else {
      t(row.fb_page_id === '' && row.ig_account_ids === '[]' && row.ig_accounts === '[]', 'B3c · control: la captura guarda SIN Página y SIN IG (el fallo de producción, con la cuenta publicitaria sí capturada)', `${row.fb_page_id}|${row.ig_account_ids}|${row.primary_ad_account_id}`);
    }

    // ---------- PUERTA · el espacio cuyo IG fue otorgado impulsa ----------
    const impE = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postE, montoUSD: 20 }, ckE);
    if (!CONTROL) {
      t(!(impE.json && impE.json.motivo === 'ig_fuera_de_cuenta_publicitaria'), 'B6 · [FIX] el espacio EN (su IG fue el otorgado) PASA la puerta: la pertenencia se verificó por username', JSON.stringify(impE.json || {}).slice(0, 200));
    } else {
      t(impE.json && impE.json.motivo === 'ig_fuera_de_cuenta_publicitaria', 'B6c · control: el espacio EN queda bloqueado por la puerta aunque su IG fue otorgado (el error de cámara)', JSON.stringify(impE.json || {}).slice(0, 200));
    }
    t(boostsDe(E) === 0, 'B7 · el intento del espacio no creó ningún impulso activo/pendiente (nada se gastó en el stub)', '');

    // ---------- GUARDA · el espacio cuyo IG NO fue otorgado sigue bloqueado ----------
    const impF = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postF, montoUSD: 20 }, ckF);
    t(impF.status === 409 && impF.json && impF.json.motivo === 'ig_fuera_de_cuenta_publicitaria', 'B8 · GUARDA intacta: el espacio con un IG NO otorgado sigue sin poder impulsar', JSON.stringify(impF.json || {}).slice(0, 200));

    // ---------- TITULAR · nunca pasó por la comparación (como hoy en producción) ----------
    const impT = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postT, montoUSD: 20 }, ckT);
    t(!(impT.json && impT.json.motivo === 'ig_fuera_de_cuenta_publicitaria'), 'B9 · el titular impulsa por su riel sin pasar por la comparación de espacios (el ES de producción)', JSON.stringify(impT.json || {}).slice(0, 200));

    // ---------- LEGADO · fila vacía como la de producción: auto-cura en la puerta ----------
    {
      const db = dbW();
      db.prepare(`UPDATE ig_ads_connections SET ig_account_ids = '[]', ig_accounts = '[]', fb_page_id = '', fb_page_name = '' WHERE user_id = ?`).run(T);
      db.close();
    }
    const impE2 = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postE, montoUSD: 20 }, ckE);
    const row2 = filaDe(T);
    if (!CONTROL) {
      t(!(impE2.json && impE2.json.motivo === 'ig_fuera_de_cuenta_publicitaria'), 'B10 · [FIX] con la fila legada vacía, la puerta resuelve EN VIVO y el espacio otorgado pasa', JSON.stringify(impE2.json || {}).slice(0, 200));
      const igIds2 = JSON.parse(row2.ig_account_ids || '[]');
      t(igIds2.includes('IG-EN-1') && row2.fb_page_id === 'PAGE-ES', 'B11 · [FIX] la fila quedó AUTO-CURADA: IGs y Página completados desde el portfolio', `${row2.fb_page_id}|${row2.ig_account_ids}`);
      const impF2 = await req('POST', '/api/ads/billetera/impulsar', { posteoId: postF, montoUSD: 20 }, ckF);
      t(impF2.status === 409 && impF2.json && impF2.json.motivo === 'ig_fuera_de_cuenta_publicitaria', 'B12 · [FIX] tras la auto-cura, el espacio NO otorgado sigue bloqueado (ahora desde la fila curada)', JSON.stringify(impF2.json || {}).slice(0, 200));
    } else {
      t(impE2.json && impE2.json.motivo === 'ig_fuera_de_cuenta_publicitaria' && row2.ig_account_ids === '[]', 'B10c · control: con la fila legada vacía no hay resolución en vivo ni auto-cura: el espacio otorgado sigue bloqueado', JSON.stringify(impE2.json || {}).slice(0, 200));
    }
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  t(fs.existsSync(path.join(ROOT, 'data')) === dataDirAntes, 'B13 · el boot no creó data/ en el árbol');
}

(async () => {
  parteA();
  await parteB();
  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  if (fails.length) { console.log('FALLAS:\n- ' + fails.join('\n- ')); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('ERROR FATAL:', e); process.exit(2); });
