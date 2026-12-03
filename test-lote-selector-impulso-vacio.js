#!/usr/bin/env node
// LOTE SELECTOR-IMPULSO-VACIO v1508 — la noche del 3/12, 01:35 ART:
// el dueño, en su cuenta ES (titular), con la conexión de Ads sana
// (guardada 04:08 UTC: Page «Posty ES», IG posty.communitymanager
// usable_en_cuenta:true, cuenta Posty, SUAT presente) abrió la
// pestaña Ads → «Boost a post» → «Choose a post to boost» y el
// selector volvió VACÍO («No posts yet — When you publish, your posts
// appear here to boost»), con la lista «Your boosts» de la misma
// pantalla mostrando el boost 25 (filas de la base). La cuenta tenía
// 11 posteos publicados vivos (846/847 del 2/12 verificados en
// Instagram; la tabla local pasa la consulta del endpoint con 11
// filas: published + ig_media_id + no story + ig_state != archived_ext).
//
// EL MECANISMO (código, server.js): el selector se alimenta de
// GET /api/ads/billetera/elegibles (y su hermana /feed para la
// grilla). La lista = filas locales + filtro de vivos de v867
// (filtrarPosteosVivos sobre idsVivosEnFeed) + complemento solo-IG
// (igMediaParaPicker → fetchUserMedia, fail-closed a []). Las dos
// piezas que dependen de la API leen el borde /{settings.ig_user_id}/media
// de graph.instagram.com con las credenciales de Instagram Login del
// espacio — NO la conexión de Ads (grafo Meta) ni la fuente del feed
// de la app. Cuando ese borde responde OK con un conjunto de ids que
// NO contiene los ig_media_id locales (respuesta vacía incluida:
// data:[] ⇒ ids vacío + completo:true), filtrarPosteosVivos trata la
// ausencia como definitiva (completo ⇒ cae todo ausente) y borra las
// 11 filas; el complemento solo-IG vuelve [] y el selector queda en
// cero con todo lo demás sano. elegiblesParaAds no vacía una lista
// sana y la puerta (adsReadiness) no interviene en la lista: el
// vaciado ocurre exactamente en esa costura.
//
// EL ARREGLO (solo server.js, la función pura compartida): guarda de
// divergencia en filtrarPosteosVivos — una lectura COMPLETA que no
// intersecta NINGÚN ig_media_id local juzgable no está leyendo el
// feed de esta cuenta en este espacio de ids: no puede podar y manda
// la tabla local (la doctrina fail-open de ok:false, v846/v867; la
// misma fuente que el dueño ve publicada en su feed/perfil). La
// exclusión exacta de v867 sigue intacta cuando la lectura SÍ lee la
// cuenta (intersección ≥ 1). La guarda cubre a los 5 consumidores del
// par (elegibles, feed, buscar, mejor-posteo, recommendations y la
// push semanal) sin tocar la puerta de pertenencia ni el riel de
// creación (POST /api/ads/billetera/impulsar no usa esta lista: toma
// el posteo por id de la tabla local y pasa por adsReadiness).
//
// SEGUNDA PIEZA DEL LOTE (§D, dato de producción 01:47–01:52 ART):
// tras la desconexión posterior al video, dos callbacks del espacio
// EN (04:32:11 y 04:33:25 UTC, ya con v1507 vivo) cayeron en
// pareja_cruzada y la conexión no se volvió a guardar. El conjunto
// que la validación de v1507 compara es el ENUMERADO por el SUAT
// fresco (assets.igAccounts + IG vinculados de las Páginas
// enumeradas) — y la enumeración de producción no ve el IG inglés:
// la fila guardada a las 04:08 UTC trajo SOLO el IG español aunque
// el inglés ya era activo del portfolio (visibilidad por asignación
// del system user, la misma trampa que v1506 documentó en
// /me/accounts). Definición del lote: la conexión es DEL LOGIN (se
// guarda bajo el titular desde v1503); si el IG vinculado a la
// Página capturada es el de OTRO ESPACIO DEL MISMO LOGIN (los
// profiles del titular y de sus espacios en login_spaces), la
// pareja es de la familia y SE ACEPTA — no se rechaza, así que no
// hace falta mensaje de «elegiste el Instagram de tu otra cuenta»:
// el rechazo con ese texto no aplica a un caso aceptado. La guarda
// sigue frenando el IG genuinamente ajeno (el que no es de ningún
// espacio del login ni está entre los activos otorgados), con el
// mensaje y el evento de siempre (§D lo prueba en los dos árboles).
// Nota de alcance: aceptar el guardado no mete el IG del espacio en
// la fila (su id de grafo Meta no lo ve la enumeración y no se
// fabrica); la puerta de impulso de ese espacio sigue arbitrando
// contra los activos guardados, como la dejó v1506.
//
// Control: SELECTOR_IV_CONTROL=1 contra la base v1507 → reproduce la
// noche (elegibles y feed en cero con la conexión sana modelada) y
// el ofrecimiento de medios ajenos como solo-IG en el escenario
// foráneo; el escenario v867 pasa igual en los dos árboles.
// Uso: NODE_PATH=/home/hatch/workspace/posta/node_modules node test-lote-selector-impulso-vacio.js
// (puerto: SELECTOR_IV_PORT, def. 35997)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');

