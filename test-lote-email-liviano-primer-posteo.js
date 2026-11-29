#!/usr/bin/env node
/* LOTE EMAIL-LIVIANO-PRIMER-POSTEO (v1420 · paquete ARMA TODO, lote 4)
   La carta liviana del fundador «tu primer posteo está listo» para
   las CUENTAS registradas: una sola vez por cuenta, cuando su PRIMER
   posteo queda listo (el más temprano, scheduled de hoy, ventana
   9:00 de su zona). Invitados = post-wow; pruebas pendientes =
   recuerda; esta audiencia es la cuenta. Dedup durable propio.
   §A estáticos · §B el barrido real contra la base del boot con
   envío stub · §C la carta real contra un Resend stub (payload). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = __dirname;
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const EML = fs.readFileSync(path.join(ROOT, 'email.js'), 'utf8');
const SCH = fs.readFileSync(path.join(ROOT, 'scheduler.js'), 'utf8');
const DBJ = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const MOD = fs.readFileSync(path.join(ROOT, 'primer-posteo-listo.js'), 'utf8');

console.log('\n— A. Estáticos: sellos, la carta, el barrido y las audiencias —');
ok(SRV.includes("const BUILD_ID = '20261105-v1420'"), 'A1 · BUILD de server.js en v1420');
ok(APP.includes("const PZ_BUILD = '20261105-v1420'"), 'A2 · PZ_BUILD de app.js en v1420 (paridad)');
ok(IDX.includes('app.js?v=1003'), 'A3 · index ES sirve app.js?v=1003');
ok(EML.includes('function primerPosteoListoEmail(user, baseUrl, link, horaTxt)'), 'A4 · la carta nueva existe en email.js');
ok(EML.includes('primerPosteoListoEmail,'), 'A5 · la carta está exportada');
{
  const i = EML.indexOf('function primerPosteoListoEmail');
  const seg = EML.slice(i, i + 3400);
  ok(seg.includes('from: FOUNDER_FROM'), 'A6 · sale del fundador (FOUNDER_FROM vía Resend)');
  ok(seg.includes('text,'), 'A7 · lleva parte de texto real (liviana, texto primero)');
  ok(seg.includes("'tu primer posteo está listo'") && seg.includes("'your first post is ready'"), 'A8 · asuntos ES/EN');
  ok(seg.includes('quedó listo tu primer posteo') && seg.includes('your first post became ready'), 'A9 · cuerpo ES/EN de la carta');
}
ok(DBJ.includes('CREATE TABLE IF NOT EXISTS primer_posteo_email_sent'), 'A10 · tabla dedup propia en db.js (patrón de la casa)');
ok(MOD.includes('primer_posteo_email_sent') && MOD.includes('hourInTz(now, tz) < 9'), 'A11 · el barrido usa su dedup y la ventana 9:00');
ok(MOD.includes("COALESCE(is_guest, 0) = 0"), 'A12 · audiencia = cuentas (invitados fuera)');
ok(MOD.includes("Number(u.trial_started_at || 0) === 0"), 'A13 · pruebas pendientes fuera (son de recuerda)');
ok(MOD.includes("ORDER BY datetime(scheduled_at) ASC, id ASC LIMIT 1"), 'A14 · el posteo es el MÁS TEMPRANO de la cuenta');
ok(SCH.includes("require('./primer-posteo-listo')") && SCH.includes('sendPrimerPosteoListoEmails'), 'A15 · scheduler registra el barrido cada 15 min');
ok(EML.includes('function trialRecuerdaEmail(') && EML.includes('function trialPostReadyEmail('), 'A16 · recuerda y post-wow quedan intactos (no se tocan)');
ok(!MOD.includes('sendPush') && !MOD.includes('push.'), 'A17 · el aviso es EMAIL (sin push: la de las 3 horas sigue muerta)');

(async () => {
  console.log('\n— B. Boot real + el barrido contra su base (envío stub) —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35785;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-primer-posteo-'));
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  child.stdout.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 800)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    if (!up) throw new Error('sin boot: ' + srvLog.slice(-400));
    const ver = await (await fetch(`${BASE}/api/version`)).json();
    ok(ver.build === '20261105-v1420', 'B1 · /api/version sirve v1420', JSON.stringify(ver));
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='primer_posteo_email_sent'").get();
    ok(!!tablas, 'B2 · la tabla dedup nace con el boot');
    // Semillas: cuentas y sus primeros posteos.
    const hoyMas3h = new Date(Date.now() + 3 * 3600e3).toISOString();
    const manana = new Date(Date.now() + 27 * 3600e3).toISOString();
    const ayer = new Date(Date.now() - 24 * 3600e3).toISOString();
    function cuenta(email, extra) {
      db.prepare(`INSERT INTO users (email, password_hash, lang, plan_status, trial_started_at, is_guest) VALUES (?, 'x', ?, ?, ?, ?)`).run(email, extra.lang || 'es', extra.plan || 'trial', extra.trialStarted || 0, extra.guest || 0);
      return db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
    }
    function posteo(uid, sched, status) {
      const r = db.prepare("INSERT INTO posts (user_id, caption, status, media_type, image_path, scheduled_at) VALUES (?, 'cap', ?, 'image', '/media/x.jpg', ?)").run(uid, status, sched);
      return Number(r.lastInsertRowid);
    }
    const uA = cuenta('a@test.local', { trialStarted: Date.now() - 86400e3 }); // prueba corriendo
    const pA = posteo(uA, hoyMas3h, 'scheduled'); posteo(uA, manana, 'scheduled');
    const uB = cuenta('b@test.local', { guest: 1, trialStarted: Date.now() - 86400e3 }); // invitado
    posteo(uB, hoyMas3h, 'scheduled');
    const uC = cuenta('c@test.local', { trialStarted: 0 }); // prueba pendiente
    posteo(uC, hoyMas3h, 'scheduled');
    const uD = cuenta('d@test.local', { plan: 'active', trialStarted: 0 }); // cuenta vieja paga
    posteo(uD, ayer, 'published'); posteo(uD, hoyMas3h, 'scheduled');
    const uE = cuenta('e@test.local', { lang: 'en', plan: 'active', trialStarted: 0 }); // paga EN
    const pE = posteo(uE, hoyMas3h, 'scheduled');
    db.close();
    await kill(); // el barrido corre en este proceso, sin pelear por la base
    const mod = require(path.join(ROOT, 'primer-posteo-listo.js'));
    const db2 = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const envios = [];
    const stub = async ({ user }, base, link, hora) => { envios.push({ email: user.email, lang: user.lang, link, hora }); return { ok: true }; };
    const r1 = await mod.sendPrimerPosteoListoEmails(db2, { sendEmail: stub });
    ok(r1.sent === 2, 'B3 · el barrido manda exactamente 2 (prueba corriendo + paga EN)', JSON.stringify(r1) + ' ' + JSON.stringify(envios));
    const aA = envios.find((x) => x.email === 'a@test.local');
    const aE = envios.find((x) => x.email === 'e@test.local');
    ok(!!aA && aA.link.endsWith(`#/app/post/${pA}`), 'B4 · el envío A va a la pantalla de SU primer posteo', aA && aA.link);
    ok(!!aE && aE.lang === 'en' && aE.link.endsWith(`#/app/post/${pE}`), 'B5 · el envío E sale en EN y a su posteo', aE && aE.link);
    ok(!!aA && /\d{1,2}:\d{2}/.test(aA.hora || ''), 'B6 · la hora de salida es la real del posteo', aA && aA.hora);
    ok(!envios.some((x) => x.email === 'b@test.local'), 'B7 · el invitado NO recibe esta carta (es de post-wow)');
    ok(!envios.some((x) => x.email === 'c@test.local'), 'B8 · la prueba pendiente NO la recibe (es de recuerda)');
    ok(!envios.some((x) => x.email === 'd@test.local'), 'B9 · la cuenta vieja (primer posteo ya salido) NO la recibe');
    const r2 = await mod.sendPrimerPosteoListoEmails(db2, { sendEmail: stub });
    ok(r2.sent === 0 && envios.length === 2, 'B10 · segundo barrido: cero (dedup durable, una vez por cuenta)', JSON.stringify(r2));
    const filas = db2.prepare('SELECT user_id, post_id FROM primer_posteo_email_sent ORDER BY user_id').all();
    ok(filas.length === 2 && filas.some((f) => Number(f.user_id) === uA && Number(f.post_id) === pA), 'B11 · el dedup quedó guardado por cuenta y posteo', JSON.stringify(filas));
    db2.close();

    console.log('\n— C. La carta real contra un Resend stub —');
    const capturas = [];
    const stubSrv = http.createServer((rq, rs) => {
      let body = '';
      rq.on('data', (c) => { body += c; });
      rq.on('end', () => { capturas.push(JSON.parse(body || '{}')); rs.writeHead(200, { 'Content-Type': 'application/json' }); rs.end(JSON.stringify({ id: 'stub-1' })); });
    });
    await new Promise((r) => stubSrv.listen(35786, '127.0.0.1', r));
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_API_URL = 'http://127.0.0.1:35786/emails';
    delete require.cache[require.resolve(path.join(ROOT, 'email.js'))];
    const emailMod = require(path.join(ROOT, 'email.js'));
    const rEs = await emailMod.primerPosteoListoEmail({ email: 'duena@test.local', lang: 'es' }, 'https://postycommunitymanager.com', 'https://postycommunitymanager.com/#/app/post/9', '19:00');
    ok(rEs && rEs.ok === true, 'C1 · la carta ES se envía (stub ok)', JSON.stringify(rEs));
    const pEs = capturas[capturas.length - 1] || {};
    ok(pEs.from === 'Valentino Caratini <hola@postycommunitymanager.com>', 'C2 · from del fundador exacto', pEs.from);
    ok(pEs.subject === 'tu primer posteo está listo', 'C3 · asunto ES', pEs.subject);
    ok(typeof pEs.text === 'string' && pEs.text.includes('quedó listo tu primer posteo') && pEs.text.includes('sale hoy a las 19:00'), 'C4 · la parte text trae la carta y la hora real');
    ok(typeof pEs.html === 'string' && pEs.html.includes('#/app/post/9'), 'C5 · el html lleva el botón a la pantalla del posteo');
    const rEn = await emailMod.primerPosteoListoEmail({ email: 'owner@test.local', lang: 'en' }, 'https://postycommunitymanager.com', 'https://postycommunitymanager.com/#/app/post/10', '7:00 PM');
    const pEn = capturas[capturas.length - 1] || {};
    ok(rEn && rEn.ok === true && pEn.subject === 'your first post is ready' && pEn.text.includes('your first post became ready'), 'C6 · la carta EN es espejo completo', pEn.subject);
    stubSrv.close();
  } catch (e) {
    ok(false, 'boot/módulo sin excepción', e.message);
    try { await kill(); } catch (e2) {}
  }
  console.log(`\n== EMAIL-LIVIANO-PRIMER-POSTEO: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
