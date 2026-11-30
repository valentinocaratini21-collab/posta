#!/usr/bin/env node
/* LOTE HORA-DEL-NEGOCIO (dueño 30/11 ~11:21 ART, chat Posty CM,
   textual: «Como podemos hacer que salgan 7pm del pais donde esta el
   usuario?» → «si, armalo asi» + «en ajustes, que se pueda ajustar el
   horario de posteo si asi lo desean»).
   SPEC CERRADA:
   - La zona de posteo se deriva del PAÍS DEL NEGOCIO
     (users.business_country, la fuente del riel v1410) → su zona
     principal (la de la capital). El aparato (settings.timezone)
     queda SOLO como respaldo sin país cargado. userTz es la fuente
     única: todos los motores (assignScheduleSlots, armarNextFeedSlot,
     nextFreeReelSlot, scheduleDraftsPerWeek, ensureTodayPost, la
     aprobación por voz, el planificador de Subir, proximosDiasLibres,
     programarHoy) heredan la zona y la hora configurada.
   - Ajustes gana «Horario de posteo» (junto a «Ritmo de posteos»):
     el dueño elige la HORA de salida (entera 6..23), 19:00
     predeterminada, una sola línea honesta: «Las 19:00 es el horario
     recomendado.». GET/POST /api/settings/horario.
   - LA REGLA DE LAS 4 HORAS corre contra la hora elegida (pieza
     lista ≥4 h antes → hoy a esa hora; si no, mañana a esa hora);
     con 19:00 es el caso predeterminado de siempre.
   - Las superficies leen la hora del POSTEO (scheduled_at): la
     píldora del detalle, el contador, el conserje y la barra de
     MARCA-HOY quedan correctos sin literales nuevos.
   §A estáticos · §B API con boot real (default 19:00, guardar,
   inválidos, /api/auth/me, /api/settings con la zona del negocio) ·
   §C motores reales vía proceso hijo (AR con aparato en NY sale a
   las 19:00 ART; hora elegida 21:00 ART; negocio US con aparato en
   ART sale a las 19:00 de NY; sin país manda el aparato; la regla
   de las 4 horas contra la hora nueva y contra la de siempre) ·
   §E Chromium 390px (la sección «Horario de posteo» ES+EN, el
   cambio de hora en vivo, y la píldora del detalle leyendo la hora
   del posteo). */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-hora-negocio');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ===================== helpers de tiempo =====================
function wallParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = {};
  for (const part of f.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { ymd: `${p.year}-${p.month}-${p.day}`, hh: Number(p.hour), mm: Number(p.minute) };
}
// Hora de pared (ymd + hh:mm) en una zona → instante UTC (iteración Intl).
function wallToUtcMs(ymd, hh, mm, tz) {
  const [Y, Mo, D] = ymd.split('-').map(Number);
  let guess = Date.UTC(Y, Mo - 1, D, hh, mm);
  for (let i = 0; i < 4; i++) {
    const w = wallParts(guess, tz);
    const cur = Date.UTC(...w.ymd.split('-').map((v, ix) => ix === 1 ? Number(v) - 1 : Number(v)), w.hh, w.mm);
    const want = Date.UTC(Y, Mo - 1, D, hh, mm);
    if (cur === want) return guess;
    guess += (want - cur);
  }
  return guess;
}

