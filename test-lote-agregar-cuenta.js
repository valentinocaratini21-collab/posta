// test-lote-agregar-cuenta.js — Suite del LOTE AGREGAR-CUENTA
// (pedido del dueño 10/12/2026 con captura: la hoja «Your accounts»
// no ofrecía forma de sumar un negocio nuevo bajo el mismo login).
//
//   A · Censo estático: la fila «Agregar cuenta»/«Add account» con
//       ícono + al pie de la hoja, formulario mínimo ES/EN, endpoint
//       de usuario /api/spaces/create, sellos v1547 en paridad.
//   B · Boot real + HTTP: dueño con 2 espacios; crear el tercero
//       desde la sesión (nace en prueba, sesión cambiada al nuevo),
//       errores visibles (sin nombre, handle repetido), regresión
//       del cambio de espacio de siempre, sin sesión no crea.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

let ok = 0, mal = 0;
function t(nombre, cond, extra) {
  if (cond) { ok++; console.log('  ok  ' + nombre); }
  else { mal++; console.log('  MAL ' + nombre + (extra ? ' — ' + extra : '')); }
}
function seccion(s) { console.log('\n== ' + s + ' =='); }
const ROOT = __dirname;
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

// Modo hijo: siembra dueño 21 + espacio 22 vinculado.
if (process.env.AC_SEED === 'main') {
  const bcrypt = require('bcryptjs');
  const db = require('./db');
  const hash = bcrypt.hashSync('suite-pass', 10);
  const ins = (sql, ...p) => db.prepare(sql).run(...p);
  const cuenta = (id, email, ig, negocio) => {
    ins(`INSERT INTO users (id, email, password_hash, plan, plan_status, autopilot_enabled, lang) VALUES (?, ?, ?, 'posty', 'active', 1, 'es')`, id, email, hash);
    ins(`INSERT INTO profiles (user_id, business_name, ig_username, category) VALUES (?, ?, ?, 'otro')`, id, negocio, ig);
    ins(`INSERT INTO settings (user_id, timezone, ig_page_id) VALUES (?, 'America/Argentina/Buenos_Aires', '')`, id);
  };
  db.exec(`CREATE TABLE IF NOT EXISTS login_spaces (login_user_id INTEGER NOT NULL, space_user_id INTEGER NOT NULL, kind TEXT DEFAULT 'negocio', created_at TEXT, PRIMARY KEY (login_user_id, space_user_id))`);
  cuenta(21, 'dueno@suite.app', 'posty.suite', 'Posty Suite');
  cuenta(22, 'oppi@suite.app', 'oppi.suite', 'Oppi Suite');
  ins(`INSERT INTO login_spaces (login_user_id, space_user_id, kind, created_at) VALUES (21, 22, 'negocio', datetime('now'))`);
  console.log('[seed] dueño 21 + espacio 22');
  process.exit(0);
}

