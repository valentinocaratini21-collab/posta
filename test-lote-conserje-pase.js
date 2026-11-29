#!/usr/bin/env node
/* LOTE CONSERJE-PASE — el diseño aprobado del mock (conserje-mock-de-
   diseno v9) en el conserje verdadero: el pase de cuentas como home.
   Una cuenta por pantalla en orden por problema (roster vivo), la
   frase que manda por cuenta, la decisión de mañana sobre la puerta
   real de la revisión (sale / arreglar / no_sale / pedir + deshacer,
   incluido el «no sale» de un día SIN posteo), el pedido abierto por
   la puerta real de pedidos-voz, la actividad del cliente (Subir sin
   trabajar + Ads con su billetera), el feed con la casilla faltante y
   el balance de la semana, y el chat por el canal de correcciones.
   Boot real con datos sembrados: cuenta con problema (mañana sin
   posteo), cuenta sana, prueba con material sin trabajar y la casa. */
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
const REV = fs.readFileSync(path.join(ROOT, 'conserje-revision.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CONS_HTML = fs.readFileSync(path.join(ROOT, 'public', 'conserje.html'), 'utf8');
const CONS_JS = fs.readFileSync(path.join(ROOT, 'public', 'conserje.js'), 'utf8');

console.log('\n— A. Estructura —');
ok(VISTA.includes('function pase(db, opts, nowMs)') && VISTA.includes('function paseCliente(db, userId, opts)'), 'A1 · conserje-vista suma pase() y paseCliente()');
ok(VISTA.includes('pase,\n  paseCliente,'), 'A2 · pase y paseCliente están exportados');
ok(REV.includes('function deshacerRevision(db, opts)') && REV.includes('deshacerRevision,'), 'A3 · conserje-revision suma deshacerRevision() exportado');
ok(REV.includes("if (decision === 'no_sale')") && REV.includes('sin_posteo: true'), 'A4 · decidirRevision acepta el «no sale» de un día sin posteo (stop del día + decisión sin pieza)');
ok(SRV.includes("app.post('/api/admin/support/conserje/revision/deshacer'"), 'A5 · ruta real de deshacer la revisión');
ok(SRV.includes("app.get('/api/admin/conserje/vista/pase'") && SRV.includes("app.get('/api/admin/conserje/vista/pase-cliente'"), 'A6 · rutas del pase y de su detalle');
ok(CONS_HTML.includes('id="pase"') && CONS_HTML.includes('id="pzStage"') && CONS_HTML.includes('id="pzStrip"'), 'A7 · conserje.html trae el esqueleto del pase (home)');
ok(CONS_HTML.includes('id="pzBtnConsola"') && CONS_HTML.includes('id="btnVistaPaseM"'), 'A7b · las dos puertas de vista existen donde se ven: «Consola completa» en el pase y «Pase» en la cabecera de la bandeja');
ok(CONS_HTML.includes('conserje.js?v=33'), 'A8 · sello conserje.js?v=33');
ok(CONS_HTML.includes('Manrope'), 'A9 · la lámina del pase carga Manrope (la tipografía del mock)');
ok(CONS_JS.includes("api('/api/admin/conserje/vista/pase')") && CONS_JS.includes('function pzRender(') && CONS_JS.includes('function pzDecide('), 'A10 · conserje.js trae el pase cableado (carga, render, decisión)');
ok(CONS_JS.includes("'/api/admin/support/conserje/revision/deshacer'") && CONS_JS.includes("'/api/admin/conserje/correcciones'"), 'A11 · el pase usa las puertas reales: deshacer de la revisión y correcciones para el chat');
ok(CONS_JS.includes('pzCargar();'), 'A12 · la carga de la consola alimenta el pase (hook en cargar)');
ok(SRV.includes("const BUILD_ID = '20261105-v1411';"), 'A13 · BUILD_ID v1411');
ok(APP.includes("const PZ_BUILD = '20261105-v1411';"), 'A14 · PZ_BUILD v1411 (paridad)');
ok(IDX.includes('/app.js?v=995'), 'A15 · el index ES pide app.js?v=995');

console.log('\n— B. Boot real: el pase con datos sembrados —');
const PORT = 35777;
const ADMIN_TOKEN = 'pase-test-token';
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = 'America/Argentina/Buenos_Aires';
function keyInTz(ms, addDays) {
  const d = new Date(ms + (addDays || 0) * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value;
  return g('year') + '-' + g('month') + '-' + g('day');
}
function isoAt(key, hh) {
  // mediodía UTC del día clave: cae siempre dentro del mismo día en ART
  return key + 'T' + String(hh).padStart(2, '0') + ':00:00.000Z';
}
(async () => {
  const { DatabaseSync } = require('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-pase-'));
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
  async function req(method, p, body, cookie) {
    const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
  }
  const adm = (p) => p + (p.includes('?') ? '&' : '?') + 'token=' + ADMIN_TOKEN;
  function sql(fn) { const db = new DatabaseSync(dbPath); const out = fn(db); db.close(); return out; }
  try {
    ok(await boot(), 'B0 · el servidor del lote levanta');
    const now = Date.now();
    const hoyK = keyInTz(now, 0), manK = keyInTz(now, 1), ayerK = keyInTz(now, -1);
    async function nuevoUsuario(email, nombre, ig, planStatus, extra) {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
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
    function post(uid, caption, status, mediaType, tipo, key, hh) {
      return sql((db) => Number(db.prepare(
        `INSERT INTO posts (user_id, image_path, caption, status, media_type, tipo, scheduled_at, published_at, approval, needs_review)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`).run(
        uid, '/media/semilla-' + uid + '-' + Math.random().toString(36).slice(2, 8) + '.jpg', caption, status, mediaType, tipo,
        status === 'published' ? null : isoAt(key, hh || 22), status === 'published' ? isoAt(key, hh || 22) : null).lastInsertRowid));
    }
    // La casa (user 12): existe como fila explícita, como en producción.
    sql((db) => {
      db.prepare(`INSERT OR IGNORE INTO users (id, email, password_hash, plan, plan_status, created_at)
        VALUES (12, 'dueno@posty.test', 'x', 'posty', 'active', datetime('now'))`).run();
      db.prepare(`INSERT INTO profiles (user_id, business_name, ig_username, category, ig_connected)
        VALUES (12, 'Posty · la casa', 'posty.communitymanager', 'La casa', 1)
        ON CONFLICT(user_id) DO UPDATE SET business_name = excluded.business_name, ig_username = excluded.ig_username, ig_connected = 1`).run();
      db.prepare(`INSERT INTO settings (user_id, timezone) VALUES (12, ?) ON CONFLICT(user_id) DO UPDATE SET timezone = excluded.timezone`).run(TZ);
    });
    const casaHoy = post(12, 'La casa publica hoy', 'published', 'video', 'reel', hoyK, 22);
    const casaMan = post(12, 'La casa publica mañana', 'scheduled', 'video', 'film', manK, 22);

    // A · cuenta con problema: pago, hoy salió, mañana NADA.
    const uA = await nuevoUsuario('problema@test.local', 'Café Problema', 'cafeproblema', 'active');
    const aHoy = post(uA, 'El desayuno de hoy', 'published', 'image', '', hoyK, 22);
    post(uA, 'El café de ayer', 'published', 'carousel', '', ayerK, 22);

    // B · pago con pedido abierto: hoy salió, mañana programado,
    // impulso activo con su carga de billetera.
    const uB = await nuevoUsuario('sana@test.local', 'Boutique Sana', 'boutiquesana', 'active');
    const bHoy = post(uB, 'Nueva colección de verano', 'published', 'image', '', hoyK, 22);
    const bMan = post(uB, 'El reel de la vidriera', 'scheduled', 'video', 'reel', manK, 22);
    post(uB, 'Tres looks para el finde', 'published', 'carousel', '', ayerK, 22);
    sql((db) => {
      db.prepare(`INSERT INTO ad_wallets (user_id, balance_cents, currency) VALUES (?, 1430, 'USD')
        ON CONFLICT(user_id) DO UPDATE SET balance_cents = 1430, currency = 'USD'`).run(uB);
      db.prepare(`INSERT INTO ad_boosts (user_id, post_id, budget_cents, currency, status, duration_days, last_spend_cents, started_at)
        VALUES (?, ?, 2000, 'USD', 'active', 7, 570, datetime('now', '-1 day'))`).run(uB, bHoy);
      db.prepare(`INSERT INTO ad_transactions (user_id, kind, amount_cents, balance_after, ref, note)
        VALUES (?, 'topup_usd', 2000, 2000, 'semilla', 'Carga billetera ads $20')`).run(uB);
    });

    // C · prueba corriendo (le quedan 2 días): mañana una propuesta y
    // una foto subida sin trabajar.
    const uC = await nuevoUsuario('prueba@test.local', 'Prueba Tres', 'pruebatres', 'trial', (db, uid) => {
      db.prepare('UPDATE users SET trial_started_at = ?, trial_ends_at = ? WHERE id = ?').run(now - 86400000, now + 2 * 86400000, uid);
    });
    post(uC, 'El ritual de la mañana', 'published', 'video', 'reel', hoyK, 22);
    const cMan = post(uC, '3 claves de single origin', 'draft', 'image', '', manK, 22);
    sql((db) => {
      db.prepare(`INSERT INTO assets (user_id, kind, file_path, thumb_path, producto, created_at)
        VALUES (?, 'photo', '/media/subida-c.jpg', '/media/subida-c.jpg', 'la barra a la mañana', datetime('now', '-3 hours'))`).run(uC);
    });

    // El pedido abierto de B: un mensaje del cliente sobre su posteo de hoy.
    const msgB = sql((db) => Number(db.prepare(
      `INSERT INTO chat_messages (user_id, role, text, hilo, post_id) VALUES (?, 'user', '¿Pueden sacar la línea que dice que sale hoy? Ya se repite mucho.', 'post', ?)`).run(uB, bHoy).lastInsertRowid));

    // D · la sana de verdad: pago, hoy salió, mañana programado, nada abierto.
    const uD = await nuevoUsuario('serena@test.local', 'Tienda Serena', 'tiendaserena', 'active');
    post(uD, 'Turnos de la semana, abiertos', 'published', 'image', '', hoyK, 22);
    const dMan = post(uD, 'Atención personalizada, turno a turno', 'scheduled', 'video', 'reel', manK, 22);
    post(uD, 'El corte de la casa', 'published', 'carousel', '', ayerK, 22);

    // --- el roster del pase ---
    const pase = await req('GET', adm('/api/admin/conserje/vista/pase'));
    ok(pase.json && pase.json.ok && Array.isArray(pase.json.cuentas), 'B1 · el pase responde con el roster vivo');
    const cs = pase.json.cuentas;
    const ix = (uid) => cs.findIndex((c) => c.user_id === uid);
    ok(cs.length >= 5, 'B2 · entran la casa, la cuenta con problema, la del pedido, la prueba y la sana', 'cuentas=' + cs.length);
    ok(ix(uA) === 0 && cs[0].nivel === 'bad' && cs[0].frase === 'Falta el posteo de mañana', 'B3 · orden por problema: la que no tiene posteo mañana va primera, en rojo, con su frase');
    ok(ix(uD) > ix(uB) && ix(uD) > ix(uC), 'B4 · la sana (verde) va después de las que esperan una mano (amarillo)');
    ok(cs[cs.length - 1].user_id === 12 && cs[cs.length - 1].nivel === 'house', 'B5 · la casa va última, como casa');
    const cC = cs[ix(uC)];
    ok(cC && cC.nivel === 'warn' && /Subió 1 foto nueva/.test(cC.frase), 'B6 · la foto sin trabajar sube a la frase que manda y tiñe el semáforo de amarillo', cC ? cC.frase : 'sin C');
    ok(cC && cC.clase_tag === 'Prueba corriendo · le quedan 2 días', 'B7 · la píldora de clase dice la prueba con sus días restantes', cC ? cC.clase_tag : 'sin C');
    const cB = cs[ix(uB)];
    ok(cB && cB.nivel === 'warn' && /Pidió un cambio/.test(cB.frase), 'B8 · el pedido abierto manda en la frase de su cuenta', cB ? cB.frase : 'sin B');
    const cD = cs[ix(uD)];
    ok(cD && cD.nivel === 'ok' && cD.frase === 'Todo listo', 'B8b · la cuenta sana de verdad dice «Todo listo»');
    ok(pase.json.fecha_revision === manK, 'B9 · la fecha de revisión del pase es mañana (la del sistema)', pase.json.fecha_revision + ' vs ' + manK);
    ok(pase.json.por_decidir >= 2, 'B10 · el contador de «por decidir» refleja las cuentas con pieza o falta de mañana');

    // --- el detalle de la cuenta con problema ---
    const detA = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uA));
    ok(detA.json && detA.json.ok, 'B11 · el detalle del pase responde');
    ok(detA.json.manana && detA.json.manana.estado === 'falta' && !detA.json.manana.post, 'B12 · su mañana está en falta, sin pieza');
    const miss = (detA.json.feed.celdas || []).find((x) => x.miss);
    ok(!!miss && miss.dia_key === manK && /Mañana/.test(miss.etiqueta), 'B13 · el feed trae la casilla faltante de mañana en su posición, con su píldora dorada');
    ok(detA.json.feed.balance && detA.json.feed.balance.veredicto && /incompleta/i.test(detA.json.feed.balance.veredicto.texto), 'B14 · el balance de la semana dice en humano que falta la pieza de mañana', detA.json.feed.balance.veredicto.texto);
    ok(detA.json.telefono && detA.json.telefono.hoy.estado === 'publicado' && !detA.json.telefono.manana, 'B15 · el teléfono: hoy publicado y mañana sin tarjeta (a cubrir)');

    // --- decisiones reales sobre A: no_sale sin posteo, deshacer, pedir ---
    const noSale = await req('POST', adm('/api/admin/support/conserje/revision/decidir'), { user_id: uA, fecha_posteo: manK, decision: 'no_sale' });
    ok(noSale.json && noSale.json.ok && noSale.json.sin_posteo === true, 'B16 · «Dejar sin posteo» sobre un día sin pieza: la puerta lo acepta como decisión del día');
    const stopA = sql((db) => db.prepare('SELECT * FROM day_stops WHERE user_id = ? AND day_key = ?').get(uA, manK));
    ok(!!stopA, 'B17 · el día queda frenado en day_stops (ningún relleno agenda un reemplazo)');
    const paseA2 = await req('GET', adm('/api/admin/conserje/vista/pase'));
    const cA2 = paseA2.json.cuentas.find((c) => c.user_id === uA);
    ok(cA2 && cA2.decidida && cA2.manana.decision && cA2.manana.decision.decision === 'no_sale', 'B18 · el pase lee la decisión: la cuenta cuenta como decidida');
    const undoA = await req('POST', adm('/api/admin/support/conserje/revision/deshacer'), { user_id: uA, fecha_posteo: manK });
    ok(undoA.json && undoA.json.ok && undoA.json.deshecha === 'no_sale', 'B19 · deshacer retira la decisión');
    const stopA2 = sql((db) => db.prepare('SELECT * FROM day_stops WHERE user_id = ? AND day_key = ?').get(uA, manK));
    ok(!stopA2, 'B20 · deshacer levanta el freno del día');
    const pedirA = await req('POST', adm('/api/admin/support/conserje/revision/decidir'), { user_id: uA, fecha_posteo: manK, decision: 'pedir' });
    ok(pedirA.json && pedirA.json.ok, 'B21 · «Que lo arme Posty» (pedir) queda registrado por la puerta de la revisión');

    // --- la cuenta sana: sale así + deshacer ---
    const saleB = await req('POST', adm('/api/admin/support/conserje/revision/decidir'), { user_id: uD, fecha_posteo: manK, post_id: dMan, decision: 'sale' });
    ok(saleB.json && saleB.json.ok, 'B22 · «Sale así» sobre la pieza programada de mañana');
    const postB = sql((db) => db.prepare('SELECT approval, needs_review FROM posts WHERE id = ?').get(dMan));
    ok(postB && postB.approval === 'approved', 'B23 · la pieza queda aprobada en la base');
    const undoB = await req('POST', adm('/api/admin/support/conserje/revision/deshacer'), { user_id: uD, fecha_posteo: manK });
    const postB2 = sql((db) => db.prepare('SELECT approval, needs_review FROM posts WHERE id = ?').get(dMan));
    ok(undoB.json && undoB.json.ok && postB2 && postB2.approval === 'pending' && Number(postB2.needs_review) === 1, 'B24 · deshacer un «sale» devuelve la pieza a «para decidir» (pending + needs_review)');

    // --- la prueba: pedir arreglo con nota + el chat de correcciones ---
    const fixC = await req('POST', adm('/api/admin/support/conserje/revision/decidir'), { user_id: uC, fecha_posteo: manK, post_id: cMan, decision: 'arreglar', nota: 'El texto va en inglés: rehacer en español.' });
    ok(fixC.json && fixC.json.ok, 'B25 · «Pedir arreglo» sobre la propuesta de mañana de la prueba');
    const postC = sql((db) => db.prepare('SELECT status, scheduled_at FROM posts WHERE id = ?').get(cMan));
    ok(postC && postC.status === 'draft' && !postC.scheduled_at, 'B26 · la pieza vuelve a borrador sin fecha (a rehacer)');
    const corr = await req('POST', adm('/api/admin/conserje/correcciones'), { user_id: uC, texto: '[Sobre: el posteo de mañana] Revisá también el caption, porfa.' });
    ok(corr.json && corr.json.ok && corr.json.correccion && corr.json.correccion.id > 0, 'B27 · el chat del pase escribe por la puerta real de correcciones');
    const detC = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uC));
    ok(detC.json && (detC.json.correcciones || []).some((m) => /Revisá también el caption/.test(m.texto)), 'B28 · el hilo de la cuenta muestra la corrección escrita');
    ok(detC.json && detC.json.actividad && detC.json.actividad.subir_sin_trabajar === 1, 'B29 · la actividad marca la foto de Subir como sin trabajar');
    const nuevas = await req('GET', adm('/api/admin/conserje/correcciones/nuevas'));
    ok(nuevas.json && (nuevas.json.correcciones || []).some((m) => Number(m.user_id) === uC), 'B30 · la corrección entra a la cola que lee el vigilante de bamboo');

    // --- el pedido abierto de B y su resolución por la puerta real ---
    const detB = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uB));
    ok(detB.json && detB.json.pedido_abierto && Number(detB.json.pedido_abierto.message_id) === msgB, 'B31 · el detalle trae el pedido abierto del cliente');
    ok(detB.json && detB.json.actividad.ads.impulso && detB.json.actividad.ads.impulso.gasto_cents === 570, 'B32 · la actividad Ads trae el impulso activo con su gasto real');
    ok(detB.json && (detB.json.actividad.ads.cargas || []).length === 1 && detB.json.actividad.ads.cargas[0].monto_cents === 2000, 'B33 · y la carga de billetera del ledger (topup)');
    const resB = await req('POST', adm('/api/admin/support/conserje/pedidos-voz/resolver'), { message_id: msgB, respuesta: 'Listo ✓ Ya saqué esa línea del posteo de hoy.' });
    ok(resB.json && resB.json.ok, 'B34 · el pedido se resuelve por la puerta real (respuesta en el hilo + push de cierre)');
    const detB2 = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=' + uB));
    ok(detB2.json && !detB2.json.pedido_abierto, 'B35 · resuelto, el pedido sale del detalle (sin fósiles)');

    // --- la casa en el detalle ---
    const detCasa = await req('GET', adm('/api/admin/conserje/vista/pase-cliente?user_id=12'));
    ok(detCasa.json && detCasa.json.ok && detCasa.json.cuenta.es_casa && detCasa.json.telefono.manana && detCasa.json.telefono.manana.post_id === casaMan, 'B36 · la casa se ve en el pase con su posteo de mañana, sin decisión');
  } catch (e) {
    fail++; console.log('  MAL · excepción en la suite:', e && e.message);
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\nTOTAL: ' + pass + ' ok · ' + fail + ' MAL');
  process.exit(fail ? 1 : 0);
})();
