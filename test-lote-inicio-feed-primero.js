#!/usr/bin/env node
/* LOTE INICIO-FEED-PRIMERO (dueño 29/11, sobre DETALLE-PANTALLA-PROPIA
   v1414 vivo: «me sigue apareciendo el posteo arriba, y el feed
   abajo»). v1414 le dio al posteo su pantalla propia, pero el Inicio
   seguía abriendo con el héroe «EL POSTEO DE HOY» (pzHoyHoyHTML →
   pzHoyCardHTML hero) clavado arriba de su columna, con el perfil y
   la grilla debajo: el posteo arriba y el feed abajo, en la misma
   pantalla. Su diseño elegido (opción 5) y su regla EL FEED MANDA
   dicen otra cosa: el Inicio ES el perfil con su grilla — como el
   perfil de Instagram, sin ningún posteo abierto arriba — y el
   posteo vive solo en su pantalla propia.
   EL CAMBIO:
   - inicioView ya no compone pzHoyHoyHTML: el héroe sale del Inicio.
     pzHoyHoyHTML/pzHoyCardHTML quedan definidos; el detalle
     (#/app/post/<id>) usa pzHoyCardHTML en modo hero como siempre.
   - La supresión HOY-SIN-DUPLICADO de pzHoyTiraDetalleHTML muere con
     el héroe: existía solo porque arriba ya estaba el posteo en
     grande. Sin héroe, el detalle del día seleccionado ES la tarjeta
     del día — también hoy: la finita (v1403) con su Impulsar y su
     «Recomendación de Posty» (v1406) cuando el posteo es el
     recomendado — y tocarla abre la pantalla propia del posteo.
   §A estáticos · §B VM (pzHoyTiraDetalleHTML real) · §C boot real +
   API · §D Chromium táctil (los 5 casos del encargo + QA).
   (ACTUALIZACIÓN DE VERDAD · LOTE INICIO-COMPLETO-OTRA-VEZ · v1427 ·
   29/11: el dueño, con el feed ya arriba, pidió de vuelta el posteo
   del día como bloque ABAJO del feed y el chat como estaba antes.
   Las aserciones de esta suite que afirmaban «Inicio SIN héroe»
   quedan SUPERADAS: el héroe/marco/editor vuelven al Inicio, pero
   DEBAJO de la grilla — el feed sigue primero y nada se clava
   arriba. D2/D10 y los pins de sello reflejan la nueva verdad; el
   resto de la suite (la grilla manda, la casilla abre la pantalla
   propia, la tira con la tarjeta de hoy) no cambia.)
   (ACTUALIZACIÓN DE VERDAD · LOTE INICIO-SIN-TARJETA-DIA · v1429 ·
   29/11 17:39+17:41: el dueño vio el bloque del día en el Inicio y
   ordenó sacarlo — «ya la información está en el feed» — y con él
   la tarjeta de chat general. Las aserciones vuelven a la verdad
   original de esta suite: el Inicio es SOLO el feed, sin héroe en
   ninguna posición; D2/D10 y los pins de sello reflejan eso.)
   (ACTUALIZACIÓN DE VERDAD · LOTE POSTEO-DEL-DIA-ARRIBA · v1431 ·
   29/11 21:32: el dueño corrigió — «hay que poner el posteo del dia
   arriba del feed, porque si el feed tiene muchos posteos, no
   llegas a verlo». El bloque del día VUELVE al Inicio, pero ARRIBA
   DE TODO (primer hijo, antes de la tira, el perfil y la grilla);
   el bloque de abajo NO vuelve y la tarjeta de chat sigue afuera.
   Las aserciones «Inicio sin héroe» de v1423/v1429 quedan SUPERADAS
   OTRA VEZ: D2/D10 afirman el bloque presente y primero; el resto
   de la suite (la grilla manda, la casilla abre la pantalla propia,
   la tira con la tarjeta de hoy) no cambia. Los pins van a v1431.)    (RE-PIN LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: los carruseles
   del producto pierden las flechitas y pasan a deslizamiento nativo
   con snap; la composición que esta suite verifica no cambia. Los
   pins de sello van a v1433 / app.js?v=1016 / styles?v=20261433 —
   este lote SÍ toca styles.css: salen las reglas de flechas.)
   (RE-PIN · LOTE RITMO-DE-POSTEOS-EN-AJUSTES · v1434 · 29/11: los pins
   de sello van a v1434 y app.js?v=1016. El lote suma la sección «Ritmo
   de posteos» en Ajustes y el respeto del ritmo en agenda/día/conserje;
   styles.css no se toca (styles?v=20261433 es el de v1433). Las verdades
   de fondo de esta suite no cambian.)
   (RE-PIN · LOTE INICIO-SIN-BLOQUE-GRANDE · v1435 · 30/11: los pins
   de sello van a v1435 y app.js?v=1016. El dueño revirtió su orden
   del 29/11 21:32 (con captura de su Inicio en vivo: «Dale,
   sacalo»): el bloque grande del posteo del día SALE del Inicio;
   el Inicio queda tira de la semana → perfil → grilla, con el
   posteo del día como primera casilla con su marca HOY y su
   pantalla de detalle intacta. Las aserciones que pineaban el
   bloque en el Inicio se invierten declarando la superseción;
   las de lo que sigue vivo (detalle, marca HOY, orden de
   grilla, tarjeta de chat afuera) no se tocan. styles.css no se
   toca (styles?v=20261433).)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const QA = path.join(ROOT, 'qa-inicio-feed-primero');
fs.mkdirSync(QA, { recursive: true });
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const IDXEN = fs.readFileSync(path.join(ROOT, 'public', 'en', 'index.html'), 'utf8');
// (v1431) La cuenta de la semilla vive en America/Los_Angeles: así
// las 19:00 de «hoy» quedan SIEMPRE en el futuro durante las
// corridas nocturnas (ART) y el scheduler del boot no intenta
// publicar el posteo sembrado a mitad de la suite (con ART, una
// corrida después de las 19:00 lo pasaba a «failed» y rompía la
// edición del caption y la tarjeta de la tira — no era el código).
const TZ = 'America/Los_Angeles';

console.log('\n— A. Estáticos: sellos y forma —');
ok(SRV.includes("const BUILD_ID = '20261105-v1435'"), 'A1 · BUILD de server.js en v1435');
ok(APP.includes("const PZ_BUILD = '20261105-v1435'"), 'A2 · PZ_BUILD de app.js en v1435 (paridad)');
ok(IDX.includes('app.js?v=1016'), 'A3 · index ES sirve app.js?v=1016');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261410 en AMBOS index (v1433 toca styles.css: salen las flechas)');
ok(!APP.includes('pzHoyHoyHTML(hoyPostR1'), 'A5 · (INICIO-SIN-BLOQUE-GRANDE v1435) inicioView NO compone el bloque del posteo del día');
ok(APP.includes('El héroe «EL POSTEO DE HOY» SALE de la columna del Inicio'), 'A6 · el héroe sigue fuera de la COLUMNA de Hoy (el comentario histórico sigue en el código); y desde v1435 tampoco vive como bloque en el Inicio — solo en la pantalla del posteo');
ok(APP.includes('function pzHoyHoyHTML(p, o)') && APP.includes('function pzHoyCardHTML(p, o)'), 'A7 · pzHoyHoyHTML y pzHoyCardHTML siguen definidos (el detalle los usa)');
ok(APP.includes("pzHoyCardHTML(p, { hero: true, sinCuando: true, en, tz, prop: null })"), 'A8 · la pantalla del detalle sigue componiendo su héroe (marco IG) como en v1414');
function extractFn(src, name) {
  let i = src.indexOf('function ' + name + '(');
  if (i === -1) throw new Error('no fn: ' + name);
  if (src.slice(Math.max(0, i - 6), i) === 'async ') i -= 6;
  let d = 0; const j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('sin cierre: ' + name);
}
const tiraDetSrc = extractFn(APP, 'pzHoyTiraDetalleHTML');
ok(!tiraDetSrc.includes('PZ_HOY_POST_ID'), 'A9 · pzHoyTiraDetalleHTML ya no suprime el detalle de hoy contra PZ_HOY_POST_ID');
ok(tiraDetSrc.includes('INICIO-FEED-PRIMERO'), 'A10 · la muerte de la supresión queda asentada en la función');

// ---------- §B: VM con pzHoyTiraDetalleHTML real ----------
console.log('\n— B. VM: la tarjeta del día vuelve también para hoy —');
{
  const sb = {
    console,
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    pzHoyCuandoCorto: () => 'Hoy · 19:00',
    pzHoyPillSalida: () => 'Sale hoy · 19:00',
    pzHoyCuentaSaleTxt: () => 'sale en 3 h 00 min',
    pzIsPubReal: (p) => !!p && String(p.status || '') === 'published' && !!p.published_at,
    pzHoyVaciaPromesaHTML: () => '<div class="pz-hoy-tira-detalle vacia promesa">promesa</div>',
    mv: (s) => s,
    PZ_HOY_POST_ID: '',
    PZ_HOY_MEJOR: null,
  };
  vm.createContext(sb);
  vm.runInContext(tiraDetSrc, sb);
  const det = vm.runInContext('pzHoyTiraDetalleHTML', sb);
  const postHoy = { id: 583, image_path: '/media/583.jpg', caption: 'El de hoy', status: 'scheduled', approval: 'auto', scheduled_at: '2026-11-29T22:00:00.000Z', media_type: 'image' };
  const diaHoy = { esHoy: true, esManana: false, esPasado: false, revelado: true, idx: 6, post: postHoy };
  sb.PZ_HOY_POST_ID = '583'; // lo que inicioView pone al rendir (el posteo de hoy)
  const hHoy = det(diaHoy, { en: false, tz: TZ });
  ok(hHoy.includes('pz-hoy-tira-detalle') && hHoy.includes('data-pz-hoy-detalle="583"'), 'B1 · con PZ_HOY_POST_ID = el posteo de hoy, su tarjeta del día SÍ se rinde (antes: «»)', hHoy.slice(0, 160));
  ok(hHoy.includes('El de hoy'), 'B2 · la tarjeta de hoy trae su título');
  const postPub = { id: 590, image_path: '/media/590.jpg', caption: 'El ganador', status: 'published', approval: 'approved', scheduled_at: '2026-11-26T22:00:00.000Z', published_at: '2026-11-26T22:01:00.000Z', media_type: 'image' };
  sb.PZ_HOY_MEJOR = { post_id: 590, likes: 40, comments: 3, saved: 30, shares: 12 };
  const hRec = det({ esHoy: false, esManana: false, esPasado: true, revelado: true, idx: 3, post: postPub }, { en: false, tz: TZ });
  ok(hRec.includes('Recomendación de Posty') && hRec.includes('data-pz-boost-post="590"'), 'B3 · la tarjeta del recomendado lleva su etiqueta + su Impulsar compacto', hRec.slice(0, 200));
  sb.PZ_HOY_MEJOR = null;
  const hPub = det({ esHoy: false, esManana: false, esPasado: true, revelado: true, idx: 3, post: postPub }, { en: false, tz: TZ });
  ok(hPub.includes('pub-finita') && hPub.includes('data-pz-boost-post="590"') && !hPub.includes('Recomendación de Posty'), 'B4 · sin recomendado, el publicado es la tarjeta finita de siempre con su Impulsar');
}

// ---------- §C/D: boot real + API + Chromium ----------
console.log('\n— C. Boot real: versión, recomendación y bundle —');
const NM = '/home/hatch/workspace/posta/node_modules';
const PORT = 35811;
const BASE = `http://127.0.0.1:${PORT}`;
const SERIE = '/home/hatch/workspace/your_files/serie-posty/semana-malvon/orden-final';
function zonedWallToUtc(ymd, hhmm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? 0 : p.hour), Number(p.minute));
    const diff = Date.UTC(y, m - 1, d, hh, mm) - asUtc;
    if (!diff) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}
const ymdInTz = (instant, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-inicio-feed-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const n of ['es-1.jpg', 'es-2.jpg', 'es-3.jpg', 'es-4.jpg', 'es-5.jpg', 'es-6.jpg']) fs.copyFileSync(path.join(SERIE, n), path.join(mediaDir, n));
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
    ok(ver.build === '20261105-v1435', 'C1 · /api/version sirve v1435', JSON.stringify(ver));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, text: txt, setCookie: r.headers.get('set-cookie') || '' };
    }
    // Cuenta 1: con semana viva (publicados + hoy + mañana).
    const email = 'feedprimero@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de prueba');
    // Cuenta 2: sin ningún posteo (perfil + snapshot, cero posteos).
    const email2 = 'feedvacia@test.local';
    const reg2 = await req('POST', '/api/auth/register', { email: email2, password: 'secreta123' });
    const cab2 = String(reg2.setCookie).split(';')[0];
    const cname2 = cab2.split('=')[0], cvalue2 = cab2.slice(cname2.length + 1);
    ok(!!cvalue2, 'C3 · registro de la cuenta sin posteos');
    let hoyId = 0, mananaId = 0, winnerId = 0, ayerId = 0;
    const hoyYmd = ymdInTz(new Date(), TZ);
    const winnerYmd = shiftYmd(hoyYmd, -3);
    {
      const db = new DatabaseSync(dbPath);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (uid, row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      const seedUser = (em, conPosts) => {
        const u = db.prepare('SELECT id FROM users WHERE email = ?').get(em);
        const uid = Number(u.id);
        db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
        try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
        catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
        db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
        db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
        const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo\nPan dulce todo el año', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
        db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
        return uid;
      };
      const uid = seedUser(email, true);
      ayerId = ins(uid, { user_id: uid, image_path: '/media/es-3.jpg', caption: 'El pan dulce, recién salido', status: 'published', media_type: 'image', ig_media_id: 'igm_ayer_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -1), '19:01', TZ), approval: 'approved' });
      winnerId = ins(uid, { user_id: uid, image_path: '/media/es-4.jpg', caption: 'La torta de pera', status: 'published', media_type: 'image', ig_media_id: 'igm_winner_1', scheduled_at: zonedWallToUtc(winnerYmd, '19:00', TZ), published_at: zonedWallToUtc(winnerYmd, '19:01', TZ), approval: 'approved' });
      const low1 = ins(uid, { user_id: uid, image_path: '/media/es-5.jpg', caption: 'El salón', status: 'published', media_type: 'image', ig_media_id: 'igm_low_1', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -4), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -4), '19:01', TZ), approval: 'approved' });
      const low2 = ins(uid, { user_id: uid, image_path: '/media/es-6.jpg', caption: 'El mostrador', status: 'published', media_type: 'image', ig_media_id: 'igm_low_2', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, -5), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoyYmd, -5), '19:01', TZ), approval: 'approved' });
      hoyId = ins(uid, { user_id: uid, image_path: '/media/es-1.jpg', caption: 'Una semana de Malvón — el posteo de hoy', hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoyYmd, '19:00', TZ), approval: 'auto', redo_left: 2 });
      mananaId = ins(uid, { user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoyYmd, 1), '19:00', TZ), approval: 'auto' });
      // Métricas reales sembradas: el ganador (-3 días) destaca contra
      // el promedio de la cuenta (regla v1406: alcance + guardados +
      // compartidos, ≥48 h de vida, ≥1,5× el promedio de 30 días).
      try {
        db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)').run(winnerId, 900, 40, 3, 30, 12);
        db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)').run(low1, 100, 5, 0, 2, 0);
        db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)').run(low2, 120, 7, 1, 3, 1);
      } catch (e) {}
      seedUser(email2, false);
      db.close();
    }
    const cookie = `${cname}=${cvalue}`;
    const cookie2 = `${cname2}=${cvalue2}`;
    const mejor = await req('GET', '/api/estrategia/mejor-posteo', null, cookie);
    ok(mejor.json && Number(mejor.json.post_id || (mejor.json.mejor && mejor.json.mejor.post_id) || 0) === winnerId, 'C4 · la fuente única del recomendado elige al ganador sembrado', JSON.stringify(mejor.json).slice(0, 200));
    const bundle = await (await fetch(`${BASE}/app.js?v=1016`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1435'") && !bundle.includes('pzHoyHoyHTML(hoyPostR1'), 'C5 · el bundle servido es el vigente (SIN el bloque del día en el Inicio, INICIO-SIN-BLOQUE-GRANDE)');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1016'), 'C6 · el index servido (con sesión) apunta a app.js?v=1016');

    console.log('\n— D. Chromium táctil: el posteo del día arriba, el feed debajo —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      if (!dir.startsWith('chromium')) continue;
      for (const sub of ['chrome-linux64', 'chrome-linux']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (fs.existsSync(p)) { exe = p; break; }
      }
      if (exe) break;
    }
    if (!exe) throw new Error('sin chromium');
    const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx.addCookies([{ name: cname, value: cvalue, url: BASE }]);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    async function sinOverlays() {
      return await page.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 120 && r.height > 120 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
        const cands = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && vis(el) && !el.closest('.bb-bar') && !el.classList.contains('pz-shell-head'); });
        return cands.length === 0;
      }).catch(() => true);
    }
    async function limpiarOverlays() {
      for (let k = 0; k < 10; k++) {
        if (await sinOverlays()) { await page.waitForTimeout(700); if (await sinOverlays()) break; }
        await page.evaluate(() => {
          const hit = (el) => { try { el.click(); } catch (e) {} };
          const wsk = document.querySelector('#pzWelcomeSkip'); // (v1418) la bienvenida de primera entrada se salta
          if (wsk) hit(wsk);
          const ov = document.querySelector('#igFirstOverlay, .pz-exp-overlay');
          if (ov) { const b = [...ov.querySelectorAll('button, a')].find((x) => /después|ahora no|omitir|saltar/i.test(x.textContent)); if (b) hit(b); else ov.remove(); }
          const sheets = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.position === 'fixed' && Number(cs.zIndex || 0) >= 90 && r.width > 200 && r.height > 200; });
          for (const sh of sheets) {
            const btns = [...sh.querySelectorAll('button, [role="button"]')];
            const start = btns.find((b) => /empezar mi prueba|start my trial/i.test(b.textContent));
            if (start) { hit(start); continue; }
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(700);
      }
    }
    async function esperarEval(pg, fn, arg, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn, arg)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }
    async function despedirCelebracion() {
      // (v1431) La celebración de nivel (#pzCelebFondo, z 300) puede
      // aparecer al pintar la tira de nivel y tapa toda la pantalla:
      // se la despide por sus propias X, como haría el dueño.
      for (let i = 0; i < 12; i++) {
        const hay = await page.evaluate(() => !!document.getElementById('pzCelebFondo')).catch(() => false);
        if (!hay) return;
        await page.evaluate(() => {
          const f = document.getElementById('pzCelebFondo');
          if (!f) return;
          const x = f.querySelector('[data-pz-celeb-x]') || f.querySelector('[data-pz-momento-x]');
          if (x) x.click();
        }).catch(() => {});
        await page.waitForTimeout(600);
      }
    }
    const estructura = () => page.evaluate((ids) => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const tileHoy = q(`.hf-tile[data-post-id="${ids.hoy}"]`);
      const detTira = q('.pz-hoy-tira-detalle');
      const absY = (el) => { const r = el.getBoundingClientRect(); return { top: r.top + window.scrollY, bottom: r.bottom + window.scrollY }; };
      const gridEl = q('.hf-grid');
      const heroeEl = q('#inicioView .pz-hoy-hoy');
      return {
        gridPos: gridEl ? absY(gridEl) : null,
        heroePos: heroeEl ? absY(heroeEl) : null,
        hash: location.hash,
        inicioView: vis(q('#inicioView')),
        heroeEnInicio: !!q('#inicioView .pz-hoy-hoy'),
        marcoEnInicio: !!q('#inicioView .pz-ig'),
        editorEnInicio: !!q('#inicioView [data-pz-hoy-editbox]'),
        perfilHead: !!q('.hf-head'),
        grilla: qa('.hf-grid').length,
        tiles: qa('.hf-tile[data-post-id]').length,
        tileHoy: !!tileHoy,
        tileHoyBadge: !!(tileHoy && tileHoy.querySelector('.hf-hoy-bar')), // (re-pin MARCA-HOY-BARRA v1440)
        tileHoyTexto: tileHoy ? tileHoy.textContent.replace(/\s+/g, ' ').slice(0, 60) : '',
        tiraSemana: !!q('#pzHoyTira'),
        tiraDetalleHoy: !!(detTira && detTira.getAttribute('data-pz-hoy-detalle') === String(ids.hoy)),
        tiraDetalleTxt: detTira ? detTira.textContent.replace(/\s+/g, ' ').slice(0, 80) : '',
        marcoEnDetalle: !!q('.apv-wrap .pz-ig'),
      };
    }, { hoy: hoyId });

    // (1) Abrir el Inicio → el feed directo, SIN bloque del día (v1435).
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays();
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page.waitForTimeout(600);
    const eIni = await estructura();
    ok(eIni.inicioView && eIni.perfilHead && eIni.grilla === 1 && eIni.tiles >= 4, 'D1 · el Inicio abre con el perfil y la grilla (el feed completo, sin bloque del día)', JSON.stringify(eIni));
    ok(!eIni.heroeEnInicio && !eIni.marcoEnInicio && !eIni.editorEnInicio && eIni.heroePos === null, 'D2 · (INICIO-SIN-BLOQUE-GRANDE v1435) el bloque del día NO está en el Inicio: ni héroe, ni marco, ni editor — el héroe vive solo en la pantalla del posteo', JSON.stringify(eIni));
    await page.screenshot({ path: path.join(QA, 'inicio-feed-primero.png'), fullPage: true });

    // (2) La casilla de hoy está en la grilla con su chapita, y la
    // tarjeta del día (tira) se rinde también para hoy.
    ok(eIni.tileHoy && eIni.tileHoyBadge, 'D3 · la casilla del posteo de hoy vive en la grilla con su chapita HOY', JSON.stringify(eIni));
    ok(eIni.tiraSemana && eIni.tiraDetalleHoy, 'D4 · la tira de la semana muestra la tarjeta del día de HOY (la supresión murió con el héroe)', JSON.stringify(eIni));

    // (2b) Tocar la casilla de hoy → la pantalla propia del posteo,
    // con todo lo que el héroe hacía (marco, editor, chat, acciones).
    await limpiarOverlays();
    await despedirCelebracion();
    // (v1435) Sin bloque del día, la casilla queda en la grilla:
    // se la trae al viewport, se espera a que el
    // scroll se asiente y recién ahí se miden las coordenadas.
    await page.evaluate((id) => {
      const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      if (t) t.scrollIntoView({ block: 'center' });
    }, hoyId);
    await page.waitForTimeout(900);
    const centroTile = await page.evaluate((id) => {
      const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      if (!t) return null;
      const r = t.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, hoyId);
    ok(!!centroTile, 'D5 · la casilla de hoy es tocable en la grilla');
    await page.touchscreen.tap(centroTile.x, centroTile.y);
    await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 15000);
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const eHoy = await estructura();
    ok(eHoy.marcoEnDetalle && !eHoy.inicioView && eHoy.grilla === 0, 'D6 · tocar la casilla abre la pantalla PROPIA del posteo (marco sí; Inicio no está)', JSON.stringify(eHoy));
    await page.screenshot({ path: path.join(QA, 'detalle-desde-la-grilla.png') });
    await page.click('.apv-wrap [data-pz-hoy-editar]');
    await page.waitForTimeout(400);
    const editBoxVisible = await page.evaluate(() => { const b = document.querySelector('.apv-wrap [data-pz-hoy-editbox]'); return !!b && !b.hidden; });
    ok(editBoxVisible, 'D7 · en la pantalla del posteo, Editar abre el editor en el lugar');
    const nuevoCap = 'Caption editado desde la pantalla del posteo — feed primero.';
    await page.fill('.apv-wrap [data-pz-hoy-editbox] textarea', nuevoCap);
    await page.click('.apv-wrap [data-pz-hoy-edit-save]');
    await esperarEval(page, (t) => document.body.innerText.includes(t), nuevoCap, 15000);
    const detHoy2 = await req('GET', `/api/posts/${hoyId}`, null, cookie);
    ok(detHoy2.json && detHoy2.json.post && detHoy2.json.post.caption === nuevoCap, 'D8 · el caption guardado desde el detalle quedó en el servidor', JSON.stringify(detHoy2.json && detHoy2.json.post && detHoy2.json.post.caption));
    const msgChat = 'cambio de prueba desde el detalle 456';
    await page.fill('.apv-wrap .pz-voz-input', msgChat);
    await page.click('.apv-wrap [data-pz-voz-send]');
    await esperarEval(page, (t) => document.body.innerText.includes(t), msgChat, 15000);
    const chatOk = await page.evaluate((t) => document.body.innerText.includes(t), msgChat);
    ok(chatOk, 'D9 · la tira de chat del posteo envía el pedido y queda a la vista');

    // (3) Volver → el Inicio, con el bloque del día arriba otra vez.
    await despedirCelebracion();
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 15000);
    await page.waitForTimeout(500);
    const eBack = await estructura();
    ok(eBack.inicioView && eBack.grilla === 1 && !eBack.heroeEnInicio && eBack.tileHoy, 'D10 · (v1435) volver cae en el Inicio sin bloque del día y con la grilla donde estaba', JSON.stringify(eBack));

    // (5) La tira funciona: otro día con posteo muestra su tarjeta; el
    // día del ganador muestra la «Recomendación de Posty» si su día
    // está en la semana de la tira (si no, lo cubre §B/§C).
    const otroDia = await page.evaluate((ids) => {
      const btns = [...document.querySelectorAll('[data-pz-hoy-tira-dia]')];
      return btns.map((b) => b.getAttribute('data-pz-hoy-tira-dia'));
    });
    ok(Array.isArray(otroDia) && otroDia.length === 7, 'D11 · la tira de la semana tiene sus 7 días', JSON.stringify(otroDia));
    const clickDia = async (key) => {
      await page.click(`[data-pz-hoy-tira-dia="${key}"]`);
      await page.waitForTimeout(900);
      return await page.evaluate(() => {
        const detTira = document.querySelector('.pz-hoy-tira-detalle');
        return detTira ? { id: detTira.getAttribute('data-pz-hoy-detalle'), txt: detTira.textContent.replace(/\s+/g, ' ').slice(0, 120), boost: !!detTira.querySelector('[data-pz-boost-post]') } : null;
      });
    };
    const detAyer = await clickDia(shiftYmd(hoyYmd, -1));
    ok(detAyer && detAyer.id === String(ayerId), 'D12 · tocar otro día de la tira muestra la tarjeta de ESE día', JSON.stringify(detAyer));
    if (otroDia.includes(winnerYmd)) {
      const detWin = await clickDia(winnerYmd);
      ok(detWin && detWin.id === String(winnerId) && /Recomendación de Posty/.test(detWin.txt) && detWin.boost, 'D13 · el día del ganador muestra «Recomendación de Posty» + Impulsar en su tarjeta', JSON.stringify(detWin));
    } else {
      ok(true, 'D13 · el día del ganador no cae en la semana de la tira hoy (la recomendación queda probada en §B y §C)');
    }
    const detHoyTira = await clickDia(hoyYmd);
    ok(detHoyTira && detHoyTira.id === String(hoyId), 'D14 · volver al día de hoy en la tira muestra la tarjeta de hoy', JSON.stringify(detHoyTira));

    // El enlace directo (la push de la mañana) sigue cayendo en la
    // pantalla del posteo.
    const page2 = await ctx.newPage();
    page2.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page2.goto(`${BASE}/#/app/post/${hoyId}`, { waitUntil: 'load' });
    await esperarEval(page2, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 20000);
    const eDir = await page2.evaluate(() => ({ marco: !!document.querySelector('.apv-wrap .pz-ig'), inicio: !!document.querySelector('#inicioView') }));
    ok(eDir.marco && !eDir.inicio, 'D15 · enlace directo al posteo (push de la mañana): pantalla propia intacta', JSON.stringify(eDir));
    await page2.close();

    // (4) Cuenta sin posteo de hoy (sin posteos): Inicio sano.
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx2.addCookies([{ name: cname2, value: cvalue2, url: BASE }]);
    const page3 = await ctx2.newPage();
    page3.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page3.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page3.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await page3.waitForTimeout(2500);
    const eVacia = await page3.evaluate(() => ({
      inicio: !!document.querySelector('#inicioView'),
      heroe: !!document.querySelector('#inicioView .pz-hoy-hoy'),
      marco: !!document.querySelector('#inicioView .pz-ig'),
      head: !!document.querySelector('.hf-head'),
    }));
    ok(eVacia.inicio && !eVacia.heroe && !eVacia.marco, 'D16 · cuenta sin posteos: el Inicio se ve sano, sin bloque del día (no hay posteo de hoy) ni hueco roto', JSON.stringify(eVacia));
    await page3.screenshot({ path: path.join(QA, 'inicio-cuenta-sin-posteos.png'), fullPage: true });
    ok(pageErrors.length === 0, 'D17 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nINICIO-FEED-PRIMERO: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