const ROOT = __dirname;
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = Number(process.env.SELECTOR_IV_PORT || 35997);
const CONTROL = process.env.SELECTOR_IV_CONTROL === '1';

let pass = 0, fail = 0;
const fails = [];
function t(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; fails.push(name); console.log('  ✗', name, extra !== undefined ? ':: ' + String(extra).slice(0, 300) : ''); }
}

// ---------------------------------------------------------------- A · estática
function parteA() {
  console.log('— A · fuentes —');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const sello = CONTROL ? '20261105-v1507' : '20261105-v1508';
  const qv = CONTROL ? 'app.js?v=1077' : 'app.js?v=1078';
  t(srv.includes(`const BUILD_ID = '${sello}';`), `A1 · BUILD_ID ${sello} en server.js`);
  t(app.includes(`const PZ_BUILD = '${sello}';`), `A2 · PZ_BUILD ${sello} en app.js (paridad)`);
  t(idx.includes(qv), `A3 · ${qv} en el index ES`);
  const i = srv.indexOf('function filtrarPosteosVivos(rows, vivo)');
  t(i >= 0, 'A4 · filtrarPosteosVivos existe en server.js');
  const cuerpo = i >= 0 ? srv.slice(i, i + 4200) : '';
  if (!CONTROL) {
    t(cuerpo.includes('Guarda de divergencia') && cuerpo.includes('interseccion === 0') && cuerpo.includes('juzgables > 0'), 'A5 · [FIX] la guarda de divergencia está en filtrarPosteosVivos (completo + intersección vacía ⇒ no poda)');
    t(cuerpo.includes('if (vivo.completo) return false;'), 'A6 · la exclusión exacta de v867 sigue en la función (ausente con feed agotado cae, cuando la lectura lee la cuenta)');
  } else {
    t(!cuerpo.includes('Guarda de divergencia') && !cuerpo.includes('interseccion'), 'A5c · control: la base no conoce la guarda de divergencia');
    t(cuerpo.includes('if (vivo.completo) return false;'), 'A6c · control: la exclusión de v867 es la única regla con feed agotado');
  }
  // La puerta y el riel de creación no se tocan en ningún árbol: sus
  // marcas siguen donde estaban.
  t(srv.includes("code: 'ig_fuera_de_cuenta_publicitaria'") && srv.includes('async function adsReadiness(userId)'), 'A7 · la puerta adsReadiness y su código de pertenencia están intactos');
  t(srv.includes("app.post('/api/ads/billetera/impulsar'"), 'A8 · el riel de creación por detalle (POST /api/ads/billetera/impulsar) sigue presente');
  // La regla hermana del callback (v1508): la validación de pareja
  // conoce la familia del login; el IG de la Página que es de un
  // espacio hermano ya no cuenta como cruzada.
  if (!CONTROL) {
    t(srv.includes('const _familiaCb') && srv.includes('igPaginaDeLaFamilia') && /!perfilEntreActivos && !igPaginaDeLaFamilia/.test(srv), 'A9 · [FIX] el callback acepta el IG de la Página si es de un espacio hermano del mismo login');
    t(srv.includes("SELECT space_user_id FROM login_spaces WHERE login_user_id = ?") && srv.includes('pzAdsTitularId(uid)'), 'A10 · [FIX] la familia sale de login_spaces + profiles, anclada en el titular');
  } else {
    t(!srv.includes('igPaginaDeLaFamilia') && srv.includes('const perfilEntreActivos'), 'A9c · control: la base valida solo contra el conjunto enumerado (v1507)');
  }
  t(srv.includes('const perfilEntreActivos') && srv.includes("(assets.igAccounts || []).some(a => _normUserCb(a && a.username) === pubUserCb)"), 'A11 · la regla v1507 (perfil entre los activos enumerados) sigue intacta');
}

