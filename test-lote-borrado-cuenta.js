#!/usr/bin/env node
// LOTE BORRADO-DE-CUENTA-EN-LA-APP v1489 — Guideline 5.1.1(v): el usuario
// puede INICIAR y EJECUTAR el borrado de su cuenta desde la app (Ajustes →
// Mi plan → «Eliminar mi cuenta» → POST /api/account/delete). Se prueba el
// flujo HTTP real (boot con DATA_DIR propio, cero red externa):
//  · Sin sesión → 401. Sin confirm:true → 400.
//  · Cuenta común: borrado 200; la sesión muere (me → user null); el login
//    posterior da 401 (la cuenta ya no existe).
//  · Cascada: users/posts/assets/settings/chat_messages del usuario fuera;
//    los archivos de media fuera del disco; el evento 'payment_ok' queda
//    ANONIMIZADO (user_id NULL — registro mínimo de facturación) y el resto
//    de sus eventos se borra; deletion_requests suma el registro anónimo.
//  · Guardas: 12 (casa ES), 138 (casa EN) y 150 (demo de revisión) → 403
//    code 'protected' y la cuenta queda intacta; invitado (is_guest) → 403.
//  · Con suscripción activa (MP o Stripe sin configurar en el entorno de
//    prueba): el borrado procede (la cancelación se salta solo si el
//    procesador no está configurado; con procesador, un fallo frena todo).
//  · Cliente: chunk-ajustes trae el botón y el flujo (btnDelAcc,
//    /api/account/delete, textos ES+EN). Privacidad ES+EN: OpenAI y Google
//    Gemini nombrados como procesadores + la vía in-app en la sección 4.
//  · /api/version → BUILD 20261105-v1502.
// Control: BORRADO_CONTROL=1 contra la base v1487 → el endpoint da 404, el
// chunk no trae el botón y la política no nombra a OpenAI/Gemini (el hueco
// que cierra este lote).
// Uso: node test-lote-borrado-cuenta.js   (puerto: BORRADO_PORT, def. 35993)
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.BORRADO_CONTROL === '1';
const PORT = Number(process.env.BORRADO_PORT || 35993);
const TREE = __dirname;
// Los árboles de build no traen node_modules: se resuelven del repo local
// (mismo patrón NODE_PATH que la suite de Bandeja).
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');

function seed(dataDir) {
  // db.js exporta el objeto db directamente o como .db según la versión:
  // lo resolvemos en el script hijo probando ambas formas. is_guest lo suma
  // guest-trial.js al boot (no db.js): la semilla lo agrega defensivo.
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    try { db.exec("ALTER TABLE users ADD COLUMN is_guest INTEGER DEFAULT 0"); } catch (e) {}
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    const ins = (id, email, extra) => {
      db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, is_guest, mp_preapproval_id, stripe_subscription_id) VALUES (?, ?, ?, 'posty', ?, 'es', 1, ?, ?, ?)")
        .run(id, email, hash, extra.status || 'trial', extra.guest || 0, extra.mp || '', extra.stripe || '');
    };
    ins(12, 'casa@test', {});
    ins(138, 'casaen@test', {});
    ins(150, 'demo@test', {});
    ins(200, 'a@test', {});
    ins(201, 'c@test', { status: 'active', mp: 'mp-pre-test' });
    ins(202, 'd@test', { status: 'active', stripe: 'sub_test_123' });
    ins(203, 'guest@test', { guest: 1 });
    db.prepare("INSERT INTO profiles (user_id, business_name, ig_username, ig_connected) VALUES (200, 'Negocio A', 'negocioa', 1)").run();
    db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (200, '999000', 'tok-a')").run();
    db.prepare("INSERT INTO posts (user_id, image_path, caption, status) VALUES (200, '/media/borrado-a.jpg', 'post de A', 'draft')").run();
    db.prepare("INSERT INTO assets (user_id, file_path) VALUES (200, '/media/borrado-a2.png')").run();
    db.prepare("INSERT INTO chat_messages (user_id, role, text) VALUES (200, 'user', 'hola')").run();
    db.prepare("INSERT INTO events (user_id, name, props) VALUES (200, 'payment_ok', '{\\"plan\\":\\"posty\\",\\"provider\\":\\"stripe\\"}')").run();
    db.prepare("INSERT INTO events (user_id, name, props) VALUES (200, 'page_view', '{}')").run();
    console.log('seed ok');
  `;
  fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'media', 'borrado-a.jpg'), 'fake-jpg');
  fs.writeFileSync(path.join(dataDir, 'media', 'borrado-a2.png'), 'fake-png');
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

async function boot(dataDir) {
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  const child = spawn(process.execPath, ['server.js'], { cwd: TREE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${PORT}`;
  let up = false;
  for (let i = 0; i < 180 && !up; i++) {
    try { const r = await fetch(base + '/api/version'); up = r.ok; } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  assert(up, 'el servidor no levantó:\n' + log.slice(-1500));
  return { child, base };
}