// ===================== MODO SIEMBRA (§C) =====================
if (process.env.HORA_SEED === '1') {
  const DATA = process.env.DATA_DIR;
  const db = require('./db');
  require('./guest-trial').ensureSchema(db);
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const mkUser = (email, pais, tzAparato, horaPosteo) => {
    const r = db.prepare('INSERT INTO users (email, password_hash, plan_status, lang) VALUES (?,?,?,?)')
      .run(email, hash, 'active', 'es');
    const uid = Number(r.lastInsertRowid);
    db.prepare('UPDATE users SET business_country = ?, hora_posteo = ? WHERE id = ?').run(pais, horaPosteo, uid);
    db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?,?,0)').run(uid, tzAparato);
    db.prepare('INSERT INTO profiles (user_id, business_name, description, ig_username, ig_connected) VALUES (?,?,?,?,1)')
      .run(uid, 'Negocio Suite', 'Cafetería de especialidad en el barrio, con panificación propia y café de origen.', 'suite_' + uid);
    return uid;
  };
  const ids = {};
  // Negocio en AR, aparato en Nueva York: tiene que salir 19:00 ART.
  ids.ar = mkUser('ar@suite.local', 'AR', 'America/New_York', null);
  // Negocio en AR con la hora corrida a las 21:00 en Ajustes.
  ids.ar21 = mkUser('ar21@suite.local', 'AR', 'America/New_York', 21);
  // Negocio en US, aparato en Buenos Aires: sale 19:00 de Nueva York.
  ids.us = mkUser('us@suite.local', 'US', 'America/Argentina/Buenos_Aires', null);
  // Sin país cargado: manda el aparato (respaldo histórico).
  ids.sinpais = mkUser('sinpais@suite.local', null, 'Europe/Madrid', null);
  fs.writeFileSync(path.join(DATA, 'ids.json'), JSON.stringify({ ids }));
  console.log('SEED ok', JSON.stringify({ ids }));
  process.exit(0);
}

