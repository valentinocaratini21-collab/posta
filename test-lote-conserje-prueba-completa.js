#!/usr/bin/env node
/* LOTE CONSERJE-PRUEBA-COMPLETA — la regla del dueño (29/11): una
   prueba que ya publicó sus 3 posteos no debe nada más. La señal es
   REAL: los posteos de la prueba efectivamente PUBLICADOS contra la
   cuota (3). Con publicados >= cuota, la cuenta está en «prueba
   completa»: sin urgencia sin_posteo_hoy, sin pieza_falta de mañana,
   mini sin «falta», fuera de la producción de mañana y con la frase
   del pase «Prueba completa — ya salieron sus 3 posteos» en verde —
   salvo que tenga OTRO problema real (un pedido abierto manda).
   Con piezas listas pero NO publicadas, la falta sigue marcada.
   Caso real que lo destapó: user 132 Barpizzeria Lodefran (3 posteos
   published 24/25/26-11 y la vista gritando sin_posteo_hoy +
   pieza_falta); el patrón alcanzaba a 15 cuentas (127–137, 140–144).
   Boot real con cuentas sembradas: (a) prueba completa, (b) prueba
   con 2 publicados y la falta viva, (c) prueba completa con pedido
   abierto, (d) pago sin posteo hoy. */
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
const VISTA = fs.readFileSync(path.join(ROOT, 'conserje-vista.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CONS_HTML = fs.readFileSync(path.join(ROOT, 'public', 'conserje.html'), 'utf8');
const CONS_JS = fs.readFileSync(path.join(ROOT, 'public', 'conserje.js'), 'utf8');

console.log('\n— A. Estructura —');
ok(VISTA.includes('function pruebaCompletaDe(db, uid, plan)'), 'A1 · conserje-vista suma pruebaCompletaDe (la señal: publicados reales contra la cuota)');
ok(VISTA.includes('function publicadosDePrueba(db, uid)'), 'A2 · y su conteo de publicados de la prueba (sin stories)');
ok((VISTA.match(/LOTE CONSERJE-PRUEBA-COMPLETA/g) || []).length >= 5, 'A3 · la regla está aplicada en las superficies (fila, urgencia, producción, frase, detalle)');
ok(CONS_HTML.includes('conserje.js?v=33'), 'A4 · sello conserje.js?v=33');
ok(CONS_JS.includes("man.estado === 'completa'"), 'A5 · conserje.js conoce el estado «completa» de mañana en el control del pase');
ok(CONS_JS.includes('det.prueba_completa'), 'A6 · y el teléfono del detalle pinta la prueba completa (sin «A cubrir»)');
ok(SRV.includes("const BUILD_ID = '20261105-v1416';"), 'A7 · BUILD_ID v1416');
ok(APP.includes("const PZ_BUILD = '20261105-v1416';"), 'A8 · PZ_BUILD v1416 (paridad)');
ok(IDX.includes('/app.js?v=999'), 'A9 · el index ES pide app.js?v=999');

console.log('\n— B. Boot real: las cuatro cuentas —');
const PORT = 35791;
const ADMIN_TOKEN = 'prueba-completa-test-token';
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = 'America/Argentina/Buenos_Aires';
function keyInTz(ms, addDays) {
  const d = new Date(ms + (addDays || 0) * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value;
  return g('year') + '-' + g('month') + '-' + g('day');
}
function isoAt(key, hh) {
  return key + 'T' + String(hh).padStart(2, '0') + ':00:00.000Z';
}
(async () => {
  const { DatabaseSync } = require('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-pc-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  delete env.MP_ACCESS_TOKEN; delete env.STRIPE_SECRET_KEY; delete env.STRIPE_KEY;
  let child = null;
  const boot = async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 500)); }
    console.log(log.slice(-500));
    return false;
  };
  const kill = async () => { if (!child) return; const pid = child.pid; try { child.kill('SIGTERM'); } catch (e) {} await new Promise((r) => setTimeout(r, 700)); try { process.kill(pid, 'SIGKILL'); } catch (e) {} child = null; };
  async function req(method, p, body) {
    const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json };
  }
  const adm = (p) => p + (p.includes('?') ? '&' : '?') + 'token=' + ADMIN_TOKEN;
  function sql(fn) { const db = new DatabaseSync(dbPath); const out = fn(db); db.close(); return out; }
  try {
    ok(await boot(), 'B0 · el servidor del lote levanta');
    const now = Date.now();
    const hoyK = keyInTz(now, 0), manK = keyInTz(now, 1), ayerK = keyInTz(now, -1), antierK = keyInTz(now, -2), hace3K = keyInTz(now, -3);
    async function nuevoUsuario(email, nombre, ig, planStatus, extra) {
      await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const uid = sql((db) => Number(db.prepare('SELECT id FROM users WHERE email = ?').get(email).id));
      sql((db) => {
        db.prepare('UPDATE users SET plan_status = ? WHERE id = ?').run(planStatus, uid);
        if (extra) extra(db, uid);
        db.prepare(`INSERT INTO profiles (user_id, business_name, ig_username, category, ig_connected)
          VALUES (?, ?, ?, 'Café', 1)
          ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, ig_username = excluded.ig_username, category = excluded.category, ig_connected = 1`).run(uid, nombre, ig);
        db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (?, ?)
          ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone`).run(uid, TZ);
      });
      return uid;
    }
    function post(uid, caption, status, key) {
      return sql((db) => Number(db.prepare(
        `INSERT INTO posts (user_id, image_path, caption, status, media_type, tipo, scheduled_at, published_at, approval, needs_review)
         VALUES (?, ?, ?, ?, 'image', '', ?, ?, 'pending', 0)`).run(
        uid, '/media/semilla-' + uid + '-' + Math.random().toString(36).slice(2, 8) + '.jpg', caption, status,
        status === 'published' ? null : isoAt(key, 22), status === 'published' ? isoAt(key, 22) : null).lastInsertRowid));
    }
    // El plan de prueba en trial_cache, como lo deja la corrida real:
    // 3 slots con su post_id y la pieza cargada (estado «listo»).
    function planPrueba(ig, ids) {
      const payload = {
        lang: 'es', content_lang: 'es',
        week: [
          { day: 'Lunes', date: '24 nov', hour: '19:00' },
          { day: 'Martes', date: '25 nov', hour: '19:00' },
          { day: 'Miércoles', date: '26 nov', hour: '19:00' },
        ],
        posts: ids.map((pid) => ({ type: 'image', image: '/media/semilla.jpg', mano: { post_id: pid, cargada_at: '2026-11-24T00:00:00.000Z' } })),
      };
      sql((db) => db.prepare('INSERT INTO trial_cache (ig, payload, created_at) VALUES (?, ?, ?) ON CONFLICT(ig) DO UPDATE SET payload = excluded.payload').run(ig, JSON.stringify(payload), Date.now()));
    }
    const reloj = (db, uid) => db.prepare('UPDATE users SET trial_started_at = ?, trial_ends_at = ? WHERE id = ?').run(now - 86400000, now + 2 * 86400000, uid);

    // La casa (user 12), como en producción.
    sql((db) => {
      db.prepare(`INSERT OR IGNORE INTO users (id, email, password_hash, plan, plan_status, created_at)
        VALUES (12, 'dueno@posty.test', 'x', 'posty', 'active', datetime('now'))`).run();
      db.prepare(`INSERT INTO profiles (user_id, business_name, ig_username, category, ig_connected)
        VALUES (12, 'Posty · la casa', 'posty.communitymanager', 'La casa', 1)
        ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, ig_username = excluded.ig_username, ig_connected = 1`).run();
      db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (12, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone`).run(TZ);
    });
    post(12, 'La casa publica hoy', 'published', hoyK);
    post(12, 'La casa publica mañana', 'scheduled', manK);

    // (a) PRUEBA COMPLETA: 3 posteos de prueba, los 3 publicados.
    const uA = await nuevoUsuario('completa@test.local', 'Bar Completo', 'barcompleto', 'trial', reloj);
    const a1 = post(uA, 'La de la casa', 'published', hace3K);
    const a2 = post(uA, 'Del horno de barro', 'published', antierK);
    const a3 = post(uA, 'Clásicos del bar', 'published', ayerK);
    planPrueba('barcompleto', [a1, a2, a3]);

    // (b) PRUEBA INCOMPLETA: plan listo 3/3 pero solo 2 publicados —
    // la tercera pieza existe como borrador vencido, no salió.
    const uB = await nuevoUsuario('incompleta@test.local', 'Café Incompleto', 'cafeincompleto', 'trial', reloj);
    const b1 = post(uB, 'Tostado bajo demanda', 'published', antierK);
    const b2 = post(uB, 'Desde el tostador', 'published', ayerK);
    const b3 = post(uB, 'En casa', 'draft', ayerK);
    planPrueba('cafeincompleto', [b1, b2, b3]);

    // (c) PRUEBA COMPLETA CON PEDIDO ABIERTO: el problema que manda
    // es el pedido, no la (inexistente) falta.
    const uC = await nuevoUsuario('completapedido@test.local', 'Gym Completo', 'gymcompleto', 'trial', reloj);
    const c1 = post(uC, 'Tu rutina, armada', 'published', hace3K);
    const c2 = post(uC, 'La terraza al aire libre', 'published', antierK);
    const c3 = post(uC, 'Clases que llenan', 'published', ayerK);
    planPrueba('gymcompleto', [c1, c2, c3]);
    sql((db) => db.prepare(
      `INSERT INTO chat_messages (user_id, role, text, hilo, post_id) VALUES (?, 'user', '¿Pueden cambiar la foto del posteo de ayer? Salió oscura.', 'post', ?)`).run(uC, c3));

    // (d) PAGO SIN POSTEO HOY NI MAÑANA: la falta sigue como siempre.
    const uD = await nuevoUsuario('pagofalta@test.local', 'Tienda Pago', 'tiendapago', 'active');
    post(uD, 'El corte de la casa', 'published', ayerK);

    // (e) PRUEBA COMPLETA QUE TERMINA HOY: el sub de su frase dice
    // el día de reloj en singular — «Le queda 1 día de reloj».
    const uE = await nuevoUsuario('completahoy@test.local', 'Bar Termina Hoy', 'barterminahoy', 'trial', (db, uid) => {
      db.prepare('UPDATE users SET trial_started_at = ?, trial_ends_at = ? WHERE id = ?').run(now - 2 * 86400000, now + 6 * 3600000, uid);
    });
    const e1 = post(uE, 'La primera del bar', 'published', hace3K);
    const e2 = post(uE, 'La segunda del bar', 'published', antierK);
    const e3 = post(uE, 'La tercera del bar', 'published', ayerK);
    planPrueba('barterminahoy', [e1, e2, e3]);

    // --- la vista clásica ---
    const vista = await req('GET', adm('/api/admin/conserje/vista'));
    ok(vista.json && vista.json.ok, 'B1 · la vista responde');
    const fila = (uid) => (vista.json.clientes || []).find((f) => f.user_id === uid);
    const fA = fila(uA), fB = fila(uB), fD = fila(uD);
    ok(fA && fA.prueba_completa && fA.prueba_completa.completa === true && fA.prueba_completa.publicados === 3, 'B2 · (a) la fila computa la prueba completa desde los publicados reales', fA ? JSON.stringify(fA.prueba_completa) : 'sin fila');
    ok(fA && !(fA.urgencia && fA.urgencia.motivo === 'sin_posteo_hoy') && (!fA.urgencia || fA.urgencia.nivel === 3), 'B3 · (a) sin urgencia sin_posteo_hoy', fA ? JSON.stringify(fA.urgencia) : 'sin fila');
    ok(fA && fA.mini && fA.mini.hoy !== 'falta' && fA.mini.manana !== 'falta', 'B4 · (a) el mini no dice «falta» ni hoy ni mañana', fA ? JSON.stringify(fA.mini) : 'sin fila');
    ok(fA && /Prueba completa/.test(fA.estado || '') && fA.dot === 'green', 'B5 · (a) el estado de la fila dice la prueba completa, en verde', fA ? fA.estado : 'sin fila');
    ok(!(vista.json.manana.items || []).some((i) => i.user_id === uA), 'B6 · (a) fuera de la producción de mañana: su mañana no se le exige');
    ok(!(vista.json.decisiones || []).some((i) => i.user_id === uA && i.tipo === 'pieza_falta'), 'B7 · (a) sin tarjeta pieza_falta en las decisiones');
    ok(fB && fB.prueba_completa && fB.prueba_completa.completa === false && fB.prueba_completa.publicados === 2, 'B8 · (b) con 2 publicados la prueba NO está completa (la señal es lo publicado, no lo listo)', fB ? JSON.stringify(fB.prueba_completa) : 'sin fila');
    ok(fB && fB.urgencia && fB.urgencia.motivo === 'sin_posteo_hoy' && fB.urgencia.nivel === 1, 'B9 · (b) la urgencia sin_posteo_hoy SIGUE viva');
    ok(fB && fB.mini && fB.mini.hoy === 'falta' && fB.mini.manana === 'falta', 'B10 · (b) el mini sigue diciendo «falta»');
    ok((vista.json.manana.items || []).some((i) => i.user_id === uB && i.estado === 'falta'), 'B11 · (b) la falta de mañana sigue en la producción');
    ok((vista.json.decisiones || []).some((i) => i.user_id === uB && i.tipo === 'pieza_falta'), 'B12 · (b) la tarjeta pieza_falta sigue existiendo');
    ok(fD && fD.urgencia && fD.urgencia.motivo === 'sin_posteo_hoy' && fD.mini && fD.mini.hoy === 'falta', 'B13 · (d) la cuenta paga sin posteo hoy conserva su falta intacta');
    ok((vista.json.manana.items || []).some((i) => i.user_id === uD && i.estado === 'falta'), 'B14 · (d) y su falta de mañana también');

    // --- el pase ---
    const pase = await req('GET', adm('/api/admin/conserje/vista/pase'));
    ok(pase.json && pase.json.ok && Array.isArray(pase.json.cuentas), 'B15 · el pase responde');
    const cs = pase.json.cuentas;
    const ix = (uid) => cs.findIndex((c) => c.user_id === uid);
    const cA = cs[ix(uA)], cB = cs[ix(uB)], cC = cs[ix(uC)];
    ok(cA && cA.nivel === 'ok' && /^Prueba completa/.test(cA.frase), 'B16 · (a) la frase del pase es la de prueba completa, en verde', cA ? cA.frase : 'sin cuenta');
    ok(cA && /esperando su decisión/i.test(cA.sub || ''), 'B17 · (a) y el sub espera su decisión (con los días de reloj)', cA ? cA.sub : 'sin cuenta');
    ok(cB && cB.nivel === 'bad' && cB.frase === 'Falta el posteo de mañana', 'B18 · (b) la incompleta sigue en rojo con su frase de falta', cB ? cB.frase : 'sin cuenta');
    ok(cC && cC.nivel === 'warn' && /Pidió un cambio/.test(cC.frase), 'B19 · (c) en la completa con pedido, el problema que manda es el pedido', cC ? cC.frase : 'sin cuenta');
    const cE = cs[ix(uE)];
    ok(cE && cE.nivel === 'ok' && cE.sub === 'Le queda 1 día de reloj — esperando su decisión.', 'B19b · (e) la completa que termina hoy dice el día en singular', cE ? cE.sub : 'sin cuenta');
    ok(ix(uB) < ix(uC) && ix(uC) < ix(uA) && ix(uA) < ix(12), 'B20 · orden: problema → pedido → sanas (la completa) → la casa última');

    // --- el detalle del pase de la completa ---
    const detA = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uA));
    ok(detA.json && detA.json.ok, 'B21 · el detalle de la completa responde');
    ok(detA.json.manana && detA.json.manana.estado === 'completa' && !detA.json.manana.post, 'B22 · (a) su mañana queda en estado «completa», no «falta»', detA.json.manana ? detA.json.manana.estado : 'sin mañana');
    ok(detA.json.prueba_completa && detA.json.prueba_completa.completa === true, 'B23 · (a) el detalle trae la marca de prueba completa para el teléfono');
    ok(!(detA.json.feed.celdas || []).some((x) => x.miss), 'B24 · (a) el feed no trae la casilla «a cubrir» de mañana');
    ok(detA.json.telefono && /prueba ya salió completa/i.test(detA.json.telefono.nota_semana || ''), 'B25 · (a) la nota de la semana del teléfono dice la prueba completa', detA.json.telefono ? detA.json.telefono.nota_semana : 'sin teléfono');
    ok(!(detA.json.salud || []).some((h) => h.s === 'warn' && /Sin posteo para mañana|Hoy no tiene posteo/.test(h.t)), 'B26 · (a) la salud no acusa faltas que no existen');
    const detB = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uB));
    ok(detB.json && detB.json.manana && detB.json.manana.estado === 'falta', 'B27 · (b) el detalle de la incompleta sigue en «falta»');
    ok((detB.json.feed.celdas || []).some((x) => x.miss), 'B28 · (b) y su feed sí trae la casilla a cubrir');
  } catch (e) {
    fail++; console.log('  MAL · excepción en la suite:', e && e.message);
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\nTOTAL: ' + pass + ' ok · ' + fail + ' MAL');
  process.exit(fail ? 1 : 0);
})();
