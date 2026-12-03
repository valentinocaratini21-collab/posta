#!/usr/bin/env node
/* LOTE PRIMER-INGRESO-CABLEADO (v1517) — la verificación en vivo de
   v1514 (corrida cronometrada 2026-12-03 14:16 ART, invitado nuevo
   @hazlo.sports por el formulario público /prueba) expuso que el
   camino REAL de la puerta no travesa el mecanismo nuevo: la semana
   se vio en <1 min pero /api/admin/primer-ingreso quedó en
   {wake_pendientes:0, avisos:{}, dms:[]} y /api/review-wake/status
   en 0. Causas probadas contra producción:
   (1) la semana del invitado NO nace en generateWeekDrafts: se
       IMPORTA desde trial_cache (importTrialWeek) por guest/start —
       y por registro, login y canjes magic — caminos que ningún
       gancho de v1514 tocaba; sus piezas nacen VISIBLES (el invitado
       nace con autopilot: needs_review=0, quedan scheduled), así que
       tampoco había revisión que despertara a nadie;
   (2) el único resorte que quedaba, el barrido del detector, escanea
       la ventana de 21 días por id ASC con LIMIT 50 SIN excluir a
       las ya avisadas: con la ventana cargada de cuentas viejas, la
       cuenta nueva queda fuera del corte y no se la ve jamás (la
       corrida no dejó ni una fila en primera_semana_aviso ni un
       intento en el email-log).
   (3) la home del invitado sin Instagram conectado contradecía sus
       textos: el slot del día 1 decía «Listo · sale hoy 19:00»
       (la etiqueta sale_hoy de /api/trial/mi-plan es ciega a la
       conexión) mientras el banner de la misma tarjeta y el detalle
       del posteo decían la verdad («sale cuando conectes tu
       Instagram»). Sin conexión ninguna pieza sale hoy.
   El lote: gancho determinístico trasImportacionPrueba al cerrar
   cada importación con posteos (los 7 sitios de importTrialWeek),
   detección por-usuario extraída y reusada, escaneo del barrido
   solo-sin-aviso y de la más nueva a la más vieja, y la etiqueta
   del slot de mi-plan condicional a la conexión (el caso conectado
   queda byte-idéntico). NO toca el contenido de las piezas.
   §A estáticos · §B el módulo contra bases en memoria (deps stub)
   + la etiqueta real extraída de app.js · §C boot real.
   Control: PZ_ROOT=<base v1515 sin el lote> → A/B/C reproducen la
   firma de la corrida (sin gancho, barrido que no llega, etiqueta
   que miente sin conexión). */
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
const MOD = read('primer-ingreso.js');
const cnt = (txt, s) => txt.split(s).length - 1;

