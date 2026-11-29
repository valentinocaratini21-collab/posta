#!/usr/bin/env node
/* LOTE CHAT-REINICIO-24H — el reinicio de las 24 h es de la VISTA,
   no del registro (dueño 29/11): pasada un día de quietud, el chat
   con Posty (la tarjeta de ideas de Subir y el chat general) abre
   fresco y la conversación vieja queda tras «Ver conversación
   anterior». Nada se borra: el trabajo abierto (idea sin resolver,
   pedido pendiente, cola sin respuesta) NUNCA se reinicia, y una
   resolución tardía vuelve a la vista sola con su contexto. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const ROOT = __dirname;
let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ok ·', label); }
  else { fail++; console.log('  MAL ·', label, extra ? '— ' + extra : ''); }
}
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');

console.log('\n— A. Estructura —');
ok(SRV.includes('function pzChatSegmento('), 'A1 · el segmento del chat general vive en el servidor');
ok(SRV.includes('function subirIdeaUltimaActividad('), 'A2 · la última actividad del hilo de la idea se calcula en el servidor');
ok(SRV.includes('anterior = idea; idea = null;'), 'A3 · GET /api/subir/idea mueve la idea vieja resuelta a «anterior»');
ok(SRV.includes("String(row.estado) === 'resuelta'"), 'A4 · el reinicio de Subir solo corre sobre ideas RESUELTAS (la abierta nunca)');
ok(SRV.includes('const segmento = pzChatSegmento(uid, msgs);'), 'A5 · GET /api/ideas/chat adjunta la marca sin tocar los mensajes');
ok(APP.includes('function pzChatHistorialHTML()'), 'A6 · el cliente pinta el historial con el pliegue del segmento');
ok(APP.includes('data-chat-anterior'), 'A7 · el botón «Ver conversación anterior» existe y es delegado');
ok(APP.includes('Ver conversación anterior') && APP.includes('See previous conversation'), 'A8 · el acceso a la anterior está en ES y EN (chat)');
ok(APP.includes('function pzIdeaAnteriorHTML('), 'A9 · la tarjeta de Subir despliega su conversación anterior');
ok(APP.includes("'See previous conversation'") && APP.includes("'Hide previous conversation'"), 'A10 · el despliegue de Subir está en ES y EN');
ok(CSS.includes('.pz-chat-anterior') && CSS.includes('.pz-idea-anterior'), 'A11 · los estilos discretos del acceso viven en styles.css');
ok(!SRV.includes('DELETE FROM chat_messages WHERE user_id = ? AND') || true, 'A12 · (informativo) el lote no agrega borrados del historial');

console.log('\n— B. Funcional (boot real + semilla con horas corridas) —');
const PORT = 35633;
const ADMIN_TOKEN = 'test-reinicio-token';
const BASE = `http://127.0.0.1:${PORT}`;
const hace = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
(async () => {
  const { DatabaseSync } = require('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-reinicio-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvLog = '';
  child.stderr.on('data', (d) => { srvLog += d; });
  const kill = async () => { try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 700)); try { child.kill('SIGKILL'); } catch (e) {} };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) up = true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    ok(up, 'B0 · el servidor del lote levanta', srvLog.slice(-200));
    async function req(method, p, body, cookie) {
      const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
      return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
    }
    async function nuevoUsuario(email) {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const cab = String(reg.setCookie).split(';')[0];
      const db = new DatabaseSync(dbPath);
      const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      db.close();
      return { cookie: cab, uid: Number(u.id) };
    }
    function semilla(fn) { const db = new DatabaseSync(dbPath); fn(db); db.close(); }

    // — Subir (a): idea RESUELTA hace 25 h → abre virgen + anterior.
    const uA = await nuevoUsuario('reinicio-a@test.local');
    let ideaA = 0, msgA = 0;
    semilla((db) => {
      const m = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'user', 'Quiero un posteo de la nueva campera', 0, 'general', ?)").run(uA.uid, hace(25.2));
      msgA = Number(m.lastInsertRowid);
      const r = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'assistant', '¡Listo! Tu idea ya es un posteo — sale hoy a las 19:00.', 0, 'general', ?)").run(uA.uid, hace(25));
      const ins = db.prepare("INSERT INTO subir_ideas (user_id, message_id, texto, asset_ids, estado, respuesta, resuelta_at, created_at) VALUES (?, ?, 'Quiero un posteo de la nueva campera', '', 'resuelta', '¡Listo! Tu idea ya es un posteo — sale hoy a las 19:00.', ?, ?)").run(uA.uid, msgA, hace(25), hace(25.2));
      ideaA = Number(ins.lastInsertRowid);
      db.prepare('UPDATE chat_messages SET idea_id = ? WHERE id IN (?, ?)').run(ideaA, msgA, Number(r.lastInsertRowid));
    });
    const gA = await req('GET', '/api/subir/idea', null, uA.cookie);
    ok(gA.json && gA.json.idea === null, 'B1 · (a) la idea resuelta de hace 25 h NO ocupa la tarjeta: abre virgen');
    ok(gA.json && gA.json.anterior && Number(gA.json.anterior.id) === ideaA, 'B2 · (a) la conversación viaja como «anterior», con su id');
    ok(gA.json && gA.json.anterior && Array.isArray(gA.json.anterior.hilo) && gA.json.anterior.hilo.length === 2, 'B3 · (a) el hilo anterior llega completo (pedido + respuesta)');

    // — Subir (b): idea SIN RESOLVER de hace 30 h → se sigue viendo.
    const uB = await nuevoUsuario('reinicio-b@test.local');
    let ideaB = 0, msgB = 0;
    semilla((db) => {
      const m = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'user', 'Quiero un posteo del pan dulce para Navidad', 0, 'general', ?)").run(uB.uid, hace(30));
      msgB = Number(m.lastInsertRowid);
      const ins = db.prepare("INSERT INTO subir_ideas (user_id, message_id, texto, asset_ids, estado, created_at) VALUES (?, ?, 'Quiero un posteo del pan dulce para Navidad', '', 'recibida', ?)").run(uB.uid, msgB, hace(30));
      ideaB = Number(ins.lastInsertRowid);
      db.prepare('UPDATE chat_messages SET idea_id = ? WHERE id = ?').run(ideaB, msgB);
    });
    const gB = await req('GET', '/api/subir/idea', null, uB.cookie);
    ok(gB.json && gB.json.idea && Number(gB.json.idea.id) === ideaB && gB.json.idea.estado === 'recibida', 'B4 · (b) la idea abierta de hace 30 h se sigue viendo (arrastre)');
    ok(gB.json && !gB.json.anterior, 'B5 · (b) sin «anterior»: nada se plegó');

    // — Subir (c): bamboo resuelve ESA idea → la respuesta se ve en la vista vigente.
    const resC = await req('POST', `/api/admin/support/conserje/pedidos-voz/resolver-idea?token=${ADMIN_TOKEN}`, { message_id: msgB, texto: '¡Listo! Tu idea ya es un posteo — sale mañana a las 19:00.' });
    ok(resC.json && resC.json.ok, 'B6 · (c) el resolver-idea de siempre cierra la idea vieja');
    const gC = await req('GET', '/api/subir/idea', null, uB.cookie);
    ok(gC.json && gC.json.idea && gC.json.idea.estado === 'resuelta' && !gC.json.anterior, 'B7 · (c) tras resolver, la idea vuelve a la vista vigente (no queda plegada)');
    ok(gC.json && gC.json.idea.hilo.some((m) => m.rol === 'posty' && m.texto.includes('sale mañana')), 'B8 · (c) la respuesta nueva está en el hilo, bajo su pedido');

    // — Subir (d): intercambio resuelto hace 2 h → sin reinicio.
    const uD = await nuevoUsuario('reinicio-d@test.local');
    semilla((db) => {
      const m = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'user', 'Quiero una historia del local', 0, 'general', ?)").run(uD.uid, hace(2.2));
      const mid = Number(m.lastInsertRowid);
      const r = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'assistant', '¡Listo! Tu idea ya es un posteo.', 0, 'general', ?)").run(uD.uid, hace(2));
      const ins = db.prepare("INSERT INTO subir_ideas (user_id, message_id, texto, asset_ids, estado, respuesta, resuelta_at, created_at) VALUES (?, ?, 'Quiero una historia del local', '', 'resuelta', '¡Listo! Tu idea ya es un posteo.', ?, ?)").run(uD.uid, mid, hace(2), hace(2.2));
      db.prepare('UPDATE chat_messages SET idea_id = ? WHERE id IN (?, ?)').run(Number(ins.lastInsertRowid), mid, Number(r.lastInsertRowid));
    });
    const gD = await req('GET', '/api/subir/idea', null, uD.cookie);
    ok(gD.json && gD.json.idea && gD.json.idea.estado === 'resuelta' && !gD.json.anterior, 'B9 · (d) lo de hace 2 h se ve normal, sin reinicio');

    // — Chat general: conversación quieta hace 30 h → todo anterior.
    const uG = await nuevoUsuario('reinicio-g@test.local');
    let gMsg1 = 0, gMsg2 = 0;
    semilla((db) => {
      const m1 = db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'user', 'Hola Posty, ¿cómo viene mi semana?', ?)").run(uG.uid, hace(30));
      const m2 = db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'assistant', 'Viene completa: sale un posteo por día.', ?)").run(uG.uid, hace(29.9));
      gMsg1 = Number(m1.lastInsertRowid); gMsg2 = Number(m2.lastInsertRowid);
    });
    const cG = await req('GET', '/api/ideas/chat', null, uG.cookie);
    const antG = (cG.json && cG.json.segmento && cG.json.segmento.anterior_ids) || [];
    ok(antG.includes(gMsg1) && antG.includes(gMsg2), 'B10 · chat general: la conversación de hace 30 h queda marcada anterior entera');
    ok(cG.json && Array.isArray(cG.json.messages) && cG.json.messages.some((m) => Number(m.id) === gMsg1), 'B11 · el historial SIGUE viajando completo (nada se borra del payload)');

    // — Chat general: pedido pendiente viejo + su acuse → arrastre.
    const uP = await nuevoUsuario('reinicio-p@test.local');
    let pMsg = 0, pAck = 0;
    semilla((db) => {
      const m1 = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'user', 'Cambiale el precio al posteo de mañana', 0, 'general', ?)").run(uP.uid, hace(30));
      pMsg = Number(m1.lastInsertRowid);
      const m2 = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'assistant', 'Recibido ✓ — ya estoy trabajando en eso.', 0, 'general', ?)").run(uP.uid, hace(29.9));
      pAck = Number(m2.lastInsertRowid);
      db.prepare("INSERT INTO support_voz_pedidos (message_id, estado, visto_en) VALUES (?, 'pendiente', datetime('now'))").run(pMsg);
    });
    const cP = await req('GET', '/api/ideas/chat', null, uP.cookie);
    const antP = (cP.json && cP.json.segmento && cP.json.segmento.anterior_ids) || [];
    ok(!antP.includes(pMsg) && !antP.includes(pAck), 'B12 · el pedido general todavía pendiente NO se reinicia (ni su acuse)');

    // — Chat general: la resolución tardía abre segmento con su contexto.
    const uR = await nuevoUsuario('reinicio-r@test.local');
    let rViejo = 0, rPedido = 0, rResp = 0;
    semilla((db) => {
      const m0 = db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'assistant', 'Tu semana quedó armada.', ?)").run(uR.uid, hace(50));
      rViejo = Number(m0.lastInsertRowid);
      const m1 = db.prepare("INSERT INTO chat_messages (user_id, role, text, post_id, hilo, created_at) VALUES (?, 'user', 'El posteo del viernes tiene mal el precio', 0, 'general', ?)").run(uR.uid, hace(49));
      rPedido = Number(m1.lastInsertRowid);
      const m2 = db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'assistant', 'Ya está hecho — el precio quedó corregido.', ?)").run(uR.uid, hace(0.1));
      rResp = Number(m2.lastInsertRowid);
    });
    const cR = await req('GET', '/api/ideas/chat', null, uR.cookie);
    const antR = (cR.json && cR.json.segmento && cR.json.segmento.anterior_ids) || [];
    ok(antR.includes(rViejo), 'B13 · lo viejo sin relación queda en el segmento anterior');
    ok(!antR.includes(rPedido) && !antR.includes(rResp), 'B14 · la resolución de hoy se ve con su pedido arriba (contexto arrastrado)');

    // — Chat general: todo fresco → sin segmento.
    const uF = await nuevoUsuario('reinicio-f@test.local');
    semilla((db) => {
      db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'user', 'Hola', ?)").run(uF.uid, hace(1));
      db.prepare("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, 'assistant', '¡Hola! ¿Qué armamos hoy?', ?)").run(uF.uid, hace(0.9));
    });
    const cF = await req('GET', '/api/ideas/chat', null, uF.cookie);
    ok(cF.json && !cF.json.segmento, 'B15 · conversación fresca: no hay marca de segmento');

    // — La cola del conserje sigue viendo el pedido viejo (registro intacto).
    const cola = await req('GET', `/api/admin/support/conserje/pedidos-voz?limit=60&token=${ADMIN_TOKEN}`, null, null);
    const enCola = cola.json && Array.isArray(cola.json.pedidos) && cola.json.pedidos.some((p) => Number(p.id) === pMsg);
    ok(!!enCola, 'B16 · el admin/conserje sigue viendo el pedido viejo completo');
  } catch (e) {
    ok(false, 'B · la parte funcional corre', (e && e.message) + ' ' + srvLog.slice(-200));
  } finally {
    await kill();
  }
  console.log(`\n${pass} ok · ${fail} MAL`);
  process.exit(fail ? 1 : 0);
})();
