#!/usr/bin/env node
/* LOTE RITMO-DE-POSTEOS-EN-AJUSTES (dueño 29/11 22:23–22:24, chat
   Posty CM, textual: «El minimo es 2 dias, maximo y predeterminado 7»).
   SPEC CERRADA:
   - Ajustes gana la sección «Ritmo de posteos»: los 7 días como
     interruptores, todos prendidos por defecto (7 = máximo y
     predeterminado).
   - MÍNIMO 2: apagar el penúltimo día activo NO aplica el cambio y
     avisa en humano («El mínimo es 2 días por semana»); el servidor
     exige lo mismo (400 minimo_2_dias) y el estado no cambia.
   - La semana se arma SOLO en los días elegidos: los motores de
     agenda (assignScheduleSlots, armarNextFeedSlot, nextFreeReelSlot,
     proximosDiasLibres) saltan los días fuera del ritmo, y el
     asegurador del día (ensureTodayPost) no genera ni promueve en un
     día apagado (reason 'dia_sin_ritmo'). Los días apagados no son
     deuda ni hueco en Semana/Inicio (la tira cuenta contra el total
     del ritmo y su detalle es neutro) ni en el conserje (urgencia,
     mini y producción de mañana no los marcan como falta).
   - La PRUEBA de 3 días NO cambia: el freno de ritmo no corre para
     cuentas en prueba (manda desde la primera semana paga).
   - El precio no cambia; una sola línea honesta en la sección:
     «Postear todos los días es lo que mejor funciona.»
   §A estáticos · §B API con boot real (nace en 7, guarda 3, freno
   del mínimo, /api/auth/me) · §C motores reales vía proceso hijo
   (slots solo en días de ritmo; ensure frenado en día apagado y
   vivo en día de ritmo; la prueba queda fuera del freno) · §D
   funciones puras del cliente en VM (mini n/N y detalle neutro de
   la tira) · §E Chromium 390px (la sección en Ajustes ES+EN con el
   freno visible, y el Inicio de una cuenta cuyo hoy es día apagado:
   la tira dice el neutro, no la promesa de armado).
   (RE-PIN · LOTE INICIO-SIN-BLOQUE-GRANDE · v1435 · 30/11: los pins
   de sello van a v1435 y app.js?v=1016. El lote saca el bloque
   grande del posteo del día del Inicio (decisión del dueño del
   30/11 que revierte v1431); el tema de esta suite no se toca.
   styles.css no se toca (styles?v=20261433).) */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-ritmo-posteos');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ===================== MODO SIEMBRA (§C) =====================
if (process.env.RITMO_SEED === '1') {
  const DATA = process.env.DATA_DIR;
  // Zona donde ahora es de mañana/mediodía: el slot de hoy a las
  // 19:00 queda en el futuro y programarHoy puede promover.
  const CANDS = ['America/Los_Angeles', 'America/New_York', 'America/Argentina/Buenos_Aires', 'Europe/Madrid', 'Asia/Tokyo', 'Pacific/Auckland'];
  let TZSEL = '';
  for (const tz of CANDS) {
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    if (h >= 7 && h <= 16) { TZSEL = tz; break; }
  }
  if (!TZSEL) TZSEL = 'America/Los_Angeles';
  fs.writeFileSync(path.join(DATA, 'tzsel.txt'), TZSEL);
  const db = require('./db');
  require('./guest-trial').ensureSchema(db);
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const ymdIn = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const hoyYmd = ymdIn(TZSEL);
  const [Y, M, D] = hoyYmd.split('-').map(Number);
  const dowUtc = new Date(Date.UTC(Y, M - 1, D)).getUTCDay();
  const hoyISO = dowUtc === 0 ? 7 : dowUtc; // 1=Lun..7=Dom
  const otros = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== hoyISO);
  const ritmoStr = (set) => [1, 2, 3, 4, 5, 6, 7].map((d) => (set.includes(d) ? '1' : '0')).join('');
  const mkUser = (email, planStatus, ritmo, extra) => {
    const r = db.prepare('INSERT INTO users (email, password_hash, plan_status, ritmo_dias, lang) VALUES (?,?,?,?,?)')
      .run(email, hash, planStatus, ritmo, 'es');
    const uid = Number(r.lastInsertRowid);
    if (extra) db.prepare(`UPDATE users SET ${extra} WHERE id = ?`).run(uid);
    db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?,?,0)').run(uid, TZSEL);
    db.prepare('INSERT INTO profiles (user_id, business_name, description, ig_username, ig_connected) VALUES (?,?,?,?,1)')
      .run(uid, 'Negocio Suite', 'Cafetería de especialidad en el barrio, con panificación propia y café de origen.', 'suite_' + uid);
    return uid;
  };
  const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const mkDraft = (uid) => db.prepare(`INSERT INTO posts (user_id, image_path, caption, status, media_type, approval, created_at)
    VALUES (?, '/media/es-1.jpg', 'Borrador de la suite', 'draft', 'image', 'pending', ?)`).run(uid, nowSql());
  const ids = {};
  ids.slots = mkUser('slots@suite.local', 'active', ritmoStr([1, 3, 5])); // Lun·Mié·Vie
  ids.full = mkUser('full@suite.local', 'active', ''); // sin elección: los 7
  ids.off = mkUser('off@suite.local', 'active', ritmoStr([otros[0], otros[1]])); // hoy APAGADO
  mkDraft(ids.off);
  ids.on = mkUser('on@suite.local', 'active', ritmoStr([hoyISO, otros[0]])); // hoy PRENDIDO
  mkDraft(ids.on);
  ids.trial = mkUser('trial@suite.local', 'trial', ritmoStr([otros[0], otros[1]]),
    `trial_started_at = ${Date.now() - 3600000}, trial_ends_at = ${Date.now() + 3 * 86400000}`); // hoy APAGADO pero en prueba
  mkDraft(ids.trial);
  fs.writeFileSync(path.join(DATA, 'ids.json'), JSON.stringify({ ids, hoyISO, tz: TZSEL }));
  console.log('SEED ok', JSON.stringify({ ids, hoyISO, tz: TZSEL }));
  process.exit(0);
}

