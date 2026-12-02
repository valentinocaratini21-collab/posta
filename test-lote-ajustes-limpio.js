/* test-lote-ajustes-limpio.js — LOTE AJUSTES-LIMPIO (2026-12-02)
 *
 * Orden del dueño (12:53, con captura de su pantalla de avisos): «Tenemos
 * que sacar de ajustes todo lo que no va en el producto al final. Por
 * ejemplo, todo esto que te estoy mostrando acá. La carta de WhatsApp y
 * todo eso. Revisá todos los ajustes y sacá todo lo que no va en el
 * producto.»
 *
 * La vara: en Ajustes solo quedan controles de cosas reales, vivas y del
 * producto final. Este lote saca de la SUPERFICIE (chunk-ajustes.js):
 *  1. «Tu carta por WhatsApp» entera (título, texto, campo de número,
 *     botón, estado y el hint que admite «WhatsApp todavía no está
 *     encendido del lado de Posty»): el módulo server/whatsapp.js está
 *     gateado por env (WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID) y
 *     wa_available llega false — la captura del dueño lo prueba: el hint
 *     de la puerta se le mostró a SU cuenta. La maquinaria de backend NO
 *     se toca: queda dormida (notify-prefs sigue devolviendo los campos
 *     wa_*; esta suite lo afirma).
 *  2. El bloque «Instagram Embed URL» de Configuración avanzada + su
 *     botón «Guardar» (btnSaveSettings, que SOLO guardaba ese campo):
 *     herramienta de operador legada — buildIgAuth usa primero el env
 *     global (META_IG_EMBED_URL || IG_EMBED_URL) y el valor por usuario
 *     quedó neutralizado desde v343 («una ig_embed_url vieja dejaba a
 *     TODOS sin poder conectar»). El endpoint compartido PUT
 *     /api/settings no se toca.
 *  3. La fila «TikTok semanal» (ttSemanalRow + su toggle ttSemanalToggle
 *     + los dos call sites en ttZoneLoad) — INCORPORACIÓN DEL VEREDICTO
 *     DEL DUEÑO (2026-12-02 14:55, «Dale, con tus recomendaciones»): el
 *     opt-in se guardaba (POST /api/tiktok/optin) pero el autoposteo está
 *     gateado por la auditoría de TikTok (TIKTOK_AUDITED) no constatada:
 *     su texto era una promesa, la misma familia que la carta de
 *     WhatsApp. Solo sale la FILA: la zona de conexión de TikTok
 *     (conectar/desconectar, ttZoneLoad) QUEDA, y el endpoint de opt-in
 *     queda dormido en el backend (esta suite lo afirma en boot).
 * Los otros dos dudosos, por el mismo veredicto, QUEDAN y esta suite los
 * controla PRESENTES: el aviso antes de publicar (btnPreNotifyToggle —
 * es aviso, no permiso; su maquinaria upcoming-notice.js está viva) y el
 * sello de bio (pzFillBioSeal, mecanismo de visibilidad vivo).
 * Las filas «Tu marca» y «Tu página» de Avanzado QUEDAN (son la única
 * puerta dentro de la app a esas dos secciones vivas).
 *
 * REHECHO SOBRE v1500: la construcción original (base v1492) quedó vieja
 * — entre medio aterrizaron ESPEJO (paridad de idioma en el chunk
 * entero: los bloques removidos ya eran bilingües), DESCONEXION-CRUZADA
 * (botón Desconectar de Ads en el chunk) y PUSH-REGISTRO-VIVO (estado de
 * push desde el servidor). El release actual aplica las TRES remociones
 * sobre el árbol v1500 verificado blob a blob (4bc7be23) sin tocar
 * ninguna de esas piezas (controles de presencia en esta suite).
 * Provisorio v1501 / app.js?v=1071; el número final lo fija la
 * monotonicidad al aterrizar.
 *
 * Control: AJUSTES_LIMPIO_CONTROL=1 contra la base v1500 → las TRES
 * superficies removidas ESTÁN presentes (el defecto) y los sellos son
 * v1500/?v=1070.
 * Uso: node test-lote-ajustes-limpio.js  (puerto: AJLIMPIO_PORT, def. 35991)
 */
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

