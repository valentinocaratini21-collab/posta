#!/usr/bin/env node
/* LOTE CONSERJE-SOLO-ARRANCADAS (v1425 · paquete ARMA TODO, lote 8)
   La regla literal del dueño (29/11 04:10): al conserje aparece
   automáticamente la prueba ARRANCADA o el pago. El pase deja de
   listar las prueba_pendiente (trial_started_at = 0) hasta que el
   reloj arranca — y aparecen solas, porque el roster es vivo. El
   filtro vive en la capa del pase: la consola clásica conserva su
   fila de espera y su conteo, y el detalle por cuenta sigue
   alcanzable.
   §A estáticos · §B boot real contra las rutas del conserje. */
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
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CV = fs.readFileSync(path.join(ROOT, 'conserje-vista.js'), 'utf8');

console.log('\n— A. Estáticos: sellos y la capa del filtro —');
ok(SRV.includes("const BUILD_ID = '20261105-v1425'"), 'A1 · BUILD de server.js en v1425');
ok(APP.includes("const PZ_BUILD = '20261105-v1425'"), 'A2 · PZ_BUILD de app.js en v1425 (paridad)');
ok(IDX.includes('app.js?v=1008'), 'A3 · index ES sirve app.js?v=1008');
{
  const filtro = ".filter((f) => f.clase !== 'prueba_pendiente')";
  ok((CV.split(filtro).length - 1) === 1, 'A4 · el filtro existe UNA sola vez (solo en el pase)', String(CV.split(filtro).length - 1));
  const iPase = CV.indexOf('function pase(db, opts, nowMs)');
  const iFiltro = CV.indexOf(filtro);
  const iVista = CV.indexOf('function vista(db, opts)');
  ok(iPase > -1 && iFiltro > iPase && (iVista === -1 || iFiltro < iVista || iVista < iPase), 'A5 · el filtro está dentro de pase(), no en vista()');
  const iU = CV.indexOf('function usuariosAtendidos');
  const segU = CV.slice(iU, iU + 1600);
  ok(!segU.includes('prueba_pendiente'), 'A6 · la fuente compartida (usuariosAtendidos) NO filtra: la clásica conserva la espera');
  ok(CV.includes('CONSERJE-SOLO-ARRANCADAS'), 'A7 · el comentario del lote marca la capa y la regla');
}

(async () => {
  console.log('\n— B. Boot real: el pase y la clásica contra la base viva —');
  const NM = '/home/hatch/workspace/posta/node_modules';
  const PORT = 35791;
  const BASE = `http://127.0.0.1:${PORT}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-solo-arrancadas-'));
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
    ok(ver.build === '20261105-v1425', 'B1 · /api/version sirve v1425', JSON.stringify(ver));
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    const ahora = Date.now();
    function cuenta(email, planStatus, startedAt, endsAt) {
      db.prepare("INSERT INTO users (email, password_hash, plan_status, trial_started_at, trial_ends_at) VALUES (?, 'x', ?, ?, ?)").run(email, planStatus, startedAt, endsAt);
      const id = db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
      db.prepare("INSERT INTO profiles (user_id, business_name, ig_username, ig_connected) VALUES (?, ?, ?, 1)").run(id, 'Negocio ' + email.split('@')[0], email.split('@')[0]);
      return id;
    }
    const uPend = cuenta('pendiente@test.local', 'trial', 0, ahora + 3 * 86400e3);
    // La clase pendiente exige la semana armada de verdad (posteos ya
    // cargados): sin semana, la cuenta ni siquiera es pendiente.
    db.prepare("INSERT INTO posts (user_id, caption, status, media_type, image_path, scheduled_at) VALUES (?, 'Su primer posteo', 'scheduled', 'image', '/media/x.jpg', datetime('now', '+1 day'))").run(uPend);
    const uCorr = cuenta('corriendo@test.local', 'trial', ahora - 86400e3, ahora + 2 * 86400e3);
    const uPago = cuenta('pago@test.local', 'active', 0, 0);
    db.close();
    async function adm(p) {
      const r = await fetch(`${BASE}${p}${p.includes('?') ? '&' : '?'}token=suite-token`);
      return r.json();
    }
    const pase1 = await adm('/api/admin/conserje/vista/pase');
    const ids1 = ((pase1 && pase1.cuentas) || []).map((c) => Number(c.user_id));
    ok(ids1.includes(uCorr), 'B2 · el pase lista la prueba ARRANCADA', JSON.stringify(ids1));
    ok(ids1.includes(uPago), 'B3 · el pase lista la cuenta paga');
    ok(!ids1.includes(uPend), 'B4 · el pase NO lista la prueba pendiente (reloj sin arrancar)');
    ok(Number(pase1.total) === ids1.length, 'B5 · el total del pase es el de su lista (sin la pendiente)', String(pase1.total));
    const clases = ((pase1 && pase1.cuentas) || []).map((c) => c.clase);
    ok(!clases.includes('prueba_pendiente'), 'B6 · ninguna fila del pase es prueba_pendiente', clases.join(','));
    const vista = await adm('/api/admin/conserje/vista');
    const idsV = ((vista && vista.clientes) || []).map((c) => Number(c.user_id));
    ok(idsV.includes(uPend), 'B7 · la consola clásica CONSERVA la pendiente (su fila de espera)');
    ok(vista && vista.hoy && Number(vista.hoy.pruebas_esperando) === 1, 'B8 · la clásica sigue contando 1 esperando', JSON.stringify(vista && vista.hoy && vista.hoy.pruebas_esperando));
    const detalle = await adm(`/api/admin/conserje/vista/pase-cliente?user_id=${uPend}`);
    ok(detalle && detalle.ok === true, 'B9 · el detalle de la pendiente sigue alcanzable desde la clásica', JSON.stringify(detalle).slice(0, 120));
    // El reloj arranca: la cuenta aparece SOLA en el pase siguiente.
    const db2 = new DatabaseSync(path.join(tmpDir, 'posta.db'));
    db2.prepare('UPDATE users SET trial_started_at = ? WHERE id = ?').run(ahora - 3600e3, uPend);
    db2.close();
    const pase2 = await adm('/api/admin/conserje/vista/pase');
    const ids2 = ((pase2 && pase2.cuentas) || []).map((c) => Number(c.user_id));
    ok(ids2.includes(uPend), 'B10 · al arrancar el reloj, la cuenta aparece sola en el pase (roster vivo)');
    const filaNueva = ((pase2 && pase2.cuentas) || []).find((c) => Number(c.user_id) === uPend);
    ok(filaNueva && filaNueva.clase === 'prueba_corriendo', 'B11 · y entra con su clase viva: prueba corriendo', filaNueva && filaNueva.clase);
  } catch (e) {
    ok(false, 'boot sin excepción', e.message);
  } finally {
    await kill();
  }
  console.log(`\n== CONSERJE-SOLO-ARRANCADAS: ${pass} ok · ${fail} mal ==`);
  process.exit(fail ? 1 : 0);
})();
