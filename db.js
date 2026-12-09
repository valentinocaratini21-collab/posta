// Base de datos SQLite — Posta (usa node:sqlite integrado, sin dependencias nativas)
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'posta.db'));
db.exec('PRAGMA journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT DEFAULT '',
  category TEXT DEFAULT 'otro',
  tone TEXT DEFAULT 'canchero',
  description TEXT DEFAULT '',
  ig_username TEXT DEFAULT '',
  ig_connected INTEGER DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  openai_key TEXT DEFAULT '',
  demo_mode INTEGER DEFAULT 1,
  meta_app_id TEXT DEFAULT '',
  meta_app_secret TEXT DEFAULT '',
  ig_user_id TEXT DEFAULT '',
  ig_page_id TEXT DEFAULT '',
  ig_access_token TEXT DEFAULT '',
  image_base_url TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_path TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '',
  scheduled_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  ig_permalink TEXT DEFAULT '',
  error TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT,
  carousel_paths TEXT DEFAULT '',
  tipo TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_posts_due ON posts(status, scheduled_at);
`);
// (LOTE PAUSA-DURABLE) Frenos DELIBERADOS a nivel DÍA: un día que el dueño
// vació a propósito (pausó el posteo de ese día, o el conserje decidió
// «no sale» para esa fecha) queda registrado ACÁ, por (usuario, día),
// porque la marca por posteo (posts.user_stopped) no guarda el día — la
// pausa anula scheduled_at y el día se perdía: el relleno automático
// (ensure del día, embudo semanal) lo trataba como un día libre más y
// imponía un reemplazo (incidente 649→673; resurgimiento del 586).
// Sin ALTERs: la tabla nace completa en este CREATE, pegado al de posts.
// origen: 'dueno_pausa' | 'conserje_no_sale' | 'soporte_rehacer' (el
// freno de soporte/admin sobre un programado también marca el día —
// LOTE FRENO-DIA-MARCADO, incidente 679). Sin TTL: el registro es
// por día y un stop de un día pasado es inerte (los lectores solo
// consultan el día que están por llenar).
db.exec(`
CREATE TABLE IF NOT EXISTS day_stops (
  user_id INTEGER NOT NULL,
  day_key TEXT NOT NULL,
  post_id INTEGER,
  origen TEXT NOT NULL DEFAULT 'dueno_pausa',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day_key)
);
`);
// Historial de versiones de borradores: cada edición por chat guarda la versión
// anterior para poder "volver atrás" cuando el cliente lo pide.
db.exec(`
CREATE TABLE IF NOT EXISTS post_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '',
  image_path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_post_versions_post ON post_versions(post_id, id);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id, created_at);