const CONTROL = process.env.AJUSTES_LIMPIO_CONTROL === '1';
const PORT = Number(process.env.AJLIMPIO_PORT || 35991);
const TREE = __dirname;
const MODS = path.join(os.homedir(), 'workspace', 'posta', 'node_modules');
const BUILD = CONTROL ? '20261105-v1500' : '20261105-v1501';
const APPV = CONTROL ? 'app.js?v=1070' : 'app.js?v=1071';

// Lo removido: textos e ids que NO pueden quedar en el chunk (ES+EN: tras
// ESPEJO los bloques eran bilingües; la fila TikTok nació bilingüe).
const REMOVIDOS = [
  'Tu carta por WhatsApp', 'Your letter on WhatsApp', 's_waNotify', 'btnWaNotifyToggle',
  'waNotifyStatus', 'waNotifyGateHint', 'WhatsApp todavía no está encendido',
  'Tu número de WhatsApp', 'Your WhatsApp number', 'con el botón para aprobar',
  's_igembed', 'btnSaveSettings', 'Instagram Embed URL',
  'dirección de embed que Meta genera', 'Only if you need to paste the embed address',
  'ttSemanalRow', 'ttSemanalToggle', 'btnTtSemanal', '/api/tiktok/optin',
  'TikTok semanal (opcional)', 'Weekly TikTok (optional)',
  'TikTok semanal todavía no está activo', 'Weekly TikTok is not live yet',
  'Activar TikTok semanal', 'Turn on weekly TikTok', 'Desactivar TikTok semanal',
];
// Lo que queda: controles vivos que el lote NO puede haber roto. Incluye
// los dos dudosos que el veredicto dejó (aviso previo + sello de bio), la
// zona de conexión de TikTok y las piezas de ESPEJO / DESCONEXION /
// PUSH-REGISTRO-VIVO que aterrizaron sobre el chunk desde la base vieja.
const QUEDAN = [
  'id="ajsec-notif"', 'id="ajsec-plan"', 'id="ajsec-auto"', 'id="ajsec-ritmo"',
  'id="ajsec-horario"', 'id="ajsec-conex"', 'id="ajsec-marca"', 'id="ajsec-pagina"',
  'id="ajsec-contacto"', 'id="ajsec-avanzado"',
  'btnPushEnable', 'btnPreNotifyToggle', 'preNotifyStatus', 'btnLetterToggle', 'btnFailToggle',
  'Tu carta del domingo', 'Your Sunday letter', 'Si un posteo no pudo salir',
  'Aviso antes de publicar', 'Heads-up before posting',
  'btnDelAcc', 'Eliminar mi cuenta', 'data-ajnav="marca"', 'data-ajnav="pagina"',
  'pzFillBioSeal', 'btnSaveBrand', 'btnSavePage', 'btnContactoEnviar',
  'rsLangBtn', 'btnLogoutAj', 'gzAjustesBox',
  'ttZoneLoad', 'btnTtConn', 'btnTtDisc', 'Conectar TikTok',
  'btnAdsDisc', 'has_native_push_sub', 'ajPushNativeOn',
];
// Funciones top-level del chunk tras la remoción: el lote quita SOLO las
// dos de la fila TikTok (ttSemanalRow/ttSemanalToggle); ninguna otra.
const FUNCIONES_CHUNK = [
  'ajustesView', 'ttZoneLoad', 'ggZoneLoad',
  'tnZoneLoad', 'adsZoneLoad', 'pzAdsGuiaToggle', 'gustosZoneLoad', 'styleGalleryLoad',
  'ajPushNativeOn', 'ajNav', 'ajFoldAbrir', 'ajFoldInit', 'pzDelAccEn', 'pzDelAccAbrir',
  'pzDelAccEjecutar', 'pzDelAccListo', 'bindSettings', 'pzFillBioSeal',
];

function seed(dataDir) {
  const body = `
    const bcrypt = require(${JSON.stringify(path.join(MODS, 'bcryptjs'))});
    const mod = require(${JSON.stringify(path.join(TREE, 'db.js'))});
    const db = mod.db || mod;
    try { db.exec("ALTER TABLE users ADD COLUMN is_guest INTEGER DEFAULT 0"); } catch (e) {}
    const hash = bcrypt.hashSync('clave-prueba-1', 10);
    db.prepare("INSERT INTO users (id, email, password_hash, plan, plan_status, lang, email_verified, is_guest) VALUES (200, 'a@test', ?, 'posty', 'trial', 'es', 1, 0)").run(hash);
    db.prepare("INSERT INTO profiles (user_id, business_name, ig_username, ig_connected) VALUES (200, 'Negocio A', 'negocioa', 1)").run();
    db.prepare("INSERT INTO settings (user_id, ig_user_id, ig_access_token) VALUES (200, '999000', 'tok-a')").run();
    console.log('seed ok');
  `;
  fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
  execFileSync(process.execPath, ['-e', body], { cwd: TREE, env: { ...process.env, DATA_DIR: dataDir, NODE_PATH: MODS }, stdio: 'pipe' });
}