// ---------------------------------------------------------------- B · la función pura (VM)
function parteB() {
  console.log('— B · filtrarPosteosVivos (VM, extraída del server.js real) —');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const m = srv.match(/function filtrarPosteosVivos\(rows, vivo\) \{[\s\S]*?\n\}/);
  t(!!m, 'B0 · filtrarPosteosVivos extraíble');
  if (!m) return;
  const ctx = { Set };
  vm.createContext(ctx);
  vm.runInContext(m[0] + '\nthis.__f = filtrarPosteosVivos;', ctx);
  const filtrar = ctx.__f;
  const R = (id, mid, pub) => ({ id, ig_media_id: mid, published_at: pub || '2026-12-01T00:00:00.000Z' });
  const locales = [R(1, 'M-1', '2026-12-02T22:00:00.000Z'), R(2, 'M-2', '2026-12-01T22:00:00.000Z'), R(3, 'M-3', '2026-11-30T22:00:00.000Z')];
  // La noche: el borde responde OK sin un solo medio (data:[]).
  const vacia = { ok: true, ids: new Set(), completo: true, masAntiguo: null };
  // Cuenta/espacio ajeno: el borde responde OK con ids de otro feed.
  const ajena = { ok: true, ids: new Set(['OTRO-1', 'OTRO-2']), completo: true, masAntiguo: '2026-12-02T00:00:00+0000' };
  if (!CONTROL) {
    t(filtrar(locales, vacia).length === 3, 'B1 · [FIX] lectura completa VACÍA (la noche): la tabla local manda, el selector no se vacía');
    t(filtrar(locales, ajena).length === 3, 'B2 · [FIX] lectura completa AJENA (sin intersección): la tabla local manda');
  } else {
    t(filtrar(locales, vacia).length === 0, 'B1c · control: lectura completa vacía ⇒ el filtro vacía la lista (la noche, reproducida)');
    t(filtrar(locales, ajena).length === 0, 'B2c · control: lectura completa ajena ⇒ el filtro vacía la lista');
  }
  // v867 intacto: la lectura SÍ lee la cuenta (intersecta) y un local
  // archivado en IG no está en el conjunto ⇒ cae; los vivos quedan.
  const parcial = { ok: true, ids: new Set(['M-1', 'M-3']), completo: true, masAntiguo: '2026-11-30T22:00:00+0000' };
  const outP = filtrar(locales, parcial);
  t(outP.length === 2 && outP.every((r) => r.ig_media_id !== 'M-2'), 'B3 · v867 intacto: con intersección, el ausente (archivado) cae y los vivos quedan', JSON.stringify(outP.map((r) => r.ig_media_id)));
  // Página llena (completo:false): la guarda no aplica; mandan las
  // reglas de siempre (lo más viejo que la página se conserva; el
  // reciente ausente cae; sin published_at cae).
  const pag = { ok: true, ids: new Set(['M-1']), completo: false, masAntiguo: '2026-11-01T00:00:00+0000' };
  const outPag = filtrar([R(1, 'M-1'), R(2, 'ZZZ', '2026-09-15T00:00:00.000Z'), R(3, 'YYY', '2026-11-09T00:00:00.000Z')], pag);
  t(outPag.map((r) => r.id).join(',') === '1,2', 'B4 · página llena sin intersección parcial: viejo conservado, reciente ausente cae (regla v867 intacta)', JSON.stringify(outPag.map((r) => r.id)));
  // Fallbacks de siempre.
  t(filtrar(locales, { ok: false }).length === 3, 'B5 · ok:false no excluye nada');
  t(filtrar(locales, null).length === 3, 'B6 · vivo=null no excluye nada');
  t(filtrar([R(1, 'demo_9'), R(2, '')], vacia).length === 2, 'B7 · demo_ y sin ig_media_id no se tocan ni con lectura divergente');
  t(JSON.stringify(filtrar(null, vacia)) === '[]', 'B8 · rows=null → []');
  const copia = locales.slice();
  filtrar(copia, parcial);
  t(copia.length === 3, 'B9 · no muta el array de entrada');
}

