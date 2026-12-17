/* chunk-ajustes.js — Lazy chunk de Posty.
 * Se carga bajo demanda vía loadChunk('ajustes') desde app.js (NO va con <script> en index.html:
 * cargarlo ahí anularía el ahorro del primer pantallazo).
 * Es un <script> clásico: comparte el scope global con app.js; las funciones declaradas
 * acá quedan disponibles como globales una vez cargado el chunk.
 * REGLA: no agregar top-level let/const/var con nombres que ya existan en app.js u otro chunk
 * (duplicar un let/const entre scripts clásicos es SyntaxError).
 * Versión del archivo: ?v=PLACEHOLDER — la reemplaza el coordinador al armar el zip.
 */


function ajustesView() {
  const p = PROFILE, s = SETTINGS;
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const ajEnTop = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  // (AJUSTES-CARPETAS) Ajustes es un menú estilo Instagram: una lista de
  // filas agrupadas por tema; cada fila abre su sección en su propia
  // pantalla (#ajDetail) con botón ‹ para volver. Los deep-links
  // (?plan, ?ig, ...) abren la pantalla destino en bindSettings (ajDeepSec
  // + ajFoldAbrir); ajustesView ya nace en esa pantalla si la URL la trae.
  const igMsg = q.get('ig') === 'ok' ? `<div class="okmsg">${pzIc('checkCircle', 15)} ${ajEnTop ? 'Instagram connected' : 'Instagram conectado'}: @${esc(p.ig_username)}</div>`
    : q.get('ig') === 'error' ? `<div class="err">${pzIc('reject', 15)} ${esc(q.get('msg') || (ajEnTop ? 'Connection error' : 'Error al conectar'))}</div>` : '';
  const ttMsg = q.get('tiktok') === 'ok' ? `<div class="okmsg">${pzIc('checkCircle', 15)} ${ajEnTop ? 'TikTok connected! You can now share your posts' : '¡TikTok conectado! Ya podés compartir tus posteos'}</div>`
    : q.get('tiktok') === 'error' ? `<div class="err">${pzIc('reject', 15)} ${esc(q.get('msg') || (ajEnTop ? 'Could not connect TikTok' : 'Error al conectar TikTok'))}</div>` : '';
  const ggMsg = q.get('google') === 'ok' ? `<div class="okmsg">${pzIc('checkCircle', 15)} ${ajEnTop ? 'Google connected! You can now reply to your reviews' : '¡Google conectado! Ya podés responder tus reseñas'}</div>`
    : q.get('google') === 'error' ? `<div class="err">${pzIc('reject', 15)} ${esc(q.get('msg') || (ajEnTop ? 'Could not connect Google' : 'Error al conectar Google'))}</div>` : '';
  const tnMsg = q.get('tn') === 'ok' ? `<div class="okmsg">${pzIc('checkCircle', 15)} ${ajEnTop ? 'Tiendanube connected! Posty now reads your catalog, stock and sales' : '¡Tiendanube conectada! Posty ya lee tu catálogo, tu stock y tus ventas'}</div>`
    : q.get('tn') === 'error' ? `<div class="err">${pzIc('reject', 15)} ${ajEnTop ? 'We could not connect your Tiendanube. Try again from Connections.' : 'No pudimos conectar tu Tiendanube. Probá de nuevo desde Conexiones.'}</div>` : '';
  const planMsg = IS_NATIVE ? '' : q.get('plan') === 'ok' ? `<div class="okmsg" id="planConfirmMsg">${pzIc('clock', 15)} ${ajEnTop ? 'Confirming your payment…' : 'Confirmando tu pago…'}</div>`
    : q.get('plan') === 'pending' ? `<div class="okmsg">${pzIc('clock', 15)} ${ajEnTop ? 'Your payment is being processed. We will let you know when it clears.' : 'Tu pago está en proceso. Te avisamos cuando se acredite.'}</div>`
    // (ARMA TODO ítem 1) plan=error: aviso AMABLE arriba, sin rojo ni ❌ — no
    // hubo cargo y el reintento vive en Mi plan (esta misma vista scrollea
    // hasta ahí). El parámetro se limpia en bindSettings tras el scroll.
    : q.get('plan') === 'error' ? `<div id="planErrorMsg" style="margin:0 0 12px;background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-size:13.5px;line-height:1.55">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? "The payment wasn't completed — no charge was made. Whenever you're ready, we can try again from My plan." : 'El pago no se completó — no se hizo ningún cargo. Cuando quieras, lo intentamos de nuevo desde Mi plan.'}</div>` : '';
  const tokenWarn = s.ig_token_warning ? `<div class="err" style="margin-bottom:18px">${pzIc('alert', 15)} ${ajEnTop ? '<b>Your Instagram connection needs attention:</b> we could not renew your token automatically. Reconnect your account below.' : '<b>Tu conexión con Instagram necesita atención:</b> no pudimos renovar tu token automáticamente. Reconectá tu cuenta abajo.'}</div>` : '';
  const bc = brandColors();
  // Resúmenes de estado en el título de cada sección (v257): texto chico a la
  // derecha del título. Todo con guardas: si el dato no está, no se muestra nada.
  let stIg = '', stPlan = '', stBrand = '', stPage = '';
  try { stIg = `<span class="ajsec-st">${p.ig_connected ? (p.ig_username ? (ajEnTop ? 'Connected' : 'Conectada') + ' · @' + esc(p.ig_username) : (ajEnTop ? 'Connected' : 'Conectada')) : (ajEnTop ? 'Not connected' : 'Sin conectar')}</span>`; } catch (e) {}
  try { if (typeof ME !== 'undefined' && ME && ME.plan) { const __pn = String(ME.plan); const __nm = __pn.charAt(0).toUpperCase() + __pn.slice(1); const __tl = (ME.is_trial && ME.trial_days_left) ? (ajEnTop ? ` · ${ME.trial_days_left} day${ME.trial_days_left === 1 ? '' : 's'} left` : ` · quedan ${ME.trial_days_left} día${ME.trial_days_left === 1 ? '' : 's'}`) : ''; stPlan = `<span class="ajsec-st">${esc(__nm)}${__tl}</span>`; } } catch (e) {}
  try { stBrand = `<span class="ajsec-st">${assetLogo() ? (ajEnTop ? 'Logo uploaded' : 'Logo cargado') : (ajEnTop ? 'No logo' : 'Sin logo')}</span>`; } catch (e) {}
  try { if (p.page_slug) stPage = `<span class="ajsec-st">${esc(p.page_slug)}</span>`; } catch (e) {}
  // (AJUSTES-CARPETAS) Si la URL trae un deep-link (?referidos=1, ?plan=1,
  // ...), la pantalla de detalle de esa sección nace abierta y el menú
  // nace oculto, sin flash: ajHid esconde las demás tarjetas desde el
  // primer render; bindSettings solo re-abre la misma vía ajFoldAbrir.
  const ajInitSec = q.get('plan') || q.get('plan_sel') ? 'plan'
    : (q.get('ig') || q.get('tiktok') || q.get('google') || q.get('tn') || q.get('conex')) ? 'conex'
    : q.get('auto') ? 'auto'
    : q.get('ritmo') ? 'ritmo'
    : q.get('horario') ? 'horario'
    : (q.get('avisos') || q.get('notif')) ? 'notif'
    : q.get('pagina') ? 'pagina'
    : (q.get('estilos') || q.get('marca')) ? 'marca'
    : q.get('referidos') ? 'referidos'
    : q.get('negocio') ? 'negocio'
    : q.get('contacto') ? 'contacto'
    : q.get('avanzado') ? 'avanzado' : '';
  const ajHid = (s) => (ajInitSec && ajInitSec !== s) ? ' hidden' : '';
  // Resúmenes de una línea para las filas de la vista plana (texto plano, sin HTML).
  let stPlanTx = '', stBrandTx = '', stPageTx = '';
  try { if (typeof ME !== 'undefined' && ME && ME.plan) { const __pn = String(ME.plan); const __enTx = (typeof ME !== 'undefined' && ME && ME.lang === 'en'); stPlanTx = __pn.charAt(0).toUpperCase() + __pn.slice(1) + ((ME.is_trial && ME.trial_days_left) ? (__enTx ? ` · ${ME.trial_days_left} day${ME.trial_days_left === 1 ? '' : 's'} left` : ` · quedan ${ME.trial_days_left} día${ME.trial_days_left === 1 ? '' : 's'}`) : ''); } } catch (e) {}
  try { stBrandTx = assetLogo() ? (((typeof ME !== 'undefined' && ME && ME.lang === 'en')) ? 'Logo uploaded' : 'Logo cargado') : (((typeof ME !== 'undefined' && ME && ME.lang === 'en')) ? 'No logo' : 'Sin logo'); } catch (e) {}
  try { stPageTx = p.page_slug || ''; } catch (e) {}
  const ajEn = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  // (REDISEÑO SIMPLE RS-1) Fila "Pago": el riel que cobra esta cuenta
  // (ME.billing_provider: 'stripe' | 'mp' | null). Sin suscripción: todavía no hay pago.
  const rsPagoTx = (typeof ME !== 'undefined' && ME && ME.billing_provider === 'stripe') ? (ajEn ? 'Saved card' : 'Tarjeta guardada')
    : (typeof ME !== 'undefined' && ME && ME.billing_provider === 'mp') ? 'MercadoPago'
    : (ajEn ? 'No payment yet' : 'Sin pago todavía');
  // (AJUSTES-TRES-BLOQUES) La fila fundida «Plan» lee plan + pago en una sola
  // línea («Esencial · sin pago»): el pago va en su forma corta, como
  // continuación de la frase. Misma fuente (ME.billing_provider), mismo dato.
  const rsPagoShortTx = (typeof ME !== 'undefined' && ME && ME.billing_provider === 'stripe') ? (ajEn ? 'saved card' : 'tarjeta guardada')
    : (typeof ME !== 'undefined' && ME && ME.billing_provider === 'mp') ? 'MercadoPago'
    : (ajEn ? 'no payment' : 'sin pago');
  // --- Bloque Instagram (vive dentro de "🔌 Conexiones") ---
  // Conectado y sano (con @ y sin aviso de token): colapsa a la fila de estado
  // + el botón de actualizar lo que Posty sabe. Con cualquier problema (o sin conectar) vuelve
  // el bloque completo: checklist, modo Demo/Real y guía profesional.
  const igHealthy = !!(p.ig_connected && p.ig_username && !s.ig_token_warning);
  const igCuentaRow = `
    <div class="set-row"><div><div class="t">${p.ig_connected ? (ajEn ? 'Account connected' : 'Cuenta conectada') : (ajEn ? 'Account not connected' : 'Cuenta sin conectar')}</div>
      <div class="d">${p.ig_connected ? `${pzIc('checkCircle', 15)} @${esc(p.ig_username)} — ${ajEn ? 'ready to post' : 'lista para publicar'}${igSince(s) ? ` · ${ajEn ? 'connected on' : 'conectada el'} ${igSince(s)}` : ''} · <a href="https://www.instagram.com/${esc(p.ig_username)}/" target="_blank" rel="noopener" style="color:var(--cel);font-weight:700">${ajEn ? 'view profile' : 'ver perfil'}</a>` : (ajEn ? 'You have not connected your Instagram yet. You need a <b>professional account</b> (Business or Creator). <a href="#" id="igProLink" style="color:var(--cel);font-weight:700">How do I make it professional?</a>' : 'Todavía no conectaste tu Instagram. Necesitás una <b>cuenta profesional</b> (Business o Creator). <a href="#" id="igProLink" style="color:var(--cel);font-weight:700">¿Cómo la hago profesional?</a>')}</div>
      <div class="hint" style="margin-top:6px">${pzIc('lock', 15)} ${ajEn ? 'Posty can post photos and videos, and read your profile. We never see or store your password.' : 'Posty puede publicar fotos y videos, y leer tu perfil. Nunca vemos ni guardamos tu contraseña.'}${p.ig_connected ? '<br>' + pzIc('key', 15) + ' ' + (ajEn ? 'If you change your Instagram password, reconnect your account here so your posts keep going out.' : 'Si cambiás tu contraseña de Instagram, reconectá tu cuenta acá para que los posteos sigan saliendo.') : ''}</div></div>
      ${p.ig_connected ? `<div style="display:flex;gap:8px;flex-wrap:wrap;flex:none"><button class="btn btn-soft btn-sm" id="btnIgVerify">${pzIc('search', 15)} ${ajEn ? 'Verify connection' : 'Verificar conexión'}</button><button class="btn btn-danger btn-sm" id="btnIgDisc">${ajEn ? 'Disconnect' : 'Desconectar'}</button></div>` : `<button class="btn btn-primary btn-sm" id="btnIgConn">${ajEn ? 'Connect Instagram' : 'Conectar Instagram'}</button>`}
    </div>
    <div id="igVerifyMsg" style="margin-top:10px"></div>`;
  const igKnowRow = `
    <div style="margin-top:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-soft btn-sm" id="btnKnowUpdate">${pzIc('refresh', 18)} ${ajEn ? 'Refresh what Posty knows about me' : 'Actualizar lo que Posty sabe de mí'}</button>
      <span class="hint" id="knowMsg"></span>
    </div>
    <div class="hint" style="margin-top:6px">${ajEn ? 'Re-reads your whole Instagram: your visual style, how you write and your brief — in that order.' : 'Relee tu Instagram completo: tu estilo visual, cómo escribís y tu brief — en ese orden.'}</div>`;
  const igBody = igHealthy ? `${igCuentaRow}${igKnowRow}
    <div id="igMsg"></div>` : `
    <div class="ig-checklist">
      <div class="t">${ajEn ? 'Your Instagram is ready when:' : 'Tu Instagram está listo cuando:'}</div>
      <div class="ig-check ${(p.ig_connected && p.ig_username) ? 'ok' : ''}">${(p.ig_connected && p.ig_username) ? pzIc('checkCircle', 15) : pzIc('circleEmpty', 15)} ${ajEn ? 'Professional account connected' : 'Cuenta profesional conectada'}</div>
      <div class="ig-check ${!s.demo_mode ? 'ok' : ''}">${!s.demo_mode ? pzIc('checkCircle', 15) : pzIc('circleEmpty', 15)} ${ajEn ? 'Demo mode off' : 'Modo demo apagado'}</div>
      <div class="ig-check ${IG_VERIFIED_AT ? 'ok' : ''}">${IG_VERIFIED_AT ? pzIc('checkCircle', 15) : pzIc('circleEmpty', 15)} ${ajEn ? 'Connection verified' : 'Conexión verificada'}${IG_VERIFIED_AT ? ` <span style="color:var(--dim);font-weight:400">(${IG_VERIFIED_AT})</span>` : ''}</div>
    </div>
    <div class="set-row"><div><div class="t">${s.demo_mode ? `${pzIc('flask', 16)} ${ajEn ? 'Demo Mode' : 'Modo Demo'}` : `${pzIc('rocket', 16)} ${ajEn ? 'Live Mode' : 'Modo Real'}`}</div>
      <div class="d">${s.demo_mode ? (ajEn ? 'Posty <b>simulates</b> posting: you try the full flow without anything real going out.' : 'Posty <b>simula</b> las publicaciones: probás el flujo completo sin que salga nada real.') : (ajEn ? 'Once your Instagram is connected, Posty posts <b>for real</b>.' : 'Al conectar tu Instagram, Posty publica <b>de verdad</b>.')}</div></div>
      <button class="btn btn-soft btn-sm" id="${s.demo_mode ? 'igModeToReal' : 'igModeToDemo'}" style="flex:none">${s.demo_mode ? `${ajEn ? 'Switch to Live' : 'Pasar a Real'} ${pzIc('rocket', 16)}` : `${ajEn ? 'Back to Demo' : 'Volver a Demo'} ${pzIc('flask', 16)}`}</button>
    </div>
    ${IG_MODE_WARN ? `<div class="ig-warn" style="margin-bottom:14px">${pzIc('alert', 16)} ${ajEn ? 'You chose <b>Live</b> mode but have not connected your Instagram yet. Connect it below to post for real.' : 'Elegiste el modo <b>Real</b> pero todavía no conectaste tu Instagram. Conectalo abajo para publicar de verdad.'}</div>` : ''}
    ${igCuentaRow}
    ${p.ig_connected ? '' : `<div style="margin-top:14px">
      <div style="font-weight:700;font-size:13px">${ajEn ? 'Not connecting yet?' : '¿Todavía no conectás?'}</div>
      <p style="color:var(--mut);font-size:11.5px;margin:4px 0 10px">${ajEn ? 'Type your @ and I analyze you anyway — your style, your best times and your competition — without connecting anything.' : 'Escribí tu @ y te analizo igual — tu estilo, tus horarios y tu competencia — sin conectar nada.'}</p>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <div class="field" style="flex:1;min-width:170px;margin:0"><input id="s_iguser" value="${esc(p.ig_username)}" placeholder="${ajEn ? 'your_username' : 'tu_usuario'}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
        <button class="btn btn-primary btn-sm" id="btnIgUserSave" style="flex:none">${ajEn ? 'Save @' : 'Guardar @'}</button>
        <span id="igUserMsg"></span>
      </div>
    </div>`}
    ${igKnowRow}
    <div id="igProGuide" style="display:none;margin-top:4px;padding:16px;border:1px solid var(--line);border-radius:14px;background:#F2F9FD">
      <div style="font-weight:800;margin-bottom:10px">${pzIc('phone', 16)} ${ajEn ? 'Make your account professional' : 'Hacé tu cuenta profesional'} <span style="font-weight:400;color:var(--dim);font-size:11.5px">(${ajEn ? 'free, 30 seconds' : 'gratis, 30 segundos'})</span></div>
      <ol style="margin:0 0 12px 20px;padding:0;font-size:11.5px;color:var(--mut);line-height:1.8">
        ${ajEn ? '<li>Open Instagram and go to your profile</li><li>Tap <b>☰</b> → <b>Settings and privacy</b></li><li><b>Account type and tools</b> → <b>Switch to professional account</b></li><li>Pick <b>Creator</b> or <b>Business</b> and finish the steps</li>' : '<li>Abrí Instagram y andá a tu perfil</li><li>Tocá <b>☰</b> → <b>Configuración y privacidad</b></li><li><b>Tipo de cuenta y herramientas</b> → <b>Cambiar a cuenta profesional</b></li><li>Elegí <b>Creator</b> o <b>Business</b> y completá los pasos</li>'}
      </ol>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <a class="btn btn-soft btn-sm" href="https://www.instagram.com/" target="_blank" rel="noopener">${pzIc('install', 18)} ${ajEn ? 'Open Instagram' : 'Abrir Instagram'}</a>
        <button class="btn btn-primary btn-sm" id="btnIgRetry">${pzIc('refresh', 18)} ${ajEn ? 'I made it professional — connect' : 'Ya la hice profesional — conectar'}</button>
      </div>
      <div class="hint" style="margin-top:8px">${ajEn ? 'Instagram does not let another app make this change: it happens inside Instagram, which is why we take you there.' : 'Instagram no permite hacer este cambio desde otra app: se hace dentro de Instagram, por eso te llevamos hasta ahí.'}</div>
    </div>
    <div id="igMsg"></div>`;
  return `<div class="page-head aj-head"><div class="ph-ico">${pzIc('gear', 26)}</div><div class="ph-txt"><h1>${ajEn ? 'Settings' : 'Ajustes'}</h1></div></div>
  ${igMsg}${ttMsg}${ggMsg}${tnMsg}${planMsg}${tokenWarn}
  <div id="ajMenu"${ajInitSec ? ' hidden' : ''}>
    <button type="button" class="aj-chatline" onclick="pzChatGeneralAbrir()">${ajEn ? 'Something Posty knows about you is wrong? Fix it in the chat →' : '¿Algo de tu negocio está mal? Corregilo en el chat →'}</button>
    <div class="sec-head"><h2>${ajEn ? 'Your account' : 'Tu cuenta'}</h2></div>
    <div class="know">
      <div class="row" data-ajnav="plan"><span class="k">${ajEn ? 'Plan' : 'Plan'}</span><span class="v"><span id="rsPlanVal">${esc(stPlanTx) || (ajEn ? 'Monthly' : 'Mensual')}</span> · ${esc(rsPagoShortTx)}</span><button type="button" class="linklike">${ajEn ? 'View' : 'Ver'}</button></div>
      <div class="row" onclick="bbGo('#/app/ads')"><span class="k">${ajEn ? 'Boost balance' : 'Saldo para impulsar'}</span><span class="v" id="rsSaldoVal">${ajEn ? 'Loading…' : 'Cargando…'}</span><button type="button" class="aj-glass-btn">${ajEn ? 'Top up' : 'Cargar'}</button></div>
    </div>
    <div class="sec-head"><h2>${ajEn ? 'How Posty works' : 'Cómo trabaja Posty'}</h2></div>
    <div class="know">
      <div class="row" data-ajnav="auto"><span class="k">${ajEn ? 'Autopilot' : 'Automático'}</span><span class="v" id="ajStAutoMenu"></span><span class="chev">›</span></div>
      <div class="row" data-ajnav="ritmo"><span class="k">${ajEn ? 'Posting rhythm' : 'Ritmo de posteos'}</span><span class="v" id="ajStRitmoMenu"></span><span class="chev">›</span></div>
      <div class="row" data-ajnav="horario"><span class="k">${ajEn ? 'Posting time' : 'Horario de posteo'}</span><span class="v" id="ajStHorarioMenu"></span><span class="chev">›</span></div>
      <div class="row" data-ajnav="notif"><span class="k">${ajEn ? 'Alerts' : 'Avisos'}</span><span class="v">${ajEn ? 'Before every post' : 'Antes de cada posteo'}</span><span class="st st-ok" id="rsAvisosChip">…</span><span class="chev">›</span></div>
      <div class="row" data-ajnav="notif"><span class="k">${ajEn ? 'Notifications' : 'Notificaciones'}</span><span class="v" id="rsNotifVal">${ajEn ? 'Loading…' : 'Cargando…'}</span><span class="st st-off" id="rsNotifChip">…</span><span class="chev">›</span></div>
    </div>
    <div class="sec-head"><h2>${ajEn ? 'Connections' : 'Conexiones'}</h2></div>
    <div class="know">
      <div class="row" data-ajnav="conex"><span class="k">Instagram</span><span class="v">${esc(p.ig_username ? '@' + p.ig_username : (ajEn ? 'Not connected' : 'Sin conectar'))}</span><span class="st ${p.ig_connected ? 'st-ok' : 'st-off'}">${p.ig_connected ? (ajEn ? 'Connected' : 'Conectado') : (ajEn ? 'Not connected' : 'Sin conectar')}</span><span class="chev">›</span></div>
      <div class="row" data-ajnav="conex"><span class="k">${ajEn ? 'Ads' : 'Publicidad'}</span><span class="v" id="rsAdsVal">${ajEn ? 'Loading…' : 'Cargando…'}</span><span class="st st-off" id="rsAdsChip">…</span><span class="chev">›</span></div>
      <div class="row"><span class="k">${ajEn ? 'Language' : 'Idioma'}</span><span class="v" id="rsLangVal">${ajEn ? 'English' : 'Español'}</span><button type="button" class="linklike" id="rsLangBtn">${ajEn ? 'Change' : 'Cambiar'}</button></div>
    </div>
    <div class="aj-foot"><span data-ajnav="contacto">${ajEn ? 'Help' : 'Ayuda'}</span> · <span onclick="bbGo('#/app/terminos')">${ajEn ? 'Terms' : 'Términos'}</span> · <span data-ajnav="avanzado">${ajEn ? 'Advanced' : 'Avanzado'}</span></div>
    <div class="aj-exit" id="btnLogoutAj">${ajEn ? 'Log out' : 'Salir'}</div>
  </div>
  <div id="ajDetail"${ajInitSec ? '' : ' hidden'}>
    <button type="button" class="ajback" id="ajBackBtn">‹ ${ajEn ? 'Settings' : 'Ajustes'}</button>
  <div class="card ajsec ajflat"${ajHid('notif')} id="ajsec-notif"><div class="ajsec-h"><h3>${pzIc('bell', 20)} ${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Notifications' : 'Notificaciones'}</h3><span class="ajsec-st" id="ajStAvisos"></span></div><div class="ajsec-b">
    <div id="avisosPushHint" style="margin-bottom:12px">
      <div id="ajPushOff">
        <p id="ajPushOffTxt" style="color:var(--mut);font-size:11.5px;margin-bottom:10px">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'You have not turned on notifications on your phone yet: your alerts are on, but they have nowhere to go.' : 'Todavía no activaste las notificaciones en tu celu: los avisos quedan prendidos, pero no tienen dónde llegar.'}</p>
        <button class="btn btn-primary" id="btnPushEnable">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Activate notifications' : 'Activar notificaciones'}</button>
        <div class="err" id="pzPushErr" style="display:none;margin-top:8px"></div> <!-- (LOTE PUSH-ERROR-VISIBLE) -->
        <div class="hint" id="ajPushOffHint" style="margin-top:8px">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'When Posty asks permission to send notifications, tap Allow.' : 'Cuando Posty te pida permiso para mandar notificaciones, tocá Permitir.'}</div>
      </div>
      <div id="ajPushOn" style="display:none">${pzIc('checkCircle', 15)} ${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Notifications on in your phone.' : 'Notificaciones activadas en tu celu.'}</div>
    </div>
        <div style="font-weight:800;margin-bottom:6px">${ajEn ? 'Heads-up before posting' : 'Aviso antes de publicar'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:10px">${ajEn ? 'I let you know 30 minutes before each automatic post goes out, so you can stop it from Schedule if you want.' : 'Te aviso 30 minutos antes de que salga cada posteo automático, para que puedas frenarlo desde Schedule si querés.'}</p>
    <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnPreNotifyToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="preNotifyStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('mail', 16)} ${ajEn ? 'Your Sunday letter' : 'Tu carta del domingo'}</div>
        <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnLetterToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="letterNotifyStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('alert', 16)} ${ajEn ? 'If a post could not go out' : 'Si un posteo no pudo salir'}</div>
        <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnFailToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="failNotifyStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
  </div></div>
  <div class="card ajsec ajflat"${ajHid('plan')} id="ajsec-plan"><div class="ajsec-h"><h3>${pzIc('card', 20)} ${ajEn ? 'My plan' : 'Mi plan'}</h3>${stPlan}</div><div class="ajsec-b">
    <div id="planZone"><p style="color:var(--dim)">${ajEn ? 'Loading...' : 'Cargando...'}</p></div>
    <p style="font-size:11.5px;color:var(--mut);margin-top:12px">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? "If your first week doesn't convince you, we'll redo the whole week for you, free." : 'Si tu primera semana no te convence, te la rehacemos entera, gratis.'}</p>
    <div id="founderZone"></div>
    ${(typeof ME !== 'undefined' && ME && ME.is_guest) ? '' : `
    <div style="border-top:1px solid var(--line);margin-top:18px;padding-top:16px">
      <div style="font-weight:800;margin-bottom:6px">${ajEn ? 'Delete my account' : 'Eliminar mi cuenta'}</div>
      <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'If you no longer want to use Posty, you can delete your account and all your data right here.' : 'Si ya no querés usar Posty, podés borrar tu cuenta y todos tus datos desde acá.'}</p>
      <button class="btn btn-danger btn-sm" id="btnDelAcc" type="button">${ajEn ? 'Delete my account' : 'Eliminar mi cuenta'}</button>
      <div id="delAccZone"></div>
    </div>`}
  </div></div>
<div class="card ajsec ajflat"${ajHid('auto')} id="ajsec-auto"><div class="ajsec-h"><h3>${pzIc('bolt', 20)} ${ajEn ? 'Posty on autopilot' : 'Posty en automático'}</h3><span class="ajsec-st" id="ajStAuto"></span></div><div class="ajsec-b">
    <div style="font-weight:800;margin-bottom:8px">⏸ ${ajEn ? 'Pause everything' : 'Pausar todo'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Scheduled posts go back to draft and nothing goes out until you resume.' : 'Lo programado vuelve a borrador y nada sale hasta que reanudes.'}</p>
    <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnPauseAll">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="pauseStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="border-bottom:1px solid var(--line);margin:18px 0"></div>
    <div style="font-weight:800;margin-bottom:8px">${ajEn ? 'Posting' : 'Publicación'}</div>
        <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnAutopilotToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="autopilotStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div id="autopilotInfo" style="font-size:11.5px;color:var(--dim);margin-top:8px"></div>
    <div style="font-weight:800;margin:12px 0 6px">${ajEn ? 'Your week' : 'Tu semana'}</div>
        <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnAutoWeekToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="autoWeekStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('story', 16)} ${ajEn ? 'Automatic stories' : 'Historias automáticas'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Posty prepares stories for your business and they go out on their own. You see and control each one from Agenda → Stories.' : 'Posty prepara historias para tu negocio y salen solas. Las ves y las controlás una por una desde Agenda → Historias.'}</p>
    <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnStoriesAutoToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="storiesAutoStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="font-weight:800;margin:12px 0 6px">${ajEn ? 'When I upload photos' : 'Cuando subo fotos'}</div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <select id="sftDefaultSel" style="font-size:14px;border-radius:10px;padding:9px 12px;border:1px solid rgba(10,30,51,.15);background:#fff;color:#0A1E33;max-width:100%">
        <option value="preguntar">${ajEn ? 'Always ask' : 'Preguntar siempre'}</option>
        <option value="guardar">${ajEn ? 'Just save it' : 'Solo guardarla'}</option>
        <option value="semana">${ajEn ? 'Use it in the week' : 'Usarla en la semana'}</option>
        <option value="armar">${ajEn ? 'Let Posty build it' : 'Que Posty lo arme'}</option>
      </select>
      <span id="sftDefaultStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('globe', 16)} ${ajEn ? 'Your week in two languages' : 'Tu semana en dos idiomas'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'It does not change the app language.' : 'No cambia el idioma de la app.'}</p>
    <div style="display:flex;align-items:center;gap:12px">
      <button class="btn btn-ghost" id="btnBilingualWeekToggle">${ajEn ? 'Loading...' : 'Cargando...'}</button>
      <span id="bilingualWeekStatus" style="font-size:12px;color:var(--dim)"></span>
    </div>
  </div></div>
<div class="card ajsec ajflat"${ajHid('ritmo')} id="ajsec-ritmo"><div class="ajsec-h"><h3>${pzIc('calendar', 20)} ${ajEn ? 'Posting rhythm' : 'Ritmo de posteos'}</h3><span class="ajsec-st" id="ajStRitmo"></span></div><div class="ajsec-b">
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Choose the days Posty posts for your business. Your week is built only on those days — a day that is off is simply not a posting day.' : 'Elegí los días en que Posty postea para tu negocio. Tu semana se arma solo en esos días: un día apagado simplemente no es día de posteo.'}</p>
    <div id="ritmoDias"><p style="color:var(--dim);font-size:12.5px">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="ritmoAviso" style="display:none;margin-top:10px;font-size:12.5px;font-weight:700;color:var(--navy)"></div>
    <p style="font-size:12.5px;color:var(--mut);margin-top:14px">${ajEn ? 'Posting every day is what works best.' : 'Postear todos los días es lo que mejor funciona.'}</p>
  </div></div>
<div class="card ajsec ajflat"${ajHid('horario')} id="ajsec-horario"><div class="ajsec-h"><h3>${pzIc('clock', 20)} ${ajEn ? 'Posting time' : 'Horario de posteo'}</h3><span class="ajsec-st" id="ajStHorario"></span></div><div class="ajsec-b">
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? "Choose the time your post goes out each day, in your business's local time. Your next posts are scheduled at that time." : 'Elegí la hora a la que sale tu posteo cada día, en la hora local de tu negocio. Tus próximos posteos se programan a esa hora.'}</p>
    <div id="horarioBox"><p style="color:var(--dim);font-size:12.5px">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="horarioAviso" style="display:none;margin-top:10px;font-size:12.5px;font-weight:700;color:var(--navy)"></div>
    <p style="font-size:12.5px;color:var(--mut);margin-top:14px">${ajEn ? '7:00 PM is the recommended time.' : 'Las 19:00 es el horario recomendado.'}</p>
  </div></div>
<div class="card ajsec ajflat"${ajHid('conex')} id="ajsec-conex"><div class="ajsec-h"><h3>${pzIc('plug', 20)} ${ajEn ? 'Connections' : 'Conexiones'}</h3>${stIg}</div><div class="ajsec-b">
    <div style="font-weight:800;margin-bottom:8px">${pzIc('camera', 16)} Instagram</div>
    ${igBody}
    <div id="pzBioSealSlot"></div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('music', 16)} TikTok</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Each published post gets the <b>' + pzIc('music', 16) + ' Share on TikTok</b> button. Posty never posts there unless you ask.' : 'Cada posteo publicado suma el botón <b>' + pzIc('music', 16) + ' Compartir en TikTok</b>. Posty nunca publica ahí sin que lo pidas.'}</p>
    <div id="ttZone"><p class="hint">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="ttMsg"></div>
    <div style="font-weight:800;margin:12px 0 6px">${ajEn ? 'Google · Reviews' : 'Google · Reseñas'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Reply to your Google listing reviews without leaving Posty: type <b>reviews</b> in the chat and Posty leaves each reply ready to send in one tap.' : 'Respondé las reseñas de tu ficha de Google sin salir de Posty: escribí <b>reseñas</b> en el chat y Posty te deja cada respuesta lista para mandar con un toque.'}</p>
    <div id="ggZone"><p class="hint">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="ggMsg"></div>
    <div style="font-weight:800;margin:12px 0 6px">${pzIc('bag', 16)} Tiendanube</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Posty reads your catalog and stock to post only what you have. Read-only: it never touches prices or stock.' : 'Posty lee tu catálogo y stock para postear solo lo que tenés. Solo lee: nunca toca precios ni stock.'}</p>
    <div id="tnZone"><p class="hint">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="tnMsg"></div>
    <div style="font-weight:800;margin:12px 0 6px">${ajEn ? 'Meta Advertising (Ads)' : 'Publicidad en Meta (Ads)'}</div>
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'The Page, Instagram and ad account your boosts run from. If the wrong accounts got connected, you change them here.' : 'La Página, el Instagram y la cuenta publicitaria con los que salen tus impulsos. Si quedaron conectadas las cuentas equivocadas, acá las cambiás.'}</p>
    <div id="adsZone"><p class="hint">${ajEn ? 'Loading…' : 'Cargando…'}</p></div>
    <div id="adsMsg"></div>
  </div></div>
  <div class="card ajsec ajflat"${ajHid('marca')} id="ajsec-marca"><div class="ajsec-h"><h3>${pzIc('palette', 20)} ${ajEn ? 'Your brand' : 'Tu marca'}</h3>${stBrand}</div><div class="ajsec-b">
        <div class="row2">
      <div class="field"><label>Logo</label>
        <div style="display:flex;gap:10px;align-items:center">
          ${assetLogo() ? `<img src="${assetLogo().file_path}" style="max-height:48px;border-radius:8px;border:1px solid var(--line);background:#fff;padding:4px">` : `<span style="color:var(--dim);font-size:11.5px">${ajEn ? 'No logo' : 'Sin logo'}</span>`}
          <button class="btn btn-ghost btn-sm" id="btnBrandLogo">${pzIc('share', 18)} ${assetLogo() ? (ajEn ? 'Change' : 'Cambiar') : (ajEn ? 'Upload' : 'Subir')}</button>
          ${assetLogo() ? '<button class="btn btn-ghost btn-sm" id="btnBrandLogoDel">' + pzIc('trash', 18) + ' ' + (ajEn ? 'Remove' : 'Quitar') + '</button>' : ''}
        </div>
        <input type="file" id="s_logofile" accept="image/*,.pdf,.docx" style="display:none">
        <div class="hint" style="font-size:10.5px;color:var(--dim);margin-top:6px">${ajEn ? 'We accept image, PDF or Word.' : 'Aceptamos imagen, PDF o Word.'}</div>
      </div>
    </div>
    <div class="field"><label>${ajEn ? 'Your brand colors' : 'Colores de tu marca'} <span style="color:var(--dim);font-weight:400">(${ajEn ? '2 is enough to turn on "My brand"' : 'con 2 alcanza para activar "Mi marca"'})</span></label>
      <div style="font-size:10.5px;color:var(--dim);margin:0 0 10px">${ajEn ? 'Tap each color\'s role to reorder them ↕' : 'Tocá el rol de cada color para reordenarlos ↕'}</div>
      <div style="display:flex;gap:10px">
        ${[0, 1, 2].map(i => `
        <div style="display:flex;flex-direction:column;gap:4px;align-items:center">
          <input type="color" id="s_c${i}" value="${bc[i] || NEUTRAL_TRIO[i]}" style="width:56px;height:44px;border:1px solid var(--line);border-radius:12px;padding:4px;background:#fff;cursor:pointer">
          <input type="text" id="s_h${i}" value="${(bc[i] || NEUTRAL_TRIO[i]).toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="#000000" style="width:88px;text-align:center;font-size:16px;font-family:monospace;padding:6px 4px;border:1px solid var(--line);border-radius:8px;text-transform:uppercase">
          <div style="position:relative">
            <select id="s_r${i}" aria-label="${ajEn ? 'Role of color ' + (i + 1) + ': tap to reorder' : 'Rol del color ' + (i + 1) + ': tocá para reordenar'}" style="appearance:none;-webkit-appearance:none;font-size:16px;font-weight:700;color:var(--dim);border:1px solid var(--line);border-radius:999px;padding:9px 30px 9px 14px;background:#F2F9FD;max-width:150px;cursor:pointer">
              ${(ajEn ? ['Primary', 'Secondary', 'Accent'] : ['Principal', 'Secundario', 'Acento']).map((r, ri) => `<option value="${ri}"${ri === i ? ' selected' : ''}>${r}</option>`).join('')}
            </select>
            <span style="position:absolute;right:8px;top:50%;transform:translateY(-50%);font-size:10px;color:var(--dim);pointer-events:none">⌄</span>
          </div>
        </div>`).join('')}
      </div>
      <div class="hint">${ajEn ? 'Upload your logo and we detect your colors, or pick them by hand. The primary one leads the designs, the secondary supports it and the accent goes in details.' : 'Subí tu logo y detectamos tus colores, o elegilos a mano. El principal domina los diseños, el secundario lo acompaña y el acento va en detalles.'}</div>
    </div>
    <div class="field"><label>${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Headline font' : 'Tipografía de tus titulares'}</label>
      <div style="font-size:11.5px;color:var(--mut);margin-bottom:10px">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'It changes only the headline inside your post images.' : 'Solo cambia el titular dentro de tus posteos.'}</div>
      <div id="fontRow" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px"></div>
      <div class="hint">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Applies to new weeks and regenerations. Published posts keep their look.' : 'Aplica a semanas nuevas y regeneraciones. Los posteos ya publicados conservan su look.'}</div>
    </div>
    <div class="field"><label>${ajEn ? 'Preview' : 'Vista previa'}</label>
      <div id="brandPrev"></div>
          </div>
    <div class="field"><label>${ajEn ? 'Profile photo' : 'Foto de perfil'}</label>
      <div style="display:flex;gap:12px;align-items:center">
        <div class="brand-pf" id="brandPf"></div>
              </div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-primary" id="btnSaveBrand">${ajEn ? 'Save brand' : 'Guardar marca'}</button> <span id="brandMsg"></span>
      <span id="brandDirty" style="display:none;color:var(--yel);font-size:11.5px;font-weight:700">● ${ajEn ? 'We have unsaved changes' : 'Tenemos cambios sin guardar'}</span>
    </div>
    <div style="margin-top:10px"><button class="linklike" id="btnResetBrand" style="font-size:11.5px;color:var(--mut);text-decoration:underline;background:none;border:0;cursor:pointer;padding:0">${ajEn ? 'Reset everything' : 'Reiniciar todo'}</button></div>
  </div></div>
  <div class="card ajsec ajflat"${ajHid('pagina')} id="ajsec-pagina"><div class="ajsec-h"><h3>${pzIc('globe', 20)} ${ajEn ? 'Your page' : 'Tu página'}</h3>${stPage}</div><div class="ajsec-b">
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'Your link for your <b>Instagram bio</b>: your business and your published posts, with a button to your WhatsApp.' : 'Tu link para la <b>bio de Instagram</b>: tu negocio y tus posteos ya publicados, con botón a tu WhatsApp.'}</p>
    <div class="field"><label>${ajEn ? 'Your address' : 'Tu dirección'}</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span style="font-size:13.5px;color:var(--mut)">postycommunitymanager.com/p/</span>
        <input id="s_slug" value="${esc(p.page_slug || '')}" maxlength="40" style="flex:1;min-width:150px" autocomplete="off" autocapitalize="none">
        <button class="btn btn-ghost btn-sm" id="btnCopyPage" type="button" style="flex:none">${pzIc('copy', 18)} ${ajEn ? 'Copy link' : 'Copiar link'}</button>
      </div>
      <div class="hint">${ajEn ? 'Lowercase letters, numbers and dashes only. If the address is free, it is yours.' : 'Solo letras minúsculas, números y guiones. Si la dirección está libre, queda para vos.'}</div></div>
    <div class="field"><label>${pzIc('chat', 16)} ${ajEn ? 'Your business WhatsApp' : 'WhatsApp de tu negocio'}</label><input id="s_whats" value="${esc(p.whatsapp || '')}" placeholder="${ajEn ? 'E.g.: 5491123456789' : 'Ej.: 5491123456789'}" inputmode="tel" maxlength="20" autocomplete="off"><div class="hint">${ajEn ? 'The number your customers write to, with country code (Argentina: 54 9 + your number). It shows as a big button on your page.' : 'El número al que te escriben tus clientes, con código de país (Argentina: 54 9 + tu número). Aparece como botón grande en tu página.'}</div></div>
    <div class="field"><label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" id="s_pageon" ${p.page_enabled === 0 ? '' : 'checked'}> ${ajEn ? 'Page visible to everyone' : 'Página visible para todos'}</label><div class="hint">${ajEn ? 'If you turn it off, your link shows "page not available". Only published posts are shown — never drafts.' : 'Si la apagás, tu link muestra "página no disponible". Solo se ven posteos ya publicados — nunca borradores.'}</div></div>
    <div class="field" style="border-top:1px solid var(--line);padding-top:14px;margin-top:4px"><label>${pzIc('link', 16)} ${ajEn ? 'Your stories link' : 'Link de tus historias'}</label>
      <p style="color:var(--mut);font-size:11.5px;margin:2px 0 10px">${ajEn ? 'Your stories can show a button with this link — your menu, your bookings, your shop. Instagram does not let any app attach the tappable link sticker for you, so the link is drawn on the story and your customers open it from your bio: the link shows in the story and lives in your bio.' : 'Tus historias pueden mostrar un botón con este link: tu menú, tus reservas, tu tienda. Instagram no deja que ninguna app ponga el sticker de link tappable por vos, así que el link va dibujado en la historia y tus clientes lo abren desde tu bio: el link se ve en la historia y vive en tu bio.'}</p>
      <label style="font-size:12px;color:var(--mut)">${ajEn ? 'Link address' : 'Dirección del link'}</label>
      <input id="s_linkurl" placeholder="https://…" maxlength="500" autocomplete="off" autocapitalize="none" style="margin:4px 0 10px">
      <label style="font-size:12px;color:var(--mut)">${ajEn ? 'Button text' : 'Texto del botón'}</label>
      <input id="s_linklabel" placeholder="${ajEn ? 'E.g.: MENU' : 'Ej.: MENÚ'}" maxlength="24" autocomplete="off" style="margin:4px 0 6px">
      <div class="hint">${ajEn ? 'Add the same address to your bio: Instagram → your profile → Edit profile → Links. One link per business; it shows on your shared posts and countdown stories.' : 'Dejá la misma dirección en tu bio: Instagram → tu perfil → Editar perfil → Enlaces. Un solo link por negocio; aparece en las historias de tus posteos y en las de cuenta regresiva.'}</div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px">
        <button class="btn btn-primary btn-sm" id="btnStoryLinkSave" type="button">${ajEn ? 'Save link' : 'Guardar link'}</button>
        <span id="storyLinkMsg" style="font-size:12px;color:var(--dim)"></span>
      </div>
      <div class="hint" id="storyLinkStatus"></div></div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-primary btn-sm" id="btnSavePage" type="button">${ajEn ? 'Save page' : 'Guardar página'}</button>
      <span id="pageMsg"></span>
      <a href="/p/${esc(p.page_slug || '')}" target="_blank" rel="noopener" id="pagePreviewLink" style="font-size:13.5px;font-weight:700">${ajEn ? 'View my page' : 'Ver mi página'} ${pzIc('arrowRight', 13)}</a>
    </div>
  </div></div>
  <div class="card ajsec ajflat"${ajHid('contacto')} id="ajsec-contacto"><div class="ajsec-h"><h3>${pzIc('help', 20)} ${ajEn ? 'Contact us' : 'Contactanos'}</h3></div><div class="ajsec-b">
    <p style="color:var(--mut);font-size:11.5px;margin-bottom:12px">${ajEn ? 'If something is not working or you have a problem, write to us and we will help.' : 'Si algo no anda o tenés un problema, escribinos y te ayudamos.'}</p>
    <div class="field"><label>${ajEn ? 'What happened?' : '¿Qué te pasa?'}</label><textarea id="s_contactoTexto" rows="4" maxlength="2000" placeholder="${ajEn ? 'Tell us what is not working…' : 'Contanos qué no anda…'}"></textarea><div class="hint">${ajEn ? 'It goes straight to the Posty team, with your account.' : 'Llega directo al equipo de Posty, con tu cuenta.'}</div></div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-primary" id="btnContactoEnviar" type="button">${ajEn ? 'Send' : 'Enviar'}</button>
      <span id="contactoMsg"></span>
    </div>
    <div id="contactoOk" style="display:none;margin-top:12px" class="okmsg">${pzIc('checkCircle', 15)} ${ajEn ? 'Done, we got it. We will write to you soon.' : 'Listo, ya nos llegó. Te escribimos en breve.'}</div>
  </div></div>
  <details class="card int-advanced"${ajHid('avanzado')} id="ajsec-avanzado"${ajInitSec === 'avanzado' ? ' open' : ''}><summary>${pzIc('gear', 16)} ${ajEn ? 'Advanced settings' : 'Configuración avanzada'}</summary>
    <div class="know" style="margin:12px 0">
      <div class="row" data-ajnav="marca"><span class="k">${ajEn ? 'Your brand' : 'Tu marca'}</span><span class="v">${esc(stBrandTx)}</span><span class="chev">›</span></div>
      <div class="row" data-ajnav="pagina"><span class="k">${ajEn ? 'Your page' : 'Tu página'}</span><span class="v">${esc(stPageTx) || (ajEn ? 'Your link in bio' : 'Tu link en la bio')}</span><span class="chev">›</span></div>
    </div>
  </details>
  </div>
  <div id="gzAjustesBox"></div>`;
}


