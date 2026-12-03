// bandeja.js — BANDEJA-RESPONDE (lote 2026-11-22): el modelo
// «borrador + tanda + un toque» para responder comentarios y DMs.
//
// MODELO (decisión del dueño 2026-11-21, reemplaza al modelo anterior):
//   1. NADA sale sin la confirmación del dueño del negocio. Toda
//      respuesta se prepara como BORRADOR con la voz del negocio y los
//      datos REALES de su fundamento (generator.suggestReplyDetailed:
//      si el dato no está en el fundamento, el borrador NO se inventa:
//      el ítem entra marcado «falta el dato» para que lo complete el
//      dueño al editar).
//   2. Los borradores se juntan en la bandeja EN SILENCIO: ningún aviso
//      por comentario.
//   3. UN solo aviso por tanda (notified_at + una push): «ya tenés N
//      respuestas listas». Los comentarios que llegan después se suman
//      a la misma tanda SIN repetir el aviso.
//   4. UN toque aprueba la tanda entera; editar/descartar es la
//      excepción.
//   5. Las sensibles y las de plata (clase 'importante') van ARRIBA de
//      la lista, marcadas — y TAMBIÉN llevan borrador (el dueño decide
//      con la respuesta ya escrita).
//   6. Spam: se oculta en Instagram (si el permiso lo permite) y no se
//      responde; nunca entra a la lista de revisión.
//
// FRENO ANTI-DUPLICADO (dueño, 2026-11-21 — los tres casos):
//   (1) Antes de aprobar: si el negocio ya respondió el hilo desde
//       Instagram, el ítem sale solo de la tanda (estado
//       'ya_respondido'; la revisión lo muestra «Ya respondida por vos»
//       y no cuenta). Se chequea al ingresar y al abrir la revisión
//       (refreshTanda).
//   (2) Al enviar: cada respuesta se RE-CHECKEA justo antes de salir;
//       si el hilo ya tiene respuesta del negocio, NO se envía.
//   (3) Inverso: si la persona escribe de nuevo en el mismo hilo, el
//       borrador quedó viejo: se re-prepara sobre la conversación nueva
//       (si el dueño ya lo editó, su texto se respeta y el ítem se
//       marca «actualizado» para que lo vea).
//
// COMPUERTA DE ENVÍO (asentamiento técnico): el camino de envío está
// construido entero (comentarios: POST /{comment-id}/replies · DMs:
// POST /{ig-id}/messages), pero el acto de enviar lo gobierna el
// permiso de Meta (instagram_business_manage_comments /
// instagram_business_manage_messages — segunda presentación de App
// Review; la primera salió solo con Ads) y el interruptor de Instagram
// «Permitir acceso a los mensajes» en la conexión. Si Meta corta con
// error de permiso (#200/#10), los ítems quedan 'sin_permiso' y la
// tanda lo dice con honestidad: JAMÁS se marca enviado algo que no
// salió.
//
// BANDEJA-VERDAD (lote 2026-11-22): la bandeja dice la verdad.
//   (a) La fórmula retirada («¡Gracias por escribirnos!») era el fallback
//       pre-v1236 y quedó ALMACENADA en bandeja_items.draft: v1236
//       cambió la generación pero nunca migró el stock guardado, y el
//       poll solo re-prepara si llega un mensaje nuevo. Desde este
//       lote, purgarBorradoresFormula barre el stock (al desplegar y
//       como guarda en la lectura): todo borrador que matchea la
//       fórmula se regenera con el redactor actual; si la regeneración
//       no da texto, queda '' con su marca de falta-dato. La fórmula
//       guardada nunca se sirve.
//   (b) ENVIABILIDAD de primera clase: la ingesta acepta DMs de hasta
//       7 días, pero Meta solo deja responderlos dentro de las 24 h
//       del último mensaje entrante. Se guarda ese instante
//       (last_in_at) al ingerir; un DM fuera de ventana NO cuenta
//       como para_salir, NO se ofrece para aprobar y su tarjeta dice
//       la verdad en español. Los comentarios no tienen ventana.
//   (c) approveTanda ya no reintenta a ciegas un ítem en 'error' con
//       causa terminal (ventana/permiso): lo excluye del envío y lo
//       reporta en bloqueadas con su motivo en español; ningún error
//       de Meta se guarda ni se muestra crudo (mapearErrorEnvio).
//
// MEDIDA-TANDA (lote 2026-11-23): la tanda se mide por negocio.
//   (a) REGISTRO DE RESOLUCIÓN: hasta este lote el resultado de un
//       ítem era derivable a medias (estado + flag edited) y el hecho
//       «cayó en falta-dato» se PERDÍA: falta_dato guarda el dato que
//       faltó (precio/horario/fundamento/dato) solo mientras el ítem
//       está frenado — al editarlo o al conseguir texto, la marca se
//       borra. Desde este lote: bandeja_items.resolucion registra en
//       el acto de resolver 'tal_cual' | 'editado' | 'descartado', y
//       bandeja_falta_dato_log guarda UN hecho por ítem y dato (con
//       la fecha de su primera caída) en cada punto donde un ítem
//       queda con falta_dato. Sin reescribir historia: las filas
//       viejas quedan resolucion='' y sin hechos — los números
//       cuentan desde que el lote vive.
//   (b) EL PARTE: censoBandeja suma por negocio los tres números
//       (tal cual / editados / descartados) + cuántos ítems cayeron
//       en falta-dato y por qué dato; tandaConItems trae la medida
//       de SU tanda. Es la misma vía del parte del operador
//       (GET /api/admin/bandeja/censo y /api/admin/users/:id/bandeja).
//   (c) LA PREGUNTA DE LA SEMANA: el dato más repetido en falta-dato
//       del negocio (ítems únicos por dato, últimos 7 días) se
//       convierte en UNA pregunta que abre la próxima tanda NUEVA de
//       ese negocio (bandeja_tandas.pregunta_dato, asignada al nacer
//       la tanda en getOrCreateTanda; una sola por negocio cada
//       7 días; sin faltas no hay pregunta — no se inventa).
//
// BANDEJA-AL-TIEMPO (lote 2026-12-02) — el incidente de
// @confesionesdelagente1_ y las tres reglas que salen de él. El
// dueño leyó un DM el 1/12 (un pitch que le vendía publicidad en
// 3 páginas, 700.000 seguidores) y decidió no responderlo; el
// 2/12 a las 9:00 la corrida de la bandeja le preparó un borrador
// que le abría la conversación con interés («Suena interesante tu
// propuesta, pero dejame confirmarte algunos detalles»). Palabras
// del dueño: «tenemos que leer inmediatamente cuando nos mandan
// un mensaje» y «que la respuesta esté bien hecha, si no es una
// carga esto». Las tres reglas:
//   (1) TIEMPO — el borrador nace en la misma pasada que detecta
//       el mensaje: la ingesta corre cada 5 minutos (scheduler.js),
//       no dos veces por día. Latencia real: a lo sumo ~5 minutos
//       desde que el mensaje entra (más lo que dura la pasada).
//       Sin webhooks: la lectura es por polling, y esta es la
//       cadencia corta sostenible contra la API de Instagram.
//   (2) CLASE OFERTA — el que le VENDE un servicio al negocio
//       (publicidad, difusión, seguidores, marketing) no es un
//       cliente: clasificar() devuelve 'oferta'. En comentarios se
//       oculta como el spam; en DMs entra SIN borrador, marcado
//       «sugerido descartar». Jamás se le abre conversación con
//       interés: las frases de apertura («suena interesante»,
//       «dejame confirmarte detalles») no se generan para esta
//       clase porque el borrador directamente no existe.
//   (3) NO RESUCITAR — solo se redacta lo que Posty detecta
//       RECIÉN LLEGADO: un mensaje cuya antigüedad al momento de
//       la primera detección supera FRESCURA_BORRADOR_MS (1 h) ya
//       estuvo disponible para el dueño en su Instagram — si lo
//       leyó y no respondió, fue su decisión. Entra a la bandeja
//       SIN borrador (sin_borrador='viejo', con su nota), visible
//       y descartable, pero fuera de la cola de borradores: no
//       cuenta para el aviso «respuestas listas» ni para la
//       campana. La API de Instagram no expone el tilde de leído
//       al polling: la frescura a la detección es la forma
//       implementable de la regla, y jamás frena algo que no se
//       puede probar viejo (sin fecha parseable, se redacta como
//       siempre).
//
// Exporta: { initBandejaTables, clasificar, esOfertaComercial,
//   esTardioParaBorrador, esErrorPermiso,
//   pollBandeja, getBandeja, refreshTanda, editItem, dismissItem,
//   undismissItem, approveTanda, countAcciones, novedades,
//   conteoCampana, marcarNovedadesVistas,
//   purgarBorradoresFormula, censoBandeja, mapearErrorEnvio,
//   esErrorVentana, dmFueraDeVentana, defaultFetchers,
//   registrarFaltaDato, medidaTanda, medidaUsuario, datoTopFalta,
//   asegurarPreguntaTanda, preguntaParaDato }
'use strict';

const IG_HOST = 'https://graph.instagram.com';
const API_VERSION = 'v26.0';
const IG_TIMEOUT_MS = 20000;
const MAX_POSTS_SCAN = 5;
const MAX_COMMENTS = 25;
const SINCE_MS = 7 * 86400000;

// ---------------------------------------------------------------------------
// DB
// ---------------------------------------------------------------------------
function initBandejaTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS bandeja_tandas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    group_key TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'post',
    post_ig_id TEXT DEFAULT '',
    post_caption TEXT DEFAULT '',
    post_thumb TEXT DEFAULT '',
    etiqueta TEXT DEFAULT '',
    pregunta_dato TEXT DEFAULT '',
    pregunta_at TEXT DEFAULT '',
    notified_at TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, group_key)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS bandeja_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tanda_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'comment',
    thread_key TEXT NOT NULL DEFAULT '',
    comment_id TEXT NOT NULL DEFAULT '',
    last_msg_id TEXT DEFAULT '',
    author_username TEXT DEFAULT '',
    author_id TEXT DEFAULT '',
    text TEXT DEFAULT '',
    draft TEXT DEFAULT '',
    clase TEXT NOT NULL DEFAULT 'normal',
    estado TEXT NOT NULL DEFAULT 'pendiente',
    falta_dato TEXT DEFAULT '',
    resolucion TEXT DEFAULT '',
    edited INTEGER NOT NULL DEFAULT 0,
    actualizado INTEGER NOT NULL DEFAULT 0,
    note TEXT DEFAULT '',
    last_in_at TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    decided_at TEXT DEFAULT '',
    UNIQUE(user_id, source, thread_key)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_bandeja_items_user ON bandeja_items(user_id, estado)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_bandeja_items_tanda ON bandeja_items(tanda_id, estado)`);
  // (BANDEJA-VERDAD) Migración: last_in_at guarda el instante del
  // último mensaje ENTRANTE del hilo (la ventana de 24 h de los DMs
  // se mide desde ahí). Las filas viejas quedan '' y la enviabilidad
  // cae a created_at como aproximación.
  try {
    const cols = db.prepare(`PRAGMA table_info(bandeja_items)`).all().map(c => c.name);
    if (!cols.includes('last_in_at')) db.exec(`ALTER TABLE bandeja_items ADD COLUMN last_in_at TEXT DEFAULT ''`);
    // (MEDIDA-TANDA) resolucion: el resultado del ítem registrado en
    // el acto de resolver ('' = todavía no resuelto, o resuelto antes
    // de este lote: la historia vieja no se reescribe).
    if (!cols.includes('resolucion')) db.exec(`ALTER TABLE bandeja_items ADD COLUMN resolucion TEXT DEFAULT ''`);
    // (BANDEJA-AL-TIEMPO) sin_borrador: por qué un ítem pendiente
    // no tiene (ni tendrá) borrador preparado. '' = la cola normal
    // de borradores; 'viejo' = llegó antes de que Posty pudiera
    // detectarlo fresco (regla NO RESUCITAR del encabezado).
    if (!cols.includes('sin_borrador')) db.exec(`ALTER TABLE bandeja_items ADD COLUMN sin_borrador TEXT DEFAULT ''`);
  } catch (e) {}
  // (MEDIDA-TANDA) La pregunta de la semana vive en la tanda.
  try {
    const colsT = db.prepare(`PRAGMA table_info(bandeja_tandas)`).all().map(c => c.name);
    if (!colsT.includes('pregunta_dato')) db.exec(`ALTER TABLE bandeja_tandas ADD COLUMN pregunta_dato TEXT DEFAULT ''`);
    if (!colsT.includes('pregunta_at')) db.exec(`ALTER TABLE bandeja_tandas ADD COLUMN pregunta_at TEXT DEFAULT ''`);
  } catch (e) {}
  // (MEDIDA-TANDA) Hechos de falta-dato: UN registro por ítem y dato,
  // con la fecha de su primera caída. Es la memoria que falta_dato no
  // tiene (la marca del ítem se borra al editarlo o al conseguir
  // texto): de acá salen el conteo por negocio y la pregunta.
  db.exec(`CREATE TABLE IF NOT EXISTS bandeja_falta_dato_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    tanda_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    dato TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_bandeja_falta_user ON bandeja_falta_dato_log(user_id, created_at)`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_bandeja_falta_item_dato ON bandeja_falta_dato_log(item_id, dato)`);
  // (CAMPANA-LIMPIABLE) La marca de lectura de las NOVEDADES: una
  // fila por usuario con el instante hasta el que las novedades ya
  // se vieron. Antes de este lote las novedades no tenían estado de
  // lectura en ningún lado: la pantalla las recomponía en cada
  // visita y no existía forma de «limpiarlas» (defecto del 23/11).
  db.exec(`CREATE TABLE IF NOT EXISTS bandeja_novedades_vistas (
    user_id INTEGER PRIMARY KEY,
    hasta TEXT NOT NULL DEFAULT ''
  )`);
  // (NOVEDADES-ORDEN-BORRAR) La marca de BORRADO de las novedades:
  // otra fila por usuario, con el instante hasta el que el dueño
  // barrió la sección con «Borrar todo». Es una marca distinta de
  // la de lectura a propósito: lo VISTO sigue en pantalla (solo deja
  // de contar); lo BORRADO sale de la proyección misma (no se ve ni
  // cuenta). No se borra ningún hecho ni fila de origen: la
  // proyección compara instantes, igual que con la lectura.
  db.exec(`CREATE TABLE IF NOT EXISTS bandeja_novedades_borradas (
    user_id INTEGER PRIMARY KEY,
    hasta TEXT NOT NULL DEFAULT ''
  )`);
}