`);

// Migraciones livianas para DBs existentes
// === DESTACADO-BOOST tabla (inicio) ===
try { db.exec(`CREATE TABLE IF NOT EXISTS semana_destacado (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  origen TEXT NOT NULL DEFAULT 'posty',
  por_que TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, week_key)
)`); } catch (e) { /* tabla destacado: ya existe o sin DB */ }
// === DESTACADO-BOOST tabla (fin) ===
// === LOTE CONEXIÓN-PÁGINA: conexión publicitaria unificada del cliente ===
// Lo que el cliente comparte en el login unificado (Facebook Login for
// Business): el SUAT (token de integración que vive en el portfolio DEL
// CLIENTE), su negocio, sus cuentas de IG, su Página y sus cuentas
// publicitarias. Es la fuente contra la que valida la compuerta de pauta
// (adsReadiness): sin fila o sin primary_ad_account_id, la pauta del
// cliente no está conectada. Tabla nueva completa en un solo CREATE:
// ningún ALTER posterior la toca.
try { db.exec(`CREATE TABLE IF NOT EXISTS ig_ads_connections (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  suat TEXT DEFAULT '',
  client_business_id TEXT DEFAULT '',
  config_id TEXT DEFAULT '',
  ig_account_ids TEXT DEFAULT '[]',
  fb_page_id TEXT DEFAULT '',
  fb_page_name TEXT DEFAULT '',
  ad_accounts TEXT DEFAULT '[]',
  primary_ad_account_id TEXT DEFAULT '',
  ad_currency TEXT DEFAULT '',
  status TEXT DEFAULT '',
  connected_at TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`); } catch (e) { /* tabla conexión-página: ya existe o sin DB */ }
// === LOTE CONEXIÓN-PÁGINA tabla (fin) ===
// (LOTE ADS-CREACIÓN-5) Las cuentas de IG de la conexión CON su
// username, su Página y su asignación a la cuenta publicitaria:
// ig_account_ids guarda solo ids pelados y el creativo de Meta
// valida un triple (la cuenta es la dueña del medio · está
// vinculada a la Página del anuncio · la cuenta publicitaria la
// puede usar). El arbitraje entre varias cuentas — sin lecturas
// en vivo, que el SUAT no puede hacer — necesita saber cuál es
// cuál y de qué Página cuelga cada una. JSON:
// [{id, username, page_id, page_name, usable_en_cuenta}]
// (usable_en_cuenta: true/false si la lectura de la cuenta
// publicitaria respondió al conectar; null si no se pudo leer).
try { db.exec(`ALTER TABLE ig_ads_connections ADD COLUMN ig_accounts TEXT DEFAULT '[]'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN competitors TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN goal TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN monthly_goal TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Subrubro confirmado del negocio (v235, rubro-id.js): la clave fina junto
// a profiles.category — lo leen pickStyle/deriveTopics/photoGate.
try { db.exec(`ALTER TABLE profiles ADD COLUMN subrubro TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Página pública del negocio (v169): link para la bio de IG — /p/<page_slug>.
try { db.exec(`ALTER TABLE profiles ADD COLUMN whatsapp TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN page_slug TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN page_enabled INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
// Días de cierre del negocio (v283): JSON de días ISO 1=Lun..7=Dom en que NO se programa nada automático.
try { db.exec(`ALTER TABLE profiles ADD COLUMN closed_days TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE VIDEO-EDICION-AVISOS) Feedback del video editado. Las columnas de la
// cita (reply_to/reply_text) viven ABAJO, tras el CREATE TABLE de
// chat_messages: arriba la tabla aún no existe en una DB nueva y el ALTER
// fallaba en silencio (sin ellas, el SELECT de GET /api/ideas/chat caía al
// fallback plano hasta el reinicio siguiente).
try { db.exec(`ALTER TABLE posts ADD COLUMN video_feedback TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN video_listo_aviso INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (Tanda feed 6D · ítem 13) Nombre/bio/link DEL PERFIL que muestra el
// espejo de la home cuando el dueño los edita en Posty: viven en la
// MISMA tabla profiles y se guardan por el PUT /api/profile de siempre.
// Vacío = sin override: manda la lectura de Instagram o el kit.
try { db.exec(`ALTER TABLE profiles ADD COLUMN profile_name TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN profile_bio TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN profile_link TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE FOUNDERS-500 · QA nocturna 5/11, re-bases v744 6/11 y v1097 14/11) /api/founders seleccionaba
// p.industry y p.city pero profiles no tenía esas columnas: el endpoint
// devolvía 500 founders_unavailable siempre (el contador de /fundadores
// quedaba en "– / 200"). Migración liviana, mismo patrón que las de arriba.
try { db.exec(`ALTER TABLE profiles ADD COLUMN industry TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE profiles ADD COLUMN city TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN timezone TEXT DEFAULT 'America/Argentina/Buenos_Aires'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN ig_token_issued_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN ig_token_warning INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN ig_embed_url TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN preferred_palette INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN pexels_key TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Álbum del negocio (2026-10-16): clasificación de las fotos del cliente
// (producto|local|equipo|clientes|otro) y misiones semanales de foto.
/* Las ALTER de assets viven DESPUÉS de su CREATE TABLE (más abajo): acá la
   tabla todavía no existe en una DB nueva y el ALTER fallaba en silencio. */
db.exec(`CREATE TABLE IF NOT EXISTS album_missions (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  mission_tag TEXT DEFAULT '',
  mission_text TEXT DEFAULT '',
  pushed_at TEXT DEFAULT '',
  done_at TEXT DEFAULT '',
  photo_id INTEGER DEFAULT 0,
  post_id INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, week_key)
)`);
// Ritual semanal de fotos (v183): el email del pedido (push + email, lunes
// ~10:00 local) se marca acá para no repetir dentro de la misma semana.
try { db.exec(`ALTER TABLE album_missions ADD COLUMN emailed_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Estilos de imagen (image-styles.js): estilo usado en cada borrador + motivo del pick.
try { db.exec(`ALTER TABLE posts ADD COLUMN style_code TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (RUBRO-GARANTÍAS ×6 · piezas 1 y 3) Producto del fundamento que
// respalda cada borrador + su procedencia, para la línea visible y la
// puerta de revisión. Columnas nuevas, sin tocar datos viejos.
try { db.exec(`ALTER TABLE posts ADD COLUMN rg_producto TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE CREATIVIDAD-COMO-SISTEMA · v1002) Metadata del plan creativo
// de la pieza (JSON): rol en la secuencia de la semana, estrella que
// promociona, escena, huella del prompt (hash) y el veredicto de la
// comparación contra el posteo anterior de la cuenta.
try { db.exec(`ALTER TABLE posts ADD COLUMN creatividad TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE PEDIDO-CHAT-SE-EJECUTA · pieza 1) Receta durable del reel de un
// clip (JSON): fuente, hook, cta, handle, brandHex, mood y seed con los
// que buildClientVideoReelPost rindió el video del posteo. Sin receta
// no hay re-render fiel: el ejecutor de rehacer-video la consume y su
// ausencia es la imposibilidad honesta «sin_receta».
try { db.exec(`ALTER TABLE posts ADD COLUMN reel_receta TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE PATRONES-DE-SERIE · 14/11) El ROL de la pieza dentro de su
// serie como dato durable: rol_serie = JSON chico {avatar, texto}
// (avatar: en_escena|sello|ausente|no_determinado; texto:
// con-texto|sin-texto) y frenada = la marca durable A NIVEL PIEZA de
// que un freno deliberado (soporte/dueño/conserje) la sacó de juego:
// ningún agendado automático la resucita (complementa day_stops, que
// protege el DÍA; esta protege la PIEZA). Sin estas columnas los
// candados C1–C5 no tienen qué leer (causa raíz del diseño: el rol
// no existía como dato y cada rehacer trataba el posteo como isla).
try { db.exec(`ALTER TABLE posts ADD COLUMN rol_serie TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN frenada INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN rg_procedencia TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN style_reason TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN intent TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN needs_image INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN img_redos INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (Tanda feed 6A · ítem 3) Rehaces de imagen con IA por posteo: cada posteo
// nace con 3 (las filas existentes también, por el DEFAULT de la migración).
try { db.exec(`ALTER TABLE posts ADD COLUMN redo_left INTEGER NOT NULL DEFAULT 3`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN prev_image_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE MEDICIÓN 4 PILARES) Foto del cliente que originó el posteo (flujo
// subir-foto): permite medir foto→posteo con exactitud
// (assets.created_at → posts.created_at). Solo lo escribe subir-foto.
try { db.exec(`ALTER TABLE posts ADD COLUMN foto_asset_id INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN enhance_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN enhance_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (media-cliente-2) Propuestas de la 2ª tanda: cada una vive aparte de
// la mostrada y solo se aplica con acepto del dueño.
try { db.exec(`ALTER TABLE posts ADD COLUMN subtitle_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN subtitle_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN trim_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN trim_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN cleanup_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN cleanup_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN stabilize_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN stabilize_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN straighten_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN straighten_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN bokeh_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN bokeh_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN audioclean_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN audioclean_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN glare_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN glare_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN music_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN music_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (media-cliente-2) Assets: producto real (clasificación) y favorito
// durable por negocio (reversible). Pedidos de foto que falta (para
// no repetir el pedido todos los días: 7 días por producto).
try { db.exec(`ALTER TABLE assets ADD COLUMN producto TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN favorito INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS foto_pedidos (
  user_id INTEGER NOT NULL,
  producto TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, producto)
)`);
// (LOTE PEDIDO-VOZ-REVISION) Pedidos ESPECÍFICOS por nota de voz en el
// tab Subir: NO se arman en el momento — nacen 'pendiente_revision',
// el equipo los revisa en el conserje y, solo si los aprueba, el posteo
// se arma para el día siguiente a la aprobación. Es el registro ÚNICO
// del pedido (la nota «extra» del resolver antes se descartaba tras
// entrar al prompt del caption: no quedaba en ninguna tabla).
// estado: pendiente_revision → aprobado → armado | descartado.
// respuestas: JSON con las respuestas de un toque del cliente (cuando,
// promo, mejora, caption_modo, caption_text, subs) tal como vinieron,
// para que el armado tras la aprobación sea el mismo que el del acto.
// armado: JSON del resultado {scheduled_at, dia, hora, camino,
// desplazado_post_id} — camino: directo | desplazo_posty |
// siguiente_libre. error: último motivo de fallo del armado (el pedido
// queda 'aprobado' y reintentable, nunca se arma solo).
// duda / duda_respuesta (LOTE PEDIDO-VOZ-DUDA, columnas por ALTER tras
// el CREATE): duda = JSON de la pregunta de duda al cliente (paso 3 de
// la spec) cuando el cruce con su fundamento no determinó el producto
// del pedido — {tipo, opciones} con las opciones salidas del propio
// fundamento; '' = no hubo duda. duda_respuesta = la opción que el
// cliente tocó (un nombre del fundamento u 'otra'); '' = sin
// respuesta: el pedido se revisa con la duda marcada, sin afirmar lo
// dudoso en ninguna superficie.
db.exec(`CREATE TABLE IF NOT EXISTS subir_pedidos_voz (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  asset_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'foto',
  nota TEXT NOT NULL DEFAULT '',
  respuestas TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'pendiente_revision',
  post_id INTEGER,
  armado TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at TEXT,
  decided_by TEXT NOT NULL DEFAULT ''
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_subir_pedidos_voz_user_estado ON subir_pedidos_voz (user_id, estado)`); } catch (e) { /* índice opcional */ }
try { db.exec(`ALTER TABLE subir_pedidos_voz ADD COLUMN duda TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE subir_pedidos_voz ADD COLUMN duda_respuesta TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE SUBIR-ESCRITO · 20/11) La idea ESCRITA del tab Subir («¿Tenés
// una idea?» sin voz): el pedido vive en chat_messages (hilo 'general',
// la misma cola pedidos-voz de siempre) y ESTA tabla es su estado del
// lado de la tarjeta: recibida → resuelta, con la respuesta en palabras
// y/o el posteo que la resolvió (el mismo posteo de su semana: la
// tarjeta lo muestra y lo enlaza, nunca lo duplica).
db.exec(`CREATE TABLE IF NOT EXISTS subir_ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  texto TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'recibida',
  respuesta TEXT NOT NULL DEFAULT '',
  post_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resuelta_at TEXT
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_subir_ideas_user ON subir_ideas (user_id, id)`); } catch (e) { /* índice opcional */ }
try { db.exec("ALTER TABLE subir_ideas ADD COLUMN asset_ids TEXT NOT NULL DEFAULT ''"); } catch (e) { /* la columna ya existe */ }
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_subir_ideas_msg ON subir_ideas (message_id)`); } catch (e) { /* índice opcional */ }
// (LOTE SUBIR-VOZ-PRIMERO · 20/11) El RECIBO de la anotación por voz
// del material recién subido: lo que el cliente confirmó con «Va así»
// queda pegado al material (asset) en esta tabla. datos = lo entendido
// confirmado {intencion, fechaISO, motivo, condiciones, tratamiento,
// transcript}; movimientos = el snapshot del desplazamiento de la
// cola [{post_id, de_iso, a_iso}] para que «Deshacer» restaure el
// plan anterior exacto. estado: activo | deshecho | reemplazado (un
// «Cambiar» deshace el anterior y lo marca reemplazado por el nuevo).
db.exec(`CREATE TABLE IF NOT EXISTS subir_recibos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  asset_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'foto',
  modo TEXT NOT NULL DEFAULT '',
  datos TEXT NOT NULL DEFAULT '{}',
  post_id INTEGER,
  pedido_id INTEGER,
  movimientos TEXT NOT NULL DEFAULT '[]',
  estado TEXT NOT NULL DEFAULT 'activo',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_subir_recibos_user_asset ON subir_recibos (user_id, asset_id, estado)`); } catch (e) { /* índice opcional */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN transition_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN transition_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN kenburns_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN kenburns_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN ducking_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN ducking_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN logooutro_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN logooutro_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN music_track TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN permiso_testimonio INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN permiso_nota TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (media-cliente-3) Propuestas tanda 7/8: voz, timelapse, loop, precio
// en banda, ASMR, silencio, precio tachado y gancho.
try { db.exec(`ALTER TABLE posts ADD COLUMN voiceover_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN voiceover_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN timelapse_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN timelapse_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN loop_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN loop_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN priceband_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN priceband_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN asmr_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN asmr_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN silencio_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN silencio_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN tachado_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN tachado_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN hook_proposal_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN hook_proposal_base TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Confirmaciones del checklist final (un problema duro aceptado con
// conocimiento no se vuelve a mostrar como pendiente).
db.exec(`CREATE TABLE IF NOT EXISTS checklist_confirm (
  user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  item TEXT NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, post_id, item)
)`);
// Proyectos re-editables: cada acepto guarda su versión (la original
// nunca se borra: queda en prev_image_path y en disco).
db.exec(`CREATE TABLE IF NOT EXISTS edicion_proyectos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  base_path TEXT NOT NULL DEFAULT '',
  result_path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Stock REAL del negocio (lo pone el dueño; sin dato no hay historia
// de stock, nunca un número inventado).
db.exec(`CREATE TABLE IF NOT EXISTS stock_negocio (
  user_id INTEGER NOT NULL,
  producto TEXT NOT NULL,
  cantidad INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, producto)
)`);
// Vencimientos de oferta puestos por el dueño (fecha real; si la
// vigencia del fundamento ya parsea, no hace falta fila).
db.exec(`CREATE TABLE IF NOT EXISTS oferta_vencimientos (
  user_id INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  fecha_fin TEXT NOT NULL,
  PRIMARY KEY (user_id, titulo)
)`);
// Mitos del rubro: los propone Posty desde preguntas reales o los
// escribe el dueño; sin acepto del dueño no hay reel.
db.exec(`CREATE TABLE IF NOT EXISTS mitos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  mito TEXT NOT NULL DEFAULT '',
  desmentido TEXT NOT NULL DEFAULT '',
  aceptado INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Estilo de edición guardado por negocio (durable, cambiable cuando
// quiera el dueño; una elección explícita en un reel puntual manda).
db.exec(`CREATE TABLE IF NOT EXISTS estilo_edicion (
  user_id INTEGER PRIMARY KEY,
  transicion TEXT DEFAULT 'suave',
  musica_track TEXT DEFAULT '',
  subtitulos INTEGER DEFAULT 1,
  sub_fuente TEXT DEFAULT '',
  sub_color TEXT DEFAULT '',
  sub_fondo TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Usos reales de música (para sugerir lo que suena en el rubro: solo
// con dato real; sin dato, no hay insignia de tendencia).
db.exec(`CREATE TABLE IF NOT EXISTS music_uses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  rubro TEXT DEFAULT '',
  track TEXT NOT NULL,
  used_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Pares A/B: dos borradores publicados, ganador por alcance real.
db.exec(`CREATE TABLE IF NOT EXISTS ab_tests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  a_id INTEGER NOT NULL,
  b_id INTEGER NOT NULL,
  winner_id INTEGER DEFAULT 0,
  archived_loser INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Respuestas en video a comentarios: el reel es propio (IG no permite
// video adjunto al hilo del comentario) y queda linkeado al comentario.
db.exec(`CREATE TABLE IF NOT EXISTS video_respuestas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  comment_id TEXT NOT NULL DEFAULT '',
  comment_text TEXT NOT NULL DEFAULT '',
  draft_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`ALTER TABLE posts ADD COLUMN product_ref TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Hook engine (hooks.js): hook usado en cada borrador + rotación 8 semanas.
try { db.exec(`ALTER TABLE posts ADD COLUMN hook_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Learning loop (learning.js): 1 = métricas ya ingeridas.
try { db.exec(`ALTER TABLE posts ADD COLUMN learning_ingested INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (Tanda feed 5) Fijados del dueño (📌, tope 3 por cuenta, como IG) y
// señales del detalle IG de la home: ♡ gusto y 🔖 guardado del dueño.
// Son datos reales de la cuenta, cargados por el propio dueño desde el
// detalle; el aprendizaje los lee desde posts (SELECT p.* los expone).
try { db.exec(`ALTER TABLE posts ADD COLUMN pinned INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN pinned_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN owner_liked INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN owner_saved INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (2026-10-24) Espejo de Instagram: estado del posteo EN Instagram según
// la última lectura completa del perfil (feed-reconcile.js). 'live' =
// está en la grilla; 'archived_ext' = fue archivado/borrado en IG y deja
// de rendirse en el feed, sin tocar status/ledger/analítica.
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_state TEXT DEFAULT 'live'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_state_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Costos IA (costs.js, 2026-10-02): tokens cacheados por prompt caching.
try { db.exec(`ALTER TABLE api_costs ADD COLUMN cached_tokens INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Abrir y listo (2026-10-03): 1 = Posty arma y programa la semana solo.
try { db.exec(`ALTER TABLE users ADD COLUMN auto_week INTEGER NOT NULL DEFAULT 1`); } catch (e) { /* ya existe */ }
// LOTE SUBIR-FOTO-TODO: default de subir fotos ('preguntar' | 'guardar' |
// 'semana' | 'armar'). 'preguntar' es el default seguro: siempre pregunta.
try { db.exec(`ALTER TABLE users ADD COLUMN sft_default TEXT NOT NULL DEFAULT 'preguntar'`); } catch (e) { /* ya existe */ }
// SEMANA-DOS-IDIOMAS:START (2026-10-30, opt-in por cliente, APAGADO por defecto: 0).
// La versión EN vive en posts.caption_en/headline_en; nunca toca users.lang.
try { db.exec(`ALTER TABLE users ADD COLUMN bilingual_week INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN caption_en TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN headline_en TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN bilingual_status TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// SEMANA-DOS-IDIOMAS:END
// LOTE RITMO-DE-POSTEOS (2026-11-29, orden del dueño): los días de la
// semana en que Posty postea para el negocio, elegidos por el dueño en
// Ajustes. Cadena de 7 caracteres '0'/'1' (índice 0 = lunes … 6 =
// domingo). '' = sin elección guardada = los 7 días (máximo y
// predeterminado). El mínimo de 2 días lo exige la ruta que guarda.
try { db.exec(`ALTER TABLE users ADD COLUMN ritmo_dias TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE HORA-DEL-NEGOCIO) La hora de salida que el dueño elige en
// Ajustes («Horario de posteo»), como hora entera 6..23. NULL = sin
// elección guardada: manda la mejor hora de siempre (users.best_hour
// 9..21) y, sin ella, las 19:00. La zona sale del país del negocio.
try { db.exec(`ALTER TABLE users ADD COLUMN hora_posteo INTEGER`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS hook_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  hook_id TEXT NOT NULL DEFAULT '',
  used_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_hook_usage_user ON hook_usage(user_id, used_at)`);
try { require('./learning').initLearningTables(db); } catch (e) { console.error('[learning] init:', e.message); }
// Stories automáticas + community + reactive (2026-10-01).
try { require('./community').initCommunityTables(db); } catch (e) { console.error('[community] init:', e.message); }
try { require('./bandeja').initBandejaTables(db); } catch (e) { console.error('[bandeja] init:', e.message); }
try { db.exec(`ALTER TABLE settings ADD COLUMN reactive_enabled INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN reactive_lat REAL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN reactive_lon REAL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN reactive_label TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Style Lock: logo de marca fijo del cliente (asset kind='logo', se sube una vez,
// referencia en todo lo generado). Refactor 2026-09-30: antes vivía en settings
// (mascot_path / mascot_candidate / mascot_candidate_dismissed); ahora el logo
// confirmado es un asset y la candidata pendiente vive en logo_candidate.
// Para DBs existentes que ya tengan las columnas viejas: DROP COLUMN (SQLite
// ≥3.35); si falla se ignora — las columnas huérfanas no se usan.
try { db.exec(`ALTER TABLE settings DROP COLUMN mascot_path`); } catch (e) { /* no existe / no soportado */ }
try { db.exec(`ALTER TABLE settings DROP COLUMN mascot_candidate`); } catch (e) { /* no existe / no soportado */ }
try { db.exec(`ALTER TABLE settings DROP COLUMN mascot_candidate_dismissed`); } catch (e) { /* no existe / no soportado */ }
// Logo auto-extraído: candidata descargada sola de la foto de perfil del IG (style-visual.js)
try { db.exec(`ALTER TABLE settings ADD COLUMN logo_candidate TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN logo_candidate_dismissed INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN plan TEXT DEFAULT 'trial'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN plan_status TEXT DEFAULT 'trial'`); } catch (e) { /* ya existe */ }
// (v274 · MODO EN) Idioma de la cuenta: 'en' si nació de una prueba del
// funnel EN (lo setea server.js al importar la semana); 'es' histórico.
// Hoy lo consumen el calendario (efemérides US vs AR) y /api/auth/me; la
// generación semanal de cuentas sigue en español (la app no es i18n).
try { db.exec(`ALTER TABLE users ADD COLUMN lang TEXT DEFAULT 'es'`); } catch (e) { /* ya existe */ }
// (LOTE PUERTA-NUEVA) El invitado declaró «No tengo web» en la puerta:
// la ausencia de web es una decisión registrada, no un dato faltante —
// nadie se la reclama ni se la pregunta como olvido.
try { db.exec(`ALTER TABLE users ADD COLUMN guest_sin_web INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// 🧠 Niveles de conocimiento de Posty (posty-level.js): último nivel festejado
// y marca de agua del resumen semanal de aprendizaje.
try { db.exec(`ALTER TABLE users ADD COLUMN posty_level INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN posty_digest_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Para detectar "reglas de estilo recién activadas" en el resumen semanal.
try { db.exec(`ALTER TABLE style_rules ADD COLUMN created_at TEXT DEFAULT (datetime('now'))`); } catch (e) { /* ya existe */ }
// Todo-en-uno v2: métricas, mejor horario, funnel y comentarios
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_media_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN tiktok_publish_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN carousel_paths TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN tipo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Track 4 "Pipeline perpetuo": a qué semana (lunes, 'YYYY-MM-DD') pertenece cada
// posteo. '' = semana corriente / legado (sin filtrar, como antes).
try { db.exec(`ALTER TABLE posts ADD COLUMN week_key TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_posts_week ON posts(user_id, week_key, status)`); } catch (e) { /* ya existe */ }
// Track 4 (agregado "reconstruir con otro enfoque"): tope de 2 reconstrucciones
// por semana y usuario. Persistido en DB (no solo memoria) para que sobreviva reinicios.
db.exec(`CREATE TABLE IF NOT EXISTS rebuild_counts (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_key)
);`);
try { db.exec(`ALTER TABLE post_signals ADD COLUMN caption TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE post_signals ADD COLUMN style_code TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE post_signals ADD COLUMN tipo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN best_hour INTEGER DEFAULT 19`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS post_metrics (
  post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  reach INTEGER DEFAULT 0,
  likes INTEGER DEFAULT 0,
  comments INTEGER DEFAULT 0,
  saved INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0,
  fetched_at TEXT DEFAULT (datetime('now'))
)`);
// (LOTE ANALISIS-DIARIO · 9/11 · v843) La API v26.0 expone `shares` en
// media insights (feed, reels y stories); se guarda junto al resto.
try { db.exec(`ALTER TABLE post_metrics ADD COLUMN shares INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS funnel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  event TEXT NOT NULL,
  meta TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_funnel_event ON funnel_events(event, created_at)`);
// Analytics propio: eventos del frontend (pantallas y acciones). user_id puede ser
// NULL (visitantes anónimos de /prueba); session_id los agrupa por sesión.
db.exec(`CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT DEFAULT '',
  name TEXT NOT NULL,
  props TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_events_name ON events(name, created_at)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_events_user ON events(user_id, created_at)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_events_sid ON events(session_id, created_at)`);
// Ledger de publicación (publish-guard, portado 2026-10-23): TODOS los
// intentos orgánicos de publicación (vía el choke point publishSinglePost)
// y los boosts (kind aparte, solo auditoría) quedan asentados con su
// recibo. Es la fuente del presupuesto diario (PUBLISH_DAILY_CAP) y del
// vigía de vencidos (publish-watchdog.js): sin fila 'published' en este
// ledger (ni evidencia legacy en la fila del posteo), un posteo vencido
// no se considera publicado. publish-guard.ensureSchema crea la misma
// tabla de forma perezosa para esquemas mínimos/tests.
db.exec(`CREATE TABLE IF NOT EXISTS publish_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  post_id INTEGER,
  kind TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_publish_ledger_user_time ON publish_ledger(user_id, created_at)`);
// Vigía de vencidos (publish-watchdog.js): registro durable de cada
// escalación — un posteo comprometido que no salió ni tras los reintentos
// del vigía queda acá con nombre propio (user_id, post_id, hora original,
// motivo), nunca en silencio.
db.exec(`CREATE TABLE IF NOT EXISTS publish_watchdog_escalations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  original_scheduled_at TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE INDEX IF NOT EXISTS idx_watchdog_esc_post ON publish_watchdog_escalations(post_id, reason, created_at)`);
db.exec(`CREATE TABLE IF NOT EXISTS comment_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ig_comment_id TEXT NOT NULL UNIQUE,
  ig_media_id TEXT DEFAULT '',
  username TEXT DEFAULT '',
  text TEXT DEFAULT '',
  suggested TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Bandeja de mensajes directos (DMs): espejo de comment_queue.
db.exec(`CREATE TABLE IF NOT EXISTS dm_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ig_conversation_id TEXT DEFAULT '',
  ig_message_id TEXT NOT NULL UNIQUE,
  ig_sender_id TEXT DEFAULT '',
  username TEXT DEFAULT '',
  text TEXT DEFAULT '',
  suggested TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Billetera de publicidad + pautas (boost de posteos ganadores)
db.exec(`CREATE TABLE IF NOT EXISTS ad_wallets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'ARS',
  auto_topup INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`ALTER TABLE ad_wallets ADD COLUMN auto_topup INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS ad_boosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER,
  ig_media_id TEXT NOT NULL DEFAULT '',
  budget_cents INTEGER NOT NULL DEFAULT 0,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  spend_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'ARS',
  status TEXT NOT NULL DEFAULT 'pending',
  meta_campaign_id TEXT NOT NULL DEFAULT '',
  meta_adset_id TEXT NOT NULL DEFAULT '',
  meta_ad_id TEXT NOT NULL DEFAULT '',
  objective TEXT NOT NULL DEFAULT 'engagement',
  duration_days INTEGER NOT NULL DEFAULT 7,
  last_spend_cents INTEGER NOT NULL DEFAULT 0,
  last_reach INTEGER NOT NULL DEFAULT 0,
  last_impressions INTEGER NOT NULL DEFAULT 0,
  stats_updated_at TEXT,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT
)`);
// (LOTE ADS-ESTRATÉGICOS) El objetivo del negocio (pregunta 2 del
// onboarding) y la audiencia elegida, persistidos con el impulso: la
// medición los lee de acá. Y las últimas stats por objetivo (clics y
// conversaciones que devolvió Meta), junto a las que ya existían.
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN objetivo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN audiencia_json TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN last_clicks INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN last_conversaciones INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
// (LOTE ADS-STATS-TARJETA) Las dos stats por objetivo que faltaban
// (visitas al perfil e interacciones), NULLABLES a propósito y sin
// DEFAULT: null = Meta todavía no devolvió esa acción para este
// impulso (la tarjeta la omite); un número = lo que Meta reportó,
// con su 0 real incluido. La ausencia se conserva como ausencia.
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN last_visitas_perfil INTEGER`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN last_interacciones INTEGER`); } catch (e) { /* ya existe */ }
// (LOTE ADS-PREGUNTAS) Visitas al perfil contadas por Meta (la
// métrica del objetivo 'perfil'): mismo patrón que
// last_conversaciones — la escribe el barrido de resultados y la
// lee ads-audiencia.resultadoDe. Nunca seguidores.
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN last_visitas_perfil INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
// (LOTE CIERRE-ADS) refund_id: el id del reembolso a la fuente cuando
// el riel destacado cobró y el anuncio nunca salió (FIX 3a — la plata
// vuelve a la tarjeta, no queda como crédito). repair_intentos /
// repair_ultimo: el contador y la marca del barrido de reparación de
// activaciones (FIX 1: N=3 intentos con backoff y después definitivo).
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN refund_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN repair_intentos INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN repair_ultimo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE ADS-DESTRABE-VERDAD) La verdad del impulso en Meta:
// meta_estado = el effective_status real del aviso, leído por el
// refresco del panel; meta_motivo = el motivo de Meta cuando el
// aviso quedó WITH_ISSUES; meta_estado_at = cuándo se leyó. Sin
// lectura, la tarjeta no afirma que el aviso esté corriendo.
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN meta_estado TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN meta_estado_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE ad_boosts ADD COLUMN meta_motivo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE ADS-ESTRATÉGICOS · + OTRA GENTE) Estado mínimo de la tarea
// «otra gente»: una fila por usuario con el resumen del anuncio y, si
// el cliente ya contó en el chat a quién busca, el chip traducido que
// espera su toque en la tarjeta de audiencia. Se borra al aceptar o
// descartar el chip (o al agotarse la descripción sin mapeo).
db.exec(`CREATE TABLE IF NOT EXISTS ads_otra_gente (
  user_id INTEGER PRIMARY KEY,
  resumen TEXT DEFAULT '',
  chip_json TEXT DEFAULT '',
  creado TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS ad_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'topup',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  balance_after INTEGER NOT NULL DEFAULT 0,
  ref TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// (LOTE FEE-IMPULSAR) Fee de gestión de Posty (10% de la pauta) cobrado
// aparte, con la tarjeta guardada del cliente, SOLO cuando la campaña
// quedó corriendo (ver ads-fee.js). Una fila por campaña (campana_ref
// UNIQUE = la idempotencia del cobro): estado 'cobrado' |
// 'pendiente_fallo' | 'sin_medio' — los dos últimos son el registro
// auditable que mira el equipo cuando la campaña corre y el fee no
// salió. El mismo DDL vive en ads-fee.js (ensureFeeSchema) para que el
// módulo sea autocontenido; este CREATE IF NOT EXISTS es la casa
// canónica del esquema.
db.exec(`CREATE TABLE IF NOT EXISTS ad_fees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campana_ref TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL DEFAULT '',
  adset_id TEXT NOT NULL DEFAULT '',
  post_id INTEGER,
  pauta_cents INTEGER NOT NULL DEFAULT 0,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  moneda TEXT NOT NULL DEFAULT 'USD',
  estado TEXT NOT NULL DEFAULT 'pendiente_fallo',
  stripe_payment_intent TEXT NOT NULL DEFAULT '',
  stripe_customer TEXT NOT NULL DEFAULT '',
  intentos INTEGER NOT NULL DEFAULT 0,
  detalle TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS email_tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
)`);
// Email "3 ideas para tu Instagram" (frente #2 del playbook): suscriptores
// del newsletter semanal por rubro. La lógica vive en ideas-email.js
// (captura simple e inmediata — decisión de Valentino 2026-10-21: SIN
// doble opt-in; baja en un clic, job de lunes 9:00 ART). La migración de
// la tabla legada idea_subscribers corre en ensureIdeasTables() del
// módulo (al registrar las rutas en el boot y en cada alta/envío).
db.exec(`CREATE TABLE IF NOT EXISTS ideas_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  rubro TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'landing',
  business_name TEXT NOT NULL DEFAULT '',
  ig_handle TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  confirmed_at TEXT DEFAULT '',
  unsubscribed_at TEXT DEFAULT '',
  last_edition INTEGER NOT NULL DEFAULT 0,
  last_sent_at TEXT DEFAULT ''
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_ideas_subs_status ON ideas_subscribers(status, rubro)`); } catch (e) {}
// Lista de espera de la CUENTA REGRESIVA CORTADA (decisión Valentino 26/10):
// 29–31/1/2027 SOLO lista de espera. Registro durable y separado del
// newsletter (ideas_subscribers): quien se suma acá NO recibe el email de
// ideas de los lunes. No se envía nada a ningún destino: el destino de
// estos emails queda pendiente de Valentino. Sin posición ni conteo.
db.exec(`CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  lang TEXT NOT NULL DEFAULT 'es',
  source TEXT NOT NULL DEFAULT 'lista-espera',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`ALTER TABLE users ADD COLUMN mp_preapproval_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN media_type TEXT DEFAULT 'image'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN source_topic TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN source_angle TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN brand_logo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN brand_colors TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN brand_font TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN favorite_styles TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN last_ig_user_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (Frente 4b) Marca de revocación IG por desautorización de Meta (timestamp + motivo).
try { db.exec(`ALTER TABLE settings ADD COLUMN ig_revoked_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE settings ADD COLUMN ig_revoked_reason TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE CONTROL-STORIES v1544) Interruptor de historias automáticas por
// cuenta: 1 (o NULL/fila vieja sin la columna leída con COALESCE) = el
// comportamiento de siempre (las automáticas nacen con el autopiloto);
// 0 = dailyStories y generateWeekExtras no generan historias para la
// cuenta. Las historias manuales NO se bloquean con este interruptor.
try { db.exec(`ALTER TABLE settings ADD COLUMN stories_auto INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }

db.exec(`
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'photo',
  thumb_path TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_assets_user ON assets(user_id, kind);
`);
try { db.exec(`ALTER TABLE assets ADD COLUMN album_tag TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN thumb_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN album_quality TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// LOTE SUBIR-FOTO-TODO: elección del cliente por foto subida
// ('guardar' = Solo guardarla | 'semana' = Usarla en la semana |
//  'armar' = Que Posty lo arme | 'despues' = Decido después | '' = sin decidir).
// Sin elección, nunca se crea un posteo solo por subir.
try { db.exec(`ALTER TABLE assets ADD COLUMN upload_choice TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// LOTE SUBIR-FOTO-TODO: corrección del cliente a lo que Posty ve en la foto.
try { db.exec(`ALTER TABLE assets ADD COLUMN album_vision TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE A MEJORAS-INICIO · ítem 4) Huella sha256 del archivo: dos subidas
// de la misma foto tienen distinto file_path pero la misma huella; el
// dedupe del álbum y el DELETE por huella la usan.
try { db.exec(`ALTER TABLE assets ADD COLUMN content_hash TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (media-cliente-3, reparación DB fresca: estos ALTERs también viven
// antes del CREATE TABLE assets; acá sí corren siempre.)
try { db.exec(`ALTER TABLE assets ADD COLUMN producto TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN favorito INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE assets ADD COLUMN permiso_testimonio INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
db.exec(`
CREATE TABLE IF NOT EXISTS staging_sesiones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id INTEGER NOT NULL,
  producto TEXT NOT NULL DEFAULT '',
  estilo TEXT NOT NULL DEFAULT '',
  paleta TEXT NOT NULL DEFAULT '',
  es_mueble_venta INTEGER NOT NULL DEFAULT 0,
  escenas_json TEXT NOT NULL DEFAULT '',
  carrusel_json TEXT NOT NULL DEFAULT '',
  elegida INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_staging_user ON staging_sesiones(user_id);
`);

try { db.exec(`ALTER TABLE assets ADD COLUMN permiso_nota TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (v237) gate de calidad del material del cliente: issues separados por coma ('oscura,movida,baja-res,cortada'), 'ok', u 'orientacion=…' en videos

// Demo pública: rate limit de generaciones por IP por día (5/día)
db.exec(`
CREATE TABLE IF NOT EXISTS demo_usage (
  ip TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip, day)
);
`);

// Prueba completa: una sola vez por IP (sin registro)
db.exec(`
CREATE TABLE IF NOT EXISTS trial_usage (
  ip TEXT PRIMARY KEY,
  used_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Prueba completa: cache de la semana generada, clave por @ de Instagram (72h).
// Si el mismo @ vuelve dentro de 3 días, ve su semana al instante sin
// regenerar (no gasta IA). Reemplaza al bloqueo permanente por IP.
db.exec(`
CREATE TABLE IF NOT EXISTS trial_cache (
  ig TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);
// Email del lead de la prueba (abandono de trial, 2026-09-30): el visitante
// puede dejar su email en la pantalla de resultados; si no se registra en
// ~24h, recibe UN solo aviso de que su semana sigue guardada.
try { db.exec(`ALTER TABLE trial_cache ADD COLUMN email TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE trial_cache ADD COLUMN abandon_sent INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Salida con regalo de /prueba (pieza 5, 2026-10-22): el visitante pide que
// le mandemos SUS posteos por email. gift_state: '' sin pedido · 'queued'
// capturado y en cola (el envío sale cuando haya RESEND_API_KEY) · 'sent'.
try { db.exec(`ALTER TABLE trial_cache ADD COLUMN gift_state TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Aviso «tu posteo de mañana está listo» (LOTE POST-WOW v929): un envío por
// posteo de prueba revelado. La marca vive acá (ig, post_id), no en
// trial_cache: el dedup es por posteo, no por lead.
try { db.exec(`CREATE TABLE IF NOT EXISTS trial_post_ready_sent (ig TEXT NOT NULL, post_id INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (ig, post_id))`); } catch (e) { /* ya existe */ }
try { db.exec(`CREATE TABLE IF NOT EXISTS primer_posteo_email_sent (user_id INTEGER NOT NULL, post_id INTEGER NOT NULL, sent_at INTEGER NOT NULL, PRIMARY KEY (user_id))`); } catch (e) { /* ya existe */ }

// Candado de prueba (pieza 8, 2026-10-22 · módulo trial-lock.js): un mismo
// negocio (@ o dominio normalizados) no regenera una prueba por 90 días.
// Guarda el snapshot de la prueba para que la vuelta muestre "tu semana
// sigue acá" sin gastar IA. ESTADO DE PRODUCTO anti-abuso: esta tabla y su
// allowlist quedan EXENTAS del reseteo por época del analytics (la época
// limpia medición, no reglas de producto — mismo criterio que el ledger
// de costos de IA).
db.exec(`
CREATE TABLE IF NOT EXISTS trial_locks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ig TEXT,
  domain TEXT,
  business TEXT DEFAULT '',
  lang TEXT DEFAULT 'es',
  payload TEXT,
  generated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_locks_ig ON trial_locks(ig, generated_at);
CREATE INDEX IF NOT EXISTS idx_trial_locks_domain ON trial_locks(domain, generated_at);
CREATE TABLE IF NOT EXISTS trial_lock_allowlist (
  value TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'ig',
  note TEXT DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, value)
);
`);
// Semilla de la allowlist: las cuentas de marca (administrable: agregar
// filas acá o por TRIAL_LOCK_ALLOWLIST; nunca se bloquean a sí mismas).
try {
  const seedLockAllow = db.prepare(`INSERT OR IGNORE INTO trial_lock_allowlist (value, kind, note, created_at) VALUES (?, ?, ?, ?)`);
  seedLockAllow.run('posty.communitymanager', 'ig', 'cuenta de marca ES', Date.now());
  seedLockAllow.run('postycommunitymanager', 'ig', 'cuenta de marca EN', Date.now());
  seedLockAllow.run('postyhacetodo.com', 'domain', 'dominio propio', Date.now());
  seedLockAllow.run('postycommunitymanager.com', 'domain', 'dominio propio (nuevo)', Date.now());
} catch (e) { /* la allowlist también vive en código (trial-lock.js) */ }

// Reel de muestra con compuerta (pieza 7, 2026-10-22): un reel con guión
// (MOTION) por prueba, SOLO a pedido explícito del visitante. Cachea el
// resultado por identidad de negocio para no regenerar (ni gastar) dos
// veces; el tope diario de IA de la demo (costs.demoAiCapOk) gobierna.
db.exec(`
CREATE TABLE IF NOT EXISTS trial_sample_reels (
  ig TEXT PRIMARY KEY,
  video TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS carta_audio (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'es',
  script TEXT NOT NULL,
  script_hash TEXT NOT NULL,
  audio_file TEXT DEFAULT '',
  state TEXT NOT NULL DEFAULT 'pending',
  chars INTEGER DEFAULT 0,
  provider TEXT DEFAULT '',
  model TEXT DEFAULT '',
  voice TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
`);

// Eliminación de datos (requerido por Meta): solicitudes vía signed_request
db.exec(`
CREATE TABLE IF NOT EXISTS ig_avatar_cache (
  username TEXT PRIMARY KEY,
  pic_url TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS deletion_requests (
  code TEXT PRIMARY KEY,
  meta_user_id TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- (Frente 4b) Desautorización de Meta: un evento por intento del callback
-- /api/meta/deauthorize (meta-deauthorize.js) + marca de revocación en
-- settings. Baja lógica: los datos del cliente nunca se borran acá.
CREATE TABLE IF NOT EXISTS meta_deauthorize_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meta_user_id TEXT DEFAULT '',
  user_id INTEGER,
  status TEXT NOT NULL DEFAULT '',
  reason TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meta_deauth_meta ON meta_deauthorize_events(meta_user_id, created_at);
-- (Frente 4b) Respuestas a hola@ clasificadas por el lector (hola-inbox.js):
-- interes/consulta/negativa/otro + envío asociado (carta|toque). Solo lectura.
CREATE TABLE IF NOT EXISTS hola_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_key TEXT NOT NULL UNIQUE,
  from_email TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  received_at TEXT DEFAULT '',
  excerpt TEXT DEFAULT '',
  classification TEXT NOT NULL DEFAULT 'otro',
  signals TEXT DEFAULT '',
  linked_kind TEXT DEFAULT '',
  linked_ref TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hola_replies_cls ON hola_replies(classification, created_at);
CREATE TABLE IF NOT EXISTS nudges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT '',
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nudges_user ON nudges(user_id, sent_at);
`);

// Loop inteligente fase 1: señales del cliente por posteo (qué le gustó y qué no)
// client_signal: approved (salió sin cambios) | edited (lo editó antes) | rejected (lo canceló/eliminó o 👎)
db.exec(`
CREATE TABLE IF NOT EXISTS post_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  idea_text TEXT DEFAULT '',
  template TEXT DEFAULT '',
  caption_style TEXT DEFAULT '',
  caption TEXT DEFAULT '',
  hashtags TEXT DEFAULT '',
  scheduled_for TEXT DEFAULT '',
  rubro TEXT DEFAULT '',
  client_signal TEXT NOT NULL DEFAULT 'approved',
  week_key TEXT DEFAULT '',
  UNIQUE(user_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_signals_user_week ON post_signals(user_id, week_key);
-- (v322) ANALYTICS DE LANZAMIENTO: intervenciones rojo→verde (registro y
-- medición del rescate), carta del lunes del fundador, autopsia de bajas y
-- estructura del loop de aprendizaje (E: datos, sin UI que prometa de más).
CREATE TABLE IF NOT EXISTS health_interventions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, cause TEXT NOT NULL, play TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'abierta',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT, days_to_resolve REAL
);
CREATE TABLE IF NOT EXISTS founder_letters (
  week_key TEXT PRIMARY KEY, generated_at TEXT NOT NULL DEFAULT (datetime('now')),
  era TEXT NOT NULL DEFAULT 'launch', text TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS churn_autopsies (
  user_id INTEGER PRIMARY KEY, captured_at TEXT NOT NULL DEFAULT (datetime('now')),
  basis TEXT NOT NULL DEFAULT '', snapshot TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS piece_learning (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, week_key TEXT DEFAULT '',
  intent TEXT DEFAULT '', angle TEXT DEFAULT '', style_code TEXT DEFAULT '', template TEXT DEFAULT '',
  format TEXT DEFAULT '', hour TEXT DEFAULT '',
  reach INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS account_experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, week_key TEXT DEFAULT '',
  hypothesis TEXT NOT NULL DEFAULT '', result TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- (LOTE CEREBRO-CM 3/11) Tablas del cerebro: formato, tema, gusto,
-- tendencias, objetivo, UGC, A/B y temporada. Todas IF NOT EXISTS; los
-- módulos también las aseguran solos, así que un árbol viejo no rompe.
CREATE TABLE IF NOT EXISTS cm_semana (
  user_id INTEGER NOT NULL, week_key TEXT NOT NULL,
  tema TEXT DEFAULT '', siembra TEXT DEFAULT '', cierre TEXT DEFAULT '',
  origen TEXT DEFAULT '', formatos_json TEXT DEFAULT '[]',
  objetivo TEXT DEFAULT '', hora_recomendada INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, week_key)
);
CREATE TABLE IF NOT EXISTS cm_post_formato (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, formato TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_gusto (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL, senal TEXT NOT NULL DEFAULT '',
  tema TEXT DEFAULT '', angulo TEXT DEFAULT '', formato TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, post_id, senal)
);
CREATE TABLE IF NOT EXISTS cm_tendencias (
  id INTEGER PRIMARY KEY AUTOINCREMENT, rubro TEXT NOT NULL DEFAULT '',
  fecha TEXT NOT NULL DEFAULT '', tema TEXT NOT NULL DEFAULT '',
  fuente TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (rubro, fecha, tema)
);
CREATE TABLE IF NOT EXISTS cm_post_objetivo (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, objetivo TEXT DEFAULT '',
  week_key TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_ugc_permiso (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  cliente_ref TEXT DEFAULT '', asset_ref TEXT DEFAULT '',
  permiso TEXT NOT NULL DEFAULT 'no', medio TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_ab (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  tema TEXT DEFAULT '', gancho_a TEXT DEFAULT '', gancho_b TEXT DEFAULT '',
  post_id_a INTEGER, post_id_b INTEGER, ganador TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_temporada (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  fecha TEXT NOT NULL DEFAULT '', nombre TEXT NOT NULL DEFAULT '',
  rubro TEXT DEFAULT '', semana_planeada TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, fecha, nombre)
);
-- (LOTE CEREBRO-CM, piezas 11-14) Calidad, gancho, gente, secciones.
CREATE TABLE IF NOT EXISTS cm_post_calidad (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, motivo TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_post_gancho (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, gancho TEXT DEFAULT '',
  tipo TEXT DEFAULT 'texto',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_gente_permiso (
  user_id INTEGER PRIMARY KEY, permiso TEXT NOT NULL DEFAULT 'no',
  medio TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cm_secciones (
  user_id INTEGER NOT NULL, dia_idx INTEGER NOT NULL,
  nombre TEXT NOT NULL DEFAULT '', detalle TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, dia_idx)
);
CREATE TABLE IF NOT EXISTS cm_post_seccion (
  post_id INTEGER PRIMARY KEY, user_id INTEGER, seccion TEXT DEFAULT '',
  week_key TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_signals_signal ON post_signals(user_id, client_signal);
CREATE TABLE IF NOT EXISTS milestones_seen (
  user_id INTEGER NOT NULL,
  milestone INTEGER NOT NULL,
  seen_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, milestone)
);
CREATE TABLE IF NOT EXISTS pillars_cache (
  user_id INTEGER PRIMARY KEY,
  month_key TEXT DEFAULT '',
  pillars_json TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS recycled_posts (
  post_id INTEGER PRIMARY KEY,
  new_post_id INTEGER,
  created_at INTEGER
);
`);
// FASE 5 (2026-10-05): distingue la señal MANUAL del cliente de la auto-marcada
// por el scheduler (todo lo publicado sin veto se auto-marca 'approved' y
// diluye el taste). 0 = manual (o anterior), 1 = auto.
try { db.exec(`ALTER TABLE post_signals ADD COLUMN auto_signal INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// v182: style_code/tipo también DESPUÉS del CREATE — los ALTER de arriba
// (línea ~175) corren antes de que la tabla exista en una DB nueva y la
// tabla nacía sin estas columnas (mismo bug que assets en v181).
try { db.exec(`ALTER TABLE post_signals ADD COLUMN style_code TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE post_signals ADD COLUMN tipo TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }

// Referidos: cada usuario tiene su código; referred_by apunta al usuario que lo trajo
try { db.exec(`ALTER TABLE users ADD COLUMN referral_code TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN referred_by INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
// 50% off por referidos aplicado en MP (1 = la preapproval está al 50%). Idempotencia de revalidateReferralDiscount.
try { db.exec(`ALTER TABLE users ADD COLUMN referral_discount INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Términos y Condiciones v1.0: cuándo aceptó el Cliente en el alta (ISO). NULL = alta anterior al lote.
try { db.exec(`ALTER TABLE users ADD COLUMN terms_accepted_at TEXT DEFAULT NULL`); } catch (e) { /* ya existe */ }
// Nudge "te falta 1": 1 = ya se avisó (se envía una sola vez, idempotente).
try { db.exec(`ALTER TABLE users ADD COLUMN referral_nudge_sent INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// "Posty festeja tus wins": fecha (YYYY-MM-DD) del último festejo. Tope: 1 por día por usuario.
try { db.exec(`ALTER TABLE users ADD COLUMN last_win_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// PWA instalada en el teléfono (1 = instalada) y opt-out de emails semanales
try { db.exec(`ALTER TABLE users ADD COLUMN pwa_installed INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN email_opt_out INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Email de MercadoPago del usuario (puede diferir del email de la cuenta)
try { db.exec(`ALTER TABLE users ADD COLUMN mp_payer_email TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Festejo de primera publicación: 1 = ya se mostró (no repetir)
try { db.exec(`ALTER TABLE users ADD COLUMN publish_celebrated INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Misión de fotos semanal: 3 fotos concretas por semana (una fila por usuario/semana)
db.exec(`CREATE TABLE IF NOT EXISTS photo_missions (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  shots TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, week_key)
);`);

// Trial de 10 días: vencimiento de la prueba gratis (milisegundos epoch)
try { db.exec(`ALTER TABLE users ADD COLUMN trial_ends_at INTEGER`); } catch (e) { /* ya existe */ }
// Extensión manual de trial (soporte): si está vigente, manda sobre el clamp de TRIAL_DAYS
try { db.exec(`ALTER TABLE users ADD COLUMN trial_extended_until INTEGER`); } catch (e) { /* ya existe */ }
// (LOTE PRUEBA-CONECTA) Arranque del reloj de prueba: la columna guarda
// CUÁNDO arrancó el reloj (la conexión de Instagram de publicación).
// 0 = la cuenta nació pendiente y todavía no arrancó; las filas
// preexistentes ya arrancaron bajo el régimen anterior (el reloj corría
// desde el alta), así que su arranque es su created_at y el tope de
// política queda idéntico al de siempre.
try { db.exec(`ALTER TABLE users ADD COLUMN trial_started_at INTEGER`); } catch (e) { /* ya existe */ }
try {
  db.prepare(`UPDATE users SET trial_started_at = CAST(strftime('%s', created_at) AS INTEGER) * 1000
              WHERE trial_started_at IS NULL AND trial_ends_at IS NOT NULL
                AND created_at IS NOT NULL AND created_at != ''`).run();
} catch (e) { /* noop */ }
try { db.exec(`ALTER TABLE users ADD COLUMN mp_base_amount INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (LOTE SOCIOS-CHOFERES) Socio de origen del alta (código del socio chofer
// que trajo a la cuenta con su link/QR; '' = sin socio). Lo estampan las
// altas; el panel del socio y la vista admin leen de acá.
try { db.exec(`ALTER TABLE users ADD COLUMN ref_socio TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN mp_mult REAL DEFAULT 1`); } catch (e) { /* ya existe */ }
// (v285) Stripe — espejo de las columnas MP para el cobro US (USD): customer y
// suscripción del usuario + registro de eventos del webhook (idempotencia).
try { db.exec(`ALTER TABLE users ADD COLUMN stripe_customer_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT DEFAULT '',
  received_at INTEGER DEFAULT 0
)`);

// Registro permanente de cuentas de Instagram usadas (anti trial duplicado):
// un IG = una sola prueba gratis, aunque lo desconecten o borren la cuenta
try {
  db.exec(`
CREATE TABLE IF NOT EXISTS ig_registry (
  ig_user_id TEXT PRIMARY KEY,
  first_user_id INTEGER NOT NULL,
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
} catch (e) { /* ya existe */ }
// Cuentas de TikTok conectadas (Login Kit): tokens por usuario, espejo del
// patrón de IG en settings. El módulo tiktok.js queda inerte sin credenciales.
db.exec(`
CREATE TABLE IF NOT EXISTS tiktok_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tiktok_user_id TEXT DEFAULT '',
  username TEXT DEFAULT '',
  access_token TEXT DEFAULT '',
  refresh_token TEXT DEFAULT '',
  expires_at INTEGER DEFAULT 0,
  scope TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
// TikTok semanal opt-in (Lote 7): preferencia + registro de publicaciones
// automáticas. Sin TIKTOK_AUDITED=1 el camino automático no escribe nada.
db.exec(`
CREATE TABLE IF NOT EXISTS tiktok_optin (
  user_id INTEGER PRIMARY KEY,
  optin INTEGER DEFAULT 0,
  updated_at TEXT DEFAULT (datetime('now'))
);`);
db.exec(`
CREATE TABLE IF NOT EXISTS tiktok_publishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  post_id INTEGER,
  tiktok_publish_id TEXT DEFAULT '',
  status TEXT,
  privacy TEXT DEFAULT '',
  error TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);`);
// Cuentas de Google conectadas (Business Profile): tokens por usuario, espejo
// de tiktok_accounts. location_title guarda el título de la ficha (nombre del
// negocio en Google) para mostrarlo en Ajustes sin llamar a la API.
// El módulo google.js queda inerte sin GOOGLE_CLIENT_ID/SECRET.
db.exec(`
CREATE TABLE IF NOT EXISTS google_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  google_user_id TEXT DEFAULT '',
  email TEXT DEFAULT '',
  access_token TEXT DEFAULT '',
  refresh_token TEXT DEFAULT '',
  expires_at INTEGER DEFAULT 0,
  account_name TEXT DEFAULT '',
  location_name TEXT DEFAULT '',
  location_title TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
// Bandeja de reseñas de Google: espejo de comment_queue/dm_queue.
db.exec(`CREATE TABLE IF NOT EXISTS review_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  google_review_id TEXT NOT NULL UNIQUE,
  reviewer TEXT DEFAULT '',
  star_rating INTEGER DEFAULT 0,
  text TEXT DEFAULT '',
  suggested TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Chat consultor: historial persistente entre sesiones + idea cerrada pendiente
db.exec(`
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'user',
  text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chatmsg_user ON chat_messages(user_id, id);
-- (LOTE CHAT-MEJORAS · reacciones/fijados/editado/borrado) Meta por mensaje
-- del chat: reacción ('' | '❤️' | '👍'), fijado, editado y borrado suave.
-- La fila del mensaje NUNCA se borra físicamente (auditoría): el borrado
-- solo la oculta en el chat, la búsqueda y la carga.
CREATE TABLE IF NOT EXISTS chat_message_meta (
  message_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  reaction TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  edited INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_chatmsgmeta_user_pinned ON chat_message_meta(user_id, pinned);
-- (LOTE v873 · MEMORIA POR CLIENTE) Lo que Posty aprendió de cada
-- conversación del chat con un cliente (decisiones, preferencias,
-- correcciones, qué le gustó y qué no). La lee el generador ANTES de
-- generar (ideasInputFor / contentInputFor). ejemplo guarda el mensaje
-- del cliente que justificó la entrada, para auditarla. Tope 30 activas
-- por cliente (memoria-cliente.js desactiva las más viejas).
CREATE TABLE IF NOT EXISTS memoria_cliente (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'nota',
  texto TEXT NOT NULL,
  ejemplo TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_memoria_cliente_user ON memoria_cliente(user_id, active, created_at);
-- TRABAJOS ASÍNCRONOS DEL CHAT (LOTE v847 · imagen pedida que nunca llegó):
-- registro mínimo del trabajo creado por el SERVIDOR cuando arranca (no por
-- el texto de la IA): el estado visible en el hilo nace de acá y se salda
-- siempre (lista | fallo). Sin esta tabla, una promesa de imagen no tenía
-- ningún mecanismo detrás y quedaba en silencio.
CREATE TABLE IF NOT EXISTS trabajos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'chat_imagen',
  estado TEXT NOT NULL DEFAULT 'creando',
  post_id INTEGER,
  mensaje_id INTEGER,
  mensaje_final_id INTEGER,
  titulo TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  estimado_seg INTEGER NOT NULL DEFAULT 60,
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trabajos_user_estado ON trabajos(user_id, estado);
-- SUPERVISIÓN DEL CHAT (bamboo detrás de Posty — SIEMPRE, PARA TODOS):
-- un ítem abierto por usuario. La puerta (POST /api/ideas/chat) abre/adjunta;
-- el dictado (POST /api/admin/supervision/dictar) lo cierra como 'respondido'.
CREATE TABLE IF NOT EXISTS supervision_pendientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_msg_id INTEGER,
  texto TEXT NOT NULL DEFAULT '',
  mensajes INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  draft_text TEXT,
  draft_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  dictado_por TEXT,
  dictado_at TEXT,
  reply_msg_id INTEGER,
  caso_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_supervision_estado ON supervision_pendientes(estado, created_at);
CREATE INDEX IF NOT EXISTS idx_supervision_usuario ON supervision_pendientes(user_id, estado);
-- (v854 · OBSERVABILIDAD) Una fila por turno de chat con la decisión de la
-- puerta: 'retenido' | 'exento_adn' | 'apagado_off' | 'fallo_puerta'.
-- Sin este registro, un fallo silencioso es indistinguible de la puerta
-- apagada (caso user 12, 9/11: 22 mensajes, 0 retenidos, sin rastro).
CREATE TABLE IF NOT EXISTS supervision_decisiones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  decision TEXT NOT NULL DEFAULT '',
  detalle TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_supervision_decisiones_dia ON supervision_decisiones(created_at, decision);
CREATE INDEX IF NOT EXISTS idx_supervision_decisiones_usuario ON supervision_decisiones(user_id, created_at);
-- Mensajes proactivos de la IA (pedidos por chat, no tarjetas): 1 por tipo cada 7 días
CREATE TABLE IF NOT EXISTS proactive_asks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, kind)
);
-- LOTE REDISENO-R6: pregunta de los lunes, solo consultas. Un rango por
-- semana (lunes): '0' | '1-5' | '6-15' | '15+'. La lee Análisis (R3);
-- el chat solo pregunta y guarda. Sin respuesta no hay cero inventado.
CREATE TABLE IF NOT EXISTS weekly_consultas (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_key TEXT NOT NULL,
  rango TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, week_key)
);
CREATE TABLE IF NOT EXISTS chat_state (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  idea_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS business_dna (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  dna_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- FUNDAMENTO (v229): digest compilado del negocio (productos/servicios
-- reales, promos, temas de su feed, paleta, fuentes con fecha). Tabla
-- propia a propósito: el ADN sigue siendo la fuente editable por el
-- dueño; el digest es la foto derivada que consumen la prueba, la
-- conversión y el chequeo de pertenencia (ver client-digest.js).
CREATE TABLE IF NOT EXISTS client_digest (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  digest_json TEXT NOT NULL DEFAULT '{}',
  hash TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS style_rules (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_key TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, rule_key)
);
CREATE TABLE IF NOT EXISTS ig_visual_style (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile_json TEXT NOT NULL DEFAULT '',
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ig_caption_style (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile_json TEXT NOT NULL DEFAULT '',
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS client_briefs (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bio_raw TEXT DEFAULT '',
  bio_mined_json TEXT NOT NULL DEFAULT '{}',
  brief_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ig_analysis (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  summary TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Loop de ideas semanal (2026-10-18, v218): cada lunes Posty propone 2-3 ideas
-- por cliente desde señales reales (competencia / su ganador / calendario).
-- angle_key es la memoria: lo descartado o hecho no se repite por semanas.
CREATE TABLE IF NOT EXISTS posty_ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_key TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  angle_key TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  why TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'post',
  brief TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  post_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  acted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_posty_ideas_user ON posty_ideas(user_id, status, id);
CREATE INDEX IF NOT EXISTS idx_posty_ideas_angle ON posty_ideas(user_id, angle_key, created_at);
-- Posty pregunta (2026-10-19, v238): máximo 1 pregunta por semana y por
-- cuenta, sobre los huecos del fundamento (rubro sin confirmar, estrella
-- inferido, contradicción de precios, huecos del ADN). qkey es la
-- memoria: lo resuelto no vuelve por 42 días. Sin notificaciones nuevas:
-- vive en Schedule y en el reporte semanal (ver posty-questions.js).
CREATE TABLE IF NOT EXISTS posty_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_key TEXT NOT NULL DEFAULT '',
  qkey TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  texto TEXT NOT NULL DEFAULT '',
  opciones_json TEXT NOT NULL DEFAULT '[]',
  ref_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  respuesta TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  acted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_posty_questions_user ON posty_questions(user_id, status, id);
-- 📣 PRUEBA SOCIAL REAL (v370, showcase.js): el caso de cada cliente pago
-- que aceptó contar su historia en la home. UNA fila por cuenta, con el
-- consentimiento y su timestamp, el texto aprobado LITERAL, el posteo
-- elegido y la métrica con su fuente (publish_ledger) y fecha de cálculo.
-- Estados: watching (paga observada, reloj de elegibilidad corriendo) →
-- draft (dijo que sí, borrador a aprobar) → active (aprobado, público) /
-- declined (dijo que no dos veces) / revoked (baja voluntaria o la
-- cuenta dejó de estar paga: la historia no sobrevive a la relación).
-- Sin fila no hay caso: el admin solo puede mirar (no hay API de alta).
CREATE TABLE IF NOT EXISTS showcase_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'watching',
  first_paid_seen_at TEXT NOT NULL DEFAULT '',
  consent_at TEXT NOT NULL DEFAULT '',
  quote_text TEXT NOT NULL DEFAULT '',
  business_name TEXT NOT NULL DEFAULT '',
  rubro_label TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  post_id INTEGER NOT NULL DEFAULT 0,
  metric_type TEXT NOT NULL DEFAULT '',
  metric_value INTEGER NOT NULL DEFAULT 0,
  metric_source TEXT NOT NULL DEFAULT '',
  metric_at TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'es',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Caché semanal de la lectura pública de cada competidor (la misma maquinaria
-- de la prueba/auditoría; cadencia semanal, nada de scraping agresivo).
CREATE TABLE IF NOT EXISTS competitor_snapshots (
  handle TEXT PRIMARY KEY,
  data_json TEXT NOT NULL DEFAULT '',
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Equilibrio de grilla (v224): patrón visual de la grilla que el cliente YA
-- tiene (tendencias por columna + tablero), medido con estadísticas locales
-- de sus posteos publicados (grid-stats.py, USD 0). Caché semanal por
-- cuenta, misma cadencia que competitor_snapshots. data_json lleva el
-- patrón detectado y, cuando el pipeline lo aplica a una tanda, la marca
-- "applied" ({ week_key, line }) que alimenta la línea del reporte semanal.
CREATE TABLE IF NOT EXISTS grid_pattern_snapshots (
  user_id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL DEFAULT '',
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Dirección de feed (v332): la composición de cada semana contra la
-- grilla real del cliente, decidida por el director de feed
-- (feed-director.js, lógica pura; el cableado es composeWeekFeed en
-- server.js). data_json lleva el orden de publicación compuesto, la
-- familia/rol de cada pieza con su porqué, las decisiones de portada de
-- los videos y las marcas de las piezas que pelean más allá de lo
-- reparable por orden — para que la vista de posteos del fundador y el
-- "por qué" del cliente lo puedan mostrar después.
CREATE TABLE IF NOT EXISTS feed_compositions (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, week_key)
);
-- Medición de gasto de IA por función (palanca anti-quemado): cada llamada a
-- OpenAI loguea tokens reales (usage.*), modelo y feature. Sirve para saber
-- mañana el culpable exacto; no es facturación.
CREATE TABLE IF NOT EXISTS api_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  user_id INTEGER,
  feature TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  in_tokens INTEGER NOT NULL DEFAULT 0,
  out_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  images INTEGER NOT NULL DEFAULT 0,
  est_cost_usd REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_api_costs_ts ON api_costs(ts);
CREATE INDEX IF NOT EXISTS idx_api_costs_feature ON api_costs(feature, ts);
-- Rate limits por usuario/día (server-side, persistente).
CREATE TABLE IF NOT EXISTS ai_rate (
  user_id INTEGER NOT NULL,
  feature TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, feature, day)
);
-- Fotos que el modelo ya vio (para no reenviar el contenido pesado en cada mensaje).
CREATE TABLE IF NOT EXISTS chat_seen_photos (
  user_id INTEGER NOT NULL,
  photo_hash TEXT NOT NULL,
  last_sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, photo_hash)
);
`);
// (LOTE PEDIDO-CHAT-SE-EJECUTA) Contexto de hilo de un trabajo del chat:
// '' = hilo principal; 'post' = el resultado se asienta en el hilo del
// posteo (hilo='post' + post_id), visible en el conserje.
try { db.exec(`ALTER TABLE trabajos ADD COLUMN hilo TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE TEXTO-EN-IMAGEN) Tipo de cambio de un trabajo chat_cambio: la
// clave del catálogo PZ_CAMBIO_TIPOS que lo creó ('texto_en_imagen',
// 'sin_texto'); '' = el rehacer genérico histórico. El runner despacha
// por este campo: un tipo nuevo no toca el carril de siempre.
try { db.exec(`ALTER TABLE trabajos ADD COLUMN cambio_tipo TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE CHAT-678 · 6 y 7) Posteo compartido al chat (post_id) y grupo de
// fotos del mensaje (photos_json: ["/media/..."]): viajan con el mensaje
// para que el chat los muestre y Posty sepa de qué posteo se habla.
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN post_id INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN photos_json TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE CAPTION-BOTONES) Propuesta de caption nuevo en el chat: el mensaje
// de Posty que propone un caption lleva el posteo y el texto propuesto, para
// que «Me gusta así» lo aplique aunque el cliente recargue. caption_estado:
// '' = pendiente, 'gusta' = aceptado, 'cambiar' = pidió cambio. Van ACÁ,
// fuera del db.exec de arriba (dentro del template literal rompería la
// sintaxis) y DESPUÉS del CREATE TABLE (en DB nueva, antes del CREATE el
// ALTER falla en silencio).
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN caption_post_id INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN caption_text TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN caption_estado TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE VOZ-TRANSCRIPCION) Feedback útil/no útil de la transcripción de una
// nota de voz, por mensaje: '' = sin responder, 'util' = estuvo bien,
// 'no_util' = no se entendió. Lo escribe el endpoint
// POST /api/ideas/chat/transcript-feedback. Sirve para medir cuántas
// transcripciones salen mal, sin un sistema de métricas aparte. El ALTER
// vive ACÁ (después del CREATE TABLE de chat_messages), no arriba con los
// otros: en una DB nueva la tabla todavía no existe arriba y el ALTER
// fallaba en silencio.
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN transcript_feedback TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE VIDEO-EDICION-AVISOS) Cita al responder deslizando: el mensaje que
// responde a otro guarda a quién (reply_to) y el texto citado (reply_text,
// snapshot máx 300). El ALTER vive ACÁ (después del CREATE TABLE de
// chat_messages), no arriba con los otros: en una DB nueva la tabla todavía
// no existe arriba y el ALTER fallaba en silencio.
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN reply_to INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN reply_text TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE TAB-SUBIR-VOZ) Hilo de la tira de voz: '' = historial general de
// siempre · 'post' = hilo bajo un posteo (post_id) · 'semana' = hilo de
// la semana (post_id = 0). Sin esto, las notas de la tira se mezclarían
// con el historial general y no vivirían bajo su posteo.
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN hilo TEXT NOT NULL DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE RESPUESTA-HILO-IDEA · 23/11) El vínculo mensaje↔idea de la
// tarjeta «¿Tenés una idea?» de Subir: la idea deja de ser un ticket
// suelto y pasa a ser un HILO que se sigue en el mismo lugar. Cada
// seguimiento del cliente y cada respuesta del operador dentro de la
// conversación de UNA idea lleva su idea_id (subir_ideas.id); el
// mensaje que abre la idea se enlaza por subir_ideas.message_id, como
// siempre. NULL = mensaje ajeno a las ideas (todo el resto del chat,
// intacto). El ALTER vive ACÁ, después del CREATE TABLE, como los
// demás de esta tabla.
try { db.exec(`ALTER TABLE chat_messages ADD COLUMN idea_id INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_chatmsg_idea ON chat_messages (idea_id, id)`); } catch (e) { /* índice opcional */ }
// (LOTE CHAT-MUSE) Limpieza única: filas de assistant con texto «…»
// (artefacto del tipeo viejo). Idempotente: tras la primera pasada no
// queda ninguna; la guarda pzChatSaveReply impide que vuelvan a nacer.
try { db.exec(`DELETE FROM chat_messages WHERE role = 'assistant' AND trim(text) = '…'`); } catch (e) { /* tabla aún no creada */ }
// (v236) Fecha de la efeméride atada a la idea (solo source='calendar'):
// es la que manda el vencimiento — una idea de fecha que ya pasó expira
// sola al leerse y su "why" jamás se muestra mintiendo en presente.
try { db.exec(`ALTER TABLE posty_ideas ADD COLUMN eph_date TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try {
  db.exec(`INSERT OR IGNORE INTO ig_registry (ig_user_id, first_user_id)
           SELECT ig_user_id, user_id FROM settings
           WHERE ig_user_id IS NOT NULL AND ig_user_id != ''`);
} catch (e) { /* noop */ }

// Backfill: usuarios en trial sin fecha de vencimiento → 10 días desde hoy
try {
  db.prepare(`UPDATE users SET trial_ends_at = ? WHERE (plan_status IS NULL OR plan_status = 'trial') AND trial_ends_at IS NULL`)
    .run(Date.now() + 10 * 24 * 3600 * 1000);
} catch (e) { /* noop */ }

// Backfill: códigos de referido para usuarios existentes
try {
  const rcrypto = require('crypto');
  const used = new Set(
    db.prepare(`SELECT referral_code FROM users WHERE referral_code IS NOT NULL AND referral_code != ''`)
      .all().map((r) => r.referral_code)
  );
  const missing = db.prepare(`SELECT id FROM users WHERE referral_code IS NULL OR referral_code = ''`).all();
  const upd = db.prepare(`UPDATE users SET referral_code = ? WHERE id = ?`);
  for (const u of missing) {
    let code;
    do { code = rcrypto.randomBytes(4).toString('hex'); } while (used.has(code));
    used.add(code);
    upd.run(code, u.id);
  }
} catch (e) { console.error('[posta] backfill referral_code:', e.message); }

// Rachas: semanas consecutivas armando la semana (píldora, celebraciones, emails)
db.exec(`
CREATE TABLE IF NOT EXISTS streaks (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  last_week TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL DEFAULT 0,
  fed_at INTEGER NOT NULL DEFAULT 0
);
`);
// Migración 2026-09-28: la racha vence a las 72h sin publicar → columna fed_at.
// Backfill: las rachas vivas reciben 72h de gracia desde el deploy.
try { db.exec(`ALTER TABLE streaks ADD COLUMN fed_at INTEGER NOT NULL DEFAULT 0`); } catch (e) {}
try { db.exec(`UPDATE streaks SET fed_at = ${Date.now()} WHERE current > 0 AND fed_at = 0`); } catch (e) {}

// Backfill: timezone vacío → default
try { db.exec(`UPDATE settings SET timezone='America/Argentina/Buenos_Aires' WHERE timezone IS NULL OR timezone=''`); } catch (e) {}

// Track B: análisis profundo de Instagram ("Conocer al cliente a fondo").
// learnings_json = {top_temas[], mejor_formato, patrones[], resumen} por usuario.
db.exec(`
CREATE TABLE IF NOT EXISTS content_learnings (
  user_id INTEGER PRIMARY KEY,
  learnings_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Migración 2026-09-29 ("Conocer al cliente a fondo"): estrategia de cada posteo
// ("por qué este posteo vende para este negocio"), generada junto con la idea.
try { db.exec(`ALTER TABLE posts ADD COLUMN strategy_why TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }

// "Primera semana con rueditas" (2026-09-29): los primeros borradores de cada
// cliente pasan por revisión (humana o por agente) antes de ser visibles.
// needs_review=1 => el borrador existe pero el cliente no lo ve todavía.
try { db.exec(`ALTER TABLE posts ADD COLUMN needs_review INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN script TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN training_wheels INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN posty_welcomed INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN client_name TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN media_asked_at INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Fix auditoría #2 (2026-09-30): cuántos posteos trajo la importación de la
// semana de /prueba. NULL = el usuario no vino de /prueba con @; 0 = vino pero
// la importación trajo 0 (cache vencido / payload roto → el welcome dice la
// verdad y ofrece rearmarla en 1 tap); >0 = posteos importados (continuidad).
try { db.exec(`ALTER TABLE users ADD COLUMN trial_import_n INTEGER`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN cancel_reason TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN utm_source TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN utm_campaign TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Gasto en ads (carga manual): para CAC cuando se prenda publicidad.
// Gastos fijos mensuales del negocio (Railway, dominio, etc.) — los carga el
// admin desde el Panel (v170) para calcular el neto en limpio. Arranca vacía:
// NUNCA se siembra un número inventado.
db.exec(`CREATE TABLE IF NOT EXISTS admin_fixed_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL DEFAULT '',
  amount_ars REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
db.exec(`CREATE TABLE IF NOT EXISTS ad_spend (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  campaign TEXT DEFAULT '',
  amount_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Push notifications (Web Push / VAPID): suscripciones por dispositivo.
db.exec(`CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  keys_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now'))
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id)`); } catch (e) { /* ya existe */ }

// Golden examples: posteos APROBADOS en revisión (tal cual quedaron tras la
// edición). El generador los usa como few-shot para "seguir haciéndolos así".
db.exec(`CREATE TABLE IF NOT EXISTS golden_examples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER DEFAULT 0,
  caption TEXT NOT NULL DEFAULT '',
  visual_brief TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_golden_user ON golden_examples(user_id, created_at)`); } catch (e) { /* ya existe */ }

// "Posty te avisa" (2026-09-30): aprobación de posteos por notificación.
// notify_at/notified = aviso de aprobación enviado 3h antes de la hora programada.
// approval = pending (esperando) | approved (el cliente lo aprobó) |
//            auto (salió solo, fuera de la primera semana) | rejected (el cliente lo canceló).
try { db.exec(`ALTER TABLE posts ADD COLUMN notify_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN notified INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN approval TEXT DEFAULT 'pending'`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN approved_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// "Posty festeja tus wins" (2026-09-30): 1 = este posteo ya fue festejado (no repetir).
try { db.exec(`ALTER TABLE posts ADD COLUMN celebrated INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// 🎉 Festejo de wins EN EL CHAT (2026-09-30): 1 = este posteo ya recibió su
// festejo de win en el chat (celebrateWinsChat en scheduler.js). No repetir jamás.
try { db.exec(`ALTER TABLE posts ADD COLUMN win_celebrated INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// 📊 Tus números (2026-09-30): último conteo de seguidores traído de IG
// (si la API falla, se muestra este caché en vez de un cero mentiroso).
try { db.exec(`ALTER TABLE users ADD COLUMN ig_followers INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Primera publicación del usuario: marca el inicio de su "primera semana"
// (durante esos 7 días los posteos requieren aprobación explícita).
try { db.exec(`ALTER TABLE users ADD COLUMN first_post_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Paywall (2026-09-30): email "mañana se termina tu prueba" — 1 = ya enviado
// (un solo intento; el cron lo setea ANTES de enviar, anti-spam).
try { db.exec(`ALTER TABLE users ADD COLUMN trial_expiry_email_sent INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Paywall (2026-09-30, fix auditoría #1): el scheduler pausa los posteos de
// quien no tiene plan activo ni trial vigente y avisa UNA vez en el chat.
// trial_pause_notified = 1 → ya avisado (se setea ANTES de insertar el mensaje,
// anti-spam ante doble corrida); se resetea a 0 cuando reactiva su plan, por
// si vuelve a vencer alguna vez.
try { db.exec(`ALTER TABLE users ADD COLUMN trial_pause_notified INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Magia de primera apertura (2026-09-30):
// - source: origen del posteo ('trial' = importado de /prueba por importTrialWeek).
//   Es el marcador confiable de "semana importada de la prueba" (antes no
//   había columna de origen; importTrialWeek solo dejaba el prefijo
//   image_path '/media/trial-').
// - client_photo: 1 = el diseño de este posteo usa una FOTO REAL del cliente
//   (subida en /prueba o por rediseño), detectado en el import desde
//   out.design.posts[i].photo ({userPhoto:true} o dataURL); 0 = foto de stock
//   o generado. Sirve la heurística de first_pick.
try { db.exec(`ALTER TABLE posts ADD COLUMN source TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN client_photo INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN image_prompt TEXT`); } catch (e) { /* ya existe */ } // prompt exacto que generó la imagen (medición prompt↔alcance)
// (v330) Metadatos de generación por imagen: avatar_protagonist=1 cuando la
// pieza nació con la referencia del avatar/protagonista efectivamente
// viajando (concept-shot con CHARACTER LOCK). Lo escribe el generador al
// producir la imagen y lo lee la historia gemela para NO estampar el
// medallón con ese mismo avatar (Posty no se repite en la pieza).
try { db.exec(`CREATE TABLE IF NOT EXISTS image_meta (media_path TEXT PRIMARY KEY, avatar_protagonist INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`); } catch (e) { console.error('[db] image_meta:', e.message); }
try { db.exec(`ALTER TABLE posts ADD COLUMN digest_hash TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // FUNDAMENTO (v229): hash del client_digest con el que nació la pieza (sufijo ':sin-ancla' si no pasó el chequeo de pertenencia) — el loop de calidad mide % de piezas con ancla por semana
try { db.exec(`ALTER TABLE posts ADD COLUMN sales_intent TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // CEREBRO COMERCIAL (v232): intención de venta declarada con la que nació la pieza (venta/reserva/consulta/prueba/autoridad)
try { db.exec(`ALTER TABLE posts ADD COLUMN sales_angle TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // CEREBRO COMERCIAL (v232): ángulo de venta de la pieza — el sistema de aprendizajes agrega rendimiento por ángulo y la semana siguiente prefiere los ganadores de ESTE negocio
// Backfill: filas importadas antes de esta migración (source='') se marcan
// 'trial' por el prefijo de image_path que solo escribe importTrialWeek.
// client_photo queda en 0 para esas filas (no se puede determinar a posteriori
// con confianza: el trial_cache expira a las 72h y no está linkeado al user).
try { db.exec(`UPDATE posts SET source = 'trial' WHERE (source IS NULL OR source = '') AND image_path LIKE '/media/trial-%'`); } catch (e) { /* columna aún no existe */ }
// Magic link (login sin contraseña, 2026-09-30): tokens de un solo uso,
// 15 minutos de vida. payload = JSON con trial_ig, ref, utm y trial_profile.
db.exec(`CREATE TABLE IF NOT EXISTS magic_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER,
  expires_at INTEGER,
  used INTEGER DEFAULT 0
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_magic_tokens_email ON magic_tokens(email, created_at)`); } catch (e) { /* ya existe */ }

// (P0 2026-10-24) Registro DURABLE de envíos de email: cada intento que pasa
// por email.js sendEmail deja su fila (sent / rejected / skipped / error /
// not_attempted) con el motivo literal del proveedor. Antes el rechazo de
// Resend vivía solo en console.error (logs efímeros de Railway) y el alta
// fallaba en silencio. Lectura: GET /api/admin/email-log.
db.exec(`CREATE TABLE IF NOT EXISTS email_send_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  to_email TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  from_addr TEXT DEFAULT '',
  status TEXT DEFAULT '',
  http_status INTEGER,
  provider_id TEXT DEFAULT '',
  error TEXT DEFAULT ''
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_email_send_log_ts ON email_send_log(ts)`); } catch (e) { /* ya existe */ }

// (LOTE CONSERJE-EMAILS) Registro de envíos del PROGRAMA de representantes
// (la salida de la casa, no el correo del producto): una fila por email del
// programa ACEPTADO por Resend. Contrato de escritura: lo alimenta el camino
// de envío de representantes cuando arranque (el re-cableado que manda con
// RESEND_API_KEY_REPRESENTANTES registra acá cada envío aceptado, con el
// mismo criterio que email_send_log: ts en ms). Hoy NADA escribe en esta
// tabla — el envío del programa desde el servidor todavía no existe — así
// que el conteo del mes es 0, el número real. Lectura: GET
// /api/admin/conserje/emails-mes. NO mezclar con email_send_log (correo del
// producto y de clientes) ni con venty_email_envios (envíos de clientes
// Venty): son tres familias distintas y el número del Conserje es SOLO el
// del programa.
db.exec(`CREATE TABLE IF NOT EXISTS programa_email_envios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  to_email TEXT DEFAULT '',
  from_addr TEXT DEFAULT '',
  provider_id TEXT DEFAULT ''
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_programa_email_envios_ts ON programa_email_envios(ts)`); } catch (e) { /* ya existe */ }

// 4 PUNTOS (2026-10-02): autopiloto + proactivo + insights + resumen semanal.
// Filtro de calidad: score 0-100 y detalle de checks en JSON.
try { db.exec(`ALTER TABLE users ADD COLUMN autopilot_enabled INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN proactive_enabled INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN quality_score INTEGER DEFAULT NULL`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN quality_checks TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN auto_published INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Engagement para insights ("te muestro que funciona").
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_likes INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_comments INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_reach INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN insights_updated_at TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Aviso pre-autopiloto (2026-10-02): push 30 min antes de publicar solo.
try { db.exec(`ALTER TABLE posts ADD COLUMN autopilot_notified INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Autopiloto graduado (2026-10-02): se desbloquea a las 10 aprobaciones limpias.
try { db.exec(`ALTER TABLE users ADD COLUMN clean_approvals INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN autopilot_offered INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Proactivo estratégico: flag para no repetir el aviso de trial.
try { db.exec(`ALTER TABLE users ADD COLUMN proactive_trial_warned INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// 6 FUNCIONALIDADES (2026-10-03):
// 1. Horarios óptimos: mejor hora para publicar según audiencia.
try { db.exec(`ALTER TABLE users ADD COLUMN best_hour INTEGER DEFAULT 10`); } catch (e) { /* ya existe */ }
// 3. Banco de ideas: guardar ideas para después.
db.exec(`CREATE TABLE IF NOT EXISTS idea_bank (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  angle TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  used INTEGER DEFAULT 0
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_idea_bank_user ON idea_bank(user_id, used)`); } catch (e) {}
// 5. Test A/B: dos captions por posteo, se trackea el ganador.
try { db.exec(`ALTER TABLE posts ADD COLUMN user_stopped INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Freno a nivel CUENTA (fix v275, 2026-10-20): el stop administrativo marca
// users.publishing_stopped=1 y NINGÚN flujo automático programa posteos de
// esa cuenta (aunque un posteo puntual no tenga la marca user_stopped)
// hasta que el dueño mismo reanude programando/aceptando.
try { db.exec(`ALTER TABLE users ADD COLUMN publishing_stopped INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Flag de hold a nivel usuario (M185-hold, v864): una cuenta en hold NUNCA es
// barrida por el sweep dominical ni avisada con «tu semana está lista»,
// aunque su trial siga vigente. Default 0: nadie cambia de comportamiento
// sin que el equipo lo prenda (mismo patrón que publishing_stopped/concierge).
// hold_reason documenta el porqué operativo (ej. «M83: caso Mili»).
try { db.exec(`ALTER TABLE users ADD COLUMN hold INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN hold_reason TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// MODO CONSERJE (lote conserje, base v697): users.concierge=1 pausa el
// cerebro automático para ese cliente — su mensaje va a la consola y lo
// responde el equipo como Posty. Default 0: nadie cambia de
// comportamiento sin que el equipo lo prenda.
try { db.exec(`ALTER TABLE users ADD COLUMN concierge INTEGER NOT NULL DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN caption_b TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN cover_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (v332) portada elegida/graduada por el director de feed para posteos de video: el video no se toca, la portada es la superficie que toca la grilla
try { db.exec(`ALTER TABLE posts ADD COLUMN cover_origin TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (Tanda feed 6C · ítem 6) origen de la portada: 'frame@<segundos>' cuando la eligió el dueño desde el selector (captura de SU video); el director de feed no pisa una portada con este origen
try { db.exec(`ALTER TABLE posts ADD COLUMN cover_pos INTEGER DEFAULT 50`); } catch (e) { /* ya existe */ } // (Tanda feed 6C · ítem 6) encuadre vertical de la portada en la grilla: object-position vertical 0–100 (0=arriba, 50=centro, 100=abajo)
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_cover_path TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (LOTE PORTADA-ESPEJO) portada VIGENTE de Instagram de un posteo de video ya publicado, localizada en /media: es la que manda en la grilla (la que el dueño eligió en IG); la sincroniza ig-cover-sync en el refresco de la home
try { db.exec(`ALTER TABLE posts ADD COLUMN ig_cover_src TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (LOTE PORTADA-ESPEJO) thumbnail_url remoto vigente del que salió ig_cover_path: si Instagram devuelve otro, la portada cambió y se re-localiza
try { db.exec(`ALTER TABLE posts ADD COLUMN ab_winner TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN overlay_text TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (CONTENIDO-FOTO) texto exacto sobre la foto
try { db.exec(`ALTER TABLE posts ADD COLUMN overlay_zone TEXT DEFAULT 'top'`); } catch (e) { /* ya existe */ } // (CHAT-EDITA) posición del texto sobre la foto: 'top' (arriba) o 'bottom' (abajo); el re-render la respeta
try { db.exec(`ALTER TABLE posts ADD COLUMN vision_note TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (CONTENIDO-FOTO) nota de visión con la que nació el posteo
// (LOTE TAB-SUBIR-VOZ) Marca «Nuevo» de las celdas que nacen de Subir:
// 1 hasta que el cliente las VE en la grilla (la apaga POST
// /api/posts/:id/visto), nunca por tiempo.
try { db.exec(`ALTER TABLE posts ADD COLUMN subir_nuevo INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (LOTE CONTROL-STORIES v1544) Identidad de las historias en su propia
// fila: subtipo (poll/question/countdown/repost), origen (auto = las
// diarias del scheduler · twin = gemela · manual = pedida a mano ·
// week = extra de la semana) y meta JSON {sub, photo} — lo mínimo para
// que la vista Historias las nombre y para re-renderizar la MISMA pieza
// al editar su texto sin duplicarla. Las filas viejas quedan en '' (la
// vista las muestra como historia sin tipo declarado).
try { db.exec(`ALTER TABLE posts ADD COLUMN story_kind TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN story_origin TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE posts ADD COLUMN story_meta TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE post_versions ADD COLUMN overlay_text TEXT DEFAULT ''`); } catch (e) { /* ya existe */ } // (CONTENIDO-FOTO) texto sobre la foto en el historial de versiones

// FASE 1 (2026-10-05): una sola escalera de confianza — trust_level 0/1/2.
// Unifica los 3 mecanismos redundantes: training_wheels, autopilot_enabled +
// 10 aprobaciones limpias, y el gate de primera semana en processDuePosts.
// 0 = todo pasa por revisión/aprobación; 1 = publica solo con aviso previo
// (freno de emergencia); 2 = autopiloto pleno (aviso previo opt-in).
// Las columnas viejas se MANTIENEN (lecturas existentes no se rompen);
// autopilot_enabled queda espejado de trust_level>=2.
try { db.exec(`ALTER TABLE users ADD COLUMN trust_level INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Semanas consecutivas en auto sin vetos ni fallos (graduación a nivel 2: 3).
try { db.exec(`ALTER TABLE users ADD COLUMN auto_weeks_clean INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Opt-in del aviso pre-publicación (30 min) en nivel 2 (en nivel 1 es obligatorio).
try { db.exec(`ALTER TABLE users ADD COLUMN autopilot_prenotify INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Avisos push (v283): carta del domingo y posteos fallidos (default ON). El pre-publicación vive en autopilot_prenotify.
try { db.exec(`ALTER TABLE users ADD COLUMN notify_letter INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN notify_failed INTEGER DEFAULT 1`); } catch (e) { /* ya existe */ }
// Pausar todo (v283): snapshot reversible del freno de cuenta {at, autopilot_enabled, post_ids}.
try { db.exec(`ALTER TABLE users ADD COLUMN pause_snapshot TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Los Primeros 50 (growth ola 2, 2026-10-21; regla alineada 2026-11-18): lugar de fundador 1-50 asignado
// al primer alta paga, en orden; founder_public = permiso registrado del cliente
// para aparecer en la página pública con nombre de negocio + rubro + ciudad.
try { db.exec(`ALTER TABLE users ADD COLUMN founder_number INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN founder_public INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Precio fundador (v317, decisión de Valentino 2026-10-21; regla alineada
// 2026-11-18): el precio del alta paga queda registrado (monto + moneda +
// plan + cuándo) y las renovaciones / re-suscripciones lo respetan PARA
// SIEMPRE, sin vencimiento.
try { db.exec(`ALTER TABLE users ADD COLUMN founder_price INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN founder_currency TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN founder_plan TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN founder_price_at INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (v398) Compartir mi semana: generación del link público firmado y su
// interruptor. gen=0 = nunca se creó; subir gen revoca el link anterior.
try { db.exec(`ALTER TABLE users ADD COLUMN week_share_gen INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN week_share_on INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// (LOTE RIEL-POR-PAIS-DEL-NEGOCIO) País DEL NEGOCIO (código del selector:
// US/AR/BR/MX/CL/CO/PE/UY/GB/ES), persistido desde lo que el dueño ya
// declaró (el país del formulario de la prueba) o inferido una vez con
// señales de alta confianza desde su fundamento. '' = sin país conocido:
// el riel de cobro cae al respaldo de siempre (país del aparato). Cuando
// existe, MANDA sobre el aparato para el precio y el riel del plan único.
try { db.exec(`ALTER TABLE users ADD COLUMN business_country TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// (LOTE PUSH-HORA-ARGENTINA · 2026-12-02 · orden del dueño 11:22 «En
// argentina, la push tiene que ser 9am de argentina y 7pm de
// argentina») Zona horaria SOLO de las pushes temporizadas (la de la
// mañana): desacopla el RELOJ de las pushes del país de facturación.
// business_country sigue mandando el riel de pago (v1410) y la zona
// del negocio (HORA-DEL-NEGOCIO) para todo lo demás; push_tz, cuando
// trae una zona IANA válida, manda SOLO sobre el reloj de la push de
// la mañana (userPushTz en server.js). '' = sin override: la push
// sigue la zona del negocio, como hasta hoy — ningún cliente cambia
// de comportamiento por esta columna.
try { db.exec(`ALTER TABLE users ADD COLUMN push_tz TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
// Seed de la casa (idempotente, solo sobre el vacío): las cuentas de
// la casa — 12 (ES) y 138 (EN) — reciben sus pushes en hora argentina
// por orden del dueño, aunque su país de negocio siga siendo US (su
// riel de pago NO se toca). Ningún otro usuario se siembra.
try { db.exec(`UPDATE users SET push_tz = 'America/Argentina/Buenos_Aires' WHERE id IN (12, 138) AND COALESCE(push_tz, '') = ''`); } catch (e) {}
// (LOTE PRECIO-ESPECIAL) Precio especial fijado A MANO por el dueño
// desde el conserje, por negocio: reemplaza la base (fundador o
// estándar) del plan único de Posty y suprime los multiplicadores
// automáticos en el cobro — el monto fijado es EXACTAMENTE lo que se
// cobra. NULL = sin precio especial. La moneda guardada es la de
// cobro del negocio al fijarlo (AR → ARS por MP; el resto → USD por
// Stripe) y el especial solo manda si coincide con la moneda de
// cobro vigente. precio_especial_sync: '' = nada que sincronizar ·
// 'aplicado' = la suscripción viva ya cobra el especial ·
// 'pendiente' = hay suscripción viva y el cambio (o su quita)
// todavía no llegó al riel — aplica al re-suscribir.
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial REAL`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial_moneda TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial_nota TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial_por TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial_en TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
try { db.exec(`ALTER TABLE users ADD COLUMN precio_especial_sync TEXT DEFAULT ''`); } catch (e) { /* ya existe */ }
db.exec(`CREATE TABLE IF NOT EXISTS precio_especial_historial (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  monto_anterior REAL,
  monto_nuevo REAL,
  moneda TEXT DEFAULT '',
  nota TEXT DEFAULT '',
  por TEXT DEFAULT '',
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_precio_especial_hist_user ON precio_especial_historial(user_id, id)`); } catch (e) {}
try { db.exec(`ALTER TABLE users ADD COLUMN welcome_seen_at INTEGER DEFAULT 0`); } catch (e) { /* ya existe */ }
// Backfill idempotente (corre en cada boot, solo sube de nivel): nadie regresa
// de nivel por la migración — conserva lo ganado con los mecanismos viejos.
try { db.exec(`UPDATE users SET trust_level = 2 WHERE COALESCE(autopilot_enabled, 0) = 1 AND COALESCE(trust_level, 0) < 2`); } catch (e) {}
try { db.exec(`UPDATE users SET trust_level = 1 WHERE COALESCE(trust_level, 0) < 1 AND (COALESCE(training_wheels, 1) = 0 OR (SELECT COUNT(*) FROM golden_examples ge WHERE ge.user_id = users.id) >= 5 OR (SELECT COUNT(*) FROM posts p WHERE p.user_id = users.id AND p.status = 'published') >= 5)`); } catch (e) {}

// Resiliencia del generador semanal (2026-10-05): si el barrido dominical
// falla por error transitorio de IA (saldo 0, 429, timeout), el fallo se
// registra acá para reintentarlo con backoff en vez de dejar la semana
// vacía en silencio. retrySweepFailures (server.js) la consume cada 3h.
db.exec(`CREATE TABLE IF NOT EXISTS sweep_failures (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  reason TEXT DEFAULT '',
  attempts INTEGER DEFAULT 0,
  next_retry_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, week_key)
)`);
try { db.exec(`CREATE INDEX IF NOT EXISTS idx_sweep_failures_retry ON sweep_failures(next_retry_at)`); } catch (e) {}

// (LOTE ESTRATEGIA-SEMANA · 10/11 · v852) La estrategia de la semana que
// bamboo escribe para cada cliente (plan día por día + narrativa + qué
// pesar más + qué no repetir + el PORQUÉ de cada posteo). Una fila por
// cliente por semana; la generación la lee como entrada que GUÍA, nunca
// como bloqueo: sin fila, la semana se arma como hoy. La PRIMARY KEY
// (user_id, week_key) es el índice de la lectura (SQLite la auto-indexa).
db.exec(`CREATE TABLE IF NOT EXISTS estrategia_semana (
  user_id INTEGER NOT NULL,
  week_key TEXT NOT NULL,
  estrategia_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, week_key)
)`);

// (LOTE CONSERJE-DATOS-BANDEJA · censo-conserje-3 §5.3) El resumen de
// la ÚLTIMA corrida del preflight de la casa (preflight-casa.js): una
// sola fila (id = 1) que cada corrida pisa con la suya. Existe porque
// la corrida sana no abría caso ni dejaba registro — la consola del
// conserje no tenía de dónde pintar la línea verde «todo sano». Sin
// fila, nunca corrió: la vista no expone el campo (nada inventado).
db.exec(`CREATE TABLE IF NOT EXISTS preflight_casa_resumen (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  ventana TEXT NOT NULL DEFAULT '',
  revisados INTEGER NOT NULL DEFAULT 0,
  con_defectos INTEGER NOT NULL DEFAULT 0,
  casos INTEGER NOT NULL DEFAULT 0,
  causas_json TEXT NOT NULL DEFAULT '[]',
  corrida_at TEXT NOT NULL DEFAULT ''
)`);

module.exports = db;
