#!/usr/bin/env node
/* LOTE RIEL-POR-PAIS-DEL-NEGOCIO — el riel de cobro y el precio
   mostrado del plan único salen del país DEL NEGOCIO, no del aparato
   (dueño 29/11): el país vive persistido en users.business_country,
   nace de lo que el dueño ya declaró en la prueba (el `country` del
   formulario viaja en el payload y en el trial_profile) o de una
   inferencia conservadora única desde su fundamento. Con país
   persistido, el servidor lo impone en subscribe y en stripe/checkout
   (el cliente ya no puede desviar el riel) y /api/auth/me lo expone;
   el cliente antepone ese país en pzPagarPais/pzPaisGuardado y en el
   único de Mi plan. Sin país persistido, todo sigue como siempre. */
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
const DBJ = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CHUNK = fs.readFileSync(path.join(ROOT, 'public', 'chunk-ajustes.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

console.log('\n— A. Estructura —');
ok(DBJ.includes("ALTER TABLE users ADD COLUMN business_country TEXT DEFAULT ''"), 'A1 · la columna business_country nace con el patrón ALTER try/catch de db.js');
ok(SRV.includes('function businessCountryDe(') && SRV.includes('function persistBusinessCountry('), 'A2 · el servidor lee y persiste el país del negocio con helpers propios');
ok(SRV.includes('business_country: businessCountryDe(user.id)'), 'A3 · /api/auth/me expone business_country');
ok(SRV.includes('const bizCountrySub =') && SRV.includes('const countryRail = bizCountrySub || country;'), 'A4 · subscribe: el país del negocio gana sobre el country del cliente');
ok(SRV.includes('const bizCountryStripe =') && SRV.includes("rail: 'mp'"), 'A5 · stripe/checkout: la cuenta AR recibe el rechazo coherente del riel (rail mp)');
ok((SRV.match(/country: effCountry, \/\/ \(LOTE RIEL-POR-PAIS-DEL-NEGOCIO\)/g) || []).length === 4, 'A6 · los cuatro payloads de la prueba (sync/stream, principal y a-mano) viajan con el país declarado');
ok(SRV.includes('country: (lang ===') && SRV.includes('puertaSinGastoSemana'), 'A7 · la cáscara sin gasto también siembra el país en su payload');
ok(SRV.includes('if (tp.country) persistBusinessCountry(userId, tp.country);'), 'A8 · applyTrialProfile persiste el país del trial_profile');
ok(SRV.includes('if (out && out.country) persistBusinessCountry(userId, out.country);'), 'A9 · seedFromTrialDigest persiste el país del payload al registrar');
ok(SRV.includes('function pzInferirPaisNegocio(') && SRV.includes('business_country IS NULL'), 'A10 · la inferencia conservadora corre una vez al boot y solo rellena vacíos');
ok(APP.includes('function pzPaisNegocio()') && APP.includes('const nb = pzPaisNegocio();'), 'A11 · el cliente conoce el país del negocio desde ME');
ok(APP.includes("function pzPaisGuardado() {\n  const nb = pzPaisNegocio();"), 'A12 · pzPaisGuardado antepone el país del negocio');
ok(APP.includes("function pzPagarPais() {\n  // (LOTE RIEL-POR-PAIS-DEL-NEGOCIO)"), 'A13 · pzPagarPais antepone el país del negocio');
ok(CHUNK.includes("if (!pzDl.agente && typeof pzPaisNegocio === 'function')"), 'A14 · Mi plan fuerza el país del negocio solo en el plan único (otros poderes intactos)');
ok(SRV.includes("const BUILD_ID = '20261105-v1410';"), 'A15 · BUILD_ID v1410');
ok(APP.includes("const PZ_BUILD = '20261105-v1410';"), 'A16 · PZ_BUILD v1410 (paridad)');
ok(IDX.includes('/app.js?v=994'), 'A17 · el index ES pide app.js?v=994');

console.log('\n— B. Cliente (pzPagarPais / pzPaisGuardado con ME simulado) —');
function extraer(fnName) {
  const i = APP.indexOf('function ' + fnName + '(');
  if (i < 0) throw new Error('no está ' + fnName);
  let depth = 0, j = APP.indexOf('{', i);
  const start = j;
  for (; j < APP.length; j++) { if (APP[j] === '{') depth++; else if (APP[j] === '}') { depth--; if (!depth) break; } }
  return APP.slice(i, j + 1);
}
function clienteCon(me, guardado, lang) {
  const store = {};
  if (guardado) store['posta-pais'] = guardado;
  const ctx = {
    ME: me, PZ_PAISES: ['US', 'AR', 'BR', 'MX', 'CL', 'CO', 'PE', 'UY', 'GB', 'ES'],
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'America/New_York' }) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(extraer('pzPaisPorZona') + '\n' + extraer('pzPaisNegocio') + '\n' + extraer('pzPaisGuardado') + '\n' + extraer('pzPagarPais'), ctx);
  return ctx;
}
{
  const c1 = clienteCon({ business_country: 'AR', lang: 'es' }, 'US');
  ok(c1.pzPagarPais() === 'AR' && c1.pzPaisGuardado() === 'AR', 'B1 · negocio AR con el aparato en US: manda AR (pesos/MP)');
  const c2 = clienteCon({ business_country: 'US', lang: 'en' }, 'AR');
  ok(c2.pzPagarPais() === 'US' && c2.pzPaisGuardado() === 'US', 'B2 · negocio US con el selector en AR: manda US (USD/Stripe)');
  const c3 = clienteCon({ lang: 'es' }, 'AR');
  ok(c3.pzPagarPais() === 'AR' && c3.pzPaisGuardado() === 'AR', 'B3 · sin país del negocio: el respaldo de siempre (guardado AR)');
  const c4 = clienteCon({ lang: 'en' }, null);
  ok(c4.pzPagarPais() === 'US', 'B4 · sin país del negocio ni guardado: zona/idioma como siempre (US)');
  const c5 = clienteCon({ business_country: 'XX', lang: 'es' }, 'AR');
  ok(c5.pzPagarPais() === 'AR', 'B5 · un business_country inválido no rompe nada: cae al respaldo');
}

console.log('\n— C. Boot real (servidor manda + persistencia + inferencia) —');
const PORT = 35741;
const ADMIN_TOKEN = 'riel-test-token';
const BASE = `http://127.0.0.1:${PORT}`;
(async () => {
  const { DatabaseSync } = require('node:sqlite');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-riel-'));
  const dbPath = path.join(tmpDir, 'posta.db');
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: tmpDir, ADMIN_TOKEN, NODE_PATH: '/home/hatch/workspace/posta/node_modules' };
  delete env.MP_ACCESS_TOKEN; delete env.STRIPE_SECRET_KEY; delete env.STRIPE_KEY;
  let child = null;
  const boot = async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stderr.on('data', (d) => { log += d; });
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`${BASE}/api/version`); if (r.ok) return true; } catch (e) {} await new Promise(r => setTimeout(r, 500)); }
    console.log(log.slice(-400));
    return false;
  };
  const kill = async () => { if (!child) return; try { child.kill('SIGTERM'); } catch (e) {} await new Promise(r => setTimeout(r, 700)); try { child.kill('SIGKILL'); } catch (e) {} child = null; };
  async function req(method, p, body, cookie) {
    const r = await fetch(`${BASE}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch (e) {}
    return { status: r.status, json, setCookie: r.headers.get('set-cookie') || '' };
  }
  function sql(fn) { const db = new DatabaseSync(dbPath); const out = fn(db); db.close(); return out; }
  try {
    ok(await boot(), 'C0 · el servidor del lote levanta');
    async function nuevoUsuario(email) {
      const reg = await req('POST', '/api/auth/register', { email, password: 'secreta123' });
      const cab = String(reg.setCookie).split(';')[0];
      const uid = sql((db) => Number(db.prepare('SELECT id FROM users WHERE email = ?').get(email).id));
      return { cookie: cab, uid };
    }
    const uAR = await nuevoUsuario('riel-ar@test.local');
    const uUS = await nuevoUsuario('riel-us@test.local');
    const uNO = await nuevoUsuario('riel-no@test.local');
    sql((db) => {
      db.prepare("UPDATE users SET business_country = 'AR' WHERE id = ?").run(uAR.uid);
      db.prepare("UPDATE users SET business_country = 'US' WHERE id = ?").run(uUS.uid);
    });
    const meAR = await req('GET', '/api/auth/me', null, uAR.cookie);
    ok(meAR.json && meAR.json.user && meAR.json.user.business_country === 'AR', 'C1 · /api/auth/me expone el país del negocio AR (en user, que es lo que el cliente guarda como ME)');
    const meNO = await req('GET', '/api/auth/me', null, uNO.cookie);
    ok(meNO.json && meNO.json.user && meNO.json.user.business_country === '', 'C2 · sin país persistido, business_country viaja vacío');

    const RIEL_ERR = 'se paga con tarjeta en USD 199';
    const sub1 = await req('POST', '/api/billing/subscribe', { plan: 'posty', country: 'US', payer_email: 'pago@test.local' }, uAR.cookie);
    ok(sub1.status === 400 && !String(sub1.json && sub1.json.error || '').includes(RIEL_ERR) && String(sub1.json && sub1.json.error || '').includes('no configurados'), 'C3 · AR persistido + cliente manda US a subscribe → NO lo desvía a Stripe: entra al riel MP (frena solo por MP sin configurar en el test)', JSON.stringify(sub1.json));
    const sub2 = await req('POST', '/api/billing/subscribe', { plan: 'posty', country: 'AR', payer_email: 'pago@test.local' }, uUS.cookie);
    ok(sub2.status === 400 && String(sub2.json && sub2.json.error || '').includes(RIEL_ERR), 'C4 · US persistido + cliente manda AR a subscribe → rechazo coherente del riel equivocado');
    const sub3 = await req('POST', '/api/billing/subscribe', { plan: 'posty', country: 'US', payer_email: 'pago@test.local' }, uNO.cookie);
    ok(sub3.status === 400 && String(sub3.json && sub3.json.error || '').includes(RIEL_ERR), 'C5 · sin país persistido + US → comportamiento actual (rechazo del único por MP)');
    const sub4 = await req('POST', '/api/billing/subscribe', { plan: 'posty', country: 'AR', payer_email: 'pago@test.local' }, uNO.cookie);
    ok(sub4.status === 400 && String(sub4.json && sub4.json.error || '').includes('no configurados'), 'C6 · sin país persistido + AR → comportamiento actual (entra a MP)');

    const chk1 = await req('POST', '/api/billing/stripe/checkout', { plan: 'posty', country: 'US' }, uAR.cookie);
    ok(chk1.status === 400 && chk1.json && chk1.json.rail === 'mp' && chk1.json.country === 'AR', 'C7 · AR persistido + stripe/checkout → rechazo coherente: su riel es MP en pesos', JSON.stringify(chk1.json));
    const chk2 = await req('POST', '/api/billing/stripe/checkout', { plan: 'posty', country: 'AR' }, uUS.cookie);
    ok(chk2.status === 400 && String(chk2.json && chk2.json.error || '').includes('not configured'), 'C8 · US persistido + stripe/checkout con AR → no se bloquea: llega a Stripe (sin configurar en el test)');
    const chk3 = await req('POST', '/api/billing/stripe/checkout', { plan: 'posty', country: 'AR' }, uNO.cookie);
    ok(chk3.status === 400 && String(chk3.json && chk3.json.error || '').includes('not configured'), 'C9 · sin país persistido + stripe/checkout → comportamiento actual intacto');

    const plAR = await req('GET', '/api/billing/plans?unico=1&country=AR', null, uAR.cookie);
    ok(plAR.json && plAR.json.plans && plAR.json.plans[0] && plAR.json.plans[0].price === 324000 && plAR.json.plans[0].currency === 'ARS', 'C10 · el plan único AR se muestra en pesos ($324.000 ARS)');
    const plUS = await req('GET', '/api/billing/plans?unico=1&country=US', null, uUS.cookie);
    ok(plUS.json && plUS.json.plans && plUS.json.plans[0] && plUS.json.plans[0].price === 199 && plUS.json.plans[0].currency === 'USD', 'C11 · el plan único US se muestra en USD 199');

    // Persistencia desde el flujo que recibe el país: la prueba guarda
    // su payload en trial_cache con country; el registro lo siembra.
    sql((db) => {
      db.prepare('INSERT INTO trial_cache (ig, payload, created_at) VALUES (?, ?, ?)').run('rielcafe',
        JSON.stringify({ business: 'Café Riel', ig: 'rielcafe', category: 'cafeteria', country: 'AR', client_digest: { que_es: 'café de especialidad', ciudad: 'Buenos Aires, Argentina', onboarding: { donde: 'Palermo, Buenos Aires' } } }),
        Date.now());
    });
    const regT = await req('POST', '/api/auth/register', { email: 'riel-trial@test.local', password: 'secreta123', trial_ig: 'rielcafe' });
    ok(regT.status === 200 || regT.status === 201, 'C12 · el registro con prueba responde ok', String(regT.status));
    const paisT = sql((db) => { const r = db.prepare("SELECT business_country FROM users WHERE email = 'riel-trial@test.local'").get(); return r ? r.business_country : null; });
    ok(paisT === 'AR', 'C13 · el país declarado en la prueba quedó persistido como país del negocio', String(paisT));

    // Inferencia conservadora al boot: se siembran cuentas SIN país y
    // se reinicia el servidor; solo las señales sin ambigüedad llenan.
    const mkUser = (email) => sql((db) => Number(db.prepare("INSERT INTO users (email, password_hash, created_at) VALUES (?, 'x', datetime('now'))").run(email).lastInsertRowid));
    const sAR = mkUser('riel-sweep-ar@test.local');
    const sUS = mkUser('riel-sweep-us@test.local');
    const sAM = mkUser('riel-sweep-amb@test.local');
    const sCF = mkUser('riel-sweep-conf@test.local');
    sql((db) => {
      const ahoraTxt = new Date().toISOString().replace('T', ' ').slice(0, 19);
      db.prepare('INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (?, ?, ?)').run(sAR, JSON.stringify({ ubicacion: 'Núñez, Buenos Aires, Argentina' }), ahoraTxt);
      db.prepare('INSERT INTO client_digest (user_id, digest_json, updated_at) VALUES (?, ?, ?)').run(sUS, JSON.stringify({ ciudad: 'Brooklyn, New York' }), ahoraTxt);
      db.prepare('INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (?, ?, ?)').run(sAM, JSON.stringify({ ubicacion: 'Salto' }), ahoraTxt);
      db.prepare('INSERT INTO business_dna (user_id, dna_json, updated_at) VALUES (?, ?, ?)').run(sCF, JSON.stringify({ ubicacion: 'Buenos Aires, Argentina — y Miami' }), ahoraTxt);
    });
    await kill();
    ok(await boot(), 'C14 · el segundo boot levanta (corre el barrido)');
    const paisDe = (uid) => sql((db) => { const r = db.prepare('SELECT business_country FROM users WHERE id = ?').get(uid); return r ? r.business_country : null; });
    ok(paisDe(sAR) === 'AR', 'C15 · inferencia: «Buenos Aires, Argentina» en el ADN → AR');
    ok(paisDe(sUS) === 'US', 'C16 · inferencia: «Brooklyn, New York» en el digest → US');
    ok(paisDe(sAM) === '', 'C17 · inferencia: «Salto» a secas es ambiguo → NO se persiste nada');
    ok(paisDe(sCF) === '', 'C18 · inferencia: señales de dos países en conflicto → NO se persiste nada');
    ok(paisDe(uNO.uid) === '', 'C19 · la cuenta sin señales sigue sin país (respaldo del aparato)');
  } catch (e) {
    fail++; console.log('  MAL · excepción en la suite:', e && e.message);
  } finally {
    await kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(`\nTOTAL: ${pass} ok · ${fail} mal`);
  process.exit(fail ? 1 : 0);
})();