// ---------------------------------------------------------------------------
// Clasificación (determinística, sin IA)
//   spam       → links/promo: se oculta, no se responde
//   importante → sensible o de plata: arriba, marcada, CON borrador
//   oferta     → le venden un servicio AL negocio: sin borrador jamás
//   normal     → el resto
// ---------------------------------------------------------------------------
const SPAM_RE = /(https?:\/\/|www\.|seguidores\s+(gratis|baratos)|gan[aá]\s+dinero|cripto|onlyfans|follow\s*for\s*follow|comprar\s+seguidores|hacete\s+rico)/i;
const PLATA_RE = /(me\s+cobraron|cobraron\s+dos|doble\s+cobro|cobro\s+duplicado|devoluci[oó]n|devuelv[ae]n|reembolso|me\s+deben|no\s+me\s+devolvieron|estafa|me\s+cargaron)/i;
const SENSIBLE_RE = /(reclamo|denuncia|abogado|defensa\s+del\s+consumidor|p[eé]simo|horrible|nunca\s+m[aá]s|no\s+recomiendo|me\s+mintieron|queja|asco|verg[uü]enza|ladrones|chanta|pelotudo|idiota|forro|mierda|estafaron)/i;

// (BANDEJA-AL-TIEMPO) La oferta comercial: alguien que le VENDE
// un servicio AL negocio. No alcanza con nombrar el servicio —
// un cliente puede preguntar por él («¿hacen publicidad para
// eventos?» es un cliente) —: hace falta el marco de venta en
// primera persona, o la propuesta ofrecida, o el diagnóstico de
// necesidad («¿necesitás difusión?»). Determinístico, como todo
// clasificar(). La queja y la plata se chequean ANTES (en
// clasificar): un cliente enojado que nombra un servicio sigue
// siendo 'importante', con su borrador y arriba de la lista.
const OFERTA_VENTA_RE = /(ofrezco|ofrecemos|ofreciendo|ofrecerte|te\s+ofrezco|vendo|vendemos|venta\s+de)/i;
const OFERTA_SERVICIO_RE = /(publicidad|difusi[oó]n|seguidores|followers|marketing|community\s+manager|dise[ñn]o\s+(web|gr[aá]fico|de\s+logo)|hacer\s+crecer\s+(tu|su|la)\s+(cuenta|instagram|p[aá]gina|perfil))/i;
const OFERTA_PROPUESTA_RE = /((escuchar|conocer|recibir|pasarte|presentar(te)?)\s+(nuestra|mi|una|la)\s+propuesta|propuesta\s+(comercial|de\s+publicidad|para\s+(tu|su)\s+(negocio|marca|cuenta))|te\s+gustar[ií]a\s+escuchar|necesit[aá]s\s+(difusi[oó]n|publicidad|seguidores|clientes|marketing)|busc[aá]s\s+(difusi[oó]n|publicidad|seguidores|clientes))/i;
function esOfertaComercial(text) {
  const t = String(text || '');
  if (OFERTA_PROPUESTA_RE.test(t)) return true;
  return OFERTA_VENTA_RE.test(t) && OFERTA_SERVICIO_RE.test(t);
}

function clasificar(text) {
  const t = String(text || '');
  if (SPAM_RE.test(t)) return 'spam';
  if (PLATA_RE.test(t) || SENSIBLE_RE.test(t)) return 'importante';
  if (esOfertaComercial(t)) return 'oferta';
  return 'normal';
}