// ---------------------------------------------------------------- C · boot HTTP
const STUB = `'use strict';
const fs = require('fs');
const realFetch = globalThis.fetch;
const MEDIAF = process.env.MOCK_IG_MEDIA_FILE || '';
function jres(obj, status) { return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
const readMedia = () => { try { const v = JSON.parse(fs.readFileSync(MEDIAF, 'utf8')); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
globalThis.fetch = async function (url, opts) {
  const u = String(url && url.url ? url.url : url);
  let p = null; try { p = new URL(u); } catch (e) {}
  const host = p ? p.hostname : ''; const pth = p ? p.pathname : '';
  if (host.includes('instagram.com') || host.includes('facebook.com')) {
    if (opts && String(opts.method || '').toUpperCase() === 'POST') {
      return jres({ error: { message: '(stub) escritura no modelada', type: 'OAuthException', code: 100 } }, 400);
    }
    if (pth.endsWith('/media')) return jres({ data: readMedia() });
    return jres({ data: [] });
  }
  return realFetch(url, opts);
};
`;
const MEDIO = (id, ts, cap) => ({
  id, timestamp: ts, caption: cap || ('Posteo ' + id), media_type: 'IMAGE',
  media_url: 'https://cdn.test/' + id + '.jpg', thumbnail_url: 'https://cdn.test/' + id + '.jpg',
  like_count: 10, comments_count: 2, permalink: 'https://www.instagram.com/p/' + id + '/',
});