console.log('\n— A. Estáticos: el cableado de la puerta, el barrido y la etiqueta veraz —');
ok(MOD.includes('async function trasImportacionPrueba(') && MOD.includes('trasImportacionPrueba,'), 'A1 · el módulo exporta el gancho trasImportacionPrueba');
ok(MOD.includes('async function detectarYAvisarUsuario(') && MOD.includes('detectarYAvisarUsuario,'), 'A2 · la detección por-usuario está extraída y exportada (sin duplicar lógica)');
ok(MOD.includes('LEFT JOIN primera_semana_aviso') && MOD.includes('ORDER BY u.id DESC LIMIT 50'), 'A3 · el barrido escanea SOLO cuentas sin aviso, de la más nueva a la más vieja');
ok(SRV.includes('function primerIngresoTrasImportacion(uid)') && SRV.includes('primerIngreso.trasImportacionPrueba(db, uid, {})'), 'A4 · server.js define el puente fail-soft al gancho');
ok(cnt(SRV, 'primerIngresoTrasImportacion(') === 8, 'A5 · el puente se llama en los 7 sitios de importación (definición + 7 llamadas)', cnt(SRV, 'primerIngresoTrasImportacion('));
{
  const i = SRV.indexOf("app.post('/api/guest/start'");
  ok(i > 0 && SRV.slice(i, i + 26000).includes('primerIngresoTrasImportacion(g.userId)'), 'A6 · guest/start (LA puerta de la corrida) avisa al módulo al importar');
  const j = SRV.indexOf("app.post('/api/guest/set-ig'");
  ok(j > 0 && SRV.slice(j, j + 6000).includes('primerIngresoTrasImportacion(userId)'), 'A7 · guest/set-ig (el @ fijado en el chat) avisa al módulo al importar');
  const k = SRV.indexOf("app.post('/api/auth/register'");
  ok(k > 0 && SRV.slice(k, k + 12000).includes('primerIngresoTrasImportacion(newUserId)'), 'A8 · el registro avisa al módulo al importar');
  const l = SRV.indexOf("app.post('/api/auth/login'");
  ok(l > 0 && SRV.slice(l, l + 12000).includes('primerIngresoTrasImportacion(uidL)'), 'A9 · el login avisa al módulo al importar');
}
ok(cnt(SRV, 'importTrialWeek(') === 8, 'A10 · importTrialWeek intacta: definición + los mismos 7 sitios', cnt(SRV, 'importTrialWeek('));
ok(cnt(SRV, 'primerIngreso.trasGeneracion') >= 3, 'A11 · el cableado de v1514 sigue: trasGeneracion en las salidas de generateWeekDrafts', cnt(SRV, 'primerIngreso.trasGeneracion'));
ok(APP.includes('function mnSlotWhen(s, en, conectado)'), 'A12 · mnSlotWhen recibe el estado de conexión');
ok(APP.includes('mnSlotWhen(s, en, !!(res && res.conectado))'), 'A13 · mi-plan pasa res.conectado (la misma señal del banner de conexión)');
ok(APP.includes("'Listo · sale cuando conectes tu Instagram'") && APP.includes("'Ready · goes out when you connect your Instagram'"), 'A14 · etiqueta veraz sin conexión, ES + EN (listo)');
ok(APP.includes("'sale cuando conectes tu Instagram'") && APP.includes("'goes out when you connect your Instagram'"), 'A15 · etiqueta veraz sin conexión, ES + EN (slot del plan)');
ok(APP.includes("'Listo · sale hoy'") && APP.includes("'Ready · goes out today'"), 'A16 · el caso CONECTADO conserva sus etiquetas («sale hoy» queda)');
ok(SRV.includes("const BUILD_ID = '20261105-v1517'"), 'A17 · BUILD de server.js en v1517');
ok(APP.includes("const PZ_BUILD = '20261105-v1517'"), 'A18 · PZ_BUILD de app.js en v1517 (paridad)');
ok(IDX.includes('app.js?v=1085'), 'A19 · index ES sirve app.js?v=1085');