// ---------------------------------------------------------------------------
// Errores de Meta: permiso vs. conexión
// ---------------------------------------------------------------------------
function esErrorPermiso(msg) {
  const m = String(msg || '');
  if (/\(#200\)|\(#10\)|permission|manage_messages|manage_comments|no tiene permiso|not authorized/i.test(m)) return true;
  return false;
}
function esErrorToken(msg) {
  return /\(#190\)|session has expired|access token/i.test(String(msg || ''));
}

// ---------------------------------------------------------------------------
// (BANDEJA-VERDAD) Enviabilidad y errores con nombre propio.
// Ningún error crudo de Meta se guarda en note ni llega a la pantalla:
// mapearErrorEnvio es la ÚNICA puerta de salida de un e.message.
// ---------------------------------------------------------------------------
const VENTANA_DM_MS = 24 * 3600 * 1000;
const NOTA_VENTANA = 'Este mensaje llegó hace más de 24 horas: Instagram ya no deja responderlo por acá';
const NOTA_PERMISO = 'Falta el permiso de Instagram para enviar: quedó guardada, no salió.';
const NOTA_ENVIO_GENERICA = 'Instagram no lo dejó salir';

function esErrorVentana(msg) {
  return /allowed window|outside.{0,30}window|24[ -]?hour/i.test(String(msg || ''));
}

function mapearErrorEnvio(msg) {
  const m = String(msg || '');
  if (esErrorVentana(m)) return NOTA_VENTANA;
  if (esErrorPermiso(m)) return NOTA_PERMISO;
  return NOTA_ENVIO_GENERICA;
}

// Acepta el ISO de la Graph API y el 'YYYY-MM-DD HH:MM:SS' (UTC) de
// datetime('now'). Sin fecha parseable → 0 (no se puede probar viejo).
function parseFechaMs(s) {
  const t = String(s || '').trim();
  if (!t) return 0;
  let ms = Date.parse(t);
  if (isNaN(ms)) ms = Date.parse(t.replace(' ', 'T') + 'Z');
  return isNaN(ms) ? 0 : ms;
}

// El instante desde el que corre la ventana: el último mensaje
// entrante guardado; en filas viejas sin ese dato, la creación del
// ítem (la ingesta corre cerca del mensaje: es la mejor aproximación
// que existe y jamás bloquea algo que no se puede probar viejo).
function refEntranteMs(item) {
  return parseFechaMs(item && item.last_in_at) || parseFechaMs(item && item.created_at);
}

function dmFueraDeVentana(item, nowMs) {
  if (!item || item.source !== 'dm') return false;
  const ref = refEntranteMs(item);
  if (!ref) return false;
  return (Number(nowMs) || Date.now()) - ref > VENTANA_DM_MS;
}

// Causa terminal de un ítem: la que ningún reintento puede curar.
// 'ventana' — el DM quedó fuera de las 24 h (por su reloj o porque
// Meta ya lo rechazó con ese error, guardado crudo o ya mapeado).
// 'permiso' — Meta cortó por permiso (ídem, en cualquiera de sus
// formas guardadas). Todo lo demás es reintentable.
function causaTerminal(item, nowMs) {
  if (!item) return null;
  if (dmFueraDeVentana(item, nowMs)) return 'ventana';
  if (item.estado === 'error') {
    const note = String(item.note || '');
    if (item.source === 'dm' && (esErrorVentana(note) || note === NOTA_VENTANA)) return 'ventana';
    if (esErrorPermiso(note) || note === NOTA_PERMISO || /permiso/i.test(note)) return 'permiso';
  }
  return null;
}

function motivoBloqueo(item, nowMs) {
  const c = causaTerminal(item, nowMs);
  if (c === 'ventana') return NOTA_VENTANA;
  if (c === 'permiso') return NOTA_PERMISO;
  return '';
}

// ---------------------------------------------------------------------------
// (BANDEJA-AL-TIEMPO) Frescura a la detección: la regla NO
// RESUCITAR. Solo se prepara borrador para lo detectado recién
// llegado; lo que ya llevaba más de FRESCURA_BORRADOR_MS en
// Instagram cuando Posty lo ve por primera vez queda fuera de la
// cola de borradores (ver el encabezado del archivo). Sin fecha
// parseable no se puede probar viejo: no frena (la misma doctrina
// que refEntranteMs — jamás se bloquea lo que no se puede probar).
// ---------------------------------------------------------------------------
const FRESCURA_BORRADOR_MS = 60 * 60 * 1000;
const NOTA_SIN_BORRADOR_VIEJO = 'Llegó antes de que Posty pudiera leerlo: si ya lo viste y decidiste no responder, queda así, sin respuesta preparada.';
const NOTA_OFERTA_DM = 'Oferta comercial: te quieren vender un servicio, no es un cliente. Sin respuesta preparada — sugerido descartar.';
const NOTA_OFERTA_COMENTARIO = 'Oferta comercial: oculto, no se responde.';
// (LOTE BANDEJA-AUTOR) Marcador honesto de autor no resoluble: el
// borde de comentarios no siempre entrega la identidad (ver el
// comentario de fetchComments) y un comentario real JAMÁS se pierde
// por eso — el ítem nace con este autor visible en vez de morir en
// silencio en el poll.
const AUTOR_DESCONOCIDO = 'sin-usuario';
// (LOTE BANDEJA-OFERTA-COBERTURA) Salida DEGRADADA del redactor:
// suggestReplyDetailed sale con la frase de compromiso del fallback
// cuando no hay clave (sin_api_key), cuando OpenAI corta (openai_*),
// cuando el modelo devuelve vacío (respuesta_vacia) o ante un error
// — y prepararBorrador la guardaba como borrador pensado,
// indistinguible de uno real (ítems 28 y 30 de la casa, 3/12). El
// ítem degradado nace SIN borrador con esta marca en sin_borrador
// (la misma columna honesta de 'viejo': fuera de la cola accionable
// y del envío) y su nota con la razón exacta; se RE-PREPARA cuando
// entra un mensaje nuevo, como cualquier ítem sin borrador real.
const SIN_BORRADOR_DEGRADADO = 'degradado';
function esRazonDegradada(reason) {
  const r = String(reason || '');
  return r === 'sin_api_key' || r === 'respuesta_vacia' || r === 'error' || /^openai_\d+$/.test(r);
}
function notaBorradorDegradado(reason) {
  return 'Sin borrador: el redactor no pudo prepararlo en esta pasada (' + String(reason || 'error') + ') y su frase de espera no se guardó como respuesta. Se re-prepara solo cuando entre un mensaje nuevo.';
}

function esTardioParaBorrador(tsMs, nowMs) {
  const t = Number(tsMs) || 0;
  if (!t) return false;
  return (Number(nowMs) || Date.now()) - t > FRESCURA_BORRADOR_MS;
}

// La fórmula retirada, para purgar el stock guardado. Vive en
// generator.js (REPLY_FORMULA_RE, la misma del candado de generación
// de v1236): se resuelve por deps o por require perezoso para no
// crear un segundo patrón que pueda derivar.
function formulaReDe(deps) {
  if (deps && deps.formulaRe && typeof deps.formulaRe.test === 'function') return deps.formulaRe;
  try { return require('./generator').REPLY_FORMULA_RE || null; } catch (e) { return null; }
}

// ---------------------------------------------------------------------------
// Fetchers por defecto contra la Graph API (inyectables en tests)
// ---------------------------------------------------------------------------
async function igReq(path, accessToken, opts) {
  const o = opts || {};
  const url = `${IG_HOST}/${API_VERSION}${path}`;
  const init = { signal: AbortSignal.timeout(IG_TIMEOUT_MS), method: o.method || 'GET', headers: {} };
  if (o.method === 'POST') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify({ ...(o.body || {}), access_token: accessToken });
  } else {
    const qs = new URLSearchParams(o.params || {});
    qs.set('access_token', accessToken);
    const res = await fetch(`${url}?${qs}`, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error((data.error && data.error.message) || ('ig_' + res.status));
    return data;
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error((data.error && data.error.message) || ('ig_' + res.status));
  return data;
}

const defaultFetchers = {
  async fetchMedia(creds) {
    const d = await igReq(`/${creds.igUserId}/media`, creds.accessToken, {
      params: { fields: 'id,caption,media_url,thumbnail_url,timestamp', limit: String(MAX_POSTS_SCAN) },
    });
    return (d.data || []).map(m => ({
      id: String(m.id), caption: String(m.caption || ''),
      thumb: String(m.thumbnail_url || m.media_url || ''), timestamp: String(m.timestamp || ''),
    }));
  },
  async fetchComments(creds, mediaId) {
    // (LOTE BANDEJA-COMENTARIOS) La lectura va con el set de campos
    // PLANO que usan los otros dos lectores de comentarios de
    // producción (ig-comments.js e insights.js): la expansión
    // replies{...} sobre el borde /{media}/comments era la única
    // diferencia contra esas lecturas, y su error se tragaba en
    // silencio en pollBandeja (catch sin registro): la ingesta quedó
    // en cero durante meses sin una sola señal, con los datos locales
    // sanos (ig_media_id reales) y el resto de los bordes del mismo
    // token funcionando (conversaciones, insights del mismo media).
    // Las respuestas de cada comentario se leen por su propio borde
    // (/{comment}/replies — el mismo que el envío usa al responder) y
    // su falla es best-effort: el comentario entra igual, sin hilo.
    // (LOTE BANDEJA-AUTOR) El set suma from{id,username}: el
    // diagnóstico v1513 probó en producción que el borde puede
    // devolver el comentario con SOLO id, text y timestamp — sin el
    // campo username suelto — y la identidad del autor vive en el
    // objeto from cuando se lo pide. El mapeo resuelve username =
    // username suelto o, en su defecto, from.username; si ninguno
    // viene, queda '' y el poll lo trata con su marcador honesto
    // (AUTOR_DESCONOCIDO): el comentario entra igual.
    const autorDe = (n) => String((n && n.username) || (n && n.from && n.from.username) || '');
    const d = await igReq(`/${mediaId}/comments`, creds.accessToken, {
      params: { fields: 'id,text,username,from{id,username},timestamp', limit: String(MAX_COMMENTS) },
    });
    const rows = (d.data || []).map(c => ({
      id: String(c.id), text: String(c.text || ''), username: autorDe(c), timestamp: String(c.timestamp || ''),
      replies: [],
    }));
    for (const c of rows) {
      if (!c.id) continue;
      try {
        const rd = await igReq(`/${c.id}/replies`, creds.accessToken, {
          params: { fields: 'id,text,username,from{id,username},timestamp', limit: String(MAX_COMMENTS) },
        });
        c.replies = (rd.data || []).map(r => ({
          id: String(r.id), text: String(r.text || ''), username: autorDe(r), timestamp: String(r.timestamp || ''),
        }));
      } catch (e) { /* best-effort: sin hilo, el comentario igual entra */ }
    }
    return rows;
  },
  async fetchConversations(creds) {
    const d = await igReq(`/${creds.igUserId}/conversations`, creds.accessToken, {
      params: { platform: 'instagram', fields: 'id,participants{id,username},messages.limit(25){id,message,from{id,username},created_time}' },
    });
    return (d.data || []).map(cv => ({
      id: String(cv.id),
      participants: ((cv.participants && cv.participants.data) || []).map(p => ({ id: String(p.id), username: String(p.username || '') })),
      messages: ((cv.messages && cv.messages.data) || []).map(m => ({
        id: String(m.id), text: String(m.message || ''),
        fromId: String((m.from && m.from.id) || ''), fromUsername: String((m.from && m.from.username) || ''),
        created_time: String(m.created_time || ''),
      })),
    }));
  },
  async sendCommentReply(creds, commentId, text) {
    const d = await igReq(`/${commentId}/replies`, creds.accessToken, { method: 'POST', body: { message: String(text).slice(0, 1000) } });
    return { id: String(d.id || '') };
  },
  async sendDm(creds, recipientId, text) {
    const d = await igReq(`/${creds.igUserId}/messages`, creds.accessToken, {
      method: 'POST', body: { recipient: { id: String(recipientId) }, message: { text: String(text).slice(0, 1000) } },
    });
    return { id: String(d.id || '') };
  },
  async hideComment(creds, commentId) {
    await igReq(`/${commentId}`, creds.accessToken, { method: 'POST', body: { hide: true } });
    return { ok: true };
  },
};

// ---------------------------------------------------------------------------
// (LOTE BANDEJA-COMPLETA) Los medios CONOCIDOS de la cuenta, desde la
// tabla local de posteos: los que Posty mismo publicó (ig_media_id
// reales, recientes primero — la misma disciplina de la grilla de la
// app: publicados, no story, no demo, no archivados en IG). La ingesta
// de comentarios ya no depende de que el borde /media de Instagram
// Login los devuelva: ese borde puede volver 200 con data: [] con la
// cuenta sana (el mismo borde vacío que v1508 curó en el selector de
// impulsos) y la bandeja quedaba ciega a TODOS los comentarios — el
// usuario 12 acumuló 27 tandas de DM y CERO de posteo en meses, con los
// comentarios visibles por la API. Defensivo total: cualquier error
// (tabla/columnas) devuelve [] y la ingesta sigue con lo del borde.
// ---------------------------------------------------------------------------
function mediosLocales(db, uid, limite) {
  try {
    const rows = db.prepare(`SELECT ig_media_id, caption, ig_cover_src, cover_path, published_at FROM posts
      WHERE user_id = ? AND status = 'published' AND ig_media_id IS NOT NULL AND ig_media_id != ''
        AND ig_media_id NOT LIKE 'demo_%' AND (media_type IS NULL OR media_type != 'story')
        AND (ig_state IS NULL OR ig_state <> 'archived_ext')
      ORDER BY published_at DESC LIMIT ?`).all(uid, Math.max(1, Number(limite) || MAX_POSTS_SCAN));
    return rows.map(r => ({
      id: String(r.ig_media_id), caption: String(r.caption || ''),
      thumb: String(r.ig_cover_src || r.cover_path || ''), timestamp: String(r.published_at || ''),
    }));
  } catch (e) { return []; }
}

// Unión borde + locales por id de medio: el borde manda en caption y
// portada cuando los trae (son los vigentes de IG); el local garantiza
// que el medio EXISTE para la ingesta aunque el borde vuelva vacío.
// La deduplicación de ítems no cambia: sigue por (source, thread_key).
function unirMedios(delBorde, locales) {
  const porId = new Map();
  for (const m of (locales || [])) if (m && m.id && !porId.has(m.id)) porId.set(m.id, m);
  for (const m of (delBorde || [])) {
    if (!m || !m.id) continue;
    const prev = porId.get(m.id);
    if (!prev) { porId.set(m.id, m); continue; }
    porId.set(m.id, { ...prev, caption: m.caption || prev.caption, thumb: m.thumb || prev.thumb, timestamp: m.timestamp || prev.timestamp });
  }
  return [...porId.values()];
}

// ---------------------------------------------------------------------------
// Helpers de tanda / ítem
// ---------------------------------------------------------------------------
function getOrCreateTanda(db, uid, t) {
  const ins = db.prepare(`INSERT OR IGNORE INTO bandeja_tandas (user_id, group_key, kind, post_ig_id, post_caption, post_thumb, etiqueta)
    VALUES (?,?,?,?,?,?,?)`).run(uid, t.groupKey, t.kind || 'post', t.postIgId || '', String(t.postCaption || '').slice(0, 300), t.postThumb || '', t.etiqueta || '');
  const row = db.prepare('SELECT * FROM bandeja_tandas WHERE user_id = ? AND group_key = ?').get(uid, t.groupKey);
  if (t.postCaption && row.post_caption !== String(t.postCaption).slice(0, 300)) {
    db.prepare('UPDATE bandeja_tandas SET post_caption = ? WHERE id = ?').run(String(t.postCaption).slice(0, 300), row.id);
  }
  // (MEDIDA-TANDA) Una tanda que NACE puede abrir con la pregunta de
  // la semana de ese negocio (el dato que más faltó). Las que ya
  // existían no se tocan: la pregunta es de la tanda siguiente.
  if (Number(ins.changes) > 0) {
    try { asegurarPreguntaTanda(db, row); } catch (e) {}
  }
  return row;
}

function touchTanda(db, tandaId) {
  db.prepare(`UPDATE bandeja_tandas SET updated_at = datetime('now') WHERE id = ?`).run(tandaId);
}

// Arma el borrador con el redactor CON FUNDAMENTO (suggestReplyDetailed
// vía deps.suggestFn). Devuelve { draft, faltaDato, sinBorrador, note }
// — sin inventar jamás. sinBorrador/note solo se llenan en la salida
// degradada (LOTE BANDEJA-OFERTA-COBERTURA, más abajo).
async function prepararBorrador(deps, uid, args) {
  const fn = deps.suggestFn ? deps.suggestFn(uid) : null;
  const apiKey = deps.apiKeyOf ? deps.apiKeyOf(uid) : '';
  if (!fn) return { draft: '', faltaDato: 'fundamento', sinBorrador: '', note: '' };
  // (BANDEJA-VOZ) El caption del posteo comentado viaja al redactor como
  // ancla: estaba guardado en la tanda y nunca llegaba al prompt.
  const r = await fn({ business: args.business, category: args.category, tone: args.tone, username: args.username, commentText: args.text, postCaption: args.postCaption || '' }, apiKey);
  const o = (r && typeof r === 'object') ? r : { reply: String(r || ''), needsHuman: false, reason: '' };
  if (o.needsHuman) {
    const reason = String(o.reason || '');
    // (LOTE BANDEJA-COMPLETA) El hueco 'oferta' viaja en la COLA del
    // reason (dato_no_esta_en_el_fundamento:…,oferta): se juzga sobre la
    // cola porque el prefijo mismo dice «fundamento» y tapaba la señal.
    const cola = reason.split(':').pop() || '';
    let falta = 'dato';
    if (/(^|,)oferta(,|$)/.test(cola)) falta = 'oferta';
    else if (/precio/.test(reason)) falta = 'precio';
    else if (/horario/.test(reason)) falta = 'horario';
    else if (/fundamento/.test(reason)) falta = 'fundamento';
    return { draft: '', faltaDato: falta, sinBorrador: '', note: '' };
  }
  // (LOTE BANDEJA-OFERTA-COBERTURA) La razón degradada ya NO se
  // descarta: la frase de compromiso del fallback no se guarda como
  // borrador — el ítem queda sin borrador, marcado 'degradado' con
  // su nota y la razón exacta, listo para re-prepararse cuando
  // entre un mensaje nuevo (los llamadores pisan la marca con el
  // resultado de la re-preparación).
  if (esRazonDegradada(o.reason)) {
    return { draft: '', faltaDato: '', sinBorrador: SIN_BORRADOR_DEGRADADO, note: notaBorradorDegradado(o.reason) };
  }
  return { draft: String(o.reply || '').slice(0, 300), faltaDato: '', sinBorrador: '', note: '' };
}

// (LOTE BANDEJA-OFERTA-COBERTURA) El destino de la marca sin_borrador
// en una RE-PREPARACIÓN: el resultado nuevo manda — si la
// re-preparación sale degradada, la marca y su nota quedan; si sale
// un borrador real o un falta-dato, una marca 'degradado' anterior
// se limpia con su nota (el ítem volvió a la cola normal y se
// re-preparó, como pide la regla: la degradación transitoria no es
// una condena). Cualquier otra marca ('viejo', la de NO RESUCITAR)
// NO se toca: es otra historia y su nota tampoco.
function marcaTrasRepreparar(existing, prep) {
  if (prep.sinBorrador) return { sinBorrador: prep.sinBorrador, note: prep.note || '' };
  if (existing && existing.sin_borrador === SIN_BORRADOR_DEGRADADO) return { sinBorrador: '', note: '' };
  return { sinBorrador: (existing && existing.sin_borrador) || '', note: (existing && existing.note) || '' };
}

// ---------------------------------------------------------------------------
// (MEDIDA-TANDA) Registro de falta-dato y medida por negocio.
// ---------------------------------------------------------------------------
// Anota el hecho «este ítem cayó en falta de ESTE dato» — una sola
// vez por ítem y dato (índice único), con la fecha de la primera
// caída. Se llama desde cada punto donde un ítem QUEDA con
// falta_dato puesto (ingesta, re-preparación y purga). Sin dato o
// sin ítem, no anota. Nunca lanza: medir no puede romper la bandeja.
function registrarFaltaDato(db, item) {
  const dato = String((item && item.falta_dato) || '').trim();
  if (!dato || !item || !item.id) return;
  try {
    db.prepare(`INSERT OR IGNORE INTO bandeja_falta_dato_log (user_id, tanda_id, item_id, dato) VALUES (?,?,?,?)`)
      .run(item.user_id, item.tanda_id, item.id, dato);
  } catch (e) {}
}

// La medida de un conjunto (una tanda o un negocio entero): los tres
// números de resolución + las faltas (ítems únicos y por dato).
// whereSql trae UN solo placeholder posicional ('tanda_id = ?' o
// 'user_id = ?') y vale para bandeja_items y para el log.
function medidaDesde(db, whereSql, arg) {
  const out = { tal_cual: 0, editados: 0, descartados: 0, falta_dato: { items: 0, por_dato: {}, dato_top: '' } };
  try {
    const rows = db.prepare(`SELECT resolucion, COUNT(*) AS n FROM bandeja_items WHERE ${whereSql} AND resolucion != '' GROUP BY resolucion`).all(arg);
    for (const r of rows) {
      if (r.resolucion === 'tal_cual') out.tal_cual = Number(r.n || 0);
      else if (r.resolucion === 'editado') out.editados = Number(r.n || 0);
      else if (r.resolucion === 'descartado') out.descartados = Number(r.n || 0);
    }
  } catch (e) {}
  try {
    const porDato = db.prepare(`SELECT dato, COUNT(DISTINCT item_id) AS items FROM bandeja_falta_dato_log WHERE ${whereSql} GROUP BY dato ORDER BY items DESC, dato ASC`).all(arg);
    for (const r of porDato) out.falta_dato.por_dato[r.dato] = Number(r.items || 0);
    if (porDato.length) out.falta_dato.dato_top = porDato[0].dato;
    const tot = db.prepare(`SELECT COUNT(DISTINCT item_id) AS n FROM bandeja_falta_dato_log WHERE ${whereSql}`).get(arg);
    out.falta_dato.items = Number((tot && tot.n) || 0);
  } catch (e) {}
  return out;
}

function medidaTanda(db, tandaId) { return medidaDesde(db, 'tanda_id = ?', tandaId); }
function medidaUsuario(db, uid) { return medidaDesde(db, 'user_id = ?', uid); }

// El dato que más faltó en el negocio en los últimos `dias` días:
// ítems únicos por dato; desempate por la caída más reciente y por
// nombre (determinístico). Excluye la tanda dada (la que va a abrir
// con la pregunta: sus propias faltas son de la semana que viene).
function datoTopFalta(db, uid, excluirTandaId, dias) {
  const d = Math.max(1, Math.min(30, Number(dias) || 7));
  try {
    const rows = db.prepare(`SELECT dato, COUNT(DISTINCT item_id) AS items, MAX(created_at) AS ultimo
      FROM bandeja_falta_dato_log
      WHERE user_id = ? AND tanda_id != ? AND created_at >= datetime('now', '-${d} days')
      GROUP BY dato ORDER BY items DESC, ultimo DESC, dato ASC`).all(uid, excluirTandaId || 0);
    return rows.length ? { dato: rows[0].dato, items: Number(rows[0].items || 0) } : null;
  } catch (e) { return null; }
}

// La pregunta de la semana, por dato. UNA sola pregunta, en español
// (la superficie del cliente la espeja en inglés por el mismo dato).
const PREGUNTAS_DATO = {
  precio: 'Para no frenar la próxima respuesta: ¿cuál es el precio que querés que usemos cuando alguien pregunta cuánto sale?',
  horario: 'Para no frenar la próxima respuesta: ¿cuáles son los horarios del negocio?',
  fundamento: 'Para no frenar la próxima respuesta: ¿qué más tenemos que saber del negocio para responder bien sin preguntarte?',
  dato: 'Para no frenar la próxima respuesta: ¿nos completás el dato que más nos faltó esta semana?',
};
function preguntaParaDato(dato) { return PREGUNTAS_DATO[dato] || PREGUNTAS_DATO.dato; }

// Asigna a ESTA tanda la pregunta de la semana de su negocio, si
// corresponde: la tanda todavía no tiene pregunta, el negocio no
// recibió otra en los últimos 7 días (una por semana) y hay un dato
// que faltó de verdad (sin faltas, no hay pregunta). Devuelve el
// dato asignado o ''.
function asegurarPreguntaTanda(db, tanda) {
  if (!tanda || !tanda.id || tanda.pregunta_dato) return '';
  try {
    const reciente = db.prepare(`SELECT id FROM bandeja_tandas WHERE user_id = ? AND id != ? AND pregunta_at != '' AND pregunta_at >= datetime('now', '-7 days') LIMIT 1`).get(tanda.user_id, tanda.id);
    if (reciente) return '';
    const top = datoTopFalta(db, tanda.user_id, tanda.id, 7);
    if (!top || !top.dato) return '';
    db.prepare(`UPDATE bandeja_tandas SET pregunta_dato = ?, pregunta_at = datetime('now') WHERE id = ?`).run(top.dato, tanda.id);
    tanda.pregunta_dato = top.dato;
    return top.dato;
  } catch (e) { return ''; }
}

// ¿La tanda tiene que avisar? Un solo aviso por tanda: cuando aparece su
// primer ítem pendiente y notified_at sigue vacío.
function quizasAvisar(db, deps, uid, tanda) {
  if (tanda.notified_at) return;
  // (BANDEJA-AL-TIEMPO) El aviso «respuestas listas» cuenta solo
  // la cola de borradores: lo que entró sin borrador por viejo no
  // dispara ni engorda el aviso.
  const n = db.prepare(`SELECT COUNT(*) AS n FROM bandeja_items WHERE tanda_id = ? AND estado = 'pendiente' AND sin_borrador = ''`).get(tanda.id).n;
  if (!n) return;
  db.prepare(`UPDATE bandeja_tandas SET notified_at = datetime('now') WHERE id = ?`).run(tanda.id);
  tanda.notified_at = 'now';
  if (deps.notify) {
    try { deps.notify(uid, { tandaId: tanda.id, n, kind: tanda.kind }); } catch (e) {}
  }
}

// ---------------------------------------------------------------------------
// (LOTE BANDEJA-PROPIA · 25/11) ¿El mensaje lo mandó el propio negocio?
// La doble llave: por id O por username. El id guardado al conectar sale
// del flujo de Instagram Login (graph.instagram.com, el user_id de /me)
// y NO siempre es el mismo número que el from.id que devuelve la lectura
// de conversaciones — comparar solo por id dejó pasar los mensajes
// salientes del dueño como si fueran entrantes y la bandeja le preparó
// respuestas a él mismo (los 25 pendientes de la cuenta de la casa eran
// todos suyos). El username coincide en ambos mundos: es la vara que los
// comentarios ya usaban. Todo juicio de «propio» en DMs pasa por acá.
// ---------------------------------------------------------------------------
function esMensajePropio(msg, creds, bizHandle) {
  if (!msg) return false;
  if (creds && creds.igUserId && String(msg.fromId || '') === String(creds.igUserId)) return true;
  if (bizHandle && String(msg.fromUsername || '').toLowerCase() === bizHandle) return true;
  return false;
}
function esParticipantePropio(p, creds, bizHandle) {
  if (!p) return false;
  if (creds && creds.igUserId && String(p.id || '') === String(creds.igUserId)) return true;
  if (bizHandle && String(p.username || '').toLowerCase() === bizHandle) return true;
  return false;
}

// ---------------------------------------------------------------------------
// pollBandeja(db, deps, opts) — la ingesta silenciosa.
// deps: { credsOf(uid), suggestFn(uid), apiKeyOf(uid), planFilter(uid),
//         notify(uid, info), fetchers }
// opts: { onlyUser } — si está, procesa solo ese usuario.
// Nunca lanza por usuario: uno fallido no rompe el resto.
// ---------------------------------------------------------------------------
async function pollBandeja(db, deps, opts) {
  const d = deps || {};
  const F = d.fetchers || defaultFetchers;
  const out = { users: 0, nuevos: 0, repreparados: 0, yaRespondidos: 0, spam: 0, oferta: 0, sinBorrador: 0, errors: [] };
  let users = [];
  try {
    if (opts && opts.onlyUser) {
      const u = db.prepare('SELECT id FROM users WHERE id = ?').get(opts.onlyUser);
      users = u ? [u] : [];
    } else {
      users = db.prepare(`SELECT u.id FROM users u JOIN settings s ON s.user_id = u.id
        WHERE s.ig_user_id IS NOT NULL AND s.ig_user_id != '' AND s.ig_access_token IS NOT NULL AND s.ig_access_token != ''
        LIMIT 25`).all();
    }
  } catch (e) { out.errors.push('users: ' + e.message); return out; }

  for (const u of users) {
    const uid = u.id;
    try {
      if (d.planFilter && !(opts && opts.onlyUser)) {
        let allowed = false;
        try { allowed = !!d.planFilter(uid); } catch (e) { allowed = false; }
        if (!allowed) continue;
      }
      const creds = d.credsOf ? d.credsOf(uid) : null;
      if (!creds || !creds.igUserId || !creds.accessToken) continue;
      out.users++;
      const prof = db.prepare('SELECT business_name, category, tone, ig_username FROM profiles WHERE user_id = ?').get(uid) || {};
      const bizHandle = String(creds.igUsername || prof.ig_username || '').toLowerCase().replace(/^@/, '');
      const argsBase = { business: prof.business_name || '', category: prof.category || '', tone: prof.tone || '' };
      const since = Date.now() - SINCE_MS;
      const ahoraMs = Date.now();
      const tandasTocadas = new Set();

      // ---- Comentarios (por posteo) ----
      let media = [];
      try { media = await F.fetchMedia(creds); } catch (e) { out.errors.push(`uid ${uid} media: ${e.message}`); media = []; }
      // (LOTE BANDEJA-COMPLETA) La lista se completa con los medios
      // conocidos de la tabla local (doctrina fail-open de v1508): si el
      // borde volvió vacío, la ingesta igual recorre los posteos
      // publicados de la cuenta y lee sus comentarios.
      media = unirMedios(media, mediosLocales(db, uid, MAX_POSTS_SCAN));
      for (const m of media) {
        let comments = [];
        try { comments = await F.fetchComments(creds, m.id); } catch (e) {
          // (LOTE BANDEJA-COMENTARIOS) El error de lectura de
          // comentarios NUNCA más se traga en silencio: queda en el
          // resultado del poll con el mensaje de Meta (tope por
          // corrida para no inundar), así la causa se LEE en el
          // repoll en vez de inferirse tras meses de cero invisible.
          if (out.errors.length < 10) out.errors.push(`uid ${uid} comments ${m.id}: ${e.message}`);
          continue;
        }
        const tanda = getOrCreateTanda(db, uid, { groupKey: m.id, kind: 'post', postIgId: m.id, postCaption: m.caption, postThumb: m.thumb });
        for (const c of comments) {
          if (!c.text) continue;
          // (LOTE BANDEJA-AUTOR) Hasta v1513 esta línea era
          // `if (!c.text || !c.username) continue;` y era LA muerte
          // del ítem: el diagnóstico v1513 probó en producción que
          // el borde devuelve comentarios SIN campo username (solo
          // id, text, timestamp), el fetcher los mapeaba con
          // username:'' y este guard los descartaba EN SILENCIO —
          // sin ítem, sin contador, sin error — aunque el fetch, la
          // tanda y los datos estaban sanos. Un comentario real de
          // un cliente jamás se pierde por un campo faltante: sin
          // username resoluble, el ítem nace con el marcador honesto
          // AUTOR_DESCONOCIDO. El anti-spam no se toca: clasificar()
          // mira SOLO el texto, nunca el username, así que «sin
          // username» no abre ninguna puerta — el spam sin autor
          // sigue cayendo en spam por su texto, como siempre.
          const autorVisible = String(c.username || '').trim() || AUTOR_DESCONOCIDO;
          if (c.timestamp && new Date(c.timestamp).getTime() < since) continue;
          if (bizHandle && c.username.toLowerCase() === bizHandle) continue; // comentario del propio negocio
          const hilo = [c, ...(c.replies || [])];
          const negocioRespondio = bizHandle && hilo.some(r => String(r.username || '').toLowerCase() === bizHandle);
          const entrantes = hilo.filter(r => !bizHandle || String(r.username || '').toLowerCase() !== bizHandle);
          if (!entrantes.length) continue;
          const ultimo = entrantes[entrantes.length - 1];
          const existing = db.prepare(`SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'comment' AND thread_key = ?`).get(uid, c.id);

          // FRENO (1) al ingresar: el negocio ya respondió desde IG.
          if (negocioRespondio) {
            if (existing && ['pendiente', 'sin_permiso', 'error'].includes(existing.estado)) {
              db.prepare(`UPDATE bandeja_items SET estado = 'ya_respondido', decided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(existing.id);
              out.yaRespondidos++; tandasTocadas.add(tanda.id);
            } else if (!existing) {
              db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, text, draft, clase, estado, decided_at, last_in_at)
                VALUES (?,?, 'comment', ?, ?, ?, ?, ?, '', 'normal', 'ya_respondido', datetime('now'), ?)`)
                .run(tanda.id, uid, c.id, c.id, ultimo.id, autorVisible, String(ultimo.text).slice(0, 500), String(ultimo.timestamp || c.timestamp || ''));
              out.yaRespondidos++; tandasTocadas.add(tanda.id);
            }
            continue;
          }

          if (existing) {
            // (BANDEJA-AL-TIEMPO) Si lo nuevo del hilo también llegó
            // hace rato, no se re-prepara nada: la regla NO
            // RESUCITAR vale igual para la re-preparación.
            if (ultimo.id !== existing.last_msg_id && esTardioParaBorrador(parseFechaMs(ultimo.timestamp || c.timestamp), ahoraMs)) {
              continue;
            }
            // FRENO (3): escribió de nuevo en el hilo → re-preparar.
            if (['pendiente', 'sin_permiso', 'error'].includes(existing.estado) && ultimo.id !== existing.last_msg_id) {
              const contexto = entrantes.map(r => `@${String(r.username || '').trim() || AUTOR_DESCONOCIDO}: ${r.text}`).join('\n').slice(0, 600);
              if (existing.edited) {
                db.prepare(`UPDATE bandeja_items SET last_msg_id = ?, text = ?, last_in_at = ?, actualizado = 1, note = 'La persona escribió de nuevo en el hilo: revisá tu respuesta.', updated_at = datetime('now') WHERE id = ?`)
                  .run(ultimo.id, String(ultimo.text).slice(0, 500), String(ultimo.timestamp || c.timestamp || ''), existing.id);
              } else {
                const prep = await prepararBorrador(d, uid, { ...argsBase, username: c.username, text: contexto, postCaption: m.caption || '' });
                const marcaC = marcaTrasRepreparar(existing, prep);
                db.prepare(`UPDATE bandeja_items SET last_msg_id = ?, text = ?, last_in_at = ?, draft = ?, falta_dato = ?, sin_borrador = ?, note = ?, actualizado = 1, estado = 'pendiente', updated_at = datetime('now') WHERE id = ?`)
                  .run(ultimo.id, String(ultimo.text).slice(0, 500), String(ultimo.timestamp || c.timestamp || ''), prep.draft, prep.faltaDato, marcaC.sinBorrador, marcaC.note, existing.id);
                registrarFaltaDato(db, { id: existing.id, user_id: uid, tanda_id: tanda.id, falta_dato: prep.faltaDato });
              }
              out.repreparados++; tandasTocadas.add(tanda.id);
            }
            continue;
          }

          // Hilo nuevo.
          const clase = clasificar(c.text);
          if (clase === 'spam' || clase === 'oferta') {
            // (BANDEJA-AL-TIEMPO) La oferta comercial en comentarios
            // recibe el trato del spam: se oculta y no se responde.
            try { await F.hideComment(creds, c.id); } catch (e) { /* sin permiso de ocultar: queda registrado igual */ }
            db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, text, draft, clase, estado, note, decided_at)
              VALUES (?,?, 'comment', ?, ?, ?, ?, ?, '', ?, 'oculto', ?, datetime('now'))`)
              .run(tanda.id, uid, c.id, c.id, ultimo.id, autorVisible, String(c.text).slice(0, 500), clase, clase === 'oferta' ? NOTA_OFERTA_COMENTARIO : 'Spam: oculto, no se responde.');
            if (clase === 'oferta') out.oferta++; else out.spam++;
            tandasTocadas.add(tanda.id);
            continue;
          }
          // (BANDEJA-AL-TIEMPO) Hilo nuevo pero VIEJO a la detección:
          // entra sin borrador (regla NO RESUCITAR).
          if (esTardioParaBorrador(parseFechaMs(ultimo.timestamp || c.timestamp), ahoraMs)) {
            db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, text, draft, clase, estado, sin_borrador, note, last_in_at)
              VALUES (?,?, 'comment', ?, ?, ?, ?, ?, '', ?, 'pendiente', 'viejo', ?, ?)`)
              .run(tanda.id, uid, c.id, c.id, ultimo.id, autorVisible, String(c.text).slice(0, 500), clase, NOTA_SIN_BORRADOR_VIEJO, String(ultimo.timestamp || c.timestamp || ''));
            out.sinBorrador++; tandasTocadas.add(tanda.id);
            continue;
          }
          const prep = await prepararBorrador(d, uid, { ...argsBase, username: c.username, text: c.text, postCaption: m.caption || '' });
          db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, text, draft, clase, estado, falta_dato, sin_borrador, note, last_in_at)
            VALUES (?,?, 'comment', ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?, ?, ?)`)
            .run(tanda.id, uid, c.id, c.id, ultimo.id, autorVisible, String(c.text).slice(0, 500), prep.draft, clase, prep.faltaDato, prep.sinBorrador || '', prep.note || '', String(ultimo.timestamp || c.timestamp || ''));
          if (prep.faltaDato) {
            const ni = db.prepare(`SELECT id FROM bandeja_items WHERE user_id = ? AND source = 'comment' AND thread_key = ?`).get(uid, c.id);
            if (ni) registrarFaltaDato(db, { id: ni.id, user_id: uid, tanda_id: tanda.id, falta_dato: prep.faltaDato });
          }
          out.nuevos++; tandasTocadas.add(tanda.id);
        }
        if (tandasTocadas.has(tanda.id)) touchTanda(db, tanda.id);
        quizasAvisar(db, d, uid, tanda);
      }

      // ---- DMs (por conversación) ----
      let convs = [];
      try { convs = await F.fetchConversations(creds); } catch (e) { convs = []; /* sin permiso de mensajes: los comentarios ya entraron */ }
      for (const cv of convs) {
        const msgs = cv.messages || [];
        if (!msgs.length) continue;
        const otro = (cv.participants || []).find(p => !esParticipantePropio(p, creds, bizHandle)) || {};
        const last = msgs[0]; // la API devuelve del más nuevo al más viejo
        if (!last || !last.id) continue;
        if (last.created_time && new Date(last.created_time).getTime() < since) continue;
        const tanda = getOrCreateTanda(db, uid, { groupKey: 'dm:' + cv.id, kind: 'dm', etiqueta: otro.username ? '@' + otro.username : 'Mensaje directo' });
        const existing = db.prepare(`SELECT * FROM bandeja_items WHERE user_id = ? AND source = 'dm' AND thread_key = ?`).get(uid, cv.id);
        const negocioMandoUltimo = esMensajePropio(last, creds, bizHandle);

        // FRENO (1) en DMs: si el último mensaje lo mandó el negocio, ya respondió.
        if (negocioMandoUltimo) {
          if (existing && ['pendiente', 'sin_permiso', 'error'].includes(existing.estado)) {
            db.prepare(`UPDATE bandeja_items SET estado = 'ya_respondido', decided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(existing.id);
            out.yaRespondidos++; touchTanda(db, tanda.id);
          }
          continue;
        }
        if (!last.text) continue;
        const username = last.fromUsername || otro.username || '';
        if (existing) {
          // (BANDEJA-AL-TIEMPO) Lo nuevo de la conversación también
          // puede ser viejo a la detección: no se re-prepara.
          if (last.id !== existing.last_msg_id && esTardioParaBorrador(parseFechaMs(last.created_time), ahoraMs)) {
            continue;
          }
          // FRENO (3) en DMs: mensaje nuevo en la conversación.
          if (['pendiente', 'sin_permiso', 'error'].includes(existing.estado) && last.id !== existing.last_msg_id) {
            const contexto = msgs.filter(m => !esMensajePropio(m, creds, bizHandle)).slice(0, 4).reverse().map(m => `@${m.fromUsername || username}: ${m.text}`).join('\n').slice(0, 600);
            if (existing.edited) {
              db.prepare(`UPDATE bandeja_items SET last_msg_id = ?, text = ?, last_in_at = ?, author_id = ?, actualizado = 1, note = 'La persona escribió de nuevo: revisá tu respuesta.', updated_at = datetime('now') WHERE id = ?`)
                .run(last.id, String(last.text).slice(0, 500), String(last.created_time || ''), String(last.fromId || ''), existing.id);
            } else {
              const prep = await prepararBorrador(d, uid, { ...argsBase, username, text: contexto });
              const marcaD = marcaTrasRepreparar(existing, prep);
              db.prepare(`UPDATE bandeja_items SET last_msg_id = ?, text = ?, last_in_at = ?, author_id = ?, draft = ?, falta_dato = ?, sin_borrador = ?, note = ?, actualizado = 1, estado = 'pendiente', updated_at = datetime('now') WHERE id = ?`)
                .run(last.id, String(last.text).slice(0, 500), String(last.created_time || ''), String(last.fromId || ''), prep.draft, prep.faltaDato, marcaD.sinBorrador, marcaD.note, existing.id);
              registrarFaltaDato(db, { id: existing.id, user_id: uid, tanda_id: tanda.id, falta_dato: prep.faltaDato });
            }
            out.repreparados++; touchTanda(db, tanda.id);
          }
          continue;
        }
        // (LOTE BANDEJA-PROPIA) Candado final: un mensaje del propio
        // negocio NUNCA nace como ítem, venga de la rama que venga.
        if (esMensajePropio(last, creds, bizHandle)) continue;
        const clase = clasificar(last.text);
        if (clase === 'spam' || clase === 'oferta') {
          // En DMs el spam no se oculta en silencio (doctrina de la casa):
          // entra sin borrador, marcado, y lo decide el dueño. La oferta
          // comercial recibe el mismo trato, con su nombre propio:
          // te venden un servicio, no es un cliente (BANDEJA-AL-TIEMPO).
          db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, author_id, text, draft, clase, estado, note, last_in_at)
            VALUES (?,?, 'dm', ?, ?, ?, ?, ?, ?, '', ?, 'pendiente', ?, ?)`)
            .run(tanda.id, uid, cv.id, last.id, last.id, username, String(last.fromId || ''), String(last.text).slice(0, 500), clase, clase === 'oferta' ? NOTA_OFERTA_DM : 'Posible spam: sin borrador preparado.', String(last.created_time || ''));
          if (clase === 'oferta') out.oferta++; else out.nuevos++;
          touchTanda(db, tanda.id);
          continue;
        }
        // (BANDEJA-AL-TIEMPO) Conversación nueva pero vieja a la
        // detección: entra SIN borrador y sin aviso (regla NO
        // RESUCITAR) — visible en la bandeja, fuera de la cola.
        if (esTardioParaBorrador(parseFechaMs(last.created_time), ahoraMs)) {
          db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, author_id, text, draft, clase, estado, sin_borrador, note, last_in_at)
            VALUES (?,?, 'dm', ?, ?, ?, ?, ?, ?, '', ?, 'pendiente', 'viejo', ?, ?)`)
            .run(tanda.id, uid, cv.id, last.id, last.id, username, String(last.fromId || ''), String(last.text).slice(0, 500), clase, NOTA_SIN_BORRADOR_VIEJO, String(last.created_time || ''));
          out.sinBorrador++; touchTanda(db, tanda.id);
          continue;
        }
        const prep = await prepararBorrador(d, uid, { ...argsBase, username, text: last.text });
        db.prepare(`INSERT OR IGNORE INTO bandeja_items (tanda_id, user_id, source, thread_key, comment_id, last_msg_id, author_username, author_id, text, draft, clase, estado, falta_dato, sin_borrador, note, last_in_at)
          VALUES (?,?, 'dm', ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?, ?, ?)`)
          .run(tanda.id, uid, cv.id, last.id, last.id, username, String(last.fromId || ''), String(last.text).slice(0, 500), prep.draft, clase, prep.faltaDato, prep.sinBorrador || '', prep.note || '', String(last.created_time || ''));
        if (prep.faltaDato) {
          const ni = db.prepare(`SELECT id FROM bandeja_items WHERE user_id = ? AND source = 'dm' AND thread_key = ?`).get(uid, cv.id);
          if (ni) registrarFaltaDato(db, { id: ni.id, user_id: uid, tanda_id: tanda.id, falta_dato: prep.faltaDato });
        }
        out.nuevos++; touchTanda(db, tanda.id);
        quizasAvisar(db, d, uid, tanda);
      }
    } catch (e) {
      out.errors.push(`uid ${uid}: ${e.message}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// refreshTanda(db, uid, tandaId, deps) — FRENO (1) al abrir la revisión:
// re-lee el hilo en vivo y saca de la tanda lo que el negocio ya
// respondió desde Instagram. Best-effort: si la API falla, la revisión
// se sirve igual con lo guardado.
// ---------------------------------------------------------------------------
async function refreshTanda(db, uid, tandaId, deps) {
  const d = deps || {};
  const F = d.fetchers || defaultFetchers;
  const tanda = db.prepare('SELECT * FROM bandeja_tandas WHERE id = ? AND user_id = ?').get(tandaId, uid);
  if (!tanda) return { ok: false };
  const creds = d.credsOf ? d.credsOf(uid) : null;
  if (!creds) return { ok: false };
  const prof = db.prepare('SELECT ig_username FROM profiles WHERE user_id = ?').get(uid) || {};
  const bizHandle = String(creds.igUsername || prof.ig_username || '').toLowerCase().replace(/^@/, '');
  let flips = 0;
  try {
    if (tanda.kind === 'post') {
      const comments = await F.fetchComments(creds, tanda.post_ig_id);
      const respondidos = new Set();
      for (const c of comments) {
        const hilo = [c, ...(c.replies || [])];
        if (bizHandle && hilo.some(r => String(r.username || '').toLowerCase() === bizHandle)) respondidos.add(c.id);
      }
      const items = db.prepare(`SELECT * FROM bandeja_items WHERE tanda_id = ? AND estado IN ('pendiente','sin_permiso','error')`).all(tandaId);
      for (const it of items) {
        if (respondidos.has(it.thread_key)) {
          db.prepare(`UPDATE bandeja_items SET estado = 'ya_respondido', decided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(it.id);
          flips++;
        }
      }
    } else {
      const convs = await F.fetchConversations(creds);
      const conv = convs.find(cv => 'dm:' + cv.id === tanda.group_key);
      if (conv && conv.messages && conv.messages.length) {
        const last = conv.messages[0];
        if (esMensajePropio(last, creds, bizHandle)) {
          const r = db.prepare(`UPDATE bandeja_items SET estado = 'ya_respondido', decided_at = datetime('now'), updated_at = datetime('now') WHERE tanda_id = ? AND estado IN ('pendiente','sin_permiso','error')`).run(tandaId);
          flips = Number(r.changes || 0);
        }
      }
    }
  } catch (e) { /* best-effort */ }
  if (flips) touchTanda(db, tandaId);
  return { ok: true, flips };
}