// ===================== §A · ESTÁTICOS =====================
function seccionA() {
  console.log('\n— A. Estáticos: sellos y forma —');
  const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const CHUNK = fs.readFileSync(path.join(ROOT, 'public', 'chunk-ajustes.js'), 'utf8');
  const DBJS = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
  ok(SRV.includes("const BUILD_ID = '20261105-v1443'"), 'A1 · BUILD de server.js en v1442');
  ok(APP.includes("const PZ_BUILD = '20261105-v1443'"), 'A2 · PZ_BUILD de app.js en v1442 (paridad)');
  ok(IDX.includes('app.js?v=1023'), 'A3 · index ES sirve app.js?v=1023');
  ok(IDX.includes('styles.css?v=20261440') && IDXEN.includes('styles.css?v=20261440'), 'A4 · styles?v=20261440 en AMBOS index, SIN CAMBIO (este lote no toca styles.css)');
  ok(DBJS.includes('ALTER TABLE users ADD COLUMN hora_posteo INTEGER'), 'A5 · db.js suma users.hora_posteo (NULL = sin elección)');
  ok(SRV.includes("app.get('/api/settings/horario'") && SRV.includes("app.post('/api/settings/horario'"), 'A6 · endpoints GET/POST /api/settings/horario');
  ok(SRV.includes("error: 'horario_invalido'"), 'A7 · el servidor valida la hora elegida (horario_invalido)');
  ok(SRV.includes('function zonaDelNegocio(uid)') && SRV.includes('function userTz(userId)') && SRV.includes('return zonaDelNegocio(userId);'),
    'A8 · userTz delega en zonaDelNegocio: la fuente única de zona es el negocio');
  ok(SRV.includes("AR: 'America/Argentina/Buenos_Aires'") && SRV.includes("US: 'America/New_York'") && SRV.includes("BR: 'America/Sao_Paulo'") && SRV.includes("ES: 'Europe/Madrid'") && SRV.includes("UY: 'America/Montevideo'"),
    'A9 · la tabla país→zona trae las capitales (AR/US/BR/ES/UY verificadas)');
  ok(SRV.includes('function horaPosteoDe(uid)') && SRV.includes('function horaPosteoTextoDe(uid)'), 'A10 · horaPosteoDe: la fuente única de la hora de salida');
  {
    const iSlots = SRV.indexOf('function assignScheduleSlots');
    ok(iSlots > 0 && SRV.slice(iSlots, iSlots + 300).includes('horaPosteoDe(uid)'), 'A11 · assignScheduleSlots agenda a la hora configurada');
    const iReel = SRV.indexOf('function nextFreeReelSlot');
    ok(iReel > 0 && SRV.slice(iReel, iReel + 300).includes('horaPosteoDe(uid)'), 'A12 · nextFreeReelSlot agenda a la hora configurada');
    const iSem = SRV.indexOf('function scheduleDraftsPerWeek');
    ok(iSem > 0 && SRV.slice(iSem, iSem + 300).includes('horaPosteoDe(uid)'), 'A13 · scheduleDraftsPerWeek agenda a la hora configurada');
    ok(SRV.slice(iSem, iSem + 40000).includes('saleHoySiListoAntesDe(tz, hour'), 'A14 · la regla de las 4 horas de la prueba corre contra la hora del motor (la configurada)');
    const iProx = SRV.indexOf('function proximosDiasLibres');
    ok(iProx > 0 && SRV.slice(iProx, iProx + 300).includes('horaPosteoDe(uid)'), 'A15 · proximosDiasLibres ofrece la hora configurada');
  }
  ok(SRV.includes('hora_posteo: horaPosteoTextoDe(user.id)') && SRV.includes('zona_posteo: userTz(user.id)'), 'A16 · /api/auth/me expone hora_posteo y zona_posteo');
  ok(SRV.includes('s.timezone_aparato') && SRV.includes('s.timezone = userTz(req.session.userId)'), 'A17 · GET /api/settings: el cliente ve la zona DEL NEGOCIO (el aparato queda en timezone_aparato)');
  ok(CHUNK.includes('id="ajsec-horario"') && CHUNK.includes('Horario de posteo') && CHUNK.includes('Posting time'), 'A18 · la sección «Horario de posteo» existe en Ajustes (ES+EN)');
  ok(CHUNK.includes('Las 19:00 es el horario recomendado.') && CHUNK.includes('7:00 PM is the recommended time.'), 'A19 · la única línea honesta de la sección (ES+EN)');
  ok(CHUNK.includes("api.post('/api/settings/horario'") && CHUNK.includes("api.get('/api/settings/horario'"), 'A20 · la sección lee y guarda por /api/settings/horario');
  ok(CHUNK.includes("'horario'") && CHUNK.includes('data-ajnav="horario"'), 'A21 · la fila del menú y la navegación de secciones conocen «horario»');
  {
    const fns = new Set();
    for (const m of APP.matchAll(/function ([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) fns.add(m[1]);
    ok(fns.size === 1829, 'A22 · censo de funciones de app.js: 1829 (1828 + pzShellSelSync de BOTONES v1439; este lote no agrega ni borra funciones)', 'conteo=' + fns.size);
  }
  // Frentes ajenos intactos (censo cruzado).
  ok(APP.includes('scroll-snap-type: x mandatory') || APP.includes('scroll-snap-type:x mandatory') || SRV.includes('scroll-snap') || CHUNK.includes('x mandatory') || APP.includes('pzCarGo'), 'A23 · frente carrusel-deslizar presente (marcador laxo)');
  ok(SRV.includes('function ritmoDiasArrayDe(uid)'), 'A24 · frente ritmo intacto (ritmoDiasArrayDe)');
  ok(fs.readFileSync(path.join(ROOT, 'ads-stats.js'), 'utf8').includes('verdadDe') && SRV.includes('pausar-impulso'), 'A25 · frente Ads intacto (verdadDe + pausar-impulso)');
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
  seccionA();
  const uniq = Date.now().toString(36);

  // ---------- §B · API con boot real ----------
  console.log('\n— B. API del horario con boot real —');
  const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'hora-b-'));
  const B = await boot(35941, path.join(dirB, 'data'), path.join(dirB, 'media'));
  try {
    const reg = await j(B.base, '/api/auth/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `hora-${uniq}@suite.local`, password: 'suite-pass-1' }),
    });
    ok(reg.status === 200 && reg.body && reg.body.ok === true && !!reg.cookie, 'B0 · registro de la cuenta de la suite (sesión por cookie)');
    const H = { 'content-type': 'application/json', cookie: reg.cookie };
    const g0 = await j(B.base, '/api/settings/horario', { headers: H });
    ok(g0.body && g0.body.ok && g0.body.hora === '19:00' && g0.body.elegida === false && typeof g0.body.zona === 'string' && g0.body.zona.length > 3,
      'B1 · una cuenta NUEVA nace a las 19:00 (predeterminada, sin elección) y conoce su zona', JSON.stringify(g0.body));
    const p21 = await j(B.base, '/api/settings/horario', { method: 'POST', headers: H, body: JSON.stringify({ hora: '21:00' }) });
    ok(p21.body && p21.body.ok && p21.body.hora === '21:00' && p21.body.elegida === true, 'B2 · elegir las 21:00 aplica al toque', JSON.stringify(p21.body));
    const g1 = await j(B.base, '/api/settings/horario', { headers: H });
    ok(g1.body && g1.body.hora === '21:00' && g1.body.elegida === true, 'B3 · el GET confirma la hora guardada', JSON.stringify(g1.body));
    const me = await j(B.base, '/api/auth/me', { headers: H });
    ok(me.body && me.body.user && me.body.user.hora_posteo === '21:00' && me.body.user.hora_posteo_elegida === true && typeof me.body.user.zona_posteo === 'string',
      'B4 · /api/auth/me expone hora_posteo + zona_posteo al cliente', JSON.stringify(me.body && me.body.user && { h: me.body.user.hora_posteo, z: me.body.user.zona_posteo }));
    const sGet = await j(B.base, '/api/settings', { headers: H });
    ok(sGet.body && typeof sGet.body.timezone === 'string' && 'timezone_aparato' in sGet.body && sGet.body.timezone === (g1.body && g1.body.zona),
      'B5 · GET /api/settings: timezone = la zona del negocio (la misma del horario), el aparato aparte', JSON.stringify(sGet.body && { tz: sGet.body.timezone, ap: sGet.body.timezone_aparato }));
    const pBad1 = await j(B.base, '/api/settings/horario', { method: 'POST', headers: H, body: JSON.stringify({ hora: '05:00' }) });
    ok(pBad1.status === 400 && pBad1.body && pBad1.body.error === 'horario_invalido', 'B6 · las 05:00 se rechazan (fuera de 6..23)', JSON.stringify(pBad1.body));
    const pBad2 = await j(B.base, '/api/settings/horario', { method: 'POST', headers: H, body: JSON.stringify({ hora: '21:30' }) });
    ok(pBad2.status === 400 && pBad2.body && pBad2.body.error === 'horario_invalido', 'B7 · los minutos distintos de :00 se rechazan (la agenda es por hora entera)', JSON.stringify(pBad2.body));
    const g2 = await j(B.base, '/api/settings/horario', { headers: H });
    ok(g2.body && g2.body.hora === '21:00', 'B8 · tras los rechazos, la hora NO cambió (sigue 21:00)', JSON.stringify(g2.body));
    const pNum = await j(B.base, '/api/settings/horario', { method: 'POST', headers: H, body: JSON.stringify({ hora: 18 }) });
    ok(pNum.body && pNum.body.ok && pNum.body.hora === '18:00', 'B9 · la hora como número también aplica (18 → 18:00)', JSON.stringify(pNum.body));
    const p24 = await j(B.base, '/api/settings/horario', { method: 'POST', headers: H, body: JSON.stringify({ hora: 24 }) });
    ok(p24.status === 400, 'B10 · las 24:00 se rechazan (400)', JSON.stringify(p24.body));
  } finally { killPid(B.child.pid); await sleep(400); }

  // ---------- §C · Motores reales (proceso hijo) ----------
  console.log('\n— C. Motores de agenda: la zona y la hora del negocio —');
  const dirC = fs.mkdtempSync(path.join(os.tmpdir(), 'hora-c-'));
  const dataC = path.join(dirC, 'data'); fs.mkdirSync(dataC, { recursive: true });
  execFileSync('node', [__filename], { env: { ...process.env, HORA_SEED: '1', DATA_DIR: dataC, NODE_PATH: NM }, stdio: 'inherit' });
  const seedInfo = JSON.parse(fs.readFileSync(path.join(dataC, 'ids.json'), 'utf8'));
  const IDS = seedInfo.ids;
  const childCode = `
    const srv = require(${JSON.stringify(path.join(ROOT, 'server.js'))});
    const mn = require(${JSON.stringify(path.join(ROOT, 'modelo-nuevo.js'))});
    const ids = ${JSON.stringify(IDS)};
    const out = {};
    setTimeout(async () => {
      try {
        const toArr = (m) => [...m.entries()].map(([id, v]) => ({ id, scheduled_for: v }));
        const drafts = () => [0, 1, 2].map((i) => ({ id: 9300 + i, media_type: 'image' }));
        out.ar = toArr(srv.assignScheduleSlots(ids.ar, drafts()));
        out.ar21 = toArr(srv.assignScheduleSlots(ids.ar21, drafts()));
        out.us = toArr(srv.assignScheduleSlots(ids.us, drafts()));
        out.sinpais = toArr(srv.assignScheduleSlots(ids.sinpais, drafts()));
        out.corte21a = mn.saleHoySiListoAntesDe('America/Argentina/Buenos_Aires', 21, ${wallToUtcMs('2027-01-05', 16, 59, 'America/Argentina/Buenos_Aires')});
        out.corte21b = mn.saleHoySiListoAntesDe('America/Argentina/Buenos_Aires', 21, ${wallToUtcMs('2027-01-05', 17, 1, 'America/Argentina/Buenos_Aires')});
        out.corte19a = mn.saleHoySiListoAntesDe('America/Argentina/Buenos_Aires', 19, ${wallToUtcMs('2027-01-05', 14, 59, 'America/Argentina/Buenos_Aires')});
        out.corte19b = mn.saleHoySiListoAntesDe('America/Argentina/Buenos_Aires', 19, ${wallToUtcMs('2027-01-05', 15, 1, 'America/Argentina/Buenos_Aires')});
        console.log('HORA_JSON:' + JSON.stringify(out));
      } catch (e) { console.log('HORA_ERR:' + (e && e.stack || e)); }
      process.exit(0);
    }, 3000);
  `;
  let childOut = '';
  try {
    childOut = execFileSync('node', ['-e', childCode], {
      env: { ...process.env, PORT: '35942', DATA_DIR: dataC, MEDIA_DIR: path.join(dirC, 'media'), ADMIN_TOKEN: 'suite-token', NODE_PATH: NM, OPENAI_API_KEY: '' },
      timeout: 120000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
  } catch (e) { childOut = String(e.stdout || '') + '\n' + String(e.stderr || ''); }
  const mJson = childOut.match(/HORA_JSON:(\{.*\})/);
  ok(!!mJson, 'C0 · el proceso hijo corrió los motores reales', childOut.slice(-600));
  if (mJson) {
    const R = JSON.parse(mJson[1]);
    const ART = 'America/Argentina/Buenos_Aires', NY = 'America/New_York', MAD = 'Europe/Madrid';
    const allH = (arr, tz, hh) => Array.isArray(arr) && arr.length === 3 && arr.every((s) => { const w = wallParts(new Date(s.scheduled_for).getTime(), tz); return w.hh === hh && w.mm === 0; });
    ok(allH(R.ar, ART, 19), 'C1 · negocio AR con el aparato en Nueva York: la semana sale a las 19:00 ART', JSON.stringify(R.ar));
    ok(Array.isArray(R.ar) && R.ar.every((s) => wallParts(new Date(s.scheduled_for).getTime(), NY).hh !== 19),
      'C2 · …y NO a las 19:00 del aparato (la hora de Nueva York es otra)', JSON.stringify(R.ar && R.ar.map((s) => wallParts(new Date(s.scheduled_for).getTime(), NY).hh)));
    ok(allH(R.ar21, ART, 21), 'C3 · con la hora corrida en Ajustes, la semana sale a las 21:00 ART', JSON.stringify(R.ar21));
    ok(allH(R.us, NY, 19) && R.us.every((s) => wallParts(new Date(s.scheduled_for).getTime(), ART).hh !== 19),
      'C4 · negocio US con el aparato en Buenos Aires: sale a las 19:00 de Nueva York, no a las de acá', JSON.stringify(R.us));
    ok(allH(R.sinpais, MAD, 19), 'C5 · sin país cargado: el respaldo del aparato sigue funcionando (19:00 de Madrid)', JSON.stringify(R.sinpais));
    ok(R.corte21a === true && R.corte21b === false, 'C6 · regla de las 4 horas contra la hora NUEVA (21:00): lista 16:59 sale hoy; 17:01, mañana', JSON.stringify({ a: R.corte21a, b: R.corte21b }));
    ok(R.corte19a === true && R.corte19b === false, 'C7 · y contra la predeterminada (19:00): lista 14:59 sale hoy; 15:01, mañana', JSON.stringify({ a: R.corte19a, b: R.corte19b }));
  }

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
    const dirE = fs.mkdtempSync(path.join(os.tmpdir(), 'hora-e-'));
    const E = await boot(35943, path.join(dirE, 'data'), path.join(dirE, 'media'));
    const browser = await chromium.launch({ executablePath: exePath, args: ['--no-sandbox'] });
    try {
      const ART = 'America/Argentina/Buenos_Aires';
      const hoyART = wallParts(Date.now(), ART).ymd;
      const slot21Utc = new Date(wallToUtcMs(hoyART, 21, 0, ART)).toISOString().slice(0, 19).replace('T', ' ');
      const mkAcct = async (email) => {
        const reg = await j(E.base, '/api/auth/register', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password: 'suite-pass-1' }),
        });
        return reg.cookie;
      };
      const mailES = `hora-es-${uniq}@suite.local`;
      const mailEN = `hora-en-${uniq}@suite.local`;
      const ckES = await mkAcct(mailES);
      const ckEN = await mkAcct(mailEN);
      // La cuenta ES elige las 21:00 por la API real.
      const pH = await j(E.base, '/api/settings/horario', { method: 'POST', headers: { 'content-type': 'application/json', cookie: ckES }, body: JSON.stringify({ hora: '21:00' }) });
      ok(pH.body && pH.body.ok && pH.body.hora === '21:00', 'E0 · la cuenta ES deja su hora en 21:00 por la API', JSON.stringify(pH.body));
      // Semilla directa: plan activo, país del negocio, aparato en otra
      // zona, perfil con Instagram y el posteo de hoy a las 21:00 ART.
      const { DatabaseSync } = require('node:sqlite');
      const dbE = new DatabaseSync(path.join(dirE, 'data', 'posta.db'));
      const seedAcct = (email, lang, pais, tzAparato) => {
        const u = dbE.prepare('SELECT id FROM users WHERE email = ?').get(email);
        dbE.prepare("UPDATE users SET plan_status = 'active', lang = ?, business_country = ? WHERE id = ?").run(lang, pais, u.id);
        dbE.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?,?,0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(u.id, tzAparato);
        dbE.prepare(`INSERT INTO profiles (user_id, business_name, description, ig_username, ig_connected)
          VALUES (?,?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, description = excluded.description, ig_username = excluded.ig_username, ig_connected = 1`)
          .run(u.id, 'Café Suite', 'Cafetería de especialidad en el barrio, con panificación propia y café de origen recién tostado.', 'cafesuite');
        return u.id;
      };
      const uidES = seedAcct(mailES, 'es', 'AR', 'America/New_York');
      seedAcct(mailEN, 'en', 'US', 'America/Argentina/Buenos_Aires');
      const postIns = dbE.prepare(`INSERT INTO posts (user_id, image_path, caption, status, media_type, approval, scheduled_at, created_at)
        VALUES (?, '/media/es-1.jpg', 'El posteo de hoy de la suite', 'scheduled', 'image', 'approved', ?, ?)`).run(uidES, slot21Utc, slot21Utc);
      const postIdES = Number(postIns.lastInsertRowid);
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
      const newPage = async (email, tzId) => {
        const cookieHeader = await loginCookie(E.base, email, 'suite-pass-1');
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tzId });
        const pairs = String(cookieHeader || '').split('; ').filter(Boolean).map((kv) => {
          const i = kv.indexOf('='); return { name: kv.slice(0, i), value: kv.slice(i + 1), url: E.base };
        });
        if (pairs.length) await context.addCookies(pairs);
        const page = await context.newPage();
        return { context, page };
      };

      // E·Ajustes ES: la sección, la hora elegida y el cambio en vivo.
      {
        const { context, page } = await newPage(mailES, 'America/New_York');
        await page.goto(E.base + '/#/app/ajustes?horario=1', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#ajsec-horario', { timeout: 20000 }).catch(() => {});
        await dismissOverlays(page);
        await page.waitForSelector('#horarioSel', { timeout: 20000 }).catch(() => {});
        const sec = await page.evaluate(() => {
          const s = document.querySelector('#ajsec-horario');
          if (!s) return null;
          const r = s.getBoundingClientRect();
          const sel = document.querySelector('#horarioSel');
          return { texto: s.innerText, visibles: r.height > 50, selVal: sel ? sel.value : '', resumen: (document.querySelector('#ajStHorario') || {}).textContent || '' };
        }).catch(() => null);
        ok(!!sec && sec.visibles && sec.texto.includes('Horario de posteo'), 'E1 · la sección «Horario de posteo» SE VE en Ajustes (ES)', JSON.stringify(sec && sec.texto.slice(0, 120)));
        ok(!!sec && sec.selVal === '21:00', 'E2 · el selector muestra la hora guardada de la cuenta (21:00)', JSON.stringify(sec));
        ok(!!sec && sec.texto.includes('Las 19:00 es el horario recomendado.'), 'E3 · la línea honesta se lee en la sección');
        ok(!!sec && sec.resumen === '21:00', 'E4 · el resumen de la sección dice la hora vigente (21:00)', sec && sec.resumen);
        await page.evaluate(() => { const s = document.querySelector('#ajsec-horario'); if (s) s.scrollIntoView({ block: 'start' }); });
        await sleep(400);
        await page.screenshot({ path: path.join(QA, '01-ajustes-horario-es.png') });
        // Cambiar la hora en vivo desde la pantalla.
        const cambio = await page.evaluate(async () => {
          const sel = document.querySelector('#horarioSel');
          if (!sel) return { mal: 'sin selector' };
          sel.value = '18:00';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 900));
          return { resumen: (document.querySelector('#ajStHorario') || {}).textContent || '', selVal: (document.querySelector('#horarioSel') || {}).value || '' };
        }).catch((e) => ({ mal: String(e) }));
        ok(cambio.resumen === '18:00' && cambio.selVal === '18:00', 'E5 · cambiar la hora en la pantalla aplica al toque (resumen y selector en 18:00)', JSON.stringify(cambio));
        const gFin = await j(E.base, '/api/settings/horario', { headers: { cookie: await loginCookie(E.base, mailES, 'suite-pass-1') } });
        ok(gFin.body && gFin.body.hora === '18:00', 'E6 · el servidor confirma la hora nueva (18:00)', JSON.stringify(gFin.body));
        await page.screenshot({ path: path.join(QA, '02-ajustes-horario-cambio.png') });
        await context.close();
      }

      // E·Las superficies leen la hora DEL POSTEO (21:00 ART) en la
      // zona DEL NEGOCIO, aunque el navegador esté en Nueva York y
      // aunque la cuenta ya configuró otra hora (18:00) para lo próximo.
      {
        const { context, page } = await newPage(mailES, 'America/New_York');
        await page.goto(E.base + '/#/app', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('.hf-tile[data-post-id]', { timeout: 40000 }).catch(() => {});
        await dismissOverlays(page);
        const pillVm = await page.evaluate((iso) => {
          try { return pzHoyPillSalida({ scheduled_at: iso }, pcTz(), false); } catch (e) { return 'ERR:' + e; }
        }, slot21Utc).catch(() => '');
        ok(pillVm === 'Se postea hoy · 21:00', 'E7 · la píldora de salida (pzHoyPillSalida) dice «Se postea hoy · 21:00» con el navegador en Nueva York', 'pill=' + pillVm);
        const clickRes = await page.evaluate(() => {
          const t = document.querySelector('.hf-tile[data-post-id]') || document.querySelector('[data-post-id]');
          if (t) { t.scrollIntoView({ block: 'center' }); t.click(); return 'tile'; }
          return '';
        }).catch(() => '');
        await page.waitForFunction(() => /sale a las \d{2}:\d{2}/.test(document.body.innerText || ''), { timeout: 20000 }).catch(() => {});
        const detTxt = await page.evaluate(() => document.body.innerText || '').catch(() => '');
        ok(/sale a las 21:00/.test(detTxt) && !/sale a las 19:00/.test(detTxt), 'E8 · el detalle del posteo muestra su hora real («sale a las 21:00», no la del aparato)', 'click=' + clickRes + ' · ' + detTxt.slice(0, 200).replace(/\n/g, ' | '));
        await page.screenshot({ path: path.join(QA, '03-detalle-pildora-2100.png') });
        await context.close();
      }

      // E·Ajustes EN: «Posting time» con el formato 12h.
      {
        const { context, page } = await newPage(mailEN, 'America/Argentina/Buenos_Aires');
        await page.goto(E.base + '/#/app/ajustes?horario=1', { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#ajsec-horario', { timeout: 20000 }).catch(() => {});
        await dismissOverlays(page);
        await page.waitForSelector('#horarioSel', { timeout: 20000 }).catch(() => {});
        const sec = await page.evaluate(() => {
          const s = document.querySelector('#ajsec-horario');
          const sel = document.querySelector('#horarioSel');
          return s ? { texto: s.innerText, selVal: sel ? sel.value : '', selTxt: sel ? sel.options[sel.selectedIndex].text : '' } : null;
        }).catch(() => null);
        ok(!!sec && sec.texto.includes('Posting time') && sec.texto.includes('7:00 PM is the recommended time.'),
          'E9 · la sección se ve en inglés: «Posting time» + la línea honesta EN', sec && sec.texto.slice(0, 140));
        ok(!!sec && sec.selVal === '19:00' && sec.selTxt === '7:00 PM', 'E10 · la cuenta EN nace en 7:00 PM (19:00 en su zona, formato 12h)', JSON.stringify(sec));
        await page.evaluate(() => { const s = document.querySelector('#ajsec-horario'); if (s) s.scrollIntoView({ block: 'start' }); });
        await sleep(400);
        await page.screenshot({ path: path.join(QA, '04-ajustes-horario-en.png') });
        await context.close();
      }
    } finally {
      await browser.close().catch(() => {});
      killPid(E.child.pid);
      await sleep(400);
    }
  }

  console.log(`\nTOTAL HORA-DEL-NEGOCIO: ${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR FATAL', e); process.exit(2); });