// TikTok semanal (Lote 7): la fila de opt-in SALIÓ de la superficie de
// Ajustes (veredicto del dueño 2026-12-02, lote AJUSTES-LIMPIO). El endpoint
// de opt-in semanal queda dormido en el backend; la zona de conexión
// TikTok (ttZoneLoad) no se toca.

// Zona TikTok: estado desde /api/tiktok/status (configurado / conectado).
async function ttZoneLoad() {
  const zone = $('#ttZone');
  if (!zone) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  let st = null;
  try { st = await api.get('/api/tiktok/status'); } catch (e) { /* queda el fallback */ }
  if (!st) { zone.innerHTML = `<p class="hint">${en ? 'Could not load the TikTok status.' : 'No se pudo cargar el estado de TikTok.'}</p>`; return; }
  if (!st.configured) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${pzIc('music', 16)} ${en ? 'TikTok — Coming soon' : 'TikTok — Próximamente'}</div>
      <div class="d">${en ? 'We are finishing the TikTok connection. When it is ready, you will be able to share your posts there in one tap, without leaving Posty.' : 'Estamos terminando la conexión con TikTok. Cuando esté lista, vas a poder compartir tus posteos ahí con un toque, sin salir de Posty.'}</div></div></div>`;
    return;
  }
  if (!st.connected) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'TikTok account' : 'Cuenta de TikTok'}</div>
      <div class="d">${en ? 'You have not connected your TikTok yet. Once connected, Posty can share your posts there when you ask — it never posts on its own.' : 'Todavía no conectaste tu TikTok. Al conectar, Posty puede compartir tus posteos ahí cuando vos lo pidas — nunca publica solo.'}</div>
      <div class="hint" style="margin-top:6px">${pzIc('lock', 15)} ${en ? 'You sign in with the official TikTok login. We never see or store your password.' : 'Entrás con el login oficial de TikTok. Nunca vemos ni guardamos tu contraseña.'}</div></div>
      <button class="btn btn-primary btn-sm" id="btnTtConn" style="flex:none">${en ? 'Connect TikTok' : 'Conectar TikTok'}</button></div>`;
    const bc = $('#btnTtConn');
    if (bc) bc.onclick = () => { location.href = '/api/tiktok/connect'; };
    return;
  }
  zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Account connected' : 'Cuenta conectada'}</div>
    <div class="d">${pzIc('checkCircle', 15)} ${st.username ? '@' + esc(st.username) : (en ? 'Your TikTok' : 'Tu TikTok')} — ${en ? 'ready to share your posts' : 'lista para compartir tus posteos'}</div>
    <div class="hint" style="margin-top:6px">${en ? 'On each published post in your Schedule you will see the <b>' + pzIc('music', 16) + ' Share on TikTok</b> button.' : 'En cada posteo publicado de tu Schedule vas a ver el botón <b>' + pzIc('music', 16) + ' Compartir en TikTok</b>.'}</div></div>
    <button class="btn btn-danger btn-sm" id="btnTtDisc" style="flex:none">${en ? 'Disconnect' : 'Desconectar'}</button></div>`;
  const bd = $('#btnTtDisc');
  if (bd) bd.onclick = async () => {
    if (!confirm(en ? 'Disconnect your TikTok from Posty?' : '¿Desconectar tu TikTok de Posty?')) return;
    try { await api.post('/api/tiktok/disconnect'); } catch (e) {}
    ttZoneLoad();
  };
}

// Zona Google: estado desde /api/google/status (configurado / conectado).
async function ggZoneLoad() {
  const zone = $('#ggZone');
  if (!zone) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  let st = null;
  try { st = await api.get('/api/google/status'); } catch (e) { /* queda el fallback */ }
  if (!st) { zone.innerHTML = `<p class="hint">${en ? 'Could not load the Google status.' : 'No se pudo cargar el estado de Google.'}</p>`; return; }
  if (!st.configured) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Google — Coming soon' : 'Google — Próximamente'}</div>
      <div class="d">${en ? 'We are finishing the Google connection. When it is ready, you will be able to reply to your business reviews in one tap, without leaving Posty.' : 'Estamos terminando la conexión con Google. Cuando esté lista, vas a poder responder las reseñas de tu negocio con un toque, sin salir de Posty.'}</div></div></div>`;
    return;
  }
  if (!st.connected) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Google account' : 'Cuenta de Google'}</div>
      <div class="d">${en ? 'You have not connected your Google yet. Once connected, Posty brings your listing reviews and leaves each reply ready — it never replies on its own.' : 'Todavía no conectaste tu Google. Al conectar, Posty trae las reseñas de tu ficha y te deja cada respuesta lista — nunca responde solo.'}</div>
      <div class="hint" style="margin-top:6px">${pzIc('lock', 15)} ${en ? 'You sign in with the official Google login. We never see or store your password.' : 'Entrás con el login oficial de Google. Nunca vemos ni guardamos tu contraseña.'}</div></div>
      <button class="btn btn-primary btn-sm" id="btnGgConn" style="flex:none">${en ? 'Connect Google' : 'Conectar Google'}</button></div>`;
    const bc = $('#btnGgConn');
    if (bc) bc.onclick = () => { location.href = '/api/google/connect'; };
    return;
  }
  zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Account connected' : 'Cuenta conectada'}</div>
    <div class="d">${pzIc('checkCircle', 15)} ${st.businessName ? esc(st.businessName) : (en ? 'Your Google listing' : 'Tu ficha de Google')} — ${en ? 'ready to reply to reviews' : 'lista para responder reseñas'}</div>
    <div class="hint" style="margin-top:6px">${en ? 'Type <b>reviews</b> in the chat and Posty shows you the ones still unanswered, with the reply ready.' : 'Escribí <b>reseñas</b> en el chat y Posty te muestra las que faltan responder, con la respuesta lista.'}</div></div>
    <button class="btn btn-danger btn-sm" id="btnGgDisc" style="flex:none">${en ? 'Disconnect' : 'Desconectar'}</button></div>`;
  const bd = $('#btnGgDisc');
  if (bd) bd.onclick = async () => {
    if (!confirm(en ? 'Disconnect your Google from Posty?' : '¿Desconectar tu Google de Posty?')) return;
    try { await api.post('/api/google/disconnect'); } catch (e) {}
    ggZoneLoad();
  };
}