// ---------------------------------------------------------------------------
// Lectura para la pantalla
// ---------------------------------------------------------------------------
function tandaConItems(db, tanda) {
  const now = Date.now();
  const items = db.prepare(`SELECT * FROM bandeja_items WHERE tanda_id = ? AND estado != 'oculto'
    ORDER BY (clase = 'importante') DESC,
             (estado IN ('pendiente','sin_permiso','error')) DESC,
             created_at ASC, id ASC`).all(tanda.id);
  // (BANDEJA-VERDAD) Lo que se sirve ya viene con la verdad puesta:
  // cada ítem pendiente lleva su bloqueo (si lo tiene) y su nota
  // visible — un error crudo de Meta guardado antes de este lote se
  // mapea a español ACÁ, en la lectura, y un DM fuera de ventana dice
  // su verdad aunque su nota guardada diga otra cosa.
  for (const it of items) {
    const esPend = ['pendiente', 'sin_permiso', 'error'].includes(it.estado);
    it.bloqueo_motivo = esPend ? motivoBloqueo(it, now) : '';
    it.enviable = esPend && !it.bloqueo_motivo;
    if (esPend && it.bloqueo_motivo === NOTA_VENTANA) {
      it.note = NOTA_VENTANA;
    } else if (it.note && (esErrorVentana(it.note) || esErrorPermiso(it.note))) {
      it.note = mapearErrorEnvio(it.note);
    }
  }
  const pend = items.filter(i => ['pendiente', 'sin_permiso', 'error'].includes(i.estado));
  return {
    ...tanda,
    items,
    // (MEDIDA-TANDA) La medida de ESTA tanda y, si le tocó, la
    // pregunta de la semana (el dato que más faltó en el negocio):
    // la tanda abre pidiéndolo, en el mismo flujo.
    medida: medidaTanda(db, tanda.id),
    pregunta_dato: tanda.pregunta_dato ? { dato: tanda.pregunta_dato, texto: preguntaParaDato(tanda.pregunta_dato) } : null,
    conteo: {
      // para_salir = lo que approveTanda realmente puede enviar:
      // con borrador Y sin bloqueo terminal. Ni uno más.
      para_salir: pend.filter(i => String(i.draft || '').trim() && !i.bloqueo_motivo).length,
      // (CAMPANA-LIMPIABLE) accionables = lo que espera un toque del
      // dueño DE VERDAD: en estado de salida y sin bloqueo terminal
      // (con o sin borrador: el que espera un dato también se actúa,
      // escribiéndolo). Es el número que decide si la tarjeta se
      // pinta bajo «ESPERA TU TOQUE» y el que alimenta la campana.
      // (BANDEJA-AL-TIEMPO) Lo que entró sin borrador por viejo no
      // espera un toque: está fuera de la cola (ver encabezado).
      accionables: pend.filter(i => !i.sin_borrador && !i.bloqueo_motivo).length,
      bloqueadas: pend.filter(i => i.bloqueo_motivo).length,
      esperando_dato: pend.filter(i => !String(i.draft || '').trim() && i.falta_dato).length,
      pendientes: pend.length,
      importantes: pend.filter(i => i.clase === 'importante').length,
      descartadas: items.filter(i => i.estado === 'descartado').length,
      editadas: pend.filter(i => i.edited).length,
      ya_respondidas: items.filter(i => i.estado === 'ya_respondido').length,
      enviadas: items.filter(i => i.estado === 'enviado').length,
    },
  };
}

