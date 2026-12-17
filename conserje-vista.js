'use strict';

// =====================================================================
// LOTE VISTA-CONSERJE — LA CONSOLA DEL OPERADOR (bamboo)
// =====================================================================
// La vista que el mock aprobado por Valentino (18/11/2026) dibujó en
// vidrio sobre navy: a la izquierda las cuentas que el equipo atiende,
// al centro la ficha viva de cada una (su semana, su feed, su
// fundamento, su tratamiento), a la derecha lo que espera decisión y
// el registro de lo ya decidido, y abajo la cola de producción.
//
// REGLA DE ORO DE ESTA SUPERFICIE: nada se inventa. Cada número sale
// de la DB en el acto (posteos, casos, pedidos de voz, impulsos,
// registro del equipo). Lo que no tiene fuente no se muestra: sin
// snapshot de IG no hay feed (lo dice el endpoint del feed), sin plan
// de prueba no hay formatos, sin fila en ad_boosts no hay impulso.
// Un estado de consola inventado o vencido es la clase de error
// prohibida de la casa — por eso cada acción de la consola escribe en
// la misma fuente que la lee (la decisión de revisión, el estado del
// pedido de voz, el registro del equipo) y la vista se relee entera.
//
// Fuentes que esta vista compone (todas existentes):
//   · support-cases      — casos, pendientes de chat, pedidos de voz,
//                          registro del equipo (support_team_log).
//   · conserje-revision  — la cola de la noche (el posteo de mañana y
//                          su decisión), la ficha del cliente, la etapa.
//   · modelo-nuevo       — el plan de la semana de prueba (slots con
//                          nombre, formato y fecha) desde trial_cache.
//   · image-styles       — las familias de dirección de arte: el
//                          catálogo REAL de tratamientos.
//
// (LOTE CONSERJE-FORMA — la forma que dictó el dueño el 2026-11-22:
// la consola muestra EL PRESENTE VIVO en sus tres columnas. A la
// izquierda, la CARTERA VIVA: solo relaciones vivas — prueba
// corriendo, cliente pago y la casa — computadas de los datos reales
// (claseDeCuenta), no de la columna plan_status guardada. Al centro,
// la PRODUCCIÓN DE MAÑANA (produccionManana): el día que se está
// preparando, un día adelantado, con su semáforo arriba de todo. A la
// derecha, HOY NECESITA UNA MANO (decisiones): pedidos, decisiones
// del dueño, problemas y plata — todo de hoy, con la regla de
// fósiles: lo que se resolvió solo no aparece nunca, y lo que sigue
// real entra con fecha de hoy. La ficha del cliente sigue existiendo
// como drill-in desde cualquier columna.)
// Lo único nuevo que persiste esta vista es la tabla
// conserje_tratamientos: el tratamiento (familia) que el equipo le
// asigna a cada negocio, con su guarda — una familia la lleva UN solo
// negocio a la vez; si otro ya la tiene, la asignación NO se aplica y
// la consola avisa de quién es (la colisión se devuelve, no se pisa).

const supportCases = require('./support-cases');
const conserjeRevision = require('./conserje-revision');
const modeloNuevo = require('./modelo-nuevo');
const { dayKeyInTz } = require('./morning-post-push');

function safe(fn, fallback) { try { const r = fn(); return r === undefined ? fallback : r; } catch (e) { return fallback; } }
function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) : s; }
function toMs(s) {
  if (!s) return NaN;
  const d = new Date(String(s).replace(' ', 'T'));
  return isNaN(d) ? NaN : d.getTime();
}
function normIg(s) { return String(s || '').trim().replace(/^@/, '').toLowerCase(); }
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// (LOTE RITMO-DE-POSTEOS) ¿El día key (YYYY-MM-DD) es día de posteo en
// el ritmo que el dueño eligió en Ajustes? users.ritmo_dias es la
// cadena de 7 caracteres '0'/'1' (índice 0 = lunes ISO 1 … 6 = domingo
// ISO 7). Sin elección guardada, con un dato ilegible o con menos de 2
// activos, mandan los 7 días (el predeterminado). Ante cualquier error
// de lectura: es día de posteo (la deuda se sigue viendo; el ritmo
// nunca esconde un problema por un fallo de lectura).
function esDiaDeRitmoDe(db, uid, key) {
  try {
    const mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!mm) return true;
    const row = db.prepare('SELECT ritmo_dias FROM users WHERE id = ?').get(uid);
    const raw = String((row && row.ritmo_dias) || '');
    if (!/^[01]{7}$/.test(raw)) return true;
    if (raw.split('').filter((c) => c === '1').length < 2) return true;
    const wd = new Date(Date.UTC(+mm[1], +mm[2] - 1, +mm[3])).getUTCDay();
    return raw[(wd === 0 ? 7 : wd) - 1] === '1';
  } catch (e) { return true; }
}

function shiftDayKey(key, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n, 12, 0, 0));
  return d.toISOString().slice(0, 10);
}
function diaCortoDeKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  const wd = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return DIAS_CORTOS[wd];
}
function fechaCortaDeKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  return Number(m[3]) + ' ' + MESES_CORTOS[+m[2] - 1];
}

// ---------------------------------------------------------------------
// TRATAMIENTOS — la familia de dirección de cada negocio
// ---------------------------------------------------------------------
const FAMILIA_NOMBRES = {
  flatlay: 'Flatlay cenital', studio: 'Estudio / producto', macro: 'Macro detalle',
  levitation: 'Levitación', cinematic: 'Cinematográfico', luxury: 'Lujo',
  pop: 'Pop editorial', lifestyle: 'Lifestyle', duo_split: 'Antes / después',
  typo: 'Tipográfico', tech: 'Tech', action: 'Acción / proceso',
  corporate: 'Corporativo', carousel: 'Carrusel', miniature: 'Miniatura',
  premium_generic: 'Premium',
};

function ensureTratSchema(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS conserje_tratamientos (
      user_id INTEGER PRIMARY KEY,
      familia TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      actor TEXT NOT NULL DEFAULT 'equipo'
    )`);
  } catch (e) { /* sin tabla: la vista lo declara en asignaciones=null */ }
}

// El catálogo sale del repertorio real de estilos (image-styles): las
// familias que efectivamente existen entre los presets, con cuántos
// estilos tiene cada una. Sin módulo de estilos, catálogo vacío.
function catalogoTratamientos(db) {
  ensureTratSchema(db);
  const conteo = {};
  try {
    const imageStyles = require('./image-styles');
    for (const s of imageStyles.listStyles()) {
      const fam = imageStyles.styleFamilyOf(s);
      if (fam) conteo[fam] = (conteo[fam] || 0) + 1;
    }
  } catch (e) { /* sin catálogo: el selector no se muestra */ }
  const familias = Object.keys(conteo).sort().map((key) => ({
    key, nombre: FAMILIA_NOMBRES[key] || key, estilos: conteo[key],
  }));
  const rows = safe(() => db.prepare(
    `SELECT t.user_id, t.familia, p.business_name, p.ig_username
     FROM conserje_tratamientos t LEFT JOIN profiles p ON p.user_id = t.user_id`).all(), null);
  const asignaciones = {};
  if (rows) {
    for (const r of rows) {
      asignaciones[r.user_id] = {
        familia: r.familia || '',
        business_name: r.business_name || '', ig_username: r.ig_username || '',
      };
    }
  }
  return { familias, asignaciones };
}

function tratamientoDe(db, uid) {
  ensureTratSchema(db);
  const r = safe(() => db.prepare(
    'SELECT familia FROM conserje_tratamientos WHERE user_id = ?').get(Number(uid)), null);
  return r ? String(r.familia || '') : '';
}

// Asignar el tratamiento de un negocio. LA GUARDA: si la familia ya la
// lleva OTRO negocio, no se aplica nada y se devuelve la colisión con
// el nombre del que la tiene — la consola avisa y el selector vuelve.
function asignarTratamiento(db, userId, familia, actor) {
  ensureTratSchema(db);
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const user = safe(() => db.prepare('SELECT id FROM users WHERE id = ?').get(uid), null);
  if (!user) return { ok: false, error: 'sin_usuario' };
  const fam = String(familia || '').trim().toLowerCase();
  if (!fam) {
    safe(() => db.prepare('DELETE FROM conserje_tratamientos WHERE user_id = ?').run(uid), null);
    supportCases.logTeamAction(db, { actor: actor || 'equipo', action: 'tratamiento', userId: uid, detalle: 'Tratamiento retirado desde la consola.' });
    return { ok: true, user_id: uid, familia: '' };
  }
  const cat = catalogoTratamientos(db);
  if (!cat.familias.some((f) => f.key === fam)) return { ok: false, error: 'familia_invalida' };
  const choque = safe(() => db.prepare(
    `SELECT t.user_id, p.business_name, p.ig_username FROM conserje_tratamientos t
     LEFT JOIN profiles p ON p.user_id = t.user_id
     WHERE t.familia = ? AND t.user_id <> ?`).get(fam, uid), null);
  if (choque) {
    return {
      ok: false, error: 'colision', familia: fam,
      ocupa: {
        user_id: choque.user_id,
        business_name: choque.business_name || '',
        ig_username: choque.ig_username || '',
      },
    };
  }
  safe(() => db.prepare(
    `INSERT INTO conserje_tratamientos (user_id, familia, updated_at, actor) VALUES (?, ?, datetime('now'), ?)
     ON CONFLICT(user_id) DO UPDATE SET familia = excluded.familia, updated_at = datetime('now'), actor = excluded.actor`)
    .run(uid, fam, actor || 'equipo'), null);
  const nombre = FAMILIA_NOMBRES[fam] || fam;
  supportCases.logTeamAction(db, { actor: actor || 'equipo', action: 'tratamiento', userId: uid, detalle: 'Tratamiento asignado: ' + nombre + ' (' + fam + ').' });
  return { ok: true, user_id: uid, familia: fam };
}

// ---------------------------------------------------------------------
// EL PLAN DE PRUEBA de una cuenta (trial_cache + modelo-nuevo)
// ---------------------------------------------------------------------
function planDePrueba(db, u) {
  const claves = [];
  const igs = [u && u.ig_username, u && u.guest_ig].map(normIg).filter(Boolean);
  for (const ig of igs) if (!claves.includes(ig)) claves.push(ig);
  if (u && u.guest_domain) {
    const dom = 'web:' + String(u.guest_domain).trim().toLowerCase();
    if (!claves.includes(dom)) claves.push(dom);
  }
  for (const clave of claves) {
    const row = safe(() => db.prepare('SELECT payload FROM trial_cache WHERE ig = ?').get(clave), null);
    if (!row || !row.payload) continue;
    let payload = null;
    try { payload = JSON.parse(row.payload); } catch (e) { continue; }
    const plan = modeloNuevo.planSemanaPrueba(payload);
    if (plan) return { plan, cache_key: clave };
  }
  return null;
}

// ---------------------------------------------------------------------
// LA PRUEBA COMPLETA (LOTE CONSERJE-PRUEBA-COMPLETA — la regla del
// dueño, 29/11: «una prueba que ya dio sus 3 posteos no debe nada
// más»). La señal es REAL, no el plan: cuentan los posteos de la
// prueba efectivamente PUBLICADOS (status 'published', sin stories —
// la cuota es de posteos de feed) contra la cuota de la prueba (los
// slots del plan; sin plan, los 3 de la política — server.js:
// TRIAL_DAYS = 3, un posteo por día). Con publicados >= cuota la
// cuenta está en «prueba completa»: no genera urgencia sin_posteo_hoy,
// no genera pieza_falta de hoy ni de mañana, su mini no dice «falta»
// y su frase del pase pasa a ser la de cierre. Con piezas listas pero
// NO publicadas todavía, nada se completa: la falta sigue siendo un
// problema real. Caso que lo destapó: la cohorte 127–137 y la tanda
// 140–144 — las 15 con sus 3 posteos published y la vista gritando
// sin_posteo_hoy + pieza_falta (user 132, Barpizzeria Lodefran).
// ---------------------------------------------------------------------
const CUOTA_PRUEBA = 3;
function publicadosDePrueba(db, uid) {
  const r = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND status = 'published'
     AND COALESCE(media_type, '') <> 'story'`).get(Number(uid)), { c: 0 });
  return Number((r && r.c) || 0);
}
function pruebaCompletaDe(db, uid, plan) {
  const total = plan && Array.isArray(plan.slots) && plan.slots.length ? plan.slots.length : CUOTA_PRUEBA;
  const publicados = publicadosDePrueba(db, uid);
  return { completa: publicados >= total, publicados, total };
}

// ---------------------------------------------------------------------
// LA CARTERA VIVA (LOTE CONSERJE-FORMA — la forma que dictó el dueño
// el 2026-11-22): la lista del Conserje muestra RELACIONES VIVAS, no
// el estado guardado en users.plan_status — esa columna queda en
// 'trial' para siempre y hoy 42 de 43 cuentas figuran «prueba» aunque
// su prueba terminó hace semanas. La clase de cada cuenta se computa
// en el acto desde los datos reales:
//   · casa              — la cuenta del dueño (user 12), su vidriera
//                         de trabajo diario: siempre está.
//   · pago              — plan_status 'active' (o 'past_due': cliente
//                         pago en gracia, la suscripción sigue viva).
//   · prueba_corriendo  — plan_status 'trial' con el reloj corriendo
//                         (trial_started_at > 0, la conexión ya pasó) y
//                         el fin efectivo de la prueba en el futuro.
//   · prueba_pendiente  — plan_status 'trial' nacida pendiente de
//                         conexión (trial_started_at = 0, el reloj de
//                         PRUEBA-CONECTA no arrancó) CON la semana
//                         armada (plan en trial_cache o posteos) Y la
//                         invitación todavía vigente: su propio
//                         trial_ends_at (o la extensión, o los 3 días
//                         desde la creación) sin pasar. Vencida sin
//                         conexión, la invitación murió: sale de la
//                         lista (LOTE CONSERJE-CARTERA-VERDAD).
//   · demo              — la cuenta demo de la casa (email
//                         @bambooty.test): se ve en «Todos» con su
//                         rótulo, jamás cuenta como cliente ni prueba.
//   · null              — no es relación viva: su prueba corrió y
//                         terminó, canceló, o nunca se armó. NO entra
//                         a la lista; su ficha e historia quedan en el
//                         registro (cliente() la sigue leyendo) y si
//                         vuelve, vuelve.
// El fin efectivo replica trialEffectiveEnd de server.js (la política
// vigente: TRIAL_DAYS = 3 desde el arranque real del reloj, con la
// extensión manual vigente mandando si está en el futuro).
// ---------------------------------------------------------------------
const TRIAL_DAYS = 3; // server.js: const TRIAL_DAYS = 3 (la política)

function finEfectivoPrueba(u, nowMs) {
  if (!u) return 0;
  if (u.trial_started_at !== undefined && u.trial_started_at !== null && Number(u.trial_started_at) === 0) return Infinity;
  const ext = Number(u.trial_extended_until || 0);
  if (ext > nowMs) return ext;
  const tEnds = Number(u.trial_ends_at || 0);
  if (!tEnds) return 0;
  const startedMs = Number(u.trial_started_at) > 0 ? Number(u.trial_started_at) : 0;
  const cMs = startedMs || Date.parse(String(u.created_at || '').replace(' ', 'T') + 'Z');
  const policyEnd = cMs ? cMs + TRIAL_DAYS * 86400000 : Infinity;
  return Math.min(tEnds, policyEnd);
}

