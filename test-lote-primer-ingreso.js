#!/usr/bin/env node
/* LOTE PRIMER-INGRESO-PERFECTO (v1514) — orden de Valentino 2026-12-03:
   «Tiene que funcionar perfecto eso». El primer ingreso de un @ nuevo
   generaba la semana en 1–2 min pero quedaba RETENIDA por el gate de
   revisión hasta el tick de 15 min de la cola; la tarjeta prometía
   aparición por goteo (falso), el refresco moría a los ~2 min y nadie
   avisaba cuando la primera pieza se hacía visible. Enmienda del dueño
   (mismo día): si la cuenta solo dejó su @ (sin email ni push), el
   aviso sale por DM de Instagram desde la cuenta de la casa.
   §A estáticos · §B el módulo contra bases en memoria (deps stub,
   una base por bloque) · §C boot real: endpoints nuevos. Control:
   PZ_ROOT=<base sin el lote> → A/B/C reproducen los defectos (MAL). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = process.env.PZ_ROOT || __dirname;
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };
const SRV = read('server.js');
const APP = read('public/app.js');
const IDX = read('public/index.html');
const EML = read('email.js');
const SCH = read('scheduler.js');
const MOD = read('primer-ingreso.js');
const cnt = (txt, s) => txt.split(s).length - 1;

console.log('\n— A. Estáticos: módulo, cableado, sellos y textos veraces —');
ok(!!MOD, 'A1 · primer-ingreso.js existe');
ok(SRV.includes("const primerIngreso = require('./primer-ingreso')"), 'A2 · server.js carga el módulo');
ok(cnt(SRV, 'primerIngreso.trasGeneracion') >= 3, 'A3 · trasGeneracion en las 3 salidas de generateWeekDrafts', cnt(SRV, 'primerIngreso.trasGeneracion'));
ok(SRV.includes('week_state: st.state') && SRV.includes('conEstado'), 'A4 · /api/week/ensure devuelve week_state con conEstado');
ok(cnt(SRV, 'conEstado({') >= 5, 'A5 · week_state en TODAS las respuestas del ensure', cnt(SRV, 'conEstado({'));
ok(SRV.includes("app.get('/api/review-wake/status'"), 'A6 · endpoint público de conteo de despiertas');
ok(SRV.includes("app.get('/api/admin/primer-ingreso'"), 'A7 · endpoint admin del primer ingreso');
{
  const i = SRV.indexOf("app.post('/api/admin/review/:id/approve'");
  ok(i > 0 && SRV.slice(i, i + 1400).includes('primerIngreso.detectarYAvisar'), 'A8 · approve dispara el detector del aviso');
  const j = SRV.indexOf("app.post('/api/admin/review/:id/edit'");
  ok(j > 0 && SRV.slice(j, j + 1600).includes('primerIngreso.detectarYAvisar'), 'A9 · edit dispara el detector del aviso');
}
ok(SCH.includes("require('./primer-ingreso')") && SCH.includes('pi.tick(db)'), 'A10 · scheduler corre el tick del módulo');
ok(EML.includes('function semanaListaEmail(user, baseUrl, link)') && EML.includes('semanaListaEmail,'), 'A11 · carta «semana lista» en email.js y exportada');
ok(SRV.includes("const BUILD_ID = '20261105-v1514'"), 'A12 · BUILD de server.js en v1514');
ok(APP.includes("const PZ_BUILD = '20261105-v1514'"), 'A13 · PZ_BUILD de app.js en v1514 (paridad)');
ok(IDX.includes('app.js?v=1082'), 'A14 · index ES sirve app.js?v=1081');
ok(APP.includes('function homeWeekHTML(posts, quota, generating, noDna, trialArming, weekState)'), 'A15 · homeWeekHTML recibe weekState');
ok(APP.includes('Estoy en la revisión final — tu semana aparece acá en unos minutos, completa'), 'A16 · tarjeta de revisión final ES (veraz, sin goteo)');
ok(APP.includes("I'm on the final check — your week appears here in a few minutes, all at once"), 'A17 · tarjeta de revisión final EN');
ok(cnt(APP, 'Tu primer posteo sale mañana a las 19:00 — las piezas aparecen acá a medida que están listas') === 0, 'A18 · la frase de goteo de la primera semana = 0');
ok(cnt(APP, 'Tu primer posteo sale mañana a las 19:00 — apenas esté lista, tu semana aparece acá completa') === 2, 'A19 · la frase veraz nueva = 2 (invitado + armando)');
ok(cnt(APP, 'piezas aparecen acá a medida que están listas') === 2, 'A20 · el fragmento de goteo queda SOLO en cuentas graduadas = 2', cnt(APP, 'piezas aparecen acá a medida que están listas'));
ok(APP.includes('function pzHsGenSlowLoop()') && APP.includes('hs_gen_slow_since') && APP.includes('pzScheduleRender(30000)'), 'A21 · loop lento de refresco (30 s, clave propia)');
ok(APP.includes('n < 24') && APP.includes('function pzHsGenLoop()'), 'A22 · el loop rápido de L7 queda intacto');
ok(cnt(APP, 'week_state') >= 3, 'A23 · las vistas leen week_state del ensure', cnt(APP, 'week_state'));
for (const fn of ['pzHsGenSlowLoop', 'pzHsGenLoop', 'pzScheduleRender', 'homeWeekHTML', 'pzIc', 'weekCardHTML', 'schedQuotaHTML']) {
  ok(APP.includes(`function ${fn}(`) || APP.includes(`const ${fn} =`) || APP.includes(`${fn} = function`), `A24 · función definida en el bundle: ${fn}`);
}
ok(MOD.includes('primer_ingreso_wake') && MOD.includes('primera_semana_aviso') && MOD.includes('primer_ingreso_dm'), 'A25 · las tres tablas del módulo (despierta, aviso, DM)');
ok(MOD.includes('REVIEW_WAKE_URL'), 'A26 · la despierta sale por REVIEW_WAKE_URL si está configurada');
ok(MOD.includes('Tu semana está lista ✨') && MOD.includes('Your week is ready ✨'), 'A27 · textos del aviso push ES/EN');
ok(MOD.includes('tu semana de posteos ya está lista ✨') && MOD.includes('your week of posts is ready ✨'), 'A28 · textos del DM de la casa ES/EN');

(async () => {
  console.log('\n— B. El módulo contra bases en memoria (deps stub) —');
  let PI = null;
  try { PI = require(path.join(ROOT, 'primer-ingreso.js')); } catch (e) {}
  ok(!!PI, 'B0 · el módulo carga');
  if (PI) {
    const { DatabaseSync } = require('node:sqlite');
    const nuevaDb = () => {
      const db = new DatabaseSync(':memory:');
      db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT DEFAULT 'es', is_guest INTEGER DEFAULT 0, guest_ig TEXT, guest_domain TEXT, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, status TEXT, needs_review INTEGER DEFAULT 0, image_path TEXT, created_at TEXT);
        CREATE TABLE golden_examples (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, post_id INTEGER);
        CREATE TABLE trial_cache (ig TEXT, email TEXT, payload TEXT, created_at TEXT);
        CREATE TABLE settings (user_id INTEGER, ig_user_id TEXT, ig_access_token TEXT);`);
      return db;
    };
    const mkUser = (db, id, extra) => {
      const u = Object.assign({ email: '', lang: 'es', is_guest: 0, guest_ig: '', guest_domain: '' }, extra || {});
      db.prepare('INSERT INTO users (id, email, lang, is_guest, guest_ig, guest_domain) VALUES (?,?,?,?,?,?)').run(id, u.email, u.lang, u.is_guest, u.guest_ig, u.guest_domain);
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    };
    const mkPost = (db, uid, status, needsReview) => db.prepare('INSERT INTO posts (user_id, status, needs_review, image_path) VALUES (?,?,?,?)').run(uid, status, needsReview, 'semana/p1.jpg').lastInsertRowid;
    const mkDeps = (over) => {
      const calls = { fetch: [], push: [], email: [], dm: [] };
      const deps = Object.assign({
        now: Date.now(),
        wakeUrl: 'http://wake.test/hook',
        fetchFn: async (url, opts) => { calls.fetch.push({ url, body: JSON.parse(opts.body) }); return { ok: true }; },
        sendPush: async (uid, msg) => { calls.push.push({ uid, msg }); return { ok: false, reason: 'no_subs' }; },
        sendEmail: async (a) => { calls.email.push(a); return { ok: true }; },
        sendHouseDm: async (a) => { calls.dm.push(a); return { ok: true, id: 'dm-1' }; },
      }, over || {});
      deps.__calls = calls;
      return deps;
    };

    // B1 · la despierta nace al terminar la generación de la primera semana
    {
      const db = nuevaDb();
      mkUser(db, 101); mkPost(db, 101, 'draft', 1); mkPost(db, 101, 'draft', 1); mkPost(db, 101, 'draft', 1);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.trasGeneracion(db, 101, '2026-W49', deps);
      ok(r.ok && r.registrada && r.nueva, 'B1a · trasGeneracion registra la despierta');
      ok(calls.fetch.length === 1 && calls.fetch[0].body.user_id === 101 && calls.fetch[0].body.kind === 'first_week_review', 'B1b · el disparo inmediato sale en el acto (sin esperar 15 min)');
      ok(PI.despiertasPendientes(db) === 1, 'B1c · la despierta queda abierta y contable');
      const r2 = await PI.trasGeneracion(db, 101, '2026-W49', deps);
      ok(r2.ok && !r2.nueva, 'B1d · segunda generación no duplica la despierta');
      // cuenta graduada (5 golden): no hay despierta
      mkUser(db, 102); mkPost(db, 102, 'draft', 1);
      for (let i = 0; i < 5; i++) db.prepare('INSERT INTO golden_examples (user_id, post_id) VALUES (?,?)').run(102, 1);
      const antes = calls.fetch.length;
      const r3 = await PI.trasGeneracion(db, 102, '2026-W49', deps);
      ok(!r3.ok && r3.reason === 'no_primera_semana' && calls.fetch.length === antes, 'B1e · cuenta graduada: sin despierta');
    }
    // B2 · el barrido cierra al aprobarse y respeta el backoff y la ventana
    {
      const db = nuevaDb();
      mkUser(db, 201); mkPost(db, 201, 'draft', 1); mkPost(db, 201, 'draft', 1);
      const deps = mkDeps(); const calls = deps.__calls;
      await PI.trasGeneracion(db, 201, '2026-W49', deps);
      db.prepare('UPDATE posts SET needs_review = 0 WHERE user_id = 201').run();
      const s = await PI.barridoDespiertas(db, deps);
      ok(s.cerradas >= 1 && PI.despiertasPendientes(db) === 0, 'B2a · sin pendientes, la despierta se cierra (revisada)');
      mkUser(db, 202); mkPost(db, 202, 'draft', 1);
      await PI.trasGeneracion(db, 202, '2026-W49', deps);
      const t0 = Date.now();
      db.prepare('UPDATE primer_ingreso_wake SET intentos = 1, ultimo_intento = ? WHERE user_id = 202').run(t0);
      const antes = calls.fetch.length;
      await PI.barridoDespiertas(db, Object.assign({}, deps, { now: t0 + 30 * 1000 }));
      ok(calls.fetch.length === antes, 'B2b · backoff: a los 30 s del intento 1 no re-dispara');
      await PI.barridoDespiertas(db, Object.assign({}, deps, { now: t0 + 61 * 1000 }));
      ok(calls.fetch.length === antes + 1, 'B2c · backoff: a los 61 s re-dispara');
      db.prepare('UPDATE primer_ingreso_wake SET pedida_en = ? WHERE user_id = 202').run(t0 - PI.WAKE_VENTANA_MS - 1000);
      const s2 = await PI.barridoDespiertas(db, Object.assign({}, deps, { now: t0 }));
      ok(s2.cerradas >= 1, 'B2d · a las 2 h la despierta se cierra (ventana)');
    }
    // B8 · estado veraz de la semana
    {
      const db = nuevaDb();
      mkUser(db, 301); mkPost(db, 301, 'draft', 1);
      ok(PI.estadoSemana(db, 301, { generating: true }).state === 'generating', 'B8a · generando + pendientes = generating');
      ok(PI.estadoSemana(db, 301, { generating: false }).state === 'review', 'B8b · armada con pendientes y sin generar = review');
      mkPost(db, 301, 'draft', 0);
      ok(PI.estadoSemana(db, 301, { generating: false }).state === 'ready', 'B8c · primera pieza visible = ready');
      mkUser(db, 302);
      ok(PI.estadoSemana(db, 302, { generating: false }).state === null, 'B8d · sin semana = sin estado');
    }
    // B3 · el aviso sale por push cuando hay suscripción
    {
      const db = nuevaDb();
      mkUser(db, 401, { email: 'duena@negocio.com' });
      mkPost(db, 401, 'draft', 0);
      const deps = mkDeps({ sendPush: null });
      const calls = deps.__calls;
      deps.sendPush = async (uid, msg) => { calls.push.push({ uid, msg }); return { ok: true, sent: 1 }; };
      const r = await PI.detectarYAvisar(db, deps);
      ok(r.avisados === 1 && calls.push.length === 1 && calls.push[0].msg.title === 'Tu semana está lista ✨', 'B3a · push del momento mágico con su texto');
      ok(calls.email.length === 0 && calls.dm.length === 0, 'B3b · con push no salen email ni DM');
      const r2 = await PI.detectarYAvisar(db, deps);
      ok(calls.push.length === 1 && r2.avisados === 0, 'B3c · dedup durable: el aviso no se repite');
    }
    // B4 · sin push, el email equivalente sale en el acto
    {
      const db = nuevaDb();
      mkUser(db, 402, { email: 'otra@negocio.com', lang: 'en' });
      mkPost(db, 402, 'scheduled', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.detectarYAvisar(db, deps);
      ok(r.avisados === 1 && calls.email.length === 1 && calls.email[0].user.email === 'otra@negocio.com' && calls.email[0].user.lang === 'en', 'B4a · sin push: email en el acto, en su idioma');
      ok(calls.dm.length === 0, 'B4b · con email no sale DM');
    }
    // B5 · SOLO @ (invitado sin email ni push): DM de la casa, una vez
    {
      const db = nuevaDb();
      mkUser(db, 501, { is_guest: 1, email: 'guest-501@invitado.posty', guest_ig: 'negocio.test' });
      mkPost(db, 501, 'draft', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.detectarYAvisar(db, deps);
      ok(r.avisados === 1 && calls.dm.length === 1 && calls.dm[0].ig === 'negocio.test', 'B5a · invitado solo-@: el aviso sale por DM de la casa');
      ok(calls.dm[0].link.includes('/api/guest/resume?ig=negocio.test'), 'B5b · el DM lleva el link a SU semana');
      ok(calls.email.length === 0, 'B5c · sin email real no se intenta email');
      const dmRow = db.prepare('SELECT * FROM primer_ingreso_dm WHERE user_id = 501').get();
      ok(dmRow && dmRow.status === 'enviado', 'B5d · el DM queda registrado como enviado');
      await PI.detectarYAvisar(db, deps);
      ok(calls.dm.length === 1, 'B5e · sin insistir: el DM no se repite');
      const res = PI.resumenAdmin(db);
      ok(res && Array.isArray(res.dms) && res.dms.length === 1 && res.avisos.dm === 1, 'B5f · resumenAdmin expone el aviso y la cola de DM');
    }
    // B6 · invitado CON email dejado en la prueba: manda el email, NO el DM
    {
      const db = nuevaDb();
      mkUser(db, 601, { is_guest: 1, email: 'guest-601@invitado.posty', guest_ig: 'con.mail' });
      db.prepare('INSERT INTO trial_cache (ig, email) VALUES (?,?)').run('con.mail', 'real@conmail.com');
      mkPost(db, 601, 'draft', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.detectarYAvisar(db, deps);
      ok(r.avisados === 1 && calls.email.length === 1 && calls.email[0].user.email === 'real@conmail.com', 'B6a · invitado con email: el aviso va por email');
      ok(calls.dm.length === 0, 'B6b · invitado con email: NO sale DM (el DM es solo para quien solo dejó el @)');
    }
    // B10 · DM no entregable: queda registrado y no se reintenta
    {
      const db = nuevaDb();
      mkUser(db, 701, { is_guest: 1, email: 'guest-701@invitado.posty', guest_ig: 'sin.resolver' });
      mkPost(db, 701, 'draft', 0);
      const deps = mkDeps({ sendHouseDm: null });
      const calls = deps.__calls;
      deps.sendHouseDm = async (a) => { calls.dm.push(a); return { ok: false, reason: 'sin_resolver' }; };
      await PI.detectarYAvisar(db, deps);
      const dmRow = db.prepare('SELECT * FROM primer_ingreso_dm WHERE user_id = 701').get();
      ok(dmRow && dmRow.status === 'no_entregable' && dmRow.detalle === 'sin_resolver', 'B10a · DM no entregable queda registrado con su motivo');
      await PI.detectarYAvisar(db, deps);
      ok(calls.dm.length === 1, 'B10b · no entregable = final: no se reintenta');
    }
    // B7 · cuentas fuera del momento mágico no reciben este aviso
    {
      const db = nuevaDb();
      mkUser(db, 801, { email: 'vieja@negocio.com' });
      db.prepare("UPDATE users SET created_at = datetime('now','-30 days') WHERE id = 801").run();
      mkPost(db, 801, 'draft', 0);
      mkUser(db, 802, { email: 'ya@negocio.com' });
      mkPost(db, 802, 'published', 0); mkPost(db, 802, 'draft', 0);
      const deps = mkDeps({ sendPush: null });
      const calls = deps.__calls;
      deps.sendPush = async (uid, msg) => { calls.push.push({ uid, msg }); return { ok: true, sent: 1 }; };
      await PI.detectarYAvisar(db, deps);
      ok(calls.push.length === 0 && calls.email.length === 0 && calls.dm.length === 0, 'B7 · cuenta vieja o con publicados: sin aviso de primer ingreso');
    }
    // B9 · si el canal falla, el reclamo se libera y el próximo tick reintenta
    {
      const db = nuevaDb();
      mkUser(db, 901, { email: 'falla@negocio.com' });
      mkPost(db, 901, 'draft', 0);
      const malo = mkDeps({ sendEmail: null });
      malo.sendEmail = async () => ({ ok: false, reason: 'smtp' });
      const u = db.prepare('SELECT * FROM users WHERE id = 901').get();
      const p = db.prepare('SELECT * FROM posts WHERE user_id = 901').get();
      const r1 = await PI.enviarAviso(db, u, p, malo);
      ok(!r1.sent && !db.prepare('SELECT 1 AS x FROM primera_semana_aviso WHERE user_id = 901').get(), 'B9a · email fallido: reclamo liberado para reintentar');
      const bueno = mkDeps();
      const r2 = await PI.detectarYAvisar(db, bueno);
      ok(r2.avisados === 1 && bueno.__calls.email.length === 1, 'B9b · el tick siguiente reintenta y avisa');
    }
  }

  console.log('\n— C. Boot real: los endpoints nuevos responden —');
  const PORT = 35931;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-primer-ingreso-'));
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: path.join(ROOT, 'node_modules') };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  child.stdout.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    ok(up, 'C1 · el servidor levanta', srvLog.slice(-400));
    if (up) {
      const v = await (await fetch(`${BASE}/api/version`)).json();
      ok(v.build === '20261105-v1514', 'C2 · /api/version en v1514', v.build);
      const st = await (await fetch(`${BASE}/api/review-wake/status`)).json();
      ok(st.ok === true && typeof st.pending === 'number', 'C3 · GET /api/review-wake/status = {ok, pending} sin datos de cuentas');
      const noTok = await fetch(`${BASE}/api/admin/primer-ingreso`);
      ok(noTok.status === 401 || noTok.status === 403, 'C4 · el resumen admin sin token se rechaza', noTok.status);
      const conTok = await (await fetch(`${BASE}/api/admin/primer-ingreso?token=suite-token`)).json();
      ok(conTok.ok === true && typeof conTok.wake_pendientes === 'number' && Array.isArray(conTok.dms), 'C5 · el resumen admin con token responde (despiertas + cola DM)');
    }
  } catch (e) { ok(false, 'C · excepción del boot', e.message); }
  await kill();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}

  console.log(`\n=== test-lote-primer-ingreso: ${pass} ok · ${fail} MAL ===`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('excepción:', e); process.exit(1); });