// ===================== §A · ESTÁTICOS =====================
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const CHUNK = fs.readFileSync(path.join(ROOT, 'public', 'chunk-ajustes.js'), 'utf8');
const DBJS = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const VISTA = fs.readFileSync(path.join(ROOT, 'conserje-vista.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');

console.log('\n— A. Estáticos: sellos y forma —');
ok(SRV.includes("const BUILD_ID = '20261105-v1435'"), 'A1 · BUILD de server.js en v1435');
ok(APP.includes("const PZ_BUILD = '20261105-v1435'"), 'A2 · PZ_BUILD de app.js en v1435 (paridad)');
ok(IDX.includes('app.js?v=1016'), 'A3 · index ES sirve app.js?v=1016');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261433 en AMBOS index, SIN CAMBIO (el valor es de v1433; este lote no toca styles.css)');
ok(DBJS.includes("ALTER TABLE users ADD COLUMN ritmo_dias TEXT NOT NULL DEFAULT ''"), 'A5 · db.js suma users.ritmo_dias (default vacío = los 7 días)');
ok(SRV.includes("app.get('/api/settings/ritmo'") && SRV.includes("app.post('/api/settings/ritmo'"), 'A6 · endpoints GET/POST /api/settings/ritmo');
ok(SRV.includes("error: 'minimo_2_dias'") && SRV.includes('El mínimo es 2 días por semana'), 'A7 · el servidor exige el mínimo de 2 con su aviso humano');
ok(SRV.includes('function ritmoDiasArrayDe(uid)') && SRV.includes('function ritmoSetDe(uid)'), 'A8 · helpers ritmoDiasArrayDe/ritmoSetDe definidos');
ok(SRV.includes("reason: 'dia_sin_ritmo'"), 'A9 · ensureTodayPost frena el día fuera de ritmo (dia_sin_ritmo)');
{
  const iSlots = SRV.indexOf('function assignScheduleSlots');
  ok(iSlots > 0 && SRV.slice(iSlots, iSlots + 4200).includes('ritmoSet.has(weekdayOfYmd(k))'), 'A10 · assignScheduleSlots salta los días fuera del ritmo');
}
ok(SRV.includes('ritmo_dias: ritmoDiasArrayDe(user.id)'), 'A11 · /api/auth/me expone ritmo_dias al cliente');
ok(CHUNK.includes('id="ajsec-ritmo"') && CHUNK.includes('Ritmo de posteos') && CHUNK.includes('Posting rhythm'), 'A12 · la sección «Ritmo de posteos» existe en Ajustes (ES+EN)');
ok(CHUNK.includes('El mínimo es 2 días por semana') && CHUNK.includes('The minimum is 2 days a week'), 'A13 · el aviso del mínimo está en la sección, en humano (ES+EN)');
ok(CHUNK.includes('Postear todos los días es lo que mejor funciona.') && CHUNK.includes('Posting every day is what works best.'), 'A14 · la única línea honesta de la sección (ES+EN)');
ok(CHUNK.includes("api.post('/api/settings/ritmo'") && CHUNK.includes("api.get('/api/settings/ritmo'"), 'A15 · la sección lee y guarda por /api/settings/ritmo');
ok(CHUNK.includes("'ritmo'") && CHUNK.includes('data-ajnav="ritmo"'), 'A16 · la fila del menú y la navegación de secciones conocen «ritmo»');
ok(APP.includes('function pzRitmoDias()') && APP.includes('function pzRitmoActivos()'), 'A17 · app.js define pzRitmoDias/pzRitmoActivos');
ok(APP.includes('no es uno de tus días de posteo') && APP.includes('not one of your posting days'), 'A18 · el detalle de la tira tiene su neutro de día apagado (ES+EN)');
ok(VISTA.includes('function esDiaDeRitmoDe(db, uid, key)'), 'A19 · el conserje conoce el ritmo (esDiaDeRitmoDe)');
{
  const fns = new Set();
  for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
  ok(fns.size === 1828, 'A20 · censo de funciones de app.js: 1828 (1826 de v1433 + pzRitmoDias + pzRitmoActivos)', 'conteo=' + fns.size);
}

// ===================== BOOT helpers =====================
const NM = fs.existsSync('/home/hatch/workspace/posta/node_modules')
  ? '/home/hatch/workspace/posta/node_modules' : path.join(ROOT, 'node_modules');
async function boot(port, dataDir, mediaDir, extraEnv) {
  fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(mediaDir, { recursive: true });
  const child = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, MEDIA_DIR: mediaDir, ADMIN_TOKEN: 'suite-token', NODE_PATH: NM, ...(extraEnv || {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/api/version'); if (r.ok) return { child, base }; } catch (e) {}
    await sleep(500);
  }
  throw new Error('el servidor no levantó en :' + port);
}
async function j(base, p, opts) {
  const r = await fetch(base + p, opts);
  let body = null; try { body = await r.json(); } catch (e) {}
  let cookies = [];
  try { cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []; } catch (e) {}
  return { status: r.status, body, cookie: cookies.map((c) => c.split(';')[0]).join('; ') };
}
// La sesión de Posty es por cookie: register/login la dejan en el
// Set-Cookie de la respuesta y los endpoints la exigen.
async function loginCookie(base, email, password) {
  const r = await j(base, '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return r.cookie;
}
const killPid = (pid) => { try { process.kill(pid, 'SIGTERM'); } catch (e) {} };

// ===================== MAIN =====================
(async () => {
  const uniq = Date.now().toString(36);

  // ---------- §B · API con boot real ----------
  console.log('\n— B. API del ritmo con boot real —');
  const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'ritmo-b-'));
  const B = await boot(35931, path.join(dirB, 'data'), path.join(dirB, 'media'));
  try {
    const reg = await j(B.base, '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `ritmo-${uniq}@suite.local`, password: 'suite-pass-1' }),
    });
    ok(reg.status === 200 && reg.body && reg.body.ok === true && !!reg.cookie, 'B0 · registro de la cuenta de la suite (sesión por cookie)');
    const H = { 'content-type': 'application/json', cookie: reg.cookie };
    const g0 = await j(B.base, '/api/settings/ritmo', { headers: H });
    ok(g0.body && g0.body.ok && Array.isArray(g0.body.dias) && g0.body.dias.length === 7 && g0.body.dias.every((d) => d === true) && g0.body.activos === 7,
      'B1 · una cuenta NUEVA nace en 7 (todos los días prendidos)', JSON.stringify(g0.body));
    const p3 = await j(B.base, '/api/settings/ritmo', { method: 'POST', headers: H, body: JSON.stringify({ dias: [true, false, true, false, true, false, false] }) });
    ok(p3.body && p3.body.ok && p3.body.activos === 3, 'B2 · guardar 3 días (Lun·Mié·Vie) aplica sin trabas', JSON.stringify(p3.body));
    const g1 = await j(B.base, '/api/settings/ritmo', { headers: H });
    ok(g1.body && g1.body.activos === 3 && g1.body.dias[0] === true && g1.body.dias[1] === false && g1.body.dias[4] === true,
      'B3 · el GET confirma el ritmo guardado', JSON.stringify(g1.body));
    const me = await j(B.base, '/api/auth/me', { headers: H });
    ok(me.body && me.body.user && Array.isArray(me.body.user.ritmo_dias) && me.body.user.ritmo_dias.filter(Boolean).length === 3,
      'B4 · /api/auth/me expone el mismo ritmo al cliente (user.ritmo_dias, lo que app.js aplana en ME)', JSON.stringify(me.body && me.body.user && me.body.user.ritmo_dias));
    const p1 = await j(B.base, '/api/settings/ritmo', { method: 'POST', headers: H, body: JSON.stringify({ dias: [true, false, false, false, false, false, false] }) });
    ok(p1.status === 400 && p1.body && p1.body.error === 'minimo_2_dias' && p1.body.message === 'El mínimo es 2 días por semana',
      'B5 · bajar a 1 día: el servidor FRENA con minimo_2_dias y el aviso humano', JSON.stringify(p1.body));
    const g2 = await j(B.base, '/api/settings/ritmo', { headers: H });
    ok(g2.body && g2.body.activos === 3, 'B6 · tras el freno, el estado NO cambió (sigue en 3)', JSON.stringify(g2.body));
    const p2 = await j(B.base, '/api/settings/ritmo', { method: 'POST', headers: H, body: JSON.stringify({ dias: [false, true, false, false, false, true, false] }) });
    ok(p2.body && p2.body.ok && p2.body.activos === 2, 'B7 · bajar a 2 días SÍ se puede (el mínimo es el piso, no una traba)', JSON.stringify(p2.body));
    const pBad = await j(B.base, '/api/settings/ritmo', { method: 'POST', headers: H, body: JSON.stringify({ dias: [true, true] }) });
    ok(pBad.status === 400, 'B8 · un ritmo mal formado se rechaza (400)', JSON.stringify(pBad.body));
    const pAll = await j(B.base, '/api/settings/ritmo', { method: 'POST', headers: H, body: JSON.stringify({ dias: [true, true, true, true, true, true, true] }) });
    ok(pAll.body && pAll.body.ok && pAll.body.activos === 7, 'B9 · volver a los 7 días también aplica al toque', JSON.stringify(pAll.body));
  } finally { killPid(B.child.pid); await sleep(400); }

  // ---------- §C · Motores reales (proceso hijo) ----------
  console.log('\n— C. Motores de agenda y del día con ritmo —');
  const dirC = fs.mkdtempSync(path.join(os.tmpdir(), 'ritmo-c-'));
  const dataC = path.join(dirC, 'data'); fs.mkdirSync(dataC, { recursive: true });
  execFileSync('node', [__filename], { env: { ...process.env, RITMO_SEED: '1', DATA_DIR: dataC, NODE_PATH: NM }, stdio: 'inherit' });
  const seedInfo = JSON.parse(fs.readFileSync(path.join(dataC, 'ids.json'), 'utf8'));
  const IDS = seedInfo.ids, TZC = seedInfo.tz, HOYISO = seedInfo.hoyISO;
  const childCode = `
    const srv = require(${JSON.stringify(path.join(ROOT, 'server.js'))});
    const ids = ${JSON.stringify(IDS)};
    const tz = ${JSON.stringify(TZC)};
    const out = {};
    setTimeout(async () => {
      try {
        const toArr = (m) => [...m.entries()].map(([id, v]) => ({ id, scheduled_for: v }));
        const drafts = [0, 1, 2, 3, 4].map((i) => ({ id: 9100 + i, media_type: 'image' }));
        out.slots = toArr(srv.assignScheduleSlots(ids.slots, drafts));
        const drafts2 = [0, 1, 2, 3, 4].map((i) => ({ id: 9200 + i, media_type: 'image' }));
        out.full = toArr(srv.assignScheduleSlots(ids.full, drafts2));
        const t0 = Date.now();
        out.off = await srv.ensureTodayPost(ids.off, tz, new Date());
        out.on = await srv.ensureTodayPost(ids.on, tz, new Date());
        out.trial = await srv.ensureTodayPost(ids.trial, tz, new Date());
        out.ms = Date.now() - t0;
        console.log('RITMO_JSON:' + JSON.stringify(out));
      } catch (e) { console.log('RITMO_ERR:' + (e && e.stack || e)); }
      process.exit(0);
    }, 3000);
  `;
  let childOut = '';
  try {
    childOut = execFileSync('node', ['-e', childCode], {
      env: { ...process.env, PORT: '35932', DATA_DIR: dataC, MEDIA_DIR: path.join(dirC, 'media'), ADMIN_TOKEN: 'suite-token', NODE_PATH: NM, OPENAI_API_KEY: '' },
      timeout: 120000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
  } catch (e) { childOut = String(e.stdout || '') + '\n' + String(e.stderr || ''); }
  const mJson = childOut.match(/RITMO_JSON:(\{.*\})/);
  ok(!!mJson, 'C0 · el proceso hijo corrió los motores reales', childOut.slice(-600));
  if (mJson) {
    const R = JSON.parse(mJson[1]);
    const wdIn = (isoStr) => {
      const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZC, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(isoStr));
      const [Y, Mo, D] = ymd.split('-').map(Number);
      const dw = new Date(Date.UTC(Y, Mo - 1, D)).getUTCDay();
      return dw === 0 ? 7 : dw;
    };
    const slotsRitmo = (R.slots || []).map((s) => s.scheduled_for);
    ok(slotsRitmo.length === 5 && slotsRitmo.every((s) => [1, 3, 5].includes(wdIn(s))),
      'C1 · la semana de una cuenta Lun·Mié·Vie cae SOLO en esos 3 días', slotsRitmo.map(wdIn).join(','));
    ok(new Set(slotsRitmo.map((s) => s.slice(0, 10))).size === 5, 'C2 · los 5 slots caen en 5 días distintos (sin apilarse en un día de ritmo)');
    const slotsFull = (R.full || []).map((s) => s.scheduled_for);
    ok(slotsFull.length === 5 && new Set(slotsFull.map((s) => s.slice(0, 10))).size === 5,
      'C3 · la cuenta sin elección (los 7 días) agenda en 5 días seguidos distintos, como siempre', slotsFull.map(wdIn).join(','));
    ok(R.off && R.off.ok === false && R.off.reason === 'dia_sin_ritmo',
      'C4 · ensureTodayPost en un día APAGADO frena con dia_sin_ritmo (no genera ni promueve)', JSON.stringify(R.off));
    ok(R.on && R.on.ok === true && R.on.fuente === 'borrador' && R.on.post && R.on.post.status === 'scheduled',
      'C5 · ensureTodayPost en un día de RITMO promueve el borrador de hoy, como siempre', JSON.stringify(R.on && { ok: R.on.ok, fuente: R.on.fuente }));
    ok(!(R.trial && R.trial.reason === 'dia_sin_ritmo') && R.trial && R.trial.ok === true,
      'C6 · la PRUEBA queda fuera del freno: con hoy apagado en su ritmo, su borrador se programa igual', JSON.stringify(R.trial && { ok: R.trial.ok, reason: R.trial.reason }));
    const { DatabaseSync } = require('node:sqlite');
    const dbR = new DatabaseSync(path.join(dataC, 'posta.db'), { readOnly: true });
    const offDraft = dbR.prepare("SELECT status FROM posts WHERE user_id = ? ORDER BY id DESC LIMIT 1").get(IDS.off);
    ok(offDraft && offDraft.status === 'draft', 'C7 · el borrador del día apagado quedó BORRADOR (nada se programó a escondidas)', JSON.stringify(offDraft));
    dbR.close();
  }

  // ---------- §D · Funciones puras del cliente (VM) ----------
  console.log('\n— D. Cliente: la semana y la tira cuentan contra el ritmo —');
  const vm = require('vm');
  const extractFn = (src, name) => {
    const i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('no se encontró ' + name);
    let depth = 0, j = src.indexOf('{', i);
    for (let k = j; k < src.length; k++) {
      if (src[k] === '{') depth++;
      else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
    }
    throw new Error('cierre no encontrado: ' + name);
  };
  const ctxD = {
    ME: { ritmo_dias: [true, false, true, false, true, false, false] },
    esc: (s) => String(s == null ? '' : s),
    pzIc: () => '',
    PZ_HOY_ARMAR_MOTIVO: '',
    console,
  };
  vm.createContext(ctxD);
  vm.runInContext(
    extractFn(APP, 'pzRitmoDias') + '\n' +
    extractFn(APP, 'pzRitmoActivos') + '\n' +
    extractFn(APP, 'pzHoyMotivoTxt') + '\n' +
    extractFn(APP, 'pzHoyVaciaPromesaHTML') + '\n' +
    extractFn(APP, 'pzHoySemanaMiniHTML') + '\n' +
    extractFn(APP, 'pzHoyTiraDetalleHTML'), ctxD);
  const semFake = { n: 3, lunes: '2026-11-23', dias: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ key: 'k' + i, estado: i % 2 ? 'fut' : 'pub' })) };
  const mini3 = ctxD.pzHoySemanaMiniHTML(semFake, false, 0);
  ok(mini3.includes('¡Semana completa!') && mini3.includes('cumplimos 3/3'),
    'D1 · con 3 posteos en un ritmo de 3 días, la mini dice «¡Semana completa!» y 3/3 (no deuda 3/7)', mini3.slice(0, 200));
  const semFake2 = { ...semFake, n: 2 };
  const mini2 = ctxD.pzHoySemanaMiniHTML(semFake2, false, 0);
  ok(mini2.includes('2/3') && !mini2.includes('¡Semana completa!'), 'D2 · con 2 de 3, la mini cuenta 2/3 contra el ritmo', mini2.slice(0, 200));
  ctxD.ME = {};
  const mini7 = ctxD.pzHoySemanaMiniHTML({ ...semFake, n: 5 }, false, 0);
  ok(mini7.includes('5/7'), 'D3 · sin elección guardada, la mini cuenta contra 7 (el predeterminado)', mini7.slice(0, 200));
  ctxD.ME = { ritmo_dias: [true, false, true, false, true, false, false] }; // Lun·Mié·Vie
  // La firma real es pzHoyTiraDetalleHTML(dia, {en, tz}): idx 0 = lunes.
  const detOff = ctxD.pzHoyTiraDetalleHTML(
    { idx: 1, esHoy: false, esManana: false, esPasado: true, revelado: true, post: null },
    { en: false, tz: 'America/Argentina/Buenos_Aires' });
  ok(detOff.includes('este día no es uno de tus días de posteo'),
    'D4 · el detalle de un día APAGADO sin posteo es neutro (no promesa de armado ni deuda)', detOff.slice(0, 200));
  const detOn = ctxD.pzHoyTiraDetalleHTML(
    { idx: 0, esHoy: true, esManana: false, esPasado: false, revelado: true, post: null },
    { en: false, tz: 'America/Argentina/Buenos_Aires' });
  ok(!detOn.includes('no es uno de tus días de posteo') && detOn.length > 40,
    'D5 · el detalle de un día de RITMO sin posteo NO usa el neutro (su camino sigue igual)', detOn.slice(0, 200));

  // ---------- §E · Chromium ----------
  console.log('\n— E. Render en Chromium 390px —');
  let chromium = null, exePath = null;
  for (const cand of ['/home/hatch/workspace/posty-stores/tools/node_modules/playwright-core', '/tmp/pw-boot/node_modules/playwright-core', path.join(ROOT, 'node_modules', 'playwright-core')]) {
    try { chromium = require(cand).chromium; if (chromium) break; } catch (e) {}
  }
  if (chromium) {
    const gl = require('child_process').execSync("ls -d ~/.cache/ms-playwright/chromium*/chrome-linux64/chrome 2>/dev/null | tail -1 || true").toString().trim();
    exePath = gl || undefined;
  }
  if (!chromium) { ok(false, 'E0 · playwright-core disponible para el render'); }
  else {
    const dirE = fs.mkdtempSync(path.join(os.tmpdir(), 'ritmo-e-'));
    const E = await boot(35933, path.join(dirE, 'data'), path.join(dirE, 'media'));
    const browser = await chromium.launch({ executablePath: exePath, args: ['--no-sandbox'] });
    try {
      const TZE = 'America/Los_Angeles';
      const hoyISOe = (() => {
        const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        const [Y, Mo, D] = ymd.split('-').map(Number);
        const dw = new Date(Date.UTC(Y, Mo - 1, D)).getUTCDay();
        return dw === 0 ? 7 : dw;
      })();
      const otrosE = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== hoyISOe);
      const ritmoE = [1, 2, 3, 4, 5, 6, 7].map((d) => d === otrosE[0] || d === otrosE[1]); // hoy APAGADO
      const mkAcct = async (email, lang) => {
        const reg = await j(E.base, '/api/auth/register', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password: 'suite-pass-1' }),
        });
        await j(E.base, '/api/settings/ritmo', { method: 'POST', headers: { 'content-type': 'application/json', cookie: reg.cookie }, body: JSON.stringify({ dias: ritmoE }) });
        return email;
      };
      const mailES = await mkAcct(`ritmo-es-${uniq}@suite.local`, 'es');
      const mailEN = await mkAcct(`ritmo-en-${uniq}@suite.local`, 'en');
      // Semilla directa: plan activo, zona LA, perfil con Instagram.
      const { DatabaseSync } = require('node:sqlite');
      const dbE = new DatabaseSync(path.join(dirE, 'data', 'posta.db'));
      const seedAcct = (email, lang) => {
        const u = dbE.prepare('SELECT id FROM users WHERE email = ?').get(email);
        dbE.prepare("UPDATE users SET plan_status = 'active', lang = ? WHERE id = ?").run(lang, u.id);
        dbE.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?,?,0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(u.id, TZE);
        dbE.prepare(`INSERT INTO profiles (user_id, business_name, description, ig_username, ig_connected)
          VALUES (?,?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, description = excluded.description, ig_username = excluded.ig_username, ig_connected = 1`)
          .run(u.id, 'Café Suite', 'Cafetería de especialidad en el barrio, con panificación propia y café de origen recién tostado.', 'cafesuite');
        return u.id;
      };
      seedAcct(`ritmo-es-${uniq}@suite.local`, 'es');
      seedAcct(`ritmo-en-${uniq}@suite.local`, 'en');
      dbE.close();

      const dismissOverlays = async (page) => {
        for (let i = 0; i < 8; i++) {
          const clicked = await page.evaluate(() => {
            const vis = (el) => !!(el && el.offsetParent !== null);
            const cands = [...document.querySelectorAll('button, a')].filter(vis);
            const skip = cands.find((b) => /^(Ahora no|Not now|Omitir|Saltar|Skip|Después|Mas tarde|Más tarde)$/i.test((b.textContent || '').trim()));
            if (skip) { skip.click(); return 'skip'; }
            const cerrar = document.querySelector('.pz-onb-x, [data-close], .sheet-x');
            if (cerrar && vis(cerrar)) { cerrar.click(); return 'x'; }
            return '';
          }).catch(() => '');
          if (!clicked) break;
          await sleep(500);
        }
      };
      const newPage = async (email) => {
        // La puerta de la lista de espera deja pasar el shell solo
        // con sesión: la cookie de login va inyectada en el contexto
        // ANTES de la primera navegación (un goto de solo-hash no
        // vuelve a pedir el documento y la puerta no se reevalúa).
        const cookieHeader = await loginCookie(E.base, email, 'suite-pass-1');
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: TZE });
        const pairs = String(cookieHeader || '').split('; ').filter(Boolean).map((kv) => {
          const i = kv.indexOf('=');
          return { name: kv.slice(0, i), value: kv.slice(i + 1), url: E.base };
        });
        if (pairs.length) await context.addCookies(pairs);
        const page = await context.newPage();
        return { context, page };
      };

      // E·Ajustes ES + freno visible
      {
        const { context, page } = await newPage(mailES);
        await page.goto(E.base + '/#/app/ajustes?ritmo=1', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#ajsec-ritmo', { timeout: 20000 }).catch(() => {});
        await dismissOverlays(page);
        await page.waitForSelector('#ajsec-ritmo .toggle', { timeout: 20000 }).catch(() => {});
        const sec = await page.evaluate(() => {
          const s = document.querySelector('#ajsec-ritmo');
          if (!s) return null;
          const r = s.getBoundingClientRect();
          return { texto: s.innerText, toggles: s.querySelectorAll('.toggle').length, visibles: r.height > 50, resumen: (document.querySelector('#ajStRitmo') || {}).textContent || '' };
        }).catch(() => null);
        ok(!!sec && sec.visibles && sec.texto.includes('Ritmo de posteos'), 'E1 · la sección «Ritmo de posteos» SE VE en Ajustes (ES)', JSON.stringify(sec && sec.texto.slice(0, 120)));
        ok(!!sec && sec.toggles === 7, 'E2 · los 7 interruptores de la semana están en la sección', 'toggles=' + (sec && sec.toggles));
        ok(!!sec && sec.texto.includes('Postear todos los días es lo que mejor funciona.'), 'E3 · la línea honesta se lee en la sección');
        ok(!!sec && /2 días por semana/.test(sec.resumen), 'E4 · el resumen dice el ritmo guardado (2 días por semana)', sec && sec.resumen);
        await page.evaluate(() => { const s = document.querySelector('#ajsec-ritmo'); if (s) s.scrollIntoView({ block: 'start' }); });
        await sleep(400);
        await page.screenshot({ path: path.join(QA, '01-ajustes-ritmo-es.png') });
        // El freno en vivo: con 2 activos, apagar uno más NO aplica.
        const freno = await page.evaluate(async () => {
          const btns = [...document.querySelectorAll('#ritmoDias .toggle')];
          const on = btns.filter((b) => b.getAttribute('aria-checked') === 'true');
          if (on.length !== 2) return { mal: 'activos=' + on.length };
          on[0].click();
          await new Promise((r) => setTimeout(r, 500));
          const aviso = (document.querySelector('#ritmoAviso') || {}).textContent || '';
          const sigue = on[0].getAttribute('aria-checked') === 'true';
          return { aviso, sigue };
        }).catch((e) => ({ mal: String(e) }));
        ok(freno.sigue === true && /El mínimo es 2 días por semana/.test(freno.aviso || ''),
          'E5 · el FRENO en la pantalla: al querer bajar de 2, el interruptor no se apaga y el aviso humano se lee', JSON.stringify(freno));
        await page.screenshot({ path: path.join(QA, '02-ajustes-ritmo-freno.png') });
        // Y prender un tercer día sí aplica al toque. (La sección se
        // re-pinta tras guardar: se re-consultan los interruptores.)
        const sube = await page.evaluate(async () => {
          const off = [...document.querySelectorAll('#ritmoDias .toggle')].find((b) => b.getAttribute('aria-checked') === 'false');
          if (!off) return { mal: 'sin apagados' };
          off.click();
          await new Promise((r) => setTimeout(r, 900));
          const activos = [...document.querySelectorAll('#ritmoDias .toggle')].filter((b) => b.getAttribute('aria-checked') === 'true').length;
          return { resumen: (document.querySelector('#ajStRitmo') || {}).textContent || '', activos };
        }).catch((e) => ({ mal: String(e) }));
        ok(sube.activos === 3 && /3 días por semana/.test(sube.resumen || ''), 'E6 · prender un día más aplica al toque (sin confirmación ni trabas)', JSON.stringify(sube));
        await context.close();
      }

      // E·Ajustes EN (la app es un solo shell: la cuenta con lang
      // 'en' lo ve en inglés; /en/ es solo la landing pública)
      {
        const { context, page } = await newPage(mailEN);
        await page.goto(E.base + '/#/app/ajustes?ritmo=1', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#ajsec-ritmo', { timeout: 20000 }).catch(() => {});
        await dismissOverlays(page);
        const sec = await page.evaluate(() => {
          const s = document.querySelector('#ajsec-ritmo');
          return s ? { texto: s.innerText } : null;
        }).catch(() => null);
        ok(!!sec && sec.texto.includes('Posting rhythm') && sec.texto.includes('Posting every day is what works best.'),
          'E7 · la sección se ve en inglés: «Posting rhythm» + la línea honesta EN', sec && sec.texto.slice(0, 120));
        await page.evaluate(() => { const s = document.querySelector('#ajsec-ritmo'); if (s) s.scrollIntoView({ block: 'start' }); });
        await sleep(400);
        await page.screenshot({ path: path.join(QA, '03-ajustes-ritmo-en.png') });
        await context.close();
      }

      // E·Inicio con hoy apagado: la tira dice el neutro, no deuda.
      {
        const { context, page } = await newPage(mailES);
        await page.goto(E.base + '/#/app', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.pz-hoy-tira-detalle', { timeout: 25000 }).catch(() => {});
        await dismissOverlays(page);
        await page.waitForSelector('.pz-hoy-tira-detalle', { timeout: 15000 }).catch(() => {});
        const det = await page.evaluate(() => {
          const d = document.querySelector('.pz-hoy-tira-detalle');
          return d ? d.innerText : '';
        }).catch(() => '');
        ok(det.includes('este día no es uno de tus días de posteo'),
          'E8 · Inicio: hoy es día APAGADO y el detalle de la tira lo dice en neutro', det.slice(0, 160));
        ok(!/está en armado|Todavía no hay posteo/.test(det),
          'E9 · Inicio: el día apagado NO se presenta como posteo faltante ni en armado', det.slice(0, 160));
        await page.screenshot({ path: path.join(QA, '04-inicio-hoy-apagado.png'), fullPage: false });
        await context.close();
      }
    } finally {
      await browser.close().catch(() => {});
      killPid(E.child.pid);
      await sleep(400);
    }
  }

  console.log(`\nTOTAL RITMO: ${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