function claseDeCuenta(db, u, nowMs) {
  const uid = Number(u && u.id) || 0;
  if (!uid) return { clase: null };
  if (uid === conserjeRevision.OWNER_USER_ID) return { clase: 'casa' };
  // (LOTE PADRÓN-CIERRE · auditoría 24/11, hallazgos 1 y 7) La marca
  // de cierre manda sobre el plan: una cuenta en hold (el cierre
  // registrado del equipo, POST /api/admin/hold) sale del padrón
  // aunque su plan_status siga «active» — el caso de la cuenta
  // cerrada @posta.hacetodo, que figuraba como cliente pago. La
  // casa quedó exceptuada arriba, como decidió el tablero.
  if (Number(u.hold) === 1) return { clase: null, cerrada: true };
  // (LOTE RUIDO-ESPACIOS · auditoría 24/11, hallazgo 6) Los espacios
  // del dueño no son clientes: si la cuenta es un espacio del login
  // de la casa (login_spaces), su clase es «espacio», con su tipo —
  // nunca «pago», aunque su plan_status diga active.
  const esp = safe(() => db.prepare(
    'SELECT kind FROM login_spaces WHERE space_user_id = ? AND login_user_id = ?')
    .get(uid, conserjeRevision.OWNER_USER_ID), null);
  if (esp) return { clase: 'espacio', espacio_kind: String(esp.kind || 'negocio') };
  // (LOTE CONSERJE-CARTERA-VERDAD) La cuenta demo de la casa (email
  // @bambooty.test: Café Aroma) no es cliente ni prueba de nadie: su
  // propia clase «demo» — se ve en «Todos» con su rótulo, pero jamás
  // cuenta como cliente pago (figuraba como el ÚNICO «cliente» del
  // panel con 0 pagos reales). El dominio es el de la casa, exacto:
  // «.test» a secas es la convención de datos falsos de las suites
  // (pago@real.test ES un cliente pago en ese mundo).
  if (/@bambooty\.test$/i.test(String(u.email || ''))) return { clase: 'demo' };
  const st = String((u && u.plan_status) || '');
  if (st === 'active' || st === 'past_due') return { clase: 'pago' };
  if (st !== 'trial') return { clase: null };
  const started = (u.trial_started_at === undefined || u.trial_started_at === null)
    ? null : Number(u.trial_started_at);
  if (started === 0) {
    // (LOTE CONSERJE-CARTERA-VERDAD) La invitación pendiente también
    // vence: su propio trial_ends_at (o la extensión vigente, o los
    // 3 días desde la creación si no hay fecha) es su fecha límite
    // para conectar. Vencida sin conexión, ya no es relación viva —
    // la cohorte del 23/11 seguía listada días después con su ventana
    // cerrada. Si conecta tarde, vuelve sola como prueba corriendo.
    const extP = Number(u.trial_extended_until || 0);
    let finInv = extP > nowMs ? extP : Number(u.trial_ends_at || 0);
    if (!finInv) {
      const cMsP = Date.parse(String(u.created_at || '').replace(' ', 'T') + 'Z');
      finInv = cMsP ? cMsP + TRIAL_DAYS * 86400000 : Infinity;
    }
    if (!(finInv > nowMs)) return { clase: null };
    // Pendiente de conexión: entra solo si su semana existe de verdad
    // (el mismo criterio con que la puerta deja invitados a medio
    // abrir fuera del roster: plan armado o posteos ya cargados).
    const conPlan = !!planDePrueba(db, u);
    const conPosts = conPlan ? true : safe(() => db.prepare(
      'SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get(uid), { c: 0 }).c > 0;
    // FUNDAMENTO-NACIMIENTO (M371): sin plan ni posteos la cuenta
    // era INVISIBLE (clase null) hasta vencer en silencio (162/163/
    // 164). Ahora entra como rescate visible dentro de su ventana:
    // se ve, se cuenta y el email T1-b la levanta antes de las 48 h.
    return (conPlan || conPosts)
      ? { clase: 'prueba_pendiente', pendiente_conexion: true }
      : { clase: 'prueba_pendiente', pendiente_conexion: true, rescate: true };
  }
  const fin = finEfectivoPrueba(u, nowMs);
  if (!(fin > nowMs)) return { clase: null };
  const tz = conserjeRevision.accountTz(db, uid);
  return {
    clase: 'prueba_corriendo',
    dias_restantes: Math.max(0, Math.ceil((fin - nowMs) / 86400000)),
    termina_ms: fin,
    termina_key: safe(() => dayKeyInTz(new Date(fin), tz), ''),
  };
}

// ---------------------------------------------------------------------
// RACHA — días seguidos con un posteo publicado, en la zona de la cuenta
// ---------------------------------------------------------------------
function rachaDe(db, uid, tz, nowMs) {
  const rows = safe(() => db.prepare(
    `SELECT published_at, scheduled_at FROM posts WHERE user_id = ? AND status = 'published'`).all(Number(uid)), []);
  const dias = new Set();
  for (const r of rows) {
    const t = toMs(r.published_at || r.scheduled_at);
    if (Number.isFinite(t)) { const k = safe(() => dayKeyInTz(new Date(t), tz), ''); if (k) dias.add(k); }
  }
  if (!dias.size) return 0;
  let cursor = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  if (!cursor) return 0;
  if (!dias.has(cursor)) cursor = shiftDayKey(cursor, -1); // hoy todavía no salió: la racha se mide hasta ayer
  let n = 0;
  while (cursor && dias.has(cursor)) { n++; cursor = shiftDayKey(cursor, -1); }
  return n;
}

// Pendientes de UNA cuenta, por clase — las mismas fuentes que cuentan
// las superficies existentes (chat sin responder del modo conserje,
// pedidos de voz sin revisión, casos abiertos, el posteo de mañana sin
// decidir en la cola de la noche).
function pendientesDe(db, uid, nowMs) {
  try { supportCases.ensureSchema(db); } catch (e) { /* las lecturas caen a su fallback */ }
  const lastId = safe(() => {
    const r = db.prepare(`SELECT MAX(chat_msg_id) AS m FROM support_team_log WHERE user_id = ? AND action = 'responder_chat'`).get(Number(uid));
    return r && r.m != null ? Number(r.m) : 0;
  }, 0);
  const chat = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM chat_messages WHERE user_id = ? AND role = 'user' AND id > ?`).get(Number(uid), lastId), { c: 0 }).c || 0;
  // El mismo criterio de la lista de pedidos: pendiente = sin fila en
  // support_voz_pedidos o con estado 'pendiente', sobre las últimas 60
  // notas de la cuenta.
  const voz = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM chat_messages m
     WHERE m.user_id = ? AND m.role = 'user' AND m.hilo IN ('post', 'semana', 'general')
       AND m.id IN (SELECT id FROM chat_messages WHERE user_id = ? AND role = 'user'
                    AND hilo IN ('post', 'semana', 'general') ORDER BY id DESC LIMIT 60)
       AND NOT EXISTS (SELECT 1 FROM support_voz_pedidos v WHERE v.message_id = m.id AND v.estado <> 'pendiente')`)
    .get(Number(uid), Number(uid)), { c: 0 }).c || 0;
  const casos = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM support_cases WHERE user_id = ? AND estado <> 'cerrado'`).get(Number(uid)), { c: 0 }).c || 0;
  let revision = 0;
  // (LOTE CONSERJE-IMAGEN-COMPLETA-Y-SIMPLE · verdad de estados) La
  // revisión pendiente cuenta como «pieza de mañana» SOLO si el
  // candidato está armado para mañana (programado para la fecha, o
  // propuesta con horario de esa fecha: media + caption + horario).
  // Un borrador sin fecha — el eterno que nunca se programó — NO es
  // la pieza de mañana aunque viva en la cola: es una revisión
  // pendiente, y la tarjeta lo dice así (caso probado: usuario 106,
  // borrador #686 sin fecha pintando «Pieza de mañana para decidir»
  // con la semana de mañana vacía).
  let revisionManana = 0;
  try {
    const fecha = conserjeRevision.fechaRevision(db, nowMs);
    const tz = conserjeRevision.accountTz(db, Number(uid));
    const hay = conserjeRevision.posteoDeManana(db, Number(uid), fecha, tz);
    if (hay && hay.post && !conserjeRevision.revisionDe(db, Number(uid), fecha)) {
      revision = 1;
      if (hay.origen === 'programado') revisionManana = 1;
      else if (hay.post.scheduled_at) {
        const k = safe(() => dayKeyInTz(new Date(String(hay.post.scheduled_at).replace(' ', 'T')), tz), '');
        if (k && fecha && k === fecha) revisionManana = 1;
      }
    }
  } catch (e) { /* sin cola: no se cuenta lo que no se pudo leer */ }
  return { chat, voz, casos, revision, revision_manana: revisionManana, total: chat + voz + casos + revision };
}

// ---------------------------------------------------------------------
// ROSTER — las cuentas que el equipo atiende
// ---------------------------------------------------------------------
const EXCLUYE_EMAIL = `u.email NOT LIKE '%postatest.com' AND u.email NOT LIKE 'qa-%' AND u.email NOT LIKE 'postyqa%'`;

function usuariosAtendidos(db, nowMs) {
  const now = Number(nowMs) || Date.now();
  const rows = safe(() => db.prepare(
    `SELECT u.id, u.email, u.plan, u.plan_status, u.is_guest, u.guest_ig, u.guest_domain,
            u.concierge, u.publishing_stopped, u.hold, u.hold_reason, u.trial_ends_at, u.trial_extended_until,
            u.trial_started_at, u.created_at,
            p.business_name, p.ig_username, p.category, p.ig_connected
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     WHERE (u.id = ${conserjeRevision.OWNER_USER_ID}
        OR u.plan_status IN ('active', 'past_due', 'trial'))
       AND (${EXCLUYE_EMAIL} OR u.id = ${conserjeRevision.OWNER_USER_ID})
     ORDER BY u.id ASC`).all(), []);
  // (LOTE CONSERJE-FORMA) La membresía ya no la decide la columna
  // guardada ni un caso abierto: la decide la CLASE computada desde
  // los datos reales (claseDeCuenta). Una prueba terminada, una cuenta
  // cancelada o un invitado sin semana armada quedan fuera de la
  // lista — su registro no se toca.
  return rows.filter((u) => claseDeCuenta(db, u, now).clase !== null);
}

function filaRoster(db, u, opts, nowMs) {
  const o = opts || {};
  const uid = u.id;
  const tz = conserjeRevision.accountTz(db, uid);
  const etapa = safe(() => conserjeRevision.etapaDe(db, uid, u, u), { clave: '', etiqueta: '', color: '', motivo: '' });
  const pend = pendientesDe(db, uid, nowMs);
  const racha = rachaDe(db, uid, tz, nowMs);
  const prox = safe(() => db.prepare(
    `SELECT id, scheduled_at FROM posts WHERE user_id = ? AND status = 'scheduled' AND scheduled_at IS NOT NULL
     ORDER BY scheduled_at ASC LIMIT 1`).get(uid), null);
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const publicadoHoy = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND status = 'published'`).all(uid), [])
    .some((r) => { const t = toMs(r.published_at || r.scheduled_at); return Number.isFinite(t) && safe(() => dayKeyInTz(new Date(t), tz), '') === hoyKey; });
  const planInfo = (u.plan_status === 'trial' || u.is_guest) ? planDePrueba(db, u) : null;
  const plan = planInfo ? planInfo.plan : null;
  const listos = plan ? plan.slots.filter((s) => s.estado === 'listo').length : 0;
  // (LOTE CONSERJE-FORMA) La clase viva de la cuenta, computada de los
  // datos reales: es la que manda en los filtros y en las etiquetas —
  // la columna plan_status guardada queda como dato crudo, nada más.
  const claseInfo = claseDeCuenta(db, u, nowMs);
  // (LOTE CONSERJE-PRUEBA-COMPLETA) La completitud de la prueba,
  // computada de los posteos reales publicados: manda en el estado
  // de la fila y en el mini, y — vía la fila — en la urgencia, en la
  // producción de mañana, en la frase del pase y en su detalle.
  const pcInfo = (claseInfo.clase === 'prueba_corriendo' || claseInfo.clase === 'prueba_pendiente')
    ? pruebaCompletaDe(db, uid, plan) : null;
  const claseLabel = claseInfo.clase === 'casa' ? 'La casa'
    : claseInfo.clase === 'espacio' ? (claseInfo.espacio_kind === 'vidriera' ? 'Vidriera de la casa' : 'Espacio de la casa')
    : claseInfo.clase === 'pago' ? 'Cliente'
    : claseInfo.clase === 'prueba_corriendo' ? 'Prueba'
    : claseInfo.clase === 'prueba_pendiente' ? (claseInfo.rescate ? 'Rescate · sin fundamento' : 'Prueba · sin conectar')
    : claseInfo.clase === 'demo' ? 'Demo de la casa' : '';
  // La línea de estado: el hecho más urgente, en palabras llanas.
  let dot = 'grey', estado = '';
  if (etapa && etapa.clave === 'en_rojo') { dot = 'yellow'; estado = etapa.motivo || 'Necesita atención'; }
  else if (claseInfo.clase === 'prueba_pendiente') {
    dot = 'grey';
    estado = claseInfo.rescate ? 'Rescate: sin Instagram ni fundamento — email T1-b en curso' : (plan ? 'Semana armada · esperando la conexión' : 'Esperando la conexión de Instagram');
  }
  else if (pend.revision) { dot = 'yellow'; estado = pend.revision_manana ? 'Pieza de mañana para decidir' : 'Revisión pendiente'; }
  else if (pend.voz) { dot = 'yellow'; estado = 'Nota de voz por resolver'; }
  else if (pend.chat) { dot = 'yellow'; estado = pend.chat === 1 ? '1 mensaje sin responder' : pend.chat + ' mensajes sin responder'; }
  else if (pend.casos) { dot = 'yellow'; estado = pend.casos === 1 ? '1 caso abierto' : pend.casos + ' casos abiertos'; }
  // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba completa se dice tal
  // cual, en verde: ya dio los posteos que tenía que dar. Queda
  // DESPUÉS de los pendientes reales (revisión, voz, chat, casos):
  // un problema vivo sigue mandando en la línea de estado.
  else if (pcInfo && pcInfo.completa) {
    dot = 'green';
    estado = 'Prueba completa · ya salieron sus ' + pcInfo.total + ' posteos';
  }
  else if (plan && listos < plan.slots.length) {
    dot = publicadoHoy ? 'green' : 'grey';
    estado = 'Prueba: ' + listos + ' de ' + plan.slots.length + ' piezas cargadas';
  } else if (prox) {
    dot = 'green';
    const t = toMs(prox.scheduled_at);
    const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
    const hh = Number.isFinite(t) ? new Intl.DateTimeFormat('es', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : '';
    estado = 'Al día · próximo ' + (k === hoyKey ? 'hoy' : (k === shiftDayKey(hoyKey, 1) ? 'mañana' : fechaCortaDeKey(k))) + (hh ? ' ' + hh : '');
  } else if (publicadoHoy) { dot = 'green'; estado = 'Al día · hoy ya publicó'; }
  else { dot = 'grey'; estado = 'Sin posteos programados'; }
  // (LOTE CONSERJE-INICIO) El mini-estado de la fila: el posteo de hoy
  // y el de mañana en una palabra, y los pedidos del chat que nadie
  // revisó todavía — las dos listas (riel y tablero) lo pintan sin
  // abrir la ficha. Sale de las mismas fuentes que la semana y que
  // pendientesDe: lo que no se puede leer no se afirma.
  const estadoDiaMini = (key) => {
    if (!key) return 'nada';
    const rowsD = safe(() => db.prepare(
      `SELECT status, scheduled_at, published_at, created_at FROM posts
       WHERE user_id = ? AND status IN ('published', 'scheduled', 'draft', 'failed')`).all(uid), []);
    const rangoD = { published: 4, scheduled: 3, draft: 2, failed: 1 };
    let bestD = null;
    for (const r of rowsD) {
      const tD = toMs(r.scheduled_at || r.published_at || r.created_at);
      if (!Number.isFinite(tD)) continue;
      if (safe(() => dayKeyInTz(new Date(tD), tz), '') !== key) continue;
      if (!bestD || (rangoD[r.status] || 0) > (rangoD[bestD] || 0)) bestD = r.status;
    }
    if (bestD === 'published') return 'salio';
    if (bestD === 'scheduled' || bestD === 'draft') return 'programado';
    if (bestD === 'failed') return 'fallo';
    const stopD = safe(() => db.prepare(
      'SELECT day_key FROM day_stops WHERE user_id = ? AND day_key = ?').get(uid, key), null);
    if (stopD) return 'freno';
    // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba completa no debe el
    // día: su mini no dice «falta» ni hoy ni mañana.
    if (pcInfo && pcInfo.completa) return 'nada';
    // (LOTE RITMO-DE-POSTEOS) Un día fuera del ritmo de una cuenta
    // paga no es una falta: ese día no es de posteo para su negocio.
    if (claseInfo.clase === 'pago' && !esDiaDeRitmoDe(db, uid, key)) return 'nada';
    return (claseInfo.clase === 'pago' || claseInfo.clase === 'prueba_corriendo') ? 'falta' : 'nada';
  };
  const pedidosNuevosMini = safe(() => db.prepare(
    `SELECT COUNT(*) AS c FROM chat_messages m
     WHERE m.user_id = ? AND m.role = 'user' AND m.hilo IN ('post', 'semana', 'general')
       AND m.id IN (SELECT id FROM chat_messages WHERE user_id = ? AND role = 'user'
                    AND hilo IN ('post', 'semana', 'general') ORDER BY id DESC LIMIT 60)
       AND NOT EXISTS (SELECT 1 FROM support_voz_pedidos v WHERE v.message_id = m.id
                       AND (v.estado <> 'pendiente' OR v.visto_en IS NOT NULL))`)
    .get(uid, uid), { c: 0 }).c || 0;
  const mini = { hoy: estadoDiaMini(hoyKey), manana: estadoDiaMini(shiftDayKey(hoyKey, 1)), pedidos_nuevos: pedidosNuevosMini };
  return {
    user_id: uid,
    // (LOTE RUIDO-ESPACIOS · detalle 10 de la auditoría) El nombre
    // que la consola muestra corta el rubro pegado que a veces trae
    // el nombre de Instagram («Nombre | Rubro»): se muestra el
    // nombre; el dato guardado no se toca.
    business_name: String(u.business_name || '').split(' | ')[0] || u.guest_ig || u.email || '',
    ig_connected: !!u.ig_connected,
    ig_username: u.ig_username || u.guest_ig || '',
    email: u.email || '',
    categoria: u.category || '',
    plan: u.plan || '', plan_status: u.plan_status || '',
    clase: claseInfo.clase || '', clase_label: claseLabel,
    prueba: (claseInfo.clase === 'prueba_corriendo' || claseInfo.clase === 'prueba_pendiente') ? {
      dias_restantes: claseInfo.dias_restantes != null ? claseInfo.dias_restantes : null,
      termina_key: claseInfo.termina_key || '',
      pendiente_conexion: !!claseInfo.pendiente_conexion,
    } : null,
    publishing_stopped: !!u.publishing_stopped,
    es_invitado: !!u.is_guest, es_dueno: uid === conserjeRevision.OWNER_USER_ID,
    concierge: !!u.concierge,
    etapa, racha, pendientes: pend, mini,
    proximo: prox ? { post_id: prox.id, scheduled_at: prox.scheduled_at } : null,
    plan_prueba: plan ? { estrella: plan.estrella, formatos: plan.formatos, listos, total: plan.slots.length } : null,
    // (LOTE CONSERJE-PRUEBA-COMPLETA) La completitud REAL de la
    // prueba (publicados contra cuota) viaja en la fila: la leen la
    // producción de mañana, la frase del pase y su detalle.
    prueba_completa: pcInfo,
    tratamiento: tratamientoDe(db, uid),
    dot, estado,
  };
}

// ---------------------------------------------------------------------
// HOY — la tira superior
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// (LOTE CONSERJE-DATOS-BANDEJA · censo-conserje-3 §5.3) Los dos datos
// que le faltaban a la tira de hoy:
//  · preflight — el resumen de la ÚLTIMA corrida del preflight de la
//    casa (preflight-casa.js lo persiste en preflight_casa_resumen).
//    Sin fila (nunca corrió) el campo NO sale en la vista: la línea
//    verde «todo sano» se pinta solo de una corrida real, y la roja
//    lleva sus causas literales.
//  · impulsos_activos — los impulsos EN CURSO de la cartera (status
//    'active' de ad_boosts; un terminado no aparece), la casa primero,
//    con presupuesto, gasto (last_spend_cents) y el día X de Y con la
//    cuenta de ADS-STATS (ads-stats.diaDe). Las visitas al perfil
//    salen SOLO si la columna last_visitas_perfil existe en el
//    esquema vivo y trae número: sin columna o en null, el campo no
//    sale — nunca un número inventado.
// ---------------------------------------------------------------------
function preflightDeLaVista(db) {
  const r = safe(() => require('./preflight-casa').ultimoResumenPreflight(db), null);
  if (!r) return null;
  return {
    ventana: r.ventana,
    revisados: r.revisados,
    con_defectos: r.con_defectos,
    casos: r.casos,
    estado: r.con_defectos > 0 ? 'con_defectos' : 'sano',
    causas: r.causas,
    corrida_at: r.corrida_at,
  };
}

function impulsosActivosDe(db, filas, nowMs) {
  const cols = safe(() => db.prepare('PRAGMA table_info(ad_boosts)').all().map((c) => c.name), []);
  const conVisitas = cols.includes('last_visitas_perfil');
  const rows = safe(() => db.prepare(
    `SELECT b.*, p.business_name AS prof_nombre, p.ig_username AS prof_ig
     FROM ad_boosts b LEFT JOIN profiles p ON p.user_id = b.user_id
     WHERE b.status = 'active'`).all(), []);
  const porUid = new Map((filas || []).map((f) => [f.user_id, f]));
  const diaDe = safe(() => require('./ads-stats').diaDe, null);
  const lista = rows.map((b) => {
    const uid = Number(b.user_id);
    const fila = porUid.get(uid);
    const dias = diaDe ? diaDe(b, nowMs) : { dia: null, total: Math.max(1, Number(b.duration_days || 7)) };
    const item = {
      boost_id: Number(b.id),
      user_id: uid,
      negocio: (fila && fila.business_name) || String(b.prof_nombre || '').split(' | ')[0] || '',
      ig: (fila && fila.ig_username) || b.prof_ig || '',
      es_casa: !!((fila && fila.clase === 'casa') || uid === conserjeRevision.OWNER_USER_ID),
      post_id: b.post_id != null ? Number(b.post_id) : null,
      presupuesto_cents: Math.max(0, Number(b.budget_cents || 0) || 0),
      gasto_cents: Math.max(0, Number(b.last_spend_cents || 0) || 0),
      moneda: String(b.currency || 'USD'),
      dia: dias.dia,
      dias_total: dias.total,
      started_at: b.started_at || null,
      duracion_dias: Math.max(1, Number(b.duration_days || 7) || 7),
    };
    // La stat del objetivo sale solo con columna viva y número real.
    if (conVisitas && b.last_visitas_perfil != null && Number.isFinite(Number(b.last_visitas_perfil))) {
      item.visitas_perfil = Number(b.last_visitas_perfil);
    }
    return item;
  });
  // La casa primero; dentro de cada grupo, el que arrancó último va
  // primero (el impulso más nuevo es el que se está mirando).
  const iniMs = (x) => { const t = toMs(x.started_at); return Number.isFinite(t) ? t : 0; };
  lista.sort((a, b2) => (Number(b2.es_casa) - Number(a.es_casa)) || (iniMs(b2) - iniMs(a)));
  return lista;
}

function resumenHoy(db, filas, decisionesList, opts, nowMs) {
  const o = opts || {};
  const tzD = safe(() => conserjeRevision.ownerTz(db), 'America/New_York');
  let fechaLabel = '';
  try {
    const f = new Intl.DateTimeFormat('es', { timeZone: tzD, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(nowMs));
    fechaLabel = f.charAt(0).toUpperCase() + f.slice(1);
  } catch (e) { fechaLabel = ''; }
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tzD), '');
  const ids = filas.map((f) => f.user_id);
  let programadosHoy = 0, publicadosHoy = 0, proximaHora = '';
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    const rows = safe(() => db.prepare(
      `SELECT status, scheduled_at, published_at FROM posts WHERE user_id IN (${marks}) AND status IN ('scheduled', 'published')`).all(...ids), []);
    let proxMs = Infinity;
    for (const r of rows) {
      const t = toMs(r.status === 'published' ? (r.published_at || r.scheduled_at) : r.scheduled_at);
      if (!Number.isFinite(t)) continue;
      const k = safe(() => dayKeyInTz(new Date(t), tzD), '');
      if (k !== hoyKey) continue;
      if (r.status === 'published') publicadosHoy++;
      else { programadosHoy++; if (t > nowMs && t < proxMs) proxMs = t; }
    }
    if (Number.isFinite(proxMs)) {
      proximaHora = new Intl.DateTimeFormat('es', { timeZone: tzD, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(proxMs));
    }
  }
  // (LOTE CONSERJE-CARTERA-VERDAD) Suscriptores = los clientes pagos
  // de la cartera viva (clase «pago» de las filas ya computadas): el
  // conteo crudo por plan_status contaba la demo y los espacios de
  // la casa como suscriptores (el panel leía 4 con 0 pagos reales).
  const suscriptores = filas.filter((f) => f.clase === 'pago').length;
  const out = {
    fecha_label: fechaLabel,
    publica_hoy: programadosHoy + publicadosHoy,
    programados_hoy: programadosHoy,
    publicados_hoy: publicadosHoy,
    proxima_hora: proximaHora,
    // (LOTE CONSERJE-FORMA) Pruebas activas = las que están CORRIENDO
    // (reloj andando): la columna guardada contaba 42 «pruebas» con la
    // mayoría terminadas hace semanas.
    pruebas_activas: filas.filter((f) => f.clase === 'prueba_corriendo').length,
    // (LOTE RUIDO-ESPACIOS · detalle 11) Las que esperan conexión,
    // contadas aparte para que el encabezado no se lea «no hay
    // pruebas» cuando hay una fila esperando.
    pruebas_esperando: filas.filter((f) => f.clase === 'prueba_pendiente').length,
    decisiones_pendientes: decisionesList.length,
    suscriptores,
    meta_marzo: 30,
    disco_mb: (o.diskFreeMB != null ? o.diskFreeMB : null),
    // (LOTE CONSERJE-DATOS-BANDEJA) Los impulsos en curso de la
    // cartera, siempre presentes como lista (vacía = ninguno activo).
    impulsos_activos: impulsosActivosDe(db, filas, nowMs),
  };
  // (LOTE CONSERJE-DATOS-BANDEJA) El preflight entra SOLO si hay una
  // corrida persistida: nunca corrió → el campo no existe en la vista.
  const pf = preflightDeLaVista(db);
  if (pf) out.preflight = pf;
  return out;
}

// ---------------------------------------------------------------------
// PRODUCCIÓN DE MAÑANA (LOTE CONSERJE-FORMA) — el centro de la
// consola trabaja UN DÍA ADELANTADO: muestra los posteos del día que
// se está PREPARANDO (hoy domingo → los del lunes), porque lo de hoy
// ya está en curso. El universo es la cartera viva que publica por el
// régimen diario (cliente pago o prueba corriendo; la casa publica a
// mano por el flujo del producto y la prueba pendiente todavía no
// publica: ninguna de las dos entra). Una cuenta frenada
// (publishing_stopped) tampoco entra — su mañana no lo cubre Posty,
// el mismo criterio que ya usa la cola de revisión.
// El estado de cada cuenta sale de los datos reales de producción de
// mañana (la misma cola de revisión de la noche, filtrada a la
// cartera viva — ningún estado se inventa ni se marca a mano):
//   · listo          — el posteo de mañana está programado (sale
//                      solo), o el dueño ya decidió «no sale» para
//                      ese día (sin_posteo_decidido: mañana está
//                      resuelto para esa cuenta, no falta nada).
//   · en_preparacion — hay una propuesta (borrador) esperando
//                      decisión, o el dueño ya pidió «Posty lo arma»,
//                      o hay una orden de producción a mano abierta.
//   · falta          — nada de lo anterior: mañana no tiene posteo.
// ---------------------------------------------------------------------
function produccionManana(db, filas, opts, nowMs) {
  const o = opts || {};
  const fecha = conserjeRevision.fechaRevision(db, nowMs);
  const vacio = { fecha, fecha_label: '', resumen: { total: 0, listos: 0, en_preparacion: 0, faltan: 0 }, items: [] };
  if (!fecha) return vacio;
  const fechaLabel = (diaCortoDeKey(fecha) + ' ' + fechaCortaDeKey(fecha)).trim();
  const cola = safe(() => conserjeRevision.colaRevision(db, {
    fecha, absImageUrl: o.absImageUrl, posterUrlFor: o.posterUrlFor, nowMs,
  }), null);
  const porId = {};
  if (cola) {
    for (const it of (cola.items || [])) porId[it.user_id] = it;
    for (const it of (cola.sin_posteo || [])) porId[it.user_id] = it;
  }
  const ordenes = new Set(safe(() => db.prepare(
    `SELECT DISTINCT user_id FROM support_cases WHERE tipo = 'prueba_linea_mano' AND estado <> 'cerrado'`).all(), [])
    .map((r) => Number(r.user_id)));
  const items = [];
  for (const f of filas) {
    if (f.clase !== 'pago' && f.clase !== 'prueba_corriendo' && f.clase !== 'prueba_pendiente' && f.clase !== 'espacio' && f.clase !== 'casa') continue;
    // (LOTE RUIDO-CASA · correctivo de RUIDO-ESPACIOS) La casa vive
    // con el freno prendido (publishing_stopped: Posty no publica
    // por ella) y ese freno es la razón de su fila informativa: la
    // casa queda exceptuada del salteo por freno. Las demás cuentas
    // frenadas siguen fuera, como siempre.
    if (f.publishing_stopped && f.clase !== 'casa') continue;
    // (LOTE RUIDO-ESPACIOS · auditoría 24/11, hallazgos 6 y 8) El
    // espacio del dueño SIN Instagram conectado no tiene deber de
    // posteo: fuera de la producción de mañana (su «Mañana sin
    // posteo» era permanente e imposible de resolver). El espacio
    // CON Instagram sí entra — su falta es real. La casa entra como
    // fila informativa: decisiones() no le crea tarjeta ni problema.
    if (f.clase === 'espacio' && !f.ig_connected) continue;
    // La prueba que termina hoy ya no corre mañana: su mañana no se
    // le exige (su cierre vive en la derecha, clase plata).
    if (f.clase === 'prueba_corriendo' && f.prueba && f.prueba.termina_key && f.prueba.termina_key < fecha) continue;
    // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba que ya publicó sus
    // posteos completó su parte: su mañana tampoco se le exige —
    // fuera de la producción, como la que termina hoy. Sin esto, la
    // vista le gritaba «Mañana sin posteo» (y decisiones() le abría
    // la tarjeta pieza_falta) a cuentas que ya dieron todo.
    if (f.prueba_completa && f.prueba_completa.completa) continue;
    // (LOTE RITMO-DE-POSTEOS) Si mañana no es día de posteo en el
    // ritmo de una cuenta paga, su mañana no se le exige: fuera de la
    // producción, como la prueba completa. (La prueba no pasa por el
    // ritmo; la casa y los espacios ya tienen su propio tratamiento.)
    if (f.clase === 'pago' && !esDiaDeRitmoDe(db, f.user_id, fecha)) continue;
    const uid = f.user_id;
    const it = porId[uid] || null;
    const post = it ? (it.post || null) : null;
    const decision = it ? (it.decision || null) : null;
    // (LOTE POSTEO-1-PRUEBA-PENDIENTE · M265, auditoría 24/11) La
    // prueba pendiente entra SOLO con su posteo de mañana en la
    // cola — su posteo 1, el que el operador tiene que poder
    // decidir desde la bandeja. Sin posteo de mañana queda fuera:
    // todavía no conectó, su mañana no se le exige y no nace una
    // «falta» imposible de resolver.
    if (f.clase === 'prueba_pendiente' && !post) continue;
    let estado = 'falta', sinPosteoDecidido = false;
    if (post && post.status === 'scheduled') estado = 'listo';
    else if (!post && decision && decision.decision === 'no_sale') { estado = 'listo'; sinPosteoDecidido = true; }
    else if (post) estado = 'en_preparacion';
    else if (decision && decision.decision === 'pedir') estado = 'en_preparacion';
    else if (ordenes.has(uid)) estado = 'en_preparacion';
    items.push({
      user_id: uid,
      business_name: f.business_name || '', ig_username: f.ig_username || '',
      clase: f.clase, estado, sin_posteo_decidido: sinPosteoDecidido,
      post: post ? {
        id: post.id, titulo: post.titulo || 'Posteo de mañana',
        caption: trunc(post.caption || '', 400),
        image_url: post.image_url || '', poster_url: post.poster_url || '',
        media_type: post.media_type || 'image', status: post.status || '',
        origen: it ? (it.origen || '') : '', cuando: post.cuando || '',
      } : null,
      decision: decision ? { decision: decision.decision, etiqueta: decision.etiqueta || decision.decision } : null,
      necesita_atencion: it ? !!it.necesita_atencion : false,
      motivo_atencion: it ? (it.motivo_atencion || '') : '',
    });
  }
  const orden = { falta: 0, en_preparacion: 1, listo: 2 };
  items.sort((a, b) => (orden[a.estado] - orden[b.estado]) || String(a.business_name).localeCompare(String(b.business_name)));
  return {
    fecha, fecha_label: fechaLabel,
    resumen: {
      total: items.length,
      listos: items.filter((i) => i.estado === 'listo').length,
      en_preparacion: items.filter((i) => i.estado === 'en_preparacion').length,
      faltan: items.filter((i) => i.estado === 'falta').length,
    },
    items,
  };
}