async function login(base, email) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'clave-prueba-1' }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const H = (cookie) => ({ headers: { Cookie: cookie, 'Content-Type': 'application/json' } });
async function del(base, cookie, body) {
  const r = await fetch(base + '/api/account/delete', { method: 'POST', ...H(cookie), body: JSON.stringify(body || {}) });
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, j };
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-borrado-'));
  seed(dataDir);
  const { child, base } = await boot(dataDir);
  try {
    // --- Estáticos del cliente y de la política ---
    const chunk = fs.readFileSync(path.join(TREE, 'public', 'chunk-ajustes.js'), 'utf8');
    const privEs = fs.readFileSync(path.join(TREE, 'public', 'privacidad.html'), 'utf8');
    const privEn = fs.readFileSync(path.join(TREE, 'public', 'privacy.html'), 'utf8');
    if (!CONTROL) {
      ok('cliente: el chunk de Ajustes trae el botón (btnDelAcc)', chunk.includes('btnDelAcc'));
      ok('cliente: textos ES+EN del botón', chunk.includes('Eliminar mi cuenta') && chunk.includes('Delete my account'));
      ok('cliente: el flujo llama a /api/account/delete', chunk.includes('/api/account/delete'));
      ok('cliente: confirmación por palabra (ELIMINAR/DELETE)', chunk.includes('ELIMINAR') && chunk.includes('DELETE'));
      ok('privacidad ES: OpenAI y Google Gemini procesadores', privEs.includes('OpenAI') && privEs.includes('Google Gemini'));
      ok('privacidad EN: OpenAI y Google Gemini procesadores', privEn.includes('OpenAI') && privEn.includes('Google Gemini'));
      ok('privacidad ES+EN: la sección de borrado nombra la vía in-app', privEs.includes('Eliminar mi cuenta') && privEn.includes('Delete my account'));
      const ver = await (await fetch(base + '/api/version')).json();
      ok('version: BUILD 20261105-v1502', ver.build === '20261105-v1502', ver.build);
    } else {
      ok('CONTROL base: el chunk NO trae el botón', !chunk.includes('btnDelAcc'));
      ok('CONTROL base: la política NO nombra a OpenAI', !privEs.includes('OpenAI'));
    }

    // --- Sin sesión ---
    const anon = await del(base, '', { confirm: true });
    if (!CONTROL) ok('sin sesión: 401', anon.status === 401, anon.status);
    else ok('CONTROL base: sin sesión también 404 (no hay ruta)', anon.status === 404, anon.status);

    // --- Cuenta común (200) ---
    const la = await login(base, 'a@test');
    ok('login A: 200 con cookie', la.status === 200 && !!la.cookie, la.status);
    const sinConfirm = await del(base, la.cookie, {});
    if (!CONTROL) ok('sin confirm: 400', sinConfirm.status === 400, sinConfirm.status);
    const delA = await del(base, la.cookie, { confirm: true });
    if (!CONTROL) {
      ok('borrado A: 200 ok', delA.status === 200 && delA.j.ok === true, delA);
      const me = await (await fetch(base + '/api/auth/me', H(la.cookie))).json();
      ok('tras el borrado: la sesión murió (me.user null)', !me.user, me);
      const relog = await login(base, 'a@test');
      ok('tras el borrado: el login da 401 (la cuenta no existe)', relog.status === 401, relog.status);
    } else {
      ok('CONTROL base: el endpoint no existe (404)', delA.status === 404, delA.status);
    }

    if (!CONTROL) {
      // --- Protegidas: 12, 138, 150 ---
      for (const [email, id] of [['casa@test', 12], ['casaen@test', 138], ['demo@test', 150]]) {
        const l = await login(base, email);
        const r = await del(base, l.cookie, { confirm: true });
        ok(`protegida ${id}: 403 code=protected`, r.status === 403 && r.j.code === 'protected', r);
        const me = await (await fetch(base + '/api/auth/me', H(l.cookie))).json();
        ok(`protegida ${id}: la cuenta sigue viva`, !!(me.user && me.user.id === id), me.user && me.user.id);
      }
      // --- Invitado ---
      const lg = await login(base, 'guest@test');
      if (lg.status === 200) {
        const rg = await del(base, lg.cookie, { confirm: true });
        ok('invitado: 403 code=guest', rg.status === 403 && rg.j.code === 'guest', rg);
      } else {
        ok('invitado: 403 code=guest', false, 'no se pudo iniciar sesión de invitado: ' + lg.status);
      }
      // --- Suscripción activa sin procesador configurado ---
      for (const email of ['c@test', 'd@test']) {
        const l = await login(base, email);
        const r = await del(base, l.cookie, { confirm: true });
        ok(`activa ${email}: borrado 200 (procesador no configurado)`, r.status === 200 && r.j.ok === true, r);
      }
    }
  } finally {
    try { child.kill('SIGTERM'); } catch {}
    await new Promise((r) => setTimeout(r, 800));
  }

  if (!CONTROL) {
    // --- Cascada en la DB (servidor detenido) ---
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(dataDir, 'posta.db'), { readOnly: true });
    const n = (sql, ...a) => { const r = db.prepare(sql).get(...a); return r ? Number(r.n) : 0; };
    ok('db: users 200 fuera', n('SELECT COUNT(*) AS n FROM users WHERE id = 200') === 0);
    ok('db: users 201/202 fuera', n('SELECT COUNT(*) AS n FROM users WHERE id IN (201, 202)') === 0);
    ok('db: protegidas 12/138/150 intactas', n('SELECT COUNT(*) AS n FROM users WHERE id IN (12, 138, 150)') === 3);
    ok('db: posts de A fuera', n('SELECT COUNT(*) AS n FROM posts WHERE user_id = 200') === 0);
    ok('db: assets de A fuera', n('SELECT COUNT(*) AS n FROM assets WHERE user_id = 200') === 0);
    ok('db: settings de A fuera', n('SELECT COUNT(*) AS n FROM settings WHERE user_id = 200') === 0);
    ok('db: chat de A fuera', n('SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = 200') === 0);
    ok('db: payment_ok de A anonimizado (user_id NULL)', n("SELECT COUNT(*) AS n FROM events WHERE name = 'payment_ok' AND user_id IS NULL") === 1);
    ok('db: el resto de eventos de A fuera', n("SELECT COUNT(*) AS n FROM events WHERE user_id = 200") === 0);
    ok('db: registro anónimo en deletion_requests (3 borrados)', n("SELECT COUNT(*) AS n FROM deletion_requests WHERE status = 'done' AND meta_user_id = ''") === 3);
    ok('db: sesiones de A fuera', n("SELECT COUNT(*) AS n FROM sessions WHERE sess LIKE '%\"userId\":200%'") === 0);
    db.close();
    ok('disco: la foto de A fuera', !fs.existsSync(path.join(dataDir, 'media', 'borrado-a.jpg')));
    ok('disco: el asset de A fuera', !fs.existsSync(path.join(dataDir, 'media', 'borrado-a2.png')));
  }

  console.log(`\n${CONTROL ? 'CONTROL ' : ''}BORRADO-DE-CUENTA: ${passed} ✓ · ${failed} ✗`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
