#!/usr/bin/env node
// LOTE GET-DATA-DELETION v1476 — la URL de baja de datos declarada en las
// tiendas (https://postycommunitymanager.com/api/data-deletion) respondía
// 404 al GET: existían solo el POST (callback firmado de Meta) y el GET de
// estado. Este lote suma SOLO el GET con la página pública de baja.
// Se prueba el flujo HTTP real (boot con DATA_DIR propio, cero red externa):
//  · GET /api/data-deletion → 200 HTML en español con las dos vías reales
//    de baja (Meta con código de confirmación + email de la política de
//    privacidad) y el formulario de consulta de estado.
//  · POST /api/data-deletion intacto: sin signed_request → 400; firma
//    inválida → 400; firma válida → 200 {confirmation_code, url}.
//  · GET /api/data-deletion/status intacto: código real → 200 done;
//    código inexistente → 404.
//  · /api/version → BUILD 20261105-v1506.
// Control: GETDD_CONTROL=1 contra la base v1475 → el GET da 404 (el defecto)
// y el resto del flujo se comporta igual.
// Uso: node test-lote-get-data-deletion.js   (puerto: GETDD_PORT, def. 35991)
const assert = require('assert');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (name, cond, extra) => {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); }
};

const CONTROL = process.env.GETDD_CONTROL === '1';
const PORT = Number(process.env.GETDD_PORT || 35991);
const SECRET = 'test-meta-secret';

function signedRequest(userId, secret) {
  const payloadB64u = Buffer.from(JSON.stringify({ user_id: String(userId), algorithm: 'HMAC-SHA256', issued_at: 1700000000 }))
    .toString('base64url');
  const sigB64u = crypto.createHmac('sha256', secret).update(payloadB64u).digest('base64url');
  return sigB64u + '.' + payloadB64u;
}

async function boot() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-getdd-'));
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', META_APP_SECRET: SECRET };
  const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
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
  return { child, base, dataDir };
}

(async () => {
  const { child, base, dataDir } = await boot();
  try {
    const ver = await (await fetch(base + '/api/version')).json();
    if (!CONTROL) ok('version: BUILD 20261105-v1506', ver.build === '20261105-v1506', ver.build);

    // --- GET /api/data-deletion: la página pública ---
    const g = await fetch(base + '/api/data-deletion');
    const html = await g.text();
    if (CONTROL) {
      ok('CONTROL base: GET /api/data-deletion → 404 (el defecto)', g.status === 404, g.status);
    } else {
      ok('GET /api/data-deletion → 200', g.status === 200, g.status);
      ok('GET: content-type HTML', (g.headers.get('content-type') || '').includes('text/html'), g.headers.get('content-type'));
      ok('GET: página en español', html.includes('<html lang="es">'));
      ok('GET: título de baja de datos', html.includes('Eliminación de datos'));
      ok('GET: vía Meta con código de confirmación', html.includes('código de confirmación'));
      ok('GET: formulario de estado (ddForm/ddCode)', html.includes('id="ddForm"') && html.includes('id="ddCode"'));
      ok('GET: el formulario consulta el status existente', html.includes('/api/data-deletion/status?code='));
      ok('GET: vía email de la política (§4)', html.includes('hola@postycommunitymanager.com') && html.includes('Eliminar mis datos'));
      ok('GET: plazo de 30 días declarado', html.includes('plazo máximo de 30 días'));
    }

    // --- POST /api/data-deletion: comportamiento intacto ---
    const post = (body) => fetch(base + '/api/data-deletion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const p0 = await post('');
    ok('POST sin signed_request → 400', p0.status === 400, p0.status);
    const p1 = await post('signed_request=' + encodeURIComponent(signedRequest('999001', 'otro-secreto')));
    ok('POST firma inválida → 400', p1.status === 400, p1.status);
    const p2 = await post('signed_request=' + encodeURIComponent(signedRequest('999001', SECRET)));
    const j2 = await p2.json().catch(() => ({}));
    ok('POST firma válida → 200', p2.status === 200, p2.status);
    ok('POST devuelve confirmation_code', typeof j2.confirmation_code === 'string' && j2.confirmation_code.length >= 8, j2);
    ok('POST devuelve url de estado con el código', typeof j2.url === 'string' && j2.url.includes('/api/data-deletion/status?code=' + (j2.confirmation_code || '')), j2);

    // --- GET /api/data-deletion/status: comportamiento intacto ---
    const s1 = await fetch(base + '/api/data-deletion/status?code=' + encodeURIComponent(j2.confirmation_code || ''));
    const js1 = await s1.json().catch(() => ({}));
    ok('status del código real → 200 done', s1.status === 200 && js1.status === 'done' && js1.confirmation_code === j2.confirmation_code, js1);
    const s2 = await fetch(base + '/api/data-deletion/status?code=no-existe-este-codigo');
    ok('status código inexistente → 404', s2.status === 404, s2.status);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  console.log(`\nGET-DATA-DELETION${CONTROL ? ' (CONTROL)' : ''}: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
