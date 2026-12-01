// test-lote-pushes-semanales.js — LOTE PUSHES-SEMANALES v1459
// (pedido Valentino 30/11 21:41: una push semanal recomendando
// impulsar un posteo — el toque lleva EXACTO a ese posteo en Ads —
// y una push semanal de referidos — el toque lleva a la pantalla de
// referidos con compartir a un toque.)
//
// §A · módulo weekly-pushes.js con DB en memoria (node:sqlite) y
// transporte capturado con pushFn stub: (a) con ganador válido la
// push de impulsar se genera y su payload aterriza en ESE posteo
// (#/app/ads?impulsar=<id>); sin ganador no se genera; con impulso
// vivo tampoco; (b) la de referidos aterriza en Inicio con la hoja
// de referidos (?referidos=1); (c) anti-repetición semanal y días
// distintos (martes ≠ jueves); (d) la hora sigue la zona DEL
// NEGOCIO (tzOf), no la del servidor.
// §B · estáticos: el resolver del servidor (la misma regla del
// endpoint), el barrido en scheduler.js y las dos intenciones de
// aterrizaje en app.js + sellos.
//
// Uso: node test-lote-pushes-semanales.js — sale 0 si pasa.
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''); }
};

const W = require('./weekly-pushes');

// ================= §A · módulo =================
console.log('\n— A. Módulo weekly-pushes —');

function freshDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, lang TEXT DEFAULT 'es', publishing_stopped INTEGER DEFAULT 0, is_guest INTEGER DEFAULT 0);
    CREATE TABLE settings (user_id INTEGER, timezone TEXT);
    CREATE TABLE push_subscriptions (id INTEGER PRIMARY KEY, user_id INTEGER, endpoint TEXT, keys_json TEXT DEFAULT '{}', transport TEXT DEFAULT 'webpush');
    CREATE TABLE ad_boosts (id INTEGER PRIMARY KEY, user_id INTEGER, post_id INTEGER, status TEXT, meta_campaign_id TEXT, created_at TEXT DEFAULT (datetime('now')));`);
  return db;
}
function user(db, id, lang, extra) {
  const e = extra || {};
  db.prepare('INSERT INTO users (id, email, lang, publishing_stopped, is_guest) VALUES (?, ?, ?, ?, ?)')
    .run(id, 'u' + id + '@test.dev', lang || 'es', e.stopped || 0, e.guest || 0);
}
function sub(db, uid) { db.prepare('INSERT INTO push_subscriptions (user_id, endpoint) VALUES (?, ?)').run(uid, 'https://push.test/' + uid); }
function capture() { const sent = []; return { sent, fn: async (uid, payload) => { sent.push({ uid, payload }); return { ok: true, sent: 1 }; } }; }

// Martes 1/12/2026 13:00 UTC = 10:00 BA (martes) = 08:00 NY.
// Jueves 3/12/2026 13:00 UTC = 10:00 BA (jueves); 15:00 UTC = 10:00 NY.
const TUE_10_BA = new Date('2026-12-01T13:00:00Z');
const TUE_10_NY = new Date('2026-12-01T15:00:00Z');
const THU_10_BA = new Date('2026-12-03T13:00:00Z');
const THU_10_NY = new Date('2026-12-03T15:00:00Z');
const TUE_NEXT = new Date('2026-12-08T13:00:00Z'); // martes siguiente, 10:00 BA
const BA = 'America/Argentina/Buenos_Aires';
const NY = 'America/New_York';

// --- puras: día, semana, ventana, textos ---
ok(W.weekdayInTz(TUE_10_BA, BA) === 2, 'A1 · el 1/12/2026 es martes en BA');
ok(W.weekdayInTz(THU_10_BA, BA) === 4, 'A2 · el 3/12/2026 es jueves en BA');
ok(W.weekKeyInTz(TUE_10_BA, BA) === '2026-11-30', 'A3 · week_key del martes = el lunes 30/11');
ok(W.weekKeyInTz(THU_10_BA, BA) === '2026-11-30', 'A4 · week_key del jueves = la misma semana');
ok(W.weekKeyInTz(new Date('2026-12-06T13:00:00Z'), BA) === '2026-11-30', 'A5 · el domingo cierra la misma semana');
ok(W.weekKeyInTz(TUE_NEXT, BA) === '2026-12-07', 'A6 · el martes siguiente abre semana nueva');
ok(W.kindDueOn(TUE_10_BA, BA) === 'impulso', 'A7 · martes 10:00 toca impulsar');
ok(W.kindDueOn(THU_10_BA, BA) === 'referidos', 'A8 · jueves 10:00 toca referidos');
ok(W.kindDueOn(new Date('2026-12-02T13:00:00Z'), BA) === null, 'A9 · miércoles 10:00 no toca ninguna');
ok(W.kindDueOn(new Date('2026-12-01T12:59:00Z'), BA) === null, 'A10 · martes 09:59 BA: fuera de ventana');
ok(W.kindDueOn(new Date('2026-12-01T14:00:00Z'), BA) === null, 'A11 · martes 11:00 BA: fuera de ventana');
ok(W.kindDueOn(TUE_10_BA, NY) === null, 'A12 · el mismo instante en NY es 08:00: no toca (la zona manda)');
ok(W.boostText('es', 1240).body === 'Tu posteo más visto de la semana llegó a 1.240 personas — puede llegar más lejos.', 'A13 · texto impulsar ES con el dato real de alcance');
ok(W.boostText('en', 1240).body === 'Your most-viewed post this week reached 1,240 people — it can go further.', 'A14 · texto impulsar EN espejo');
ok(W.referralText('es').body === 'Traé un negocio a Posty y pagá la mitad todos los meses, mientras ese negocio siga en Posty.', 'A15 · texto referidos ES (la regla verdadera: mitad TODOS los meses, no una sola vez)');
ok(W.referralText('en').body === 'Bring a business to Posty and pay half every month, while that business stays with Posty.', 'A16 · texto referidos EN espejo');
ok(!/amigos|friends/i.test(W.referralText('es').body + W.referralText('en').body), 'A17 · ningún texto dice amigos/friends');
ok(!/próximo mes|próxima factura|next month|next bill/i.test(W.referralText('es').body + W.referralText('en').body), 'A17b · ningún texto presenta el beneficio como de una sola vez (corrección del dueño 30/11 22:03)');

(async () => {
  const ganador = { post_id: 77, image_path: '/media/ganador.jpg', media_type: 'image', reach: 1240, likes: 40, comments: 5, saved: 12, shares: 3 };

  // --- (a) impulsar con ganador: payload exacto + marca + anti-repetición ---
  {
    const db = freshDb(); user(db, 1, 'es'); sub(db, 1);
    const cap = capture();
    const opts = { now: TUE_10_BA, pushFn: cap.fn, tzOf: () => BA, mejorPosteoDe: async () => ganador };
    const r1 = await W.sendWeeklyPushes(db, opts);
    ok(r1.sent === 1 && cap.sent.length === 1, 'A18 · con ganador válido la push de impulsar se genera');
    const p = cap.sent[0].payload;
    ok(p.url === '/#/app/ads?impulsar=77', 'A19 · el aterrizaje es EXACTO ese posteo en Ads (?impulsar=77)', p.url);
    ok(p.body === 'Tu posteo más visto de la semana llegó a 1.240 personas — puede llegar más lejos.', 'A20 · el cuerpo lleva el alcance real');
    ok(p.data && p.data.postId === '77' && p.data.kind === 'impulso_semanal', 'A21 · data de la push: kind + postId');
    ok(p.image === 'https://postycommunitymanager.com/media/ganador.jpg', 'A22 · la push es rica: lleva la foto del posteo');
    const log = db.prepare('SELECT * FROM weekly_push_log WHERE user_id = 1').all();
    ok(log.length === 1 && log[0].kind === 'impulso' && log[0].week_key === '2026-11-30' && log[0].post_id === 77, 'A23 · queda registrada en weekly_push_log (semana + posteo)');
    const r2 = await W.sendWeeklyPushes(db, opts);
    ok(r2.sent === 0 && cap.sent.length === 1, 'A24 · anti-repetición: el mismo barrido otra vez no reenvía');
    const r3 = await W.sendWeeklyPushes(db, { ...opts, now: TUE_NEXT });
    ok(r3.sent === 1 && cap.sent.length === 2, 'A25 · la semana siguiente vuelve a salir');
  }

  // --- (a2) sin ganador: silencio total, sin marca ---
  {
    const db = freshDb(); user(db, 1, 'es'); sub(db, 1);
    const cap = capture();
    const r = await W.sendWeeklyPushes(db, { now: TUE_10_BA, pushFn: cap.fn, tzOf: () => BA, mejorPosteoDe: async () => null });
    ok(r.sent === 0 && cap.sent.length === 0, 'A26 · sin ganador NO hay push esa semana (nunca un posteo mediocre)');
    ok(db.prepare('SELECT COUNT(*) AS c FROM weekly_push_log').get().c === 0, 'A27 · sin ganador no se marca nada');
  }

  // --- (a3) ganador ya impulsado: no se recomienda pagar dos veces ---
  {
    const db = freshDb(); user(db, 1, 'es'); sub(db, 1);
    db.prepare("INSERT INTO ad_boosts (user_id, post_id, status) VALUES (1, 77, 'active')").run();
    const cap = capture();
    const r = await W.sendWeeklyPushes(db, { now: TUE_10_BA, pushFn: cap.fn, tzOf: () => BA, mejorPosteoDe: async () => ganador });
    ok(r.sent === 0 && cap.sent.length === 0, 'A28 · ganador con impulso vivo: no se recomienda');
    const db2 = freshDb(); user(db2, 1, 'es'); sub(db2, 1);
    db2.prepare("INSERT INTO ad_boosts (user_id, post_id, status, meta_campaign_id) VALUES (1, 77, 'error', 'camp_123')").run();
    const cap2 = capture();
    const r2 = await W.sendWeeklyPushes(db2, { now: TUE_10_BA, pushFn: cap2.fn, tzOf: () => BA, mejorPosteoDe: async () => ganador });
    ok(r2.sent === 0, 'A29 · ganador con campaña creada en Meta (<48 h, en revisión): tampoco se recomienda');
  }

  // --- (a4) sin resolver del servidor: no se inventa ganador ---
  {
    const db = freshDb(); user(db, 1, 'es'); sub(db, 1);
    const cap = capture();
    const r = await W.sendWeeklyPushes(db, { now: TUE_10_BA, pushFn: cap.fn, tzOf: () => BA });
    ok(r.sent === 0 && r.errors.includes('sin_resolver_mejor'), 'A30 · sin mejorPosteoDe no sale la de impulsar (fail-closed)');
  }

  // --- (b) referidos: aterrizaje y textos por idioma; el martes NO sale ---
  {
    const db = freshDb(); user(db, 1, 'es'); user(db, 2, 'en'); sub(db, 1); sub(db, 2);
    const cap = capture();
    const tzOf = (uid) => (uid === 2 ? NY : BA);
    const rTue = await W.sendWeeklyPushes(db, { now: TUE_10_BA, pushFn: cap.fn, tzOf, mejorPosteoDe: async () => null });
    const rTue2 = await W.sendWeeklyPushes(db, { now: TUE_10_NY, pushFn: cap.fn, tzOf, mejorPosteoDe: async () => null });
    ok(cap.sent.length === 0, 'A31 · el martes no sale la de referidos (días distintos)');
    const rThu = await W.sendWeeklyPushes(db, { now: THU_10_BA, pushFn: cap.fn, tzOf, mejorPosteoDe: async () => null });
    ok(rThu.sent === 1 && cap.sent.length === 1, 'A32 · el jueves 10:00 BA sale la de referidos de la cuenta BA (la de NY espera su hora)');
    const rThu2 = await W.sendWeeklyPushes(db, { now: THU_10_NY, pushFn: cap.fn, tzOf, mejorPosteoDe: async () => null });
    ok(rThu2.sent === 1 && cap.sent.length === 2, 'A32b · el jueves 10:00 NY sale la de la cuenta NY');
    const pEs = cap.sent.find((s) => s.uid === 1).payload;
    const pEn = cap.sent.find((s) => s.uid === 2).payload;
    ok(pEs.url === '/#/app/inicio?referidos=1' && pEn.url === '/#/app/inicio?referidos=1', 'A33 · el aterrizaje abre la hoja de referidos (?referidos=1)');
    ok(pEs.body === 'Traé un negocio a Posty y pagá la mitad todos los meses, mientras ese negocio siga en Posty.', 'A34 · cuerpo ES de referidos');
    ok(pEn.body === 'Bring a business to Posty and pay half every month, while that business stays with Posty.', 'A35 · cuerpo EN de referidos');
    const rThu3 = await W.sendWeeklyPushes(db, { now: THU_10_NY, pushFn: cap.fn, tzOf, mejorPosteoDe: async () => null });
    ok(rThu3.sent === 0, 'A36 · anti-repetición también en referidos');
  }

  // --- (d) la zona del negocio manda la hora ---
  {
    const db = freshDb(); user(db, 2, 'en'); sub(db, 2);
    const cap = capture();
    const opts = { pushFn: cap.fn, tzOf: () => NY, mejorPosteoDe: async () => ganador };
    const r1 = await W.sendWeeklyPushes(db, { ...opts, now: TUE_10_BA }); // 08:00 en NY
    ok(r1.sent === 0 && cap.sent.length === 0, 'A37 · 10:00 BA pero 08:00 en el negocio (NY): no sale');
    const r2 = await W.sendWeeklyPushes(db, { ...opts, now: TUE_10_NY }); // 10:00 en NY
    ok(r2.sent === 1 && cap.sent[0].payload.url === '/#/app/ads?impulsar=77', 'A38 · a las 10:00 DEL NEGOCIO sale, con su posteo');
  }

  // --- elegibilidad y transporte ---
  {
    const db = freshDb();
    user(db, 1, 'es', { guest: 1 }); sub(db, 1);
    user(db, 2, 'es', { stopped: 1 }); sub(db, 2);
    user(db, 3, 'es'); // sin suscripción
    const cap = capture();
    const r = await W.sendWeeklyPushes(db, { now: THU_10_BA, pushFn: cap.fn, tzOf: () => BA, mejorPosteoDe: async () => ganador });
    ok(r.sent === 0 && cap.sent.length === 0, 'A39 · invitado, cuenta frenada y cuenta sin suscripción no reciben nada');
  }
  {
    const db = freshDb(); user(db, 1, 'es'); sub(db, 1);
    let failFirst = true;
    const pushFn = async () => { if (failFirst) { failFirst = false; return { ok: false, reason: 'no_vapid' }; } return { ok: true, sent: 1 }; };
    const opts = { now: THU_10_BA, pushFn, tzOf: () => BA, mejorPosteoDe: async () => null };
    const r1 = await W.sendWeeklyPushes(db, opts);
    ok(r1.sent === 0 && db.prepare('SELECT COUNT(*) AS c FROM weekly_push_log').get().c === 0, 'A40 · transporte caído: no se marca (el barrido reintenta)');
    const r2 = await W.sendWeeklyPushes(db, opts);
    ok(r2.sent === 1, 'A41 · con el transporte de vuelta, el reintento dentro de la ventana envía');
  }

  // ================= §B · estáticos =================
  console.log('\n— B. Cableado y sellos —');
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const SCH = fs.readFileSync(path.join(ROOT, 'scheduler.js'), 'utf8');
  const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const MOD = fs.readFileSync(path.join(ROOT, 'weekly-pushes.js'), 'utf8');

  ok(SRV.includes('async function mejorPosteoSemanaDe('), 'B1 · server.js suma mejorPosteoSemanaDe (la regla única fuera del endpoint)');
  ok(SRV.includes('elegirMejorPosteoSemana(filtrarPosteosVivos(rows, vivo))'), 'B2 · el resolver usa la misma función + filtro de vivos que el endpoint');
  ok(/module\.exports = \{[^}]*userTz, mejorPosteoSemanaDe/.test(SRV), 'B3 · server.js exporta userTz y mejorPosteoSemanaDe para el barrido');
  ok(SRV.includes("const BUILD_ID = '20261105-v1459';"), 'B4 · BUILD_ID v1459');
  ok(SCH.includes("require('./weekly-pushes')") && SCH.includes('sendWeeklyPushes'), 'B5 · scheduler.js corre el barrido semanal');
  ok(SCH.includes('srv.mejorPosteoSemanaDe') && SCH.includes('srv.userTz'), 'B6 · el barrido pasa tzOf (zona del negocio) y el resolver del servidor');
  ok(APP.includes('function pzImpulsarIntencion(') && APP.includes("q.get('impulsar')") && APP.includes('pzBoostOpenById(pid)'), 'B7 · app.js: la intención ?impulsar abre la hoja de ESE posteo');
  ok(APP.includes('try { pzImpulsarIntencion(); } catch'), 'B8 · la intención de impulsar se honra al pintar el tab Ads');
  ok(APP.includes('function pzReferidosIntencion(') && APP.includes("q.get('referidos')") && APP.includes('rsShareOpen()'), 'B9 · app.js: la intención ?referidos=1 abre la hoja de referidos');
  ok(APP.includes('try { pzReferidosIntencion(); } catch'), 'B10 · la intención de referidos se honra al entrar a Inicio');
  ok(APP.includes("const PZ_BUILD = '20261105-v1459';"), 'B11 · PZ_BUILD v1459 (paridad)');
  ok(IDX.includes('app.js?v=1035'), 'B12 · index ES sirve app.js?v=1035');
  ok(MOD.includes("url: '/#/app/ads?impulsar=' + postId") && MOD.includes("url: '/#/app/inicio?referidos=1'"), 'B13 · el módulo emite los dos aterrizajes exactos');
  ok(MOD.includes('BOOST_WEEKDAY = 2') && MOD.includes('REF_WEEKDAY = 4'), 'B14 · días distintos: impulsar martes, referidos jueves');

  console.log('\nRESULTADO: ' + pass + ' ok · ' + fail + ' MAL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(1); });
