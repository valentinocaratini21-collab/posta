#!/usr/bin/env node
/* LOTE CAMBIO-A-MANO (v1419 · paquete ARMA TODO, lote 3)
   Regla del dueño: los cambios del chat los resuelve bamboo A MANO,
   siempre. El ejecutor automático queda desviado en sus cuatro
   disparadores: (1) la red anti-promesa ya no crea el trabajo — deja
   el acuse de siempre y el pedido PENDIENTE en el conserje —; (2) el
   rehacer solo-video del turno ya no nace como trabajo; (3) la parte
   video de un rehacer con texto aplicado tampoco; (4) aprobar en el
   conserje ya no dispara nada. Las verdades duras (ya salió / medio
   no soportado) conservan su recibo honesto. El acuse v1398 intacto.
   §A estáticos · §B la red REAL extraída con stubs · §C boot real:
   la puerta del conserje decide sin ejecutar. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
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

console.log('\n— A. Estáticos: sellos y los cuatro desvíos —');
ok(SRV.includes("const BUILD_ID = '20261105-v1419'"), 'A1 · BUILD de server.js en v1419');
ok(APP.includes("const PZ_BUILD = '20261105-v1419'"), 'A2 · PZ_BUILD de app.js en v1419 (paridad)');
ok(IDX.includes('app.js?v=1002'), 'A3 · index ES sirve app.js?v=1002');
{
  const llamadas = SRV.split('\n').filter((l) => l.includes('pzChatCambioCrearTrabajo(') && !l.includes('function pzChatCambioCrearTrabajo('));
  ok(llamadas.length === 0, 'A4 · el ejecutor quedó SIN llamadores (0 sitios de creación)', llamadas.join(' | ').slice(0, 120));
  ok(SRV.includes('function pzChatCambioCrearTrabajo('), 'A5 · la función ejecutora queda en el árbol, inerte (los trabajos viejos conservan su corredor)');
}
ok(SRV.includes('aMano: true'), 'A6 · la red devuelve el camino a mano');
ok(SRV.includes("const acuse = en ? \"Got it ✓ — I'm already working on it.\" : 'Recibido ✓ — ya estoy trabajando en eso.';"), 'A7 · el acuse de la red es el de siempre (ES+EN)');
ok(SRV.includes("const impDuro = (mediaPost !== 'image' && mediaPost !== 'video') ? 'medio_no_soportado'"), 'A8 · las verdades duras se conservan (medio / ya salió)');
{
  const i = SRV.indexOf("app.post('/api/admin/support/conserje/pedidos-voz/decidir'");
  const seg = SRV.slice(i, i + 2600);
  ok(!seg.includes('pzChatCambioCrearTrabajo'), 'A9 · aprobar en el conserje ya NO dispara el ejecutor');
  ok(seg.includes('decideVoiceRequest'), 'A10 · la decisión del conserje sigue persistiendo');
}
ok(SRV.includes("const ack = langOfUser(uid) === 'en' ? \"Got it ✓ — I'm already working on it.\" : 'Recibido ✓ — ya estoy trabajando en eso.';"), 'A11 · el acuse instantáneo v1398 de los pedidos por voz queda intacto (server.js:8701)');
ok(SRV.includes("app.post('/api/admin/support/conserje/pedidos-voz/resolver'"), 'A12 · la ruta de resolución manual sigue viva');
ok(SRV.includes("app.post('/api/admin/support/conserje/pedidos-voz/visto'"), 'A13 · la ruta de visto (✓✓) sigue viva');

console.log('\n— B. La red REAL (texto extraído de server.js) con stubs —');
function extraerFuncion(src, nombre) {
  const ini = src.indexOf(`function ${nombre}(`);
  if (ini < 0) throw new Error('no está ' + nombre);
  // El cuerpo empieza en la llave DESPUÉS del cierre de la firma
  // (los parámetros pueden traer destructuring con llaves propias).
  let parc = 0, i = src.indexOf('(', ini);
  for (; i < src.length; i++) {
    if (src[i] === '(') parc++;
    else if (src[i] === ')') { parc--; if (parc === 0) { i++; break; } }
  }
  i = src.indexOf('{', i);
  let prof = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') prof++;
    else if (src[j] === '}') { prof--; if (prof === 0) return src.slice(ini, j + 1); }
  }
  throw new Error('sin cierre ' + nombre);
}
{
  const fnTxt = extraerFuncion(SRV, 'pzChatCambioSiFalta');
  const falloTxt = extraerFuncion(SRV, 'pzTrabajoCambioFalloAmable');
  function correrRed(post) {
    const reg = { trabajos: [], mensajes: [], decisiones: [] };
    const dbFake = {
      prepare(sql) {
        return {
          get(...a) {
            if (sql.includes('FROM posts')) return post;
            if (sql.includes('FROM chat_messages')) return null;
            return null;
          },
          run(...a) {
            if (sql.includes('INSERT INTO trabajos')) { reg.trabajos.push(a); return { lastInsertRowid: 77 }; }
            if (sql.includes('INSERT INTO chat_messages')) { reg.mensajes.push(a); return { lastInsertRowid: 88 }; }
            return { lastInsertRowid: 0 };
          },
        };
      },
    };
    const ctx = {
      db: dbFake,
      pzChatPedidoDeCambio: () => true,
      pzCambioTipoEspecificoDe: () => null,
      chatQuotedPostMatch: () => null,
      langOfUser: () => 'es',
      pzPostTitulo: (p) => 'Posteo de prueba',
      pzChatMsgInsert: (uid, text) => { reg.mensajes.push([text]); return 99; },
      supportCases: { decideVoiceRequest: (dbx, arg) => { reg.decisiones.push(arg); return { ok: true }; } },
      console,
    };
    vm.createContext(ctx);
    const redFn = vm.runInContext(falloTxt + '\n' + fnTxt + '\n;pzChatCambioSiFalta;', ctx);
    ctx.__red = redFn;
    const out = { reply: 'Listo, ya te lo cambié como pediste.', options: null };
    const r = ctx.__red({ uid: 5, clean: [{ role: 'user', text: 'cambiame el texto de este posteo' }], out, anchorId: post.id, anyWork: false, savedReplyId: 0, proseSnap: '' });
    return { r, out, reg };
  }
  { // posteo en borrador: camino a mano
    const post = { id: 42, user_id: 5, media_type: 'image', status: 'draft', caption: 'x' };
    const { r, out, reg } = correrRed(post);
    ok(r && r.aMano === true && r.trabajo === null && r.postId === 42, 'B1 · cambio viable → camino a mano (sin trabajo)', JSON.stringify(r));
    ok(out.reply === 'Recibido ✓ — ya estoy trabajando en eso.', 'B2 · la prosa que prometía se reemplaza por el acuse', out.reply);
    ok(reg.trabajos.length === 0, 'B3 · NO se crea ningún trabajo ejecutor');
  }
  { // posteo ya publicado: la verdad dura conserva su recibo
    const post = { id: 43, user_id: 5, media_type: 'image', status: 'published', caption: 'x' };
    const { r, out, reg } = correrRed(post);
    ok(r && r.imposible === 'ya_salio', 'B4 · posteo ya salido → recibo honesto de siempre', JSON.stringify(r));
    ok(reg.trabajos.length === 1 && String(out.reply).includes('[trabajo-fallo:'), 'B5 · el recibo queda registrado como fallo honesto (no se ejecuta nada)', out.reply.slice(0, 60));
    ok(reg.decisiones.length === 1 && reg.decisiones[0].decision === 'descartado', 'B6 · el registro en el conserje lleva el motivo (descartado)');
  }
  { // medio no soportado: la otra verdad dura
    const post = { id: 44, user_id: 5, media_type: 'carousel', status: 'draft', caption: 'x' };
    const { r } = correrRed(post);
    ok(r && r.imposible === 'medio_no_soportado', 'B7 · medio no soportado → recibo honesto', JSON.stringify(r));
  }
}

(async () => {
  console.log('\n— C. Boot real: aprobar en el conserje decide sin ejecutar —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35783;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-cambio-mano-'));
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
    ok(ver.build === '20261105-v1419', 'C1 · /api/version sirve v1419', JSON.stringify(ver));
    async function req(method, p, body, cookie, admin) {
      const headers = { 'Content-Type': 'application/json' };
      if (cookie) headers.Cookie = cookie;
      // El token admin de la casa va por query (?token=), como en las
      // suites del conserje.
      const url = admin ? `${p}${p.includes('?') ? '&' : '?'}token=suite-token` : p;
      const r = await fetch(`${BASE}${url}`, { method, redirect: 'manual', headers, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
    }
    const reg = await req('POST', '/api/auth/register', { email: 'cambio@test.local', password: 'secreta123' });
    const cab = String(reg.setCookie).split(';')[0];
    // Semilla directa en la base del boot: un posteo y su pedido en el hilo.
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const uid = db.prepare("SELECT id FROM users WHERE email = 'cambio@test.local'").get().id;
    const postIns = db.prepare("INSERT INTO posts (user_id, caption, status, media_type, image_path, scheduled_at) VALUES (?, 'Caption original', 'scheduled', 'image', '/media/seed.jpg', datetime('now', '+1 day'))").run(uid);
    const postId = Number(postIns.lastInsertRowid);
    const msgIns = db.prepare("INSERT INTO chat_messages (user_id, role, text, hilo, post_id) VALUES (?, 'user', 'cambiame el texto de este posteo', 'post', ?)").run(uid, postId);
    const msgId = Number(msgIns.lastInsertRowid);
    // La interpretación registrada que la puerta exige para aprobar es
    // la respuesta de Posty en el mismo hilo — en el flujo real es el
    // acuse v1398 que el cliente ya recibió.
    db.prepare("INSERT INTO chat_messages (user_id, role, text, hilo, post_id) VALUES (?, 'assistant', 'Recibido ✓ — ya estoy trabajando en eso.', 'post', ?)").run(uid, postId);
    db.close();
    // El pedido nace pendiente y visible en el conserje:
    const lista = await req('GET', `/api/admin/support/conserje/pedidos-voz?user_id=${uid}`, null, null, true);
    const items = (lista.json && (lista.json.items || lista.json.pedidos || lista.json.requests)) || [];
    const mio = Array.isArray(items) ? items.find((x) => Number(x.message_id || x.id) === msgId) : null;
    ok(!!mio, 'C2 · el pedido del cliente se ve en el conserje', JSON.stringify(lista.json).slice(0, 200));
    // Aprobar: decide, pero NO ejecuta nada.
    const dec = await req('POST', '/api/admin/support/conserje/pedidos-voz/decidir', { message_id: msgId, decision: 'aprobado' }, null, true);
    ok(dec.json && dec.json.ok === true, 'C3 · aprobar responde ok', JSON.stringify(dec.json).slice(0, 160));
    ok(!(dec.json && dec.json.cambio), 'C4 · la respuesta ya no trae ningún trabajo disparado');
    await new Promise((r) => setTimeout(r, 1200)); // margen por si algo corriera en segundo plano
    const db2 = new DatabaseSync(path.join(tmpDir, 'posta.db'), { readOnly: true });
    const nTrab = db2.prepare("SELECT COUNT(*) AS n FROM trabajos WHERE user_id = ? AND tipo = 'chat_cambio'").get(uid).n;
    const cap = db2.prepare('SELECT caption FROM posts WHERE id = ?').get(postId).caption;
    const estado = db2.prepare('SELECT estado FROM support_voz_pedidos WHERE message_id = ?').get(msgId);
    db2.close();
    ok(Number(nTrab) === 0, 'C5 · tras aprobar: cero trabajos chat_cambio creados', String(nTrab));
    ok(cap === 'Caption original', 'C6 · el posteo quedó intacto (nada se ejecutó solo)');
    ok(estado && estado.estado === 'aprobado', 'C7 · la decisión quedó persistida', JSON.stringify(estado));
  } catch (e) {
    ok(false, 'boot sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== CAMBIO-A-MANO: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