// ---------------------------------------------------------------------
// HOY NECESITA UNA MANO (LOTE CONSERJE-FORMA) — la columna derecha.
// Cuatro clases, TODAS DE HOY, sobre la cartera viva:
//   1 · pedido    — lo que los clientes están pidiendo: cambios y
//                   posteos pedidos (la cola de pedidos escritos/voz),
//                   el material subido esperando armado, y los casos
//                   abiertos que son necesidades del cliente.
//   2 · decision  — las decisiones del dueño de hoy: la pieza de
//                   mañana que existe y espera su toque (sale /
//                   arreglar / no sale, la decisión de la revisión).
//   3 · problema  — mañana sin posteo (la falta del centro), un
//                   posteo que no salió (status 'failed' de hoy o
//                   ayer), la conexión de Instagram caída (el aviso
//                   ig_token_warning que enciende el publicador y
//                   apaga la reconexión), un impulso en error, el
//                   disco bajo y el video publicado sin portada.
//   4 · plata     — las pruebas que terminan HOY (el día de la venta)
//                   y los pagos fallidos de hoy (el evento
//                   payment_failed) o la suscripción en past_due.
// LA REGLA DE FÓSILES (criterio #2 del dueño): el ítem cuyo objeto ya
// se resolvió solo — el posteo del pedido ya salió o se descartó, el
// caso es de un día que ya pasó, la cuenta ya no es relación viva —
// NO aparece nunca. El que sigue real entra con fecha de HOY, aunque
// haya nacido antes: hoy es cuando se resuelve. (La vista vieja
// traía 75 «decisiones» con 43 sin fecha: esa pila es lo que esta
// lista reemplaza.)
// ---------------------------------------------------------------------
const CASOS_DE_UN_DIA = ['sin_posteo_manana', 'post_no_publicado', 'sin_aprobar', 'semana_error', 'post_fallido', 'defecto_imagen'];
const POST_RESUELTO = ['published', 'cancelled', 'dismissed'];

function decisiones(db, filas, opts, nowMs) {
  const o = opts || {};
  const porId = {};
  for (const f of filas) porId[f.user_id] = f;
  const tzD = safe(() => conserjeRevision.ownerTz(db), 'America/New_York');
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tzD), '');
  const manana = o.mananaProd || produccionManana(db, filas, o, nowMs);
  const out = [];

  // 1 · PEDIDOS — la cola de pedidos escritos/voz sin revisión, con la
  // regla de fósiles sobre su objeto: si el posteo del que habla el
  // pedido ya salió o se descartó, el pedido se resolvió solo y no
  // entra (queda en su registro, no en la lista de hoy).
  try {
    const vr = supportCases.voiceRequests(db, { limit: 60, absImageUrl: o.absImageUrl, posterUrlFor: o.posterUrlFor });
    for (const p of (vr.pedidos || [])) {
      if (!p.revision || p.revision.estado !== 'pendiente') continue;
      const f = porId[p.user_id];
      if (!f) continue; // cuenta que ya no es relación viva: fuera de la consola
      if (p.posteo && POST_RESUELTO.includes(String(p.posteo.status || ''))) continue;
      out.push({
        clase: 'pedido',
        tipo: 'voz', id: 'voz-' + p.id, user_id: p.user_id,
        business_name: f.business_name || p.business_name || '',
        ig_username: f.ig_username || p.ig_username || '',
        titulo: p.es_idea ? 'Idea escrita' : 'Nota de voz', ambito: p.ambito, cuando: p.cuando || '',
        es_idea: !!p.es_idea,
        // (LOTE RESPUESTA-HILO-IDEA) El hilo completo de la idea viaja
        // a la tarjeta: si el cliente siguió respondiendo, quien
        // resuelve ve la conversación entera antes de contestar.
        idea_hilo: p.idea_hilo || null,
        pedido: p.pedido || '', respuesta: p.respuesta || '',
        message_id: p.id, posteo: p.posteo || null,
        fecha: hoyKey,
      });
    }
  } catch (e) { /* sin lista de voz: las demás clases igual salen */ }

  // 1 · PEDIDOS — el material subido que espera armado
  // (subir_pedidos_voz en 'pendiente_revision', su estado real manda).
  try {
    const rows = safe(() => db.prepare(
      `SELECT s.id, s.user_id, s.asset_id, s.kind, s.nota, s.post_id, s.created_at,
              p.business_name, p.ig_username
       FROM subir_pedidos_voz s LEFT JOIN profiles p ON p.user_id = s.user_id
       WHERE s.estado = 'pendiente_revision' ORDER BY s.id DESC LIMIT 60`).all(), []);
    for (const s of rows) {
      const f = porId[s.user_id];
      if (!f) continue;
      if (s.post_id) {
        const pst = safe(() => db.prepare('SELECT status FROM posts WHERE id = ?').get(Number(s.post_id)), null);
        if (pst && POST_RESUELTO.includes(String(pst.status || ''))) continue;
      }
      out.push({
        clase: 'pedido',
        tipo: 'subir', id: 'subir-' + s.id, user_id: s.user_id,
        business_name: f.business_name || s.business_name || '',
        ig_username: f.ig_username || s.ig_username || '',
        titulo: 'Material subido',
        texto: trunc(s.nota || '', 300),
        kind: s.kind || '', pedido_id: s.id, post_id: s.post_id || null,
        cuando: s.created_at || '', fecha: hoyKey,
      });
    }
  } catch (e) { /* sin tabla de subir legible: nada que mostrar */ }

  // 1 · PEDIDOS — los casos abiertos que son necesidades del cliente
  // (la producción a mano vive en la cola, no acá). Fósiles fuera: el
  // caso atado a un posteo ya resuelto, y el caso DE UN DÍA (su tipo
  // nombra el día: sin posteo mañana, post no publicado, sin aprobar,
  // error de semana, post fallido, defecto de imagen) creado antes de
  // hoy — su día ya pasó y su hecho de hoy, si existe, entra por su
  // fuente directa (el centro y los problemas).
  try {
    const casos = supportCases.listCases(db, { estado: 'abierto', limit: 50 });
    for (const c of casos) {
      if (c.tipo === 'prueba_linea_mano') continue;
      const f = porId[c.user_id];
      if (!f) continue;
      if (c.post_id) {
        const pst = safe(() => db.prepare('SELECT status FROM posts WHERE id = ?').get(Number(c.post_id)), null);
        if (pst && POST_RESUELTO.includes(String(pst.status || ''))) continue;
      }
      if (CASOS_DE_UN_DIA.includes(String(c.tipo || ''))) {
        const tzC = conserjeRevision.accountTz(db, Number(c.user_id));
        const creadoKey = c.created_at ? safe(() => dayKeyInTz(new Date(String(c.created_at).replace(' ', 'T') + 'Z'), tzC), '') : '';
        const hoyC = safe(() => dayKeyInTz(new Date(nowMs), tzC), '');
        if (creadoKey && hoyC && creadoKey < hoyC) continue;
      }
      out.push({
        clase: 'pedido',
        tipo: 'caso', id: 'caso-' + c.id, user_id: c.user_id,
        business_name: f.business_name || c.business_name || '',
        ig_username: f.ig_username || c.ig_username || '',
        titulo: c.titulo || 'Caso abierto',
        texto: trunc(c.detalle || '', 400),
        siguiente_paso: c.siguiente_paso || '', dueno: c.dueno || '',
        case_id: c.id, caso_tipo: c.tipo || '', created_at: c.created_at || '',
        fecha: hoyKey,
      });
    }
  } catch (e) { /* sin casos: la columna queda con lo demás */ }

  // 2 · DECISIONES DEL DUEÑO — la pieza de mañana que existe y espera
  // su toque. Su fecha es la del objeto (mañana): la acción de decidir
  // la necesita; la pieza está en la lista de HOY porque hoy se
  // decide. La que ya tiene decisión no entra (ya se decidió).
  for (const it of (manana.items || [])) {
    if (!it.post || it.decision) continue;
    if (it.clase === 'casa') continue; // (RUIDO-ESPACIOS) la casa es fila informativa en mañana: no se decide acá
    out.push({
      clase: 'decision',
      tipo: 'pieza', id: 'pieza-' + it.user_id + '-' + manana.fecha,
      user_id: it.user_id, business_name: it.business_name || '', ig_username: it.ig_username || '',
      titulo: it.post.titulo || 'Posteo de mañana', texto: it.post.caption || '',
      image_url: it.post.image_url || '', poster_url: it.post.poster_url || '',
      media_type: it.post.media_type || 'image',
      necesita_atencion: !!it.necesita_atencion, motivo_atencion: it.motivo_atencion || '',
      cuando: it.post.cuando || '', fecha: manana.fecha, post_id: it.post.id, origen: it.post.origen || '',
    });
  }

  // 3 · PROBLEMAS — mañana sin posteo (la falta del centro, acá como
  // problema accionable: «Posty lo arma» o ver la ficha).
  for (const it of (manana.items || [])) {
    if (it.estado !== 'falta') continue;
    if (it.clase === 'casa') continue; // (RUIDO-ESPACIOS) la casa se publica a mano: su falta se ve en mañana, no como problema «Posty lo arma»
    out.push({
      clase: 'problema',
      tipo: 'pieza_falta', id: 'falta-' + it.user_id + '-' + manana.fecha,
      user_id: it.user_id, business_name: it.business_name || '', ig_username: it.ig_username || '',
      titulo: 'Mañana sin posteo',
      texto: 'Este perfil no tiene posteo para mañana. La decisión «Posty lo arma» lo deja registrado para producción.',
      fecha: manana.fecha,
    });
  }

  // 3 · PROBLEMAS — la conexión caída y el posteo que no salió. El
  // aviso de token (settings.ig_token_warning) lo enciende el
  // publicador cuando Meta rechaza por token y lo apaga la
  // reconexión: mientras está prendido, la conexión ES el problema
  // (y tapa los fallos sueltos de esa cuenta, que son su síntoma).
  try {
    for (const f of filas) {
      const uid = f.user_id;
      const tz = conserjeRevision.accountTz(db, uid);
      const warn = safe(() => db.prepare(
        'SELECT ig_token_warning FROM settings WHERE user_id = ?').get(uid), null);
      if (warn && Number(warn.ig_token_warning) === 1) {
        out.push({
          clase: 'problema',
          tipo: 'conexion', id: 'conexion-' + uid, user_id: uid,
          business_name: f.business_name || '', ig_username: f.ig_username || '',
          titulo: 'Conexión de Instagram caída',
          texto: 'Meta rechazó el token de esta cuenta: hasta que se reconecte, sus posteos no salen.',
          fecha: hoyKey,
        });
        continue;
      }
      const hoyC = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
      const desde = hoyC ? shiftDayKey(hoyC, -1) : '';
      const fallidos = safe(() => db.prepare(
        `SELECT id, caption, error, scheduled_at, created_at FROM posts
         WHERE user_id = ? AND status = 'failed' ORDER BY id DESC LIMIT 10`).all(uid), []);
      // (LOTE CONSERJE-ACCION-REHACER) La orden de rehacer ya pedida
      // viaja con la tarjeta: si el caso «vista-rehacer:<post>» existe,
      // la tarjeta deja de pedir la acción y muestra el registro.
      const ordenesRehacer = {};
      if (fallidos.length) {
        const idsF = fallidos.map((p) => Number(p.id));
        const marksF = idsF.map(() => '?').join(',');
        const rowsO = safe(() => db.prepare(
          `SELECT id, post_id FROM support_cases WHERE post_id IN (${marksF}) AND dedup_key LIKE 'vista-rehacer:%'`).all(...idsF), []);
        for (const oc of rowsO) ordenesRehacer[Number(oc.post_id)] = Number(oc.id);
      }
      for (const p of fallidos) {
        const t = toMs(p.scheduled_at || p.created_at);
        const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
        if (!k || (desde && k < desde)) continue; // su día ya pasó: fósil
        out.push({
          clase: 'problema',
          tipo: 'post_fallido', id: 'fallido-' + p.id, user_id: uid,
          business_name: f.business_name || '', ig_username: f.ig_username || '',
          titulo: 'Un posteo no salió',
          texto: trunc(p.error || 'La publicación falló.', 300),
          post_id: p.id, fecha: hoyKey,
          rehacer_pedida: !!ordenesRehacer[p.id], rehacer_caso_id: ordenesRehacer[p.id] || null,
        });
      }
    }
  } catch (e) { /* sin lectura de fallos: el problema no se fabrica */ }

  // 3 · PROBLEMAS — impulsos en error (ad_boosts): el hecho y su
  // motivo, tal cual quedó guardado. Lo ya visto por el equipo
  // (registro «impulso_visto» con el id del impulso en el detalle) no
  // vuelve a pedir decisión — sigue real mientras nadie lo vio,
  // porque el impulso sigue sin correr: entra con fecha de hoy.
  try {
    const vistos = new Set();
    const logs = safe(() => db.prepare(
      `SELECT detalle FROM support_team_log WHERE action = 'impulso_visto'`).all(), []);
    for (const l of logs) { const m = /boost:(\d+)/.exec(String(l.detalle || '')); if (m) vistos.add(Number(m[1])); }
    const boosts = safe(() => db.prepare(
      `SELECT b.id, b.user_id, b.post_id, b.budget_cents, b.fee_cents, b.error, b.created_at,
              p.business_name, p.ig_username
       FROM ad_boosts b LEFT JOIN profiles p ON p.user_id = b.user_id
       WHERE b.status = 'error' AND datetime(b.created_at) >= datetime('now', '-30 days')
       ORDER BY b.id DESC LIMIT 10`).all(), []);
    for (const b of boosts) {
      if (vistos.has(b.id)) continue;
      const f = porId[b.user_id];
      if (!f) continue;
      out.push({
        clase: 'problema',
        tipo: 'impulso', id: 'impulso-' + b.id, user_id: b.user_id,
        business_name: f.business_name || b.business_name || '',
        ig_username: f.ig_username || b.ig_username || '',
        titulo: 'Impulso en error', texto: String(b.error || 'Meta rechazó la creación del impulso.'),
        post_id: b.post_id || null, boost_id: b.id,
        budget_cents: b.budget_cents || 0, fee_cents: b.fee_cents || 0,
        created_at: b.created_at || '', fecha: hoyKey,
      });
    }
  } catch (e) { /* sin tabla de impulsos legible: nada que mostrar */ }

  // 3 · PROBLEMAS — alertas de hecho: disco bajo y posteos de video
  // publicados sin portada (la portada se lee de la columna guardada:
  // esta vista no extrae frames ni toca los posteos). Lo de portada
  // ya visto por el equipo (registro «portada_vista») no se repite;
  // mientras no se vio, el posteo sigue sin portada en su grilla:
  // sigue real y entra con fecha de hoy.
  if (o.diskFreeMB != null && o.diskFreeMB < 1024) {
    out.push({
      clase: 'problema',
      tipo: 'alerta', id: 'alerta-disco', user_id: null,
      business_name: '', ig_username: '',
      titulo: 'Disco del servidor bajo',
      texto: 'Quedan ' + o.diskFreeMB + ' MB libres. Si se llena, la app deja de guardar posteos.',
      kind: 'disco', disco_mb: o.diskFreeMB, fecha: hoyKey,
    });
  }
  try {
    const vistosP = new Set(safe(() => db.prepare(
      `SELECT post_id FROM support_team_log WHERE action = 'portada_vista' AND post_id IS NOT NULL`).all(), [])
      .map((r) => Number(r.post_id)));
    const ids = filas.map((f) => f.user_id);
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      const rows = safe(() => db.prepare(
        `SELECT id, user_id FROM posts WHERE user_id IN (${marks}) AND status = 'published'
         AND LOWER(COALESCE(media_type, '')) IN ('video', 'reel', 'reels')
         AND COALESCE(cover_path, '') = '' ORDER BY id DESC LIMIT 10`).all(...ids), []);
      for (const r of rows) {
        if (vistosP.has(r.id)) continue;
        const f = porId[r.user_id];
        out.push({
          clase: 'problema',
          tipo: 'alerta', id: 'portada-' + r.id, user_id: r.user_id,
          business_name: (f && f.business_name) || '', ig_username: (f && f.ig_username) || '',
          titulo: 'Posteo de video sin portada',
          texto: 'El posteo #' + r.id + ' se publicó sin imagen de portada: en su grilla se ve un ícono genérico.',
          kind: 'portada', post_id: r.id, fecha: hoyKey,
        });
      }
    }
  } catch (e) { /* sin lectura de portadas: la alerta no se fabrica */ }

  // 4 · PLATA — la prueba que termina HOY (su último día: el día de
  // cerrar la venta) y el pago que falló hoy. El evento
  // payment_failed lo escribe el riel de cobro en el acto; la cuenta
  // en past_due es el estado parado del mismo hecho.
  for (const f of filas) {
    if (f.clase !== 'prueba_corriendo' || !f.prueba || !f.prueba.termina_key) continue;
    const tz = conserjeRevision.accountTz(db, f.user_id);
    const hoyC = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
    if (hoyC && f.prueba.termina_key === hoyC) {
      out.push({
        clase: 'plata',
        tipo: 'prueba_termina', id: 'termina-' + f.user_id, user_id: f.user_id,
        business_name: f.business_name || '', ig_username: f.ig_username || '',
        titulo: 'Hoy termina su prueba',
        texto: 'Es el último día de la prueba de este negocio: el día de cerrar la venta.',
        fecha: hoyKey,
      });
    }
  }
  try {
    const evs = safe(() => db.prepare(
      `SELECT user_id, created_at FROM events WHERE name = 'payment_failed'
       ORDER BY id DESC LIMIT 100`).all(), []);
    const porUsuario = {};
    for (const e of evs) {
      const f = porId[e.user_id];
      if (!f) continue;
      const k = e.created_at ? safe(() => dayKeyInTz(new Date(String(e.created_at).replace(' ', 'T') + 'Z'), tzD), '') : '';
      if (!k || k !== hoyKey) continue;
      porUsuario[e.user_id] = (porUsuario[e.user_id] || 0) + 1;
    }
    for (const uid of Object.keys(porUsuario)) {
      const f = porId[uid];
      out.push({
        clase: 'plata',
        tipo: 'pago_fallido', id: 'pago-' + uid + '-' + hoyKey, user_id: Number(uid),
        business_name: f.business_name || '', ig_username: f.ig_username || '',
        titulo: 'Un pago falló hoy',
        texto: porUsuario[uid] === 1
          ? 'El cobro de hoy falló: quedó registrado en el riel de pago. Nadie le cobró de más; hay que seguirlo.'
          : 'Hoy fallaron ' + porUsuario[uid] + ' cobros de esta cuenta: quedaron registrados en el riel de pago.',
        fecha: hoyKey,
      });
    }
    for (const f of filas) {
      if (f.clase !== 'pago') continue;
      if (f.plan_status === 'past_due' && !porUsuario[f.user_id]) {
        out.push({
          clase: 'plata',
          tipo: 'pago_fallido', id: 'pastdue-' + f.user_id, user_id: f.user_id,
          business_name: f.business_name || '', ig_username: f.ig_username || '',
          titulo: 'Suscripción vencida',
          texto: 'La suscripción está en past_due: el último cobro no entró y la cuenta sigue en gracia.',
          fecha: hoyKey,
        });
      }
    }
  } catch (e) { /* sin eventos legibles: la plata no se fabrica */ }

  // 3 · PROBLEMAS — el invitado de la puerta del operador incompleto
  // (LOTE CORRIDA-AUTOCOMPLETA): invitado de prueba con más de 30
  // minutos y CERO posteos — su semana no se importó. El barrido
  // autocurativo lo completa solo cuando la caché trae piezas; si el
  // invitado sigue acá es porque no tiene semana en caché o la
  // importación no pudo: problema visible, nunca silencio.
  try {
    const corteCorrida = nowMs - 30 * 60 * 1000;
    const huerfanos = safe(() => db.prepare(
      `SELECT u.id, u.guest_ig, u.guest_domain, u.created_at FROM users u
       WHERE u.is_guest = 1 AND u.plan_status = 'trial'
         AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id)
       ORDER BY u.id ASC LIMIT 50`).all(), []);
    for (const g of huerfanos) {
      let creado = toMs(g.created_at);
      if (!Number.isFinite(creado)) { const nC = Number(g.created_at); if (nC > 1e11) creado = nC; }
      if (!creado || creado > corteCorrida) continue;
      let conPiezas = false;
      const clavesC = [];
      if (g.guest_ig) clavesC.push(String(g.guest_ig).trim().toLowerCase());
      if (g.guest_domain) clavesC.push('web:' + String(g.guest_domain).trim().toLowerCase());
      for (const ck of clavesC) {
        const rowC = safe(() => db.prepare('SELECT payload FROM trial_cache WHERE ig = ?').get(ck), null);
        if (rowC && rowC.payload) {
          try {
            const pl = JSON.parse(rowC.payload);
            if (Array.isArray(pl.posts) && pl.posts.some((p) => p && (p.image || p.video))) { conPiezas = true; break; }
          } catch (e) {}
        }
      }
      const profC = safe(() => db.prepare('SELECT business_name, ig_username FROM profiles WHERE user_id = ?').get(g.id), null);
      out.push({
        clase: 'problema',
        tipo: 'corrida_incompleta', id: 'corrida-' + g.id, user_id: g.id,
        business_name: (profC && profC.business_name) || '', ig_username: (profC && profC.ig_username) || (g.guest_ig || ''),
        titulo: 'Invitado de prueba sin posteos',
        texto: conPiezas
          ? 'Este invitado tiene la semana en caché hace más de 30 minutos y todavía no se importó: el barrido automático no pudo completarlo.'
          : 'Este invitado no tiene semana en caché: sin piezas cargadas, su prueba no puede arrancar.',
        fecha: hoyKey,
      });
    }
  } catch (e) { /* sin lectura de invitados: el problema no se fabrica */ }

  const ordenClase = { pedido: 0, decision: 1, problema: 2, plata: 3 };
  out.sort((a, b) => (ordenClase[a.clase] - ordenClase[b.clase]));
  return out;
}