function getBandeja(db, uid) {
  const tandas = db.prepare('SELECT * FROM bandeja_tandas WHERE user_id = ? ORDER BY updated_at DESC').all(uid)
    .map(t => tandaConItems(db, t))
    .filter(t => t.items.length > 0);
  return { tandas, acciones: countAcciones(db, uid) };
}

// ---------------------------------------------------------------------------
// (BANDEJA-VERDAD) Purga de la fórmula guardada. Barre los borradores
// pendientes cuyo texto matchea REPLY_FORMULA_RE y los regenera con el
// redactor actual (prepararBorrador, con fundamento): si la
// regeneración da texto limpio, el borrador se reemplaza; si da
// vacío/needs-human, el borrador queda '' con su marca de falta-dato.
// Un borrador EDITADO por el dueño es suyo: no se toca. Corre al
// desplegar (scheduler) y como guarda en la lectura (GET /api/bandeja,
// por usuario). Nunca lanza: un ítem fallido no rompe el barrido.
// ---------------------------------------------------------------------------
async function purgarBorradoresFormula(db, deps, opts) {
  const d = deps || {};
  const re = formulaReDe(d);
  const out = { revisados: 0, regenerados: 0, vaciados: 0, sin_patron: 0 };
  if (!re) { out.sin_patron = 1; return out; }
  const onlyUser = opts && opts.onlyUser ? Number(opts.onlyUser) : 0;
  let items = [];
  try {
    items = db.prepare(`SELECT * FROM bandeja_items
      WHERE estado IN ('pendiente','sin_permiso','error') AND edited = 0 AND draft != ''
      ${onlyUser ? 'AND user_id = ?' : ''} ORDER BY id ASC`).all(...(onlyUser ? [onlyUser] : []));
  } catch (e) { return out; }
  for (const it of items) {
    if (!re.test(String(it.draft || ''))) continue;
    out.revisados++;
    try {
      const prof = db.prepare('SELECT business_name, category, tone FROM profiles WHERE user_id = ?').get(it.user_id) || {};
      const tanda = db.prepare('SELECT post_caption FROM bandeja_tandas WHERE id = ?').get(it.tanda_id) || {};
      const prep = await prepararBorrador(d, it.user_id, {
        business: prof.business_name || '', category: prof.category || '', tone: prof.tone || '',
        username: it.author_username || '', text: it.text || '',
        postCaption: it.source === 'comment' ? (tanda.post_caption || '') : '',
      });
      if (prep.draft && !re.test(prep.draft)) {
        db.prepare(`UPDATE bandeja_items SET draft = ?, falta_dato = '', updated_at = datetime('now') WHERE id = ?`).run(prep.draft, it.id);
        out.regenerados++;
      } else if (prep.sinBorrador) {
        // (LOTE BANDEJA-OFERTA-COBERTURA) La regeneración salió
        // DEGRADADA: el borrador-fórmula se vacía igual, pero el
        // ítem queda con la marca honesta del redactor (sin_borrador
        // 'degradado'), no con un falta-dato genérico que no fue lo
        // que pasó. La NOTA del ítem no se pisa: puede guardar la
        // causa de un error de envío (la ventana de 24 h, el
        // permiso) que es de otra historia — la nota degradada solo
        // entra si el ítem no tenía ninguna.
        db.prepare(`UPDATE bandeja_items SET draft = '', falta_dato = '', sin_borrador = ?, note = CASE WHEN note IS NULL OR note = '' THEN ? ELSE note END, updated_at = datetime('now') WHERE id = ?`).run(prep.sinBorrador, prep.note || '', it.id);
        out.vaciados++;
      } else {
        db.prepare(`UPDATE bandeja_items SET draft = '', falta_dato = ?, updated_at = datetime('now') WHERE id = ?`).run(prep.faltaDato || 'dato', it.id);
        registrarFaltaDato(db, { id: it.id, user_id: it.user_id, tanda_id: it.tanda_id, falta_dato: prep.faltaDato || 'dato' });
        out.vaciados++;
      }
    } catch (e) {
      // Sin redactor disponible: el borrador-fórmula NO se sirve —
      // queda vacío con su marca, y el dueño lo completa al editar.
      try {
        db.prepare(`UPDATE bandeja_items SET draft = '', falta_dato = 'dato', updated_at = datetime('now') WHERE id = ?`).run(it.id);
        registrarFaltaDato(db, { id: it.id, user_id: it.user_id, tanda_id: it.tanda_id, falta_dato: 'dato' });
        out.vaciados++;
      } catch (e2) {}
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// (BANDEJA-VERDAD) Censo agregado de la bandeja para la lectura admin:
// ítems por estado, los que están en error con su nota, y el stock de
// borradores que todavía matchean la fórmula (por usuario y por
// antigüedad). Solo lectura: no escribe ni regenera nada.
// ---------------------------------------------------------------------------
function censoBandeja(db, deps) {
  const re = formulaReDe(deps || {});
  const ahora = Date.now();
  const porUsuario = new Map();
  const fila = (uid) => {
    if (!porUsuario.has(uid)) {
      porUsuario.set(uid, {
        user_id: uid, por_estado: {}, en_error: [],
        formula: { cantidad: 0, mas_viejo: '', antiguedad_horas: 0 },
        bloqueadas_ventana: 0,
        sin_borrador: 0,
        medida: null,
      });
    }
    return porUsuario.get(uid);
  };
  let items = [];
  try {
    items = db.prepare(`SELECT id, user_id, source, estado, note, draft, created_at, last_in_at, sin_borrador
      FROM bandeja_items WHERE estado != 'oculto' ORDER BY user_id ASC, id ASC`).all();
  } catch (e) { items = []; }
  for (const it of items) {
    const f = fila(it.user_id);
    f.por_estado[it.estado] = (f.por_estado[it.estado] || 0) + 1;
    if (it.estado === 'error') {
      f.en_error.push({ id: it.id, source: it.source, note: String(it.note || ''), note_visible: mapearErrorEnvio(it.note), created_at: it.created_at });
    }
    if (['pendiente', 'sin_permiso', 'error'].includes(it.estado) && causaTerminal(it, ahora) === 'ventana') f.bloqueadas_ventana++;
    // (BANDEJA-AL-TIEMPO) El parte cuenta lo que quedó fuera de
    // la cola de borradores por viejo: es la prueba de la regla.
    if (it.sin_borrador) f.sin_borrador++;
    if (re && it.draft && re.test(String(it.draft))) {
      f.formula.cantidad++;
      if (!f.formula.mas_viejo || String(it.created_at) < f.formula.mas_viejo) f.formula.mas_viejo = String(it.created_at);
    }
  }
  const usuarios = [...porUsuario.values()];
  for (const f of usuarios) {
    if (f.formula.mas_viejo) {
      const ms = parseFechaMs(f.formula.mas_viejo);
      f.formula.antiguedad_horas = ms ? Math.max(0, Math.round((ahora - ms) / 360000) / 10) : 0;
    }
    // (MEDIDA-TANDA) El parte suma por negocio los tres números y
    // las faltas — cuentan desde que el lote vive (sin historia
    // reescrita: lo viejo no tiene resolucion ni hechos).
    f.medida = medidaUsuario(db, f.user_id);
  }
  const totales = { usuarios: usuarios.length, items: items.length, formula: usuarios.reduce((a, f) => a + f.formula.cantidad, 0), bloqueadas_ventana: usuarios.reduce((a, f) => a + f.bloqueadas_ventana, 0) };
  // (MEDIDA-TANDA) La medida global del parte, por la misma vía.
  totales.medida = medidaDesde(db, 'user_id != ?', 0);
  return { usuarios, totales };
}

function countAcciones(db, uid) {
  // (CAMPANA-LIMPIABLE) El número cuenta SOLO lo accionable: ítems
  // en estado de salida SIN causa terminal. La versión anterior
  // contaba el estado crudo y un DM fuera de la ventana de 24 h —
  // que approveTanda excluye para siempre — clavaba la campana en 1
  // sin ninguna acción del dueño que pudiera limpiarla (defecto del
  // 23/11 en la cuenta de la casa). Es la misma exclusión que
  // para_salir en tandaConItems, sin exigir borrador: el ítem que
  // espera un dato SÍ es accionable (el dueño lo escribe).
  const now = Date.now();
  const items = db.prepare(`SELECT source, estado, note, last_in_at, created_at, sin_borrador FROM bandeja_items
    WHERE user_id = ? AND estado IN ('pendiente','sin_permiso','error')`).all(uid);
  // (BANDEJA-AL-TIEMPO) Lo sin-borrador-por-viejo no cuenta: no
  // espera ningún toque (es la carga que el dueño mandó sacar).
  return items.filter(it => !it.sin_borrador && !motivoBloqueo(it, now)).length;
}

// (CAMPANA-LIMPIABLE) La marca de lectura de las novedades: el
// instante hasta el que este usuario ya las vio (0 = nunca).
function novedadesVistasHastaMs(db, uid) {
  try {
    const r = db.prepare('SELECT hasta FROM bandeja_novedades_vistas WHERE user_id = ?').get(uid);
    return r ? parseFechaMs(r.hasta) : 0;
  } catch (e) { return 0; }
}

// (CAMPANA-LIMPIABLE) Abrir la pantalla de Notificaciones marca las
// novedades como vistas: la marca sube a «ahora» y el conteo de la
// campana cae en el acto. Lo que se publica DESPUÉS vuelve a contar.
function marcarNovedadesVistas(db, uid) {
  db.prepare(`INSERT INTO bandeja_novedades_vistas (user_id, hasta) VALUES (?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET hasta = datetime('now')`).run(uid);
  return conteoCampana(db, uid);
}

// (NOVEDADES-ORDEN-BORRAR) La marca de borrado de las novedades: el
// instante hasta el que este usuario barrió la sección (0 = nunca).
function novedadesBorradasHastaMs(db, uid) {
  try {
    const r = db.prepare('SELECT hasta FROM bandeja_novedades_borradas WHERE user_id = ?').get(uid);
    return r ? parseFechaMs(r.hasta) : 0;
  } catch (e) { return 0; }
}

// (NOVEDADES-ORDEN-BORRAR) «Borrar todo» de la sección NOVEDADES: la
// marca de borrado sube a «ahora» y la proyección (novedades) deja
// de servir todo lo anterior — en la pantalla y en el conteo de la
// campana, que sale de esa misma lista (una sola fuente de verdad).
// Los hechos NO se tocan: lo que llegue después de la marca aparece
// y cuenta normal. Devuelve el conteo fresco, como
// marcarNovedadesVistas, para repintar la insignia en el acto.
function borrarNovedades(db, uid) {
  db.prepare(`INSERT INTO bandeja_novedades_borradas (user_id, hasta) VALUES (?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET hasta = datetime('now')`).run(uid);
  return conteoCampana(db, uid);
}

// (CAMPANA-LIMPIABLE) EL número de la campana, con una sola verdad:
// ítems accionables esperando el toque + novedades sin ver. Nada más.
function conteoCampana(db, uid) {
  const acciones = countAcciones(db, uid);
  const sinVer = novedades(db, uid).filter(n => !n.vista).length;
  return { acciones, novedades: sinVer, total: acciones + sinVer };
}

// NOVEDADES con datos reales de hoy: el posteo publicado y el impulso
// corriendo (las dos fuentes que existen en la base; nada inventado).
// (CAMPANA-LIMPIABLE) Cada novedad lleva su estado de lectura
// (`vista`): es vista si su instante no supera la marca del usuario
// (bandeja_novedades_vistas). Sin marca, todo es sin ver.
// (NOVEDADES-ORDEN-BORRAR) La proyección sale ORDENADA por el momento
// del hecho, la más nueva ARRIBA — salía en el orden en que se
// consultan las fuentes y el dueño veía el posteo de hace 4 h arriba
// del impulso de hace 7 min (captura del 23/11) — y EXCLUYE lo que
// el dueño ya barrió con «Borrar todo»: toda novedad cuyo instante
// no supere la marca de borrado (bandeja_novedades_borradas) no se
// sirve, así lo borrado no reaparece jamás al recomputar y el
// conteo de la campana, que sale de esta misma lista, cae en el
// acto. Una novedad posterior a la marca aparece y cuenta normal.
// El criterio de la marca es el mismo de la lectura: un instante
// sin fecha parseable vale 0 y queda bajo cualquier marca.
function novedades(db, uid) {
  const out = [];
  const hastaMs = novedadesVistasHastaMs(db, uid);
  const borradasMs = novedadesBorradasHastaMs(db, uid);
  try {
    const post = db.prepare(`SELECT caption, published_at FROM posts WHERE user_id = ? AND status = 'published'
      AND published_at IS NOT NULL AND date(published_at) = date('now') ORDER BY published_at DESC LIMIT 1`).get(uid);
    if (post) out.push({ tipo: 'posteo', titulo: 'Tu posteo de hoy salió', detalle: String(post.caption || '').slice(0, 80), cuando: post.published_at, vista: parseFechaMs(post.published_at) <= hastaMs });
  } catch (e) {}
  try {
    const boost = db.prepare(`SELECT budget_cents, currency, duration_days, created_at FROM ad_boosts
      WHERE user_id = ? AND status IN ('active','pending') ORDER BY created_at DESC LIMIT 1`).get(uid);
    if (boost) {
      const monto = boost.currency === 'USD' ? 'US$' + Math.round((boost.budget_cents || 0) / 100) : '$' + Math.round((boost.budget_cents || 0) / 100);
      out.push({ tipo: 'impulso', titulo: 'Tu impulso está corriendo', detalle: `${monto} · ${boost.duration_days || 7} días`, cuando: boost.created_at, vista: parseFechaMs(boost.created_at) <= hastaMs });
    }
  } catch (e) {}
  return out
    .filter(n => !(borradasMs > 0 && parseFechaMs(n.cuando) <= borradasMs))
    .sort((a, b) => parseFechaMs(b.cuando) - parseFechaMs(a.cuando));
}

// ---------------------------------------------------------------------------
// Acciones del dueño sobre un ítem
// ---------------------------------------------------------------------------
function editItem(db, uid, itemId, text) {
  const t = String(text || '').slice(0, 1000);
  const r = db.prepare(`UPDATE bandeja_items SET draft = ?, edited = 1, actualizado = 0,
      falta_dato = CASE WHEN ? != '' THEN '' ELSE falta_dato END,
      estado = CASE WHEN estado IN ('sin_permiso','error') THEN 'pendiente' ELSE estado END,
      updated_at = datetime('now')
    WHERE id = ? AND user_id = ? AND estado IN ('pendiente','sin_permiso','error')`).run(t, t, itemId, uid);
  return { ok: Number(r.changes) > 0 };
}

function dismissItem(db, uid, itemId) {
  // (MEDIDA-TANDA) El descarte ES la resolución: queda registrada.
  const r = db.prepare(`UPDATE bandeja_items SET estado = 'descartado', resolucion = 'descartado', updated_at = datetime('now')
    WHERE id = ? AND user_id = ? AND estado IN ('pendiente','sin_permiso','error')`).run(itemId, uid);
  return { ok: Number(r.changes) > 0 };
}

function undismissItem(db, uid, itemId) {
  // Deshacer el descarte des-resuelve: la medida lo deja de contar.
  const r = db.prepare(`UPDATE bandeja_items SET estado = 'pendiente', resolucion = '', updated_at = datetime('now')
    WHERE id = ? AND user_id = ? AND estado = 'descartado'`).run(itemId, uid);
  return { ok: Number(r.changes) > 0 };
}

// ---------------------------------------------------------------------------
// approveTanda(db, uid, tandaId, deps) — UN toque aprueba la tanda.
// Recorre el camino de envío con el FRENO (2) y la compuerta de permiso.
// ---------------------------------------------------------------------------
async function approveTanda(db, uid, tandaId, deps) {
  const d = deps || {};
  const F = d.fetchers || defaultFetchers;
  const tanda = db.prepare('SELECT * FROM bandeja_tandas WHERE id = ? AND user_id = ?').get(tandaId, uid);
  if (!tanda) throw new Error('tanda no encontrada');
  const creds = d.credsOf ? d.credsOf(uid) : null;
  if (!creds || !creds.igUserId || !creds.accessToken) throw new Error('Conectá tu Instagram en Ajustes');
  const prof = db.prepare('SELECT ig_username FROM profiles WHERE user_id = ?').get(uid) || {};
  const bizHandle = String(creds.igUsername || prof.ig_username || '').toLowerCase().replace(/^@/, '');

  const items = db.prepare(`SELECT * FROM bandeja_items WHERE tanda_id = ? AND estado IN ('pendiente','sin_permiso','error')
    ORDER BY (clase = 'importante') DESC, created_at ASC, id ASC`).all(tandaId);
  const out = { enviadas: 0, ya_respondidas: 0, sin_permiso: 0, esperando_dato: 0, errores: 0, bloqueadas: 0, motivos: [], permiso: true };
  const anotaMotivo = (m) => { if (m && !out.motivos.includes(m)) out.motivos.push(m); };

  // FRENO (2): estado fresco de los hilos, UNA lectura por tanda.
  const respondidos = new Set();
  let convNegocioUltimo = false;
  try {
    if (tanda.kind === 'post') {
      const comments = await F.fetchComments(creds, tanda.post_ig_id);
      for (const c of comments) {
        const hilo = [c, ...(c.replies || [])];
        if (bizHandle && hilo.some(r => String(r.username || '').toLowerCase() === bizHandle)) respondidos.add(c.id);
      }
    } else {
      const convs = await F.fetchConversations(creds);
      const conv = convs.find(cv => 'dm:' + cv.id === tanda.group_key);
      if (conv && conv.messages && conv.messages.length && esMensajePropio(conv.messages[0], creds, bizHandle)) convNegocioUltimo = true;
    }
  } catch (e) { /* si la re-lectura falla, el envío mismo decide ítem por ítem */ }

  let cortoPorPermiso = false;
  for (const it of items) {
    // (BANDEJA-AL-TIEMPO) Lo que entró sin borrador por viejo no
    // es «esperando dato»: está fuera de la cola, no se cuenta ni
    // se toca.
    if (it.sin_borrador) continue;
    if (!String(it.draft || '').trim()) { out.esperando_dato++; continue; }
    if (cortoPorPermiso) {
      db.prepare(`UPDATE bandeja_items SET estado = 'sin_permiso', note = ?, updated_at = datetime('now') WHERE id = ?`).run(NOTA_PERMISO, it.id);
      out.sin_permiso++; continue;
    }
    if (respondidos.has(it.thread_key) || (tanda.kind === 'dm' && convNegocioUltimo)) {
      db.prepare(`UPDATE bandeja_items SET estado = 'ya_respondido', decided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(it.id);
      out.ya_respondidas++; continue;
    }
    // (BANDEJA-VERDAD) Causa terminal: NO se reintenta a ciegas. El
    // ítem queda fuera del envío, su nota queda en español y el
    // resultado lo reporta como bloqueado con su motivo — la
    // pantalla nunca más promete lo que Meta ya dijo que no sale.
    const motivo = motivoBloqueo(it);
    if (motivo) {
      if (String(it.note || '') !== motivo) {
        db.prepare(`UPDATE bandeja_items SET note = ?, updated_at = datetime('now') WHERE id = ?`).run(motivo, it.id);
      }
      out.bloqueadas++; anotaMotivo(motivo); continue;
    }
    try {
      if (it.source === 'dm') await F.sendDm(creds, it.author_id, it.draft);
      else await F.sendCommentReply(creds, it.comment_id, it.draft);
      // (MEDIDA-TANDA) Lo que salió queda medido en el acto: salió
      // tal cual si el dueño nunca tocó el borrador; editado si sí.
      db.prepare(`UPDATE bandeja_items SET estado = 'enviado', resolucion = ?, decided_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(it.edited ? 'editado' : 'tal_cual', it.id);
      out.enviadas++;
    } catch (e) {
      if (esErrorPermiso(e.message)) {
        cortoPorPermiso = true; out.permiso = false;
        db.prepare(`UPDATE bandeja_items SET estado = 'sin_permiso', note = ?, updated_at = datetime('now') WHERE id = ?`).run(NOTA_PERMISO, it.id);
        out.sin_permiso++;
      } else {
        // (BANDEJA-VERDAD) La nota que queda guardada es la verdad
        // en español, nunca el e.message crudo de Meta.
        const notaEs = mapearErrorEnvio(e.message);
        db.prepare(`UPDATE bandeja_items SET estado = 'error', note = ?, updated_at = datetime('now') WHERE id = ?`).run(notaEs, it.id);
        out.errores++; anotaMotivo(notaEs);
      }
    }
  }
  touchTanda(db, tandaId);
  return out;
}

// ---------------------------------------------------------------------------
// (LOTE BANDEJA-DIAGNOSTICO) Sonda de SOLO LECTURA de la ingesta de
// comentarios. Nace del cero que siguió a BANDEJA-COMENTARIOS (v1512):
// el repoll del usuario 12 dio {nuevos:0, errors:[]} y ninguna
// superficie admin distinguía las dos capas posibles — (i) el poll
// recorre CERO medios (la unión borde+locales vuelve vacía) o (ii) el
// poll recorre el medio pero el borde /{media}/comments, CON EL TOKEN
// DE LA CASA, responde 200 vacío o con una forma que el mapeo
// descarta. getBandeja no puede zanjarlo: filtra las tandas sin ítems
// (una tanda de posteo nacida de un fetch sano pero sin comentarios
// queda invisible), y el conteo ig_comments de los posteos es una
// columna muerta (default 0, nadie la escribe).
// La sonda ejerce las credenciales REALES de la cuenta y devuelve la
// evidencia CRUDA, sin escribir NADA (ni tandas ni ítems):
//   · borde_media: status + cuerpo literal de GET /{ig}/media.
//   · fetch_media: el fetcher real mapeado (o su error).
//   · locales_sql: la MISMA query de mediosLocales SIN su catch que
//     traga el error — si el esquema difiere, el error se LEE acá.
//   · locales: mediosLocales real. union: lo que el poll recorrería.
//   · por_medio[]: para cada medio de la unión, el cuerpo CRUDO de
//     GET /{media}/comments con el token de la casa (status + body) y
//     el resultado del fetcher real (filas mapeadas o su error).
//   · tandas_post: las tandas de posteo que YA existen en la base,
//     conteo crudo sin el filtro de ítems de getBandeja.
// El token viaja solo en la query a graph.instagram.com: nunca se
// devuelve en la salida (ni la URL que lo contiene).
// deps.rawIgGet(path, token, params) es inyectable para las suites.
// ---------------------------------------------------------------------------
async function igRawGet(path, accessToken, params) {
  const qs = new URLSearchParams(params || {});
  qs.set('access_token', accessToken);
  try {
    const res = await fetch(`${IG_HOST}/${API_VERSION}${path}?${qs}`, { signal: AbortSignal.timeout(IG_TIMEOUT_MS) });
    const body = await res.text().catch(() => '');
    return { status: res.status, body: String(body).slice(0, 2000) };
  } catch (e) {
    return { status: 0, body: 'fetch_error: ' + String((e && e.message) || e) };
  }
}

async function diagnosticoIngesta(db, deps, uid) {
  const d = deps || {};
  const F = d.fetchers || defaultFetchers;
  const rawGet = d.rawIgGet || igRawGet;
  const out = {
    user_id: uid, creds: { ig_user_id: '', token: false },
    borde_media: null, fetch_media: null, locales: null, locales_sql: null,
    union: [], por_medio: [], tandas_post: null,
  };
  let creds = null;
  try { creds = d.credsOf ? d.credsOf(uid) : null; } catch (e) {
    // credsOf de producción puede lanzar para un id sin fila (el
    // getSettings crea la fila y la FK lo frena): la sonda lo REPORTA
    // en vez de morir en un 500 sin forma.
    out.error = 'credenciales_ilegibles'; out.detalle = e.message; return out;
  }
  if (!creds || !creds.igUserId || !creds.accessToken) { out.error = 'sin_credenciales'; return out; }
  out.creds = { ig_user_id: String(creds.igUserId), token: true };

  // 1 · El borde /media, crudo y mapeado.
  out.borde_media = await rawGet(`/${creds.igUserId}/media`, creds.accessToken, {
    fields: 'id,caption,media_url,thumbnail_url,timestamp', limit: String(MAX_POSTS_SCAN),
  });
  let delBorde = [];
  try {
    delBorde = await F.fetchMedia(creds);
    out.fetch_media = { n: delBorde.length, ids: delBorde.map(m => m.id) };
  } catch (e) { out.fetch_media = { error: e.message }; }

  // 2 · Los medios locales: la query SIN el catch de mediosLocales y
  // la función real.
  try {
    const rows = db.prepare(`SELECT ig_media_id, media_type, ig_state, published_at FROM posts
      WHERE user_id = ? AND status = 'published' AND ig_media_id IS NOT NULL AND ig_media_id != ''
        AND ig_media_id NOT LIKE 'demo_%' AND (media_type IS NULL OR media_type != 'story')
        AND (ig_state IS NULL OR ig_state <> 'archived_ext')
      ORDER BY published_at DESC LIMIT ?`).all(uid, MAX_POSTS_SCAN);
    out.locales_sql = { n: rows.length, filas: rows };
  } catch (e) { out.locales_sql = { error: e.message }; }
  const locales = mediosLocales(db, uid, MAX_POSTS_SCAN);
  out.locales = { n: locales.length, ids: locales.map(m => m.id) };

  // 3 · La unión que el poll recorrería, medio por medio: el borde de
  // comentarios CRUDO y el fetcher real.
  const union = unirMedios(delBorde, locales);
  out.union = union.map(m => m.id);
  for (const m of union.slice(0, MAX_POSTS_SCAN)) {
    const entrada = { media_id: m.id };
    entrada.crudo = await rawGet(`/${m.id}/comments`, creds.accessToken, {
      fields: 'id,text,username,timestamp', limit: String(MAX_COMMENTS),
    });
    try {
      const cs = await F.fetchComments(creds, m.id);
      entrada.fetch_comments = {
        n: cs.length,
        filas: cs.map(c => ({ id: c.id, username: c.username, text: String(c.text || '').slice(0, 120), timestamp: c.timestamp })),
      };
    } catch (e) { entrada.fetch_comments = { error: e.message }; }
    out.por_medio.push(entrada);
  }

  // 4 · Las tandas de posteo que ya existen (crudo, sin filtro).
  try {
    out.tandas_post = db.prepare(`SELECT post_ig_id, created_at FROM bandeja_tandas
      WHERE user_id = ? AND kind = 'post' ORDER BY created_at DESC`).all(uid);
  } catch (e) { out.tandas_post = { error: e.message }; }
  return out;
}

module.exports = {
  initBandejaTables, clasificar, esOfertaComercial, esTardioParaBorrador,
  FRESCURA_BORRADOR_MS, NOTA_SIN_BORRADOR_VIEJO, NOTA_OFERTA_DM, NOTA_OFERTA_COMENTARIO,
  esErrorPermiso, esErrorToken,
  pollBandeja, getBandeja, refreshTanda, editItem, dismissItem, undismissItem,
  approveTanda, countAcciones, novedades, defaultFetchers,
  conteoCampana, marcarNovedadesVistas, borrarNovedades,
  purgarBorradoresFormula, censoBandeja, mapearErrorEnvio, esErrorVentana,
  dmFueraDeVentana, causaTerminal, motivoBloqueo, NOTA_VENTANA, NOTA_PERMISO,
  registrarFaltaDato, medidaTanda, medidaUsuario, datoTopFalta,
  asegurarPreguntaTanda, preguntaParaDato,
  mediosLocales, unirMedios,
  diagnosticoIngesta, AUTOR_DESCONOCIDO,
};
