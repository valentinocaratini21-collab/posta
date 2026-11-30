#!/usr/bin/env node
/* LOTE DETALLE-PANTALLA-PROPIA (dueño 29/11, probando v1413 en vivo:
   «me sigue apareciendo el posteo arriba, y abajo el feed»). El marco
   de Instagram de v1413 vivía SOLO en el héroe «EL POSTEO DE HOY» del
   Inicio (pzHoyHoyHTML → pzHoyCardHTML hero): el posteo con marco se
   veía ARRIBA y el perfil + la grilla del Inicio DEBAJO, en la misma
   pantalla con scroll. Y la pantalla del posteo (#/app/post/<id>,
   approvalPostView) nunca recibió el marco: rendía el detalle viejo
   (media + píldora + caption + Frenar/Eliminar). Además, el toque en
   una casilla PUBLICADA de la grilla abría el overlay hfDetailOpen
   sobre el Inicio, no una pantalla propia.
   LA CORRECCIÓN (el flujo del dueño: «primero ver como queda en el
   feed; si queda bien, ahí voy al detalle» — dos pantallas distintas):
   - approvalPostView compone su pantalla con el héroe del posteo
     (pzHoyCardHTML hero: marco IG de v1413 + editor en el lugar + tira
     de chat + fila compacta Editar/Frenar/Eliminar/Rehacer) y conserva
     del detalle anterior lo que el héroe no trae: píldora de estado
     con «Ver en Instagram», línea de hora real, aviso de revisión,
     Aceptar del borrador y la zona del publicado. Sin foto o con
     error, cae a la composición anterior: nunca queda vacío.
   - bindApprovalPost cablea el héroe con pzHoyBind acotado a la vista.
   - El toque en la grilla lleva TODO posteo (también el publicado) a
     #/app/post/<id>; hfDetailOpen queda sin ese caller.
   - GET /api/posts/:id adjunta likes/comments_count desde
     post_metrics (misma proyección que la lista) para que el marco
     del publicado muestre sus números reales también por enlace
     directo; sin fila, no inventa.
   - Guardar el caption desde el detalle re-pinta la vista (el texto
     vive dentro del marco); en Inicio sigue el retoque en el lugar.
   §A estáticos · §B VM (approvalPostView real por estado) · §C boot
   real + API · §D Chromium táctil (los 5 casos del encargo + QA).
   (RE-PIN LOTE INICIO-FEED-PRIMERO · v1423 · 29/11: el héroe salió
   del Inicio — el Inicio es el perfil con su grilla y el posteo vive
   solo en esta pantalla. D1 ahora afirma la NUEVA verdad (Inicio SIN
   marco) y el caso (1) abre el posteo de hoy tocando su casilla de
   la grilla, no la media del héroe; los pins de sello van a v1423.
   El resto de la suite — la pantalla propia misma — no cambia.
   (RE-PIN LOTE INICIO-COMPLETO-OTRA-VEZ · v1427 · 29/11: el dueño
   pidió el posteo del día de vuelta en el Inicio, como bloque
   DEBAJO del feed, y el chat como estaba antes. D1 refleja la
   nueva verdad (el Inicio trae el marco, en el bloque del día bajo
   la grilla); la pantalla propia que abre la casilla no cambia;
   los pins de sello van a v1427.)
   (RE-PIN LOTE INICIO-SIN-TARJETA-DIA · v1429 · 29/11: el dueño vio
   el bloque en el Inicio y ordenó sacarlo — la info del día ya está
   en el feed — y con él la tarjeta de chat. D1 vuelve a afirmar la
   verdad de v1423 (Inicio SIN marco: solo perfil + grilla); la
   pantalla propia que abre la casilla no cambia; los pins de sello
   van a v1429.)
   (RE-PIN LOTE POSTEO-DEL-DIA-ARRIBA · v1431 · 29/11 21:32: el
   dueño corrigió — el posteo del día va ARRIBA del feed. D1 afirma
   la nueva verdad: el Inicio TRAE el marco, en el bloque del día
   que abre la pantalla (sobre la tira, el perfil y la grilla); la
   casilla sigue abriendo la pantalla propia, que no cambia; los
   pins de sello van a v1431. La semilla pasa a America/Los_Angeles
   para que las 19:00 de hoy queden en el futuro en corridas
   nocturnas y el scheduler del boot no falle el posteo sembrado a
   mitad de la suite.)    (RE-PIN LOTE CARRUSEL-CON-DESLIZAR · v1433 · 29/11: los carruseles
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
const QA = path.join(ROOT, 'qa-detalle-pantalla');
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
const TZ = 'America/Los_Angeles';

console.log('\n— A. Estáticos: sellos y forma de la pantalla propia —');
ok(SRV.includes("const BUILD_ID = '20261105-v1435'"), 'A1 · BUILD de server.js en v1435');
ok(APP.includes("const PZ_BUILD = '20261105-v1435'"), 'A2 · PZ_BUILD de app.js en v1435 (paridad)');
ok(IDX.includes('app.js?v=1016'), 'A3 · index ES sirve app.js?v=1016');
ok(IDX.includes('styles.css?v=20261433') && IDXEN.includes('styles.css?v=20261433'), 'A4 · styles?v=20261410 en AMBOS index (v1433 toca styles.css: salen las flechas)');
ok(APP.includes('let apvHeroHTML') && APP.includes("pzHoyCardHTML(p, { hero: true, sinCuando: true, en, tz, prop: null })"), 'A5 · approvalPostView compone su pantalla con el héroe (marco IG + capas)');
ok(APP.includes('if (!apvHeroHTML)') && APP.includes('${apvZonaHTML}'), 'A6 · sin héroe cae a la composición anterior completa (nunca vacío)');
ok(APP.includes("pzHoyBind(apvRootEl)") && APP.includes("document.querySelector('.apv-wrap')"), 'A7 · bindApprovalPost cablea el héroe con pzHoyBind acotado a la vista');
ok(!APP.includes('else hfDetailOpen(pend.post, pend.tile)') && APP.includes('(LOTE DETALLE-PANTALLA-PROPIA) El publicado también va a su'), 'A8 · la grilla lleva TODO posteo a su pantalla; el overlay ya no es el detalle del publicado');
ok(SRV.includes('SELECT likes, comments FROM post_metrics WHERE post_id = ?') && SRV.includes('post.comments_count = pmRow.comments'), 'A9 · GET /api/posts/:id adjunta los números reales de post_metrics');
ok(APP.includes("indexOf('#/app/post/') === 0") && APP.includes('pzHoyEditarGuardar'), 'A10 · guardar el caption desde el detalle re-pinta la vista (el texto vive en el marco)');
ok(APP.includes("document.querySelector('.pz-ig-media') || document.querySelector('.apv-media')"), 'A11 · «Ver foto original» se cablea sobre la media del marco');
ok(APP.includes('pzRsStop') && APP.includes('PZ_SCROLL_POS[cur] !== y'), 'A12 · la vuelta re-aplica el scroll guardado mientras la vista termina de pintarse (sin pisar el gesto del dueño)');
ok(APP.includes('La capa de ampliación que el propio toque pudo abrir') && APP.includes('scfClosePop(true); } catch (e3)'), 'A13 · al navegar al detalle se cierra la capa de ampliación que el toque pudo abrir (vive en el body y sobreviviría al cambio de pantalla)');

// ---------- §B: VM con las funciones reales ----------
console.log('\n— B. VM: approvalPostView real, por estado —');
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
const escFn = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const CAP = 'Esto es una semana de Malvón: el pan dulce de la casa, la torta de pera del domingo y el salón de siempre con la luz de la tarde entrando por la ventana grande de la esquina.';
const POSTS = {
  11: { id: 11, status: 'scheduled', approval: 'auto', media_type: 'carousel', image_path: '/media/es-1.jpg', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), caption: CAP, hashtags: '#malvon #palermo', scheduled_at: '2026-11-29 22:00:00', redo_left: 2 },
  12: { id: 12, status: 'published', approval: 'approved', media_type: 'image', image_path: '/media/es-3.jpg', caption: 'El pan dulce, recién salido', scheduled_at: '2026-11-28 22:00:00', published_at: '2026-11-28 22:01:00', likes: 128, comments_count: 6, permalink: 'https://www.instagram.com/p/TEST123/' },
  13: { id: 13, status: 'draft', approval: 'pending', media_type: 'image', image_path: '/media/es-2.jpg', caption: 'Borrador de prueba', scheduled_at: '2026-11-30 22:00:00', redo_left: 3 },
  14: { id: 14, status: 'scheduled', approval: 'auto', media_type: 'image', image_path: '', caption: 'Sin foto todavía', scheduled_at: '2026-11-30 22:00:00' },
  15: { id: 15, status: 'published', approval: 'approved', media_type: 'image', image_path: '/media/es-4.jpg', caption: 'Publicado sin métricas', scheduled_at: '2026-11-27 22:00:00', published_at: '2026-11-27 22:01:00' },
};
const sandbox = {
  esc: escFn,
  pzIc: (n) => `<i data-ic="${n}"></i>`,
  pzVozStripHTML: (p) => '<section class="pz-voz" data-pz-voz-stub="' + (p && p.id) + '"></section>',
  api: { get: async (u) => { const id = String(u).split('/').pop(); return { post: POSTS[id] || null }; } },
  track: () => {},
  humanError: () => '',
  PROFILE: { ig_username: 'malvonba', ig_connected: true },
  ME: { lang: 'es' },
  HF_ASK_POSTS: {},
  HF_CUR_PROF: { username: 'malvonba', pic: '/media/es-6.jpg', location: 'Palermo, Buenos Aires', name: 'Malvón' },
  console,
};
vm.createContext(sandbox);
vm.runInContext('var PZ_PREV_VIEW = null; const PZ_IG_MAS_CORTE = 150;', sandbox);
for (const n of ['HF_D_HEART', 'HF_D_COMMENT', 'HF_D_SHARE', 'HF_D_SAVE']) {
  const m = APP.match(new RegExp('const ' + n + " = '(?:[^'\\\\]|\\\\.)*';"));
  if (!m) throw new Error('sin const ' + n);
  vm.runInContext(m[0], sandbox);
}
for (const n of ['mv', 'pcParseDate', 'pcDayKeyShift', 'pzWhenRelDay', 'pzHoyHoraCorta', 'hfChipText', 'pzHoyPillSalida', 'hfRedoLeft', 'hfRedoLineHTML', 'pzIgFechaTxt', 'pzHoyMarcoIGHTML', 'pzHoyCardHTML', 'pzCurProfGet', 'apvTz', 'apvParse', 'apvDayKey', 'apvCountdown', 'apvWhenText', 'apvWhenTextPub', 'apvHM', 'pzIsPubReal', 'apvPill', 'apvMoreHTML', 'pzApvBackHTML', 'hfAskChangeBtnHTML', 'apvNotFound', 'approvalPostView']) {
  vm.runInContext(extractFn(APP, n), sandbox);
}
const approvalPostView = vm.runInContext('approvalPostView', sandbox);
const SIN_INICIO = (h) => !h.includes('hf-grid') && !h.includes('hf-head') && !h.includes('pz-hoy-tira') && !h.includes('iwp-') && !h.includes('id="inicioView"');

(async () => {
  const hHoy = await approvalPostView(11);
  ok(hHoy.includes('apv-wrap') && hHoy.includes('<div class="pz-ig">') && hHoy.includes('pz-ig-head'), 'B1 · el programado de hoy se compone con el marco IG dentro de su pantalla');
  ok(hHoy.includes('data-pz-hoy-editar="11"') && hHoy.includes('data-pz-hoy-frenar="11"') && hHoy.includes('data-pz-hoy-eliminar="11"') && hHoy.includes('data-pz-hoy-rehacer="11"'), 'B2 · la fila compacta completa: Editar/Frenar/Eliminar/Rehacer');
  ok(hHoy.includes('data-pz-hoy-editbox') && hHoy.includes('data-pz-voz-stub="11"'), 'B3 · editor en el lugar + tira de chat del posteo');
  ok(hHoy.includes('apv-back') && hHoy.includes('apv-pillrow') && SIN_INICIO(hHoy), 'B4 · volver propio + píldora de estado, y NADA del Inicio en el HTML');
  ok(!/Me gusta|likes/.test(hHoy.split('pz-ig')[1] || '') || !hHoy.includes('pz-ig-likes'), 'B5 · el programado no muestra números inventados');
  const hPub = await approvalPostView(12);
  ok(hPub.includes('pz-ig-likes') && hPub.includes('128') && hPub.includes('apvChangePub'), 'B6 · el publicado muestra sus números reales (128) + su zona (Pedir un cambio)');
  ok(hPub.includes('Publicado') && hPub.includes('instagram.com/p/TEST123'), 'B7 · la píldora del publicado conserva «Ver en Instagram»');
  ok(!hPub.includes('data-pz-hoy-frenar') && hPub.includes('data-pz-hoy-cambiar="12"') && SIN_INICIO(hPub), 'B8 · el publicado no se frena; su Editar va al chat; nada del Inicio');
  const hDraft = await approvalPostView(13);
  ok(hDraft.includes('id="apvAcceptDraft"') && hDraft.includes('pz-ig') && hDraft.includes('data-pz-hoy-editar="13"'), 'B9 · el borrador conserva su Aceptar + el marco + su editor');
  const hSin = await approvalPostView(14);
  ok(hSin.includes('apv-wrap') && hSin.includes('id="apvHold"') && hSin.includes('id="apvDelete"') && !hSin.includes('pz-ig '), 'B10 · sin foto cae a la composición anterior (Frenar/Eliminar por id): nunca vacío');
  const hSinMet = await approvalPostView(15);
  ok(hSinMet.includes('pz-ig') && !hSinMet.includes('pz-ig-likes'), 'B11 · publicado sin fila en post_metrics: el marco no inventa números');

  // ---------- §C/D: boot real + API + Chromium ----------
  console.log('\n— C. Boot real: versión y números por API —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35772;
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
    // ISO con T y Z, como guarda la app (scheduled_at: when.toISOString()):
    // con el formato «YYYY-MM-DD HH:MM:SS» el tick del scheduler compara
    // cadenas y el espacio (0x20) < «T» (0x54) hace que TODO posteo de
    // hoy parezca vencido y lo intente publicar al primer tick.
    return new Date(guess).toISOString();
  }
  const ymdInTz = (instant, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
  function shiftYmd(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-detalle-pantalla-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const mediaDir = path.join(tmpDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  for (const n of ['es-1.jpg', 'es-2.jpg', 'es-3.jpg', 'es-4.jpg', 'es-5.jpg', 'es-6.jpg']) fs.copyFileSync(path.join(SERIE, n), path.join(mediaDir, n));
  // MEDIA_DIR explícito (como en producción): sin él, la guarda
  // «sin imagen» del scheduler busca en <árbol>/data/media, no encuentra
  // los archivos de la semilla y pausa el programado a los ~10 s.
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
    const email = 'pantalla@test.local';
    const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    const cname = cab.split('=')[0], cvalue = cab.slice(cname.length + 1);
    ok(!!cvalue, 'C2 · registro de la cuenta de prueba');
    let hoyId = 0, pubId = 0;
    {
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      const uid = Number(u.id);
      db.prepare('UPDATE users SET bambooty_shell = 1, plan_status = ? WHERE id = ?').run('active', uid);
      // Cliente real (demo_mode=0): en modo demo el scheduler simula la
      // publicación del posteo de hoy en su primer tick y el editor ya
      // no lo encuentra «programado».
      try { db.prepare('INSERT INTO settings (user_id, timezone, demo_mode) VALUES (?, ?, 0) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone, demo_mode = 0').run(uid, TZ); }
      catch (e) { db.prepare('INSERT INTO settings (user_id, timezone) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone').run(uid, TZ); }
      db.prepare('INSERT INTO profiles (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING').run(uid);
      db.prepare('UPDATE profiles SET ig_username = ?, business_name = ?, category = ?, ig_connected = 1 WHERE user_id = ?').run('malvonba', 'Malvón', 'Cafetería', uid);
      const payload = { username: 'malvonba', name: 'Malvón', pic: '/media/es-6.jpg', bio: 'Café de especialidad en Palermo\nPan dulce todo el año', link: '', followers: 1200, posts_count: 40, following: 30, is_verified: false, highlights: [], recents: [] };
      db.prepare('INSERT INTO ig_home_snapshot (user_id, username, payload, fetched_at) VALUES (?,?,?,?)').run(uid, 'malvonba', JSON.stringify(payload), Date.now());
      const hoy = ymdInTz(new Date(), TZ);
      const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
      const ins = (row) => {
        const ks = Object.keys(row).filter((k) => cols.includes(k));
        const r = db.prepare(`INSERT INTO posts (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).run(...ks.map((k) => row[k]));
        return Number(r.lastInsertRowid);
      };
      pubId = ins({ user_id: uid, image_path: '/media/es-3.jpg', caption: 'El pan dulce, recién salido', status: 'published', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, -1), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -1), '19:01', TZ), approval: 'approved' });
      ins({ user_id: uid, image_path: '/media/es-4.jpg', caption: 'La torta de pera', status: 'published', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, -2), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -2), '19:01', TZ), approval: 'approved' });
      ins({ user_id: uid, image_path: '/media/es-5.jpg', caption: 'El salón', status: 'published', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, -3), '19:00', TZ), published_at: zonedWallToUtc(shiftYmd(hoy, -3), '19:01', TZ), approval: 'approved' });
      hoyId = ins({ user_id: uid, image_path: '/media/es-1.jpg', caption: CAP, hashtags: '#malvon #palermo', status: 'scheduled', media_type: 'carousel', carousel_paths: JSON.stringify(['/media/es-1.jpg', '/media/es-2.jpg', '/media/es-3.jpg']), scheduled_at: zonedWallToUtc(hoy, '19:00', TZ), approval: 'auto', redo_left: 2 });
      ins({ user_id: uid, image_path: '/media/es-2.jpg', caption: 'El posteo de mañana', status: 'scheduled', media_type: 'image', scheduled_at: zonedWallToUtc(shiftYmd(hoy, 1), '19:00', TZ), approval: 'auto' });
      try { db.prepare('INSERT INTO post_metrics (post_id, reach, likes, comments, saved, shares) VALUES (?, ?, ?, ?, ?, ?)').run(pubId, 900, 128, 6, 10, 2); } catch (e) {}
      db.close();
    }
    const cookie = `${cname}=${cvalue}`;
    const detPub = await req('GET', `/api/posts/${pubId}`, null, cookie);
    ok(detPub.json && detPub.json.post && detPub.json.post.likes === 128 && detPub.json.post.comments_count === 6, 'C3 · el detalle por API trae likes=128 y comments_count=6 de post_metrics', JSON.stringify(detPub.json && detPub.json.post && { l: detPub.json.post.likes, c: detPub.json.post.comments_count }));
    const detHoy = await req('GET', `/api/posts/${hoyId}`, null, cookie);
    ok(detHoy.json && detHoy.json.post && (detHoy.json.post.likes == null), 'C4 · el programado no trae números (nada inventado)');
    const bundle = await (await fetch(`${BASE}/app.js?v=1016`)).text();
    ok(bundle.includes("const PZ_BUILD = '20261105-v1435'") && bundle.includes('apvHeroHTML'), 'C5 · el bundle servido es el del lote');
    const idxHtml = await (await fetch(`${BASE}/`, { headers: { Cookie: cookie } })).text();
    ok(idxHtml.includes('app.js?v=1016'), 'C6 · el index servido (con sesión) apunta a app.js?v=1016');

    console.log('\n— D. Chromium táctil: las dos pantallas, separadas —');
    let pw = null;
    for (const cand of [path.join(os.homedir(), 'workspace/posty-stores/tools/node_modules/playwright-core'), '/tmp/pw-boot/node_modules/playwright-core']) {
      try { pw = require(cand); break; } catch (e) {}
    }
    if (!pw) throw new Error('sin playwright-core');
    let exe = null;
    const basePw = path.join(os.homedir(), '.cache/ms-playwright');
    for (const dir of fs.readdirSync(basePw)) {
      for (const sub of ['chrome-linux', 'chrome-linux64']) {
        const p = path.join(basePw, dir, sub, 'chrome');
        if (dir.startsWith('chromium') && fs.existsSync(p)) { exe = p; break; }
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
            const x = btns.find((b) => { const r = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect(); return (r.top - sr.top) < 70 && (sr.right - r.right) < 70 && r.width >= 24 && r.width <= 64; });
            if (x) hit(x);
          }
        }).catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(700);
      }
    }
    const estructura = () => page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
      return {
        hash: location.hash,
        inicioView: vis(q('#inicioView')),
        marcoEnDetalle: !!q('.apv-wrap .pz-ig'),
        marcoEnInicio: !!q('#inicioView .pz-ig'),
        grilla: qa('.hf-grid').length,
        tiles: qa('.hf-tile[data-post-id]').length,
        perfilHead: !!q('.hf-head'),
        tiraSemana: !!q('#pzHoyTira'),
        overlayViejo: !!q('.hf-dback'),
        editBoxVisible: (() => { const b = q('[data-pz-hoy-editbox]'); return !!b && !b.hidden; })(),
        scrollY: Math.round(window.scrollY || 0),
      };
    });

    // Espera por sondeo con evaluate (waitForFunction por rAF se cuelga
    // en este Chromium headless: la página se considera ocluida).
    async function esperarEval(pg, fn, arg, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 20000)) {
        try { if (await pg.evaluate(fn, arg)) return true; } catch (e) {}
        await pg.waitForTimeout(450);
      }
      return false;
    }
    await page.goto(`${BASE}/#/app/inicio`, { waitUntil: 'load' });
    await page.waitForSelector('#inicioView', { timeout: 25000 }).catch(() => {});
    await limpiarOverlays();
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 25000);
    await page.waitForTimeout(600);
    const eIni = await estructura();
    // (RE-PIN INICIO-SIN-BLOQUE-GRANDE v1435) D1 afirma la verdad
    // vigente: el Inicio NO trae el bloque del día (el dueño lo
    // sacó el 30/11, revirtiendo su orden del 29/11 21:32): abre
    // con el perfil + la grilla completos, y la casilla sigue
    // abriendo la pantalla propia del posteo.
    ok(eIni.inicioView && !eIni.marcoEnInicio && eIni.grilla === 1 && eIni.tiles >= 3 && eIni.perfilHead, 'D1 · Inicio = perfil + grilla, SIN bloque del día (INICIO-SIN-BLOQUE-GRANDE v1435); la casilla sigue abriendo la pantalla propia', JSON.stringify(eIni));
    await page.screenshot({ path: path.join(QA, 'inicio-intacto.png'), fullPage: true });

    // (1) Abrir el posteo de hoy desde el Inicio → pantalla propia.
    // (RE-PIN INICIO-FEED-PRIMERO v1423) Se abre tocando su casilla
    // de la grilla (toque fiel, como el caso del publicado de abajo).
    // (v1431) Con el bloque del día arriba, la casilla de hoy queda
    // bien abajo: se la trae al viewport y se espera a que el
    // scroll se asiente antes de medir el centro.
    await page.evaluate((id) => {
      const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      if (t) t.scrollIntoView({ block: 'center' });
    }, hoyId);
    await page.waitForTimeout(900);
    const centroTileHoy = await page.evaluate((id) => {
      const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      if (!t) return null;
      const r = t.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, hoyId);
    await page.touchscreen.tap(centroTileHoy.x, centroTileHoy.y);
    await esperarEval(page, (id) => location.hash === '#/app/post/' + id, hoyId, 15000);
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const eHoy = await estructura();
    ok(eHoy.marcoEnDetalle && !eHoy.inicioView && eHoy.grilla === 0 && !eHoy.perfilHead && !eHoy.tiraSemana && !eHoy.overlayViejo, 'D2 · el posteo de hoy abre su pantalla PROPIA: marco sí; grilla/perfil/tira del Inicio NO están', JSON.stringify(eHoy));
    await page.screenshot({ path: path.join(QA, 'detalle-hoy-pantalla-propia.png') });

    // (5a) Editar abre el editor en el lugar y guardar actualiza el marco.
    await page.click('.apv-wrap [data-pz-hoy-editar]');
    await page.waitForTimeout(400);
    const eEd = await estructura();
    ok(eEd.editBoxVisible, 'D3 · Editar abre el editor en el lugar dentro del detalle');
    const nuevoCap = 'Caption editado desde el detalle — torta de pera y pan dulce.';
    await page.fill('[data-pz-hoy-editbox] textarea', nuevoCap);
    await page.click('[data-pz-hoy-edit-save]');
    await esperarEval(page, (t) => document.body.innerText.includes(t), nuevoCap, 15000);
    await page.waitForTimeout(800);
    const detHoy2 = await req('GET', `/api/posts/${hoyId}`, null, cookie);
    const errEd = await page.evaluate(() => { const e = document.querySelector('[data-pz-hoy-edit-err]'); return e ? e.textContent : ''; }).catch(() => '?');
    ok(detHoy2.json.post.caption === nuevoCap, 'D4 · el caption guardado desde el detalle quedó en el servidor y se ve en el marco', 'server=' + JSON.stringify(detHoy2.json && detHoy2.json.post && detHoy2.json.post.caption) + ' err=' + errEd);

    // (5b) La tira de chat del detalle recibe el pedido.
    const msgChat = 'cambio de prueba desde el detalle 123';
    await page.fill('.apv-wrap .pz-voz-input', msgChat);
    await page.click('.apv-wrap [data-pz-voz-send]');
    await esperarEval(page, (t) => document.body.innerText.includes(t), msgChat, 15000);
    const chatOk = await page.evaluate((t) => document.body.innerText.includes(t), msgChat);
    ok(chatOk, 'D5 · la tira de chat del detalle envía el pedido y queda a la vista');

    // (5c) Frenar dispara: el posteo pasa a borrador y la pantalla lo refleja.
    await page.click('.apv-wrap [data-pz-hoy-frenar]');
    await esperarEval(page, () => !!document.querySelector('#apvAcceptDraft'), null, 15000);
    const detHoy3 = await req('GET', `/api/posts/${hoyId}`, null, cookie);
    ok(detHoy3.json.post.status === 'draft' && !!await page.evaluate(() => !!document.querySelector('#apvAcceptDraft')), 'D6 · Frenar frenó el posteo (borrador) y su pantalla muestra el Aceptar', detHoy3.json.post.status);

    // (3) Volver → Inicio donde estaba.
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    await esperarEval(page, () => !!document.querySelector('#inicioView .hf-grid'), null, 15000);
    const eBack = await estructura();
    ok(eBack.inicioView && eBack.grilla === 1, 'D7 · volver cae en el Inicio (grilla a la vista)');

    // (2) Publicado desde una casilla de la grilla → misma pantalla propia.
    // Toque fiel al dedo: touchscreen.tap en el centro visible de la
    // casilla (page.tap/click hace scroll-into-view y contamina la
    // posición guardada: el dedo no scrollea antes de tocar).
    await page.evaluate(() => window.scrollTo(0, 1000));
    await page.waitForTimeout(400);
    const yAntes = await page.evaluate(() => Math.round(window.scrollY || 0));
    const centroTile = await page.evaluate((id) => {
      const t = document.querySelector(`.hf-tile[data-post-id="${id}"]`);
      if (!t) return null;
      const r = t.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, pubId);
    await page.touchscreen.tap(centroTile.x, centroTile.y);
    await esperarEval(page, (id) => location.hash === '#/app/post/' + id, pubId, 15000);
    await esperarEval(page, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 15000);
    await page.waitForTimeout(500);
    const posGuardado = await page.evaluate(() => { try { return PZ_SCROLL_POS['#/app/inicio']; } catch (e) { return 'n/a'; } });
    const ePub = await estructura();
    ok(ePub.marcoEnDetalle && !ePub.inicioView && ePub.grilla === 0 && !ePub.overlayViejo, 'D8 · el publicado abre la MISMA pantalla propia desde la grilla (sin overlay, sin feed)', JSON.stringify(ePub));
    const popsEnDetalle = await page.evaluate(() => document.querySelectorAll('.scf-pop').length);
    ok(popsEnDetalle === 0, 'D8b · ninguna capa de ampliación queda flotando sobre la pantalla del posteo', 'pops=' + popsEnDetalle);
    const likesTxt = await page.evaluate(() => { const el = document.querySelector('.apv-wrap .pz-ig-likes'); return el ? el.textContent : ''; });
    ok(/128/.test(likesTxt), 'D9 · el marco del publicado muestra sus 128 Me gusta reales', likesTxt);
    await page.screenshot({ path: path.join(QA, 'detalle-publicado-pantalla-propia.png') });

    // (3b) Volver restaura el scroll del Inicio.
    // (v1431) La convergencia se espera por sondeo (hasta ~40 s):
    // la vuelta pinta primero el esqueleto de la grilla y la
    // pintura tardía de la puerta viva (INICIO-GRILLA-REAL) trae la
    // grilla cuando el veredicto llega — su ciclo diseñado es de
    // reintentos cada 8 s, y con el bloque del día arriba la página
    // tarda más en terminar de crecer. La aserción no cambia: el
    // Inicio tiene que quedar donde estaba (±120 px) CON la grilla
    // pintada; lo que se espera es su ventana diseñada, no dos
    // lecturas a reloj fijo que la ventana no garantiza.
    await page.click('.apv-back');
    await esperarEval(page, () => location.hash.startsWith('#/app/inicio'), null, 15000);
    let yDesp2 = -1;
    for (let i = 0; i < 80; i++) {
      const s = await page.evaluate(() => ({ y: Math.round(window.scrollY || 0), grid: !!document.querySelector('#inicioView .hf-grid') })).catch(() => ({ y: -1, grid: false }));
      yDesp2 = s.y;
      if (s.grid && Math.abs(s.y - yAntes) <= 120) break;
      await page.waitForTimeout(500);
    }
    ok(Math.abs(yDesp2 - yAntes) <= 120, 'D10 · al volver, el Inicio está donde estaba (scroll restaurado)', `antes=${yAntes} guardado=${posGuardado} después=${yDesp2}`);

    // (4) Enlace directo (recarga en la ruta) → pantalla propia igual.
    const page2 = await ctx.newPage();
    page2.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
    await page2.goto(`${BASE}/#/app/post/${pubId}`, { waitUntil: 'load' });
    await esperarEval(page2, () => !!document.querySelector('.apv-wrap .pz-ig'), null, 20000);
    await page2.waitForTimeout(500);
    const eDir = await page2.evaluate(() => ({
      marco: !!document.querySelector('.apv-wrap .pz-ig'),
      inicio: !!document.querySelector('#inicioView'),
      grilla: document.querySelectorAll('.hf-grid').length,
    }));
    ok(eDir.marco && !eDir.inicio && eDir.grilla === 0, 'D11 · enlace directo al posteo: pantalla propia igual', JSON.stringify(eDir));
    await page2.screenshot({ path: path.join(QA, 'detalle-directo.png') });
    ok(pageErrors.length === 0, 'D12 · sin errores de página en todo el recorrido', pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  } catch (e) {
    ok(false, 'boot/Chromium sin excepción', String(e && e.message || e).slice(0, 300) + ' || log: ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\nDETALLE-PANTALLA-PROPIA: ${pass} ok / ${fail} mal`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