// ---------------------------------------------------------------------
// ÚLTIMAS DECISIONES — el registro real del equipo
// ---------------------------------------------------------------------
function ultimasDecisiones(db, limit) {
  const rows = safe(() => supportCases.teamLog(db, { limit: limit || 15 }), []);
  return rows.map((r) => ({
    id: r.id, actor: r.actor || 'equipo', action: r.action || '',
    etiqueta: r.etiqueta || r.action || '',
    user_id: r.user_id || null, post_id: r.post_id || null, case_id: r.case_id || null,
    business_name: r.business_name || '', ig_username: r.ig_username || '',
    detalle: r.detalle || '', cuando: r.cuando || '', created_at: r.created_at || '',
  }));
}

// ---------------------------------------------------------------------
// COLA DE PRODUCCIÓN — lo que bamboo está haciendo
// ---------------------------------------------------------------------
function colaProduccion(db, filas) {
  const porId = {};
  for (const f of filas) porId[f.user_id] = f;
  const out = [];
  const casos = safe(() => db.prepare(
    `SELECT c.id, c.user_id, c.titulo, c.detalle, c.siguiente_paso, c.created_at,
            p.business_name, p.ig_username
     FROM support_cases c LEFT JOIN profiles p ON p.user_id = c.user_id
     WHERE c.tipo IN ('prueba_linea_mano', 'pedido_dueno') AND c.estado <> 'cerrado'
     ORDER BY c.id ASC`).all(), []);
  for (const c of casos) {
    const f = porId[c.user_id];
    // (LOTE CONSERJE-FORMA) La cola también es de la cartera viva: la
    // producción abierta de una cuenta que ya no es relación viva no
    // se ofrece como trabajo de hoy (su caso queda en el registro).
    if (!f) continue;
    out.push({
      user_id: c.user_id,
      business_name: (f && f.business_name) || c.business_name || '',
      ig_username: (f && f.ig_username) || c.ig_username || '',
      titulo: c.titulo || 'Producción a mano',
      detalle: trunc(c.siguiente_paso || c.detalle || '', 200),
      case_id: c.id,
    });
  }
  // Las decisiones «Posty lo arma» de la revisión que todavía no tienen
  // posteo: producción pedida por el dueño, en cola.
  const pedidos = safe(() => db.prepare(
    `SELECT r.user_id, r.fecha_posteo, p.business_name, p.ig_username
     FROM conserje_revision r LEFT JOIN profiles p ON p.user_id = r.user_id
     WHERE r.decision = 'pedir' AND r.fecha_posteo >= date('now', '-1 day')
     ORDER BY r.fecha_posteo ASC LIMIT 10`).all(), []);
  for (const r of pedidos) {
    const f = porId[r.user_id];
    if (!f) continue; // (LOTE CONSERJE-FORMA) solo cartera viva
    out.push({
      user_id: r.user_id,
      business_name: (f && f.business_name) || r.business_name || '',
      ig_username: (f && f.ig_username) || r.ig_username || '',
      titulo: 'Posty lo arma · ' + fechaCortaDeKey(r.fecha_posteo),
      detalle: 'Decidido en la revisión de la noche: falta producir este posteo.',
      case_id: null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------
// CLIENTE — la ficha viva
// ---------------------------------------------------------------------
function semanaDe(db, uid, tz, nowMs, planStatus) {
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  if (!hoyKey) return [];
  // «Falta» es la promesa diaria del plan pago (1 posteo por día). En
  // la prueba los posteos salen los días del plan — un día sin pieza
  // entre día y día no es una falta, y la consola no lo pinta como una.
  const enPrueba = planStatus === 'trial';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyKey);
  const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  const lunes = shiftDayKey(hoyKey, -((dow + 6) % 7));
  const keys = [];
  for (let i = 0; i < 7; i++) keys.push(shiftDayKey(lunes, i));
  const rows = safe(() => db.prepare(
    `SELECT id, status, media_type, scheduled_at, published_at, created_at FROM posts
     WHERE user_id = ? AND status IN ('published', 'scheduled', 'draft')`).all(Number(uid)), []);
  const porDia = {};
  for (const p of rows) {
    const t = toMs(p.scheduled_at || p.published_at || p.created_at);
    if (!Number.isFinite(t)) continue;
    const k = safe(() => dayKeyInTz(new Date(t), tz), '');
    if (!keys.includes(k)) continue;
    const prev = porDia[k];
    const rango = { published: 3, scheduled: 2, draft: 1 };
    if (!prev || (rango[p.status] || 0) > (rango[prev.status] || 0)) porDia[k] = p;
  }
  const stops = new Set(safe(() => db.prepare(
    `SELECT day_key FROM day_stops WHERE user_id = ?`).all(Number(uid)), []).map((r) => r.day_key));
  const horaEnTz = (ms) => {
    if (!Number.isFinite(ms)) return '';
    try { return new Intl.DateTimeFormat('es', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)); }
    catch (e) { return ''; }
  };
  return keys.map((k) => {
    const p = porDia[k];
    let estado = 'vacio';
    if (p) estado = p.status === 'published' ? 'publicado' : (p.status === 'scheduled' ? 'programado' : 'borrador');
    else if (stops.has(k)) estado = 'frenado';
    else if (k <= hoyKey && !enPrueba) estado = 'falta';
    return {
      key: k, dia: diaCortoDeKey(k), fecha: fechaCortaDeKey(k), es_hoy: k === hoyKey,
      estado, post_id: p ? p.id : null,
      hora: p ? horaEnTz(toMs(p.scheduled_at)) : '',
    };
  });
}

function posteosDe(db, uid, tz, opts) {
  const o = opts || {};
  const abs = typeof o.absImageUrl === 'function' ? o.absImageUrl : null;
  // (LOTE BOTONES-CONSERJE) El posteo FALLIDO también es parte de la
  // ficha: la tarjeta «Un posteo no salió» promete «Ver el posteo» y el
  // posteo tiene que estar en esta lista para que la consola lo pueda
  // mostrar (su tarjeta se pinta sin acciones, con su chip de estado).
  const rows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND status IN ('published', 'scheduled', 'draft', 'failed')
     ORDER BY COALESCE(scheduled_at, published_at, created_at) DESC LIMIT 12`).all(Number(uid)), []);
  // (LOTE CENSO-CONSERJE-2 · F3) El posteo referido (el deep link de
  // la push, «Ver el posteo») entra SIEMPRE en la ficha, aunque no
  // esté entre los 12 últimos: sin esto, la consola abría la ficha
  // sin el posteo y sin decir nada.
  const incluirId = Number(o.postId) || 0;
  if (incluirId && !rows.some((p) => Number(p.id) === incluirId)) {
    const extra = safe(() => db.prepare(
      `SELECT * FROM posts WHERE user_id = ? AND id = ? AND status IN ('published', 'scheduled', 'draft', 'failed')`).get(Number(uid), incluirId), null);
    if (extra) rows.push(extra);
  }
  // (LOTE CONSERJE-ORDEN-SALIDA · regla del dueño 24/11) La ficha
  // pinta los posteos en ORDEN DE SALIDA, como la grilla: primero
  // los que van a salir (el próximo primero), después los
  // publicados (el más nuevo primero) y al final los borradores
  // vencidos o sin fecha. Nunca por id ni por orden de creación.
  const hoyKOrd = safe(() => dayKeyInTz(new Date(), tz), '');
  const tOrd = (p) => toMs(p.scheduled_at || p.published_at || p.created_at);
  const grpOrd = (p) => {
    if (p.status === 'published') return 1;
    const t = tOrd(p);
    const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
    return (k && hoyKOrd && k >= hoyKOrd) ? 0 : 2;
  };
  const ordenados = [...rows].sort((a, b) => {
    const ga = grpOrd(a), gb = grpOrd(b);
    if (ga !== gb) return ga - gb;
    const ta = tOrd(a), tb = tOrd(b);
    const fa = Number.isFinite(ta), fb = Number.isFinite(tb);
    if (fa && fb) return ga === 0 ? ta - tb : tb - ta;
    if (fa) return -1;
    if (fb) return 1;
    return 0;
  });
  return ordenados.map((p) => {
    const t = toMs(p.scheduled_at || p.published_at || p.created_at);
    let poster = '';
    if (typeof o.posterUrlFor === 'function') { try { poster = o.posterUrlFor(Number(uid), p) || ''; } catch (e) { poster = ''; } }
    return {
      id: p.id,
      titulo: conserjeRevision.tituloDe(p),
      caption: trunc(p.caption || '', 500),
      status: p.status || '', media_type: p.media_type || 'image', tipo: p.tipo || '',
      image_url: abs && p.image_path && !String(p.image_path).startsWith('data:') ? abs(Number(uid), p.image_path) : '',
      poster_url: poster,
      scheduled_at: p.scheduled_at || null, published_at: p.published_at || null,
      dia_key: Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '',
      approval: p.approval || '',
    };
  });
}

// ---------------------------------------------------------------------
// (LOTE CONSERJE-VER-GRANDE) La media COMPLETA de un posteo, para el
// visor en grande de la consola. Las superficies pintan miniaturas
// con lo mínimo (portada o póster); al tocar la imagen, el visor pide
// esto por la ruta posteo-media y muestra la pieza entera: las
// láminas del carrusel en su orden, la URL reproducible del video con
// su póster, y el caption SIN truncar. Fail-soft: sin posteo (o de
// otro usuario) devuelve null y el visor cae a su respaldo.
// ---------------------------------------------------------------------
function mediaDePosteo(db, uid, postId, opts) {
  const o = opts || {};
  const abs = typeof o.absImageUrl === 'function' ? o.absImageUrl : null;
  const p = safe(() => db.prepare(
    `SELECT * FROM posts WHERE id = ? AND user_id = ?`).get(Number(postId), Number(uid)), null);
  if (!p) return null;
  const absDe = (path) => {
    const s = String(path || '');
    if (!s || s.startsWith('data:')) return '';
    return abs ? (safe(() => abs(Number(uid), s), '') || '') : s;
  };
  const mt = String(p.media_type || 'image');
  const esVideo = ['video', 'reel', 'reels'].indexOf(mt.toLowerCase()) >= 0;
  let poster = '';
  if (esVideo && typeof o.posterUrlFor === 'function') { try { poster = o.posterUrlFor(Number(uid), p) || ''; } catch (e) { poster = ''; } }
  let slides = [];
  if (mt === 'carousel' && p.carousel_paths) {
    try {
      const arr = JSON.parse(p.carousel_paths);
      if (Array.isArray(arr)) slides = arr.map(absDe).filter(Boolean);
    } catch (e) { slides = []; }
  }
  const imageUrl = absDe(p.image_path);
  if (!slides.length && imageUrl && !esVideo) slides = [imageUrl];
  return {
    ok: true,
    post_id: p.id,
    titulo: conserjeRevision.tituloDe(p),
    caption: String(p.caption || ''),
    status: p.status || '', media_type: mt, tipo: p.tipo || '',
    image_url: imageUrl,
    poster_url: poster,
    video_url: esVideo ? imageUrl : '',
    slides,
  };
}


// (LOTE DESCUENTOS-CODIGO) El descuento del negocio para su ficha: el
// código vigente (aunque no sea el que manda) y la fuente que manda
// (el MAYOR descuento, sin sumar — misma regla que server.js).
function descuentoDe(db, uid) {
  try {
    const now = new Date().toISOString();
    const v = db.prepare(`SELECT c.code, c.percent, c.duration_months, r.redeemed_at, r.expires_at FROM discount_redemptions r JOIN discount_codes c ON c.id = r.code_id WHERE r.user_id = ? AND c.active = 1 AND (r.expires_at IS NULL OR r.expires_at > ?) ORDER BY r.id DESC LIMIT 1`).get(uid, now);
    let mult = 1, fuente = null;
    const n = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND plan_status = 'active'`).get(uid);
    if (n && n.n >= 2) { mult = 0.5; fuente = 'referidos'; }
    else {
      const me = db.prepare('SELECT referred_by FROM users WHERE id = ?').get(uid);
      if (me && me.referred_by) { mult = 0.8; fuente = 'invitado'; }
    }
    if (v && (1 - (Number(v.percent) || 0) / 100) < mult) { mult = 1 - (Number(v.percent) || 0) / 100; fuente = 'codigo'; }
    if (!v && !fuente) return null;
    return {
      fuente, percent_off: Math.round((1 - mult) * 100),
      codigo: v ? { code: v.code, percent: Number(v.percent) || 0, duration_months: v.duration_months == null ? null : Number(v.duration_months), redeemed_at: v.redeemed_at, expires_at: v.expires_at } : null,
    };
  } catch (e) { return null; }
}

// ---------------------------------------------------------------------
// (LOTE CONSERJE-INICIO) EL INICIO DEL CLIENTE — los datos de la
// pantalla simple que el dueño pidió: su momento comercial, su
// negocio en una línea, sus alertas, el posteo de hoy y el de mañana,
// lo que pidió por el chat, lo que subió y qué se hizo con eso, su
// impulso activo, su billetera y el chat de correcciones del
// operador. Todo sale de las fuentes reales que la consola ya lee;
// lo que no tiene dato NO sale (la clave queda ausente o en null y
// la pantalla esconde la sección) — nada se inventa.
// ---------------------------------------------------------------------
function horaEnTzTxt(ms, tz) {
  if (!Number.isFinite(ms)) return '';
  try { return new Intl.DateTimeFormat('es', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)); }
  catch (e) { return ''; }
}