// Zona Tiendanube: estado desde /api/connections/tiendanube/status
// (configured / connected / broken + datos de la última sync).
async function tnZoneLoad() {
  const zone = $('#tnZone');
  if (!zone) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  let st = null;
  try { st = await api.get('/api/connections/tiendanube/status'); } catch (e) { /* queda el fallback */ }
  if (!st) { zone.innerHTML = `<p class="hint">${en ? 'Could not load the Tiendanube status.' : 'No se pudo cargar el estado de Tiendanube.'}</p>`; return; }
  if (!st.configured) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${pzIc('bag', 16)} ${en ? 'Tiendanube — Coming soon' : 'Tiendanube — Muy pronto'}</div>
      <div class="d">${en ? 'We are finishing the Tiendanube connection. When it is ready, you will be able to connect your store in one tap and Posty will post only what you have in stock.' : 'Estamos terminando la conexión con Tiendanube. Cuando esté lista, vas a poder conectar tu tienda con un toque y Posty va a postear solo lo que tenés en stock.'}</div></div></div>`;
    return;
  }
  if (!st.connected) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Your Tiendanube store' : 'Tu tienda de Tiendanube'}</div>
      <div class="d">${en ? 'Connect your store and Posty posts only what you have in stock, with your best seller up front.' : 'Conectá tu tienda y Posty postea solo lo que tenés en stock, con tu producto más vendido al frente.'}</div>
      <div class="hint" style="margin-top:6px">${pzIc('lock', 15)} ${en ? 'You sign in with the official Tiendanube login. We never see or store your password, and Posty only reads: it never touches prices or stock.' : 'Entrás con el login oficial de Tiendanube. Nunca vemos ni guardamos tu contraseña, y Posty solo lee: nunca toca precios ni stock.'}</div></div>
      <button class="btn btn-primary btn-sm" id="btnTnConn" style="flex:none">${en ? 'Connect Tiendanube' : 'Conectar Tiendanube'}</button></div>`;
    const bc = $('#btnTnConn');
    if (bc) bc.onclick = () => { location.href = '/api/connections/tiendanube/start'; };
    return;
  }
  if (st.broken) {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${pzIc('bag', 16)} Tiendanube</div>
      <div class="d">${pzIc('alert', 15)} ${en ? 'The connection with ' + (st.store_name ? esc(st.store_name) : 'your store') + ' was cut. Reconnect it so Posty keeps reading your stock and sales.' : 'La conexión con ' + (st.store_name ? esc(st.store_name) : 'tu tienda') + ' se cortó. Volvé a conectarla para que Posty siga leyendo tu stock y tus ventas.'}</div></div>
      <button class="btn btn-primary btn-sm" id="btnTnConn" style="flex:none">${en ? 'Reconnect' : 'Reconectar'}</button></div>`;
    const bc = $('#btnTnConn');
    if (bc) bc.onclick = () => { location.href = '/api/connections/tiendanube/start'; };
    return;
  }
  const datos = [];
  if (st.products_total != null) datos.push(`${st.products_total} ${en ? 'products' : 'productos'}`);
  if (st.star && st.star.name) datos.push(en ? `your best seller: <b>${esc(st.star.name)}</b> (${st.star.units_30d} sales in 30 days)` : `tu más vendido: <b>${esc(st.star.name)}</b> (${st.star.units_30d} ventas en 30 días)`);
  let syncTxt = '';
  if (st.synced_at) {
    const d = new Date(String(st.synced_at).replace(' ', 'T'));
    if (!isNaN(d)) syncTxt = en ? ` · Updated ${d.toLocaleDateString('en-US')} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}` : ` · Actualizado ${d.toLocaleDateString('es-AR')} ${d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
  }
  zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Store connected' : 'Tienda conectada'}</div>
    <div class="d">${pzIc('checkCircle', 15)} ${st.store_name ? esc(st.store_name) : (en ? 'Your Tiendanube' : 'Tu Tiendanube')} — ${en ? 'Posty reads your catalog, stock and sales' : 'Posty lee tu catálogo, tu stock y tus ventas'}</div>
    ${datos.length ? `<div class="hint" style="margin-top:6px">${datos.join(' · ')}${syncTxt}</div>` : ''}</div>
    <div style="display:flex;gap:8px;flex:none">
      <button class="btn btn-ghost btn-sm" id="btnTnSync">${en ? 'Update now' : 'Actualizar ahora'}</button>
      <button class="btn btn-danger btn-sm" id="btnTnDisc">${en ? 'Disconnect' : 'Desconectar'}</button>
    </div></div>`;
  const bs = $('#btnTnSync');
  if (bs) bs.onclick = async () => {
    bs.disabled = true; bs.textContent = en ? 'Updating…' : 'Actualizando…';
    try { await api.post('/api/connections/tiendanube/sync'); } catch (e) {}
    tnZoneLoad();
  };
  const bd = $('#btnTnDisc');
  if (bd) bd.onclick = async () => {
    if (!confirm(en ? 'Disconnect your Tiendanube from Posty? Posty stops reading your store.' : '¿Desconectar tu Tiendanube de Posty? Posty deja de leer tu tienda.')) return;
    try { await api.post('/api/connections/tiendanube/disconnect'); } catch (e) {}
    tnZoneLoad();
  };
}

// Zona Ads (LOTE RECONEXION-ADS): el estado real de la conexión
// publicitaria — la misma información y el mismo botón que la
// tarjeta del tab Ads — leído del payload liviano de siempre
// (GET /api/ads/config: conexion + connect_url). Es donde el
// cliente busca primero su conexión (evidencia del dueño, 19/11:
// «no hay conexion de ads!»).
async function adsZoneLoad() {
  const zone = $('#adsZone');
  if (!zone) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  let cfg = null;
  try { cfg = await api.get('/api/ads/config'); } catch (e) { /* queda el fallback */ }
  if (!cfg || !cfg.ok) { zone.innerHTML = `<p class="hint">${en ? 'Could not load the status of your ad connection.' : 'No se pudo cargar el estado de tu conexión publicitaria.'}</p>`; return; }
  const cx = cfg.conexion || null;
  const url = cfg.connect_url || '';
  const abrir = () => {
    if (!url) { const m = $('#adsMsg'); if (m) m.innerHTML = `<div class="err">${en ? 'The connection is not available right now. Try again in a moment.' : 'La conexión no está disponible ahora. Probá de nuevo en un momento.'}</div>`; return; }
    const dest = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'next=' + encodeURIComponent('/#/app/ajustes');
    // (LOTE CONEXION-DESDE-LA-FILA) Estampa del intento: si la
    // vuelta del diálogo cae en el navegador y no en la app, el
    // cliente vuelve a mano y la zona le ofrece retomar (abajo).
    const ir = () => { try { localStorage.setItem('pz_ads_attempt_at', String(Date.now())); } catch (e) {} location.href = dest; };
    if (typeof pzConectarConAviso === 'function') {
      pzConectarConAviso(ir, () => {});
    } else { ir(); }
  };
  if (cx && (cx.page_id || cx.ig_id || cx.ad_account_id)) {
    const partes = [];
    if (cx.page_name || cx.page_id) partes.push(`${en ? 'Page' : 'Página'} <b>${esc(cx.page_name || cx.page_id)}</b>`);
    if (cx.ig_username) partes.push(`Instagram <b>@${esc(cx.ig_username)}</b>`);
    else if (cx.ig_id) partes.push(`Instagram <b>${esc(cx.ig_id)}</b>`);
    if (cx.ad_account_name || cx.ad_account_id) partes.push(`${en ? 'ad account' : 'cuenta publicitaria'} <b>${esc(cx.ad_account_name || cx.ad_account_id)}</b>`);
    const falta = !cx.ad_account_id;
    zone.innerHTML = `<div class=\"set-row\"><div><div class=\"t\">${en ? 'Ad connection' : 'Conexión publicitaria'}</div>
      <div class=\"d\">${pzIc('checkCircle', 15)} ${en ? 'Connected' : 'Conectado'}: ${partes.join(' · ')}${falta ? (en ? ' — <b>the ad account is missing</b>' : ' — <b>falta la cuenta publicitaria</b>') : ''}</div>
      <div class=\"hint\" style=\"margin-top:6px\">${pzIc('lock', 15)} ${en ? 'You sign in with the official Meta login. We never see or store your password.' : 'Entrás con el login oficial de Meta. Nunca vemos ni guardamos tu contraseña.'}</div></div>
      <div style=\"display:flex;gap:8px;flex-wrap:wrap;flex:none\"><button class=\"btn btn-soft btn-sm\" id=\"btnAdsConn\">${falta ? (en ? 'Connect my ad account' : 'Conectar mi cuenta publicitaria') : (en ? 'Change connection' : 'Cambiar conexión')}</button><button class=\"btn btn-danger btn-sm\" id=\"btnAdsDisc\">${(typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Disconnect' : 'Desconectar'}</button></div></div>`;
  } else {
    zone.innerHTML = `<div class="set-row"><div><div class="t">${en ? 'Your ad account' : 'Tu cuenta publicitaria'}</div>
      <div class="d">${en ? 'You have not connected the account your boosts run from in Meta yet.' : 'Todavía no conectaste la cuenta con la que salen tus impulsos en Meta.'}</div>
      <div class="hint" style="margin-top:6px">${pzIc('lock', 15)} ${en ? 'You sign in with the official Meta login. We never see or store your password.' : 'Entrás con el login oficial de Meta. Nunca vemos ni guardamos tu contraseña.'}</div></div>
      <button class="btn btn-primary btn-sm" id="btnAdsConn" style="flex:none">${en ? 'Connect my ad account' : 'Conectar mi cuenta publicitaria'}</button></div>`;
  }
  // (LOTE CONEXION-DESDE-LA-FILA) Rescate en la app: intento
  // reciente + vuelta sin resultado + cuenta todavía sin conectar
  // ⇒ la zona ofrece «Seguir conectando» en un toque, en vez de
  // dejar al cliente adivinando si conectó. Con la conexión hecha
  // la estampa se limpia; sin intento reciente, la zona queda
  // exactamente como siempre.
  let intentoAds = 0;
  try { intentoAds = Number(localStorage.getItem('pz_ads_attempt_at') || 0) || 0; } catch (e) {}
  if (cx && (cx.page_id || cx.ig_id || cx.ad_account_id)) {
    try { localStorage.removeItem('pz_ads_attempt_at'); } catch (e) {}
  } else if (intentoAds && (Date.now() - intentoAds) < 2 * 60 * 60 * 1000) {
    zone.insertAdjacentHTML('beforeend', `<div class="hint" style="margin-top:10px">${en ? 'Came back from Meta and it still shows unconnected?' : '¿Volviste de Meta y todavía figura sin conectar?'} <button type="button" class="btn btn-soft btn-sm" id="btnAdsRetomar">${en ? 'Keep connecting' : 'Seguir conectando'}</button></div>`);
    const br = $('#btnAdsRetomar');
    if (br) br.onclick = abrir;
  }
  // (LOTE ADS-PREGUNTAS) El botón de info de la guía «sin cuenta»,
  // en los dos estados de la conexión (conectada o no): la MISMA
  // guía de la hoja de impulso — pzAdsGuiaSinCuentaHTML, una sola
  // fuente de texto — desplegada acá mismo con pzAdsGuiaToggle.
  const enAds = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  zone.insertAdjacentHTML('beforeend', `<div style="margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" onclick="pzAdsGuiaToggle(this)">${enAds ? 'No Meta account yet? Step-by-step guide' : '¿No tenés cuenta en Meta? Te guío paso a paso'}</button><div class="ads-guia-slot" style="display:none"></div></div>`);
  const bc = $('#btnAdsConn');
  if (bc) bc.onclick = abrir;
  const bdAds = $('#btnAdsDisc');
  if (bdAds) bdAds.onclick = async () => {
    const enD = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    if (!confirm(enD
      ? 'Disconnect your ad account from Posty?\n\nBoosts already running keep going in Meta. Posty won\'t be able to create new boosts until you reconnect.'
      : '¿Desconectar tu cuenta publicitaria de Posty?\n\nLos impulsos que ya están corriendo siguen en Meta. Posty no va a poder crear impulsos nuevos hasta que la vuelvas a conectar.')) return;
    try {
      await api.post('/api/ads/disconnect');
    } catch (e) {
      const m = $('#adsMsg');
      if (m) m.innerHTML = `<div class="err">${pzIc('reject', 13)} ${enD ? 'Could not disconnect: ' : 'No se pudo desconectar: '}${esc(e.message || (enD ? 'try again' : 'probá de nuevo'))}</div>`;
      return;
    }
    try { await refreshSession(true); } catch (e) {}
    try { render(); } catch (e) { adsZoneLoad(); }
  };
}

// (LOTE ADS-PREGUNTAS) Despliega la guía «sin cuenta en Meta» en
// Ajustes → Conexiones → Publicidad en Meta: el contenido sale de
// pzAdsGuiaSinCuentaHTML (app.js — la misma guía de la hoja de
// impulso, una sola fuente de texto).
function pzAdsGuiaToggle(btn) {
  const slot = btn && btn.parentElement ? btn.parentElement.querySelector('.ads-guia-slot') : null;
  if (!slot) return;
  if (slot.style.display !== 'none' && slot.innerHTML) { slot.style.display = 'none'; return; }
  slot.innerHTML = (typeof pzAdsGuiaSinCuentaHTML === 'function') ? pzAdsGuiaSinCuentaHTML() : '';
  slot.style.display = slot.innerHTML ? 'block' : 'none';
}

// v186: galería "${pzIc('palette', 16)} Estilos de tus posteos" — muestras fieles (mismo motor
// de composición que los posteos) y hasta 3 favoritos persistidos. Todo
// opcional: sin favoritos, Posty elige como siempre.
// --- 📝 MEMORIA DE GUSTOS: «Lo que aprendí de vos» (GET /api/gustos) ---
async function gustosZoneLoad() {
  const zone = document.getElementById('gustosZone');
  if (!zone) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  let data = null;
  try { data = await api.get('/api/gustos'); } catch (e) { /* queda el fallback */ }
  const list = (data && Array.isArray(data.gustos)) ? data.gustos : [];
  if (!list.length) {
    zone.innerHTML = `<p class="hint">${en ? "I haven't learned any of your tastes yet. Correct me twice the same way and I'll offer to note it in the chat — or just tell me («no hashtags», «short texts») and I note it right away." : 'Todavía no aprendí ningún gusto tuyo. Cuando me corrijas dos veces lo mismo, te propongo anotarlo en el chat — y si me lo pedís directo («sin hashtags», «textos cortos»), lo anoto al instante.'}</p>`;
    return;
  }
  zone.innerHTML = list.map(g => `
    <div class="set-row" style="align-items:flex-start">
      <div><div class="t">${esc(g.label || '')}</div>
      <div class="d">${esc(g.origen_label || '')}${g.ejemplo ? `<br><span style="color:var(--dim)">«${esc(String(g.ejemplo).slice(0, 90))}»</span>` : ''}</div>
      ${g.estado === 'pausa_regla' ? `<div class="hint" style="margin-top:4px;color:#B3402E">⏸ ${en ? 'paused by a quality rule' : 'en pausa por regla de calidad'}: ${esc(g.regla || '')} — ${en ? 'the rule wins' : 'la regla manda'}</div>` : ''}</div>
      <button class="btn btn-danger btn-sm" style="flex:none" data-gusto-del="${esc(g.id)}">${pzIc('trash', 18)} ${en ? 'Delete' : 'Borrar'}</button>
    </div>`).join('');
  zone.querySelectorAll('[data-gusto-del]').forEach(b => {
    b.onclick = async () => {
      if (!confirm(en ? 'Delete this taste?' : '¿Borrar este gusto?')) return;       b.disabled = true;
      try { await api.delete('/api/gustos/' + encodeURIComponent(b.dataset.gustoDel)); } catch (e) {}
      gustosZoneLoad();
    };
  });
}

async function styleGalleryLoad() {
  const box = document.getElementById('styleGallery');
  if (!box) return;
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  const msg = document.getElementById('styleFavMsg');
  let data = null;
  try { data = await api.get('/api/image-styles'); } catch (e) {}
  const rec = (data && data.recommended) || [];
  let favs = ((data && data.favorites) || []).slice();
  if (!rec.length) {
    box.innerHTML = `<div style="color:var(--mut);font-size:12.5px">${en ? 'No styles to show you for now — Posty keeps choosing for you' : 'Por ahora no hay estilos para mostrarte — Posty sigue eligiendo por vos'}</div>`;
    return;
  }
  const paint = () => {
    box.innerHTML = '<div class="sgal-grid">' + rec.map((s) => {
      const on = favs.includes(s.code);
      return `<div class="sgal-card${on ? ' on' : ''}">
        <img class="sgal-img" src="/api/style-sample?style=${encodeURIComponent(s.code)}" alt="${en ? 'Sample of the style' : 'Muestra del estilo'} ${esc(s.name)}" loading="lazy" onerror="this.style.opacity='0'">
        <div class="sgal-name">${esc(s.name)}</div>
        <button type="button" class="sgal-btn" data-sgal-code="${esc(s.code)}">${on ? (pzIc('starFill', 18) + ' ' + (en ? 'Favorite' : 'Favorito')) : (pzIc('star', 18) + ' ' + (en ? 'Mark as favorite' : 'Marcar favorito'))}</button>
      </div>`;
    }).join('') + '</div>';
    box.querySelectorAll('[data-sgal-code]').forEach((b) => { b.onclick = () => toggle(b.getAttribute('data-sgal-code')); });
  };
  const toggle = async (code) => {
    let next;
    if (favs.includes(code)) next = favs.filter((c) => c !== code);
    else {
      if (favs.length >= 3) { if (msg) msg.textContent = en ? 'Up to 3 favorites — remove one to swap in another.' : 'Hasta 3 favoritos — sacá uno para cambiarlo por otro.'; return; }
      next = favs.concat([code]);
    }
    try {
      const r = await api.put('/api/style-favorites', { favorites: next });
      if (r && r.ok) {
        favs = r.favorites || next;
        if (msg) msg.innerHTML = favs.length ? `${pzIc('star', 15)} ${en ? 'Saved: your new posts will prefer these styles.' : 'Guardado: tus posteos nuevos van a preferir estos estilos.'}` : (en ? 'Done: no favorites, Posty chooses for you' : 'Listo: sin favoritos, Posty elige por vos');
        paint();
      } else if (msg) msg.textContent = en ? 'Could not save — try again.' : 'No se pudo guardar — probá de nuevo.';
    } catch (e) { if (msg) msg.textContent = en ? 'Could not save — try again.' : 'No se pudo guardar — probá de nuevo.'; }
  };
  paint();
}

// --- Compartir mi semana (v398): link público firmado de solo lectura ---
// (LOTE AJUSTES-SIMPLE) ¿El celu tiene suscripción NATIVA (apns/fcm)?
// Una suscripción web NO cuenta: no debe esconder el botón nativo.
// Sin campo (servidor viejo) o sin prefs: false -> fail-open, botón visible.
function ajPushNativeOn(r) {
  try {
    if (r && typeof r.has_native_push_sub === 'boolean') return r.has_native_push_sub;
  } catch (e) {}
  return false;
}

// (AJUSTES-CARPETAS) Menú estilo Instagram: cada sección vive en su propia
// pantalla de detalle dentro de #ajDetail; ajNav muestra una y oculta el
// menú, y el botón ‹ vuelve al menú navegando por hash (#/app/ajustes).
// Las filas del menú navegan por hash
// (#/app/ajustes?plan=1, ...) y ajustesView ya nace en la pantalla destino
// cuando la URL trae el deep-link, sin flash.
const AJ_SECCIONES = ['notif', 'plan', 'auto', 'ritmo', 'horario', 'conex', 'marca', 'pagina', 'contacto', 'avanzado'];
function ajNav(id) {
  if (!id || AJ_SECCIONES.indexOf(id) === -1) return;
  const menu = document.getElementById('ajMenu');
  const det = document.getElementById('ajDetail');
  if (!menu || !det) return;
  menu.hidden = true; det.hidden = false;
  AJ_SECCIONES.forEach((s) => { const c = document.getElementById('ajsec-' + s); if (c) c.hidden = (s !== id); });
  const av = document.getElementById('ajsec-avanzado');
  if (av && id === 'avanzado') av.open = true;
  try { window.scrollTo(0, 0); } catch (e) {}
}
// Compat: antes las secciones se plegaban en la misma página (AJ_FOLDABLE);
// ahora cada una abre su pantalla de detalle. ajFoldAbrir sigue siendo la
// puerta que usan los deep-links de bindSettings y app.js (tras pagar, abre
// Mi plan). ajFoldInit ya no pliega nada: queda como no-op para no romper
// a quien la llama.
const AJ_FOLDABLE = ['negocio', 'plan', 'auto', 'conex', 'marca', 'pagina'];
function ajFoldAbrir(id) { ajNav(id); }
function ajFoldInit() {}

// (LOTE BORRADO-DE-CUENTA-EN-LA-APP · Guideline 5.1.1(v)) Eliminar mi
// cuenta desde Ajustes → Mi plan: un toque abre la explicación, la
// confirmación es escribir la palabra (ELIMINAR / DELETE) y el borrado lo
// ejecuta POST /api/account/delete. Al terminar, la sesión queda cerrada
// y la pantalla de confirmación lleva a la puerta de entrada.
function pzDelAccEn() { return (typeof ME !== 'undefined' && ME && ME.lang === 'en'); }
function pzDelAccAbrir() {
  const zone = document.getElementById('delAccZone');
  if (!zone) return;
  const en = pzDelAccEn();
  const word = en ? 'DELETE' : 'ELIMINAR';
  const planActivo = (typeof ME !== 'undefined' && ME && ME.plan_status === 'active');
  zone.innerHTML = `
    <div style="margin-top:14px;border:1px solid var(--line);border-radius:12px;padding:14px;background:#fff">
      <p style="font-size:12.5px;color:var(--mut);line-height:1.6;margin-bottom:10px">${en
        ? 'This deletes your account and everything Posty stores about your business: your profile, your posts and drafts, your photos and designs, your connections (Instagram, Google, TikTok) and your conversations with Posty. Anything already posted to your Instagram stays there — we don\'t touch it. We only keep, without your name or email, the minimum billing record the law requires us to keep. This can\'t be undone.'
        : 'Esto borra tu cuenta y todo lo que Posty guarda de tu negocio: tu perfil, tus posteos y borradores, tus fotos y diseños, tus conexiones (Instagram, Google, TikTok) y tus conversaciones con Posty. Lo que ya salió en tu Instagram no se toca: queda publicado en tu cuenta. Solo conservamos, sin tu nombre ni tu email, el registro mínimo de facturación que la ley nos obliga a guardar. No se puede deshacer.'}</p>
      ${planActivo ? `<p style="font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:10px">${en ? 'You have an active subscription: confirming cancels it, and you won\'t be charged again.' : 'Tenés una suscripción activa: al confirmar, se cancela y no se te vuelve a cobrar.'}</p>` : ''}
      <div class="field" style="margin-bottom:10px"><label>${en ? `To confirm, type ${word}` : `Para confirmar, escribí ${word}`}</label><input id="delAccWord" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="${word}"></div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <button class="btn btn-danger" id="btnDelAccGo" type="button" disabled style="opacity:.45">${en ? 'Delete my account for good' : 'Eliminar mi cuenta para siempre'}</button>
        <button class="btn btn-ghost btn-sm" id="btnDelAccCancel" type="button">${en ? 'Keep my account' : 'Mejor no'}</button>
      </div>
      <div class="err" id="delAccErr" style="display:none;margin-top:10px"></div>
    </div>`;
  const inp = document.getElementById('delAccWord');
  const go = document.getElementById('btnDelAccGo');
  if (inp && go) inp.addEventListener('input', () => {
    const okWord = inp.value.trim().toUpperCase() === word;
    go.disabled = !okWord;
    go.style.opacity = okWord ? '1' : '.45';
  });
  const cancel = document.getElementById('btnDelAccCancel');
  if (cancel) cancel.onclick = () => { zone.innerHTML = ''; };
  if (go) go.onclick = pzDelAccEjecutar;
  if (inp) inp.focus();
}
async function pzDelAccEjecutar() {
  const en = pzDelAccEn();
  const go = document.getElementById('btnDelAccGo');
  const err = document.getElementById('delAccErr');
  if (go) { go.disabled = true; go.textContent = en ? 'Deleting…' : 'Eliminando…'; }
  try {
    await api.post('/api/account/delete', { confirm: true });
  } catch (e) {
    if (err) {
      err.style.display = 'block';
      err.textContent = (e && e.data && (e.data.code === 'protected' || e.data.code === 'guest'))
        ? (en ? 'This account can\'t be deleted from the app.' : 'Esta cuenta no se puede eliminar desde la app.')
        : (en ? 'We couldn\'t delete your account. Please try again in a bit.' : 'No pudimos eliminar tu cuenta. Probá de nuevo en un rato.');
    }
    if (go) { go.disabled = false; go.textContent = en ? 'Delete my account for good' : 'Eliminar mi cuenta para siempre'; }
    return;
  }
  pzDelAccListo(en);
}
function pzDelAccListo(en) {
  // Sesión cerrada en el servidor por el propio endpoint: acá se limpia el
  // estado local igual que al salir (doLogout) y se muestra la
  // confirmación antes de volver a la puerta de entrada.
  try { ME = null; } catch (e) {}
  try { pzInicioSnapClear(); } catch (e) {}
  try { PROFILE = null; } catch (e) {}
  try { sessionStorage.removeItem('posta_return_to'); } catch (e) {}
  try { localStorage.removeItem('pz-native-token'); } catch (e) {}
  const ov = document.createElement('div');
  ov.id = 'delAccOk';
  ov.setAttribute('style', 'position:fixed;inset:0;z-index:9999;background:#F2F9FD;display:flex;align-items:center;justify-content:center;padding:24px');
  ov.innerHTML = `<div style="max-width:420px;text-align:center">
      <div style="font-size:22px;font-weight:800;color:#0A1E33;margin-bottom:10px">${en ? 'Your account was deleted' : 'Tu cuenta fue eliminada'}</div>
      <p style="font-size:14px;color:#47617A;line-height:1.6;margin-bottom:20px">${en ? 'Everything about your business in Posty was erased, and your session is closed. Thanks for being here.' : 'Se borró todo lo de tu negocio en Posty y tu sesión quedó cerrada. Gracias por haber estado.'}</p>
      <button class="btn btn-primary" id="delAccOkBtn" type="button">${en ? 'Got it' : 'Entendido'}</button>
    </div>`;
  document.body.appendChild(ov);
  const b = document.getElementById('delAccOkBtn');
  if (b) b.onclick = () => { try { ov.remove(); } catch (e) {} location.hash = '#/login'; if (typeof render === 'function') render(); };
}