(async () => {
  console.log('\n— B. El módulo contra bases en memoria (deps stub) + la etiqueta real —');
  let PI = null;
  try { PI = require(path.join(ROOT, 'primer-ingreso.js')); } catch (e) {}
  ok(!!PI, 'B0 · el módulo carga');
  const TIENE_GANCHO = !!(PI && typeof PI.trasImportacionPrueba === 'function');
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

    // B1 · LA CORRIDA, por el gancho: invitado de /prueba con email —
    // piezas nacidas VISIBLES (scheduled, needs_review=0, como las
    // dejó importTrialWeek para el usuario 152) → al cerrar la
    // importación, el aviso sale EN EL ACTO por email.
    ok(TIENE_GANCHO, 'B1a · el gancho trasImportacionPrueba existe');
    if (TIENE_GANCHO) {
      const db = nuevaDb();
      mkUser(db, 152, { is_guest: 1, email: 'guest-152@guest.invalid', guest_ig: 'hazlo.sports', lang: 'en' });
      db.prepare('INSERT INTO trial_cache (ig, email) VALUES (?,?)').run('hazlo.sports', 'hazlosports@gmail.com');
      mkPost(db, 152, 'scheduled', 0); mkPost(db, 152, 'scheduled', 0); mkPost(db, 152, 'scheduled', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.trasImportacionPrueba(db, 152, deps);
      ok(r.ok && r.aviso && r.aviso.candidato && r.aviso.sent && r.aviso.channel === 'email', 'B1b · el gancho detecta la primera pieza visible y avisa en el acto');
      ok(calls.email.length === 1 && calls.email[0].user.email === 'hazlosports@gmail.com', 'B1c · la carta «tu semana está lista» sale al email real de la prueba');
      const sum = PI.resumenAdmin(db);
      ok(sum.avisos && sum.avisos.email >= 1, 'B1d · /api/admin/primer-ingreso registra avisos.email ≥ 1 (la corrida de control)');
      ok(calls.dm.length === 0, 'B1e · con email NO sale DM (el DM es solo para quien solo dejó el @)');
      const r2 = await PI.trasImportacionPrueba(db, 152, deps);
      ok(r2.aviso && r2.aviso.reason === 'ya_avisado' && calls.email.length === 1, 'B1f · segunda pasada: dedup durable, no se avisa dos veces');
    }

    // B2 · LA CORRIDA, por el barrido con la ventana cargada: 54
    // cuentas viejas YA avisadas llenan el corte ASC de la base; la
    // cuenta nueva (la más nueva de la ventana) tiene que recibir su
    // aviso igual.
    {
      const db = nuevaDb();
      PI.resumenAdmin(db); // materializa las tablas del módulo (ensureTables), como al boot
      for (let id = 100; id < 154; id++) {
        mkUser(db, id, { email: 'vieja' + id + '@negocio.com' });
        mkPost(db, id, 'draft', 0);
        db.prepare("INSERT INTO primera_semana_aviso (user_id, post_id, channel) VALUES (?,?, 'email')").run(id, 1);
      }
      mkUser(db, 999, { is_guest: 1, email: 'guest-999@guest.invalid', guest_ig: 'nuevo.negocio', lang: 'es' });
      db.prepare('INSERT INTO trial_cache (ig, email) VALUES (?,?)').run('nuevo.negocio', 'real@nuevo.com');
      mkPost(db, 999, 'scheduled', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      let r = null, err = '';
      try { r = await PI.detectarYAvisar(db, deps); } catch (e) { err = e.message; }
      ok(!!r && r.avisados === 1, 'B2a · el barrido llega a la cuenta nueva aunque la ventana esté cargada de viejas ya avisadas', err || (r && ('avisados=' + r.avisados)));
      ok(calls.email.length === 1 && calls.email[0].user.email === 'real@nuevo.com', 'B2b · el aviso del barrido sale al email real de la cuenta nueva');
    }

    // B3 · Importación con piezas EN REVISIÓN (el otro nacimiento
    // posible): la despierta nace al cerrar la importación.
    if (TIENE_GANCHO) {
      const db = nuevaDb();
      mkUser(db, 301, { email: 'revision@negocio.com' });
      mkPost(db, 301, 'draft', 1); mkPost(db, 301, 'draft', 1); mkPost(db, 301, 'draft', 1);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.trasImportacionPrueba(db, 301, deps);
      const wake = db.prepare('SELECT * FROM primer_ingreso_wake WHERE user_id = 301').get();
      ok(!!wake && wake.cerrada === 0, 'B3a · piezas importadas en revisión: nace la despierta');
      ok(calls.fetch.length === 1 && calls.fetch[0].body.kind === 'first_week_review' && calls.fetch[0].body.week_key === 'prueba' && calls.fetch[0].body.pending === 3, 'B3b · la despierta sale por el webhook (first_week_review, week_key «prueba», 3 pendientes)');
      ok(r.aviso && !r.aviso.candidato && calls.email.length === 0, 'B3c · sin pieza visible todavía: no sale aviso (llega al aprobar)');
    } else { ok(false, 'B3 · piezas importadas en revisión: nace la despierta', 'sin gancho'); }

    // B4 · El gancho no molesta fuera del momento mágico.
    if (TIENE_GANCHO) {
      const db = nuevaDb();
      mkUser(db, 401, { email: 'graduada@negocio.com' });
      mkPost(db, 401, 'published', 0); mkPost(db, 401, 'scheduled', 0);
      const deps = mkDeps(); const calls = deps.__calls;
      const r = await PI.trasImportacionPrueba(db, 401, deps);
      ok(r.ok && r.aviso && !r.aviso.candidato && calls.email.length === 0 && calls.push.length === 0, 'B4 · cuenta con publicados: el gancho no avisa ni despierta nada');
    } else { ok(false, 'B4 · cuenta con publicados: el gancho no avisa', 'sin gancho'); }
  }

  // B5 · LA ETIQUETA, con la función REAL extraída de app.js: sin
  // conexión dice la verdad; con conexión, lo de siempre.
  {
    const m = APP.match(/function mnSlotWhen\([^)]*\)\s*\{[\s\S]*?\n\}/);
    ok(!!m, 'B5a · mnSlotWhen se extrae del bundle');
    if (m) {
      const fn = new Function('return ' + m[0])();
      const listoHoy = { estado: 'listo', sale_hoy: true, hora: '19:00', dia_semana: 'Hoy' };
      const listoHoyEn = { estado: 'listo', sale_hoy: true, hora: '7:00 PM', dia_semana: 'Today' };
      const listoOtro = { estado: 'listo', sale_hoy: false, hora: '19:00', dia_semana: 'Mañana' };
      const planOtro = { estado: 'plan', sale_hoy: false, hora: '19:00', dia_semana: 'Mañana' };
      const sinEs = fn(listoHoy, false, false);
      ok(sinEs === 'Listo · sale cuando conectes tu Instagram', 'B5b · SIN conexión, día 1 listo: «Listo · sale cuando conectes tu Instagram»', sinEs);
      ok(!/sale hoy/i.test(sinEs), 'B5c · SIN conexión ninguna etiqueta dice «sale hoy»');
      ok(fn(listoHoyEn, true, false) === 'Ready · goes out when you connect your Instagram', 'B5d · SIN conexión EN: «Ready · goes out when you connect your Instagram»');
      ok(fn(listoHoy, false, true) === 'Listo · sale hoy 19:00', 'B5e · CON conexión, día 1: «Listo · sale hoy 19:00» (intacto)');
      ok(fn(listoHoyEn, true, true) === 'Ready · goes out today 7:00 PM', 'B5f · CON conexión EN: «Ready · goes out today 7:00 PM» (intacto)');
      ok(fn(listoOtro, false, true) === 'Listo · sale Mañana · 19:00', 'B5g · CON conexión, otro día: «Listo · sale Mañana · 19:00» (intacto)');
      ok(fn(planOtro, false, false) === 'sale cuando conectes tu Instagram', 'B5h · SIN conexión, slot del plan: sin día ni «sale» seco — la verdad de la conexión');
      ok(fn(planOtro, false, true) === 'sale Mañana · 19:00', 'B5i · CON conexión, slot del plan: «sale Mañana · 19:00» (intacto)');
    }
  }

  console.log('\n— C. Boot real: el servidor levanta con el lote —');
  const PORT = 35941;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-primer-ingreso-cableado-'));
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const nm = [path.join(ROOT, 'node_modules'), path.join(__dirname, '..', 'node_modules'), process.env.PZ_NODE_MODULES || ''].filter(Boolean).join(':');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: nm };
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
      ok(v.build === '20261105-v1517', 'C2 · /api/version en v1517', v.build);
      const st = await (await fetch(`${BASE}/api/review-wake/status`)).json();
      ok(st.ok === true && typeof st.pending === 'number', 'C3 · GET /api/review-wake/status responde');
      const conTok = await (await fetch(BASE + '/api/admin/primer-ingreso?token=' + 'suite' + '-token')).json();
      ok(conTok.ok === true && typeof conTok.wake_pendientes === 'number' && conTok.avisos && typeof conTok.avisos === 'object', 'C4 · GET /api/admin/primer-ingreso responde con su resumen');
    }
  } catch (e) { ok(false, 'C · excepción del boot', e.message); }
  await kill();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}

  console.log(`\n=== test-lote-primer-ingreso-cableado: ${pass} ok · ${fail} MAL ===`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('excepción:', e); process.exit(1); });