async function parteC() {
  console.log('— C · boot: la noche modelada (conexión sana, borde divergente) —');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'selector-impulso-vacio-'));
  const stubPath = path.join(tmpDir, 'stub-ig.js');
  const mediaFile = path.join(tmpDir, 'media.json');
  fs.writeFileSync(stubPath, STUB);
  fs.writeFileSync(mediaFile, '[]');
  const setMedia = (arr) => fs.writeFileSync(mediaFile, JSON.stringify(arr));
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir,
    MEDIA_DIR: path.join(tmpDir, 'media'), NODE_PATH: NM,
    OPENAI_API_KEY: 'sk-test', GEMINI_API_KEY: 'gem-test',
    ADMIN_TOKEN: 'test-admin-token',
    META_ADS_TOKEN: 'casa-token', META_AD_ACCOUNT_ID: 'act_123456',
    META_APP_ID: '1234567890', META_APP_SECRET: 'test-secret',
    IG_APP_ID: '987654321', IG_APP_SECRET: 'ig-secret',
    DESTACADO_BOOST_ENABLED: '1',
    META_FLB_CONFIG_ID: 'cfg-posty-test',
    META_FLB_APP_ID: 'FBAPP999', META_FLB_APP_SECRET: 'fb-secret-test',
    MOCK_IG_MEDIA_FILE: mediaFile,
  };
  const child = spawn(process.execPath, ['--require', stubPath, 'server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += String(d); });
  child.stderr.on('data', (d) => { bootLog += String(d); });
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = path.join(tmpDir, 'posta.db');
  async function req(method, p, body, cookie) {
    const r = await fetch(`http://127.0.0.1:${PORT}${p}`, {
      method, redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const txt = await r.text();
    let json = null; try { json = JSON.parse(txt); } catch ( e) {}
    return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
  }
  try {
    let up = false;
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/api/version`); if (r.ok) { up = true; break; } } catch (e) {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    t(up, 'C0 · el boot levanta', bootLog.slice(-300));
    if (!up) throw new Error('sin boot');
    const sello = CONTROL ? '20261105-v1507' : '20261105-v1508';
    const ver = await req('GET', '/api/version');
    t(ver.json && ver.json.build === sello, `C1 · /api/version = ${sello}`, ver.json && ver.json.build);

    const reg = await req('POST', '/api/auth/register', { email: 'dueno@t.dev', password: 'secreta123' });
    const ck = String(reg.setCookie).split(';')[0];
    t(!!ck && ck.includes('='), 'C2 · registro del titular con sesión');
    let U;
    const postIds = {};
    {
      const db = new DatabaseSync(dbPath);
      U = db.prepare('SELECT id FROM users WHERE email = ?').get('dueno@t.dev').id;
      db.prepare(`INSERT INTO profiles (user_id, ig_username, ig_connected) VALUES (?, 'negocio.es', 1)
        ON CONFLICT(user_id) DO UPDATE SET ig_username = excluded.ig_username, ig_connected = 1`).run(U);
      db.prepare(`INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, 'IGUSER-ES', 'tok-es')
        ON CONFLICT(user_id) DO UPDATE SET ig_user_id = excluded.ig_user_id, ig_access_token = excluded.ig_access_token`).run(U);
      // La conexión de Ads SANA de la noche (como la guardó v1506 a
      // las 04:08 UTC): SUAT, cuenta primaria, Página y el IG del
      // perfil entre los activos, usable en la cuenta.
      db.prepare(`INSERT INTO ig_ads_connections (user_id, suat, client_business_id, config_id, ig_account_ids, fb_page_id, fb_page_name, ad_accounts, primary_ad_account_id, ad_currency, status, ig_accounts)
        VALUES (?, 'SUAT-TEST', 'BIZ-TEST', 'cfg-posty-test', '["IGMETA-ES"]', 'PAGE-ES', 'Posty ES', '[{"account_id":"act_123456","name":"Posty","currency":"USD"}]', 'act_123456', 'USD', 'ok', '[{"id":"IGMETA-ES","username":"negocio.es","page_id":"PAGE-ES","page_name":"Posty ES","usable_en_cuenta":true}]')`).run(U);
      const ins = db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, published_at, ig_media_id, media_type, week_key, cover_path, ig_state)
        VALUES (?, '/media/x.jpg', ?, 'published', ?, ?, ?, '2026-11-30', ?, 'live')`);
      postIds.p1 = Number(ins.run(U, 'Posteo uno', '2026-12-02T22:00:00.000Z', 'M-1', 'image', '').lastInsertRowid);
      postIds.p2 = Number(ins.run(U, 'Posteo dos', '2026-12-01T22:00:00.000Z', 'M-2', 'video', '/media/cover.jpg').lastInsertRowid);
      postIds.p3 = Number(ins.run(U, 'Posteo tres', '2026-11-30T22:00:00.000Z', 'M-3', 'carousel', '').lastInsertRowid);
      // Higiene que el SQL ya excluye en todo escenario: story y archivado externo.
      ins.run(U, 'Story', '2026-12-02T03:00:00.000Z', 'M-4', 'story', '');
      const insArc = db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, published_at, ig_media_id, media_type, week_key, cover_path, ig_state)
        VALUES (?, '/media/x.jpg', 'Archivado', 'published', '2026-11-20T22:00:00.000Z', 'M-5', 'image', '2026-11-16', '', 'archived_ext')`);
      insArc.run(U);
      const met = db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, 1, 0, 0)');
      met.run(postIds.p1, 1499, 40); met.run(postIds.p2, 800, 25); met.run(postIds.p3, 300, 12);
      db.close();
    }
    t(!!U && postIds.p1 && postIds.p2 && postIds.p3, 'C3 · semilla: titular + conexión sana + 3 posteos publicados vivos (+ story y archivado excluidos por SQL)');
    const localesDe = (j) => (j && Array.isArray(j.elegibles) ? j.elegibles : []).filter((e) => e && e.post_id).map((e) => String(e.ig_media_id)).sort();
    const soloIgDe = (j) => (j && Array.isArray(j.elegibles) ? j.elegibles : []).filter((e) => e && e.solo_ig).map((e) => String(e.ig_media_id)).sort();

    // ---------- LA NOCHE: el borde responde OK sin un solo medio ----------
    setMedia([]);
    const eN = await req('GET', '/api/ads/billetera/elegibles?incluir_impulsados=1', null, ck);
    const fN = await req('GET', '/api/ads/billetera/feed', null, ck);
    t(eN.json && eN.json.ok === true && eN.json.ads_ready === true, 'C4 · la noche: la compuerta responde lista (ads_ready) — la conexión modelada está sana', JSON.stringify(eN.json && { ok: eN.json.ok, ads_ready: eN.json.ads_ready, motivo: eN.json.motivo }));
    t(eN.json && eN.json.conexion && eN.json.conexion.ig_username === 'negocio.es', 'C5 · la noche: el detalle de la conexión viaja (IG del perfil, como a las 04:08 UTC)');
    if (!CONTROL) {
      t(JSON.stringify(localesDe(eN.json)) === JSON.stringify(['M-1', 'M-2', 'M-3']), 'C6 · [FIX] la noche (borde vacío): el selector lista los 3 posteos publicados del dueño', JSON.stringify(eN.json && eN.json.elegibles));
      t(fN.json && fN.json.total === 3, 'C7 · [FIX] la noche (borde vacío): la grilla /feed trae los 3 posteos', JSON.stringify(fN.json && { total: fN.json.total }));
    } else {
      t(localesDe(eN.json).length === 0 && (eN.json.elegibles || []).length === 0, 'C6c · control: la noche reproducida — elegibles VACÍO con la conexión sana', JSON.stringify(eN.json && eN.json.elegibles));
      t(fN.json && fN.json.total === 0, 'C7c · control: la noche reproducida — /feed total 0', JSON.stringify(fN.json && { total: fN.json.total }));
    }

    // ---------- FORÁNEO: el borde responde OK con medios de otra cuenta ----------
    setMedia([MEDIO('OTRO-1', '2026-12-02T20:00:00+0000'), MEDIO('OTRO-2', '2026-12-01T20:00:00+0000')]);
    const eF = await req('GET', '/api/ads/billetera/elegibles?incluir_impulsados=1', null, ck);
    if (!CONTROL) {
      t(JSON.stringify(localesDe(eF.json)) === JSON.stringify(['M-1', 'M-2', 'M-3']), 'C8 · [FIX] borde foráneo: el selector lista los posteos PROPIOS (la lectura divergente no poda)', JSON.stringify(localesDe(eF.json)));
    } else {
      t(localesDe(eF.json).length === 0 && JSON.stringify(soloIgDe(eF.json)) === JSON.stringify(['OTRO-1', 'OTRO-2']), 'C8c · control: borde foráneo — los propios caen y el selector ofrece los medios AJENOS como solo-IG', JSON.stringify(eF.json && eF.json.elegibles));
    }

    // ---------- v867: el borde lee LA cuenta; un posteo ya no está (archivado) ----------
    setMedia([MEDIO('M-1', '2026-12-02T22:00:00+0000'), MEDIO('M-3', '2026-11-30T22:00:00+0000')]);
    const eV = await req('GET', '/api/ads/billetera/elegibles?incluir_impulsados=1', null, ck);
    const fV = await req('GET', '/api/ads/billetera/feed', null, ck);
    t(JSON.stringify(localesDe(eV.json)) === JSON.stringify(['M-1', 'M-3']), 'C9 · v867 intacto en vivo: con la lectura leyendo la cuenta, el archivado (M-2) cae y los vivos quedan', JSON.stringify(localesDe(eV.json)));
    t(fV.json && fV.json.total === 2, 'C10 · v867 intacto en vivo: /feed trae solo los 2 vivos', JSON.stringify(fV.json && { total: fV.json.total }));
    t(!localesDe(eV.json).includes('M-4') && !localesDe(eV.json).includes('M-5'), 'C11 · higiene intacta: la story y el archivado externo nunca entran al selector');
  } catch (e) {
    t(false, 'C · excepción en el boot', e && e.message);
  } finally {
    try { child.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

// ---------------------------------------------------------------- D · el callback: hermano (04:32) y ajeno
const FLB_STUB = `
const fs = require('fs');
const F = (n, d) => { try { return JSON.parse(fs.readFileSync(process.env.FLB_DIR + '/' + n, 'utf8')); } catch (e) { return d; } };
const ACTS = [{ id: 'act_29027789776849841', account_id: '29027789776849841', account_status: 1, currency: 'USD', business: { id: 'BIZ1' } }];
const realFetch = global.fetch;
global.fetch = async function (url, opts) {
  const u = String(url);
  if (u.includes('graph.instagram.com')) return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (!u.includes('facebook.com')) return realFetch(url, opts);
  const pth = new URL(u).pathname;
  const j = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  if (pth.endsWith('/oauth/access_token')) {
    const got = new URL(u).searchParams.get('redirect_uri') || '';
    let exp = ''; try { exp = fs.readFileSync(process.env.FLB_DIR + '/EXPECT', 'utf8').trim(); } catch (e) {}
    if (exp && got !== exp) return j({ error: { message: 'redirect_uri mismatch: ' + got + ' vs ' + exp, code: 100 } });
    return j({ access_token: 'SUAT-1', token_type: 'bearer' });
  }
  if (pth === '/v26.0/me/businesses' || pth.endsWith('/me/businesses')) return j({ data: [{ id: 'BIZ1', name: 'Posty CM' }] });
  if (pth.endsWith('/me/adaccounts')) return j({ data: ACTS });
  if (pth.endsWith('/owned_ad_accounts')) return j({ data: ACTS });
  if (pth.endsWith('/client_ad_accounts')) return j({ data: [] });
  if (pth.endsWith('/me/accounts')) return j({ data: F('ME.json', []) });
  if (pth.endsWith('/owned_pages')) return j({ data: F('OWNED.json', []) });
  if (pth.endsWith('/client_pages')) return j({ data: [] });
  if (pth.endsWith('/instagram_accounts')) return j({ data: pth.includes('/act_') ? F('ACTIGS.json', []) : F('BIZIGS.json', []) });
  if (pth.endsWith('/me')) return j({ id: 'SU-1', name: 'Posty CM' });
  return j({ data: [] });
};
`;
async function parteD() {
  console.log('— D · callback unificado: el IG de la Página es de un espacio hermano (04:32) vs ajeno —');
  const http = require('node:http');
  const { DatabaseSync } = require('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sel-iv-d-'));
  const flbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sel-iv-flb-'));
  const PORT = 35999;
  const BASE = `http://127.0.0.1:${PORT}`;
  fs.writeFileSync(path.join(flbDir, 'stub.js'), FLB_STUB);
  const setEsc = (me, owned, bizigs, actigs) => {
    fs.writeFileSync(path.join(flbDir, 'ME.json'), JSON.stringify(me));
    fs.writeFileSync(path.join(flbDir, 'OWNED.json'), JSON.stringify(owned));
    fs.writeFileSync(path.join(flbDir, 'BIZIGS.json'), JSON.stringify(bizigs));
    fs.writeFileSync(path.join(flbDir, 'ACTIGS.json'), JSON.stringify(actigs));
  };
  const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, NODE_ENV: 'test', PUBLIC_BASE_URL: BASE,
    FB_APP_ID: '1234567890', FB_APP_SECRET: 'secret-de-prueba',
    META_FLB_CONFIG_ID: 'cfg-posty-test', META_FLB_APP_ID: 'FBAPP999', META_FLB_APP_SECRET: 'fb-secret-test',
    META_ADS_REDIRECT_URI: '', META_GRAPH_VERSION: 'v26.0',
    FLB_DIR: flbDir,
  };
  const child = spawn(process.execPath, ['--require', path.join(flbDir, 'stub.js'), path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let bootLog = '';
  child.stdout.on('data', (d) => { bootLog += d; });
  child.stderr.on('data', (d) => { bootLog += d; });
  const reqD = (method, p, body, cookie) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}), ...(cookie ? { Cookie: cookie } : {}) } }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) {} resolve({ status: res.statusCode, json: j, headers: res.headers, text: b }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
  const rawGo = (p, cookie) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method: 'GET', headers: { Cookie: cookie || '', Host: 'hosta.test' } }, (res) => {
      let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location || '', text: b }));
    });
    r.on('error', reject);
    r.end();
  });
  const dbFile = () => {
    for (const f of fs.readdirSync(tmpDir)) if (f.endsWith('.db')) return path.join(tmpDir, f);
    return path.join(tmpDir, 'posta.db');
  };
  const leerEventos = (uid) => {
    try {
      const db = new DatabaseSync(dbFile(), { readOnly: true });
      const rows = db.prepare("SELECT meta FROM funnel_events WHERE event = 'ig_ads_callback' AND user_id = ? ORDER BY id").all(uid).map((r) => String(r.meta || ''));
      db.close();
      return rows;
    } catch (e) { return []; }
  };
  const filaDe = (uid) => {
    try {
      const db = new DatabaseSync(dbFile(), { readOnly: true });
      const row = db.prepare('SELECT user_id, primary_ad_account_id, fb_page_name FROM ig_ads_connections WHERE user_id = ?').get(uid);
      db.close();
      return row || null;
    } catch (e) { return null; }
  };
  try {
    let up = false;
    for (let i = 0; i < 90 && !up; i++) {
      try { const r = await reqD('GET', '/api/version'); if (r.status === 200) up = true; } catch (e) {}
      if (!up) await new Promise((r) => setTimeout(r, 400));
    }
    t(up, 'D0 · el server del callback bootea', up ? '' : bootLog.slice(-600));
    if (!up) return;
    const reg = async (email) => {
      const r = await reqD('POST', '/api/auth/register', { email, password: 'ClaveFuerte!234', name: 'T', lang: 'es' });
      const ck = String((r.headers['set-cookie'] || [])[0] || '').split(';')[0];
      return { cookie: ck };
    };
    const rT = await reg('titular@x.test');
    const rE = await reg('espacio@x.test');
    const rG = await reg('fuera@x.test');
    let T, E, G;
    {
      const db = new DatabaseSync(dbFile());
      const idDe = (e) => { const row = db.prepare('SELECT id FROM users WHERE email = ?').get(e); return row ? Number(row.id) : null; };
      T = { id: idDe('titular@x.test'), cookie: rT.cookie };
      E = { id: idDe('espacio@x.test'), cookie: rE.cookie };
      G = { id: idDe('fuera@x.test'), cookie: rG.cookie };
      const prof = db.prepare('INSERT OR REPLACE INTO profiles (user_id, ig_username) VALUES (?, ?)');
      const setg = db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (?, ?, 'tok') ON CONFLICT(user_id) DO UPDATE SET ig_user_id = excluded.ig_user_id");
      const now = new Date().toISOString();
      prof.run(T.id, 'negocio.es');
      prof.run(E.id, 'negocio.en');
      prof.run(G.id, 'negocio.fuera');
      setg.run(T.id, 'IGLOGIN-T');
      setg.run(E.id, 'IGLOGIN-E');
      setg.run(G.id, 'IGLOGIN-G');
      db.prepare("INSERT OR IGNORE INTO login_spaces (login_user_id, space_user_id, kind, created_at) VALUES (?, ?, 'negocio', ?)").run(T.id, E.id, now);
      db.close();
    }
    t(!!(T.id && E.id && G.id), 'D1 · semilla: titular + espacio hermano (mismo login) + cuenta ajena al login');
    const conectar = async (cookie) => {
      const go = await rawGo('/api/ig/unified/go', cookie);
      if (go.status !== 302 || !go.location.includes('facebook.com')) return { ok: false, go, cb: { location: 'GO:' + go.status + ':' + String(go.location || String(go.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).slice(0, 220) } };
      const dlg = new URL(go.location);
      const state = dlg.searchParams.get('state') || '';
      fs.writeFileSync(path.join(flbDir, 'EXPECT'), dlg.searchParams.get('redirect_uri') || '');
      const cb = await rawGo('/api/ig/unified/callback?code=CODE-1&state=' + encodeURIComponent(state), cookie);
      return { ok: true, cb };
    };
    const PAGE_ES = { id: 'PAGE-ES', name: 'Posty ES', instagram_business_account: { id: 'IG-ES-1', username: 'negocio.es' } };
    // ---------- HERMANO (la toma de las 04:32): desde el espacio EN,
    // la enumeración del SUAT fresco ve UNA Página (con el IG español
    // vinculado) y SOLO el IG español — el del espacio que conecta
    // no aparece en el conjunto comparado.
    setEsc([PAGE_ES], [PAGE_ES], [{ id: 'IG-ES-1', username: 'negocio.es' }], [{ id: 'IG-ES-1', username: 'negocio.es' }]);
    const rH = await conectar(E.cookie);
    const evH = leerEventos(E.id).join(' ');
    const filaT = filaDe(T.id);
    if (!CONTROL) {
      t(rH.ok && rH.cb.location.includes('igads=ok'), 'D2 · [FIX] hermano (04:32): conectar desde el EN con la Página del IG español CONECTA (igads=ok)', String(rH.cb && rH.cb.location).slice(0, 220));
      t(!!filaT && String(filaT.primary_ad_account_id || '').includes('29027789776849841'), 'D3 · [FIX] hermano: la conexión queda guardada bajo el TITULAR con la cuenta del portfolio', JSON.stringify(filaT));
      t(!evH.includes('pareja_cruzada'), 'D4 · [FIX] hermano: el callback NO registra pareja_cruzada', evH.slice(-160));
    } else {
      t(rH.ok && rH.cb.location.includes('igads=error'), 'D2c · control: la toma de las 04:32 reproducida — v1507 rechaza la conexión del espacio hermano', String(rH.cb && rH.cb.location).slice(0, 220));
      t(!filaT, 'D3c · control: no se guarda ninguna conexión');
      t(evH.includes('clausula:pareja_cruzada'), 'D4c · control: el evento pareja_cruzada queda registrado (como a las 04:32/04:33 UTC)', evH.slice(-160));
    }
    // ---------- AJENO: el IG de la Página no es de ningún espacio
    // de este login ni está entre los activos del perfil: la guarda
    // frena en los dos árboles.
    const PAGE_X = { id: 'PAGE-X', name: 'Ajena', instagram_business_account: { id: 'IG-OTRO', username: 'otro.ig' } };
    setEsc([PAGE_X], [PAGE_X], [{ id: 'IG-OTRO', username: 'otro.ig' }], [{ id: 'IG-OTRO', username: 'otro.ig' }]);
    const rA = await conectar(G.cookie);
    const evA = leerEventos(G.id).join(' ');
    t(rA.ok && rA.cb.location.includes('igads=error'), 'D5 · ajeno: la guarda sigue frenando la pareja genuinamente cruzada', String(rA.cb && rA.cb.location).slice(0, 220));
    t(!filaDe(G.id) && evA.includes('clausula:pareja_cruzada'), 'D6 · ajeno: sin fila guardada y con el evento pareja_cruzada', evA.slice(-160));
  } catch (e) {
    t(false, 'D · excepción en el boot del callback', e && e.message);
  } finally {
    try { child.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
    try { fs.rmSync(flbDir, { recursive: true, force: true }); } catch (e) {}
  }
}

(async () => {
  parteA();
  parteB();
  await parteC();
  await parteD();
  console.log(`\ntest-lote-selector-impulso-vacio: ${pass}/${pass + fail} ok${CONTROL ? ' (CONTROL base v1507)' : ''}`);
  if (fails.length) console.log('fallas:', fails.join(' · '));
  process.exit(fail ? 1 : 0);
})();