function bindSettings() {
  const enB = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  // (ARMA TODO ítem 1) plan=error ya se mostró en ajustesView: limpiamos el
  // parámetro para que un refresh no resucite el aviso. Diferido a propósito:
  // render() usa el MISMO parámetro, apenas después de bindApp, para abrir la
  // sección Mi plan y scrollear hasta ella (su timeout es de 80 ms).
  try {
    const _pqErr = new URLSearchParams(location.hash.split('?')[1] || '');
    if (_pqErr.get('plan') === 'error') setTimeout(() => { try { if ((location.hash || '').indexOf('plan=error') > -1) history.replaceState(null, '', location.pathname + '#/app/ajustes'); } catch (e) {} }, 400);
  } catch (e) {}
  // Los deep-links (?plan, ?ig, ...) abren la pantalla de detalle destino
  // vía ajFoldAbrir. (?plan_sel= también aterriza en Mi plan; la zona del
  // plan sigue leyendo plan_sel para preseleccionar el tier.)
  const ajDeepSec = () => {
    try {
      const pq = new URLSearchParams(location.hash.split('?')[1] || '');
      if (pq.get('plan')) return 'plan';
      if (pq.get('plan_sel')) return 'plan';
      if (pq.get('ig') || pq.get('tiktok') || pq.get('google') || pq.get('tn')) return 'conex';
      if (pq.get('conex')) return 'conex';
      if (pq.get('auto')) return 'auto';
      if (pq.get('ritmo')) return 'ritmo';
      if (pq.get('horario')) return 'horario';
      if (pq.get('avisos')) return 'notif';
      if (pq.get('notif')) return 'notif';
      if (pq.get('pagina')) return 'pagina';
      if (pq.get('estilos') || pq.get('marca')) return 'marca';
      if (pq.get('referidos')) return 'referidos';
      if (pq.get('contacto')) return 'contacto';
      if (pq.get('avanzado')) return 'avanzado';
    } catch (e) {}
    return '';
  };
  try { ajFoldInit(); } catch (e) {}
  const ajDeep = ajDeepSec();
  // (REDISEÑO SIMPLE RS-1) ?referidos=1 ya no abre una sección (se eliminó):
  // abre la hoja de referidos del shell. El resto sigue abriendo su detalle.
  if (ajDeep === 'referidos') setTimeout(() => { try { rsShareOpen(); } catch (e) {} }, 120);
  else if (ajDeep) setTimeout(() => { try { ajFoldAbrir(ajDeep); } catch (e) {} }, 120);
  const ajBack = document.getElementById('ajBackBtn');
  if (ajBack) ajBack.onclick = () => { location.hash = '#/app/ajustes'; };
  // (LOTE BORRADO-DE-CUENTA-EN-LA-APP) Botón «Eliminar mi cuenta» (Mi plan).
  const btnDelAcc = document.getElementById('btnDelAcc');
  if (btnDelAcc) btnDelAcc.onclick = pzDelAccAbrir;
  document.querySelectorAll('[data-ajnav]').forEach((b) => { b.onclick = () => { location.hash = '#/app/ajustes?' + b.dataset.ajnav + '=1'; }; });
  // (REDISEÑO SIMPLE RS-1 · mock v7) Vista plana: idioma + saldo.
  // Idioma: POST /api/settings/language y recarga (toda la UI localiza desde ME.lang).
  const rsLangBtn = document.getElementById('rsLangBtn');
  if (rsLangBtn) rsLangBtn.onclick = async () => {
    const cur = (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'en' : 'es';
    const next = cur === 'en' ? 'es' : 'en';
    rsLangBtn.disabled = true;
    try {
      const r = await api.post('/api/settings/language', { lang: next });
      if (r && r.ok) { try { toast(next === 'en' ? 'Language: English' : 'Idioma: Español'); } catch (e) {} location.reload(); return; }
      alert(enB ? 'I could not change it' : 'No pude cambiarlo');
    } catch (e) { alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
    rsLangBtn.disabled = false;
  };
  // Saldo para impulsar (billetera de ads, USD): GET /api/ads/config.
  (async () => {
    const el = document.getElementById('rsSaldoVal');
    if (!el) return;
    const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    try {
      const cfg = await api.get('/api/ads/config');
      const bal = Number((cfg && cfg.balance_cents) || 0) / 100;
      // (AJUSTES-TRES-BLOQUES) La fila ya se llama «Saldo para impulsar»:
      // el valor es solo el monto, como en la forma aprobada.
      el.textContent = '$' + bal.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      // (LOTE RECONEXION-ADS) La fila de Publicidad del menú de
      // Conexiones se llena con la misma respuesta: el @ que quedó
      // en la conexión publicitaria, o «Sin conectar».
      const rsAdsVal = document.getElementById('rsAdsVal');
      const rsAdsChip = document.getElementById('rsAdsChip');
      if (rsAdsVal && rsAdsChip) {
        const cxA = (cfg && cfg.conexion) || null;
        if (cxA && (cxA.ig_username || cxA.page_name || cxA.ad_account_id)) {
          rsAdsVal.textContent = cxA.ig_username ? ('@' + cxA.ig_username) : (cxA.page_name || (en ? 'Connected' : 'Conectada'));
          rsAdsChip.textContent = en ? 'Connected' : 'Conectado';
          rsAdsChip.className = 'st st-ok';
        } else {
          rsAdsVal.textContent = en ? 'Not connected' : 'Sin conectar';
          rsAdsChip.textContent = en ? 'Not connected' : 'Sin conectar';
          rsAdsChip.className = 'st st-off';
        }
      }
    } catch (e) { el.textContent = '—'; }
  })();
  try { ttZoneLoad(); } catch (e) {}
  try { ggZoneLoad(); } catch (e) {}
  try { tnZoneLoad(); } catch (e) {}
  try { adsZoneLoad(); } catch (e) {}
  try { styleGalleryLoad(); } catch (e) {}
  try { gustosZoneLoad(); } catch (e) {}
  // (fix chunk-ajustes v487) La caja Gesty vive en #gzAjustesBox (arriba, en ajustesView):
  // gzAjustesFill la llena con Tipo/Conexiones/Bloqueos (lote ajustes-simple-2:
  // sin upsell: sin Gesty contratado ni en prueba, la caja queda vacía).
  // POSTY SOLO (TestFlight build 4): sin caja Gesty ni upsell en Ajustes.
  // --- Página pública del negocio (v169) ---
  const btnCopyPage = $('#btnCopyPage');
  if (btnCopyPage) btnCopyPage.onclick = async () => {
    const slug = (($('#s_slug') && $('#s_slug').value.trim()) || (PROFILE && PROFILE.page_slug) || '');
    const url = 'https://postycommunitymanager.com/p/' + slug.replace(/^\/+/, '');
    try { await navigator.clipboard.writeText(url); btnCopyPage.innerHTML = pzIc('checkCircle', 15) + (enB ? ' Copied!' : ' ¡Copiado!'); setTimeout(() => { btnCopyPage.innerHTML = pzIc('copy', 15) + (enB ? ' Copy link' : ' Copiar link'); }, 1800); }
    catch (e) { window.prompt(enB ? 'Copy your link:' : 'Copiá tu link:', url); }
  };
  const btnSavePage = $('#btnSavePage');
  if (btnSavePage) btnSavePage.onclick = async () => {
    const msg = $('#pageMsg');
    btnSavePage.disabled = true;
    try {
      await api.put('/api/profile', {
        whatsapp: $('#s_whats') ? $('#s_whats').value : '',
        page_slug: $('#s_slug') ? $('#s_slug').value : '',
        page_enabled: $('#s_pageon') ? $('#s_pageon').checked : true,
      });
      PROFILE = await api.get('/api/profile');
      if ($('#s_slug') && PROFILE.page_slug) $('#s_slug').value = PROFILE.page_slug;
      const pv = $('#pagePreviewLink'); if (pv && PROFILE.page_slug) pv.href = '/p/' + PROFILE.page_slug;
      if (msg) msg.innerHTML = '<span style="color:var(--cel);font-size:12.5px">' + pzIc('checkCircle', 15) + (enB ? ' Page saved!' : ' ¡Página guardada!') + '</span>';
    } catch (e) {
      if (msg) msg.innerHTML = '<span style="color:#c0392b;font-size:12.5px">' + esc((e && e.message) || (enB ? 'Could not save' : 'No se pudo guardar')) + '</span>';
    }
    btnSavePage.disabled = false;
  };
  // (LOTE AJUSTES-CONTACTO) Botón «¿Algo no funciona? Contactanos»: un
  // campo y enviar. El mensaje abre un caso de soporte (POST
  // /api/soporte/contacto) y el cliente ve la confirmación en el acto.
  // Sin texto no se envía nada. Doble toque no duplica el caso (el
  // servidor devuelve el mismo caso por dedup_key).
  const btnContactoEnviar = $('#btnContactoEnviar');
  if (btnContactoEnviar) btnContactoEnviar.onclick = async () => {
    const ta = $('#s_contactoTexto'); const msg = $('#contactoMsg'); const okBox = $('#contactoOk');
    const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    const texto = ((ta && ta.value) || '').trim();
    if (okBox) okBox.style.display = 'none';
    if (!texto) { if (msg) msg.textContent = en ? 'Tell us what happened first.' : 'Contanos qué te pasa primero.'; return; }
    btnContactoEnviar.disabled = true;
    if (msg) msg.textContent = '';
    try {
      const r = await api.post('/api/soporte/contacto', { texto });
      if (r && r.ok) {
        if (ta) ta.value = '';
        if (okBox) okBox.style.display = '';
        if (msg) msg.textContent = '';
      } else {
        if (msg) msg.textContent = en ? 'We could not send it. Try again.' : 'No se pudo enviar. Probá de nuevo.';
      }
    } catch (e) {
      if (msg) msg.textContent = en ? 'We could not send it. Try again.' : 'No se pudo enviar. Probá de nuevo.';
    }
    btnContactoEnviar.disabled = false;
  };
  // v282: "Tus números" salió de Ajustes — vive en su pantalla propia (tab
  // numeros → statsView/bindStats en app.js). Acá ya no se bindea stats.
  // Resumen de estado en el título de "🚀 Posty en automático" (v257): se pinta
  // recién cuando AMBOS toggles cargaron su estado real; si algo falla, no se muestra nada.
  let __apOn = null, __awOn = null;
  let __pausedAll = false;
  const fmtPauseAt = (iso) => { try { let s = String(iso || '').trim().replace(' ', 'T'); if (!s) return ''; if (!/[zZ]$/.test(s) && !/[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z'; const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString(enB ? 'en-US' : 'es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  const paintAjStAuto = () => { try { const el = $('#ajStAuto'); if (!el || __apOn === null || __awOn === null) return; el.textContent = (__apOn && __awOn) ? (enB ? 'On' : 'Activado') : (!__apOn && !__awOn) ? (enB ? 'Off' : 'Desactivado') : (enB ? 'Partial' : 'Parcial'); const em = $('#ajStAutoMenu'); if (em) em.textContent = el.textContent; } catch (e) {} };
  // --- Autopiloto (4 puntos, 2026-10-02) ---
  const btnAp = $('#btnAutopilotToggle');
  if (btnAp) {
    const loadAp = async () => {
      try {
        const r = await api.get('/api/autopilot');
        const on = !!(r && r.enabled);
        __apOn = on; paintAjStAuto();
        btnAp.disabled = false;
        btnAp.innerHTML = on ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
        btnAp.classList.toggle('btn-primary', !on);
        const demoOn = !!((typeof SETTINGS !== 'undefined' && SETTINGS && SETTINGS.demo_mode));
        $('#autopilotStatus').textContent = on
          ? (demoOn
            ? (enB ? 'Your posts go out on their own — but you are in Demo mode: for now they are simulated, nothing real goes out until you connect your Instagram.' : 'Tus posteos salen solos — pero estás en modo Demo: por ahora se simulan, no sale nada real hasta que conectes tu Instagram.')
            : (enB ? 'Your posts go out on their own. I let you know 30 min before each one, in case you want to stop it.' : 'Tus posteos salen solos. Te aviso 30 min antes de cada uno, por si querés frenarlo.'))
          : (enB ? 'Manual mode: nothing is posted without your approval.' : 'Modo manual: nada se publica sin tu aprobación.');
        $('#autopilotInfo').textContent = on
          ? (enB ? 'The quality filter checks each post before scheduling it: valid image, a caption with content, hashtags and that it is not a duplicate.' : 'El filtro de calidad chequea cada posteo antes de programarlo: imagen válida, caption con contenido, hashtags y que no sea duplicado.')
          : (enB ? 'When you turn it on, new weeks are scheduled on their own. What you already scheduled by hand is untouched.' : 'Al activarla, las semanas nuevas se programan solas. Lo ya programado a mano no se toca.');
        // Aviso pre-publicación (30 min): el server lo soporta desde siempre
        // (POST /api/autopilot/pre-notify) pero la UI no lo exponía. En nivel 1
        // es obligatorio (el server lo reporta siempre en true): se muestra
        // activado y bloqueado, con la explicación.
        const btnPn = $('#btnPreNotifyToggle');
        if (btnPn) {
          const pnOn = !!(r && r.pre_notify);
          const pnSt = $('#preNotifyStatus');
          if (((r && r.trust_level) || 0) >= 2) {
            btnPn.disabled = false;
            btnPn.innerHTML = pnOn ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
            btnPn.classList.toggle('btn-primary', !pnOn);
            if (pnSt) pnSt.textContent = pnOn ? (enB ? 'I let you know 30 min before each automatic post.' : 'Te aviso 30 min antes de cada publicación automática.') : (enB ? 'No heads-up: automatic posts go straight out.' : 'Sin aviso: los posteos automáticos salen directo.');
            btnPn.onclick = async () => {
              // (LOTE PRECARGA-TOTAL) Optimista: se da vuelta en el acto y
              // el POST confirma por detrás; loadAp reconcilia o restaura.
              if (btnPn.dataset.busy) return;
              const nextPn = !pnOn;
              btnPn.innerHTML = nextPn ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
              btnPn.classList.toggle('btn-primary', !nextPn);
              if (pnSt) pnSt.textContent = nextPn ? (enB ? 'I let you know 30 min before each automatic post.' : 'Te aviso 30 min antes de cada publicación automática.') : (enB ? 'No heads-up: automatic posts go straight out.' : 'Sin aviso: los posteos automáticos salen directo.');
              btnPn.dataset.busy = '1';
              try {
                const rr = await api.post('/api/autopilot/pre-notify', { enabled: nextPn });
                await loadAp();
                if (!(rr && rr.ok)) alert(enB ? 'I could not change it' : 'No pude cambiarlo');
              } catch (e) { try { await loadAp(); } catch (e2) {} alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
              delete btnPn.dataset.busy;
            };
          } else {
            btnPn.disabled = true;
            btnPn.innerHTML = pzDot('#22A06B', 12) + (enB ? ' On' : ' Activado');
            if (pnSt) pnSt.textContent = enB ? 'At your level the heads-up is mandatory: it is your emergency brake before each post.' : 'En tu nivel el aviso es obligatorio: es tu freno de emergencia antes de cada publicación.';
          }
          // (REDISEÑO SIMPLE RS-1) Chip "Avisos" de la vista plana: mismo estado.
          const rsAv = document.getElementById('rsAvisosChip');
          if (rsAv) { rsAv.textContent = pnOn ? ((typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Active' : 'Activo') : ((typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Off' : 'Apagado'); rsAv.classList.toggle('st-ok', pnOn); rsAv.classList.toggle('st-off', !pnOn); }
        }
        // ⏸ Pausar todo (v283): el estado sale de este mismo GET (paused /
        // paused_at / paused_count). Mientras dura la pausa, el estado del
        // autopiloto NO promete "salen solos": dice la verdad.
        __pausedAll = !!r.paused;
        const btnPause = $('#btnPauseAll');
        if (btnPause) {
          btnPause.disabled = false;
          btnPause.textContent = r.paused ? (enB ? '▶️ Resume everything' : '▶️ Reanudar todo') : (enB ? '⏸ Pause everything' : '⏸ Pausar todo');
          btnPause.classList.toggle('btn-primary', !!r.paused);
          const pSt = $('#pauseStatus');
          if (pSt) {
            if (r.paused) {
              const f = fmtPauseAt(r.paused_at);
              pSt.textContent = enB ? `Everything paused${f ? ' since ' + f : ''} — nothing will go out until you resume.${r.paused_count ? ` ${r.paused_count} post${r.paused_count === 1 ? '' : 's'} in draft, waiting for you.` : ''}` : `Todo pausado${f ? ' desde el ' + f : ''} — nada va a salir hasta que reanudes.${r.paused_count ? ` ${r.paused_count} posteo${r.paused_count === 1 ? '' : 's'} en borrador, esperándote.` : ''}`;
            } else pSt.textContent = '';
          }
        }
        if (r.paused) {
          const apSt = $('#autopilotStatus');
          if (apSt) apSt.textContent = enB ? '⏸ Everything is paused: nothing will go out until you resume.' : '⏸ Todo está pausado: nada va a salir hasta que reanudes.';
          const aws = $('#autoWeekStatus'); if (aws && __awOn) aws.textContent = `${pzIc('pause', 15)} ${enB ? 'Paused: your week is not built while everything is paused.' : 'En pausa: tu semana no se arma mientras esté todo pausado.'}`;
        }
      } catch (e) {
        btnAp.textContent = 'Error';
      }
    };
    btnAp.onclick = async () => {
      // (LOTE PRECARGA-TOTAL) Optimista: el botón y su estado se dan vuelta
      // EN EL ACTO con el estado conocido (__apOn, el que loadAp pintó); el
      // POST confirma por detrás y loadAp reconcilia con la verdad del
      // servidor. Si el servidor rechaza, loadAp restaura lo que había y
      // el aviso lo dice: nunca queda pintado algo que no se confirmó.
      if (btnAp.dataset.busy) return;
      if (__apOn === null) {
        // Sin estado conocido todavía (loadAp no volvió): el camino viejo.
        try {
          const r = await api.get('/api/autopilot');
          const next = !(r && r.enabled);
          btnAp.disabled = true;
          const r2 = await api.post('/api/autopilot', { enabled: next });
          if (r2 && r2.ok) await loadAp();
          else alert(enB ? 'I could not change it' : 'No pude cambiarlo');
        } catch (e) { alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        btnAp.disabled = false;
        return;
      }
      const next = !__apOn;
      __apOn = next; paintAjStAuto();
      btnAp.innerHTML = next ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
      btnAp.classList.toggle('btn-primary', !next);
      try {
        const demoOn = !!((typeof SETTINGS !== 'undefined' && SETTINGS && SETTINGS.demo_mode));
        $('#autopilotStatus').textContent = next
          ? (demoOn
            ? (enB ? 'Your posts go out on their own — but you are in Demo mode: for now they are simulated, nothing real goes out until you connect your Instagram.' : 'Tus posteos salen solos — pero estás en modo Demo: por ahora se simulan, no sale nada real hasta que conectes tu Instagram.')
            : (enB ? 'Your posts go out on their own. I let you know 30 min before each one, in case you want to stop it.' : 'Tus posteos salen solos. Te aviso 30 min antes de cada uno, por si querés frenarlo.'))
          : (enB ? 'Manual mode: nothing is posted without your approval.' : 'Modo manual: nada se publica sin tu aprobación.');
        $('#autopilotInfo').textContent = next
          ? (enB ? 'The quality filter checks each post before scheduling it: valid image, a caption with content, hashtags and that it is not a duplicate.' : 'El filtro de calidad chequea cada posteo antes de programarlo: imagen válida, caption con contenido, hashtags y que no sea duplicado.')
          : (enB ? 'When you turn it on, new weeks are scheduled on their own. What you already scheduled by hand is untouched.' : 'Al activarla, las semanas nuevas se programan solas. Lo ya programado a mano no se toca.');
      } catch (e) {}
      btnAp.dataset.busy = '1';
      try {
        const r2 = await api.post('/api/autopilot', { enabled: next });
        await loadAp();
        if (!(r2 && r2.ok)) alert(enB ? 'I could not change it' : 'No pude cambiarlo');
      } catch (e) { try { await loadAp(); } catch (e2) {} alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
      delete btnAp.dataset.busy;
    };
    const btnPauseAll = $('#btnPauseAll');
    if (btnPauseAll) {
      btnPauseAll.onclick = async () => {
        // (LOTE PRECARGA-TOTAL) Optimista: la etiqueta se da vuelta en el
        // acto; el POST confirma por detrás y loadAp reconcilia (con la
        // fecha real de pausa cuando aplica). Si el servidor rechaza,
        // loadAp restaura la etiqueta verdadera y el aviso lo dice.
        if (btnPauseAll.dataset.busy) return;
        const pausar = !__pausedAll;
        __pausedAll = pausar;
        btnPauseAll.textContent = pausar ? (enB ? '▶️ Resume everything' : '▶️ Reanudar todo') : (enB ? '⏸ Pause everything' : '⏸ Pausar todo');
        btnPauseAll.classList.toggle('btn-primary', pausar);
        try {
          const pSt = $('#pauseStatus');
          if (pSt) pSt.textContent = pausar ? (enB ? 'Everything paused — nothing will go out until you resume.' : 'Todo pausado — nada va a salir hasta que reanudes.') : '';
        } catch (e) {}
        btnPauseAll.dataset.busy = '1';
        try {
          const r2 = pausar
            ? await api.post('/api/autopilot/pause-all', {})
            : await api.post('/api/autopilot/resume-all', {});
          await loadAp();
          if (!(r2 && r2.ok)) alert(enB ? 'I could not change it' : 'No pude cambiarlo');
        } catch (e) { try { await loadAp(); } catch (e2) {} alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        delete btnPauseAll.dataset.busy;
      };
    }
    loadAp();
  }
  // --- 🔔 Avisos: carta del domingo + posteos fallidos (v283) ---
  // El aviso antes de publicar lo sigue pintando loadAp (su botón vive ahora
  // en esta tarjeta, con los mismos ids: btnPreNotifyToggle/preNotifyStatus).
  const loadNotifyPrefs = async () => {
    // (LOTE PUSH-HORA-ARGENTINA · 2026-12-02) La fila «Notificaciones»
    // del menú y el bloque de la sección muestran el estado REAL DE
    // ESTE DISPOSITIVO (pzPushDeviceState de app.js: permiso de este
    // aparato + si este aparato registró su token), no el «hay alguna
    // fila en el servidor»: tras borrar y reinstalar la app, la fila
    // vieja hacía que Ajustes dijera «activadas» sin botón para
    // registrar este teléfono — el dueño lo buscó y no existía.
    const ajDevState = () => { try { return (typeof pzPushDeviceState === 'function') ? pzPushDeviceState() : null; } catch (e) { return null; } };
    const paintNotifRow = (ds) => {
      try {
        const v = $('#rsNotifVal'), c = $('#rsNotifChip');
        if (!v && !c) return;
        const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
        const map = {
          on: [en ? 'On this phone' : 'En este teléfono', en ? 'On' : 'Activadas', 'st-ok'],
          unregistered: [en ? "This phone isn't registered" : 'Este teléfono sin registrar', en ? 'Not registered' : 'Sin registrar', 'st-off'],
          off: [en ? 'Off' : 'Sin activar', en ? 'Turn on' : 'Activar', 'st-off'],
          denied: [en ? 'Off in phone settings' : 'Apagadas en el teléfono', en ? 'Off' : 'Apagadas', 'st-off'],
          unsupported: [en ? 'Not available here' : 'No disponible acá', '—', 'st-off'],
        };
        const m = map[ds && ds.kind] || map.off;
        if (v) v.textContent = m[0];
        if (c) { c.textContent = m[1]; c.className = 'st ' + m[2]; }
      } catch (e) {}
    };
    paintNotifRow(ajDevState());
    try {
      const r = await api.get('/api/settings/notify-prefs');
      if (!r || !r.ok) { const off0 = $('#ajPushOff'), on0 = $('#ajPushOn'); if (off0) off0.style.display = ''; if (on0) on0.style.display = 'none'; return; }
      // (LOTE AJUSTES-SIMPLE) La caja de push vive SIEMPRE visible arriba de
      // Notificaciones; solo cambia su interior: sin suscripción NATIVA
      // (apns/fcm) muestra el botón — una suscripción web NO lo esconde —;
      // con suscripción nativa muestra el estado Activado.
      // (LOTE PUSH-HORA-ARGENTINA) Con estado del dispositivo legible,
      // manda ÉL: «Activado» solo si ESTE teléfono está registrado;
      // permiso dado sin registro muestra el botón «Registrar este
      // teléfono». ajPushNativeOn queda de respaldo sin el helper.
      // (LOTE PUSH-REGISTRO-VIVO) Corrección sobre lo anterior: el
      // «registrado» ya NO sale de la marca local (pz-native-token).
      // Nada la invalidaba cuando la fila desaparecía del servidor
      // (purga admin, o un 410/BadDeviceToken al enviar) y Ajustes
      // pintaba «activadas» sin botón en ninguna parte — el callejón
      // del 2/12. Ahora manda el servidor, que la MISMA respuesta ya
      // trae: permiso concedido Y has_native_push_sub === true →
      // «on». Permiso sin fila → unregistered (se rinde el botón) y
      // la marca local se borra, para que ninguna apertura futura
      // pinte «on» por inercia. Solo nativo: en web sigue mandando
      // el estado del dispositivo (has_native_push_sub no cuenta
      // webpush y una sub web viva no debe caer en este estado).
      const off = $('#ajPushOff'), on = $('#ajPushOn');
      const ds0 = ajDevState();
      let dsEff = ds0;
      if (ds0 && ds0.native && (ds0.kind === 'on' || ds0.kind === 'unregistered')) {
        if (ajPushNativeOn(r)) {
          dsEff = { kind: 'on', native: true };
        } else {
          dsEff = { kind: 'unregistered', native: true };
          try { localStorage.removeItem('pz-native-token'); } catch (e) {}
        }
      }
      const nativeOn = dsEff ? (dsEff.kind === 'on') : ajPushNativeOn(r);
      if (off) off.style.display = nativeOn ? 'none' : '';
      if (on) on.style.display = nativeOn ? '' : 'none';
      paintNotifRow(dsEff);
      if (dsEff && dsEff.kind === 'unregistered') {
        const en2 = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
        const t2 = $('#ajPushOffTxt'), h2 = $('#ajPushOffHint'), b2 = $('#btnPushEnable');
        if (t2) t2.textContent = en2 ? 'Your phone already said yes to notifications, but this phone is not registered yet to receive them.' : 'Tu celu ya aceptó las notificaciones, pero este teléfono todavía no quedó registrado para recibirlas.';
        if (h2) h2.textContent = en2 ? 'Tap the button and this phone gets registered right away.' : 'Tocá el botón y este teléfono queda registrado en el momento.';
        if (b2) b2.textContent = en2 ? 'Register this phone' : 'Registrar este teléfono';
      }
      // (LOTE PUSH-FUNCIONANDO) Permiso negado: iOS no vuelve a preguntar,
      // así que el botón no puede reintentarlo. Ajustes lo dice claro desde
      // el primer render — con el camino exacto donde se arregla — en vez
      // del mensaje genérico de no-token.
      try {
        if (!nativeOn && (typeof pzPushRowDenied === 'function') && pzPushRowDenied()) {
          const ajEn = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
          const ajNat = (typeof pzNativePush === 'function') && pzNativePush();
          const t = $('#ajPushOffTxt'), h = $('#ajPushOffHint'), b = $('#btnPushEnable');
          if (t) t.textContent = ajNat
            ? (ajEn ? 'Notifications are off for Posty in your iPhone Settings. Open iPhone Settings → Posty → Notifications and turn them on.' : 'Las notificaciones están apagadas para Posty en tu iPhone. Abrí Ajustes del iPhone → Posty → Notificaciones y prendelas.')
            : (ajEn ? 'Notifications are blocked in your browser settings.' : 'Las notificaciones están bloqueadas en los ajustes de tu navegador.');
          if (h) h.textContent = ajNat
            ? (ajEn ? 'iPhone Settings → Posty → Notifications.' : 'Ajustes del iPhone → Posty → Notificaciones.')
            : (ajEn ? 'Allow notifications in your browser settings.' : 'Permitilas en los ajustes de notificaciones de tu navegador.');
          if (b) b.textContent = ajEn ? 'How to turn them on' : 'Cómo activarlas';
        }
      } catch (e) {}
      // (LOTE PUSH-ERROR-VISIBLE) Motivo legible cuando activar notificaciones falla.
      function pzPushErrTexto(pr, en) {
        if (!pr || pr.ok) return '';
        const r = pr.reason;
        // (LOTE PUSH-FUNCIONANDO) Denegado: iOS no vuelve a preguntar — el
        // mensaje dice DÓNDE se arregla (Ajustes del iPhone → Posty →
        // Notificaciones), no el genérico de no-token. En web, ajustes del navegador.
        if (r === 'denied') {
          const nat = (typeof pzNativePush === 'function') && pzNativePush();
          if (nat) return en ? 'Notifications are off for Posty in your iPhone Settings. Open iPhone Settings → Posty → Notifications and turn them on.' : 'Las notificaciones están apagadas para Posty en tu iPhone. Abrí Ajustes del iPhone → Posty → Notificaciones y prendelas.';
          return en ? 'Notifications are blocked in your browser settings.' : 'Las notificaciones están bloqueadas en los ajustes de tu navegador.';
        }
        // (LOTE PUSH-FUNCIONANDO) no_token con permiso en ON: el problema es
        // (b) registrationError o (c) entorno APNs. Si iOS dejó un error de
        // registro (PZ_NATIVE_LAST_ERROR), se muestra — antes se tragaba y
        // solo quedaba el genérico. Sin error, el genérico queda (reintento
        // automático al abrir la app).
        if (r === 'no_token') {
          let det = '';
          try { det = (typeof PZ_NATIVE_LAST_ERROR !== 'undefined' && PZ_NATIVE_LAST_ERROR) || ''; } catch (e) {}
          const base = en ? 'Your iPhone did not deliver the notifications token' : 'El iPhone no entregó el token de notificaciones';
          return det ? base + ': ' + String(det).slice(0, 120) : base;
        }
        if (r === 'pendiente') return en ? 'Your token is saved: it will be sent next time you open the app signed in' : 'Tu token quedó guardado: se manda solo la próxima vez que abras la app con sesión';
        let det = '';
        try { det = (typeof PZ_NATIVE_LAST_ERROR !== 'undefined' && PZ_NATIVE_LAST_ERROR) || ''; } catch (e) {}
        if (!det && r && r !== 'error') det = String(r);
        if (det) return (en ? 'Could not enable: ' : 'No se pudo activar: ') + String(det).slice(0, 120);
        return en ? 'Could not enable, try again' : 'No se pudo activar, probá de nuevo';
      }
      function pzPushErrMostrar(pr) {
        const el = (typeof $ === 'function') ? $('#pzPushErr') : null;
        const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
        const t = pzPushErrTexto(pr, en);
        if (!el) return t;
        if (t) { el.textContent = t; el.style.display = ''; } else { el.textContent = ''; el.style.display = 'none'; }
        return t;
      }
      const btnPush = $('#btnPushEnable');
      if (btnPush) btnPush.onclick = async () => {
        // (LOTE PUSH-FUNCIONANDO) Permiso negado: no reintentar en silencio
        // (iOS no vuelve a preguntar y pzNativeEnableFlow volvería denied
        // sin hacer nada) — el botón lleva a la explicación con el camino.
        if ((typeof pzPushRowDenied === 'function') && pzPushRowDenied()) { pzPushErrMostrar({ ok: false, reason: 'denied' }); return; }
        btnPush.disabled = true;
        try {
          // (LOTE PUSH-HORA-ARGENTINA) «Registrar este teléfono»: el
          // permiso ya está dado — no va la tarjeta ni el pedido de
          // permiso; se registra directo (nativo: pzNativeSubscribe;
          // web: pushDoSubscribe) y el servidor retira las filas
          // nativas viejas del usuario al recibir este token.
          // (LOTE PUSH-REGISTRO-VIVO) El botón actúa sobre el estado
          // RENDERIZADO (dsEff, derivado del servidor), no sobre una
          // relectura local que la marca vieja podría seguir tapando.
          const dsB = dsEff || ajDevState();
          if (dsB && dsB.kind === 'unregistered') {
            const pr = dsB.native
              ? (typeof pzNativeSubscribe === 'function' ? await pzNativeSubscribe() : { ok: false, reason: 'error' })
              : (typeof pushDoSubscribe === 'function' ? await pushDoSubscribe() : { ok: false, reason: 'error' });
            if (pr && pr.ok) { pzPushErrMostrar(pr); await loadNotifyPrefs(); }
            else pzPushErrMostrar(pr || { ok: false, reason: 'error' });
          } else if (typeof pushEnableFlow === 'function') {
            const pr = await pushEnableFlow();
            if (pr && pr.ok) { pzPushErrMostrar(pr); await loadNotifyPrefs(); }
            else pzPushErrMostrar(pr || { ok: false, reason: 'error' });
          }
        } catch (e) { pzPushErrMostrar({ ok: false, reason: 'error' }); }
        btnPush.disabled = false;
      }; // (LOTE PUSH-ERROR-VISIBLE)
      const paintT = (btn, st, on, onText, offText) => {
        if (!btn) return;
        btn.disabled = false;
        btn.innerHTML = on ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
        btn.classList.toggle('btn-primary', !on);
        if (st) st.textContent = on ? onText : offText;
      };
      const L_ON = enB ? 'I let you know on Sunday as soon as your letter is ready.' : 'Te aviso el domingo apenas tu carta esté lista.';
      const L_OFF = enB ? 'No heads-up: the letter arrives anyway — you read it in Strategy.' : 'Sin aviso: la carta llega igual — la leés en Estrategia.';
      const F_ON = enB ? 'I let you know as soon as a post cannot go out.' : 'Te aviso apenas un posteo no pueda salir.';
      const F_OFF = enB ? 'No heads-up: you see failures when you open your week.' : 'Sin aviso: los fallos los ves al entrar a tu semana.';
      let letterOn = !!r.notify_letter, failOn = !!r.notify_failed;
      const btnL = $('#btnLetterToggle'), btnF = $('#btnFailToggle');
      paintT(btnL, $('#letterNotifyStatus'), letterOn, L_ON, L_OFF);
      paintT(btnF, $('#failNotifyStatus'), failOn, F_ON, F_OFF);
      const paintSum = () => {
        try {
          const el = $('#ajStAvisos');
          if (!el) return;
          const n = (r.pre_notify ? 1 : 0) + (letterOn ? 1 : 0) + (failOn ? 1 : 0);
          el.textContent = n === 3 ? (enB ? 'All on' : 'Todos activos') : n === 0 ? (enB ? 'Muted' : 'Silenciados') : (enB ? `${n} of 3 on` : `${n} de 3 activos`);
          const em = $('#ajStAvisosMenu');
          if (em) em.textContent = el.textContent;
        } catch (e) {}
      };
      paintSum();
      if (btnL) btnL.onclick = async () => {
        // (LOTE PRECARGA-TOTAL) Optimista: se pinta en el acto; el POST
        // confirma por detrás y su respuesta manda. Si rechaza, se
        // restaura lo pintado y el aviso lo dice.
        if (btnL.dataset.busy) return;
        const prevL = letterOn;
        letterOn = !letterOn;
        paintT(btnL, $('#letterNotifyStatus'), letterOn, L_ON, L_OFF); paintSum();
        btnL.dataset.busy = '1';
        try {
          const r2 = await api.post('/api/settings/notify-prefs', { notify_letter: letterOn });
          if (r2 && r2.ok) { letterOn = !!r2.notify_letter; paintT(btnL, $('#letterNotifyStatus'), letterOn, L_ON, L_OFF); paintSum(); }
          else { letterOn = prevL; paintT(btnL, $('#letterNotifyStatus'), letterOn, L_ON, L_OFF); paintSum(); alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        } catch (e) { letterOn = prevL; paintT(btnL, $('#letterNotifyStatus'), letterOn, L_ON, L_OFF); paintSum(); alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        delete btnL.dataset.busy;
      };
      if (btnF) btnF.onclick = async () => {
        // (LOTE PRECARGA-TOTAL) Optimista, mismo patrón que la carta.
        if (btnF.dataset.busy) return;
        const prevF = failOn;
        failOn = !failOn;
        paintT(btnF, $('#failNotifyStatus'), failOn, F_ON, F_OFF); paintSum();
        btnF.dataset.busy = '1';
        try {
          const r2 = await api.post('/api/settings/notify-prefs', { notify_failed: failOn });
          if (r2 && r2.ok) { failOn = !!r2.notify_failed; paintT(btnF, $('#failNotifyStatus'), failOn, F_ON, F_OFF); paintSum(); }
          else { failOn = prevF; paintT(btnF, $('#failNotifyStatus'), failOn, F_ON, F_OFF); paintSum(); alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        } catch (e) { failOn = prevF; paintT(btnF, $('#failNotifyStatus'), failOn, F_ON, F_OFF); paintSum(); alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        delete btnF.dataset.busy;
      };
    } catch (e) { /* sin prefs: los botones quedan en "Cargando..." solo si el GET falla */ }
  };
  loadNotifyPrefs();
  // --- Mi semana en automático (abrir y listo, 2026-10-03) ---
  const btnAw = $('#btnAutoWeekToggle');
  if (btnAw) {
    const loadAw = async () => {
      try {
        const r = await api.get('/api/settings/auto-week');
        const on = !!(r && r.enabled);
        __awOn = on; paintAjStAuto();
        btnAw.innerHTML = on ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
        btnAw.classList.toggle('btn-primary', !on);
        $('#autoWeekStatus').innerHTML = (__pausedAll && on)
          ? `${pzIc('pause', 15)} ${enB ? 'Paused: your week is not built while everything is paused.' : 'En pausa: tu semana no se arma mientras esté todo pausado.'}`
          : on
          ? (enB ? 'Your week is built and scheduled on its own' : 'Tu semana se arma y programa sola')
          : (enB ? 'You build your week by hand.' : 'Vos armás tu semana a mano.');
      } catch (e) { btnAw.textContent = 'Error'; }
    };
    btnAw.onclick = async () => {
      // (LOTE PRECARGA-TOTAL) Optimista: se da vuelta en el acto con el
      // estado conocido (__awOn); el POST confirma y loadAw reconcilia.
      if (btnAw.dataset.busy) return;
      if (__awOn === null) {
        btnAw.disabled = true;
        try {
          const r = await api.get('/api/settings/auto-week');
          const r2 = await api.post('/api/settings/auto-week', { enabled: !(r && r.enabled) });
          if (r2 && r2.ok) await loadAw();
          else alert(enB ? 'I could not change it' : 'No pude cambiarlo');
        } catch (e) { alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
        btnAw.disabled = false;
        return;
      }
      const next = !__awOn;
      __awOn = next; paintAjStAuto();
      btnAw.innerHTML = next ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
      btnAw.classList.toggle('btn-primary', !next);
      try {
        $('#autoWeekStatus').innerHTML = (__pausedAll && next)
          ? `${pzIc('pause', 15)} ${enB ? 'Paused: your week is not built while everything is paused.' : 'En pausa: tu semana no se arma mientras esté todo pausado.'}`
          : next ? (enB ? 'Your week is built and scheduled on its own' : 'Tu semana se arma y programa sola') : (enB ? 'You build your week by hand.' : 'Vos armás tu semana a mano.');
      } catch (e) {}
      btnAw.dataset.busy = '1';
      try {
        const r2 = await api.post('/api/settings/auto-week', { enabled: next });
        await loadAw();
        if (!(r2 && r2.ok)) alert(enB ? 'I could not change it' : 'No pude cambiarlo');
      } catch (e) { try { await loadAw(); } catch (e2) {} alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
      delete btnAw.dataset.busy;
    };
    loadAw();
  }
  // --- (LOTE CONTROL-STORIES v1544) Historias automáticas ---
  const btnSa = $('#btnStoriesAutoToggle');
  if (btnSa) {
    let __saOn = null;
    const loadSa = async () => {
      try {
        const r = await api.get('/api/settings/stories-auto');
        const on = !!(r && r.enabled);
        __saOn = on;
        btnSa.innerHTML = on ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
        btnSa.classList.toggle('btn-primary', !on);
        const pw = r && Number(r.per_week) > 0 ? Number(r.per_week) : 0;
        const stSa = $('#storiesAutoStatus');
        if (stSa) stSa.textContent = on
          ? (enB ? `On: Posty prepares your stories${pw ? ` (up to ${pw} a week on your plan)` : ''} and they go out on their own.` : `Prendidas: Posty prepara tus historias${pw ? ` (hasta ${pw} por semana en tu plan)` : ''} y salen solas.`)
          : (enB ? 'Off: no automatic stories. The ones you ask for by hand still work.' : 'Apagadas: sin historias automáticas. Las que pidas a mano siguen andando.');
      } catch (e) { btnSa.textContent = 'Error'; }
    };
    btnSa.onclick = async () => {
      if (btnSa.dataset.busy) return;
      btnSa.dataset.busy = '1';
      try {
        const cur = __saOn === null ? !!(((await api.get('/api/settings/stories-auto')) || {}).enabled) : __saOn;
        const r2 = await api.post('/api/settings/stories-auto', { enabled: !cur });
        if (r2 && r2.ok) await loadSa();
        else alert(enB ? 'I could not change it' : 'No pude cambiarlo');
      } catch (e) { alert(enB ? 'I could not change it' : 'No pude cambiarlo'); }
      delete btnSa.dataset.busy;
    };
    loadSa();
  }
  // --- (LOTE LINK-STORIES v1545) Link de las historias ---
  const btnSl = $('#btnStoryLinkSave');
  if (btnSl) {
    const loadSl = async () => {
      try {
        const r = await api.get('/api/settings/story-link');
        if (r && r.ok) {
          const iu = $('#s_linkurl'); if (iu) iu.value = r.url || '';
          const il = $('#s_linklabel'); if (il) il.value = r.label || '';
          const st = $('#storyLinkStatus');
          if (st && r.from_website) st.textContent = enB ? 'Preloaded from your website: save it to use it in your stories.' : 'Precargado desde tu web: guardalo para usarlo en tus historias.';
        }
      } catch (e) {}
    };
    btnSl.onclick = async () => {
      if (btnSl.dataset.busy) return;
      btnSl.dataset.busy = '1';
      const msg = $('#storyLinkMsg');
      try {
        const r = await api.post('/api/settings/story-link', { url: ($('#s_linkurl') || {}).value || '', label: ($('#s_linklabel') || {}).value || '' });
        if (msg) msg.textContent = (r && r.ok) ? (enB ? 'Saved ✓' : 'Guardado ✓') : (enB ? 'Check the address: it must start with https://' : 'Revisá la dirección: tiene que empezar con https://');
      } catch (e) { if (msg) msg.textContent = enB ? 'Could not save' : 'No se pudo guardar'; }
      delete btnSl.dataset.busy;
    };
    loadSl();
  }
  // --- SUBIR-FOTO-TODO: default de subir fotos ---
  const sftSel = $('#sftDefaultSel');
  if (sftSel) {
    const loadSft = async () => { try { const r = await api.get('/api/settings/fotos-default'); sftSel.value = (r && r.default) || 'preguntar'; } catch (e) {} };
    sftSel.onchange = async () => { try { const r = await api.post('/api/settings/fotos-default', { default: sftSel.value }); const st = $('#sftDefaultStatus'); if (st) st.textContent = (r && r.ok) ? (enB ? 'Saved' : 'Guardado') : (enB ? 'Could not save' : 'No se pudo guardar'); } catch (e) { const st = $('#sftDefaultStatus'); if (st) st.textContent = enB ? 'Could not save' : 'No se pudo guardar'; } };
    loadSft();
  }
  // --- SEMANA-DOS-IDIOMAS:START — Semana en dos idiomas (opt-in, apagado por defecto, 2026-10-30) ---
  const btnBw = $('#btnBilingualWeekToggle');
  if (btnBw) {
    let bwOn = null;
    const loadBw = async () => {
      try {
        const r = await api.get('/api/settings/bilingual-week');
        const on = !!(r && r.enabled);
        bwOn = on;
        btnBw.innerHTML = on ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
        btnBw.classList.toggle('btn-primary', !on);
        $('#bilingualWeekStatus').textContent = on
          ? (enB ? 'Your week goes out in English and Spanish, with the same idea in both languages.' : 'Tu semana sale en espa\u00f1ol y en ingl\u00e9s, con la misma idea en los dos idiomas.')
          : (enB ? 'Only in English. Turn on to add the Spanish version of the same week.' : 'Solo en espa\u00f1ol. Activ\u00e1 para sumar la versi\u00f3n en ingl\u00e9s de la misma semana.');
      } catch (e) { btnBw.textContent = 'Error'; }
    };
    btnBw.onclick = async () => {
      // (LOTE PRECARGA-TOTAL) Optimista: se da vuelta en el acto con el
      // estado conocido (bwOn); el POST confirma y loadBw reconcilia.
      if (btnBw.dataset.busy) return;
      if (bwOn === null) {
        btnBw.disabled = true;
        try {
          const r = await api.get('/api/settings/bilingual-week');
          const r2 = await api.post('/api/settings/bilingual-week', { enabled: !(r && r.enabled) });
          if (r2 && r2.ok) await loadBw();
          else alert(enB ? 'I could not change it \ud83d\ude05' : 'No pude cambiarlo \ud83d\ude05');
        } catch (e) { alert(enB ? 'I could not change it \ud83d\ude05' : 'No pude cambiarlo \ud83d\ude05'); }
        btnBw.disabled = false;
        return;
      }
      const next = !bwOn;
      bwOn = next;
      btnBw.innerHTML = next ? (pzIc('checkCircle', 15) + (enB ? ' On' : ' Activado')) : (pzIc('circleEmpty', 15) + (enB ? ' Turn on' : ' Activar'));
      btnBw.classList.toggle('btn-primary', !next);
      try {
        $('#bilingualWeekStatus').textContent = next
          ? (enB ? 'Your week goes out in English and Spanish, with the same idea in both languages.' : 'Tu semana sale en espa\u00f1ol y en ingl\u00e9s, con la misma idea en los dos idiomas.')
          : (enB ? 'Only in English. Turn on to add the Spanish version of the same week.' : 'Solo en espa\u00f1ol. Activ\u00e1 para sumar la versi\u00f3n en ingl\u00e9s de la misma semana.');
      } catch (e) {}
      btnBw.dataset.busy = '1';
      try {
        const r2 = await api.post('/api/settings/bilingual-week', { enabled: next });
        await loadBw();
        if (!(r2 && r2.ok)) alert(enB ? 'I could not change it \ud83d\ude05' : 'No pude cambiarlo \ud83d\ude05');
      } catch (e) { try { await loadBw(); } catch (e2) {} alert(enB ? 'I could not change it \ud83d\ude05' : 'No pude cambiarlo \ud83d\ude05'); }
      delete btnBw.dataset.busy;
    };
    loadBw();
  }
  // --- SEMANA-DOS-IDIOMAS:END ---
  // --- 🎵 RITMO DE POSTEOS (LOTE RITMO-DE-POSTEOS · 2026-11-29) ---
  // Los días de la semana en que el negocio postea, con interruptores.
  // Todos prendidos por defecto (7 = máximo y predeterminado). Mínimo 2:
  // apagar el penúltimo día activo NO aplica el cambio y avisa en
  // humano («El mínimo es 2 días por semana») — el servidor exige lo
  // mismo como red. Sin confirmaciones ni trabas: tocar y guardar.
  const ritmoBox = document.getElementById('ritmoDias');
  if (ritmoBox) {
    const enR = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    const NOMBRES_R = enR ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] : ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    let ritmoDias = [true, true, true, true, true, true, true];
    const ritmoAvisoEl = document.getElementById('ritmoAviso');
    const ritmoAviso = (txt) => { if (ritmoAvisoEl) { ritmoAvisoEl.textContent = txt || ''; ritmoAvisoEl.style.display = txt ? '' : 'none'; } };
    const ritmoResumen = () => {
      const n = ritmoDias.filter(Boolean).length;
      return n >= 7 ? (enR ? 'Every day' : 'Todos los días') : (enR ? (n + ' days a week') : (n + ' días por semana'));
    };
    const paintRitmo = () => {
      ritmoBox.innerHTML = ritmoDias.map((on, i) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0;${i < 6 ? 'border-bottom:1px solid var(--line);' : ''}">
          <span style="font-size:14px;font-weight:700">${NOMBRES_R[i]}</span>
          <button type="button" class="toggle${on ? ' on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${NOMBRES_R[i]}" data-ritmo-dia="${i}"></button>
        </div>`).join('');
      ritmoBox.querySelectorAll('[data-ritmo-dia]').forEach((b) => { b.onclick = () => ritmoToggle(Number(b.dataset.ritmoDia)); });
      const st = document.getElementById('ajStRitmo'); if (st) st.textContent = ritmoResumen();
      const stm = document.getElementById('ajStRitmoMenu'); if (stm) stm.textContent = ritmoResumen();
    };
    const ritmoToggle = async (idx) => {
      const next = ritmoDias.slice();
      next[idx] = !next[idx];
      if (!next[idx] && next.filter(Boolean).length < 2) {
        // El freno del mínimo: no se aplica y se avisa en humano.
        ritmoAviso(enR ? 'The minimum is 2 days a week' : 'El mínimo es 2 días por semana');
        return;
      }
      ritmoAviso('');
      // (LOTE PRECARGA-TOTAL) Optimista: el interruptor se mueve EN EL
      // ACTO; el POST confirma por detrás y su respuesta manda. Si el
      // servidor frena (mínimo) o falla, se restaura el dibujo anterior
      // y el aviso existente lo dice — nunca queda pintado un día que el
      // servidor no guardó. El freno del mínimo local corre ANTES, como
      // siempre: ese caso ni siquiera sale a la red.
      const prevRitmo = ritmoDias;
      ritmoDias = next;
      paintRitmo();
      try {
        const r = await api.post('/api/settings/ritmo', { dias: next });
        if (r && r.ok && Array.isArray(r.dias)) {
          ritmoDias = r.dias.map(Boolean);
          try { if (typeof ME !== 'undefined' && ME) ME.ritmo_dias = ritmoDias.slice(); } catch (e) {}
          paintRitmo();
        } else if (r && r.error === 'minimo_2_dias') {
          ritmoDias = prevRitmo; paintRitmo();
          ritmoAviso(enR ? 'The minimum is 2 days a week' : 'El mínimo es 2 días por semana');
        } else {
          ritmoDias = prevRitmo; paintRitmo();
          ritmoAviso(enR ? 'We could not save it. Try again.' : 'No se pudo guardar. Probá de nuevo.');
        }
      } catch (e) {
        ritmoDias = prevRitmo; paintRitmo();
        if (e && e.data && e.data.error === 'minimo_2_dias') ritmoAviso(enR ? 'The minimum is 2 days a week' : 'El mínimo es 2 días por semana');
        else ritmoAviso(enR ? 'We could not save it. Try again.' : 'No se pudo guardar. Probá de nuevo.');
      }
    };
    (async () => {
      try {
        const r = await api.get('/api/settings/ritmo');
        if (r && r.ok && Array.isArray(r.dias) && r.dias.length === 7) ritmoDias = r.dias.map(Boolean);
      } catch (e) { /* sin lectura: queda el predeterminado (los 7 días) */ }
      paintRitmo();
    })();
  }
  // 🕖 (LOTE HORA-DEL-NEGOCIO) Horario de posteo: la hora de salida que
  // el dueño elige, en la zona del país de su negocio. 19:00
  // predeterminada y la única línea honesta de la sección («Las 19:00
  // es el horario recomendado.»), sin insistencia. Tocar y guardar:
  // el servidor agenda los próximos posteos a esa hora y la regla de
  // las 4 horas corre contra ella.
  const horarioBox = document.getElementById('horarioBox');
  if (horarioBox) {
    const enH = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    let horarioHora = '19:00';
    const horarioAvisoEl = document.getElementById('horarioAviso');
    const horarioAviso = (txt) => { if (horarioAvisoEl) { horarioAvisoEl.textContent = txt || ''; horarioAvisoEl.style.display = txt ? '' : 'none'; } };
    const fmtHoraH = (hhmm) => {
      const h = Number(String(hhmm || '19:00').slice(0, 2)) || 0;
      if (!enH) return String(h).padStart(2, '0') + ':00';
      const ap = h < 12 ? 'AM' : 'PM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return h12 + ':00 ' + ap;
    };
    const paintHorario = () => {
      const opts = [];
      for (let h = 6; h <= 23; h++) {
        const v = String(h).padStart(2, '0') + ':00';
        opts.push(`<option value="${v}"${v === horarioHora ? ' selected' : ''}>${fmtHoraH(v)}</option>`);
      }
      horarioBox.innerHTML = `<select id="horarioSel" aria-label="${enH ? 'Posting time' : 'Horario de posteo'}" style="font-size:15px;font-weight:700;border-radius:10px;padding:11px 12px;border:1px solid rgba(10,30,51,.15);background:#fff;color:#0A1E33;width:100%">${opts.join('')}</select>`;
      const sel = document.getElementById('horarioSel');
      if (sel) sel.onchange = () => horarioGuardar(sel.value);
      const st = document.getElementById('ajStHorario'); if (st) st.textContent = fmtHoraH(horarioHora);
      const stm = document.getElementById('ajStHorarioMenu'); if (stm) stm.textContent = fmtHoraH(horarioHora);
    };
    const horarioGuardar = async (v) => {
      horarioAviso('');
      // (LOTE PRECARGA-TOTAL) Optimista: la hora elegida se muestra en el
      // acto; el POST confirma por detrás y su respuesta manda. Si
      // falla, vuelve la hora anterior con el aviso de siempre.
      const prevHora = horarioHora;
      horarioHora = v;
      paintHorario();
      try {
        const r = await api.post('/api/settings/horario', { hora: v });
        if (r && r.ok && r.hora) {
          horarioHora = r.hora;
          try { if (typeof ME !== 'undefined' && ME) { ME.hora_posteo = r.hora; ME.hora_posteo_elegida = true; } } catch (e) {}
        } else {
          horarioHora = prevHora;
          horarioAviso(enH ? 'We could not save it. Try again.' : 'No se pudo guardar. Probá de nuevo.');
        }
      } catch (e) {
        horarioHora = prevHora;
        horarioAviso(enH ? 'We could not save it. Try again.' : 'No se pudo guardar. Probá de nuevo.');
      }
      paintHorario();
    };
    (async () => {
      try {
        const r = await api.get('/api/settings/horario');
        if (r && r.ok && r.hora) horarioHora = r.hora;
      } catch (e) { /* sin lectura: queda la predeterminada (19:00) */ }
      paintHorario();
    })();
  }
  // ⭐ Los Primeros 50 (growth ola 2): distintivo de fundador + captura del
  // permiso de aparición pública. Vive en Mi plan (la superficie post-pago) y
  // solo aparece para cuentas pagas con número de fundador asignado.
  (async () => {
    const z = $('#founderZone');
    if (!z) return;
    const en = typeof ME !== 'undefined' && ME && ME.lang === 'en';
    const n = (typeof ME !== 'undefined' && ME && ME.founder_number) || 0;
    if (!n) return;
    const pub = !!(ME && ME.founder_public);
    const fpN = Number((ME && ME.founder_price) || 0);
    const fpCur = (ME && ME.founder_currency) || '';
    const fpLbl = fpN ? ((fpCur === 'UYU' ? '$U ' : '$') + fpN.toLocaleString('es-AR') + (fpCur === 'USD' ? ' USD' : '')) : '';
    const fpLine = fpN ? (en ? `${pzIc('heart', 14)} Your founder price (${fpLbl}/mo) is yours forever: it never goes up.` : `${pzIc('heart', 14)} Tu precio de fundador (${fpLbl}/mes) queda para siempre: no sube nunca.`) : '';
    z.innerHTML = `<div style="margin-top:18px;border-top:1px solid var(--line);padding-top:16px">
      <div style="font-size:15px;font-weight:800">${en ? 'Founder' : 'Fundador'} #${n} ${en ? 'of The First 50' : 'de Los Primeros 50'}</div>
      <p style="color:var(--mut);font-size:13px;line-height:1.55;margin:6px 0 10px">${en ? 'Your spot in the founding cohort is yours. Do you want your business on the public founders page, with its name, trade and city?' : 'Tu lugar en la cohorte fundadora ya es tuyo. ¿Te sumás a la página de fundadores con el nombre de tu negocio, su rubro y su ciudad?'}</p>
      ${fpLine ? `<p style="color:var(--mut);font-size:13px;line-height:1.55;margin:0 0 10px">${fpLine}</p>` : ''}
      <label style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:700;cursor:pointer"><input type="checkbox" id="founderPub" ${pub ? 'checked' : ''} style="width:18px;height:18px"> ${en ? 'Yes, list my business' : 'Sí, sumame a la página'}</label>
      <div id="founderPubMsg" style="font-size:12px;color:var(--dim);margin-top:6px"></div>
      <a href="${en ? '/en/founders' : '/fundadores'}" target="_blank" rel="noopener" style="font-size:12.5px;font-weight:700;color:var(--cel)">${en ? 'See the founders page ' + pzIc('arrowRight', 13) : 'Ver la página de fundadores ' + pzIc('arrowRight', 13)}</a>
    </div>`;
    const cb = document.getElementById('founderPub');
    if (cb) cb.onchange = async () => {
      const msg = document.getElementById('founderPubMsg');
      try {
        const r = await api.put('/api/founders/consent', { public: cb.checked });
        if (typeof ME !== 'undefined' && ME) ME.founder_public = !!(r && r.founder_public);
        if (msg) msg.textContent = cb.checked ? (en ? 'Done! You are on the page' : '¡Listo! Ya estás en la página') : (en ? 'Removed from the public page.' : 'Te saqué de la página pública.');
      } catch (e) { cb.checked = !cb.checked; if (msg) msg.textContent = en ? 'Could not save — try again.' : 'No se pudo guardar — probá de nuevo.'; }
    };
  })();
  /* PZ_CHECKOUT_DEEP_LINK:START — parser puro del deep link de checkout
   * (#/app/ajustes?plan_sel=1&agente=<poder|completo>&nivel=<esencial|
   * completa|total>&pais=<10>&moneda=<hint>). plan_sel numérico (el "1"
   * que mandan los sitios) es solo una marca: el tier lo da nivel, y si
   * nivel falta, un plan_sel con id de tier válido (legacy). Sin agente:
   * agente=null (modo legacy, auto-click intacto). Con agente presente
   * pero inválido: default posty/esencial/AR, sin romper. pais inválido
   * → AR. moneda es HINT de display: el servidor decide precio/riel por
   * país, así que nunca se usa para el precio. Puro: sin DOM ni storage,
   * para poder testearlo aislado. */
  function pzParseCheckoutDeepLink(hash) {
    const PZ_DL_PAISES = ['US', 'AR', 'BR', 'MX', 'CL', 'CO', 'PE', 'UY', 'GB', 'EU', 'ES'];
    const PZ_DL_AGENTES = ['posty', 'venty', 'gesty', 'atenty', 'completo'];
    const PZ_DL_NIVELES = { esencial: 'esencial', completa: 'pro', pro: 'pro', total: 'total' };
    let qs = null;
    try { qs = new URLSearchParams(String(hash || '').split('?')[1] || ''); } catch (e) { return { agente: null, tier: null, pais: null, moneda: null }; }
    const hasAgente = qs.has('agente');
    if (!hasAgente) {
      const legacy = (qs.get('plan_sel') || '').replace(/[^a-z]/g, '');
      return { agente: null, tier: PZ_DL_NIVELES[legacy] || null, pais: null, moneda: null };
    }
    const agRaw = (qs.get('agente') || '').toLowerCase();
    const agente = PZ_DL_AGENTES.includes(agRaw) ? agRaw : 'posty';
    const nivRaw = (qs.get('nivel') || '').toLowerCase();
    let tier = PZ_DL_NIVELES[nivRaw] || null;
    if (!tier) {
      const sel = (qs.get('plan_sel') || '').replace(/[^a-z]/g, '');
      tier = PZ_DL_NIVELES[sel] || 'esencial';
    }
    const paisRaw = (qs.get('pais') || '').toUpperCase();
    const pais = PZ_DL_PAISES.includes(paisRaw) ? paisRaw : 'AR';
    const moneda = (qs.get('moneda') || '').toUpperCase() || null;
    return { agente, tier, pais, moneda };
  }
  /* PZ_CHECKOUT_DEEP_LINK:END */
  // Mi plan
  (async () => {
    const z = $('#planZone');
    if (!z) return;
    // (REDISEÑO SIMPLE RS-1) Fila "Plan" de la vista plana: el nombre del
    // plan actual (el mismo fetch de planes que usa este detalle).
    const setRsPlan = (name) => { const el = document.getElementById('rsPlanVal'); if (el && name) el.textContent = name; };
    // (pais-selector) País del paywall: el elegido en la home/prueba
    // ('posta-pais'); si no hay, lang en→US, si no AR. El RIEL lo decide el
    // país, no el idioma: GB/EU pagan por Stripe aunque el usuario hable ES.
    const PZ_PAY_PAISES = ['US', 'AR', 'BR', 'MX', 'CL', 'CO', 'PE', 'UY', 'GB', 'EU', 'ES'];
    const PZ_PAY_STRIPE = ['US', 'GB', 'EU', 'ES', 'BR', 'MX', 'CL', 'CO', 'PE'];
    // (Pagos lado app) Deep link: pais manda y también setea
    // localStorage 'posta-pais' (el servidor decide precio/riel por país;
    // moneda del link es solo hint y NO se usa para el precio).
    const pzDl = pzParseCheckoutDeepLink(location.hash);
    let pzPayCountry = 'AR';
    try {
      const g = localStorage.getItem('posta-pais');
      if (g && PZ_PAY_PAISES.includes(g)) pzPayCountry = g;
      else {
        // (PAIS-POR-ZONA) Sin país guardado: manda la zona horaria
        // (helper de app.js); recién después, el idioma, como siempre.
        const zp = (typeof pzPaisPorZona === 'function') ? pzPaisPorZona() : '';
        if (zp) pzPayCountry = zp;
        else if (typeof ME !== 'undefined' && ME && ME.lang === 'en') pzPayCountry = 'US';
      }
    } catch (e) { if (typeof ME !== 'undefined' && ME && ME.lang === 'en') pzPayCountry = 'US'; }
    if (pzDl.agente && pzDl.pais) {
      pzPayCountry = pzDl.pais;
      try { localStorage.setItem('posta-pais', pzDl.pais); } catch (e) {}
    }
    // (LOTE PRECIO-ARS 2026-11-18) «EU» guardado o linkeado = España.
    if (pzPayCountry === 'EU') pzPayCountry = 'ES';
    // (LOTE RIEL-POR-PAIS-DEL-NEGOCIO) Con país DEL NEGOCIO conocido, el
    // plan único se MUESTRA y se COBRA por ese país: ni el país guardado
    // del aparato ni un deep link pueden desviar su precio ni su riel
    // (muestra = cobra, y el servidor aplica la misma regla). Los otros
    // poderes (deep link con agente) siguen su lógica de siempre.
    if (!pzDl.agente && typeof pzPaisNegocio === 'function') {
      const nb = pzPaisNegocio();
      if (nb) pzPayCountry = nb;
    }
    // Carga de planes con reintento: es la pantalla de pago, no puede fallar en silencio.
    // (LOTE PLAN-ÚNICO-PAYWALL) Modo plan único: sin deep link de agente,
    // Mi plan pide el plan único (?unico=1) como la vidriera. Con agente
    // (otros poderes / completo) o en nativo, el catálogo de siempre.
    const loadPlans = async (unico) => {
      let lastErr = null;
      for (let i = 0; i < 2; i++) {
        try { return await api.get('/api/billing/plans?country=' + pzPayCountry + (unico ? '&unico=1' : '')); }
        catch (e) { lastErr = e; console.error('[planes] intento ' + (i + 1) + ':', e.message); }
      }
      throw lastErr;
    };
    const showPlansError = (err) => {
      const enE = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
      const detail = err && err.message ? `<br><small style="opacity:.65;font-size:11px">${enE ? 'Reason' : 'Motivo'}: ${esc(String(err.message)).slice(0, 160)}</small>` : '';
      z.innerHTML = `<div class="err">${enE ? 'Could not load the plans. Check your connection.' : 'No se pudieron cargar los planes. Revisá tu conexión.'}${detail}<br><button class="btn btn-soft btn-sm" id="plansRetry" style="margin-top:8px">${pzIc('refresh', 18)} ${enE ? 'Retry' : 'Reintentar'}</button></div>`;
      const rb = document.getElementById('plansRetry');
      if (rb) rb.onclick = () => { z.innerHTML = `<p style="color:var(--dim)">${enE ? 'Loading...' : 'Cargando...'}</p>`; run(); };
    };
    const run = async () => {
    try {
      // IS_NATIVE (tiendas): sin ventas — solo nombre del plan y estado. Sin precios, sin botones, sin links de pago.
      if (IS_NATIVE) {
        let planName = (ME && ME.plan) || 'esencial';
        try {
          const d = await loadPlans(false);
          const p = (d.plans || []).find(x => x.id === planName) || (d.plans || [])[0];
          if (p && p.name) planName = p.name;
        } catch (e) {}
        setRsPlan(planName);
        const hasActive = ME && !ME.is_trial && ME.plan_status === 'active';
        const trialLeft = (ME && ME.trial_days_left) || 0;
        const enN = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
        let estado = enN ? 'Active' : 'Activo';
        if (!hasActive) {
          if (ME && ME.plan_status === 'cancelled') estado = enN ? 'Cancelled' : 'Cancelado';
          else if (ME && ME.trial_expired) estado = (ME && ME.lang === 'en') ? 'Your trial ended.' : 'Tu prueba terminó.';
          else estado = trialLeft > 0 ? (enN ? `You are on your free trial: ${trialLeft} day${trialLeft === 1 ? '' : 's'} left.` : `Estás en tu prueba gratis: te quedan ${trialLeft} día${trialLeft === 1 ? '' : 's'}.`) : (enN ? 'On trial' : 'En prueba');
        }
        z.innerHTML = `
        <div style="margin-bottom:16px">
          <div style="font-size:11.5px;color:var(--dim)">${enN ? 'Your current plan' : 'Tu plan actual'}</div>
          <div style="font-size:17.5px;font-weight:800">${esc(planName)}</div>
          <div style="font-size:12.5px;color:var(--dim);margin-top:4px">${estado}</div>
        </div><div id="applePayZone"></div>`;
        // (LOTE IAP-APPLE v1560) iOS nativo: paywall StoreKit en Mi plan
        // (3.1.1). Ya activo por web: sin CTA duplicada (3.1.3(b)), solo
        // restaurar/gestionar si el riel es Apple.
        try {
          if (typeof IS_IOS_NATIVE !== 'undefined' && IS_IOS_NATIVE && typeof applePaywallHTML === 'function') {
            const az = document.getElementById('applePayZone');
            if (az && !hasActive) { az.innerHTML = await applePaywallHTML(enN); appleBindPaywall(enN); }
            else if (az && ME && ME.billing_provider === 'apple') {
              az.innerHTML = `<p style="font-size:12.5px"><a href="https://apps.apple.com/account/subscriptions" target="_blank" rel="noopener">${enN ? 'Manage subscription' : 'Gestionar suscripcion'}</a></p><button class="btn btn-soft btn-block" id="appleRestoreBtn">${enN ? 'Restore purchases' : 'Restaurar compras'}</button><div class="hint" id="applePayMsg"></div>`;
              appleBindPaywall(enN);
            }
          }
        } catch (e) {}
        return;
      }
      const billingData = await loadPlans(!pzDl.agente);
      const { plans, mp_configured, stripe_configured } = billingData;
      // (LOTE DESCUENTOS-CODIGO) El descuento que manda para este negocio
      // (fuente, mult y su código vigente con vencimiento), del servidor.
      const codInfo = billingData.descuento || null;
      const pzCodigoVigente = codInfo && codInfo.codigo ? codInfo.codigo : null;
      const pzCodigoEnviar = () => pzCodigoVigente ? pzCodigoVigente.code : ((document.getElementById('pzCodInput') || {}).value || '').trim();
      const isUS = !!(ME && ME.lang === 'en');
      // (LOTE PLAN-ÚNICO-PAYWALL) El plan único se cobra por Stripe en USD
      // para TODOS los países (incluidos AR/UY, cuyo riel por país es MP
      // para los tiers): no hay precio en moneda local del plan único.
      // (LOTE PRECIO-ARS 2026-11-18) Ya lo hay para Argentina: el único
      // AR va por Mercado Pago en pesos ($100.000 fijos, PRECIO_ARS_FIJO
      // en el servidor); el resto del mundo sigue por Stripe en USD.
      const pzUnico = !pzDl.agente;
      const isStripe = pzUnico ? pzPayCountry !== 'AR' : PZ_PAY_STRIPE.includes(pzPayCountry);
      // (2026-10-25 · pulido ítem 5) Los 5 países que pagan en USD sin
      // precio local todavía (BR/MX/CL/CO/PE) llevan «USD » en AMBOS
      // idiomas: en EN, «$199» se podía leer como moneda local.
      const pzUsd5 = ['BR', 'MX', 'CL', 'CO', 'PE'].includes(pzPayCountry);
      const symFor = (cur) => ({ ARS: '$', UYU: '$U ', USD: pzUsd5 ? 'USD ' : (isUS ? '$' : 'USD '), GBP: '\u00a3', EUR: '\u20ac', CAD: 'C$' }[cur] || '$');
      (plans || []).forEach((pp) => {
        const sym = symFor(pp.currency);
        // (Tabla nueva, 2026-10-25) Precio entero → 0 decimales (USD 199,
        // no 199.00). El por-día de planCard sigue con decimales aparte.
        const dec = Number.isInteger(Number(pp.price)) ? 0 : 2;
        pp.price_label = sym + Number(pp.price).toLocaleString(isUS ? 'en-US' : 'es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      });
      const cur = (ME && ME.plan) || 'esencial';
      const hasActive = ME && !ME.is_trial && ME.plan_status === 'active';
      const pcm = document.getElementById('planConfirmMsg');
      if (pcm) pcm.innerHTML = hasActive
        ? (isUS ? pzIc('checkCircle', 14) + ' Payment received! Your plan is now active.' : pzIc('checkCircle', 14) + ' ¡Pago recibido! Tu plan ya está activo.')
        : isStripe
        ? (isUS ? pzIc('clock', 14) + ' Your payment is being confirmed with Stripe. In a few seconds your plan will activate on its own — nothing else to do.' : pzIc('clock', 14) + ' Tu pago está confirmándose con Stripe. En unos segundos tu plan se activa solo — no hace falta que hagas nada.')
        : (isUS ? pzIc('clock', 14) + ' Your payment is being confirmed with MercadoPago. In a few seconds your plan will activate on its own — nothing else to do.' : pzIc('clock', 14) + ' Tu pago está confirmándose con MercadoPago. En unos segundos tu plan se activa solo — no hace falta que hagas nada.');
      const statusTag = !hasActive ? `<span style="font-size:11.5px;color:var(--dim)">(${ME && ME.plan_status === 'cancelled' ? (isUS ? 'cancelled' : 'cancelado') : (ME && ME.trial_expired) ? (isUS ? 'trial ended' : 'prueba terminada') : 'trial'})</span>` : '';
      const trialLeft = (ME && ME.trial_days_left) || 0;
      // refInfo se obtiene una sola vez acá: lo usan bindSub (clic Suscribirse) y los banners
      let refInfo = null;
      try { refInfo = await pzReferral(); } catch (e) {}
      let trialBanner = '';
      if (!hasActive && ME && ME.plan_status === 'trial') {
        if (ME.trial_expired) trialBanner = isUS ? `<div class="pz-trial-exp">${pzIc('lock', 14)} <b>Your trial ended.</b> Pick your plan and let's keep posting together</div>` : `<div class="pz-trial-exp">${pzIc('lock', 14)} <b>Se terminó la prueba.</b> Elegí tu plan y seguimos publicando juntos</div>`;
        else if (trialLeft > 0) trialBanner = trialLeft <= 3
          ? (isUS ? `<div class="pz-trial-warn">⏰ <b>You have ${trialLeft === 1 ? '1 day' : trialLeft + ' days'} of trial left!</b> Subscribe so your posts don't stop.</div>` : `<div class="pz-trial-warn">⏰ <b>¡Te ${trialLeft === 1 ? 'queda 1 día' : `quedan ${trialLeft} días`} de prueba!</b> Suscribite para no frenar tus posteos.</div>`)
          : (isUS ? `<div class="pz-trial-ok">${pzIc('gift', 14)} You are on your free trial: <b>${trialLeft} days</b> left.</div>` : `<div class="pz-trial-ok">${pzIc('gift', 14)} Estás en tu prueba gratis: te quedan <b>${trialLeft} días</b>.</div>`);
      }
      const pmMixTxt = (pl) => [pl.postsPerWeek > 0 && `${pl.postsPerWeek} ${isUS ? 'posts' : 'posteos'}`, pl.reelsPerWeek > 0 && `${pl.reelsPerWeek} reels`].filter(Boolean).join(' + ');
      const curPlan = plans.find(p => p.id === cur) || plans[0];
      setRsPlan(curPlan && curPlan.name ? curPlan.name : cur);
      // Mix semanal con iconos (solo lo que el plan incluye) + features sin duplicar el mix.
      const pmMixItem = (icon, n, label) => n > 0 ? `<span>${icon} <b>${n}</b> ${label}</span>` : '';
      const pmMixHTML = (p) => {
        const items = [
          pmMixItem(pzIc('post', 14), p.postsPerWeek, isUS ? (p.postsPerWeek === 1 ? 'post' : 'posts') : (p.postsPerWeek === 1 ? 'posteo' : 'posteos')),
          pmMixItem(pzIc('reel', 14), p.reelsPerWeek, p.reelsPerWeek === 1 ? 'reel' : 'reels'),
        ].filter(Boolean).join('');
        return items ? `<div class="pm-mix">${items}</div>` : '';
      };
      const pmMixDup = /(\d+\s*(posts?|reels)\b)/i; // (COPY-2-REELS v732) el mix es posteos + reels: se filtra la feature que lo duplica
      const planCard = (p) => {
        const pmSym = ({ ARS: '$', UYU: '$U ', USD: isUS ? '$' : 'USD ', GBP: '\u00a3', EUR: '\u20ac', CAD: 'C$' })[p.currency] || '$';
        const pmDec = (p.currency === 'ARS' || p.currency === 'UYU') ? 0 : 2;
        const pmPer = (p.price / 30).toLocaleString(isUS ? 'en-US' : 'es-AR', { minimumFractionDigits: pmDec, maximumFractionDigits: pmDec });
        const feats = (p.features || []).filter(f => !pmMixDup.test(f)).slice(0, 6);
        return `
          <div class="plan-mini${p.id === cur && hasActive ? ' cur' : ''}${p.highlighted ? ' rec' : ''}">
            ${p.highlighted ? `<div class="pm-flag">${isUS ? 'RECOMMENDED' : 'RECOMENDADO'}</div>` : ''}
            <div class="pm-top"><b>${esc(p.name)}</b>${p.id === cur && hasActive ? `<span class="pm-cur-tag">${isUS ? 'Your plan' : 'Tu plan'}</span>` : ''}</div>
            ${p.tagline ? `<p class="pm-tagline">${esc(p.tagline)}</p>` : ''}
            <div class="pm-price">${esc(p.price_label)}<small>${isUS ? '/mo' : '/mes'}</small></div>
            <div class="pm-perday">≈ ${pmSym}${pmPer} ${isUS ? 'per day' : 'por día'}</div>
            ${pmMixHTML(p)}
            <ul class="pm-feats">${feats.map(f => `<li><span class="tick">${pzIc('check', 13)}</span><span>${esc(f)}</span></li>`).join('')}</ul>
            <button class="btn ${p.id === cur && hasActive ? 'btn-ghost' : 'btn-primary'} btn-sm btn-block" data-sub="${p.id}" ${p.id === cur && hasActive ? 'disabled' : ''}>${p.id === cur && hasActive ? (isUS ? 'Current plan' : 'Plan actual') : (isUS ? 'Subscribe' : 'Suscribirse')}</button>
            ${(p.detail && p.detail.length) ? `<button type="button" class="pm-more" data-plan-more aria-expanded="false">${isUS ? 'See everything it does for you' : 'Ver todo lo que hace por vos'} <span class="pm-chev">▾</span></button>
            <div class="pm-detail" hidden>
              <div class="pm-detail-title">${isUS ? `Everything the ${esc(p.name)} plan does for you` : `Todo lo que el plan ${esc(p.name)} hace por vos`}</div>
              <ul class="pm-feats">${p.detail.map(f => `<li><span class="tick">${pzIc('check', 13)}</span><span>${esc(f)}</span></li>`).join('')}</ul>
              ${(p.id === cur && hasActive) ? '' : `<button class="btn btn-primary btn-sm btn-block" data-sub="${p.id}">${isUS ? 'Subscribe' : 'Suscribirse'}</button>`}
            </div>` : ''}
          </div>`;
      };
      const bindCodigo = () => {
        const btn = document.getElementById('pzCodBtn');
        if (!btn) return;
        btn.onclick = async () => {
          if (typeof pzIsGuest === 'function' && pzIsGuest()) { pzGuestAccountSheet(); return; }
          const inp = document.getElementById('pzCodInput');
          const msg = document.getElementById('pzCodMsg');
          const code = ((inp && inp.value) || '').trim();
          if (!code) { if (msg) msg.innerHTML = `<span style="color:#c0392b">${isUS ? 'Enter your code first.' : 'Escribí tu código primero.'}</span>`; return; }
          btn.disabled = true;
          try {
            const r = await api.post('/api/billing/descuento/canjear', { codigo: code });
            if (msg) msg.innerHTML = `<span style="color:#1E9E62">${isUS ? `Code applied: <b>${r.codigo.percent}% off</b>${r.codigo.expires_at ? ` until ${new Date(r.codigo.expires_at).toLocaleDateString('en-US')}` : ' · no expiry'}.` : `Código aplicado: <b>${r.codigo.percent}% off</b>${r.codigo.expires_at ? ` hasta el ${new Date(r.codigo.expires_at).toLocaleDateString('es-AR')}` : ' · sin vencimiento'}.`}</span>`;
            setTimeout(() => { run(); }, 900);
          } catch (e) {
            btn.disabled = false;
            if (msg) msg.innerHTML = `<span style="color:#c0392b">${esc(e.message)}</span>`;
          }
        };
      };
      const bindSub = () => {
        $$('#planList [data-sub], #planListDl [data-sub]').forEach(b => b.onclick = async () => {
          // (LOTE PRUEBA-ENTRADA-DIRECTA) Cuenta al primer toque: pagar
          // pide cuenta real (el cobro necesita un email). Al crearla, el
          // invitado queda en Mi plan y toca Suscribirse de nuevo.
          if (typeof pzIsGuest === 'function' && pzIsGuest()) { pzGuestAccountSheet(); return; }
          track('plan_select', { plan: b.dataset.sub });
          // (v285, pais-selector) Países Stripe (US/GB/EU): el cobro va por
          // Stripe Checkout — sin paso de email de MP; Stripe pide los datos
          // en su página. El idioma de los textos sigue siendo el del usuario.
          if (isStripe) {
            if (!stripe_configured) { $('#planMsg').innerHTML = `<div class="err">${isUS ? 'Payments are not configured yet.' : 'Pagos no configurados todavía.'}</div>`; return; }
            b.disabled = true;
            $('#planMsg').innerHTML = `<div style="font-size:12.5px;color:var(--mut)">${isUS ? '⏳ Taking you to secure checkout…' : '⏳ Llevándote al pago seguro…'}</div>`;
            try {
              const { url } = await api.post('/api/billing/stripe/checkout', { plan: b.dataset.sub, country: pzPayCountry, agente: (pzDl.agente || 'posty'), codigo: pzCodigoEnviar() });
              track('checkout_start', { plan: b.dataset.sub, kind: 'plan' }); trackBeacon();
              location.href = url;
            } catch (e) {
              b.disabled = false;
              $('#planMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
            }
            return;
          }
          if (!mp_configured) { $('#planMsg').innerHTML = `<div class="err">${isUS ? 'Payments are not configured yet.' : 'Pagos no configurados todavía.'}</div>`; return; }
          // Paso 1: pedir el email de la cuenta de MercadoPago (debe coincidir con la que paga)
          const preset = esc((ME && (ME.mp_payer_email || ME.email)) || '');
          const subPlan = plans.find(p => p.id === b.dataset.sub) || curPlan;
          const discSym = ({ ARS: '$', UYU: '$U ', USD: isUS ? '$' : 'USD ', GBP: '\u00a3', EUR: '\u20ac', CAD: 'C$' })[subPlan.currency] || '$';
          const discLine = (codInfo && codInfo.fuente === 'codigo' && codInfo.codigo)
            ? `<div class="pz-disc" style="margin:0 0 10px">${pzIc('gift', 14)} ${isUS ? `You have <b>${codInfo.codigo.percent}% off</b> with your code <b>${esc(codInfo.codigo.code)}</b>: this plan comes to <b>${discSym}${Math.round(subPlan.price * codInfo.mult).toLocaleString(isUS ? 'en-US' : 'es-AR')}/mo</b>.` : `Tenés <b>${codInfo.codigo.percent}% off</b> con tu código <b>${esc(codInfo.codigo.code)}</b>: este plan te queda en <b>${discSym}${Math.round(subPlan.price * codInfo.mult).toLocaleString(isUS ? 'en-US' : 'es-AR')}/mes</b>.`}</div>`
            : (refInfo && refInfo.discount_active)
            ? `<div class="pz-disc" style="margin:0 0 10px">${pzIc('gift', 14)} ${isUS ? `You have <b>50% off</b> for referrals: this plan comes to <b>${discSym}${Math.round(subPlan.price / 2).toLocaleString('en-US')}/mo</b>.` : `Tenés <b>50% off</b> por referidos: este plan te queda en <b>${discSym}${Math.round(subPlan.price / 2).toLocaleString('es-AR')}/mes</b>.`}</div>`
            : (refInfo && refInfo.invited)
              ? `<div class="pz-disc" style="margin:0 0 10px">${pzIc('gift', 14)} ${isUS ? `You have <b>20% off</b> as a guest: this plan comes to <b>${discSym}${Math.round(subPlan.price * 0.8).toLocaleString('en-US')}/mo</b>.` : `Tenés <b>20% off</b> de invitado: este plan te queda en <b>${discSym}${Math.round(subPlan.price * 0.8).toLocaleString('es-AR')}/mes</b>.`}</div>`
              : '';
          $('#planMsg').innerHTML = `
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:16px;margin-top:12px">
              ${discLine}
              <div style="font-weight:800;margin-bottom:6px">${isUS ? 'One more step' : 'Un paso más'} ${pzIc('card', 14)}</div>
              <div style="font-size:12.5px;color:var(--mut);margin-bottom:10px">${isUS ? 'Enter the <b>email of your MercadoPago account</b>.' : 'Ingresá el <b>email de tu cuenta de MercadoPago</b>.'}</div>
              <div style="font-size:11.5px;background:#FFF7E6;border:1px solid #FEC14D;border-radius:10px;padding:10px 12px;margin-bottom:10px">${isUS ? 'Your payment receipt will arrive at <b>that email</b>: make sure it is the one on your MercadoPago account.' : 'El comprobante de pago te va a llegar a <b>ese email</b>: fijate que sea el de tu cuenta de MercadoPago.'}</div>
              <div class="field"><input id="mpEmail" type="email" placeholder="${isUS ? 'you@email.com' : 'tu@email.com'}" value="${preset}" autocomplete="email"></div>
              <button class="btn btn-primary btn-block" id="btnGoMP">${isUS ? 'Continue to payment' : 'Continuar al pago'}</button>
            </div>`;
          const emInput = $('#mpEmail');
          if (emInput) emInput.focus();
          $('#btnGoMP').onclick = async () => {
            const em = ($('#mpEmail').value || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
              $('#planMsg').innerHTML = `<div class="err">${isUS ? 'Enter a valid email.' : 'Ingresá un email válido.'}</div>`;
              return;
            }
            const btn = $('#btnGoMP');
            btn.disabled = true; btn.textContent = isUS ? '⏳ Redirecting to MercadoPago...' : '⏳ Redirigiendo a MercadoPago...';
            try {
              const { init_point } = await api.post('/api/billing/subscribe', { plan: b.dataset.sub, payer_email: em, country: pzPayCountry, agente: (pzDl.agente || 'posty'), codigo: pzCodigoEnviar() });
              track('checkout_start', { plan: b.dataset.sub, kind: 'plan' }); trackBeacon();
              location.href = init_point;
            } catch (e) {
              $('#planMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
            }
          };
        });
      };
      if (!hasActive) {
        // Compacto (v282): las tarjetas ya no salen abiertas de entrada — un
        // botón "Ver planes" las despliega. El flujo ?plan_sel= las
        // auto-despliega más abajo, antes de su click programático.
        z.innerHTML = `
        ${pzCodigoVigente ? '' : `
        <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:14px">
          <div style="font-weight:800;margin-bottom:4px">${pzIc('gift', 14)} ${isUS ? 'Do you have a discount code?' : '¿Tenés un código de descuento?'}</div>
          <div style="font-size:12.5px;color:var(--mut);margin-bottom:10px">${isUS ? 'Enter it here and it applies to your subscription.' : 'Cargalo acá y se aplica a tu suscripción.'}</div>
          <div style="display:flex;gap:8px;align-items:flex-start">
            <div class="field" style="flex:1;margin:0"><input id="pzCodInput" type="text" placeholder="POSTY-XXXXXX" style="text-transform:uppercase" autocomplete="off"></div>
            <button class="btn btn-primary" id="pzCodBtn" type="button">${isUS ? 'Apply' : 'Aplicar'}</button>
          </div>
          <div id="pzCodMsg" style="font-size:12.5px;margin-top:8px"></div>
        </div>`}
        <div style="margin-bottom:16px">
          <div style="font-size:11.5px;color:var(--dim)">${isUS ? 'Current plan' : 'Plan actual'}</div>
          <div style="font-size:17.5px;font-weight:800">${esc(curPlan.name)} ${statusTag}</div>
        </div>
        ${trialBanner}
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" id="btnShowPlans">${isUS ? 'See plans' : 'Ver planes'}</button>
          <span style="font-size:12.5px;color:var(--dim)">${(ME && ME.trial_expired) ? (isUS ? "Pick your plan and let's keep posting together." : 'Elegí tu plan y seguimos publicando juntos.') : (isUS ? 'Look at the plans whenever you want to subscribe.' : 'Mirá los planes cuando quieras suscribirte.')}</span>
        </div>
        <div id="planAll" style="display:none">
          <div style="font-size:14px;font-weight:800;margin:14px 0 12px">${ME && ME.trial_expired ? (isUS ? 'Pick your plan to keep going' : 'Elegí tu plan para seguir') : (isUS ? 'Pick your plan to start' : 'Elegí tu plan para empezar')}</div>
          <div id="planList" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">${plans.map(planCard).join('')}</div>
          <p style="font-size:11.5px;color:var(--dim);margin-top:12px">${isUS ? 'It renews automatically every month. You can cancel anytime.' : 'Se renueva automáticamente cada mes. Podés cancelar cuando quieras.'}</p>
        </div>
        <div id="planMsg" style="margin-top:10px"></div>`;
        bindSub();
        bindCodigo();
        // (v401) Tocar la tarjeta (sin tocar Suscribirse) despliega el detalle
        // «por vos» en el lugar; el botón del detalle usa el mismo data-sub.
        const pl = $('#planList');
        if (pl) pl.addEventListener('click', (e) => {
          if (e.target.closest('[data-sub]')) return;
          const card = e.target.closest('.plan-mini');
          if (!card) return;
          const det = card.querySelector('.pm-detail');
          if (!det) return;
          const more = card.querySelector('[data-plan-more]');
          const open = det.hidden;
          pl.querySelectorAll('.plan-mini').forEach(c => {
            if (c === card) return;
            const d = c.querySelector('.pm-detail');
            const m = c.querySelector('[data-plan-more]');
            if (d && !d.hidden) { d.hidden = true; c.classList.remove('open'); if (m) m.setAttribute('aria-expanded', 'false'); }
          });
          det.hidden = !open;
          card.classList.toggle('open', open);
          if (more) more.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        const bsp = $('#btnShowPlans');
        if (bsp) bsp.onclick = () => {
          const pa = $('#planAll');
          if (!pa) return;
          const show = pa.style.display === 'none';
          pa.style.display = show ? '' : 'none';
          bsp.textContent = show ? (isUS ? 'Hide plans' : 'Ocultar planes') : (isUS ? 'See plans' : 'Ver planes');
        };
      } else if (ME && ME.plan === 'free') {
        z.innerHTML = `
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
          <div class="plan-cur">
            <div class="pc-label">${isUS ? 'Current plan' : 'Plan actual'}</div>
            <div class="pc-name">Founder</div>
            <div class="pc-det">${isUS ? 'Free forever · 7 posts + 2 reels/week' : 'Gratis para siempre · 7 posteos + 2 reels/semana'}</div>
          </div>
        </div>
        <div id="planMsg" style="margin-top:10px"></div>`;
      } else {
        z.innerHTML = `
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
          <div class="plan-cur">
            <div class="pc-label">${isUS ? 'Current plan' : 'Plan actual'}</div>
            <div class="pc-name">${esc(curPlan.name)}</div>
            <div class="pc-det">${esc(curPlan.price_label)}${isUS ? '/mo' : '/mes'} · ${pmMixTxt(curPlan)}${isUS ? '/week' : '/semana'} · ${isUS ? 'renews on its own every month' : 'se renueva solo cada mes'}</div>
          </div>
          ${(ME && ME.billing_provider === 'stripe')
            ? '<button class="btn btn-ghost btn-sm" id="btnStripePortal">Manage subscription</button>'
            : `<button class="btn btn-ghost btn-sm" id="btnCancelSub" style="color:#c0392b">${isUS ? 'Cancel subscription' : 'Cancelar suscripción'}</button>`}
        </div>
        <div id="planMsg" style="margin-top:10px"></div>
        <p style="font-size:11.5px;color:var(--dim)">${(ME && ME.billing_provider === 'stripe') ? 'Manage or cancel your subscription in the secure Stripe portal.' : (isUS ? 'To change plans, first cancel your current subscription and then pick the new one.' : 'Para cambiar de plan, primero cancelá tu suscripción actual y después elegí el nuevo.')}</p>`;
        // (v285) Usuario Stripe: gestionar/cancelar vive en el Billing Portal.
        const btnPortal = $('#btnStripePortal');
        if (btnPortal) btnPortal.onclick = async () => {
          btnPortal.disabled = true; btnPortal.textContent = 'Opening…';
          try {
            const { url } = await api.post('/api/billing/stripe/portal', {});
            location.href = url;
          } catch (e) {
            $('#planMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
            btnPortal.disabled = false; btnPortal.textContent = 'Manage subscription';
          }
        };
        const btnCancel = $('#btnCancelSub');
        if (btnCancel) btnCancel.onclick = async () => {
          if (!confirm(isUS ? 'Cancel your subscription? You keep your plan until the end of the period you already paid for.' : '¿Cancelar tu suscripción? Mantenés tu plan hasta el fin del período ya pago.')) return;
          const reasonRaw = prompt(isUS ? 'Can you tell us why you are leaving? (optional)\n\n1 · Price\n2 · The content did not work for me\n3 · I prefer to do it myself\n4 · Another reason' : '¿Nos contás por qué te vas? (opcional)\n\n1 · Precio\n2 · No me sirvió el contenido\n3 · Prefiero hacerlo yo\n4 · Otro motivo', '');
          const reasonMap = isUS ? { 1: 'Price', 2: 'The content did not work for me', 3: 'I prefer to do it myself', 4: 'Another reason' } : { 1: 'Precio', 2: 'No me sirvió el contenido', 3: 'Prefiero hacerlo yo', 4: 'Otro motivo' };
          const reason = reasonRaw && reasonMap[reasonRaw.trim()] ? reasonMap[reasonRaw.trim()] : String(reasonRaw || '').slice(0, 60);
          const b = $('#btnCancelSub'); b.disabled = true; b.textContent = isUS ? 'Cancelling...' : 'Cancelando...';
          try {
            await api.post('/api/billing/cancel', { reason });
            await refreshSession(); render();
          } catch (e) {
            $('#planMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
            b.disabled = false; b.textContent = isUS ? 'Cancel subscription' : 'Cancelar suscripción';
          }
        };
      }
      // 🎁 50% off por referidos: se aplica automáticamente al suscribirte
      try {
        if (codInfo && codInfo.codigo) {
          const cv = codInfo.codigo;
          const vence = cv.expires_at ? new Date(cv.expires_at).toLocaleDateString(isUS ? 'en-US' : 'es-AR') : null;
          const pleno = curPlan && curPlan.price_label ? curPlan.price_label : '';
          if (codInfo.fuente === 'codigo') {
            z.insertAdjacentHTML('afterbegin', `<div class="pz-disc">${pzIc('gift', 14)} <b>${cv.percent}% off</b> ${isUS ? `with your code <b>${esc(cv.code)}</b>` : `con tu código <b>${esc(cv.code)}</b>`}: ${isUS ? 'it applies automatically when you subscribe' : 'se aplica automáticamente al suscribirte'}${vence ? (isUS ? `. It runs until <b>${vence}</b> — after that, your plan goes back to <b>${esc(pleno)}/mo</b>.` : `. Corre hasta el <b>${vence}</b> — desde ahí tu plan vuelve a <b>${esc(pleno)}/mes</b>.`) : (isUS ? '. No expiry.' : '. Sin vencimiento.')}</div>`);
          } else {
            z.insertAdjacentHTML('afterbegin', `<div class="pz-disc">${pzIc('gift', 14)} ${isUS ? `Your code <b>${esc(cv.code)}</b> (${cv.percent}% off) is active${vence ? ` until <b>${vence}</b>` : ''} — today your ${codInfo.fuente === 'referidos' ? 'referral' : 'guest'} discount is bigger, so that one applies.` : `Tu código <b>${esc(cv.code)}</b> (${cv.percent}% off) está activo${vence ? ` hasta el <b>${vence}</b>` : ''} — hoy tu descuento por ${codInfo.fuente === 'referidos' ? 'referidos' : 'invitado'} es mayor, así que manda ese.`}</div>`);
          }
        }
        if (refInfo && refInfo.discount_active) {
          z.insertAdjacentHTML('afterbegin', `<div class="pz-disc">${pzIc('gift', 14)} ${isUS ? '<b>50% off for referrals</b>: it applies automatically when you subscribe, every month, while your referred business stays on Posty.' : '<b>50% off por referidos</b>: se aplica automáticamente al suscribirte, todos los meses, mientras tu negocio referido siga en Posty.'}</div>`);
        } else if (refInfo && refInfo.invited && !hasActive) {
          z.insertAdjacentHTML('afterbegin', `<div class="pz-disc">${pzIc('gift', 14)} ${isUS ? '<b>You have 20% off as a guest</b>: it applies automatically when you subscribe, every month.' : '<b>Tenés 20% off de invitado</b>: se aplica automáticamente al suscribirte, todos los meses.'}</div>`);
        }
      } catch (e) {}
      // (Pagos lado app) Deep link con agente: PRESELECCIÓN sin
      // auto-click a pago. Abre los planes, destaca la tarjeta del tier,
      // y muestra el banner «Estás contratando <Agente> — <Tier>» (para
      // completo, el precio completo fundador del servidor). Sin agente,
      // el auto-click legacy de abajo sigue intacto.
      if (pzDl.agente && !hasActive) {
        const paDl = document.getElementById('planAll');
        if (paDl) paDl.style.display = '';
        const bspDl = document.getElementById('btnShowPlans');
        if (bspDl) bspDl.textContent = isUS ? 'Hide plans' : 'Ocultar planes';
        const tierNameDl = (plans.find(p => p.id === pzDl.tier) || {}).name || pzDl.tier;
        const agNameDl = pzDl.agente === 'completo'
          ? (isUS ? 'Bambooty complete' : 'Bambooty completo')
          : (pzDl.agente.charAt(0).toUpperCase() + pzDl.agente.slice(1));
        let priceDl = (plans.find(p => p.id === pzDl.tier) || {}).price_label || '';
        if (pzDl.agente === 'completo' && billingData && billingData.completo) {
          const cl = billingData.completo.price_labels ? billingData.completo.price_labels[pzDl.tier] : null;
          if (billingData.completo.prices && billingData.completo.prices[pzDl.tier] != null) { const cpDl = Number(billingData.completo.prices[pzDl.tier]); priceDl = symFor(billingData.currency || 'USD') + cpDl.toLocaleString(isUS ? 'en-US' : 'es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
          else if (cl) priceDl = (pzUsd5 && cl.charAt(0) === '$') ? ('USD ' + cl.slice(1)) : cl;
        }
        const bannerDl = document.createElement('div');
        bannerDl.className = 'pz-dl-banner';
        bannerDl.style.cssText = 'background:#FFF7E6;border:1px solid #FEC14D;border-radius:12px;padding:12px 14px;margin:0 0 12px;font-size:13.5px;line-height:1.5';
        bannerDl.innerHTML = isUS
          ? `You are hiring <b>${esc(agNameDl)} — ${esc(tierNameDl)}</b>${priceDl ? ` · <b>${esc(priceDl)}/mo</b>` : ''}. Pick your plan below — nothing is charged until you confirm.`
          : `Estás contratando <b>${esc(agNameDl)} — ${esc(tierNameDl)}</b>${priceDl ? ` · <b>${esc(priceDl)}/mes</b>` : ''}. Elegí tu plan abajo — no se cobra nada hasta que confirmes.`;
        if (paDl) paDl.insertBefore(bannerDl, paDl.firstChild);
        document.querySelectorAll('#planList .plan-mini').forEach((card) => {
          const btnDl = card.querySelector('[data-sub]');
          if (btnDl && btnDl.dataset.sub === pzDl.tier) card.style.outline = '2px solid var(--cel, #2793C8)';
        });
      }
      // Plan preseleccionado desde /prueba (?plan_sel=): click programático UNA vez
      if (!PZ_AUTO_PLAN && !hasActive && !pzDl.agente) {
        const pq = new URLSearchParams(location.hash.split('?')[1] || '');
        const sel = (pq.get('plan_sel') || '').replace(/[^a-z]/g, '');
        if (sel) {
          PZ_AUTO_PLAN = true;
          try { history.replaceState(null, '', location.pathname + '#/app/ajustes'); } catch (e) {}
          localStorage.removeItem('posta_chosen_plan');
          // Con el plan compacto (v282) las tarjetas nacen plegadas: desplegar
          // antes del click programático para que el paso de pago se vea.
          const paAuto = document.getElementById('planAll');
          if (paAuto) paAuto.style.display = '';
          const bspAuto = document.getElementById('btnShowPlans');
          if (bspAuto) bspAuto.textContent = isUS ? 'Hide plans' : 'Ocultar planes';
          const btn = document.querySelector(`#planList [data-sub="${sel}"]`);
          if (btn && !btn.disabled) btn.click();
        }
      }
      // (Pagos lado app) Cuenta con plan activo + deep link de otro poder:
      // la rama activa no muestra planes; se agrega la sección de compra
      // del poder (mismas tarjetas, banner y preselección, sin auto-click).
      // Posty activo + agente posty no hace nada (la guardia lo bloquearía).
      if (pzDl.agente && pzDl.agente !== 'posty' && hasActive) {
        const tierNameA = (plans.find(p => p.id === pzDl.tier) || {}).name || pzDl.tier;
        const agNameA = pzDl.agente === 'completo' ? (isUS ? 'Bambooty complete' : 'Bambooty completo') : (pzDl.agente.charAt(0).toUpperCase() + pzDl.agente.slice(1));
        let priceA = (plans.find(p => p.id === pzDl.tier) || {}).price_label || '';
        if (pzDl.agente === 'completo' && billingData && billingData.completo) {
          const clA = billingData.completo.price_labels ? billingData.completo.price_labels[pzDl.tier] : null;
          if (billingData.completo.prices && billingData.completo.prices[pzDl.tier] != null) { const cpA = Number(billingData.completo.prices[pzDl.tier]); priceA = symFor(billingData.currency || 'USD') + cpA.toLocaleString(isUS ? 'en-US' : 'es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
          else if (clA) priceA = (pzUsd5 && clA.charAt(0) === '$') ? ('USD ' + clA.slice(1)) : clA;
        }
        const secA = document.createElement('div');
        secA.innerHTML = `
        <div style="margin-top:18px;border-top:1px solid var(--line);padding-top:16px">
          <div style="background:#FFF7E6;border:1px solid #FEC14D;border-radius:12px;padding:12px 14px;margin:0 0 12px;font-size:13.5px;line-height:1.5">${isUS ? `You are hiring <b>${esc(agNameA)} — ${esc(tierNameA)}</b>${priceA ? ` · <b>${esc(priceA)}/mo</b>` : ''}.` : `Estás contratando <b>${esc(agNameA)} — ${esc(tierNameA)}</b>${priceA ? ` · <b>${esc(priceA)}/mes</b>` : ''}.`}</div>
          <div style="font-size:14px;font-weight:800;margin:0 0 12px">${isUS ? 'Choose your plan' : 'Elegí tu plan'}</div>
          <div id="planListDl" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">${plans.map(planCard).join('')}</div>
        </div>`;
        z.appendChild(secA);
        bindSub();
        bindCodigo();
        const plA = secA.querySelector('#planListDl');
        if (plA) plA.addEventListener('click', (e) => {
          if (e.target.closest('[data-sub]')) return;
          const card = e.target.closest('.plan-mini');
          if (!card) return;
          const det = card.querySelector('.pm-detail');
          if (!det) return;
          const more = card.querySelector('[data-plan-more]');
          const open = det.hidden;
          plA.querySelectorAll('.plan-mini').forEach(c => {
            if (c === card) return;
            const d = c.querySelector('.pm-detail');
            const m = c.querySelector('[data-plan-more]');
            if (d && !d.hidden) { d.hidden = true; c.classList.remove('open'); if (m) m.setAttribute('aria-expanded', 'false'); }
          });
          det.hidden = !open;
          card.classList.toggle('open', open);
          if (more) more.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        secA.querySelectorAll('.plan-mini').forEach((card) => {
          const btnA = card.querySelector('[data-sub]');
          if (btnA && btnA.dataset.sub === pzDl.tier) card.style.outline = '2px solid var(--cel, #2793C8)';
        });
      }
    } catch (e) {
      console.error('[planes] error final:', e);
      showPlansError(e);
    }
    };
    run();
  })();
  // Marca
  const bBlog = $('#btnBrandLogo');
  if (bBlog) bBlog.onclick = () => $('#s_logofile').click();
  $$('[data-lightbox]').forEach(el => el.onclick = () => openLightbox(el.dataset.lightbox, el.dataset.video === '1'));
  // Si el creador ya tenía 6 opciones generadas, las regenera con los colores
  // nuevos para que el cambio se vea al instante (cero pasos extra).
  async function refreshCreatorWithNewColors(msgEl) {
    try {
      const cc = (typeof CREATOR !== 'undefined' && CREATOR) || null;
      if (!cc || !Array.isArray(cc.options) || cc.options.length !== 6 || !cc.topic) return false;
      if (msgEl) msgEl.innerHTML = '<span style="font-size:12.5px;color:var(--cel)">' + pzIc('palette', 13) + (enB ? ' Updating your designs…' : ' Actualizando tus diseños…') + '</span>';
      const out = await api.post('/api/creator/options', { topic: cc.topic, productPhoto: cc.productPhoto || undefined });
      if (out && Array.isArray(out.options) && out.options.length === 6) {
        cc.options = out.options; cc.detected = out.detected || null;
        cc.recommendedIndex = out.recommendedIndex || 0;
        cc.recommendedReason = out.recommendedReason || '';
        cc.selected = []; cc.cardPhoto = {};
        return true;
      }
    } catch (e) { /* no bloquea el guardado */ }
    return false;
  }
  const slf = $('#s_logofile');
  if (slf) slf.onchange = async () => {
    const orig = slf.files[0]; slf.value = '';
    if (!orig) return;
    try {
      const nm = (orig.name || '').toLowerCase();
      if (nm.endsWith('.pdf') || nm.endsWith('.docx')) $('#brandMsg').innerHTML = '<span style="font-size:12.5px;color:var(--dim)">' + (enB ? 'Turning your file into an image…' : 'Convirtiendo tu archivo a imagen…') + '</span>';
      const f = await logoFileToImage(orig);
      await uploadAssetFile(f, 'logo');
      try {
        const img = await loadImageFile(f);
        const cols = extractTopColors(img, 3);
        if (cols.length >= 2) await api.put('/api/settings', { brand_colors: cols });
      } catch (e) { /* el logo quedó; los colores se eligen a mano */ }
      SETTINGS = await api.get('/api/settings').catch(() => SETTINGS);
      const refreshed = await refreshCreatorWithNewColors($('#brandMsg'));
      if (refreshed) $('#brandMsg').innerHTML = '<span style="font-size:12.5px;color:var(--cel)">' + pzIc('checkCircle', 13) + (enB ? ' Colors updated in your designs' : ' Colores actualizados en tus diseños') + '</span>';
      render();
    }
    catch (e) { $('#brandMsg').innerHTML = (e && e.cancelled) ? '' : `<span style="color:var(--red);font-size:12.5px">${esc(e.message)}</span>`; }
  };
  // --- vista previa de marca ---
  const lumInk = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return lum > 0.6 ? '#0A1E33' : '#FFFFFF';
  };
  function renderBrandPrev() {
    const logo = assetLogo();
    const pf = $('#brandPf');
    if (pf) pf.innerHTML = logo ? `<img src="${logo.file_path}" alt="logo">` : '';
    const box = $('#brandPrev');
    if (!box) return;
    const c = [$('#s_c0') && $('#s_c0').value, $('#s_c1') && $('#s_c1').value, $('#s_c2') && $('#s_c2').value].filter(Boolean);
    if (!c.length) { box.innerHTML = ''; return; }
    const biz = (PROFILE && PROFILE.business_name) || (enB ? 'Your business' : 'Tu negocio');
    const ink = lumInk(c[0]);
    box.innerHTML = `
      <div class="bp-card" style="background:linear-gradient(135deg,${c[0]},${c[1] || c[0]})">
        <div class="bp-head">${logo ? `<img src="${logo.file_path}">` : ''}<span style="color:${ink}">${esc(biz)}</span></div>
        <div class="bp-title" style="color:${ink};font-family:${(BRAND_FONT_OPTS.find(o => o.id === selFont) || BRAND_FONT_OPTS[0]).fam},sans-serif">${enB ? 'NEW<br>COLLECTION!' : '¡NUEVA<br>COLECCIÓN!'}</div>
        <div><span class="bp-cta" style="background:${c[2] || c[1] || c[0]};color:${lumInk(c[2] || c[1] || c[0])}">${enB ? 'See more' : 'Ver más'} ${pzIc('arrowRight', 13)}</span></div>
      </div>`;
  }
  let brandDirty = false;
  const bDirtyEl = $('#brandDirty');
  function markBrandDirty() { if (!brandDirty) { brandDirty = true; if (bDirtyEl) bDirtyEl.style.display = ''; } }
  const normHex = (v) => {
    let h = String(v || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split('').map(c => c + c).join('');
    return /^[0-9a-fA-F]{6}$/.test(h) ? '#' + h.toUpperCase() : null;
  };
  const syncHexFromPicker = (i) => { const hx = $('#s_h' + i); const pk = $('#s_c' + i); if (hx && pk) hx.value = pk.value.toUpperCase(); };
  ['s_c0', 's_c1', 's_c2'].forEach((id, i) => {
    const pick = document.getElementById(id);
    const hex = document.getElementById('s_h' + i);
    if (pick) pick.addEventListener('input', () => { syncHexFromPicker(i); markBrandDirty(); renderBrandPrev(); });
    if (hex && pick) {
      hex.addEventListener('input', () => {
        const n = normHex(hex.value);
        if (n) { pick.value = n; markBrandDirty(); renderBrandPrev(); }
      });
      hex.addEventListener('change', () => {
        const n = normHex(hex.value);
        hex.value = n || pick.value.toUpperCase();
        if (n) { pick.value = n; markBrandDirty(); renderBrandPrev(); }
      });
    }
  });
  // Reordenar roles: el menú de cada color permite elegir Principal/Secundario/Acento;
  // los colores se intercambian de lugar solos. El rol es posicional: el menú vuelve a su lugar.
  const swapBrandColors = (a, b) => {
    const pa = document.getElementById('s_c' + a), pb = document.getElementById('s_c' + b);
    if (!pa || !pb) return;
    const va = pa.value;
    pa.value = pb.value; pb.value = va;
    syncHexFromPicker(a); syncHexFromPicker(b);
    markBrandDirty(); renderBrandPrev();
  };
  [0, 1, 2].forEach((i) => {
    const sel = document.getElementById('s_r' + i);
    if (sel) sel.addEventListener('change', () => {
      const to = parseInt(sel.value, 10);
      sel.value = String(i);
      if (Number.isInteger(to) && to >= 0 && to <= 2 && to !== i) swapBrandColors(i, to);
    });
  });
  // --- tipografía de titulares (2026-10-26, decisión Valentino) ---
  // 6 opciones, un toque cada una; la vista previa de marca re-renderiza
  // con la fuente elegida. selFont vive en bindSettings como brandDirty:
  // si se re-renderiza sin guardar, vuelve a lo guardado (igual que colores).
  const BRAND_FONT_OPTS = [
    { id: 'montserrat', name: 'Montserrat', fam: 'pz-montserrat', file: 'Montserrat-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'The current one' : 'La actual' },
    { id: 'nunito', name: 'Nunito', fam: 'pz-nunito', file: 'Nunito-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Round and friendly' : 'Redonda y amable' },
    { id: 'playfair', name: 'Playfair Display', fam: 'pz-playfair', file: 'PlayfairDisplay-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Elegant serif' : 'Elegante con serif' },
    { id: 'oswald', name: 'Oswald', fam: 'pz-oswald', file: 'Oswald-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Strong and condensed' : 'Fuerte y condensada' },
    { id: 'fredoka', name: 'Fredoka', fam: 'pz-fredoka', file: 'Fredoka-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Playful' : 'Divertida' },
    { id: 'poppins', name: 'Poppins', fam: 'pz-poppins', file: 'Poppins-700.ttf', desc: (typeof ME !== 'undefined' && ME && ME.lang === 'en') ? 'Geometric' : 'Geométrica' },
  ];
  const brandFontValid = (f) => BRAND_FONT_OPTS.some(o => o.id === f) ? f : 'montserrat';
  let selFont = brandFontValid(SETTINGS && SETTINGS.brand_font);
  function ensureFontFaces() {
    if (document.getElementById('pzFontFaces')) return;
    const st = document.createElement('style');
    st.id = 'pzFontFaces';
    st.textContent = BRAND_FONT_OPTS.map(o => '@font-face{font-family:' + o.fam + ';src:url(/fonts/' + o.file + ') format("truetype");font-display:swap}').join('\n');
    document.head.appendChild(st);
  }
  function renderFontRow() {
    const row = $('#fontRow'); if (!row) return;
    ensureFontFaces();
    row.innerHTML = BRAND_FONT_OPTS.map(o => '<button type="button" data-font="' + o.id + '" style="border:2px solid ' + (o.id === selFont ? 'var(--cel)' : 'var(--line)') + ';border-radius:12px;padding:10px 8px;background:#fff;cursor:pointer;text-align:center;min-width:0">' +
      '<span style="display:block;font-family:' + o.fam + ',sans-serif;font-size:21px;font-weight:700;line-height:1.25;overflow-wrap:break-word">' + (enB ? 'New collection!' : '¡Nueva colección!') + '</span>' +
      '<span style="display:block;font-size:12px;font-weight:700;margin-top:5px">' + (o.id === selFont ? pzIc('check', 14) + ' ' : '') + o.name + '</span>' +
      '<span style="display:block;font-size:11px;color:var(--dim)">' + o.desc + '</span></button>').join('');
    row.querySelectorAll('[data-font]').forEach(b => b.addEventListener('click', () => { selFont = b.dataset.font; markBrandDirty(); renderFontRow(); renderBrandPrev(); }));
  }
  renderBrandPrev(); renderFontRow();
  const bBlogDel = $('#btnBrandLogoDel');
  if (bBlogDel) bBlogDel.onclick = async () => {
    if (!confirm(enB ? 'Remove your brand logo?' : '¿Quitar el logo de tu marca?')) return;
    const logo = assetLogo();
    if (logo && logo.id) { try { await api.del('/api/assets/' + logo.id); } catch (e) {} }
    ASSETS = await api.get('/api/assets').catch(() => []);
    render();
  };
  // Si hay logo pero no colores de marca: detectarlos del logo automáticamente
  (async () => {
    try {
      if (brandColors().length >= 2) return;
      const logo = assetLogo();
      if (!logo) return;
      const img = await loadImageUrl(logo.file_path);
      const cols = extractTopColors(img, 3);
      let filled = 0;
      cols.forEach((c, i) => { const inp = $('#s_c' + i); if (inp && c) { inp.value = c; syncHexFromPicker(i); filled++; } });
      if (filled >= 2) $('#brandMsg').innerHTML = '<span style="color:var(--mut);font-size:12.5px">' + pzIc('palette', 13) + (enB ? ' We detected your colors from your logo — tap Save brand to confirm.' : ' Detectamos tus colores del logo — tocá Guardar marca para confirmar.') + '</span>';
    } catch (e) { /* quedan los valores actuales */ }
  })();
  $('#btnSaveBrand').onclick = async () => {
    const colors = [$('#s_c0').value, $('#s_c1').value, $('#s_c2').value].filter((c, i, a) => a.indexOf(c) === i);
    const untouched = NEUTRAL_TRIO.every((d, i) => (colors[i] || '').toUpperCase() === d);
    if (untouched && !assetLogo()) { $('#brandMsg').innerHTML = `<span style="color:var(--red);font-size:12.5px">${enB ? 'Upload your logo or pick your colors' : 'Subí tu logo o elegí tus colores'}</span>`; return; }
    await api.put('/api/settings', { brand_colors: colors, brand_font: selFont });
    const brandMsgEl = $('#brandMsg');
    brandMsgEl.innerHTML = '<span style="color:var(--cel);font-size:12.5px">' + pzIc('checkCircle', 13) + (enB ? ' Brand saved' : ' Marca guardada') + '</span>';
    brandDirty = false; if (bDirtyEl) bDirtyEl.style.display = 'none';
    SETTINGS = await api.get('/api/settings');
    if (await refreshCreatorWithNewColors(brandMsgEl))
      brandMsgEl.innerHTML = '<span style="color:var(--cel);font-size:12.5px">' + pzIc('checkCircle', 13) + (enB ? ' Brand saved — designs updated' : ' Marca guardada — diseños actualizados') + '</span>';
  };
  // Reiniciar todo: marca (logo, colores, nombre) + posteos pendientes (borradores y
  // programados). Para cuando se cambió de negocio/cuenta. El historial publicado no se toca.
  const btnResetBrand = $('#btnResetBrand');
  if (btnResetBrand) btnResetBrand.onclick = async () => {
    if (!confirm(enB ? 'Reset everything? Your logo, colors, business name and pending posts (drafts and scheduled) are deleted. Your published history is untouched.' : '¿Reiniciar todo? Se borran el logo, los colores, el nombre del negocio y los posteos pendientes (borradores y programados). El historial publicado no se toca.')) return;
    const brandMsgEl = $('#brandMsg');
    try {
      brandMsgEl.innerHTML = '<span style="color:var(--mut);font-size:12.5px">' + (enB ? 'Resetting…' : 'Reiniciando…') + '</span>';
      await api.post('/api/brand/reset', {});
      ASSETS = await api.get('/api/assets').catch(() => []);
      SETTINGS = await api.get('/api/settings').catch(() => SETTINGS);
      await refreshSession();
      brandDirty = false; if (bDirtyEl) bDirtyEl.style.display = 'none';
      render();
    } catch (e) {
      brandMsgEl.innerHTML = `<span style="color:var(--red);font-size:12.5px">${esc(e.message)}</span>`;
    }
  };
  const setDemoMode = async (v) => {
    await api.put('/api/settings', { demo_mode: v });
    if (typeof SETTINGS !== 'undefined' && SETTINGS) SETTINGS.demo_mode = v;
    IG_MODE_WARN = (!v && !(PROFILE && PROFILE.ig_connected));
    // Quedarse en Conexiones tras el re-render (el control vive ahí, v282).
    try { history.replaceState(null, '', location.pathname + '#/app/ajustes?ig=1'); } catch (e) {}
    render();
  };
  const mtr = $('#igModeToReal'); if (mtr) mtr.onclick = () => setDemoMode(false);
  const mtd = $('#igModeToDemo'); if (mtd) mtd.onclick = () => setDemoMode(true);
  const bc = $('#btnIgConn');
  if (bc) bc.onclick = igConnect;
  const bd = $('#btnIgDisc');
  if (bd) bd.onclick = async () => {
    const u = (PROFILE && PROFILE.ig_username) ? '@' + PROFILE.ig_username : (enB ? 'your account' : 'tu cuenta');
    if (!confirm(enB ? `Disconnect ${u} from Posty?\n\nYour scheduled posts will pause until you reconnect.` : `¿Desconectar ${u} de Posty?\n\nTus posteos programados se pausarán hasta que vuelvas a conectar.`)) return;
    track('ig_disconnect'); trackBeacon();
    try {
      await api.post('/api/ig/disconnect');
    } catch (e) {
      // (LOTE DESCONECTAR-REFRESCA) Si la desconexión falla, la vista sigue
      // mostrando el estado conectado y el fallo se VE: nada de silencio.
      const vm = $('#igVerifyMsg');
      if (vm) vm.innerHTML = `<div class="err">${pzIc('reject', 13)} ${enB ? 'Could not disconnect' : 'No se pudo desconectar'}: ${esc(e.message || (enB ? 'try again' : 'probá de nuevo'))}</div>`;
      return;
    }
    // (LOTE DESCONECTAR-REFRESCA) El servidor ya desconectó, pero PROFILE en
    // memoria sigue con ig_connected=1 y render() repintaba «Conectada» para
    // siempre (video de Valentino 17/11: «No desconecta» con el servidor ya
    // desconectado). Se re-lee la sesión con force — refreshSession sin
    // force no viaja si la sesión se cargó hace menos de 45 s — y recién
    // ahí se repinta: la fila pasa al estado real (Conectar Instagram).
    try { await refreshSession(true); } catch (e) {}
    render();
  };
  const stampVerified = () => {
    const d = new Date();
    IG_VERIFIED_AT = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const bv = $('#btnIgVerify');
  if (bv) bv.onclick = async () => {
    const vm = $('#igVerifyMsg');
    if (vm) vm.innerHTML = '<div class="hint">' + pzIc('search', 13) + (enB ? ' Verifying your Instagram connection…' : ' Verificando tu conexión con Instagram…') + '</div>';
    try {
      const r = await api.get('/api/ig/sync');
      if (r && r.username) {
        PROFILE.ig_username = r.username;
        stampVerified();
        render();
      } else if (vm) {
        vm.innerHTML = `<div class="err">${pzIc('reject', 13)} ${enB ? 'Could not verify' : 'No se pudo verificar'}: ${esc((r && r.error) || (enB ? 'empty response' : 'respuesta vacía'))}</div>`;
      }
    } catch (e) {
      if (vm) vm.innerHTML = `<div class="err">${pzIc('reject', 13)} ${enB ? 'Verification failed' : 'La verificación falló'}: ${esc(e.message)}</div>`;
    }
  };
  const igProLink = $('#igProLink');
  if (igProLink) igProLink.onclick = (e) => { e.preventDefault(); const g = $('#igProGuide'); if (g) g.style.display = g.style.display === 'none' ? '' : 'none'; };
  try { pzFillBioSeal(); } catch (e) {}
  // Actualizar lo que Posty sabe de mí (v282): UN solo botón que corre los
  // tres actualizaciones EN ORDEN — estilo visual → cómo escribo → brief (el
  // brief se compone de los otros dos: NEGOCIO + VOZ + VISUAL + MARCA, por
  // eso va último). Si un paso falla, se dice cuál y no se finge éxito.
  const bKnow = $('#btnKnowUpdate');
  if (bKnow) bKnow.onclick = async () => {
    const m = $('#knowMsg');
    const steps = enB ? [
      ['your visual style', '/api/style-visual/analyze'],
      ['how you write', '/api/caption-style/analyze'],
      ['your brief', '/api/client-brief/refresh'],
    ] : [
      ['tu estilo visual', '/api/style-visual/analyze'],
      ['cómo escribís', '/api/caption-style/analyze'],
      ['tu brief', '/api/client-brief/refresh'],
    ];
    bKnow.disabled = true;
    for (let i = 0; i < steps.length; i++) {
      if (m) m.textContent = enB ? `Updating ${steps[i][0]}… (${i + 1} of ${steps.length})` : `Actualizando ${steps[i][0]}… (${i + 1} de ${steps.length})`;
      try {
        const r = await api.post(steps[i][1]);
        if (!r || !r.ok) {
          if (m) m.textContent = enB ? `It stopped at ${steps[i][0]}: ${(r && r.error) || 'try again'}.` : `Se cortó en ${steps[i][0]}: ${(r && r.error) || 'probá de nuevo'}.`;
          bKnow.disabled = false;
          return;
        }
      } catch (e) {
        if (m) m.textContent = enB ? `It stopped at ${steps[i][0]}: try again.` : `Se cortó en ${steps[i][0]}: probá de nuevo.`;
        bKnow.disabled = false;
        return;
      }
    }
    if (m) m.textContent = enB ? 'Done — Posty now knows who you are: what you sell, how you talk and how you look.' : 'Listo Posty ya sabe quién sos: qué vendés, cómo hablás y cómo te ves.';
    bKnow.disabled = false;
  };
  // Carga manual del @ sin conectar (v282): el campo vive en Conexiones y
  // guarda solo. PUT /api/profile NO es parcial-safe (sin business_name
  // devuelve 400; con él, pisa todos los campos), así que se manda el perfil
  // vigente completo con el @ nuevo — las ediciones sin guardar de Tu
  // negocio no se tocan (siguen en su formulario, con su propio Guardar).
  const bIgU = $('#btnIgUserSave');
  if (bIgU) bIgU.onclick = async () => {
    const inp = $('#s_iguser');
    const m = $('#igUserMsg');
    const v = ((inp && inp.value) || '').trim().replace(/^@+/, '');
    bIgU.disabled = true;
    try {
      await api.put('/api/profile', {
        business_name: (PROFILE && PROFILE.business_name) || '',
        ig_username: v,
        category: (PROFILE && PROFILE.category) || 'otro',
        tone: (PROFILE && PROFILE.tone) || '',
        description: (PROFILE && PROFILE.description) || '',
        competitors: (PROFILE && PROFILE.competitors) || '',
        goal: (PROFILE && PROFILE.goal) || '',
        monthly_goal: (PROFILE && PROFILE.monthly_goal) || '',
      });
      PROFILE = await api.get('/api/profile');
      if (m) m.innerHTML = '<span style="color:var(--cel);font-size:12.5px">' + pzIc('checkCircle', 13) + (enB ? ' Saved — Posty analyzes you with that @.' : ' Guardado — Posty te analiza con ese @.') + '</span>';
    } catch (e) {
      if (m) m.innerHTML = `<span style="color:#B3402E;font-size:12.5px">${esc((e && e.message) || (enB ? 'Could not save' : 'No se pudo guardar'))}</span>`;
    }
    bIgU.disabled = false;
  };
  const igRetry = $('#btnIgRetry');
  if (igRetry) igRetry.onclick = () => igConnect();
  // Si está conectado pero el username quedó vacío: sincronizar solo (reintenta una vez a los 10s)
  if (PROFILE && PROFILE.ig_connected && !PROFILE.ig_username) {
    const doIgSync = async (isRetry) => {
      const m = $('#igMsg');
      const bindRetry = () => {
        const rb = $('#igSyncRetry');
        if (rb) rb.onclick = (ev) => { ev.preventDefault(); doIgSync(false); };
      };
      try {
        const r = await api.get('/api/ig/sync');
        if (r && r.username) { PROFILE.ig_username = r.username; render(); return; }
        throw new Error((r && r.error) || (enB ? 'empty response' : 'respuesta vacía'));
      } catch (e) {
        if (!isRetry) {
          if (m) m.innerHTML = `<div class="hint">${pzIc('refresh', 13)} ${enB ? 'Syncing your Instagram account…' : 'Sincronizando tu cuenta de Instagram…'}</div>`;
          setTimeout(() => doIgSync(true), 10000);
        } else {
          if (m) m.innerHTML = `<div class="err">${pzIc('alert', 13)} ${enB ? 'Could not read your Instagram @' : 'No se pudo leer tu @ de Instagram'}: ${esc(e.message)} <a href="#" id="igSyncRetry" style="color:var(--cel);font-weight:700">${enB ? 'Retry' : 'Reintentar'}</a></div>`;
          bindRetry();
        }
      }
    };
    doIgSync(false);
  }
  // Verificación silenciosa: conectado con username → tildar el checklist sin pedir taps
  if (PROFILE && PROFILE.ig_connected && PROFILE.ig_username && !IG_VERIFIED_AT) {
    (async () => {
      try {
        const r = await api.get('/api/ig/sync');
        if (r && r.username) { PROFILE.ig_username = r.username; stampVerified(); render(); }
      } catch (e) { /* queda sin verificar; el botón manual sigue disponible */ }
    })();
  }
}

/* ---------- Sello de bio opt-in (capa de visibilidad, mecanismo 5) ----------
 * Tarjeta UNA sola vez en Conexiones: si el dueño quiere, copia el sello y
 * lo pega ÉL en su bio (su perfil, su mano — jamás se escribe automático).
 * La decisión queda registrada (profiles.bio_seal) para medir adopción y
 * para no volver a ofrecerla. */
async function pzFillBioSeal() {
  const slot = document.getElementById('pzBioSealSlot');
  if (!slot) return;
  try {
    if (typeof pzVisibility !== 'function') return;
    const st = await pzVisibility();
    if (!st || !st.ok || !st.bio_seal || st.bio_seal.state !== '') return;
    const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
    const seals = en
      ? ['📲 Content: @postycommunitymanager', '✨ My content is made by @postycommunitymanager']
      : ['📲 Contenido: @posty.communitymanager', '✨ Mi contenido lo hace @posty.communitymanager'];
    slot.innerHTML = `<div style="border:1px dashed var(--line);border-radius:14px;padding:14px;background:#F8FBFD;margin-top:18px">
      <div style="font-weight:800;margin-bottom:4px">${en ? pzIc('tag', 14) + ' Your Posty seal (optional)' : pzIc('tag', 14) + ' Tu sello Posty (opcional)'}</div>
      <p style="color:var(--mut);font-size:12.5px;margin:0 0 10px">${en ? 'Some businesses add a line like this to their Instagram bio so followers know their content is cared for. It is your profile: you paste it by hand, only if you like it.' : 'Algunos negocios suman una línea así a su bio de Instagram para que sus seguidores sepan que su contenido está cuidado. Es tu perfil: la pegás vos a mano, solo si te gusta.'}</p>
      ${seals.map((s, i) => `<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><code style="flex:1;background:#fff;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:13px">${esc(s)}</code><button class="btn btn-soft btn-sm" data-seal-copy="${i}">${en ? 'Copy' : 'Copiar'}</button></div>`).join('')}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;align-items:center">
        <button class="btn btn-primary btn-sm" id="pzSealOk">${en ? pzIc('heart', 13) + ' I added it' : pzIc('heart', 13) + ' Ya lo sumé'}</button>
        <button class="btn btn-ghost btn-sm" id="pzSealNo">${en ? 'Not now' : 'Ahora no'}</button>
        <span id="pzSealMsg" style="font-size:12px"></span>
      </div></div>`;
    slot.querySelectorAll('[data-seal-copy]').forEach((b) => {
      b.onclick = async () => {
        const t = seals[Number(b.dataset.sealCopy)];
        let copied = false;
        try { await navigator.clipboard.writeText(t); copied = true; } catch (e) {
          const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
          try { copied = document.execCommand('copy'); } catch (e2) {}
          ta.remove();
        }
        const m = document.getElementById('pzSealMsg');
        if (m) m.textContent = copied ? (en ? 'Copied — paste it in your bio' : 'Copiado — pegalo en tu bio') : t;
      };
    });
    const done = async (state, msg) => {
      try { await api.post('/api/visibility/bio-seal', { state }); } catch (e) {}
      if (typeof PZ_VIS_PROMISE !== 'undefined') PZ_VIS_PROMISE = null;
      slot.innerHTML = msg ? `<p class="hint" style="margin-top:14px">${msg}</p>` : '';
    };
    const okB = document.getElementById('pzSealOk');
    if (okB) okB.onclick = () => done('accepted', en ? pzIc('heart', 14) + ' Seal on — thanks for showing it!' : pzIc('heart', 14) + ' ¡Sello puesto! Gracias por mostrarlo.');
    const noB = document.getElementById('pzSealNo');
    if (noB) noB.onclick = () => done('dismissed', '');
  } catch (e) {}
}