// El posteo de UN día de la cuenta, con su estado en palabras de la
// pantalla: publicado · programado · en_preparacion (borrador) ·
// fallido. Incluye el fallido (la tarjeta de hoy lo tiene que poder
// mostrar y rehacer), a diferencia del espejo del cliente.
function postDelDia(db, uid, tz, key, o) {
  if (!key) return null;
  const rows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND status IN ('published', 'scheduled', 'draft', 'failed')`).all(Number(uid)), []);
  const rango = { published: 4, scheduled: 3, draft: 2, failed: 1 };
  let best = null;
  for (const p of rows) {
    const t = toMs(p.scheduled_at || p.published_at || p.created_at);
    if (!Number.isFinite(t)) continue;
    if (safe(() => dayKeyInTz(new Date(t), tz), '') !== key) continue;
    if (!best || (rango[p.status] || 0) > (rango[best.status] || 0)) best = p;
  }
  if (!best) return null;
  const abs = typeof o.absImageUrl === 'function' ? o.absImageUrl : null;
  let poster = '';
  if (typeof o.posterUrlFor === 'function') { try { poster = o.posterUrlFor(Number(uid), best) || ''; } catch (e) { poster = ''; } }
  const t = toMs(best.scheduled_at || best.published_at || best.created_at);
  const estado = best.status === 'published' ? 'publicado'
    : best.status === 'scheduled' ? 'programado'
    : best.status === 'draft' ? 'en_preparacion' : 'fallido';
  const out = {
    id: best.id,
    titulo: conserjeRevision.tituloDe(best),
    caption: trunc(best.caption || '', 500),
    status: best.status || '', estado,
    media_type: best.media_type || 'image', tipo: best.tipo || '',
    image_url: abs && best.image_path && !String(best.image_path).startsWith('data:') ? abs(Number(uid), best.image_path) : '',
    poster_url: poster,
    dia_key: key,
    hora: horaEnTzTxt(t, tz),
  };
  if (best.status === 'failed') {
    const oc = safe(() => db.prepare(
      "SELECT id FROM support_cases WHERE post_id = ? AND dedup_key LIKE 'vista-rehacer:%' ORDER BY id DESC LIMIT 1").get(Number(best.id)), null);
    out.rehacer_pedida = !!oc;
    out.rehacer_caso_id = oc ? Number(oc.id) : null;
  }
  return out;
}

// Su momento comercial en una línea, de su clase viva y de las
// columnas reales de su fila (trial_started_at / trial_ends_at vía
// claseDeCuenta; plan_status). Sin fecha de renovación guardada en
// la base, el pago se dice a secas: «Cliente pago».
function comercialDe(db, u, claseInfo, tz) {
  const clase = claseInfo && claseInfo.clase;
  if (!clase) return null;
  if (clase === 'prueba_corriendo') {
    const diasRestantes = claseInfo.dias_restantes != null ? claseInfo.dias_restantes : null;
    const dia = diasRestantes != null ? Math.min(TRIAL_DAYS, Math.max(1, TRIAL_DAYS - diasRestantes + 1)) : null;
    const termina = claseInfo.termina_key
      ? fechaCortaDeKey(claseInfo.termina_key) + (claseInfo.termina_ms ? ' · ' + horaEnTzTxt(claseInfo.termina_ms, tz) : '')
      : '';
    return {
      clase: 'prueba', dia, dias_total: TRIAL_DAYS, dias_restantes: diasRestantes,
      termina_key: claseInfo.termina_key || '',
      texto: 'Prueba' + (dia ? ' · día ' + dia + ' de ' + TRIAL_DAYS : '') + (termina ? ' · termina ' + termina : ''),
    };
  }
  if (clase === 'prueba_pendiente') {
    return { clase: 'prueba', pendiente_conexion: true, texto: 'Prueba · esperando que conecte su Instagram' };
  }
  if (clase === 'pago') {
    return { clase: 'pago', texto: String(u.plan_status || '') === 'past_due' ? 'Cliente pago · suscripción vencida' : 'Cliente pago' };
  }
  if (clase === 'demo') return { clase: 'demo', texto: 'Demo de la casa' };
  if (clase === 'espacio') return { clase: 'espacio', texto: 'Espacio de la casa' };
  if (clase === 'casa') return { clase: 'casa', texto: 'La casa' };
  return null;
}

// Su negocio en una línea: rubro + ciudad + producto fuerte, del
// fundamento (la ficha que conserje-revision ya compone) y de la
// columna city de su perfil. Lo que falta acorta la línea; sin nada,
// la línea no existe.
function negocioLineaDe(ficha, u) {
  const vende = (ficha && ficha.vende) || {};
  const rubro = String(vende.rubro || (u && u.category) || '').trim();
  const ciudad = String((u && u.city) || '').trim();
  const estrella = String(vende.estrella || '').trim();
  const partes = [];
  if (rubro) partes.push(rubro);
  if (ciudad) partes.push(ciudad);
  if (estrella) partes.push('su fuerte: ' + estrella);
  if (!partes.length) return null;
  return { rubro, ciudad, estrella, texto: partes.join(' · ') };
}

// Sus alertas: SOLO problemas reales de ESTA cuenta, con las mismas
// fuentes que la columna de problemas de la vista (el aviso de token
// que enciende el publicador, el posteo fallido de hoy o ayer, el
// freno de publicación, el cobro que no entró, el invitado sin
// semana cargada). Sin problemas, la lista sale vacía y la sección
// no se pinta.
function alertasDe(db, u, tz, nowMs) {
  const uid = Number(u.id);
  const out = [];
  const warn = safe(() => db.prepare(
    'SELECT ig_token_warning FROM settings WHERE user_id = ?').get(uid), null);
  const tokenCaido = !!(warn && Number(warn.ig_token_warning) === 1);
  if (tokenCaido) {
    out.push({ tipo: 'conexion', tono: 'rojo', texto: 'La conexión de Instagram está caída: hasta que se reconecte, sus posteos no salen.' });
  }
  // (LOTE PROGRAMADO-PUBLICABLE · caso Marian 165) Desconectado sin
  // token_warning + posteo de hoy programado = ROJO, nunca verde:
  // programado no es publicable sin conexión sana.
  if (!tokenCaido) {
    try {
      const pub = require('./publicable');
      const cx = pub.conexionSana(db, uid);
      if (!cx.demo && !cx.sana) {
        const hoyK2 = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
        const prog = safe(() => db.prepare(
          `SELECT id, scheduled_at FROM posts WHERE user_id = ? AND status = 'scheduled' ORDER BY scheduled_at ASC LIMIT 5`).all(uid), []);
        const deHoy = prog.find((p) => {
          const t = toMs(p.scheduled_at);
          return Number.isFinite(t) && safe(() => dayKeyInTz(new Date(t), tz), '') === hoyK2;
        });
        if (deHoy) out.push({ tipo: 'conexion', tono: 'rojo', post_id: Number(deHoy.id),
          texto: 'Posteo de hoy programado pero Instagram no está conectado: no va a salir hasta que conecte.' });
      }
    } catch (e) {}
  }
  if (!tokenCaido) {
    const hoyK = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
    const desde = hoyK ? shiftDayKey(hoyK, -1) : '';
    const fallidos = safe(() => db.prepare(
      `SELECT id, scheduled_at, created_at FROM posts WHERE user_id = ? AND status = 'failed' ORDER BY id DESC LIMIT 10`).all(uid), []);
    for (const p of fallidos) {
      const t = toMs(p.scheduled_at || p.created_at);
      const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
      if (!k || (desde && k < desde)) continue;
      out.push({ tipo: 'post_fallido', tono: 'rojo', texto: 'Un posteo no salió.', post_id: Number(p.id) });
      break;
    }
  }
  if (u.publishing_stopped) {
    out.push({ tipo: 'frenado', tono: 'ambar', texto: 'Las publicaciones están frenadas para esta cuenta.' });
  }
  if (String(u.plan_status || '') === 'past_due') {
    out.push({ tipo: 'pago', tono: 'ambar', texto: 'El último cobro no entró: la suscripción está vencida.' });
  }
  if (u.is_guest && String(u.plan_status || '') === 'trial') {
    const nPosts = safe(() => db.prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get(uid), { c: 0 }).c || 0;
    if (!nPosts) {
      let creado = toMs(u.created_at);
      if (!Number.isFinite(creado)) { const nC = Number(u.created_at); if (nC > 1e11) creado = nC; }
      if (creado && creado <= nowMs - 30 * 60 * 1000) {
        out.push({ tipo: 'corrida', tono: 'ambar', texto: 'Su semana todavía no se cargó: su prueba no puede arrancar.' });
      }
    }
  }
  return out;
}

// Lo que pidió por el chat: la misma cola que lee la consola
// (support-cases.voiceRequests filtrada por la cuenta), con su
// estado en palabras de la pantalla — nuevo (nadie lo miró),
// en_revision (ya visto, sin resolver), resuelto (con la respuesta
// real que quedó guardada). Lo más nuevo primero, hasta 5.
function pedidosClienteDe(db, uid, o, nowMs) {
  const vr = safe(() => supportCases.voiceRequests(db, {
    limit: 30, userId: Number(uid), absImageUrl: o.absImageUrl, posterUrlFor: o.posterUrlFor,
  }), null);
  const out = [];
  for (const p of (vr && vr.pedidos) || []) {
    let estado;
    let respuesta = '';
    if (p.es_idea) {
      if (String(p.idea_estado || '') === 'resuelta') {
        estado = 'resuelto';
        const ir = safe(() => db.prepare('SELECT respuesta FROM subir_ideas WHERE id = ?').get(Number(p.idea_id)), null);
        respuesta = String((ir && ir.respuesta) || p.respuesta || '');
      } else estado = 'nuevo';
    } else if (p.revision && p.revision.estado === 'pendiente') {
      estado = p.revision.visto_en ? 'en_revision' : 'nuevo';
    } else {
      estado = 'resuelto';
      respuesta = String(p.respuesta || '');
    }
    out.push({
      tipo: p.es_idea ? 'idea' : 'pedido',
      texto: trunc(p.pedido || '', 400),
      estado,
      respuesta: estado === 'resuelto' ? trunc(respuesta, 400) : '',
      hace: haceLabelDe(nowMs, p.cuando_utc),
      message_id: Number(p.id) || 0,
      post_id: p.posteo ? Number(p.posteo.id) : 0,
    });
    if (out.length >= 5) break;
  }
  return out;
}

// Lo que subió: su material reciente (assets, la misma tabla que su
// álbum) y QUÉ SE HIZO con cada pieza — afirmaciones reales, por el
// cruce con sus posteos (la media del posteo ES el archivo del
// asset: se cruza por nombre de archivo). Sin uso en posteos, la
// verdad es la línea tranquila: quedó guardado para su semana.
// OJO con los kind: cuando una foto/video del cliente pasa a ser la
// pieza de un posteo, el pipeline la reclasifica a kind='design' —
// si se filtra solo photo/video, justo el material USADO desaparece
// de esta lista. Por eso entra también 'design'.
function subidosDe(db, uid, tz, nowMs, o) {
  const absM = typeof o.absImageUrl === 'function' ? o.absImageUrl : (x) => x;
  const assets = safe(() => db.prepare(
    `SELECT id, kind, file_path, thumb_path, producto, created_at FROM assets
     WHERE user_id = ? AND kind IN ('photo','video','design') ORDER BY created_at DESC LIMIT 6`).all(Number(uid)), []);
  if (!assets.length) return [];
  const posts = safe(() => db.prepare(
    `SELECT id, status, image_path, carousel_paths, scheduled_at, published_at FROM posts WHERE user_id = ?`).all(Number(uid)), []);
  const baseDe = (p) => String(p || '').split('/').pop();
  const hoyK = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const manK = hoyK ? shiftDayKey(hoyK, 1) : '';
  return assets.map((a) => {
    const bn = baseDe(a.file_path);
    let usoPost = null;
    if (bn) {
      for (const p of posts) {
        if (baseDe(p.image_path) === bn || String(p.carousel_paths || '').includes(bn)) { usoPost = p; break; }
      }
    }
    let uso = 'Lo tengo guardado para su semana.';
    if (usoPost) {
      const t = toMs(usoPost.published_at || usoPost.scheduled_at);
      const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
      if (usoPost.status === 'published') uso = 'Salió en el posteo de ' + (k ? fechaCortaDeKey(k) : 'su semana') + '.';
      else if (usoPost.status === 'scheduled') uso = k === hoyK ? 'Sale hoy en su posteo.' : (k === manK ? 'Sale mañana.' : 'Está en el posteo de ' + (k ? fechaCortaDeKey(k) : 'su semana') + '.');
      else if (usoPost.status === 'draft') uso = 'Está en un posteo en preparación.';
      else if (usoPost.status === 'failed') uso = 'Estaba en un posteo que no salió.';
    }
    return {
      id: Number(a.id), kind: a.kind || 'photo',
      img: a.thumb_path || a.file_path ? absM(Number(uid), a.thumb_path || a.file_path) : '',
      producto: String(a.producto || ''),
      uso, post_id: usoPost ? Number(usoPost.id) : null,
    };
  });
}

// Su impulso ACTIVO (el patrón de impulsosActivosDe, para una sola
// cuenta): presupuesto, gasto y el día X de Y de ads-stats. Las
// visitas al perfil solo con columna viva y número real.
function impulsoClienteDe(db, uid, nowMs) {
  const cols = safe(() => db.prepare('PRAGMA table_info(ad_boosts)').all().map((c) => c.name), []);
  const conVisitas = cols.includes('last_visitas_perfil');
  const b = safe(() => db.prepare(
    `SELECT * FROM ad_boosts WHERE user_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`).get(Number(uid)), null);
  if (!b) return null;
  const diaDe = safe(() => require('./ads-stats').diaDe, null);
  const dias = diaDe ? diaDe(b, nowMs) : { dia: null, total: Math.max(1, Number(b.duration_days || 7)) };
  const item = {
    boost_id: Number(b.id),
    presupuesto_cents: Math.max(0, Number(b.budget_cents || 0) || 0),
    gasto_cents: Math.max(0, Number(b.last_spend_cents || 0) || 0),
    moneda: String(b.currency || 'USD'),
    dia: dias.dia, dias_total: dias.total,
  };
  if (conVisitas && b.last_visitas_perfil != null && Number.isFinite(Number(b.last_visitas_perfil))) {
    item.visitas_perfil = Number(b.last_visitas_perfil);
  }
  return item;
}

// Su billetera de impulsos: la fila de ad_wallets, solo si tiene
// saldo real cargado.
function billeteraDe(db, uid) {
  const w = safe(() => db.prepare(
    'SELECT balance_cents, currency FROM ad_wallets WHERE user_id = ?').get(Number(uid)), null);
  if (!w || !(Number(w.balance_cents || 0) > 0)) return null;
  return { saldo_cents: Number(w.balance_cents), moneda: String(w.currency || 'USD') };
}

// ---------------------------------------------------------------------
// (LOTE CONSERJE-INICIO · AGREGADO B) CORRECCIONES DEL OPERADOR —
// el chat OPERADOR→BAMBOO dentro del inicio de cada cliente. El
// cliente final NUNCA lo ve: no vive en su app ni en su hilo. El
// dueño escribe la corrección; queda en estado 'nueva' hasta que
// bamboo la aplica y la marca 'aplicada' con su respuesta. La ruta
// de «nuevas» la lee un vigilante externo para avisarle a bamboo.
// ---------------------------------------------------------------------
function ensureCorrecciones(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS operador_correcciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    texto TEXT NOT NULL DEFAULT '',
    estado TEXT NOT NULL DEFAULT 'nueva',
    respuesta TEXT NOT NULL DEFAULT '',
    creada_en TEXT NOT NULL DEFAULT (datetime('now')),
    aplicada_en TEXT
  )`);
}

function correccionesDe(db, uid, nowMs) {
  ensureCorrecciones(db);
  const rows = safe(() => db.prepare(
    `SELECT id, texto, estado, respuesta, creada_en, aplicada_en FROM operador_correcciones
     WHERE user_id = ? ORDER BY id DESC LIMIT 20`).all(Number(uid)), []);
  return rows.reverse().map((r) => ({
    id: Number(r.id), texto: r.texto || '',
    estado: r.estado === 'aplicada' ? 'aplicada' : 'nueva',
    respuesta: r.respuesta || '',
    hace: haceLabelDe(nowMs, r.creada_en),
    creada_en: r.creada_en || '',
  }));
}

function agregarCorreccion(db, userId, texto) {
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const user = safe(() => db.prepare('SELECT id FROM users WHERE id = ?').get(uid), null);
  if (!user) return { ok: false, error: 'sin_usuario' };
  const t = trunc(String(texto || '').trim(), 1000);
  if (!t) return { ok: false, error: 'sin_texto' };
  ensureCorrecciones(db);
  const ins = db.prepare(
    `INSERT INTO operador_correcciones (user_id, texto) VALUES (?, ?)`).run(uid, t);
  const row = safe(() => db.prepare(
    'SELECT id, texto, estado, respuesta, creada_en FROM operador_correcciones WHERE id = ?')
    .get(Number(ins.lastInsertRowid)), null);
  if (!row) return { ok: false, error: 'no_se_guardo' };
  return { ok: true, correccion: { id: Number(row.id), texto: row.texto || '', estado: 'nueva', respuesta: '', creada_en: row.creada_en || '' } };
}

function marcarCorreccion(db, id, estado, respuesta) {
  const cid = Number(id) || 0;
  if (!cid) return { ok: false, error: 'sin_correccion' };
  const est = estado === 'aplicada' ? 'aplicada' : (estado === 'nueva' ? 'nueva' : '');
  if (!est) return { ok: false, error: 'estado_invalido' };
  ensureCorrecciones(db);
  const prev = safe(() => db.prepare('SELECT id FROM operador_correcciones WHERE id = ?').get(cid), null);
  if (!prev) return { ok: false, error: 'correccion_inexistente' };
  const resp = respuesta != null ? trunc(String(respuesta), 1000) : null;
  if (est === 'aplicada') {
    if (resp != null) db.prepare(
      `UPDATE operador_correcciones SET estado = 'aplicada', respuesta = ?, aplicada_en = datetime('now') WHERE id = ?`).run(resp, cid);
    else db.prepare(
      `UPDATE operador_correcciones SET estado = 'aplicada', aplicada_en = datetime('now') WHERE id = ?`).run(cid);
  } else {
    db.prepare(`UPDATE operador_correcciones SET estado = 'nueva', aplicada_en = NULL WHERE id = ?`).run(cid);
  }
  const row = safe(() => db.prepare(
    'SELECT id, user_id, texto, estado, respuesta, creada_en, aplicada_en FROM operador_correcciones WHERE id = ?').get(cid), null);
  return { ok: true, correccion: row ? {
    id: Number(row.id), user_id: Number(row.user_id), texto: row.texto || '',
    estado: row.estado, respuesta: row.respuesta || '',
    creada_en: row.creada_en || '', aplicada_en: row.aplicada_en || null,
  } : null };
}

function correccionesNuevas(db) {
  ensureCorrecciones(db);
  const rows = safe(() => db.prepare(
    `SELECT c.id, c.user_id, c.texto, c.creada_en, p.business_name, p.ig_username
     FROM operador_correcciones c LEFT JOIN profiles p ON p.user_id = c.user_id
     WHERE c.estado = 'nueva' ORDER BY c.id ASC`).all(), []);
  const nowMs = Date.now();
  return rows.map((r) => ({
    id: Number(r.id), user_id: Number(r.user_id),
    negocio: String(r.business_name || '').split(' | ')[0] || '',
    ig: r.ig_username || '',
    texto: r.texto || '', creada_en: r.creada_en || '',
    hace: haceLabelDe(nowMs, r.creada_en),
  }));
}

function cliente(db, userId, opts) {
  const o = opts || {};
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const u = safe(() => db.prepare(
    `SELECT u.id, u.email, u.plan, u.plan_status, u.is_guest, u.guest_ig, u.guest_domain,
            u.concierge, u.publishing_stopped, u.hold, u.hold_reason, u.trial_ends_at, u.trial_extended_until,
            u.trial_started_at, u.created_at, u.best_hour,
            p.business_name, p.ig_username, p.category, p.ig_connected, p.city, p.subrubro
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`).get(uid), null);
  if (!u) return { ok: false, error: 'sin_usuario' };
  const tz = conserjeRevision.accountTz(db, uid);
  const nowMs = Number(o.nowMs) || Date.now();
  const fila = filaRoster(db, u, o, nowMs);
  const absM = typeof o.absImageUrl === 'function' ? o.absImageUrl : (x) => x;
  const ficha = safe(() => conserjeRevision.fichaCliente(db, uid, {}), null);
  const planInfo = planDePrueba(db, u);
  const boost = safe(() => db.prepare(
    `SELECT id, post_id, status, budget_cents, fee_cents, error, created_at FROM ad_boosts
     WHERE user_id = ? ORDER BY id DESC LIMIT 1`).get(uid), null);
  // (LOTE CONSERJE-INICIO) Las piezas de la pantalla simple: hoy y
  // mañana salen computados por día (no de la lista de 12 posteos),
  // con la hora de salida de la cuenta (la del posteo, o su mejor
  // hora guardada).
  const claseInfoCli = safe(() => claseDeCuenta(db, u, nowMs), { clase: null });
  const hoyKeyCli = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const manKeyCli = hoyKeyCli ? shiftDayKey(hoyKeyCli, 1) : '';
  const hoyPostCli = postDelDia(db, uid, tz, hoyKeyCli, o);
  const manPostCli = postDelDia(db, uid, tz, manKeyCli, o);
  const bhCli = (u.best_hour >= 9 && u.best_hour <= 21) ? Number(u.best_hour) : 19;
  const horaSalidaCli = (manPostCli && manPostCli.hora) || (hoyPostCli && hoyPostCli.hora) || (bhCli + ':00');
  return {
    ok: true,
    ...fila,
    ficha,
    semana: semanaDe(db, uid, tz, nowMs, u.plan_status),
    posteos: posteosDe(db, uid, tz, o),
    plan_prueba_detalle: planInfo ? {
      estrella: planInfo.plan.estrella,
      formatos: planInfo.plan.formatos,
      slots: planInfo.plan.slots,
      estrategia_aprobada: safe(() => modeloNuevo.estrategiaAprobada(db, uid), 0) > 0,
    } : null,
    boost: boost ? {
      id: boost.id, post_id: boost.post_id || null, status: boost.status || '',
      budget_cents: boost.budget_cents || 0, fee_cents: boost.fee_cents || 0,
      error: boost.error || '', created_at: boost.created_at || '',
    } : null,
    // (LOTE CONSERJE-PRODUCTO-DISENO) Su material: lo que el negocio
    // subió en «Subir» (la misma tabla que lee su álbum), más nuevo
    // primero — la pestaña «Material» de su ficha lo espeja.
    material: safe(() => db.prepare(
      `SELECT id, kind, file_path, thumb_path, album_tag, created_at FROM assets
       WHERE user_id = ? AND kind IN ('photo','video') ORDER BY created_at DESC LIMIT 24`).all(uid), [])
      .map((a) => ({
        id: a.id, kind: a.kind, tag: a.album_tag || '',
        img: a.thumb_path || a.file_path ? absM(uid, a.thumb_path || a.file_path) : '',
        cuando: a.created_at || '',
      })),
    descuento: descuentoDe(db, uid),
    // (LOTE CONSERJE-INICIO) El inicio del cliente, en sus piezas:
    // cada clave sale solo con su dato real detrás.
    inicio: { hoy: hoyPostCli, manana: manPostCli, hora_salida: horaSalidaCli },
    comercial: comercialDe(db, u, claseInfoCli, tz),
    negocio_linea: negocioLineaDe(ficha, u),
    alertas: alertasDe(db, u, tz, nowMs),
    pedidos: pedidosClienteDe(db, uid, o, nowMs),
    subidos: subidosDe(db, uid, tz, nowMs, o),
    impulso: impulsoClienteDe(db, uid, nowMs),
    billetera: billeteraDe(db, uid),
    correcciones: correccionesDe(db, uid, nowMs),
  };
}

// ---------------------------------------------------------------------
// ACCIONES de la consola (cada una escribe en su fuente real)
// ---------------------------------------------------------------------
// El pedido de voz que bamboo resolvió A MANO: queda registrado con su
// estado propio en la misma tabla de revisión de pedidos — deja de
// contar como pendiente en todas las lecturas (la lista de pedidos y
// los conteos leen el mismo estado) y el registro del equipo lo anota.
// NO pasa por la puerta «aprobado»: aprobar un pedido sobre un posteo
// dispara el ejecutor del software, y los audios los resuelve bamboo.
function marcarVozResuelto(db, messageId, actor) {
  try { supportCases.ensureSchema(db); } catch (e) { /* la escritura cae a su error */ }
  const mid = Number(messageId) || 0;
  if (!mid) return { ok: false, error: 'sin_pedido' };
  const m = safe(() => db.prepare(
    `SELECT id, user_id, text FROM chat_messages WHERE id = ? AND role = 'user' AND hilo IN ('post', 'semana', 'general')`).get(mid), null);
  if (!m) return { ok: false, error: 'pedido_inexistente' };
  safe(() => db.prepare(
    `INSERT INTO support_voz_pedidos (message_id, estado, decidido_en) VALUES (?, 'resuelto_mano', datetime('now'))
     ON CONFLICT(message_id) DO UPDATE SET estado = 'resuelto_mano', decidido_en = datetime('now')`).run(mid), null);
  const row = safe(() => db.prepare('SELECT estado FROM support_voz_pedidos WHERE message_id = ?').get(mid), null);
  if (!row) return { ok: false, error: 'no_se_guardo' };
  supportCases.logTeamAction(db, {
    actor: actor || 'equipo', action: 'voz_resuelta_mano',
    userId: Number(m.user_id), chatMsgId: mid,
    detalle: 'Pedido de voz resuelto a mano por el equipo: «' + trunc(m.text || '', 120) + '»',
  });
  return { ok: true, message_id: mid, estado: String(row.estado) };
}

// «Producir ahora»: la orden de producción entra a la MISMA cola que
// despierta al operador (el caso prueba_linea_mano que los pendientes
// del conserje ya levantan). Dedup por cuenta y día: dos toques no
// abren dos órdenes para lo mismo.
function abrirOrdenProduccion(db, userId, detalle, actor) {
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const user = safe(() => db.prepare('SELECT id FROM users WHERE id = ?').get(uid), null);
  if (!user) return { ok: false, error: 'sin_usuario' };
  const tz = conserjeRevision.accountTz(db, uid);
  const hoyKey = safe(() => dayKeyInTz(new Date(), tz), '') || new Date().toISOString().slice(0, 10);
  const r = supportCases.openCase(db, {
    userId: uid, tipo: 'prueba_linea_mano',
    titulo: 'Producir ahora — orden desde la consola del conserje',
    detalle: trunc(detalle || 'El equipo pidió producir la pieza que falta desde la consola.', 500),
    dueno: 'equipo', siguientePaso: 'Producir la pieza a mano y cargarla con la palanca de siempre.',
    dedupKey: 'vista-producir:' + uid + ':' + hoyKey,
  });
  if (r && r.ok && !r.duplicado) {
    supportCases.logTeamAction(db, { actor: actor || 'equipo', action: 'posteo_creado', userId: uid, caseId: r.caso ? r.caso.id : null, detalle: 'Orden de producción abierta desde la consola (caso #' + (r.caso ? r.caso.id : '?') + ').' });
  }
  return r;
}

// (LOTE CONSERJE-ACCION-REHACER) «Que se rehaga»: la orden de rehacer
// ATADA al posteo que no salió. Entra por la MISMA fuente que
// abrirOrdenProduccion (el caso prueba_linea_mano que la cola de
// producción ya levanta), con dos diferencias: el caso lleva el
// post_id de origen en su columna y el dedup es POR POSTEO
// («vista-rehacer:<post_id>») — un toque repetido no duplica la orden
// y otro posteo fallido de la misma cuenta sí puede tener la suya.
// Nada se regenera solo: la orden es el despertador de la línea a
// mano, como «Producir ahora». Fósil: un posteo que ya no está
// 'failed' (se publicó, se descartó, se resolvió) no admite la
// acción. Una orden por posteo, para siempre: si el caso existe
// (abierto o ya cerrado), el toque devuelve ese caso como duplicado.
function abrirOrdenRehacer(db, userId, postId, detalle, actor) {
  const pid = Number(postId) || 0;
  if (!pid) return { ok: false, error: 'sin_posteo' };
  const post = safe(() => db.prepare(
    'SELECT id, user_id, status, error FROM posts WHERE id = ?').get(pid), null);
  if (!post) return { ok: false, error: 'posteo_inexistente' };
  const uid = Number(userId) || Number(post.user_id) || 0;
  if (Number(post.user_id) !== uid) return { ok: false, error: 'posteo_ajeno' };
  if (String(post.status) !== 'failed') return { ok: false, error: 'posteo_no_fallido' };
  const dedupKey = 'vista-rehacer:' + pid;
  const prev = safe(() => db.prepare(
    'SELECT * FROM support_cases WHERE dedup_key = ?').get(dedupKey), null);
  if (prev) return { ok: true, caso: prev, duplicado: true };
  const motivo = trunc(post.error || 'La publicación falló.', 300);
  const r = supportCases.openCase(db, {
    userId: uid, tipo: 'prueba_linea_mano', postId: pid,
    titulo: 'Que se rehaga el posteo que no salió — orden desde la consola del conserje',
    detalle: trunc('Rehacer el posteo #' + pid + ' que no salió. Motivo guardado: «' + motivo + '».'
      + (detalle ? ' ' + detalle : ''), 500),
    dueno: 'equipo', siguientePaso: 'Rehacer el posteo a mano y cargarlo con la palanca de siempre; el fallido queda como registro.',
    dedupKey,
  });
  if (r && r.ok && !r.duplicado) {
    supportCases.logTeamAction(db, {
      actor: actor || 'equipo', action: 'rehacer_pedido',
      userId: uid, postId: pid, caseId: r.caso ? r.caso.id : null,
      detalle: 'Orden de rehacer el posteo #' + pid + ' abierta desde la consola (caso #' + (r.caso ? r.caso.id : '?') + ').',
    });
  }
  return r;
}