(async () => {
  seccion('A · censo estático');
  const APP = read('public/app.js');
  const SRV = read('server.js');
  const CSS = read('public/styles.css');
  const IDX = read('public/index.html');
  const IDXEN = read('public/en/index.html');
  const hoja = APP.slice(APP.indexOf('async function pzSpacesAbrir()'), APP.indexOf('function bindSubir()'));
  t('A1 la hoja termina en la fila Agregar cuenta / Add account con ícono +',
    hoja.includes('pz-spaces-add') && hoja.includes("'Add account'") && hoja.includes("'Agregar cuenta'")
    && hoja.includes("pzIc('plus', 20)") && hoja.indexOf('pz-spaces-add') > hoja.indexOf('${rows}'));
  t('A2 tocar la fila abre el alta mínima (nombre + Instagram opcional, ES/EN)',
    hoja.includes('pzSpacesAgregarForm(en)') && APP.includes('function pzSpacesAgregarForm(en)')
    && APP.includes('Nombre del negocio') && APP.includes('Business name')
    && APP.includes('Instagram (opcional)') && APP.includes('Instagram (optional)'));
  t('A3 el alta pega a /api/spaces/create y recarga en el espacio nuevo',
    hoja.includes("fetch('/api/spaces/create'") && hoja.includes('location.reload()'));
  t('A4 errores visibles en la hoja (handle repetido / inválido / tope / red)',
    hoja.includes('handle_ya_en_tus_cuentas') && hoja.includes('handle_invalido')
    && hoja.includes('tope_cuentas') && hoja.includes('pz-spaces-err'));
  t('A5 el cambio de espacio de siempre no se tocó (switch + cierre en el toque)',
    hoja.includes("fetch('/api/spaces/switch'") && hoja.includes('data-space'));
  t('A6 endpoint de usuario requireAuth (no admin) y nace en prueba',
    SRV.includes("app.post('/api/spaces/create', requireAuth,")
    && SRV.includes('trial_ends_at') && SRV.includes('TRIAL_DAYS'));
  t('A7 sellos v1547 en paridad + ?v=1104 + styles?v= en AMBOS index',
    SRV.includes("const BUILD_ID = '20261105-v1547';")
    && APP.includes("const PZ_BUILD = '20261105-v1547';")
    && (IDX.match(/app\.js\?v=1104/g) || []).length === 2
    && IDX.includes('styles.css?v=20261491') && IDXEN.includes('styles.css?v=20261491'));
  t('A8 estilos de la fila y el formulario presentes',
    CSS.includes('.pz-spaces-add-ava') && CSS.includes('.pz-spaces-field') && CSS.includes('.pz-spaces-go'));
  // Funciones llamadas desde el código nuevo: todas definidas.
  const llamadas = ['pzSpacesCerrar', 'pzSpacesAgregarForm', 'pzIc', 'esc', 'pzVozEn'];
  const definidas = llamadas.filter((f) => new RegExp('(function ' + f + '\\b|const ' + f + ' =)').test(APP));
  t('A9 funciones auditadas del código nuevo: ' + definidas.length + '/' + llamadas.length,
    definidas.length === llamadas.length, llamadas.filter((f) => !definidas.includes(f)).join(','));

  seccion('B · boot real + HTTP');
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-ac-'));
  const envBase = { ...process.env, DATA_DIR: DATA, OPENAI_API_KEY: '' };
  execFileSync('node', [__filename], { cwd: ROOT, env: { ...envBase, AC_SEED: 'main' }, stdio: 'pipe' });
  const PORT = 34800 + Math.floor(Math.random() * 400);
  const srv = spawn('node', ['server.js'], {
    cwd: ROOT, env: { ...envBase, PORT: String(PORT), ADMIN_TOKEN: 'suite-ac' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const BASE = `http://127.0.0.1:${PORT}`;
  try {
    let vivo = false;
    for (let i = 0; i < 120 && !vivo; i++) {
      try { const r = await fetch(`${BASE}/api/version`); vivo = r.ok; } catch (e) {}
      if (!vivo) await new Promise((r) => setTimeout(r, 500));
    }
    t('B0 el servidor bootea y responde /api/version v1547', vivo, srvLog.slice(-300));
    const ver = await (await fetch(`${BASE}/api/version`)).json().catch(() => ({}));
    t('B0b /api/version declara 20261105-v1547', ver.build === '20261105-v1547', JSON.stringify(ver.build));
    const login = async (email) => {
      const rr = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'suite-pass' }),
      });
      return (rr.headers.get('set-cookie') || '').split(';')[0];
    };
    const api = async (cookie, method, p, body) => {
      const rr = await fetch(BASE + p, {
        method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let j = null; try { j = await rr.json(); } catch (e) {}
      return { status: rr.status, j };
    };
    const ck = await login('dueno@suite.app');
    t('B1 login del dueño de la suite', !!ck);
    const s0 = await api(ck, 'GET', '/api/spaces');
    t('B2 la hoja lista los 2 espacios de siempre',
      s0.j && s0.j.ok && s0.j.spaces.length === 2, JSON.stringify(s0.j && s0.j.spaces && s0.j.spaces.length));

    const sinNombre = await api(ck, 'POST', '/api/spaces/create', { business_name: '  ' });
    t('B3 sin nombre no crea (400 sin_nombre)', sinNombre.status === 400 && sinNombre.j.error === 'sin_nombre');
    const repetido = await api(ck, 'POST', '/api/spaces/create', { business_name: 'Otro', ig_username: '@oppi.suite' });
    t('B4 handle ya en tus cuentas no crea (400)', repetido.status === 400 && repetido.j.error === 'handle_ya_en_tus_cuentas');
    const invalido = await api(ck, 'POST', '/api/spaces/create', { business_name: 'Otro', ig_username: 'no es handle!' });
    t('B5 handle inválido no crea (400)', invalido.status === 400 && invalido.j.error === 'handle_invalido');

    const creada = await api(ck, 'POST', '/api/spaces/create', { business_name: 'La Vita Suite', ig_username: '@lavita.suite' });
    const newId = creada.j && creada.j.space_user_id;
    t('B6 crear desde la sesión: ok y devuelve el espacio nuevo',
      creada.status === 200 && creada.j.ok === true && newId > 22, JSON.stringify(creada.j));
    t('B7 la lista ahora trae 3 espacios y el actual es el nuevo',
      creada.j.spaces.length === 3 && creada.j.spaces.some((s) => s.user_id === newId && s.current && s.handle === 'lavita.suite'));
    const s1 = await api(ck, 'GET', '/api/spaces');
    t('B8 la sesión quedó en el espacio nuevo (current = nuevo, login = 21)',
      s1.j && s1.j.current_user_id === newId && s1.j.login_user_id === 21, JSON.stringify(s1.j && { c: s1.j.current_user_id, l: s1.j.login_user_id }));

    const vuelta = await api(ck, 'POST', '/api/spaces/switch', { user_id: 21 });
    t('B9 regresión: el cambio de espacio de siempre sigue andando',
      vuelta.status === 200 && vuelta.j.ok === true && vuelta.j.current_user_id === 21);
    const ida = await api(ck, 'POST', '/api/spaces/switch', { user_id: newId });
    t('B10 regresión: y se puede volver al espacio nuevo', ida.status === 200 && ida.j.current_user_id === newId);

    const sinSesion = await api('', 'POST', '/api/spaces/create', { business_name: 'X' });
    t('B11 sin sesión no crea (401/403)', sinSesion.status === 401 || sinSesion.status === 403, 'status=' + sinSesion.status);
  } finally {
    try { process.kill(srv.pid, 'SIGTERM'); } catch (e) {}
  }
  console.log(`\nTOTAL: ${ok} ok · ${mal} MAL`);
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