async function boot(dataDir) {
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin', SESSION_SECRET: 'test-secret', NODE_PATH: MODS };
  delete env.STRIPE_SECRET_KEY; delete env.MP_ACCESS_TOKEN; delete env.MERCADOPAGO_ACCESS_TOKEN;
  delete env.WHATSAPP_TOKEN; delete env.WHATSAPP_PHONE_NUMBER_ID;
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

(async () => {
  // ---------- A · Estática sobre los archivos del árbol ----------
  const chunk = fs.readFileSync(path.join(TREE, 'public', 'chunk-ajustes.js'), 'utf8');
  const srvJs = fs.readFileSync(path.join(TREE, 'server.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(TREE, 'public', 'app.js'), 'utf8');
  const idxEs = fs.readFileSync(path.join(TREE, 'public', 'index.html'), 'utf8');

  if (CONTROL) {
    for (const t of ['Tu carta por WhatsApp', 's_waNotify', 'btnWaNotifyToggle', 'waNotifyGateHint',
                     's_igembed', 'btnSaveSettings', 'Instagram Embed URL',
                     'ttSemanalRow', 'ttSemanalToggle', 'btnTtSemanal', 'TikTok semanal (opcional)', 'Weekly TikTok (optional)'])
      ok('CONTROL base: la superficie removida ESTÁ presente — ' + t, chunk.includes(t));
  } else {
    for (const t of REMOVIDOS) ok('release: sin rastro en el chunk — ' + t, !chunk.includes(t));
    for (const t of QUEDAN) ok('release: lo que queda sigue en el chunk — ' + t, chunk.includes(t));
    for (const f of FUNCIONES_CHUNK)
      ok('release: función del chunk definida — ' + f, new RegExp('(?:async\\s+)?function\\s+' + f + '\\s*\\(').test(chunk) || chunk.includes('function ' + f + '('));
    ok('release: el binding de WhatsApp salió entero (sin wa_opted_in en el chunk)', !chunk.includes('wa_opted_in'));
    // El corte de WhatsApp NO puede llevarse el cableado de la carta y el
    // fallo, que en el árbol vive entre los textos WA y su bloque:
    // sin estas líneas, paintSum y los onclick quedan colgados.
    for (const w of ['let letterOn = !!r.notify_letter', "const btnL = $('#btnLetterToggle'), btnF = $('#btnFailToggle')",
                     'paintT(btnL', 'paintT(btnF', 'btnL.onclick', 'btnF.onclick', 'const paintSum'])
      ok('release: cableado carta/fallo intacto tras el corte WA — ' + w.slice(0, 44), chunk.includes(w));
    ok('release: el binding del embed salió entero (sin ig_embed_url en el chunk)', !chunk.includes('ig_embed_url'));
    ok('release: la marca-borde «// TikTok semanal» queda como constancia (borde de extracción de las vecinas)', chunk.includes('// TikTok semanal'));
  }
  ok('sellos: BUILD_ID ' + BUILD + ' en server.js', srvJs.includes("const BUILD_ID = '" + BUILD + "';"));
  ok('sellos: PZ_BUILD ' + BUILD + ' en app.js (paridad)', appJs.includes("const PZ_BUILD = '" + BUILD + "';"));
  ok('sellos: ' + APPV + ' en el index ES', idxEs.includes(APPV));
  ok('backend dormido intacto: notify-prefs sigue exponiendo wa_available', srvJs.includes('wa_available'));
  ok('backend dormido intacto: buildIgAuth conserva su precedencia env → settings', srvJs.includes('process.env.META_IG_EMBED_URL'));
  ok('backend intacto: PUT /api/settings sigue existiendo', srvJs.includes("'/api/settings'") || srvJs.includes('"/api/settings"'));
  ok('backend dormido intacto: POST /api/tiktok/optin sigue existiendo', srvJs.includes("'/api/tiktok/optin'"));
  for (const f of ['public/chunk-ajustes.js', 'public/app.js', 'server.js']) {
    let chk = true;
    try { execFileSync(process.execPath, ['--check', path.join(TREE, f)], { stdio: 'pipe' }); } catch (e) { chk = false; }
    ok('node --check ' + f, chk);
  }

  // ---------- B · Boot real: lo servido y las filas vivas ----------
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-ajlimpio-'));
  seed(dataDir);
  const { child, base } = await boot(dataDir);
  try {
    const ver = await (await fetch(base + '/api/version')).json();
    ok('boot: /api/version = ' + BUILD, ver.build === BUILD, ver.build);

    const served = await (await fetch(base + '/chunk-ajustes.js')).text();
    if (CONTROL) {
      ok('boot control: el chunk SERVIDO trae la carta por WhatsApp (el defecto)', served.includes('Tu carta por WhatsApp'));
      ok('boot control: el chunk SERVIDO trae la fila TikTok semanal (el defecto)', served.includes('btnTtSemanal') && served.includes('TikTok semanal (opcional)'));
    } else {
      for (const t of ['Tu carta por WhatsApp', 's_waNotify', 's_igembed', 'btnSaveSettings', 'btnTtSemanal', 'ttSemanalRow', 'TikTok semanal (opcional)', 'Weekly TikTok (optional)'])
        ok('boot: el chunk SERVIDO no trae — ' + t, !served.includes(t));
      ok('boot: el chunk SERVIDO conserva la carta del domingo', served.includes('Tu carta del domingo'));
      ok('boot: el chunk SERVIDO conserva Eliminar mi cuenta', served.includes('btnDelAcc'));
      ok('boot: el chunk SERVIDO conserva el aviso antes de publicar (QUEDA por veredicto)', served.includes('btnPreNotifyToggle'));
      ok('boot: el chunk SERVIDO conserva el sello de bio (QUEDA por veredicto)', served.includes('pzFillBioSeal'));
      ok('boot: el chunk SERVIDO conserva la zona de conexión TikTok', served.includes('ttZoneLoad'));
    }

    const lr = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@test', password: 'clave-prueba-1' }) });
    const cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
    ok('boot: login de la cuenta semilla', lr.status === 200 && !!cookie, lr.status);
    const H = { headers: { Cookie: cookie, 'Content-Type': 'application/json' } };

    const np = await (await fetch(base + '/api/settings/notify-prefs', H)).json();
    ok('vivo: GET notify-prefs responde con los toggles de avisos', np && np.ok === true && typeof np.notify_letter === 'boolean' && typeof np.notify_failed === 'boolean');
    ok('dormido: notify-prefs sigue devolviendo wa_available (backend intacto)', np && typeof np.wa_available === 'boolean');
    const np2 = await (await fetch(base + '/api/settings/notify-prefs', { method: 'POST', ...H, body: JSON.stringify({ notify_letter: false }) })).json();
    ok('vivo: el toggle de la carta del domingo guarda (POST notify-prefs)', np2 && np2.ok === true && np2.notify_letter === false);
    const ap = await (await fetch(base + '/api/autopilot', H)).json();
    ok('vivo: GET /api/autopilot responde con pre_notify (la maquinaria del aviso que QUEDA sigue)', ap && typeof ap.pre_notify === 'boolean');
    const st = await (await fetch(base + '/api/settings', { method: 'PUT', ...H, body: JSON.stringify({ ig_embed_url: 'https://www.instagram.com/oauth/authorize?client_id=x' }) }));
    ok('dormido: PUT /api/settings sigue aceptando ig_embed_url (solo salió la superficie)', st.status === 200, st.status);
    const tk = await fetch(base + '/api/tiktok/optin', { method: 'POST', ...H, body: JSON.stringify({ opt_in: true }) });
    const tkj = await tk.json().catch(() => null);
    ok('dormido: POST /api/tiktok/optin sigue respondiendo (solo salió la fila)', tk.status === 200 && tkj && tkj.ok === true, tk.status);
    const idx = await (await fetch(base + '/')).text();
    ok('boot: el index servido referencia ' + APPV, idx.includes(APPV));
  } finally {
    try { child.kill('SIGTERM'); } catch (e) {}
  }

  console.log(`\nAJUSTES-LIMPIO: ${passed} ok · ${failed} mal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