function cerrarCaso(db, caseId) {
  return supportCases.closeCase(db, Number(caseId) || 0, { confirmadoPor: 'equipo — consola del conserje' });
}

// ---------------------------------------------------------------------
// LA VISTA COMPLETA
// ---------------------------------------------------------------------
function vista(db, opts) {
  const o = opts || {};
  const nowMs = Number(o.nowMs) || Date.now();
  const usuarios = usuariosAtendidos(db, nowMs);
  const filas = usuarios.map((u) => filaRoster(db, u, o, nowMs));
  // (LOTE CONSERJE-PRODUCTO-ACCION) Cada fila trae su urgencia: la
  // lista se ordena por ella y el botón «Ir al próximo con
  // problemas» salta con el mismo criterio.
  for (const f of filas) { f.urgencia = urgenciaDe(db, f.user_id, f.clase, o, nowMs); }
  // (LOTE CONSERJE-FORMA) La producción de mañana se computa una vez
  // y alimenta dos superficies: el centro (el tablero de mañana) y la
  // derecha (las decisiones del dueño y las faltas como problema).
  const mananaProd = produccionManana(db, filas, o, nowMs);
  const decs = decisiones(db, filas, { ...o, mananaProd }, nowMs);
  const cat = catalogoTratamientos(db);
  return {
    ok: true,
    generado_en: new Date(nowMs).toISOString(),
    hoy: resumenHoy(db, filas, decs, o, nowMs),
    clientes: filas,
    manana: mananaProd,
    mano: decs,
    decisiones: decs,
    ultimas: ultimasDecisiones(db, 15),
    cola: colaProduccion(db, filas),
    familias: cat.familias,
  };
}

// ---------------------------------------------------------------------
// SU PRODUCTO (LOTE CONSERJE-PRODUCTO · idea del dueño 24/11 19:12):
// el espejo fiel de lo que el cliente ve, al abrir su negocio en el
// conserje — su Inicio de hoy con SUS palabras y su idioma, sus
// pedidos abiertos con la espera, y la próxima pieza que todavía no
// llegó a su producto. La regla del espejo manda sobre la vista de
// admin: lo que el cliente no ve (needs_review = 1, la cola de
// revisión) acá NO se pinta como visto — va a «todavía no lo vio».
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// PIEZAS COMPARTIDAS DEL ESPEJO (LOTE CONSERJE-PRODUCTO-ACCION): la
// espera, los pedidos abiertos y el posteo visible de un día los
// computan igual «Su producto» y la urgencia de la lista — una sola
// fuente para que las dos superficies nunca se contradigan.
// ---------------------------------------------------------------------
function haceLabelDe(nowMs, utc) {
  if (!utc) return '';
  const t = new Date(String(utc).replace(' ', 'T') + (String(utc).includes('T') ? '' : 'Z')).getTime();
  if (!Number.isFinite(t)) return '';
  const min = Math.max(1, Math.round((nowMs - t) / 60000));
  if (min < 60) return 'hace ' + min + ' min';
  const h = Math.round(min / 60);
  if (h < 48) return 'hace ' + h + (h === 1 ? ' hora' : ' horas');
  const d = Math.round(h / 24);
  return 'hace ' + d + (d === 1 ? ' día' : ' días');
}

function pedidosAbiertosDe(db, uid, o, nowMs) {
  const cola = safe(() => supportCases.voiceRequests(db, { limit: 60, userId: uid, absImageUrl: o.absImageUrl, posterUrlFor: o.posterUrlFor }), null);
  const out = [];
  for (const pd of (cola && cola.pedidos) || []) {
    const t = pd.cuando_utc ? new Date(String(pd.cuando_utc).replace(' ', 'T') + 'Z').getTime() : NaN;
    const espera = Number.isFinite(t) ? Math.max(1, Math.round((nowMs - t) / 60000)) : 0;
    if (pd.es_idea) {
      if (pd.idea_estado === 'recibida') out.push({ tipo: 'idea', ambito: '', texto: trunc(pd.pedido || '', 400), hace: haceLabelDe(nowMs, pd.cuando_utc), desde: pd.cuando_utc || '', espera_min: espera, message_id: pd.id || 0, post_id: 0 });
    } else if (pd.revision && pd.revision.estado === 'pendiente' && !pd.respuesta) {
      out.push({ tipo: 'pedido', ambito: pd.ambito || '', texto: trunc(pd.pedido || '', 400), hace: haceLabelDe(nowMs, pd.cuando_utc), desde: pd.cuando_utc || '', espera_min: espera, message_id: pd.id || 0, post_id: pd.posteo ? pd.posteo.id : 0 });
    }
  }
  out.sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
  return out;
}

// El posteo de un día TAL COMO LO VE el cliente: el filtro de
// GET /api/posts (needs_review = 0) y el rango de semanaDe.
function postVisibleEn(db, uid, tz, key) {
  if (!key) return null;
  const rows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND COALESCE(needs_review, 0) = 0 AND status IN ('published', 'scheduled', 'draft')`).all(uid), []);
  const rango = { published: 3, scheduled: 2, draft: 1 };
  let best = null;
  for (const p of rows) {
    const t = toMs(p.scheduled_at || p.published_at || p.created_at);
    if (!Number.isFinite(t)) continue;
    if (safe(() => dayKeyInTz(new Date(t), tz), '') !== key) continue;
    if (!best || (rango[p.status] || 0) > (rango[best.status] || 0)) best = p;
  }
  return best;
}

function shortcodeDe(permalink) {
  const m = /instagram\.com\/(?:p|reel)\/([A-Za-z0-9_-]+)/.exec(String(permalink || ''));
  return m ? m[1] : '';
}

// LO PROMETIDO CONTRA LO REAL: las tres promesas que su pantalla le
// hizo, tildadas de los datos — cumplida, pendiente o rota. Nada se
// marca cumplido sin el hecho detrás.
function promesasDe(db, u, tz, nowMs, hoyKey, hoyPost, en, horaDe) {
  const uid = u.id;
  const out = [];
  // (a) el posteo de hoy sale a su hora
  const bh = (u.best_hour >= 9 && u.best_hour <= 21) ? u.best_hour : 19;
  let horaTxt, estadoA, detalleA;
  if (hoyPost && hoyPost.status === 'published') {
    horaTxt = horaDe(toMs(hoyPost.published_at || hoyPost.scheduled_at), en);
    estadoA = 'cumplida'; detalleA = en ? 'It went out.' : 'Salió.';
  } else {
    const fallidoHoy = safe(() => db.prepare(
      `SELECT scheduled_at FROM posts WHERE user_id = ? AND status = 'failed'`).all(uid), [])
      .some((p) => safe(() => dayKeyInTz(new Date(toMs(p.scheduled_at)), tz), '') === hoyKey);
    if (hoyPost && hoyPost.scheduled_at) horaTxt = horaDe(toMs(hoyPost.scheduled_at), en);
    else horaTxt = en ? (((bh + 11) % 12) + 1) + ':00 ' + (bh < 12 ? 'AM' : 'PM') : bh + ':00';
    if (fallidoHoy) { estadoA = 'rota'; detalleA = en ? 'It was supposed to go out and failed.' : 'Tenía que salir y falló.'; }
    else if (hoyPost) {
      const t = toMs(hoyPost.scheduled_at);
      const vencida = Number.isFinite(t) && nowMs > t + 15 * 60000;
      estadoA = vencida ? 'rota' : 'pendiente';
      detalleA = vencida ? (en ? 'The time passed and it did not go out.' : 'Pasó la hora y no salió.') : (en ? 'Loaded and scheduled.' : 'Cargado y programado.');
    } else {
      let pasada = false;
      try {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(nowMs));
        const hh = Number((parts.find((x) => x.type === 'hour') || {}).value || 0);
        const mm = Number((parts.find((x) => x.type === 'minute') || {}).value || 0);
        pasada = (hh * 60 + mm) > (bh * 60 + 15);
      } catch (e) {}
      estadoA = pasada ? 'rota' : 'pendiente';
      detalleA = pasada ? (en ? 'The time passed with nothing loaded.' : 'Pasó la hora y no hay nada cargado.') : (en ? 'Still to be loaded.' : 'Todavía no se cargó.');
    }
  }
  out.push({ clave: 'hoy', texto: en ? 'Out today · ' + horaTxt : 'Sale a las ' + horaTxt, estado: estadoA, detalle: detalleA });
  // (b) tu semana lista: una pieza por día (visible o en revisión)
  let estadoB = 'pendiente', detalleB = '';
  if (hoyKey) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyKey);
    const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
    const lunes = shiftDayKey(hoyKey, -((dow + 6) % 7));
    const conPieza = new Set();
    const rows = safe(() => db.prepare(
      `SELECT scheduled_at, published_at, created_at FROM posts WHERE user_id = ? AND status IN ('published', 'scheduled', 'draft')`).all(uid), []);
    for (const p of rows) {
      const t = toMs(p.scheduled_at || p.published_at || p.created_at);
      if (Number.isFinite(t)) { const k = safe(() => dayKeyInTz(new Date(t), tz), ''); if (k) conPieza.add(k); }
    }
    // (LOTE CONSERJE-ORDEN-SALIDA · defecto 3) La semana se juzga
    // desde que la cuenta ARRANCA: un día anterior a su primera
    // pieza no es un día perdido (caso Shocking 24/11: su prueba
    // arranca el 24/11 y el Estado acusaba el 23/11, que no le
    // debía nada a nadie). Y si un día dentro de su historia
    // quedó sin pieza, el detalle lo NOMBRA por su fecha.
    let cotaB = '';
    for (const k of conPieza) if (!cotaB || k < cotaB) cotaB = k;
    let faltan = 0;
    const perdidosB = [];
    for (let i = 0; i < 7; i++) {
      const k = shiftDayKey(lunes, i);
      if (cotaB && k < cotaB) continue;
      if (!conPieza.has(k)) { faltan++; if (k < hoyKey) perdidosB.push(k); }
    }
    if (!faltan) { estadoB = 'cumplida'; detalleB = (cotaB && cotaB > lunes) ? (en ? 'Since it started, every day has its piece.' : 'Desde que arrancó, todos los días tienen su pieza.') : (en ? 'The seven days have their piece.' : 'Los siete días tienen su pieza.'); }
    else if (perdidosB.length) { estadoB = 'rota'; detalleB = en ? ('Went by without its post: ' + perdidosB.map(fechaCortaDeKey).join(', ') + '.') : (perdidosB.length === 1 ? ('El ' + fechaCortaDeKey(perdidosB[0]) + ' quedó sin su posteo.') : ('Quedaron sin su posteo: ' + perdidosB.map(fechaCortaDeKey).join(', ') + '.')); }
    else { estadoB = 'pendiente'; detalleB = en ? (faltan + (faltan === 1 ? ' day' : ' days') + ' still to load.') : ('Faltan ' + faltan + (faltan === 1 ? ' día' : ' días') + ' por cargar.'); }
  }
  out.push({ clave: 'semana', texto: en ? 'Your week, planned' : 'Tu semana lista', estado: estadoB, detalle: detalleB });
  // (c) mañana a las 9:00 lo ves acá
  const mananaKey = hoyKey ? shiftDayKey(hoyKey, 1) : '';
  const visManana = mananaKey ? postVisibleEn(db, uid, tz, mananaKey) : null;
  let estadoC, detalleC;
  if (visManana) { estadoC = 'cumplida'; detalleC = en ? 'Already in their product.' : 'Ya está en su producto.'; }
  else {
    const hayManana = mananaKey ? safe(() => db.prepare(
      `SELECT id, scheduled_at, created_at FROM posts WHERE user_id = ? AND status IN ('scheduled', 'draft')`).all(uid), [])
      .some((p) => safe(() => dayKeyInTz(new Date(toMs(p.scheduled_at || p.created_at)), tz), '') === mananaKey) : false;
    estadoC = 'pendiente';
    detalleC = hayManana ? (en ? 'Loaded, waiting in review.' : 'Cargada, espera en revisión.') : (en ? 'Not loaded yet.' : 'Todavía no se cargó.');
  }
  out.push({ clave: 'manana', texto: en ? 'Tomorrow at 9:00 AM, here' : 'Mañana 9:00 lo ves acá', estado: estadoC, detalle: detalleC });
  return out;
}

// SU INSTAGRAM REAL contra lo que el producto cree: el último
// publicado del producto tiene que estar en su Instagram. La
// diferencia solo se afirma cuando el publicado cae dentro de la
// ventana que la lectura cubre — afuera de la ventana, no se sabe.
function igRealDe(db, uid, nowMs) {
  const pub = safe(() => db.prepare(
    `SELECT id, caption, ig_permalink, published_at FROM posts WHERE user_id = ? AND status = 'published' ORDER BY published_at DESC LIMIT 1`).get(uid), null);
  const ultimoProducto = pub ? { post_id: pub.id, titulo: conserjeRevision.tituloDe(pub), cuando: haceLabelDe(nowMs, pub.published_at), permalink: pub.ig_permalink || '' } : null;
  const snap = safe(() => db.prepare('SELECT payload, fetched_at FROM ig_home_snapshot WHERE user_id = ?').get(uid), null);
  if (!snap) return { estado: 'sin_lectura', ultimo_real: null, ultimo_producto: ultimoProducto, leido_hace: '' };
  let recents = [];
  try { recents = (JSON.parse(snap.payload) || {}).recents || []; } catch (e) {}
  const r0 = recents[0] || null;
  const ultimoReal = r0 ? { img: r0.img || '', shortcode: r0.shortcode || '', cuando: haceLabelDe(nowMs, r0.taken_at) } : null;
  const leidoHace = snap.fetched_at ? haceLabelDe(nowMs, new Date(Number(snap.fetched_at)).toISOString()) : '';
  if (!pub) return { estado: 'sin_publicados', ultimo_real: ultimoReal, ultimo_producto: null, leido_hace: leidoHace };
  const sc = shortcodeDe(pub.ig_permalink);
  let estado;
  if (sc && recents.some((r) => r.shortcode === sc)) estado = 'confirma';
  else {
    const oldest = recents.length ? toMs(recents[recents.length - 1].taken_at) : NaN;
    const pubMs = toMs(pub.published_at);
    estado = (Number.isFinite(oldest) && Number.isFinite(pubMs) && pubMs >= oldest) ? 'no_esta' : 'sin_lectura';
  }
  return { estado, ultimo_real: ultimoReal, ultimo_producto: ultimoProducto, leido_hace: leidoHace };
}

// SI EL CLIENTE ESTÁ MIRANDO: su actividad real en el producto —
// la última actividad registrada, cuándo vio su Inicio (su semana)
// y cuándo aceptó un posteo. Sin evento, no se muestra: sin fuente
// no hay señal.
function actividadDe(db, uid, nowMs) {
  const ultimo = safe(() => db.prepare('SELECT created_at FROM events WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(uid), null);
  const vio = safe(() => db.prepare(
    `SELECT created_at FROM events WHERE user_id = ? AND name = 'screen_view' AND props LIKE '%inicio%' ORDER BY created_at DESC LIMIT 1`).get(uid), null);
  const acepto = safe(() => db.prepare(
    `SELECT created_at FROM events WHERE user_id = ? AND name IN ('apv_approve', 'draft_accept', 'accept_all', 'f3_dbltap_approve') ORDER BY created_at DESC LIMIT 1`).get(uid), null);
  return {
    ultima_hace: ultimo ? haceLabelDe(nowMs, ultimo.created_at) : '',
    vio_hace: vio ? haceLabelDe(nowMs, vio.created_at) : '',
    acepto_hace: acepto ? haceLabelDe(nowMs, acepto.created_at) : '',
  };
}

// LA URGENCIA DE UNA CUENTA para ordenar la lista: pedido vencido
// (la promesa de 30 minutos rota) → hoy sin posteo a la vista →
// semana incompleta → el resto. Las clases que no producen posteos
// (espacios) quedan en el resto: no ensucian el orden.
function urgenciaDe(db, uid, clase, o, nowMs) {
  const RESTO = { nivel: 3, motivo: '', detalle: '', espera_min: 0 };
  if (!['pago', 'prueba_corriendo', 'prueba_pendiente', 'casa'].includes(clase)) return RESTO;
  const u = safe(() => db.prepare(
    `SELECT u.id, u.plan_status, u.created_at, u.trial_started_at, u.is_guest, u.guest_ig, u.guest_domain,
            p.ig_username
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`).get(uid), null);
  if (!u) return RESTO;
  const pedidos = pedidosAbiertosDe(db, uid, o, nowMs);
  const vencido = pedidos.find((p) => p.espera_min > 30);
  if (vencido) return { nivel: 0, motivo: 'pedido_vencido', detalle: 'Un pedido espera ' + vencido.hace, espera_min: vencido.espera_min };
  const tz = conserjeRevision.accountTz(db, uid);
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  if (!hoyKey) return RESTO;
  // (LOTE RITMO-DE-POSTEOS) Los días fuera del ritmo del dueño no son
  // deuda: un día apagado no es día de posteo de ese negocio y no
  // genera ni «sin posteo hoy» ni «semana incompleta». La PRUEBA no
  // pasa por el ritmo (su secuencia es seguida): para cuentas en
  // prueba todo día cuenta como día de posteo, como siempre.
  const esDiaDeRitmo = (key) => (u.plan_status === 'trial' ? true : esDiaDeRitmoDe(db, uid, key));
  // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba que ya publicó sus
  // posteos no debe ni el de hoy ni el de la semana: su urgencia no
  // nace de la falta. El pedido vencido de arriba sigue mandando —
  // es un problema real, no una deuda de posteos.
  const planInfoU = u.plan_status === 'trial' ? planDePrueba(db, u) : null;
  const pcU = u.plan_status === 'trial' ? pruebaCompletaDe(db, uid, planInfoU ? planInfoU.plan : null) : null;
  const completaU = !!(pcU && pcU.completa);
  if (!completaU && esDiaDeRitmo(hoyKey) && !postVisibleEn(db, uid, tz, hoyKey)) return { nivel: 1, motivo: 'sin_posteo_hoy', detalle: 'Hoy sin posteo a la vista', espera_min: 0 };
  if (u.plan_status === 'trial') {
    const planInfo = planInfoU;
    const inicio = Number(u.trial_started_at) || 0;
    if (!completaU && planInfo && inicio > 0) {
      const dias = Math.floor((nowMs - inicio) / 86400000);
      const vencidoSlot = planInfo.plan.slots.some((s, i) => s.estado !== 'listo' && dias >= i);
      if (vencidoSlot) return { nivel: 2, motivo: 'semana_incompleta', detalle: 'Su prueba tiene una pieza vencida', espera_min: 0 };
    }
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyKey);
    if (m) {
      const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
      const lunes = shiftDayKey(hoyKey, -((dow + 6) % 7));
      const stops = new Set(safe(() => db.prepare('SELECT day_key FROM day_stops WHERE user_id = ?').all(uid), []).map((r) => r.day_key));
      const creadaKey = u.created_at ? safe(() => dayKeyInTz(new Date(toMs(u.created_at)), tz), '') : '';
      for (let k = lunes; k < hoyKey; k = shiftDayKey(k, 1)) {
        if (creadaKey && k < creadaKey) continue;
        if (stops.has(k)) continue;
        if (!esDiaDeRitmo(k)) continue; // 🎵 día fuera del ritmo: no es deuda
        if (!postVisibleEn(db, uid, tz, k)) return { nivel: 2, motivo: 'semana_incompleta', detalle: 'Le falta un posteo esta semana', espera_min: 0 };
      }
    }
  }
  return RESTO;
}

// ---------------------------------------------------------------------
// EL CHAT DEL DUEÑO CON BAMBOO (LOTE CONSERJE-INICIO · pedido del
// dueño 24/11): en la ficha de cada negocio, el dueño le pide un
// cambio a bamboo por escrito. El hilo vive en dueno_chat; cada
// mensaje del dueño abre (o renueva) su tarea en la cola del conserje
// — un caso pedido_dueno por negocio — y la respuesta de bamboo la
// cierra. Nada de esto lo ve el cliente: es la línea interna.
// ---------------------------------------------------------------------
function ensureDuenoChat(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS dueno_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    autor TEXT NOT NULL,
    texto TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

function duenoChatDe(db, uid, nowMs) {
  ensureDuenoChat(db);
  const rows = safe(() => db.prepare(
    'SELECT autor, texto, created_at FROM dueno_chat WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(Number(uid)), []);
  return rows.reverse().map((m) => ({
    autor: m.autor === 'bamboo' ? 'bamboo' : 'dueno',
    texto: m.texto || '',
    hace: haceLabelDe(nowMs, m.created_at),
  }));
}

function duenoChatAgregar(db, userId, autor, texto) {
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const user = safe(() => db.prepare('SELECT id FROM users WHERE id = ?').get(uid), null);
  if (!user) return { ok: false, error: 'sin_usuario' };
  const t = trunc(String(texto || '').trim(), 1000);
  if (!t) return { ok: false, error: 'sin_texto' };
  const a = autor === 'bamboo' ? 'bamboo' : 'dueno';
  ensureDuenoChat(db);
  db.prepare('INSERT INTO dueno_chat (user_id, autor, texto) VALUES (?, ?, ?)').run(uid, a, t);
  if (a === 'dueno') {
    safe(() => supportCases.openCase(db, {
      userId: uid, tipo: 'pedido_dueno',
      titulo: 'Pedido del dueño en el chat de la ficha',
      detalle: t,
      dueno: 'equipo', siguientePaso: 'Hacer el cambio y responderle al dueño en el chat de la ficha.',
      dedupKey: 'dueno-chat:' + uid,
    }), null);
  } else {
    const c = safe(() => db.prepare(
      "SELECT id FROM support_cases WHERE dedup_key = ? AND estado <> 'cerrado' ORDER BY id DESC LIMIT 1").get('dueno-chat:' + uid), null);
    if (c && c.id) safe(() => supportCases.closeCase(db, c.id, { confirmadoPor: 'bamboo — respondió en el chat de la ficha' }), null);
  }
  return { ok: true, dueno_chat: duenoChatDe(db, uid, Date.now()) };
}

function producto(db, userId, opts) {
  const o = opts || {};
  const uid = Number(userId) || 0;
  if (!uid) return { ok: false, error: 'sin_usuario' };
  const u = safe(() => db.prepare(
    `SELECT u.id, u.lang, u.plan_status, u.is_guest, u.guest_ig, u.guest_domain, u.best_hour,
            p.business_name, p.ig_username
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`).get(uid), null);
  if (!u) return { ok: false, error: 'sin_usuario' };
  const tz = conserjeRevision.accountTz(db, uid);
  const en = u.lang === 'en';
  const nowMs = Number(o.nowMs) || Date.now();
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const abs = typeof o.absImageUrl === 'function' ? o.absImageUrl : null;
  const horaDe = (ms, h12) => {
    if (!Number.isFinite(ms)) return '';
    try { return new Intl.DateTimeFormat(en ? 'en-US' : 'es', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: !!h12 }).format(new Date(ms)); }
    catch (e) { return ''; }
  };
  // --- 1 · su posteo de hoy, como lo ve él (filtro del cliente:
  // GET /api/posts esconde needs_review = 1; el rango por día es el
  // mismo de semanaDe: publicado > programado > borrador) ---
  const hoyPost = postVisibleEn(db, uid, tz, hoyKey);
  let hoy;
  if (hoyPost) {
    const t = toMs(hoyPost.scheduled_at || hoyPost.published_at);
    let poster = '';
    if (typeof o.posterUrlFor === 'function') { try { poster = o.posterUrlFor(uid, hoyPost) || ''; } catch (e) { poster = ''; } }
    const img = poster || (abs && hoyPost.image_path && !String(hoyPost.image_path).startsWith('data:') ? abs(uid, hoyPost.image_path) : '');
    const estado = hoyPost.status === 'published' ? 'publicado' : (hoyPost.status === 'scheduled' ? 'sale_hoy' : 'borrador');
    const linea = estado === 'publicado'
      ? (en ? 'Already out · ' + horaDe(t, true) : 'Ya salió · ' + horaDe(t, false))
      : estado === 'sale_hoy'
        ? (en ? 'Today · ' + horaDe(t, true) : 'Sale hoy · ' + horaDe(t, false))
        : (en ? 'Draft in their week' : 'Borrador en su semana');
    hoy = { estado, post_id: hoyPost.id, titulo: conserjeRevision.tituloDe(hoyPost), hora: horaDe(t, en), linea, img, fecha_key: hoyKey };
  } else {
    // Las dos caras de su tarjeta vacía (pzHoyVaciaPromesaHTML):
    // antes de las 9:00 de SU zona, la promesa; desde las 9:00, el
    // armado. El espejo dice lo mismo que su pantalla.
    let hh = -1;
    try { hh = parseInt(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date(nowMs)), 10); } catch (e) {}
    if (!(hh >= 0 && hh <= 23)) hh = new Date(nowMs).getHours();
    hoy = hh < 9
      ? { estado: 'antes_de_las_9', post_id: null, titulo: '', hora: '', linea: en ? 'Your next post · available at 9:00 AM' : 'Tu próximo posteo · disponible a las 9:00', img: '', fecha_key: hoyKey }
      : { estado: 'en_armado', post_id: null, titulo: '', hora: '', linea: en ? "Today's post · is being built" : 'Tu posteo de hoy · está en armado', img: '', fecha_key: hoyKey };
  }
  // --- 2 · sus pedidos abiertos (el helper compartido) ---
  const pedidos = pedidosAbiertosDe(db, uid, o, nowMs);
  // --- 3 · lo próximo que todavía no vio: primero la pieza cargada
  // que su producto esconde (la cola de revisión); si no hay, la
  // pieza de su plan de prueba que sigue en preparación. ---
  let siguiente = null;
  // (LOTE CONSERJE-RECHAZO-FUERA · regla del dueño 24/11: «si es vieja,
  // no tiene que aparecer más en el conserje») La pieza «próxima» nunca
  // es una rechazada ni una vencida: se recorren las candidatas en
  // orden de salida y se toma la primera vigente. (v1333 · RECHAZO-
  // FUERA-2) TODA candidata se juzga por su día efectivo — el de su
  // salida programada o, si no tiene fecha, el de su creación: la
  // excepción «sin fecha siempre vigente» dejó pasar un borrador
  // demo del 25 oct sin fecha (post 464 de Café Aroma) apenas la
  // pieza de adelante fue rechazada. El borrador sin fecha DE HOY
  // (la propuesta fresca, el que vuelve por «arreglar» en el día)
  // sí es vigente: esta tarjeta es su puerta de re-decisión; el de
  // un día pasado queda en su ficha y en la cola, no acá.
  const candidatas = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND COALESCE(needs_review, 0) = 1 AND status IN ('scheduled', 'draft')
     AND COALESCE(approval, 'pending') <> 'rejected'
     ORDER BY COALESCE(scheduled_at, created_at) ASC LIMIT 8`).all(uid), []);
  let invisible = null;
  for (const cand of candidatas) {
    const rawCand = cand.scheduled_at || cand.created_at;
    const tCand = (typeof rawCand === 'number' || /^\d+$/.test(String(rawCand || ''))) ? Number(rawCand) : toMs(rawCand);
    const kCand = Number.isFinite(tCand) ? safe(() => dayKeyInTz(new Date(tCand), tz), '') : '';
    if (kCand && hoyKey && kCand < hoyKey) continue;
    invisible = cand;
    break;
  }
  if (invisible) {
    const t = toMs(invisible.scheduled_at || invisible.created_at);
    const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
    siguiente = {
      estado: 'en_revision', post_id: invisible.id, titulo: conserjeRevision.tituloDe(invisible),
      fecha: k ? fechaCortaDeKey(k) : '', fecha_key: k || '', hora: horaDe(t, false),
      detalle: 'Está en la cola de revisión: sale cuando lo aceptás.',
    };
  } else {
    const planInfo = planDePrueba(db, u);
    const slot = planInfo && planInfo.plan.slots.find((s) => s.estado !== 'listo');
    if (slot) {
      siguiente = {
        estado: 'en_preparacion', post_id: null, titulo: slot.nombre || '',
        fecha: slot.fecha || '', hora: slot.hora || '',
        detalle: 'Pieza de su prueba en preparación: todavía no se cargó a su producto.',
      };
    } else {
      // (LOTE CONSERJE-ORDEN-SALIDA · defecto 2) La próxima pieza
      // programada que YA está cargada y visible en su producto:
      // la tarjeta la nombra, con su día y su hora (antes decía
      // «nada en preparación» con la pieza cargada al lado —
      // caso Shocking 24/11: su pieza del 26/11 programada y la
      // tarjeta en «nada»).
      const progCands = safe(() => db.prepare(
        `SELECT * FROM posts WHERE user_id = ? AND status = 'scheduled' AND scheduled_at IS NOT NULL
         AND COALESCE(approval, 'pending') <> 'rejected'
         ORDER BY scheduled_at ASC LIMIT 8`).all(uid), []);
      for (const cand of progCands) {
        const tP = toMs(cand.scheduled_at);
        const kP = Number.isFinite(tP) ? safe(() => dayKeyInTz(new Date(tP), tz), '') : '';
        if (!kP || !hoyKey || kP <= hoyKey) continue;
        let posterP = '';
        if (typeof o.posterUrlFor === 'function') { try { posterP = o.posterUrlFor(uid, cand) || ''; } catch (e) { posterP = ''; } }
        const imgP = posterP || (abs && cand.image_path && !String(cand.image_path).startsWith('data:') ? abs(uid, cand.image_path) : '');
        siguiente = {
          estado: 'programado', post_id: cand.id, titulo: conserjeRevision.tituloDe(cand),
          fecha: fechaCortaDeKey(kP), fecha_key: kP, hora: horaDe(tP, en),
          detalle: en ? 'Already loaded in his product.' : 'Ya está cargado en su producto.',
          img: imgP,
        };
        break;
      }
    }
  }
  // --- 4 · lo prometido contra lo real · 5 · su Instagram real ·
  // 6 · si el cliente está mirando ---
  const promesas = promesasDe(db, u, tz, nowMs, hoyKey, hoyPost, en, horaDe);
  const igReal = igRealDe(db, uid, nowMs);
  const actividad = actividadDe(db, uid, nowMs);
  return {
    ok: true, user_id: uid, lang: en ? 'en' : 'es',
    business_name: u.business_name || '', ig_username: u.ig_username || '',
    hoy, pedidos: pedidos.slice(0, 8), siguiente, promesas, ig_real: igReal, actividad,
    dueno_chat: duenoChatDe(db, uid, nowMs),
  };
}

// ---------------------------------------------------------------------
// (LOTE CONSERJE-PASE) EL PASE DE CUENTAS — la home del conserje con el
// diseño aprobado por el dueño (mock «conserje-mock-de-diseno» v9,
// veredicto 29/11 04:44: «armalo asi, con este diseno, en el conserje
// verdadero»). Una cuenta por pantalla, ordenada por problema, con UNA
// frase que manda por cuenta, la decisión de mañana sobre las puertas
// REALES de la revisión (conserje-revision: sale / arreglar / no_sale /
// pedir, con deshacer), la actividad del cliente (Subir + Ads), su feed
// como va a quedar con el balance de la semana, y el chat con bamboo por
// el canal de CORRECCIONES que ya existe. Nada de ejemplo: cada campo
// sale de las mismas fuentes que la consola (roster vivo, producción de
// mañana, pedidos, material, impulsos, billetera). Lo que no tiene
// fuente no se afirma: sin paleta en el fundamento, el tinte de la
// cuenta es un color estable por user_id (decisión de diseño, no un
// dato del negocio).
// ---------------------------------------------------------------------
const PASE_COLORES = ['#B76E8B', '#2E5C40', '#A06A2C', '#8A6D3B', '#7A4A21', '#5B6ABF', '#3E7A6E', '#96504F', '#4A5D23', '#6E4A7A'];
function colorPaseDe(uid, paleta) {
  if (Number(uid) === Number(conserjeRevision.OWNER_USER_ID)) return '#1668A0';
  if (Array.isArray(paleta)) {
    for (const p of paleta) {
      const hex = String((p && p.hex) || '').trim();
      if (/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
    }
  }
  return PASE_COLORES[Math.abs(Number(uid) || 0) % PASE_COLORES.length];
}
function inicialesPase(nombre) {
  const p = String(nombre || '?').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  return ((p[0].charAt(0) || '?') + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
}
function claseTagPase(f) {
  if (f.clase === 'casa') return 'La casa';
  if (f.clase === 'pago') return f.plan_status === 'past_due' ? 'Pago · cobro pendiente' : 'Pago · plan activo';
  if (f.clase === 'prueba_corriendo') {
    const d = f.prueba ? Number(f.prueba.dias_restantes) : NaN;
    if (Number.isFinite(d)) return 'Prueba corriendo · ' + (d === 1 ? 'le queda 1 día' : 'le quedan ' + d + ' días');
    return 'Prueba corriendo';
  }
  if (f.clase === 'prueba_pendiente') return 'Prueba · esperando conexión';
  if (f.clase === 'espacio') return f.clase_label || 'Espacio de la casa';
  if (f.clase === 'demo') return 'Demo de la casa';
  return f.clase_label || '';
}
function tipoDePostPase(p) {
  const mt = String((p && p.media_type) || 'image').toLowerCase();
  const tp = String((p && p.tipo) || '').toLowerCase();
  if (mt === 'carousel') return 'carrusel';
  if (mt === 'reel' || mt === 'reels' || tp === 'reel' || tp === 'reels') return 'reel';
  if (mt === 'video') return 'video';
  return 'foto';
}
function tipoLabelPase(p) {
  if (String((p && p.tipo) || '').toLowerCase() === 'film') return 'FILM';
  return { foto: 'FOTO', carrusel: 'CARRUSEL', reel: 'REEL', video: 'VIDEO' }[tipoDePostPase(p)];
}
function diaSemanaPase(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return '';
  const d = DIAS_CORTOS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] || '';
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : '';
}
function fechaDM(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  return m ? Number(m[3]) + '/' + Number(m[2]) : String(key || '');
}
function fmtPlataPase(cents, moneda) {
  const v = Math.max(0, Number(cents || 0)) / 100;
  const txt = v.toLocaleString('es-AR', { minimumFractionDigits: (v % 1) ? 2 : 0, maximumFractionDigits: 2 });
  return (String(moneda || 'USD') === 'ARS' ? '$ ' : 'US$ ') + txt;
}

// La frase que manda y el nivel del semáforo de UNA cuenta del pase.
// Orden de la casa (el del mock): lo roto primero (mañana sin posteo,
// la conexión caída, el posteo que no salió), después lo que espera la
// mano del dueño (pedido abierto, la pieza marcada, material sin
// trabajar, la prueba que termina), y al final «Todo listo».
function frasePaseDe(db, f, manItem, extra, hoyKey) {
  const uid = f.user_id;
  if (f.clase === 'casa') {
    const tiene = !!(manItem && manItem.post);
    return {
      nivel: 'house', estado_label: 'Casa',
      frase: tiene ? 'La casa está al día' : 'A la casa le falta el posteo de mañana',
      sub: 'Solo para verla: la casa publica por su propio flujo.',
    };
  }
  const alertas = (extra && extra.alertas) || [];
  const roja = alertas.find((a) => a.tono === 'rojo');
  if (roja) {
    return {
      nivel: 'bad',
      estado_label: roja.tipo === 'conexion' ? 'Conexión caída' : 'Posteo fallido',
      frase: roja.tipo === 'conexion' ? 'La conexión de Instagram está caída' : 'El posteo de hoy no salió',
      sub: roja.texto || '',
    };
  }
  if (manItem && manItem.estado === 'falta') {
    const dias = f.prueba ? Number(f.prueba.dias_restantes) : NaN;
    return {
      nivel: 'bad', estado_label: 'Sin posteo mañana',
      frase: 'Falta el posteo de mañana',
      sub: f.clase === 'prueba_corriendo' && Number.isFinite(dias)
        ? 'Le quedan ' + dias + (dias === 1 ? ' día' : ' días') + ' de prueba — cubrir mañana es lo que más vale hoy.'
        : 'La semana se cubre igual: Posty lo arma desde su Instagram, sin pedirle material al cliente.',
    };
  }
  const ped = extra && extra.pedido;
  if (ped) {
    const esIdea = ped.tipo === 'idea';
    return {
      nivel: 'warn', estado_label: esIdea ? 'Idea en Subir' : 'Pedido abierto',
      frase: (esIdea ? 'Dejó una idea en Subir' : 'Pidió un cambio') + (ped.hace ? ' ' + ped.hace : ''),
      sub: 'Es lo único que necesita tu mano en esta cuenta.',
    };
  }
  if (manItem && manItem.necesita_atencion) {
    return {
      nivel: 'warn', estado_label: 'Para mirar',
      frase: 'La pieza de mañana necesita una mirada',
      sub: manItem.motivo_atencion || 'Es lo único que necesita tu mano en esta cuenta.',
    };
  }
  const sub2 = (extra && extra.subir) || { nuevos: 0, fotos: 0, hace: '' };
  if (sub2.nuevos > 0) {
    return {
      nivel: 'warn', estado_label: 'Subió material',
      frase: sub2.fotos > 0
        ? 'Subió ' + sub2.fotos + (sub2.fotos === 1 ? ' foto nueva' : ' fotos nuevas')
        : 'Dejó una idea nueva en Subir',
      sub: (sub2.hace ? 'En Subir · ' + sub2.hace + ' · todavía sin trabajar. ' : 'Todavía sin trabajar. ') + 'Es material fresco para la semana.',
    };
  }
  // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba que ya publicó sus
  // posteos no debe nada más: su frase es la de cierre, en verde —
  // solo la tapa un problema real (los de arriba: la alerta roja, la
  // falta — que la completa ya no genera —, el pedido, la pieza
  // marcada, el material sin trabajar). Va ANTES de «termina hoy»:
  // el fin del reloj no es un problema, es la decisión que se
  // espera, y la frase lo dice.
  if (f.prueba_completa && f.prueba_completa.completa) {
    const dias = f.prueba ? Number(f.prueba.dias_restantes) : NaN;
    return {
      nivel: 'ok', estado_label: 'Prueba completa',
      frase: 'Prueba completa — ya salieron sus ' + (f.prueba_completa.total || 3) + ' posteos',
      sub: Number.isFinite(dias) && dias > 0
        ? (dias === 1 ? 'Le queda 1 día' : 'Le quedan ' + dias + ' días') + ' de reloj — esperando su decisión.'
        : 'Esperando su decisión: la prueba ya dio todo lo que tenía que dar.',
    };
  }
  if (f.clase === 'prueba_corriendo' && f.prueba && f.prueba.termina_key && hoyKey && f.prueba.termina_key === hoyKey) {
    return {
      nivel: 'warn', estado_label: 'Prueba termina hoy',
      frase: 'Su prueba termina hoy',
      sub: 'Hoy es el día de la venta: la cuenta decide si sigue.',
    };
  }
  if (f.mini && f.mini.hoy === 'fallo') {
    return { nivel: 'bad', estado_label: 'Posteo fallido', frase: 'El posteo de hoy no salió', sub: f.estado || 'Es lo único que necesita tu mano en esta cuenta.' };
  }
  if (f.mini && f.mini.hoy === 'falta') {
    return { nivel: 'warn', estado_label: 'Hoy sin posteo', frase: 'Hoy todavía no salió su posteo', sub: f.estado || 'Es lo único que necesita tu mano en esta cuenta.' };
  }
  if (manItem && manItem.estado === 'en_preparacion') {
    return {
      nivel: 'warn', estado_label: 'Para mirar',
      frase: 'La pieza de mañana está en propuesta',
      sub: 'Todavía no está programada: con «Sale así» queda agendada a su hora.',
    };
  }
  // El punto amarillo por la sola decisión nocturna pendiente NO es un
  // problema: es el estado normal de todo el recorrido (el mock lo
  // muestra «Todo listo» y la decisión vive en su caja, no en la frase).
  return { nivel: 'ok', estado_label: 'Sano', frase: 'Todo listo', sub: 'Nada pendiente en esta cuenta — pasá a la siguiente.' };
}

// Señales livianas por cuenta para el roster del pase: el pedido
// abierto más viejo sin resolver y el material de Subir sin trabajar.
function senalesPaseDe(db, uid, tz, o, nowMs) {
  const pedidos = pedidosAbiertosDe(db, uid, o, nowMs);
  const ped = pedidos.length ? pedidos[0] : null;
  const subs = subidosPaseDe(db, uid, tz, nowMs, o);
  const sinUso = subs.filter((s) => !s.trabajado);
  const ideas = pedidos.filter((p) => p.tipo === 'idea');
  return {
    pedido: ped ? {
      message_id: ped.message_id || 0, tipo: ped.tipo || 'pedido', ambito: ped.ambito || '',
      texto: ped.texto || '', hace: ped.hace || '', espera_min: ped.espera_min || 0,
      post_id: ped.post_id || 0,
    } : null,
    pedidos_total: pedidos.length,
    subir: {
      nuevos: sinUso.length + ideas.length,
      fotos: sinUso.length,
      ideas: ideas.length,
      hace: sinUso.length ? (sinUso[0].hace || '') : (ideas.length ? (ideas[0].hace || '') : ''),
    },
  };
}

function pase(db, opts, nowMs) {
  const o = opts || {};
  const now = Number(nowMs) || Date.now();
  const users = usuariosAtendidos(db, now);
  // (LOTE CONSERJE-SOLO-ARRANCADAS · v1425) La regla literal del
  // dueño (29/11 04:10): al conserje aparece automáticamente la
  // prueba ARRANCADA o el pago. La prueba pendiente (el reloj sin
  // arrancar, trial_started_at = 0) deja de listarse en el PASE
  // hasta que su reloj arranca — y aparece sola en ese instante,
  // porque el roster se computa en vivo en cada apertura. El filtro
  // va en ESTA capa (el pase), no en la fuente compartida
  // usuariosAtendidos: la consola clásica (vista) conserva su fila
  // «Semana armada · esperando la conexión» y su conteo de cuentas
  // esperando como herramienta operativa, y el detalle por cuenta
  // (paseCliente) sigue alcanzable desde la clásica.
  const filas = users.map((u) => filaRoster(db, u, o, now))
    .filter((f) => f.clase !== 'prueba_pendiente');
  for (const f of filas) f.urgencia = safe(() => urgenciaDe(db, f.user_id, f.clase, o, now), 0);
  const man = produccionManana(db, filas, o, now);
  const manPor = {};
  for (const it of (man.items || [])) manPor[it.user_id] = it;
  const RANK = { bad: 0, warn: 1, ok: 2, house: 3 };
  const cuentas = filas.map((f) => {
    const uid = f.user_id;
    const u = users.find((x) => x.id === uid) || { id: uid };
    const tz = conserjeRevision.accountTz(db, uid);
    const hoyKey = safe(() => dayKeyInTz(new Date(now), tz), '');
    const sen = senalesPaseDe(db, uid, tz, o, now);
    const alertas = alertasDe(db, u, tz, now);
    const manItem = manPor[uid] || null;
    const fr = frasePaseDe(db, f, manItem, { pedido: sen.pedido, subir: sen.subir, alertas }, hoyKey);
    return {
      user_id: uid,
      business_name: f.business_name || '',
      inicial: inicialesPase(f.business_name || f.ig_username || '?'),
      ig_username: f.ig_username || '',
      categoria: f.categoria || '',
      clase: f.clase || '', clase_label: f.clase_label || '', clase_tag: claseTagPase(f),
      plan_status: f.plan_status || '',
      es_casa: f.clase === 'casa',
      color: colorPaseDe(uid, null),
      racha: Number(f.racha || 0),
      nivel: fr.nivel, estado_label: fr.estado_label, frase: fr.frase, sub: fr.sub,
      dot: f.dot || '', estado: f.estado || '', urgencia: f.urgencia || 0,
      mini: f.mini || null, pendientes: f.pendientes || null,
      prueba: f.prueba || null,
      manana: manItem ? {
        estado: manItem.estado, sin_posteo_decidido: !!manItem.sin_posteo_decidido,
        necesita_atencion: !!manItem.necesita_atencion, motivo_atencion: manItem.motivo_atencion || '',
        decision: manItem.decision || null,
        post: manItem.post ? {
          id: manItem.post.id, titulo: manItem.post.titulo || '', caption: manItem.post.caption || '',
          image_url: manItem.post.image_url || '', poster_url: manItem.post.poster_url || '',
          media_type: manItem.post.media_type || 'image', tipo_label: tipoLabelPase(manItem.post),
          status: manItem.post.status || '', cuando: manItem.post.cuando || '',
        } : null,
      } : null,
      pedido_abierto: sen.pedido,
      pedidos_total: sen.pedidos_total,
      subir_nuevos: sen.subir.nuevos,
      decidida: !!(manItem && manItem.decision) || !!(manItem && manItem.estado === 'en_preparacion' && !manItem.post),
    };
  });
  cuentas.sort((a, b) => (RANK[a.nivel] - RANK[b.nivel]) || (b.urgencia - a.urgencia) || String(a.business_name).localeCompare(String(b.business_name)));
  // Decidible: la producción de mañana la incluye (manana presente) y
  // no es una cuenta de la casa. La prueba pendiente SIN posteo de
  // mañana queda fuera a propósito — su mañana no se le exige (la
  // misma regla de produccionManana).
  const decidibles = cuentas.filter((c) => !c.es_casa && c.clase !== 'espacio' && c.clase !== 'demo' && !!c.manana);
  return {
    ok: true,
    generado_en: new Date(now).toISOString(),
    fecha_revision: man.fecha || '',
    fecha_label: man.fecha_label || '',
    total: cuentas.length,
    por_decidir: decidibles.filter((c) => !c.decidida).length,
    decididas: decidibles.filter((c) => c.decidida).length,
    cuentas,
  };
}

// El material de Subir con su «hace» y su trabajado explícito (la
// versión del pase de subidosDe: misma fuente y mismo cruce por nombre
// de archivo, con la marca que el diseño necesita).
function subidosPaseDe(db, uid, tz, nowMs, o) {
  const absM = typeof o.absImageUrl === 'function' ? o.absImageUrl : (x) => x;
  const assets = safe(() => db.prepare(
    `SELECT id, kind, file_path, thumb_path, producto, created_at FROM assets
     WHERE user_id = ? AND kind IN ('photo','video','design') ORDER BY created_at DESC LIMIT 6`).all(Number(uid)), []);
  if (!assets.length) return [];
  const posts = safe(() => db.prepare(
    `SELECT id, status, image_path, carousel_paths, scheduled_at, published_at FROM posts WHERE user_id = ?`).all(Number(uid)), []);
  const baseDe = (p) => String(p || '').split('/').pop();
  const hoyK = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const manK = hoyK ? shiftDayKey(hoyK, 1) : '';
  return assets.map((a) => {
    const bn = baseDe(a.file_path);
    let usoPost = null;
    if (bn) {
      for (const p of posts) {
        if (baseDe(p.image_path) === bn || String(p.carousel_paths || '').includes(bn)) { usoPost = p; break; }
      }
    }
    let uso = 'Lo tengo guardado para su semana.';
    if (usoPost) {
      const t = toMs(usoPost.published_at || usoPost.scheduled_at);
      const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
      if (usoPost.status === 'published') uso = 'Salió en el posteo de ' + (k ? fechaCortaDeKey(k) : 'su semana') + '.';
      else if (usoPost.status === 'scheduled') uso = k === hoyK ? 'Sale hoy en su posteo.' : (k === manK ? 'Sale mañana.' : 'Está en el posteo de ' + (k ? fechaCortaDeKey(k) : 'su semana') + '.');
      else if (usoPost.status === 'draft') uso = 'Está en un posteo en preparación.';
      else if (usoPost.status === 'failed') uso = 'Estaba en un posteo que no salió.';
    }
    return {
      id: Number(a.id), kind: a.kind || 'photo',
      img: (a.thumb_path || a.file_path) ? absM(Number(uid), a.thumb_path || a.file_path) : '',
      producto: String(a.producto || ''),
      titulo: String(a.producto || '').trim()
        ? (a.kind === 'video' ? 'Video: ' : a.kind === 'design' ? 'Diseño: ' : 'Foto: ') + String(a.producto).trim()
        : (a.kind === 'video' ? 'Video nuevo' : a.kind === 'design' ? 'Diseño armado con su material' : 'Foto nueva'),
      uso, post_id: usoPost ? Number(usoPost.id) : null,
      trabajado: !!usoPost,
      hace: haceLabelDe(nowMs, a.created_at),
      creada_en: a.created_at || '',
    };
  });
}

function balanceSemanaPase(db, uid, tz, semana, manFalta) {
  const keys = (semana || []).map((d) => d.key).filter(Boolean);
  const mix = { foto: 0, carrusel: 0, reel: 0, video: 0, total: 0 };
  if (keys.length) {
    const rows = safe(() => db.prepare(
      `SELECT status, media_type, tipo, scheduled_at, published_at, created_at FROM posts
       WHERE user_id = ? AND status IN ('published','scheduled','draft')
       AND COALESCE(approval, 'pending') <> 'rejected' AND COALESCE(media_type, '') <> 'story'`).all(Number(uid)), []);
    for (const p of rows) {
      const t = toMs(p.scheduled_at || p.published_at || p.created_at);
      if (!Number.isFinite(t)) continue;
      const k = safe(() => dayKeyInTz(new Date(t), tz), '');
      if (!keys.includes(k)) continue;
      mix[tipoDePostPase(p)]++;
      mix.total++;
    }
  }
  const nombres = { foto: 'fotos', carrusel: 'carruseles', reel: 'reels', video: 'video' };
  const faltan = ['foto', 'carrusel', 'reel', 'video'].filter((t) => mix[t] === 0);
  let veredicto;
  if (!mix.total) {
    veredicto = { ok: false, texto: 'La semana todavía no tiene piezas.' };
  } else if (manFalta) {
    const sug = faltan.length ? faltan[0] : '';
    veredicto = { ok: false, texto: 'Semana incompleta: falta la pieza de mañana.' + (sug ? ' Cuando se arme, que sea ' + (sug === 'video' ? 'video' : nombres[sug].replace(/s$/, '')) + ' — es el tipo que falta para cerrar la variedad.' : '') };
  } else if (mix.video === 0 && mix.reel === 0) {
    veredicto = { ok: false, texto: 'Sin nada en movimiento esta semana: ni reels ni video grande.' };
  } else if (mix.video === 0) {
    veredicto = { ok: false, texto: 'Falta el video grande de la semana.' };
  } else if (['foto', 'carrusel', 'reel', 'video'].some((t) => mix[t] === mix.total)) {
    veredicto = { ok: false, texto: 'Todo de un solo tipo esta semana: falta variedad.' };
  } else if (faltan.length === 1) {
    veredicto = { ok: false, texto: 'Falta ' + nombres[faltan[0]] + ' esta semana para cerrar la variedad.' };
  } else if (faltan.length > 1) {
    veredicto = { ok: false, texto: 'Esta semana faltan ' + faltan.map((t) => nombres[t]).join(' y ') + '.' };
  } else {
    veredicto = { ok: true, texto: 'Variedad completa: la semana toca los cuatro tipos, como pide la referencia.' };
  }
  return { mix, veredicto, referencia: 'Referencia de Posty: 2 fotos · 2 carruseles · 2 reels · 1 video grande por semana. La variedad se lee acá, antes de que salga.' };
}

function paseCliente(db, userId, opts) {
  const o = opts || {};
  const nowMs = Date.now();
  const base = cliente(db, userId, o);
  if (!base || !base.ok) return base || { ok: false, error: 'sin_usuario' };
  const uid = Number(userId);
  // cliente() devuelve la fila del roster ESPARCIDA en el objeto
  // ({ ...fila, ficha, semana, ... }): la «fila» ES base.
  const fila = base;
  const tz = conserjeRevision.accountTz(db, uid);
  const prod = safe(() => producto(db, uid, o), null);
  const manItems = safe(() => produccionManana(db, [fila], o, nowMs).items, []);
  let manItem = manItems && manItems.length ? manItems[0] : null;
  const fechaRev = conserjeRevision.fechaRevision(db, nowMs);
  if (!manItem) {
    // La producción de mañana excluye a propósito algunas cuentas (el
    // espacio sin Instagram, la prueba pendiente sin posteo): el pase
    // las muestra igual, con su posteo de mañana leído directo y sin
    // exigirles nada — el estado lo pinta la clase, no la falta.
    const r = safe(() => conserjeRevision.posteoDeManana(db, uid, fechaRev, tz), { post: null, origen: '' });
    const dec = safe(() => conserjeRevision.revisionDe(db, uid, fechaRev), null);
    const post = r && r.post ? r.post : null;
    manItem = {
      user_id: uid, clase: fila.clase || '', en_produccion: false,
      estado: post ? (post.status === 'scheduled' ? 'listo' : 'en_preparacion') : (dec && dec.decision === 'no_sale' ? 'listo' : 'falta'),
      sin_posteo_decidido: !post && !!dec && dec.decision === 'no_sale',
      necesita_atencion: false, motivo_atencion: '',
      decision: dec ? { decision: dec.decision, etiqueta: dec.etiqueta } : null,
      post: post ? {
        id: post.id, titulo: conserjeRevision.tituloDe(post), caption: trunc(post.caption || '', 400),
        image_url: (typeof o.absImageUrl === 'function' && post.image_path && !String(post.image_path).startsWith('data:')) ? o.absImageUrl(uid, post.image_path) : '',
        poster_url: (typeof o.posterUrlFor === 'function') ? (safe(() => o.posterUrlFor(uid, post), '') || '') : '',
        media_type: post.media_type || 'image', tipo_label: tipoLabelPase(post),
        status: post.status || '', cuando: '',
      } : null,
    };
  } else {
    manItem = { ...manItem, en_produccion: true };
    if (manItem.post) manItem.post = { ...manItem.post, tipo_label: tipoLabelPase(manItem.post) };
  }
  // (LOTE CONSERJE-PRUEBA-COMPLETA) La prueba completa llega acá por
  // el camino de respaldo (la producción de mañana la excluye a
  // propósito) y el respaldo la pintaría «falta»: su mañana no está
  // en falta — no se le debe. El estado pasa a «completa» y el
  // detalle entero (teléfono, feed, balance, salud) lee esa marca.
  const pcCli = (fila.prueba_completa && fila.prueba_completa.completa) ? fila.prueba_completa : null;
  if (pcCli && !manItem.post && manItem.estado === 'falta') manItem = { ...manItem, estado: 'completa' };
  const hoyKey = safe(() => dayKeyInTz(new Date(nowMs), tz), '');
  const manKey = hoyKey ? shiftDayKey(hoyKey, 1) : '';
  const horaSalida = (base.inicio && base.inicio.hora_salida) || '19:00';
  // --- el teléfono: hoy (lo que el cliente ve, de su producto) y mañana
  const hoyPost = hoyKey ? postDelDia(db, uid, tz, hoyKey, o) : null;
  const prodHoy = prod && prod.hoy ? prod.hoy : null;
  const telefono = {
    saludo: prodHoy ? (prodHoy.linea || '') : '',
    hoy: {
      post_id: hoyPost ? hoyPost.id : (prodHoy ? prodHoy.post_id : null),
      titulo: hoyPost ? hoyPost.titulo : (prodHoy ? prodHoy.titulo || '' : ''),
      tipo_label: hoyPost ? tipoLabelPase(hoyPost) : '',
      img: hoyPost ? (hoyPost.poster_url || hoyPost.image_url || '') : (prodHoy ? prodHoy.img || '' : ''),
      estado: hoyPost ? hoyPost.estado : (prodHoy ? prodHoy.estado : ''),
      hora: hoyPost ? hoyPost.hora || horaSalida : (prodHoy ? prodHoy.hora || horaSalida : horaSalida),
      linea: prodHoy ? (prodHoy.linea || '') : '',
    },
    manana: manItem.post ? {
      post_id: manItem.post.id, titulo: manItem.post.titulo || '',
      tipo_label: manItem.post.tipo_label || tipoLabelPase(manItem.post),
      img: manItem.post.poster_url || manItem.post.image_url || '',
      estado: manItem.estado, hora: horaSalida,
      decision: manItem.decision || null,
    } : null,
    semana: (base.semana || []).map((d) => {
      let s = 'todo';
      if (d.es_hoy) s = 'today';
      else if (d.post_id) s = 'done';
      else if (d.estado === 'falta') s = 'miss';
      return { letra: d.dia || '', estado: s, key: d.key || '' };
    }),
    nota_semana: pcCli && !manItem.post
      ? 'Su prueba ya salió completa: sus ' + (pcCli.total || 3) + ' posteos están publicados.'
      : manItem.estado === 'falta'
        ? 'Mañana queda cubierto cuando apruebes «Que lo arme Posty».'
        : 'Todo armado. Solo falta tu toque de esta noche.',
  };
  // --- su feed, como va a quedar
  const feedRows = safe(() => db.prepare(
    `SELECT * FROM posts WHERE user_id = ? AND status IN ('published','scheduled')
     AND COALESCE(approval, 'pending') <> 'rejected' AND COALESCE(media_type, '') <> 'story'`).all(uid), []);
  const abs = typeof o.absImageUrl === 'function' ? o.absImageUrl : null;
  let celdas = feedRows.map((p) => {
    const t = toMs(p.published_at || p.scheduled_at || p.created_at);
    const k = Number.isFinite(t) ? safe(() => dayKeyInTz(new Date(t), tz), '') : '';
    let poster = '';
    if (typeof o.posterUrlFor === 'function') { try { poster = o.posterUrlFor(uid, p) || ''; } catch (e) { poster = ''; } }
    const hora = Number.isFinite(t) ? horaEnTzTxt(t, tz) : '';
    const esMan = k && k === manKey;
    const esHoy = k && k === hoyKey;
    return {
      post_id: p.id, titulo: conserjeRevision.tituloDe(p),
      tipo: tipoDePostPase(p), tipo_label: tipoLabelPase(p),
      img: poster || (abs && p.image_path && !String(p.image_path).startsWith('data:') ? abs(uid, p.image_path) : ''),
      dia_key: k, ts: Number.isFinite(t) ? t : 0,
      estado: p.status === 'published' ? 'publicado' : 'programado',
      es_hoy: !!esHoy, es_manana: !!esMan,
      etiqueta: esMan ? 'Mañana ' + (hora || horaSalida) : esHoy ? 'Hoy · ' + (hora || horaSalida) : (k && k > hoyKey ? diaSemanaPase(k) + ' ' + (hora || horaSalida) : ''),
      detalle: tipoLabelPase(p).charAt(0) + tipoLabelPase(p).slice(1).toLowerCase() + ' · '
        + (esMan ? 'mañana ' + fechaDM(k) : esHoy ? 'hoy' : fechaCortaDeKey(k)) + ' · ' + (hora || horaSalida)
        + (p.status === 'published' ? ' · publicado' : ''),
    };
  }).sort((a, b) => b.ts - a.ts).slice(0, 12);
  if (manItem.estado === 'falta' && manKey && !celdas.some((c) => c.dia_key === manKey)) {
    const miss = {
      miss: true, post_id: null, titulo: 'Mañana no tiene posteo', tipo: '', tipo_label: '',
      img: '', dia_key: manKey, ts: 0, estado: 'a_cubrir', es_hoy: false, es_manana: true,
      etiqueta: 'Mañana ' + horaSalida,
      detalle: diaSemanaPase(manKey) + ' ' + fechaDM(manKey) + ' · ' + horaSalida + ' — la semana se cubre igual: Posty lo arma desde su Instagram, sin pedirle material al cliente.',
    };
    let idxIns = celdas.findIndex((c) => c.dia_key && c.dia_key < manKey);
    if (idxIns < 0) idxIns = celdas.length;
    celdas.splice(idxIns, 0, miss);
    celdas = celdas.slice(0, 12);
  }
  const balance = balanceSemanaPase(db, uid, tz, base.semana || [], manItem.estado === 'falta');
  // --- actividad del cliente: Subir + Ads
  const subs = subidosPaseDe(db, uid, tz, nowMs, o);
  const pedidos = pedidosAbiertosDe(db, uid, o, nowMs);
  const ideas = pedidos.filter((p) => p.tipo === 'idea').map((p) => ({
    kind: 'idea', id: 0, message_id: p.message_id || 0, texto: p.texto || '',
    hace: p.hace || '', trabajado: false, uso: '', post_id: 0, img: '', producto: '',
    titulo: 'Idea escrita en Subir', ts: toMs(p.desde) || 0,
  }));
  const subirItems = [...subs.map((s) => ({ ...s, ts: toMs(s.creada_en) || 0 })), ...ideas]
    .sort((a, b) => b.ts - a.ts).slice(0, 6);
  const impulso = base.impulso || null;
  let impulsoTitulo = '';
  if (impulso) {
    const brow = safe(() => db.prepare('SELECT post_id FROM ad_boosts WHERE id = ?').get(Number(impulso.boost_id)), null);
    if (brow && brow.post_id) {
      const prow = safe(() => db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(brow.post_id)), null);
      if (prow) impulsoTitulo = conserjeRevision.tituloDe(prow);
    }
  }
  const cargas = safe(() => db.prepare(
    `SELECT amount_cents, note, created_at FROM ad_transactions
     WHERE user_id = ? AND kind LIKE 'topup%' AND amount_cents > 0 ORDER BY id DESC LIMIT 3`).all(uid), [])
    .map((c) => ({
      monto_cents: Number(c.amount_cents || 0),
      moneda: (base.billetera && base.billetera.moneda) || (impulso && impulso.moneda) || 'USD',
      hace: haceLabelDe(nowMs, c.created_at), nota: c.note || '',
    }));
  const actividad = {
    subir: subirItems,
    subir_sin_trabajar: subirItems.filter((s) => !s.trabajado).length,
    ads: {
      impulso: impulso ? { ...impulso, post_titulo: impulsoTitulo } : null,
      cargas,
      billetera: base.billetera || null,
    },
  };
  // --- salud de la cuenta (el detalle plegable)
  const conPieza = (base.semana || []).filter((d) => d.post_id).length;
  const salud = [];
  salud.push(conPieza >= 7
    ? { s: 'ok', t: 'Semana completa', d: 'Los 7 días tienen pieza' }
    : { s: 'warn', t: 'Semana con huecos', d: conPieza + ' de 7 días tienen pieza' });
  salud.push(fila.ig_connected
    ? { s: 'ok', t: 'Instagram conectado', d: 'Sin avisos de conexión' }
    : { s: 'warn', t: 'Instagram sin conectar', d: 'La cuenta todavía no conectó su Instagram' });
  const hoyEst = telefono.hoy.estado;
  if (hoyEst === 'publicado') salud.push({ s: 'ok', t: 'Posteo de hoy publicado', d: 'Salió ' + telefono.hoy.hora + ' sin fallas' });
  else if (hoyEst === 'programado') salud.push(fila.ig_connected
    ? { s: 'ok', t: 'Posteo de hoy programado', d: 'Sale ' + telefono.hoy.hora }
    : { s: 'warn', t: 'Posteo de hoy sin conexión', d: 'Programado pero Instagram no está conectado: no sale hasta que conecte' });
  else if (hoyEst === 'fallido') salud.push({ s: 'warn', t: 'El posteo de hoy no salió', d: 'Hay que rehacerlo' });
  // (LOTE CONSERJE-PRUEBA-COMPLETA) Sin posteo hoy pero sin deuda:
  // la prueba ya salió completa — no es un hueco, es el cierre.
  else if (pcCli) salud.push({ s: 'ok', t: 'Hoy no debe posteo', d: 'Su prueba ya salió completa' });
  else salud.push({ s: 'warn', t: 'Hoy no tiene posteo', d: 'Nada cargado para hoy' });
  salud.push(pedidos.length
    ? { s: 'warn', t: pedidos.length === 1 ? 'Un pedido abierto' : pedidos.length + ' pedidos abiertos', d: 'El primero está acá al lado' }
    : { s: 'ok', t: 'Sin pedidos abiertos', d: '—' });
  salud.push(manItem.post
    ? { s: 'ok', t: 'Posteo de mañana listo', d: manItem.decision ? 'Ya decidido: ' + (manItem.decision.etiqueta || manItem.decision.decision) : 'Espera tu decisión acá al lado' }
    : pcCli
      ? { s: 'ok', t: 'Mañana no debe posteo', d: 'Su prueba ya salió completa — esperando su decisión' }
      : { s: 'warn', t: 'Sin posteo para mañana', d: 'Posty lo arma desde su Instagram — sin pedirle material al cliente' });
  if (impulso) {
    salud.push({ s: 'ok', t: 'Impulso activo', d: 'Día ' + (impulso.dia || '—') + ' de ' + (impulso.dias_total || '—') + ' · ' + fmtPlataPase(impulso.gasto_cents, impulso.moneda) + ' de ' + fmtPlataPase(impulso.presupuesto_cents, impulso.moneda) + (impulso.visitas_perfil != null ? ' · ' + impulso.visitas_perfil + ' visitas al perfil' : '') });
  } else {
    salud.push({ s: 'warn', t: 'Sin impulso activo', d: 'Todavía no impulsó nada' });
  }
  for (const a of (base.alertas || [])) salud.push({ s: 'warn', t: a.texto || '', d: '' });
  // --- últimos posteos (mini filas del detalle)
  const ultimos = (base.posteos || []).slice(0, 3).map((p) => {
    const cuando = p.dia_key === hoyKey ? 'Hoy' : p.dia_key === manKey ? 'Mañana' : (p.dia_key ? fechaCortaDeKey(p.dia_key) : '');
    const estTxt = p.status === 'published' ? 'publicado' : p.status === 'scheduled' ? (p.dia_key === manKey ? 'en revisión' : 'programado') : p.status === 'failed' ? 'no salió' : 'en preparación';
    return {
      id: p.id, titulo: p.titulo || '', cuando: (cuando ? cuando + ' · ' : '') + estTxt,
      img: p.poster_url || p.image_url || '', tipo_label: tipoLabelPase(p), status: p.status || '',
    };
  });
  const sen = senalesPaseDe(db, uid, tz, o, nowMs);
  const fr = frasePaseDe(db, { ...fila, user_id: uid }, manItem, { pedido: sen.pedido, subir: sen.subir, alertas: base.alertas || [] }, hoyKey);
  return {
    ok: true,
    user_id: uid,
    fecha_revision: fechaRev,
    hora_salida: horaSalida,
    cuenta: {
      user_id: uid, business_name: fila.business_name || '', inicial: inicialesPase(fila.business_name || fila.ig_username || '?'),
      ig_username: fila.ig_username || '', categoria: fila.categoria || '',
      clase: fila.clase || '', clase_label: fila.clase_label || '', clase_tag: claseTagPase({ ...fila, plan_status: fila.plan_status }),
      plan_status: fila.plan_status || '', es_casa: fila.clase === 'casa',
      color: colorPaseDe(uid, base.ficha && base.ficha.paleta),
      racha: Number(fila.racha || 0),
      nivel: fr.nivel, estado_label: fr.estado_label, frase: fr.frase, sub: fr.sub,
      nota: (base.ficha && base.ficha.nota) || '',
      lang: prod ? prod.lang || 'es' : 'es',
    },
    manana: manItem,
    // (LOTE CONSERJE-PRUEBA-COMPLETA) La marca viaja al cliente del
    // pase: el teléfono y la caja de control pintan la prueba
    // completa en vez de «A cubrir» / «Que lo arme Posty».
    prueba_completa: pcCli,
    telefono,
    feed: { celdas, balance },
    actividad,
    salud,
    ultimos,
    pedido_abierto: sen.pedido,
    pedidos_total: sen.pedidos_total,
    correcciones: base.correcciones || [],
  };
}

module.exports = {
  catalogoTratamientos,
  tratamientoDe,
  asignarTratamiento,
  planDePrueba,
  finEfectivoPrueba,
  claseDeCuenta,
  produccionManana,
  rachaDe,
  pendientesDe,
  usuariosAtendidos,
  filaRoster,
  resumenHoy,
  decisiones,
  ultimasDecisiones,
  colaProduccion,
  semanaDe,
  posteosDe,
  mediaDePosteo,
  cliente,
  producto,
  marcarVozResuelto,
  abrirOrdenProduccion,
  abrirOrdenRehacer,
  cerrarCaso,
  duenoChatAgregar,
  duenoChatDe,
  correccionesDe,
  agregarCorreccion,
  marcarCorreccion,
  correccionesNuevas,
  vista,
  pase,
  paseCliente,
};
