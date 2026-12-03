// Demo pública self-service — Posta
// Genera 2 posteos + 1 video de muestra sin registro: imágenes 1080×1350
// renderizadas con PIL (Python3) en el lenguaje premium de la marca (foto
// full-bleed + fundido blanco + barra celeste #2793C8 + titular navy + pill
// amarillo); el 3er diseño se anima con ffmpeg (Ken Burns) a MP4 1080×1350
// para Reels. Captions con copy que vende + hashtags. Sin registro ni WhatsApp.

const { execFile, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const db = require('./db');
const costs = require('./costs'); // (LOTE JUICIO-FINAL) tope de gasto de IA de la prueba (demoAiCapOk)
const captions = require('./demo-captions');
const draftMod = require('./draft-onboarding'); // DRAFT-ONBOARDING (4/11): gusto del draft sobre el spec
const clientDigest = require('./client-digest');
const creatividad = require('./creatividad'); // (LOTE CREATIVIDAD-COMO-SISTEMA · v1002) plan de secuencia de la semana
const studyOffer = require('./study-offer'); // (M3 FICHA-OFERTA) puerta de fecha en la generación
const personalizacion = require('./personalizacion'); // (LOTE VOZ-PROPIA) marcadores de voz del digest
const rubroId = require('./rubro-id'); // (v235) subrubros canónicos del clasificador
const demoAi = require('./demo-ai'); // (v231) subject_scale por familia de arte

const DEMO_SCRIPT = path.join(__dirname, 'demo_render.py');
const DEMO_VIDEO_SCRIPT = path.join(__dirname, 'demo_video.py');
const FONTS_DIR = path.join(__dirname, 'assets', 'fonts');
const STOCK_DIR = path.join(__dirname, 'public', 'demo-stock');

// Auto-extrae public/demo-stock.zip (librería de 59 fotos) si faltan fotos.
// Permite subir la librería como un solo archivo en vez de 59 sueltos.
(function ensureStock() {
  try {
    const zip = path.join(__dirname, 'public', 'demo-stock.zip');
    if (!fs.existsSync(zip)) return;
    let have = 0;
    try { have = fs.readdirSync(STOCK_DIR).filter((f) => f.endsWith('.webp')).length; } catch (_) {}
    if (have >= 59) return;
    fs.mkdirSync(STOCK_DIR, { recursive: true });
    execFileSync('python3', ['-c',
      'import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',
      zip, STOCK_DIR], { stdio: 'ignore', timeout: 60000 });
  } catch (_) {}
})();

const DEMO_LIMIT_PER_DAY = 5;
// (LOTE TOPE-ABIERTO · orden de Valentino 16/11/2026, autorización del
// tablero) Ventana pre-lanzamiento: el tope diario de generaciones gratis
// por IP sube a 50 hasta el 2027-01-31 inclusive y vuelve SOLO a 5 desde
// el 2027-02-01 — por chequeo de fecha en el código, sin un segundo
// aterrizaje. (LOTE TOPE-EXTENDE · 18/11/2026: la ventana original cerraba
// el 30/11/2026; al moverse el lanzamiento al 2027-01-01, el dueño ordenó
// mantener el tope en 50 hasta fin de enero.) El borde se mide con el
// mismo todayStr() que cuenta los intentos (día del servidor): la vuelta
// a 5 cae con el día UTC del 1/2. El resto de la mecánica no cambia: el
// intento se reserva atómico, el build fallido se reembolsa y el freno
// dispara antes de reservar.
const DEMO_LIMIT_PRELAUNCH_PER_DAY = 50;
const DEMO_LIMIT_PRELAUNCH_UNTIL = '2027-01-31';
function demoLimitPerDay(day) {
  const d = day || todayStr();
  return d <= DEMO_LIMIT_PRELAUNCH_UNTIL ? DEMO_LIMIT_PRELAUNCH_PER_DAY : DEMO_LIMIT_PER_DAY;
}
const MAX_FILE_BYTES = 5 * 1024 * 1024;

// 20 rubros (key → etiqueta del select en demo.html)
const CATEGORIES = [
  'moda', 'gastronomia', 'belleza', 'fitness', 'mascotas', 'salud', 'hogar',
  'inmobiliaria', 'autos', 'educacion', 'turismo', 'eventos', 'tecnologia',
  'deco', 'joyeria', 'fotografia', 'profesionales', 'flores', 'bar',
  'cafeteria', 'barberia', 'servicios', 'viajes', 'arte', 'boliche', 'otro',
];
const CATEGORY_LABELS = {
  moda: 'Moda / Tienda de ropa',
  gastronomia: 'Gastronomía / Restaurante',
  belleza: 'Belleza / Estética',
  barberia: 'Barbería / Peluquería',
  cafeteria: 'Cafetería',
  fitness: 'Fitness / Gimnasio',
  mascotas: 'Mascotas / Veterinaria',
  salud: 'Salud / Odontología',
  hogar: 'Servicios para el hogar',
  inmobiliaria: 'Inmobiliaria',
  autos: 'Autos / Taller',
  educacion: 'Educación / Cursos',
  turismo: 'Turismo / Hotelería',
  viajes: 'Agencia de viajes',
  eventos: 'Eventos / Fiestas',
  tecnologia: 'Tecnología / Celulares',
  deco: 'Muebles / Decoración',
  joyeria: 'Joyería / Accesorios',
  fotografia: 'Fotografía',
  arte: 'Arte / Diseño',
  profesionales: 'Servicios profesionales',
  servicios: 'Servicios',
  flores: 'Florería / Vivero',
  bar: 'Bar / Cervecería',
  boliche: 'Boliche / Vida nocturna',
  otro: 'Otro',
};
const COUNTRIES = ['AR', 'UY', 'US']; // (v274) 'US' entra con el modo EN del motor

// Familia fotográfica por rubro (8 fotos high-key en public/demo-stock/).
// 65 fotos stock en public/demo-stock/: 10 familias ({fam}.webp original +
// {fam}-1..N.webp). Cada rubro tiene un pool de ~10 fotos creibles; cada demo
// usa 3 fotos distintas elegidas al azar del pool.
function fam(f, n) { const a = [f]; for (let i = 1; i <= n; i++) a.push(f + '-' + i); return a; }
const FASHION = fam('fashion', 6), FOOD = fam('food', 6), BEAUTY = fam('beauty', 6),
      FITNESS = fam('fitness', 5), PETS = fam('pets', 5), HOME = fam('home', 6),
      LIFE = fam('lifestyle', 6), BAR = fam('bar', 5), FLORES = fam('flores', 5);
// OJO: office-3 y office-5 son fotos de un consultorio DENTAL (mal etiquetadas
// como "oficina"): solo las usa el rubro salud. El resto de los rubros usa
// la oficina genérica, para que un dentista nunca aparezca en otro negocio.
const OFFICE = ['office', 'office-1', 'office-2', 'office-4'],
      DENTAL = ['office-3', 'office-5'],
      TECH = fam('tech', 3);

// Pool curado solo para cafés: si el nombre del negocio suena a café,
// usamos únicamente fotos creíbles de café (nada de cerveza, ensaladas
// ni lifestyle genérico). Un café con foto de cerveza rompe la magia.
const CAFE_POOL = ['food', 'food-2', 'food-4', 'lifestyle', 'lifestyle-1', 'food-1'];
const CAFE_RE = /caf[eé]|coffee|cafeter[ií]a|barista|tostadur[ií]a|espresso|cappuccino|latte|pasteler[ií]a|panader[ií]a|brunch|medialuna|churro|desayuno|merienda/i;
function isCafeBusiness(business) { return CAFE_RE.test(String(business || '')); }

const CATEGORY_PHOTOS = {
  moda: [...FASHION, ...LIFE.slice(0, 2), ...BEAUTY.slice(0, 2)],
  joyeria: [...FASHION.slice(0, 4), 'fashion-5', ...BEAUTY, ...LIFE.slice(0, 2)],
  gastronomia: [...FOOD, ...LIFE.slice(0, 2)],
  bar: [...BAR, ...FOOD.slice(0, 3), ...LIFE.slice(0, 2)],
  belleza: [...BEAUTY, 'beauty-7', 'beauty-8', 'beauty-9', 'beauty-10', 'beauty-11', 'beauty-12', 'beauty-13', ...FASHION.slice(0, 2), ...LIFE.slice(0, 2)],
  fitness: [...FITNESS, ...LIFE.slice(0, 3), ...HOME.slice(0, 2)],
  mascotas: [...PETS, ...HOME.slice(0, 3), ...LIFE.slice(0, 2)],
  hogar: [...HOME, ...LIFE.slice(0, 2), ...OFFICE.slice(0, 2)],
  deco: [...HOME, ...LIFE.slice(0, 2), ...OFFICE.slice(0, 2)],
  flores: [...FLORES],
  inmobiliaria: [...HOME.slice(0, 5), ...OFFICE.slice(0, 3), ...LIFE.slice(0, 2)],
  salud: [...DENTAL, ...OFFICE.slice(0, 2), ...BEAUTY.slice(0, 3), ...LIFE.slice(0, 3)],
  profesionales: [...OFFICE, ...HOME.slice(0, 2), ...LIFE.slice(0, 3)],
  educacion: [...OFFICE, ...LIFE.slice(0, 3), ...HOME.slice(0, 2)],
  tecnologia: [...TECH, ...OFFICE.slice(0, 2)],
  turismo: [...LIFE, ...BAR.slice(0, 2), ...FOOD.slice(0, 2)],
  eventos: [...BAR, ...LIFE.slice(0, 5), ...FOOD.slice(0, 2)],
  boliche: [...BAR, ...LIFE.slice(0, 4), ...FOOD.slice(0, 2)],
  fotografia: [...LIFE.slice(0, 5), ...FASHION.slice(0, 4), ...OFFICE.slice(0, 2)],
  autos: [...OFFICE.slice(0, 4), ...LIFE.slice(0, 5), 'lifestyle-6', ...HOME.slice(0, 2)],
  cafeteria: [...FOOD.slice(0, 5), ...LIFE.slice(0, 4), ...BAR.slice(0, 2)],
  barberia: [...BEAUTY.slice(0, 5), ...FASHION.slice(0, 5), ...LIFE.slice(0, 2)],
  servicios: [...OFFICE.slice(0, 4), ...HOME.slice(0, 5), ...LIFE.slice(0, 2)],
  viajes: [...LIFE, ...BAR.slice(0, 3), ...FOOD.slice(0, 2)],
  arte: [...FASHION.slice(0, 4), 'fashion-5', ...BEAUTY.slice(0, 4), 'beauty-5', ...LIFE.slice(0, 3)],
  otro: [...LIFE.slice(0, 5), ...OFFICE.slice(0, 3), ...HOME.slice(0, 2)],
};

function stockPhotosN(category, n, business) {
  // Los cafés tienen pool propio: solo fotos que un café publicaría.
  const pool = (category === 'gastronomia' && isCafeBusiness(business))
    ? CAFE_POOL.slice()
    : (CATEGORY_PHOTOS[category] || CATEGORY_PHOTOS.otro).slice();
  // shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n).map((fam) => {
    const p = path.join(STOCK_DIR, fam + '.webp');
    if (!fs.existsSync(p)) throw new Error('Foto de muestra no disponible');
    return p;
  });
}

function stockPhotos3(category, business) {
  return stockPhotosN(category, 3, business);
}

// ---------- Motor de la prueba v182: estilos reales + fotos con match ----------
// DEMO_ENGINE_V versiona TODO lo que la prueba cachea (trial_cache del
// servidor e IndexedDB del navegador): si el motor cambia, ninguna semana
// vieja se sirve ni se importa. Sincronizado con TRIAL_ENGINE_V en
// public/prueba.html.
// v18 (v229 FUNDAMENTO): los temas de la semana se derivan del
// client_digest del negocio (sus productos/servicios/temas reales) y el
// payload viaja con el digest — las semanas cacheadas con el motor
// anterior (temas de plantilla por rubro) quedan invalidadas a propósito.
// v19 (v230 LECTURA PROFUNDA): el digest suma catálogo completo, link de
// bio, léxico, mapa foto→producto, estrella inferido y contradicciones;
// el gate de fotos sube a foto↔PRODUCTO cuando el mapa cubre la foto y
// el estrella inferido abre la rotación de temas.
// v24 (v235 IDENTIFICACIÓN ESPECIALISTA DE RUBRO): la prueba clasifica
// con el voto multi-señal de rubro-id.js (web/IG/handle/captions/JSON-LD)
// y PREGUNTA antes de generar cuando no hay certeza; digest.subcat deja
// de ser '' en clientes y belleza sin subrubro confirmado usa el mundo
// visual NEUTRO (no más pelo por default).
// (v274) 24 → 25: el motor aprende inglés (modo EN end-to-end). El bump
// invalida la caché de trials guardados con el motor anterior — clave
// porque una semana ES cacheada jamás debe servirse a un visitante EN
// (el idioma además entra al match de la caché en server.js).
const DEMO_ENGINE_V = 25;

// Tags de las fotos de la biblioteca demo (verificados A OJO sobre el
// archivo real, 2026-10-17 — la familia "beauty" mezclaba barbería
// masculina, peluquería, makeup, skincare y uñas bajo un mismo nombre).
// `temas`: lo que la foto MUESTRA de forma específica. Una foto sin entrada
// acá es "desconocida": solo se usa como último recurso genérico.
const PHOTO_TAGS = {
  'beauty':   { temas: ['barberia', 'pelo'] },        // barbero cortando a un hombre
  'beauty-1': { temas: ['barberia', 'local'] },       // interior de barbería (poste de barbero)
  'beauty-2': { temas: ['pelo', 'local'] },           // interior de peluquería (bachas)
  'beauty-3': { temas: ['makeup'] },                  // brochas de maquillaje (flat lay)
  'beauty-4': { temas: ['skincare', 'cosmetica'] },  // crema cosmética sobre mármol
  'beauty-5': { temas: ['makeup', 'rostro'] },        // retrato femenino con makeup completo
  'beauty-6': { temas: ['unas'] },                    // manos con esmaltado rojo
  'beauty-7': { temas: ['pelo'] },                    // peluquero secando el pelo de una clienta
  'beauty-8': { temas: ['pelo'] },                    // peluquera cortando el pelo rubio de una clienta
  'beauty-9': { temas: ['pelo'] },                    // brushing con cepillo redondo, primer plano
  // (v199) Stock nuevo de Pexels (licencia libre, verificado a ojo) para que
  // los mundos por subrubro no se queden sin fotos: makeup y peluquería
  // necesitan pools propios de ≥5 sin pedirle fotos al subrubro hermano.
  'beauty-10': { temas: ['makeup', 'rostro'] },       // maquilladora delineando a una clienta (Pexels 22364778)
  'beauty-11': { temas: ['makeup', 'rostro'] },       // aplicación de labial en primer plano (Pexels 5178024)
  'beauty-12': { temas: ['pelo'] },                   // lavado de pelo en la bacha, primer plano (Pexels 23349891)
  'beauty-13': { temas: ['pelo', 'local'] },          // clienta en la bacha del salón (Pexels 7755482)
  'fashion':   { temas: ['moda', 'retrato'] },
  'fashion-1': { temas: ['moda', 'retrato'] },
  'fashion-2': { temas: ['moda', 'local'] },
  'lifestyle':   { temas: ['cafe', 'comida'] },       // mesa de café con latte art
  'lifestyle-1': { temas: ['cafe', 'personas'] },    // dos amigas con café y medialunas
  'lifestyle-2': { temas: ['playa', 'retrato', 'moda'] },
};
// La familia food hereda la curaduría existente (pool de cafés CAFE_POOL):
// temas genéricos de comida; las del pool de café suman 'cafe'.
for (const f of fam('food', 6)) PHOTO_TAGS[f] = { temas: CAFE_POOL.includes(f) ? ['cafe', 'comida'] : ['comida'] };
// Familia flores (2026-10-17): fotos REALES de florería de la biblioteca
// curada (antes el rubro reusaba interiores de hogar y una "docena de rosas"
// salía con foto de un comedor). Tags verificados a ojo sobre el archivo.
PHOTO_TAGS['flores']   = { temas: ['flores', 'ramos', 'local'] };     // interior de florería con ramos en exhibición
PHOTO_TAGS['flores-1'] = { temas: ['flores', 'ramos', 'rosas'] };     // ramos coloridos en la puerta de la florería
PHOTO_TAGS['flores-2'] = { temas: ['flores', 'florero'] };            // exhibición de flores blancas
PHOTO_TAGS['flores-3'] = { temas: ['flores', 'ramos', 'personas'] };  // florista sonriendo con un ramo
PHOTO_TAGS['flores-4'] = { temas: ['flores', 'local', 'personas'] };  // florería de noche con clientes
PHOTO_TAGS['flores-5'] = { temas: ['flores', 'ramos'] };              // puesto de flores al sol, ramos artesanales

// (v196) Tags del RESTO de las familias, verificados a ojo sobre hojas de
// contacto del archivo real (2026-10-18). Con esto las 69 fotos del stock
// quedan taggeadas y el gate foto↔tema puede ser UNIVERSAL y DURO: una foto
// sin tags ya no es "genérica válida" — es inutilizable.
Object.assign(PHOTO_TAGS, {
  'fashion-3': { temas: ['moda', 'retrato', 'calle'] },   // mujer de vestido blanco en la calle
  'fashion-4': { temas: ['moda', 'retrato'] },            // hombre de traje
  'fashion-5': { temas: ['moda', 'retrato'] },            // editorial: mujer de vestido recostada
  'fashion-6': { temas: ['moda', 'producto', 'calzado'] },// zapatilla blanca sobre cubos
  'lifestyle-3': { temas: ['moda', 'retrato', 'calle'] }, // mujer urbana con campera
  'lifestyle-4': { temas: ['personas', 'retrato', 'pareja'] }, // pareja abrazada al aire libre
  'lifestyle-5': { temas: ['fitness', 'personas', 'hogar'] },  // mujer haciendo yoga en casa
  'lifestyle-6': { temas: ['autos', 'viaje', 'personas'] },    // pareja en auto de viaje
  'fitness':   { temas: ['fitness', 'local'] },           // interior de gimnasio luminoso
  'fitness-1': { temas: ['fitness'] },                    // mancuernas en primer plano
  'fitness-2': { temas: ['fitness', 'personas', 'retrato'] }, // mujer en banco de gym con toalla
  'fitness-3': { temas: ['fitness', 'personas'] },        // clase de yoga/pilates
  'fitness-4': { temas: ['fitness', 'personas', 'equipo'] },  // entrenamiento con cuerdas + profe
  'fitness-5': { temas: ['fitness', 'personas', 'airelibre'] }, // corredor al atardecer en el parque
  'pets':   { temas: ['mascotas', 'local'] },             // interior de pet shop
  'pets-1': { temas: ['mascotas', 'retrato'] },           // border collie
  'pets-2': { temas: ['mascotas', 'retrato'] },           // gato
  'pets-3': { temas: ['mascotas', 'bano'] },              // perro bañándose (peluquería canina)
  'pets-4': { temas: ['mascotas'] },                      // cachorro husky en el pasto
  'pets-5': { temas: ['mascotas', 'personas', 'veterinaria'] }, // veterinario con un pomerania
  'home':   { temas: ['hogar'] },                         // living luminoso con plantas
  'home-1': { temas: ['hogar'] },                         // living amarillo con sillones
  'home-2': { temas: ['hogar', 'cocina'] },               // cocina moderna con isla
  'home-3': { temas: ['hogar'] },                         // dormitorio
  'home-4': { temas: ['hogar'] },                         // living boho con plantas
  'home-5': { temas: ['hogar'] },                         // living verde con ventanal
  'home-6': { temas: ['hogar'] },                         // comedor minimalista
  'bar':   { temas: ['bar', 'local'] },                   // canillas de cerveza en barra luminosa
  'bar-1': { temas: ['bar'] },                            // tragos de colores en la barra
  'bar-2': { temas: ['bar', 'personas'] },                // brindis con pintas
  'bar-3': { temas: ['bar', 'noche', 'personas'] },       // bartender sirviendo un cóctel
  'bar-4': { temas: ['bar', 'local'] },                   // interior de bar elegante vacío
  'bar-5': { temas: ['bar', 'personas'] },                // brindis con copas de vino
  'office':   { temas: ['oficina', 'laptop'] },           // escritorio con laptop junto a la ventana
  'office-1': { temas: ['oficina', 'equipo', 'personas'] }, // equipo reunido en sala de juntas
  'office-2': { temas: ['oficina', 'local'] },            // lounge de oficina moderna
  'office-3': { temas: ['dental', 'salud', 'local'] },    // consultorio odontológico (sillón dental)
  'office-4': { temas: ['oficina', 'equipo', 'personas'] }, // reunión en oficina luminosa
  'office-5': { temas: ['dental', 'salud', 'personas'] }, // odontólogos atendiendo a una paciente
  'tech':   { temas: ['tech', 'producto'] },              // celular exhibido en tienda
  'tech-1': { temas: ['tech', 'local', 'personas'] },     // tienda de celulares: vendedor y clienta
  'tech-2': { temas: ['tech', 'producto'] },              // accesorios de celular (fundas, cables)
  'tech-3': { temas: ['tech', 'reparacion', 'personas'] },// reparación de celular con lupa
});

// Temas de foto PROHIBIDOS según el tema del posteo: la foto nunca puede ser
// de OTRO servicio puntual (uñas vendiendo tintura fue el caso real).
const TEMA_CONFLICTS = {
  pelo: ['unas', 'makeup', 'barberia'],
  makeup: ['unas', 'pelo', 'barberia'],
  unas: ['pelo', 'makeup', 'barberia'],
  skincare: ['barberia', 'unas'],
  barberia: ['unas', 'makeup'],
};
// Temas de foto prohibidos para TODA la semana según el público del negocio
// (una maquilladora no recibe fotos de pelo ni de barbería en ningún posteo;
// una barbería no recibe uñas ni makeup aunque el tema sea genérico).
const AUDIENCE_FORBIDDEN_TEMAS = {
  makeup: ['pelo', 'barberia', 'unas'],
  belleza: ['barberia'],
  barberia: ['unas', 'makeup'],
};
// La guarda de tags cubre las categorías cuyos pools usan las familias
// taggeadas (beauty/fashion/lifestyle). El resto conserva la curaduría
// actual (photo asignada por tema + pool del rubro).
const TAG_GUARD_CATS = new Set(['belleza', 'makeup', 'barberia']);

function photoTemas(famName) {
  const t = PHOTO_TAGS[famName];
  return t ? t.temas : null; // null = desconocida
}

// Elige la foto de un tema con match obligatorio. Rangos:
//  1) la foto MUESTRA el tema del posteo (match exacto de tema)
//  2) foto conocida y sin ningún tema prohibido (genérica válida del rubro)
//  3) la foto curada del tema, si no está prohibida
//  4) foto desconocida (sin tags: no se conoce conflicto)
//  5) cualquier foto del pool sin temas prohibidos (puede repetir)
function pickPhotoTagged(topic, poolFams, used, forbiddenTemas) {
  const forb = new Set(forbiddenTemas || []);
  if (topic && topic.tema) for (const c of (TEMA_CONFLICTS[topic.tema] || [])) forb.add(c);
  const banned = (f) => { const t = photoTemas(f); return !!t && t.some((x) => forb.has(x)); };
  // Match exacto = muestra el tema Y no muestra ningún tema prohibido (el
  // barbero cortando pelo es "pelo", pero para una peluquería femenina es
  // barbería: no es match).
  const exact = (f) => { const t = photoTemas(f); return !!(topic && topic.tema && t && t.includes(topic.tema) && !t.some((x) => forb.has(x))); };
  const knownSafe = (f) => { const t = photoTemas(f); return !!t && !t.some((x) => forb.has(x)); };
  const tiers = [
    (f) => exact(f),
    (f) => knownSafe(f),
    (f) => !!topic && topic.photo === f && !banned(f),
    (f) => photoTemas(f) === null,
    (f) => !banned(f),
  ];
  for (const tier of tiers) {
    const hit = poolFams.find((f) => !used.has(f) && tier(f));
    if (hit) return hit;
  }
  return poolFams.find((f) => !banned(f)) || poolFams[0];
}

// ---------- (v196) GATE DURO FOTO↔TEMA universal ----------
// Hasta v195 el matching con tags solo cubría belleza/makeup/barbería; el
// resto de los rubros usaba la foto curada del tema SIN chequeo — así una
// foto de playa terminó vendiendo "Sorteamos una auditoría completa" en la
// semana de una agencia (la misma familia del error uñas↔tintura de Mili).
// Ahora TODA pieza del demo (las 5 de la semana y los extras de la grilla)
// pasa por este gate:
//   · el mundo visual del rubro (PHOTO_WORLD): los temas que una foto puede
//     mostrar para ese negocio;
//   · los temas FUERTES (PHOTO_STRONG_TEMAS) nombran un mundo concreto
//     (playa, barbería, uñas, dental…): si la foto muestra uno que NO es del
//     mundo del rubro, queda afuera — sin excepciones;
//   · los conflictos duros de siempre (TEMA_CONFLICTS por tema del posteo +
//     AUDIENCE_FORBIDDEN_TEMAS por público) siguen mandando;
//   · la foto tiene que pertenecer AL MENOS en un tema al mundo del rubro;
//   · foto sin tags = inutilizable (las 69 del stock están taggeadas).
// Un tema para el que ninguna foto pasa el gate NO fuerza la foto: el tema
// se cambia por otro del pool que sí matchea (selección en buildDemoSpec).
const PHOTO_WORLD = {
  moda: ['moda', 'retrato', 'local', 'personas', 'producto', 'calzado', 'calle', 'rostro'],
  joyeria: ['moda', 'retrato', 'personas', 'local', 'producto', 'calzado', 'calle', 'rostro', 'makeup', 'skincare', 'cosmetica', 'unas'],
  gastronomia: ['comida', 'cafe', 'local', 'personas', 'retrato'],
  bar: ['bar', 'local', 'personas', 'noche', 'comida', 'cafe', 'retrato'],
  belleza: ['pelo', 'makeup', 'unas', 'skincare', 'cosmetica', 'rostro', 'retrato', 'local', 'personas', 'moda', 'cafe'],
  // (v199) Mundos por SUBRUBRO: la categoría belleza mezcla dos oficios y
  // el mundo ancho dejaba pasar las fotos fuertes del subrubro hermano a
  // los posteos genéricos (las brochas de makeup en "Turnos de esta
  // semana" de una peluquería; el antes/despues de makeup sobre una foto
  // fashion). peluqueria = belleza sin subrubro (sus temas SON de pelo):
  // solo pelo/local/personas — ni makeup, ni uñas, ni skincare, ni moda.
  // makeup pierde 'moda': la familia fashion (ropa) no ilustra NINGÚN
  // posteo de un estudio de makeup, y menos un antes/despues.
  peluqueria: ['pelo', 'local', 'personas', 'retrato', 'rostro'],
  makeup: ['makeup', 'skincare', 'cosmetica', 'rostro', 'retrato', 'personas', 'local', 'cafe'],
  // (v235) belleza SIN subrubro confirmado (el dueño no respondió la
  // pregunta de rubro): mundo NEUTRO — solo temas que sirven a cualquier
  // oficio de belleza. Ni pelo ni makeup ni uñas: no se le asigna un
  // oficio a quien no lo confirmó (regla de Valentino).
  'belleza-neutro': ['local', 'personas', 'retrato', 'rostro', 'cafe'],
  // (v235) subrubros nuevos con mundo propio.
  unas: ['unas', 'rostro', 'retrato', 'local', 'personas', 'cafe', 'skincare', 'cosmetica'],
  estetica: ['skincare', 'cosmetica', 'rostro', 'retrato', 'local', 'personas', 'cafe'],
  barberia: ['barberia', 'pelo', 'local', 'retrato', 'personas', 'moda', 'cafe'],
  fitness: ['fitness', 'personas', 'retrato', 'local', 'equipo', 'airelibre'],
  mascotas: ['mascotas', 'local', 'retrato', 'personas', 'bano', 'veterinaria', 'hogar', 'cafe'],
  hogar: ['hogar', 'cocina', 'local', 'personas', 'cafe', 'retrato'],
  deco: ['hogar', 'cocina', 'local', 'personas', 'cafe', 'retrato'],
  flores: ['flores', 'ramos', 'rosas', 'florero', 'local', 'personas'],
  inmobiliaria: ['hogar', 'cocina', 'oficina', 'local', 'personas', 'equipo', 'cafe', 'retrato', 'laptop'],
  salud: ['dental', 'salud', 'personas', 'local', 'oficina', 'laptop', 'retrato', 'cafe'],
  profesionales: ['oficina', 'laptop', 'equipo', 'personas', 'local', 'retrato', 'cafe'],
  contenido: ['oficina', 'laptop', 'equipo', 'personas', 'local', 'retrato', 'cafe'],
  servicios: ['oficina', 'laptop', 'equipo', 'personas', 'local', 'hogar', 'cocina', 'cafe', 'retrato'],
  educacion: ['oficina', 'laptop', 'equipo', 'personas', 'local', 'cafe', 'retrato'],
  tecnologia: ['tech', 'producto', 'reparacion', 'personas', 'local', 'oficina', 'laptop'],
  turismo: ['playa', 'retrato', 'moda', 'calle', 'personas', 'pareja', 'viaje', 'autos', 'bar', 'local', 'comida', 'cafe', 'noche'],
  viajes: ['playa', 'retrato', 'moda', 'calle', 'personas', 'pareja', 'viaje', 'autos', 'bar', 'local', 'comida', 'cafe', 'noche'],
  eventos: ['bar', 'local', 'personas', 'noche', 'retrato', 'pareja', 'moda', 'calle', 'comida', 'cafe'],
  fotografia: ['cafe', 'comida', 'personas', 'retrato', 'playa', 'moda', 'calle', 'pareja', 'oficina', 'laptop', 'local'],
  autos: ['autos', 'viaje', 'personas', 'local', 'retrato', 'pareja', 'oficina', 'laptop', 'equipo'],
  cafeteria: ['cafe', 'comida', 'local', 'personas', 'retrato'],
  arte: ['moda', 'retrato', 'personas', 'local', 'calle', 'producto', 'calzado', 'cafe', 'comida'],
  otro: ['cafe', 'comida', 'personas', 'retrato', 'oficina', 'laptop', 'equipo', 'local', 'hogar', 'cocina', 'pareja', 'moda', 'calle'],
};
const PHOTO_STRONG_TEMAS = new Set([
  'pelo', 'makeup', 'unas', 'barberia', 'skincare', 'cosmetica',
  'comida', 'cafe', 'bar', 'moda', 'calzado',
  'flores', 'ramos', 'rosas', 'florero',
  'mascotas', 'bano', 'veterinaria', 'fitness',
  'hogar', 'cocina', 'oficina', 'laptop',
  'dental', 'salud', 'tech', 'reparacion', 'autos', 'viaje', 'playa',
]);

function photoGateCtx({ category, subcat, topic, isCafe, neutralDefault, trialNoStock, vendeProducto }) {
  // (v199) El mundo se resuelve por subrubro. (v235) Belleza sin subrubro:
  // con contexto de cliente/prueba (neutralDefault, digest presente) el
  // mundo es NEUTRO — el default pelo quedó solo para el harness legacy
  // sin digest, cuyos temas de banco SON de peluquería. AUDIENCE_
  // FORBIDDEN_TEMAS no tiene entrada por subrubro nuevo: cae a la de la
  // categoría.
  const key = subcat || (category === 'belleza' ? (neutralDefault ? 'belleza-neutro' : 'peluqueria') : category);
  const world = new Set(PHOTO_WORLD[key] || PHOTO_WORLD[category] || PHOTO_WORLD.otro);
  // (LOTE POOL-REAL) Si el negocio VENDE PRODUCTO FÍSICO (el digest
  // trae productos), 'producto' y 'calzado' son temas de su mundo
  // aunque el rubro haya quedado genérico ('otro' no los incluía y
  // las fotos de su propio calzado morían en el gate): el mundo sigue
  // al negocio, no solo a la etiqueta de rubro.
  if (vendeProducto) { world.add('producto'); world.add('calzado'); }
  const forb = new Set(AUDIENCE_FORBIDDEN_TEMAS[key] || AUDIENCE_FORBIDDEN_TEMAS[category] || []);
  if (topic && topic.tema) for (const c of (TEMA_CONFLICTS[topic.tema] || [])) forb.add(c);
  return { world, forb, isCafe: !!isCafe, trialNoStock: !!trialNoStock };
}

// El gate sobre una lista de temas (v212): lo comparte el stock (vía
// photoTemas) y las fotos del sitio web del negocio (temas derivados de su
// alt/contexto/archivo en web-extract.js) — MISMA vara para todo el material.
function temasPassGate(temas, ctx) {
  if (!temas || !temas.length) return false; // sin tags: el gate es duro, no entra
  if (temas.some((x) => ctx.forb.has(x))) return false;
  // (LOTE PRUEBA-PRODUCTO-REAL) En la prueba, la foto de MARCA del negocio
  // (og:image, temas ['marca']) pasa el gate: es su propia imagen, no
  // necesita pertenecer al mundo del rubro. Solo en trialNoStock.
  if (ctx && ctx.trialNoStock && temas.includes('marca')) return true;
  if (temas.some((x) => PHOTO_STRONG_TEMAS.has(x) && !ctx.world.has(x))) return false;
  if (!temas.some((x) => ctx.world.has(x))) return false;
  return true;
}
function photoPassesGate(famName, ctx) {
  const t = photoTemas(famName);
  if (!t) return false; // sin tags: el gate es duro, no entra
  return temasPassGate(t, ctx);
}

// Elige la foto de un tema PASANDO el gate. Rangos:
//  1) muestra el tema del posteo (match exacto)
//  2) la foto curada del tema (photo / photoCafe)
//  3) cualquier foto del pool que pase
//  4) una que pase aunque ya esté usada (los extras la descartan solos)
// Devuelve null si NINGUNA candidata pasa: el llamador cambia el tema.
function pickPhotoGated(topic, poolFams, used, ctx) {
  const cands = (poolFams || []).slice();
  if (topic) {
    for (const key of [topic.photo, topic.photoCafe]) {
      if (key && !cands.includes(key)) cands.push(key);
    }
  }
  const curated = topic ? ((ctx.isCafe && topic.photoCafe) ? topic.photoCafe : topic.photo) : null;
  const tiers = [
    (f) => { const t = photoTemas(f); return !!(topic && topic.tema && t && t.includes(topic.tema)); },
    (f) => !!curated && f === curated,
    () => true,
  ];
  for (const tier of tiers) {
    const hit = cands.find((f) => !used.has(f) && photoPassesGate(f, ctx) && tier(f));
    if (hit) return hit;
  }
  return cands.find((f) => photoPassesGate(f, ctx)) || null;
}

// (v212) Elige una foto del sitio web del negocio para el tema, con los
// mismos rangos que pickPhotoGated: 1) muestra el tema del posteo, 2)
// cualquiera que pase el gate. SIN rango de repetición: una foto de su web
// ilustra UN posteo de la semana y el resto lo cubre el stock (la semana
// nunca repite visuales — si el sitio tiene 1 sola foto útil, sale 1 vez).
// (v230) RANGO 0 — FOTO↔PRODUCTO: si el mapa foto→producto del digest
// (photo_map) cubre la foto y dice que ESA foto ES el producto del tema
// (su ancla), gana sobre cualquier match de tema: ya no es "una foto de
// café para un posteo de café", es LA foto de ESE blend para el posteo
// de ESE blend. El gate de mundo/temas prohibidos sigue mandando.
function pickWebPhoto(topic, webPool, used, ctx, opts) {
  if (!webPool || !webPool.length) return null;
  const productHit = (w) => !!(topic && topic.digest_anchor && w.producto && clientDigest.sameItemName(w.producto, topic.digest_anchor));
  // (LOTE PRUEBA-PRODUCTO-REAL) En la prueba no hay «cualquier foto que
  // pase»: el rango 2 (cualquier foto del pool) es el que colaba fotos
  // de ejemplo (café) o de otra cosa en posteos de un negocio que no
  // vende eso. En trialNoStock el tercer rango es solo la foto de MARCA
  // (og:image del negocio, temas ['marca']): su propia imagen siempre
  // puede ilustrar sus posteos; cualquier otra foto sin match exacto
  // no se usa — el slot sale como póster de marca, nunca stock.
  // (v907) LA MARCA DENTRO DE LA FOTO: para el primer posteo wow, el
  // rango 0 es la foto del producto estrella CON la marca visible en
  // la escena (vaso con logo, bolsas, local) — la foto de referencia
  // de Philz (mano con el vaso marrón frente a las bolsas). Solo el
  // wow usa este rango; el resto de la semana no cambia.
  const tiers = [
    (w) => !!(topic && topic._wow && productHit(w) && w.marca_visible),
    (w) => productHit(w),
    (w) => !!(topic && topic.tema && w.temas.includes(topic.tema)),
    (ctx && ctx.trialNoStock)
      ? (w) => (w.temas || []).includes('marca')
      : () => true,
  ];
  // (LOTE PRIMER-POSTEO-MEJOR · idea 1) maxTier: el primer posteo
  // NUNCA usa foto de tema (rango 2) — solo producto real (0/1) o
  // póster de marca. Con maxTier: 1 el loop se corta tras el rango 1.
  const maxTier = (opts && Number.isInteger(opts.maxTier)) ? opts.maxTier : 3;
  for (let ti = 0; ti < tiers.length && ti <= maxTier; ti++) {
    const passes = (w) => {
      if (used.has(w.path)) return false;
      // (CORRECTIVO-7 · GATE DE MARCA EN LA PRUEBA) En la prueba, una
      // foto real solo se entrega como imagen de una pieza si la visión
      // VERIFICÓ que el negocio se ve dentro de la escena (su logo, su
      // producto con su nombre, su packaging, su frente). La
      // verificación es cualquiera de las dos señales de la misma
      // visión: el veredicto de presencia (marca_verdict, anotado por
      // buildDemoSpec desde el fundamento) o la marca que el mapa de
      // fotos ya clasificó (marca_visible — en producción ambas salen
      // del mismo chequeo y nunca se contradicen en el pase). La foto
      // sin marca — o sin verificar, que para la entrega vale lo
      // mismo — no sale «porque es la que hay»; el slot cae al camino
      // de siempre para «sin foto real válida» (póster de marca).
      // Fuera de la prueba (trialNoStock falso) el selector no cambia.
      // (LOTE C-FOLD · diagnóstico Veja #5 imagen/formato §5, lote C)
      // TERCERA VÍA DE ELEGIBILIDAD: «esta foto ES el producto». Si el
      // photo_map identificó ESTA foto como EL producto del tema de la
      // pieza (productHit: su ancla, con el match estricto de nombre
      // de C8), la foto es elegible aunque el pase de presencia no vea
      // logo legible: un packshot del producto real ES la marca en la
      // escena en el sentido de la regla 1 — el producto es del
      // negocio y vino de su sitio. La vía es POR TEMA (la foto tiene
      // que ser el producto de ESTA pieza, no «un producto cualquiera
      // del pool») y el veredicto de presencia NO se toca:
      // classifyBrandPresence sigue mandando donde manda (la
      // preferencia de albumRefsForPiece queda intacta) y una foto
      // sin marca y sin ancla de producto sigue fail-closed al póster.
      if (ctx && ctx.trialNoStock && w.marca_verdict !== true && w.marca_visible !== true && !productHit(w)) return false;
      // (LOTE LOGO-PRUEBA-REARME · punto 4) VARA ÚNICA DE LOGO: una
      // foto cuya ÚNICA evidencia de marca es TEXTO impreso (la
      // visión vio el nombre en la etiqueta y dictaminó que el LOGO
      // no está: logo_verdict === false) ya no se entrega como foto
      // real «con logo presente» — el packaging que dice el nombre no
      // es el logo de la marca, la misma vara que la cadena generada
      // aplica con el archivo. El slot cae a la cadena de composición
      // con el logo real (póster/sello), como manda la regla del logo
      // siempre en la imagen. La vía del producto (productHit: la foto
      // ES el producto de esta pieza) no se toca, y sin dictamen de
      // tipo (logo_verdict sin anotar) el pase histórico manda.
      if (ctx && ctx.trialNoStock && w.logo_verdict === false && !productHit(w)) return false;
      // (LOTE ETIQUETA-Y-TEXTO · pieza B) CROMO DE TIENDA: la foto
      // que la visión dictaminó como banner/aviso de la web o con
      // insignia de listado/botón de compra horneado NO se entrega
      // como imagen de pieza en la prueba — ni siquiera si ES el
      // producto del tema (el 678 de Blind Barber era el producto y
      // era el banner promocional entero, con su botón SHOP NOW).
      // El slot cae al próximo candidato o al camino de siempre sin
      // foto válida; la foto sigue valiendo como evidencia del
      // fundamento. Sin veredicto de cromo (null) no se rechaza:
      // manda el resto de la vara, como con las demás varas.
      if (ctx && ctx.trialNoStock && w.cromo_verdict === true) return false;
      // El rescate es del PRODUCTO (la visión lo identificó como EL
      // producto), no del índice del rango: una foto del producto
      // cuyos tags no alcanzan el mundo se rescata en cualquier rango —
      // pero NUNCA una con un tema prohibido para este público.
      const gateOk = temasPassGate(w.temas, ctx)
        || (productHit(w) && !(w.temas || []).some((x) => ctx.forb.has(x)));
      return gateOk && tiers[ti](w);
    };
    // (LOTE C-FOLD · preferencia de C7 preservada) El pliegue SUMA
    // elegibilidad, no reordena ganadores: dentro del mismo rango, una
    // foto con marca VERIFICADA le sigue ganando a una que solo trae el
    // ancla de producto, aunque haya llegado primero en el pool (el
    // caso (c) de la suite de C7). Sin esa pasada, la foto sin
    // verificar le robaba el rango a la verificada y el wow caía al
    // póster por puntaje — el fold empeoraba lo que venía a arreglar.
    // La pasada es solo de la prueba: fuera de ella, orden histórico.
    let hit = null;
    if (ctx && ctx.trialNoStock) {
      hit = webPool.find((w) => passes(w) && (w.marca_verdict === true || w.marca_visible === true));
    }
    if (!hit) hit = webPool.find(passes);
    if (hit) return hit;
  }
  return null;
}

// (LOTE POOL-REAL · diagnóstico Veja #5, §2.1) ADMISIÓN DEL POOL WEB:
// hasta este lote, buildDemoSpec filtraba del pool TODA foto web cuyos
// temas derivados dieran [] — y los temas se derivan de alt/filename
// con una tabla pensada en español. Una marca en inglés (alt «Model
// Photo», filenames hasheados de CDN) perdía casi todas sus fotos
// reales ANTES de cualquier elección: el pool quedaba en 1–2 y la foto
// real nunca podía ser la imagen del posteo. Las fotos de extraPhotos
// son del PROPIO SITIO del negocio (no stock, no feed ajeno): se
// admiten por ser suyas si alguna señal las identifica — sus temas
// derivados, el photo_map (la visión ya la clasificó como un producto
// suyo) o su URL de página de producto (/products/<handle>). Los
// temas quedan como señal de RANKING dentro de pickWebPhoto (gate,
// rangos, match exacto), no como puerta de admisión.
function urlEsDeProducto(url) {
  if (!url) return false;
  let p = String(url);
  try { p = new URL(p).pathname; } catch (e) { /* la ruta cruda alcanza */ }
  return /\/products?\//i.test(p);
}
function webPhotoAdmitida(w, digest) {
  if (!w || typeof w.path !== 'string') return false;
  if (Array.isArray(w.temas) && w.temas.length) return true;
  if (w.url && digest && clientDigest.photoProductFor(digest, w.url)) return true;
  return urlEsDeProducto(w.url);
}
// ¿El negocio vende producto físico según su fundamento? (productos
// con nombre, nombrados o fotos ya clasificadas como producto).
function digestVendeProducto(digest) {
  if (!digest) return false;
  if (Array.isArray(digest.productos) && digest.productos.length) return true;
  if (Array.isArray(digest.productos_nombrados) && digest.productos_nombrados.length) return true;
  if (digest.photo_map && digest.photo_map.entries && Object.keys(digest.photo_map.entries).length) return true;
  return false;
}

// ¿Existe AL MENOS una foto (pool o curada) que pase el gate para el tema?
function topicPhotoMatchable(topic, poolFams, ctx) {
  const cands = (poolFams || []).slice();
  if (topic) {
    for (const key of [topic.photo, topic.photoCafe]) {
      if (key && !cands.includes(key)) cands.push(key);
    }
  }
  return cands.some((f) => photoPassesGate(f, ctx));
}

// ---------- Subrubro: makeup NO es peluquería ----------
// La palabra específica manda sobre la familia genérica: si el negocio se
// describe como makeup/maquillaje, los ángulos son de maquillaje aunque la
// categoría del select sea "belleza". Una barbería declarada (barbero/barba
// en el texto) no se convierte en makeup por mencionar la palabra al pasar.
const MAKEUP_RE = /maquillaje|make\s?-?\s?up|makeup/i;
const BARBER_RE = /barber|barba|corte masculino|fade/i;
// (v192) Servicio de contenido / community manager: frases que OFRECEN el
// servicio (no un CTA suelto tipo "seguinos en redes"). Lo comparten
// demoSubcat (temas de contenido) y categoryFromText (nunca "tecnología").
// Los strings de la propia marca Posty ("Posta. | Contenido para tu
// negocio") matchean acá a propósito: Posty ES un servicio de contenido.
const CONTENIDO_SERVICE_RE = /community manager|social media manager|manejo de redes|gesti[oó]n de redes|contenido para (tu|su|mi)|contenidos? para (tu|su) (marca|negocio|emprendimiento)|creaci[oó]n de contenido|marketing digital|agencia de (marketing|contenido|publicidad|redes)/i;
function demoSubcat({ business, category, goal, bioText }) {
  const text = `${business || ''} ${goal || ''} ${bioText || ''}`;
  if (MAKEUP_RE.test(text)) {
    if (category === 'belleza' || category === 'otro') return 'makeup';
    if (category === 'barberia' && !BARBER_RE.test(text)) return 'makeup';
  }
  // (v192) Contenido/CM — la bio del perfil (bioText) manda tanto como el
  // nombre y la descripción del formulario. Va después de makeup: una
  // maquilladora que además crea contenido sigue siendo makeup (su palabra
  // específica manda, como siempre en este sistema).
  if (CONTENIDO_SERVICE_RE.test(text)) return 'contenido';
  return null;
}

// ---------- Estilos REALES del catálogo del producto ----------
// La prueba usa los mismos estilos que el selector "Otro estilo" del
// producto (GET /api/image-styles): brandSafe, no prohibidos para el rubro
// y con match de rubro. El demo NO llama IA: el estilo se materializa como
// TRATAMIENTO VISUAL determinístico en demo_render.py (ver DEMO-STYLES.md).
let _IS = null;
function imageStyles() {
  if (_IS) return _IS;
  try { _IS = require('./image-styles'); } catch (e) { _IS = null; }
  return _IS;
}

// Pool de estilos del rubro: MISMA lógica que GET /api/image-styles.
function demoStylePool(category, business) {
  const IS = imageStyles();
  if (!IS) return [];
  let forbSet = new Set();
  try { forbSet = new Set(IS.forbiddenStyles({ rubro: category, businessName: business || '' }).map((f) => f.code)); } catch (e) {}
  const ok = (s) => !!(s && s.brandSafe && !forbSet.has(s.code));
  let all = IS.STYLES.filter((s) => ok(s) && IS.rubroMatch(s, category));
  if (!all.length) all = IS.STYLES.filter((s) => ok(s) && (s.rubros || []).includes('otro'));
  if (!all.length) all = IS.STYLES.filter(ok);
  return all;
}

// Estilos que nombran OTRO servicio puntual quedan fuera según el público
// (una maquilladora no recibe el estilo "Uñas con esmaltado perfecto").
const STYLE_AUDIENCE_EXCLUDE = {
  makeup: /u[nñ]as|nails|barb|peluquer|hair|pelo|peinado|depilac|cera|cejas|pestañas|brow|lash/i,
  belleza: /barb/i,
  barberia: /u[nñ]as|nails|makeup|maquillaje|lipstick|cosmetic/i,
};

// Tratamiento visual determinístico derivado de los campos del estilo
// (code + prompt del catálogo). Mapeo documentado en DEMO-STYLES.md:
//  - skeleton: duo (antes/después) · centro (cita) · velo (oscuro/cine) ·
//    claro (luminoso/estudio) · abajo/arriba (degradé de marca, por hash)
//  - grade: warm/vivid/soft/cool/neutral según el vocabulario del prompt
//  - crop: 'tight' si el estilo es macro/detalle
function treatmentForStyle(style) {
  const code = String((style && style.code) || '').toLowerCase();
  const pr = String((style && style.prompt) || '').toLowerCase();
  const both = code + ' ' + pr;
  let skeleton;
  if (/before/.test(both) && /after|despu/.test(both)) skeleton = 'duo';
  else if (code.includes('quote') || /\bquote\b/.test(pr)) skeleton = 'centro';
  else if (/dark|night|neon|cinematic|noir|moody|midnight/.test(both)) skeleton = 'velo';
  else if (/bright|airy|clean|minimal|studio|packshot|flat[ -]?lay/.test(both)) skeleton = 'claro';
  else {
    let h = 0;
    for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    skeleton = h % 2 === 0 ? 'abajo' : 'arriba';
  }
  // (v233) El preset DICE MÁS: el vocabulario de temperatura/luz del
  // texto del catálogo deriva el grade con más fidelidad (ámbar/leña/
  // vela → warm; neón/eléctrico → vivid; aireado/delicado → soft;
  // escarcha/menta → cool) y el de encuadre deriva el crop (llenar el
  // cuadro / close extremo → tight). SOLO se derivan parámetros que
  // demo_render.py ya honra (apply_grade: warm/cool/vivid/soft/neutral;
  // crop 'tight' = zoom 1.28). LÍMITE DOCUMENTADO: el viewpoint
  // (flat-lay/cenital) NO tiene consumidor en el render — los esqueletos
  // son duo/centro/velo/claro/abajo/arriba/poster, sin variante
  // cenital — y el subject_scale sale de la familia de arte
  // (buildDemoSpec), no del tratamiento: acá no se inventan parámetros
  // sin consumidor.
  let grade = 'neutral';
  if (/warm|golden|cozy|sunset|gold|ember|firelight|amber|candlelit|sunlit|terracotta/.test(both)) grade = 'warm';
  else if (/vibrant|pop|saturated|vivid|colorful|neon|electric|bold/.test(both)) grade = 'vivid';
  else if (/soft|pastel|muted|dreamy|gentle|airy|delicate|milky/.test(both)) grade = 'soft';
  else if (/cool|fresh|blue|frost|icy|mint/.test(both)) grade = 'cool';
  const crop = /macro|close[ -]?up|detail|zoom|fills the frame|frame[ -]filling|tight crop|extreme close/.test(both) ? 'tight' : 'normal';
  return { skeleton, grade, crop };
}

const KIND_INTENT = { promo: 'promo', tip: 'tips', social: 'testimonio', novedad: 'lanzamiento', reserva: 'producto', sorteo: 'promo' };
// El NOMBRE del estilo se imprime en la pieza: un estilo que nombra un plato
// ("Hamburguesa", "Cazuela de mariscos") solo puede etiquetar un posteo DE
// ESE plato. dishOf devuelve el plato canónico mencionado o null.
const DISH_PATTERNS = [
  ['burger', /hamburgues|burger/i], ['pizza', /pizza/i], ['sushi', /sushi/i],
  ['taco', /taco|burrito/i], ['pasta', /pasta|fideos|ñoquis/i], ['risotto', /risotto/i],
  ['cazuela', /cazuela/i], ['mariscos', /mariscos|marisco/i], ['provoleta', /provoleta/i],
  ['milanesa', /milanesa/i], ['empanada', /empanada/i], ['asado', /asado|parrilla/i],
  ['helado', /helado|ice ?cream/i], ['ramen', /ramen/i],
  ['cafe', /caf[eé]|coffee|latte|cappuccino|espresso|capuchino/i],
  ['croissant', /croissant|medialuna/i], ['brunch', /brunch/i],
  ['pescado', /pescado|fish|salm[oó]n|at[uú]n/i], ['pollo', /pollo|chicken/i],
  ['carne', /carne|meat|steak|bife/i], ['ensalada', /ensalada|salad/i],
  ['sopa', /sopa|soup|caldo/i], ['postre', /postre|dessert|torta|pastel/i],
];
function dishOf(text) {
  const t = String(text || '');
  for (const [key, re] of DISH_PATTERNS) if (re.test(t)) return key;
  return null;
}

// Elige UN estilo del catálogo por posteo: todos distintos, intención del
// posteo primero (misma tabla INTENT_STYLES del producto), diversidad de
// composición garantizada (≥3 esqueletos si hay 3+ posteos).
function pickDemoStyles({ topics, category, subcat, business, feedProfile = null, offerProfile = null, firmaStyle = null, firmaSinVideo = false }) {
  const IS = imageStyles();
  if (!IS) return topics.map(() => null);
  let pool = demoStylePool(category, business);
  const excl = STYLE_AUDIENCE_EXCLUDE[subcat] || STYLE_AUDIENCE_EXCLUDE[category] || null; // (v235) subrubro manda; la categoría respalda
  if (excl) pool = pool.filter((s) => !excl.test(s.code + ' ' + s.name));
  if (!pool.length) pool = demoStylePool(category, business);
  // (v234) SELECCIÓN QUE SABE también en la prueba: el dataset de
  // selección filtra el pool (misma cascada que pickStyle: exigencias
  // jamás, feed/posicionamiento con relajación en cascada) y puntúa
  // cada candidato. evidenceOk: la pieza de antes/después de la prueba
  // es un formato editorial DECLARADO de la pieza (su etiqueta lo
  // dice), no un resultado de un cliente real — el filtro de evidencia
  // es para las semanas automáticas de clientes (pickStyle).
  if (IS.datasetFilterList) {
    try {
      const gate = IS.datasetFilterList(pool, { feedProfile, offerProfile, evidenceOk: true });
      if (gate.kept && gate.kept.length) pool = gate.kept;
    } catch (e) { /* sin dataset: pool como hasta v233 */ }
  }
  // (LOTE ESTILO-PROPIO · 7/11) La firma del cliente es un candidato
  // aunque el pool del rubro no la traiga: el primer posteo de la prueba
  // tiene que verse como los posteos del cliente, no como la casa.
  // Se agrega DESPUÉS del filtro del dataset: el feed del propio cliente
  // es la verdad de base sobre su feed — si el dataset la marcara
  // incompatible, el dataset se equivoca para este cliente, no la firma.
  let firmaObj = null, firmaSkeleton = null;
  if (firmaStyle && typeof firmaStyle === 'string') {
    try { firmaObj = IS.getStyle(firmaStyle) || null; } catch (_) { firmaObj = null; }
    if (firmaObj) {
      if (!pool.some((s) => s.code === firmaObj.code)) pool = [firmaObj].concat(pool);
      try { firmaSkeleton = (treatmentForStyle(firmaObj) || {}).skeleton || null; } catch (_) { firmaSkeleton = null; }
    }
  }
  // La pieza de video de la prueba (índice 2, o la última si hay menos):
  // sin video en el feed del cliente, esa pieza lleva el estilo propio.
  const videoTopicIdx = Math.min(2, Math.max(0, topics.length - 1));
  const used = new Set();
  const usedSkeletons = new Set();
  const picks = topics.map((t, ti) => {
    const intent = KIND_INTENT[t.kind] || 'producto';
    const intentList = (IS.INTENT_STYLES && IS.INTENT_STYLES[intent]) || [];
    let best = null, bestScore = -Infinity;
    for (const s of pool) {
      // La firma puede repetirse en la pieza de video (sin video en el
      // feed, esa pieza también lleva el estilo propio): el resto de las
      // piezas sigue sin repetir estilo.
      if (used.has(s.code) && !(firmaObj && firmaSinVideo && ti === videoTopicIdx && s.code === firmaObj.code)) continue;
      const tr = treatmentForStyle(s);
      let score = Math.random() * 9;
      // (v234) Términos del dataset (la escala de pickStyle dada
      // vuelta: acá mayor puntaje gana) — la intención de venta del
      // tema (trialTopicSales vía deriveTopics; el relleno va capado
      // a autoridad), la línea de feed heredada y el posicionamiento.
      if (IS.datasetScoreDelta) {
        try {
          score -= IS.datasetScoreDelta(s, { feedProfile, offerProfile, salesIntent: t.intent || 'autoridad', kind: t.kind || '' });
        } catch (e) { /* sin dataset: score como hasta v233 */ }
      }
      const ii = intentList.indexOf(s.code);
      if (ii >= 0) score += 100 - ii;
      // Un posteo de ANTES/DESPUÉS pide el estilo antes/después: la pieza
      // tiene que mostrar lo que su etiqueta promete (skeleton duo).
      if (/antes/i.test(String(t.tag || '')) && /before/.test(s.code)) score += 130;
      // Un estilo que nombra un plato solo etiqueta posteos de ese plato.
      const sd = dishOf(`${s.code} ${s.name}`);
      if (sd && dishOf(`${t.headline} ${t.sub} ${t.tag}`) !== sd) score -= 200;
      if (!usedSkeletons.has(tr.skeleton)) score += 40;
      // (LOTE ESTILO-PROPIO · 7/11) La firma manda en el primer posteo
      // y en la pieza de video cuando el cliente no postea video: +2000,
      // por encima de cualquier bono del dataset (un estilo que encaja
      // con el perfil puede sumar ~450 del dataset + intención +
      // esqueleto; la firma es el estilo OBSERVADO del cliente, no una
      // inferencia, y no pierde contra una). El resto de la semana
      // hereda el mismo esqueleto (+60) sin repetir el código.
      if (firmaObj) {
        if (s.code === firmaObj.code) {
          score += (ti === 0 ? 2000 : 80);
          if (firmaSinVideo && ti === videoTopicIdx) score += 2000;
        } else if (firmaSkeleton && tr.skeleton === firmaSkeleton) score += 60;
      }
      if (subcat === 'makeup' && /makeup|beauty|cosmet|glow|skin|lipstick|editorial/i.test(s.code + ' ' + s.name + ' ' + (s.prompt || ''))) score += 15;
      // (v192) Contenido/CM: primero los estilos "de marca" — esqueletos
      // gráficos (cita central, luminoso de estudio) y vocabulario de
      // identidad/diseño. La semana de una agencia tiene que verse como
      // piezas de marca, no como fotos sueltas de stock.
      if (subcat === 'contenido') {
        if (tr.skeleton === 'centro' || tr.skeleton === 'claro') score += 30;
        if (/brand|logo|corporate|identidad|minimal|editorial|magazine|poster|graphic|dise[ñn]o/i.test(s.code + ' ' + s.name + ' ' + (s.prompt || ''))) score += 20;
      }
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (best) { used.add(best.code); usedSkeletons.add(treatmentForStyle(best).skeleton); }
    return best;
  });
  // Reparación de diversidad: si quedaron <3 esqueletos, cambiar picks
  // tardíos por estilos sin usar que aporten un esqueleto nuevo.
  if (topics.length >= 3) {
    const skels = new Set(picks.filter(Boolean).map((s) => treatmentForStyle(s).skeleton));
    if (skels.size < 3) {
      for (let i = picks.length - 1; i >= 0 && skels.size < 3; i--) {
        // (LOTE ESTILO-PROPIO · 7/11) Las piezas de la firma (la primera
        // y la de video sin video en el feed) no se «reparan»: son el
        // estilo del cliente, no un relleno a cambiar por variedad.
        if (firmaObj && (i === 0 || (firmaSinVideo && i === videoTopicIdx))) continue;
        const alt = pool.find((s) => !used.has(s.code) && !skels.has(treatmentForStyle(s).skeleton)
          && ((IS.INTENT_STYLES[KIND_INTENT[topics[i].kind] || 'producto'] || []).includes(s.code) || true));
        if (!alt) break;
        if (picks[i]) used.delete(picks[i].code);
        picks[i] = alt;
        used.add(alt.code);
        skels.add(treatmentForStyle(alt).skeleton);
      }
    }
  }
  return picks;
}

// ---------- (v197) VARIEDAD ESTRUCTURAL de la semana ----------
// Hasta v196 una semana podía repetir ESQUELETO de render con distinto
// titular (el caso que marcó Valentino: 3 "pósters de marca" idénticos).
// Acá la variedad deja de ser un puntaje y pasa a ser GARANTÍA: ninguna
// semana repite style_code (ya lo hacía pickDemoStyles) NI esqueleto de
// render NI par (esqueleto × tipo de fondo). Si el estilo de una pieza
// colisiona, primero se cambia el ESTILO por otro del pool sin usar cuyo
// esqueleto natural esté libre (respetando exclusión de público, regla
// de platos y que el antes/después solo etiqueta posteos de
// antes/después); si el pool no da, se reasigna el esqueleto de render
// a uno genérico libre (nunca duo ni poster: tienen semántica propia)
// conservando grade y crop del estilo. El póster de marca cuenta como
// esqueleto 'poster' en la misma contabilidad (máximo 1 por semana).
const VARIETY_FALLBACK_SKELS = ['abajo', 'arriba', 'claro', 'velo', 'centro'];
function enforceSkeletonVariety({ styleObjs, topics, category, subcat, business, posterAt, feedProfile = null, offerProfile = null }) {
  const overrides = new Map();
  const IS = imageStyles();
  if (!IS) return overrides;
  let pool = demoStylePool(category, business);
  const excl = STYLE_AUDIENCE_EXCLUDE[subcat] || STYLE_AUDIENCE_EXCLUDE[category] || null; // (v235) subrubro manda; la categoría respalda
  if (excl) pool = pool.filter((s) => !excl.test(s.code + ' ' + s.name));
  // (v234) La reparación de variedad respeta el mismo gate del
  // dataset que pickDemoStyles: no puede reintroducir un preset
  // contraindicado para este negocio/feed.
  if (IS.datasetFilterList) {
    try {
      const gate = IS.datasetFilterList(pool, { feedProfile, offerProfile, evidenceOk: true });
      if (gate.kept && gate.kept.length) pool = gate.kept;
    } catch (e) { /* sin dataset: pool como hasta v233 */ }
  }
  const usedCodes = new Set(styleObjs.filter(Boolean).map((s) => s.code));
  const usedSkels = new Set();
  if (posterAt && posterAt.size) usedSkels.add('poster');
  const wantsDuo = (t) => /antes/i.test(String((t && t.tag) || ''));
  const skelOf = (s) => treatmentForStyle(s).skeleton;
  const counted = new Set();
  // Fase A: un posteo de antes/después con su estilo before reserva duo.
  styleObjs.forEach((s, i) => {
    if (!s || (posterAt && posterAt.has(i))) return;
    if (wantsDuo(topics[i]) && /before/.test(s.code) && skelOf(s) === 'duo') {
      usedSkels.add('duo');
      counted.add(i);
    }
  });
  styleObjs.forEach((s, i) => {
    if (!s || counted.has(i) || (posterAt && posterAt.has(i))) return;
    const t = topics[i] || {};
    const sk = skelOf(s);
    // Un duo sin tema de antes/después también "colisiona": sus chips
    // ANTES/DESPUÉS mentirían en un posteo común.
    const collision = usedSkels.has(sk) || (sk === 'duo' && !wantsDuo(t));
    if (!collision) { usedSkels.add(sk); return; }
    const alt = pool.find((c) => {
      if (usedCodes.has(c.code)) return false;
      const cs = skelOf(c);
      if (usedSkels.has(cs)) return false;
      if (cs === 'duo' && !wantsDuo(t)) return false;
      const sd = dishOf(`${c.code} ${c.name}`);
      if (sd && dishOf(`${t.headline || ''} ${t.sub || ''} ${t.tag || ''}`) !== sd) return false;
      return true;
    });
    if (alt) {
      usedCodes.delete(s.code);
      usedCodes.add(alt.code);
      styleObjs[i] = alt;
      usedSkels.add(skelOf(alt));
      return;
    }
    const free = VARIETY_FALLBACK_SKELS.find((x) => !usedSkels.has(x));
    if (free) {
      const tr = treatmentForStyle(s);
      overrides.set(i, { skeleton: free, grade: tr.grade, crop: tr.crop });
      usedSkels.add(free);
    }
  });
  return overrides;
}

// ---------- (v205) LENGUAJES DE DISEÑO de la semana ----------
// Ampliación de Valentino (2026-10-18, con la galería de Predis por
// rubro como referencia): no alcanza con que cada pieza tenga un
// esqueleto distinto (v197) si las 5 se LEEN con un solo lenguaje —
// la semana de Mili salió con tratamientos distintos pero el mismo
// sistema visual (masthead + bloque + CTA idénticos). Un LENGUAJE es
// el sistema que el ojo distingue de un vistazo: dónde vive el
// titular, qué superficie manda y cómo se compone. Los esqueletos de
// foto con bloque abajo (abajo + velo, su variante cine) cuentan como
// UN solo lenguaje. Regla exigible de la semana (n>=3):
//   - al menos 3 lenguajes distintos;
//   - ningún lenguaje más de 2 veces.
// La reparación mueve ESQUELETOS vía el mismo mapa de overrides de
// v197 (nunca rompe la unicidad de esqueleto, nunca toca el póster ni
// un dúo de antes/después, y solo usa esqueletos sin prerrequisitos:
// claro/centro/arriba/abajo).
const DESIGN_LANGUAGES = {
  abajo: 'foto-abajo', velo: 'foto-abajo',
  arriba: 'foto-arriba',
  claro: 'editorial',
  centro: 'panel',
  duo: 'split',
  poster: 'grafico',
};
function designLanguageOf(skeleton) {
  return DESIGN_LANGUAGES[skeleton] || 'foto-abajo';
}
const DESIGN_REPAIR_SKELS = ['claro', 'centro', 'arriba', 'abajo'];
function enforceDesignLanguages({ styleObjs, topics, overrides, posterAt }) {
  const n = (styleObjs || []).length;
  if (n < 3) return overrides;
  const effTr = (i) => (overrides.get(i) || (styleObjs[i] ? treatmentForStyle(styleObjs[i]) : null));
  const skelAt = (i) => (posterAt && posterAt.has(i)) ? 'poster' : ((effTr(i) || {}).skeleton || 'abajo');
  const counts = () => {
    const m = new Map();
    for (let i = 0; i < n; i++) {
      const L = designLanguageOf(skelAt(i));
      m.set(L, (m.get(L) || 0) + 1);
    }
    return m;
  };
  let guard = 0;
  while (guard++ < 16) {
    const m = counts();
    const langs = [...m.keys()];
    const over = langs.filter((L) => m.get(L) > 2);
    if (langs.length >= 3 && !over.length) break;
    // Posteo a mover: de un lenguaje sobrerrepresentado o, si faltan
    // lenguajes, de uno con más de un posteo. Nunca el póster (su
    // slot manda) ni un dúo (su split ES la promesa del posteo).
    let idx = -1;
    for (let i = n - 1; i >= 0; i--) {
      if (posterAt && posterAt.has(i)) continue;
      if (skelAt(i) === 'duo') continue;
      const L = designLanguageOf(skelAt(i));
      if (over.includes(L) || (langs.length < 3 && (m.get(L) || 0) > 1)) { idx = i; break; }
    }
    if (idx < 0) break;
    const usedSkels = new Set(Array.from({ length: n }, (_, i) => skelAt(i)));
    const cur = effTr(idx) || { grade: 'neutral', crop: 'normal' };
    const cand = DESIGN_REPAIR_SKELS.find((s) => {
      if (usedSkels.has(s)) return false; // unicidad de esqueleto (v197) intacta
      const L = designLanguageOf(s);
      if (langs.length < 3 && (m.get(L) || 0) > 0) return false; // falta variedad: solo suma un lenguaje NUEVO
      if ((m.get(L) || 0) >= 2) return false; // no crear un lenguaje con 3
      return true;
    });
    if (!cand) break;
    overrides.set(idx, { skeleton: cand, grade: cur.grade, crop: cur.crop });
  }
  return overrides;
}

// ---------- Colores elegidos por el visitante ----------
const DEMO_COLOR_DEFAULTS = { accent: '#2793C8', btn: '#FEC14D' };

function cleanHex(v, fallback) {
  const s = String(v || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

// Texto legible sobre un fondo de color: blanco o navy según luminancia.
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#0A1E33' : '#FFFFFF';
}

// (v196) El color OSCURO de la paleta para el fondo pleno del póster de
// marca: se toma el más oscuro entre accent y btn y se lo baja a una
// luminancia ~0,145 preservando el tono (escala RGB). Con la paleta de
// Posty (amarillo #F9C00E / celeste #1386C7) da un azul profundo de marca.
function posterBgFor(accent, btn) {
  const lum = (h) => {
    const v = parseInt(h.slice(1), 16);
    return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
  };
  const base = lum(accent) <= lum(btn) ? accent : btn;
  const v = parseInt(base.slice(1), 16);
  let r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255 || 1;
  const target = 0.145;
  if (L > target) {
    const s = target / L;
    r = Math.round(r * s); g = Math.round(g * s); b = Math.round(b * s);
  }
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// (v197) El fondo CLARO del póster cuando el feed del visitante es
// LUMINOSO: el color más claro de su paleta llevado a una luminancia
// ~0,86 (crema/tinte de su marca, no un blanco genérico). Con la paleta
// de Posty da un crema amarillo — el registro de su feed real.
function posterBgLightFor(accent, btn) {
  const lum = (h) => {
    const v = parseInt(h.slice(1), 16);
    return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
  };
  const base = lum(accent) >= lum(btn) ? accent : btn;
  const v = parseInt(base.slice(1), 16);
  const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const target = 0.86;
  if (L >= target) return base.toUpperCase();
  const t = (target - L) / (1 - L);
  const mix = (c) => Math.round(c + (255 - c) * t);
  return '#' + [mix(r), mix(g), mix(b)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function demoColors(accent, btn, register) {
  const a = cleanHex(accent, DEMO_COLOR_DEFAULTS.accent);
  const b = cleanHex(btn, DEMO_COLOR_DEFAULTS.btn);
  return {
    accent: a,
    accent_text: textOn(a),
    headline: '#0A1E33',
    subline: '#47617A',
    btn: b,
    btn_text: textOn(b),
    watermark: '#47617A',
    // (v197) Registro heredado del feed: luminoso → póster claro con
    // textos oscuros (poster_dark = el color oscuro de su paleta);
    // oscuro o sin perfil → el póster oscuro de siempre.
    poster_bg: register === 'light' ? posterBgLightFor(a, b) : posterBgFor(a, b),
    poster_dark: posterBgFor(a, b),
  };
}

// ---------- Rate limit: 5 generaciones por IP por día ----------
function clientIp(req) {
  const fwd = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.ip || req.socket?.remoteAddress || 'unknown';
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Anti-spam honesto: 5 generaciones por IP por día ----------
// El intento se RESERVA al arrancar (consumeTrialAttempt, atómico) y se
// REEMBOLSA si la generación falla o el stream se corta antes de entregar el
// resultado (refundTrialAttempt). Una generación fallida nunca consume.
//
// Concurrencia: consumeTrialAttempt hace check+increment en UNA sola sentencia
// SQL atómica, así que 2 requests simultáneos no pueden pasar de 5
// (node:sqlite es sincrónico: tampoco hay interleaving en JS).
function trialDayCount(ip) {
  const row = db.prepare('SELECT count FROM demo_usage WHERE ip = ? AND day = ?').get(ip, todayStr());
  return row ? row.count : 0;
}

// Solo lectura: { allowed, remaining }. No consume nada.
function checkTrialAllowed(ip) {
  const count = trialDayCount(ip);
  const limit = demoLimitPerDay();
  return { allowed: count < limit, remaining: Math.max(0, limit - count) };
}

// Reserva un intento de forma ATÓMICA. Devuelve { ok, remaining }:
// ok=false si ya llegó al tope del día (no se consume nada).
function consumeTrialAttempt(ip) {
  const day = todayStr();
  // Limpieza liviana de días viejos (cada tanto)
  try {
    if (Math.random() < 0.05) db.exec(`DELETE FROM demo_usage WHERE day < date('now', '-7 days')`);
  } catch (_) {}
  const info = db.prepare(
    `INSERT INTO demo_usage (ip, day, count) VALUES (?, ?, 1)
     ON CONFLICT(ip, day) DO UPDATE SET count = count + 1 WHERE count < ?`
  ).run(ip, day, demoLimitPerDay(day));
  if (!info || info.changes < 1) return { ok: false, remaining: 0 };
  const count = trialDayCount(ip);
  return { ok: true, remaining: Math.max(0, demoLimitPerDay(day) - count) };
}

// Reembolsa un intento reservado (falla de generación / stream cortado a mitad).
// Nunca baja de 0.
function refundTrialAttempt(ip) {
  try {
    db.prepare(
      `UPDATE demo_usage SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END
       WHERE ip = ? AND day = ?`
    ).run(ip, todayStr());
  } catch (_) {}
}

// Compat: antes checkRateLimit() además incrementaba el contador. Ahora es solo
// lectura (ver checkTrialAllowed); el consumo se hace con
// consumeTrialAttempt() + refundTrialAttempt().
function checkRateLimit(ip) {
  return checkTrialAllowed(ip);
}

// ---------- Parser multipart/form-data mínimo (sin dependencias) ----------
// Espera el body crudo como Buffer (express.raw). Devuelve { fields, file }.
function parseMultipart(req, body) {
  const ct = req.headers['content-type'] || '';
  const m = ct.match(/boundary=([^;]+)/);
  if (!m) throw new Error('Formulario inválido');
  const boundary = Buffer.from('--' + m[1].trim().replace(/^"|"$/g, ''));
  const endMark = Buffer.from('--' + m[1].trim().replace(/^"|"$/g, '') + '--');
  if (!Buffer.isBuffer(body) || body.length === 0) throw new Error('Formulario vacío');

  const fields = {};
  let file = null;
  let pos = 0;
  while (true) {
    const bStart = body.indexOf(boundary, pos);
    if (bStart === -1) break;
    if (body.indexOf(endMark, bStart) === bStart) break;
    let p = bStart + boundary.length;
    if (body[p] === 0x0d && body[p + 1] === 0x0a) p += 2; // \r\n
    const hEnd = body.indexOf('\r\n\r\n', p);
    if (hEnd === -1) break;
    const headers = body.slice(p, hEnd).toString('latin1');
    const contentStart = hEnd + 4;
    let contentEnd = body.indexOf(boundary, contentStart);
    if (contentEnd === -1) break;
    contentEnd -= 2; // quita \r\n previo
    const disp = (headers.match(/Content-Disposition:[^\r\n]*/i) || [''])[0];
    const nameM = disp.match(/name="([^"]*)"/);
    const fileM = disp.match(/filename="([^"]*)"/);
    const typeM = (headers.match(/Content-Type:\s*([^\r\n;]+)/i) || [])[1];
    const data = body.slice(contentStart, contentEnd);
    if (fileM && nameM && nameM[1] === 'photo') {
      const filename = fileM[1];
      if (filename && data.length > 0) {
        if (data.length > MAX_FILE_BYTES) throw new Error('La foto no puede superar los 5MB');
        file = { buffer: data, filename, mimetype: (typeM || '').trim().toLowerCase() };
      }
    } else if (nameM) {
      fields[nameM[1]] = data.toString('utf8');
    }
    pos = contentEnd + 2;
  }
  return { fields, file };
}

function validImageKind(file) {
  const b = file.buffer;
  if (!b || b.length < 12) return null;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isJpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isWebp = b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  const okType = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.mimetype);
  if ((isPng || isJpg || isWebp) && okType) return isPng ? 'png' : isJpg ? 'jpg' : 'webp';
  return null;
}

// ---------- Objetivo del visitante ("¿Qué querés lograr?") ----------
// Detección simple por palabras clave: reordena los temas para que el más
// relevante vaya primero, y suma su frase al caption del primer posteo.
function sanitizeGoal(g) {
  return String(g || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

const GOAL_RULES = [
  { kind: 'promo', kws: ['promo', 'descuento', 'oferta', '2x1', 'off', 'liquidaci', 'vender', 'venta', 'vend', 'canje', 'usado', 'trade'] },
  { kind: 'reserva', kws: ['reserva', 'turno', 'cita', 'visita'] },
  { kind: 'novedad', kws: ['nuevo', 'nueva', 'lanzamiento', 'lleg', 'modelo'] },
  { kind: 'sorteo', kws: ['sorteo'] },
  { kind: 'social', kws: ['comunidad', 'clientes', 'fidelizar', 'familia'] },
];
// Objetivo elegido en las preguntas previas de /prueba: se inyecta como
// palabras clave para que el reorder de arriba lo tenga en cuenta siempre.
const GOAL_KEY_KWS = {
  vender: 'vender promo oferta',
  seguidores: 'sorteo seguidores',
  lanzamiento: 'lanzamiento nuevo',
  fidelizar: 'comunidad clientes',
};

// Palabras vacías para extraer frases con sentido del párrafo del cliente.
const GOAL_STOP = new Set(('que de la el los las un una y o en con para por mi mis tu tus su sus del al se me te nos como mas muy tan este esta esto estos estas ese esa hay son es esta estan quiero queremos busco buscamos hago hacemos tengo tenemos vendo vendemos nuestro nuestra nuestros nuestras a e ni pero si no si tambien algo asi hacer hacen ser estoy estan este los del').split(' '));

// Extrae la frase del cliente alrededor de una palabra clave ("plan canje",
// "últimos modelos"): 1 a 3 palabras previas (sin cruzar comas ni puntos) +
// la palabra completa. Devuelve '' si no hay una frase de 2+ palabras usable.
function phraseAround(goal, kw) {
  const clean = sanitizeGoal(goal);
  if (clean.length < 30) return '';
  const low = clean.toLowerCase();
  const k = String(kw).toLowerCase();
  let idx = low.indexOf(k);
  while (idx >= 0) {
    const m = clean.slice(idx).match(/^[a-záéíóúñü]+/i);
    const word = m ? m[0] : kw;
    // Solo las palabras después de la última coma/punto: no cruzar de cláusula.
    const before = clean.slice(0, idx).split(/[.!?;,]+/).pop().split(/\s+/).filter(Boolean)
      .map((w) => w.replace(/^[¿¡"'«(]+|[.,;:!?)"'»)]+$/g, ''));
    // Probar de la frase más corta a la más larga: titulares punchy.
    for (let take = 1; take <= 3 && take <= before.length; take++) {
      const words = [...before.slice(-take), word];
      while (words.length > 1 && GOAL_STOP.has(words[0].toLowerCase())) words.shift();
      const phrase = words.join(' ');
      if (phrase.split(/\s+/).length >= 2 && phrase.length >= 6 && phrase.length <= 42) return phrase;
    }
    idx = low.indexOf(k, idx + 1);
  }
  return '';
}

// (v274 · MODO EN) Reglas de objetivo en inglés: mismos kinds, keywords EN.
const GOAL_RULES_EN = [
  { kind: 'promo', kws: ['promo', 'discount', 'offer', 'sale', 'sell', 'deal', 'trade-in', 'clearance', 'off'] },
  { kind: 'reserva', kws: ['booking', 'bookings', 'appointment', 'appointments', 'reserve', 'reservation'] },
  { kind: 'novedad', kws: ['new', 'launch', 'arrived', 'just landed', 'model'] },
  { kind: 'sorteo', kws: ['giveaway', 'raffle'] },
  { kind: 'social', kws: ['community', 'customers', 'loyal', 'family'] },
];
const GOAL_KEY_KWS_EN = {
  vender: 'sell promo offer',
  seguidores: 'giveaway followers',
  lanzamiento: 'launch new',
  fidelizar: 'community customers',
};

function applyGoal(topics, goal, goal_key, hasPhoto, lang) {
  const en = lang === 'en';
  const RULES = en ? GOAL_RULES_EN : GOAL_RULES;
  const KEY_KWS = en ? GOAL_KEY_KWS_EN : GOAL_KEY_KWS;
  // (LOTE LÍNEAS-ROJAS-TITULAR · 7/11) La línea de vetos del goal no
  // ordena temas ni se cita en el caption («Tal como pediste: LÍNEAS
  // ROJAS…»): se saca antes de limpiar y de buscar palabras clave.
  const clean = sanitizeGoal(clientDigest.stripVetoLines(goal));
  const keyKws = (goal_key && KEY_KWS[goal_key]) ? KEY_KWS[goal_key] + ' ' : '';
  if (!clean && !keyKws) return { topics, goalLine: '' };
  const g = (keyKws + clean).toLowerCase();
  let ordered = topics;
  for (const r of RULES) {
    const i = topics.findIndex((t) => t.kind === r.kind);
    if (i >= 0 && r.kws.some((k) => g.includes(k))) {
      if (i > 0) ordered = [topics[i], ...topics.slice(0, i), ...topics.slice(i + 1)];
      break;
    }
  }
  // SIN foto real del cliente el posteo usa foto stock genérica del rubro: NO
  // se personaliza el titular con el producto específico que nombró ("buzo
  // adidas última"), porque la foto no sería ese producto y el posteo quedaría
  // roto (regla: la foto tiene que coincidir con el producto). El "Tal como
  // pediste" igual muestra en el caption que lo escuchamos.
  if (!hasPhoto) {
    const short = clean.length > 140 ? clean.slice(0, 140).trimEnd() + '…' : clean;
    return { topics: ordered, goalLine: (en ? '\nAs you asked: ' : '\nTal como pediste: ') + short };
  }
  // Titular con las palabras del cliente: si el párrafo nombra algo que un
  // posteo también nombra (ej. "plan canje"), ese posteo usa su frase como
  // titular. Solo el primer match, para no recargar.
  let usedPhrase = false;
  const personalized = ordered.map((t) => {
    if (usedPhrase) return t;
    const hay = (t.headline + ' ' + t.caption).toLowerCase();
    for (const r of RULES) {
      if (r.kind !== t.kind) continue;
      const kw = r.kws.find((k) => g.includes(k) && hay.includes(k));
      if (!kw) continue;
      const phrase = phraseAround(clean, kw);
      if (!phrase) continue;
      usedPhrase = true;
      return { ...t, headline: phrase.charAt(0).toUpperCase() + phrase.slice(1) };
    }
    return t;
  });
  // Si ya se personalizó un titular, no hace falta el "Tal como pediste".
  if (usedPhrase) return { topics: personalized, goalLine: '' };
  const short = clean.length > 140 ? clean.slice(0, 140).trimEnd() + '…' : clean;
  return { topics: personalized, goalLine: (en ? '\nAs you asked: ' : '\nTal como pediste: ') + short };
}

// ---------- Render con PIL (Python3) ----------
let _pythonOk = null;
function pythonAvailable() {
  if (_pythonOk !== null) return _pythonOk;
  try {
    execFileSync('python3', ['-c', 'import PIL.Image'], { timeout: 20000, stdio: 'ignore' });
    _pythonOk = true;
  } catch (_) {
    _pythonOk = false;
  }
  return _pythonOk;
}

function runDemoRender(args, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    execFile('python3', args, { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const msg = String(stderr || err.message).split('\n').slice(-6).join(' ').slice(0, 400);
        return reject(new Error('Render falló: ' + msg));
      }
      resolve(stdout);
    });
  });
}

// El video de la semana: demo_video.py anima los diseños con zoom suave
// (zoompan de ffmpeg). Con 2+ diseños hace un TOUR: recorre las piezas con
// cortes cortos (como un reel de verdad); con 1 solo, el Ken Burns clásico
// de 6 segundos.
// TIMEOUT DURO (fix 2026-10-18): antes el execFile no tenía timeout — si
// ffmpeg quedaba hambriento de CPU en el contenedor (en vez de morir), el
// paso de video colgaba sin techo y la semana entera esperaba. En local el
// tour tarda ~4-7 s: 60 s es ~10x de margen para CPU compartida; el clásico
// (menos frames, una sola entrada) lleva 45 s. Si se excede, execFile mata
// el proceso (SIGKILL) y la degradación de renderVideoB64 decide.
const VIDEO_TOUR_TIMEOUT_MS = 60000;
const VIDEO_CLASSIC_TIMEOUT_MS = 45000;
function renderDemoVideo(imagePaths, runDir, idx) {
  return new Promise((resolve, reject) => {
    const out = path.join(runDir, `post-${idx == null ? 2 : idx}.mp4`);
    let paths = (Array.isArray(imagePaths) ? imagePaths : [imagePaths]).filter(Boolean);
    if (paths.length >= 2) {
      // El tour ARRANCA en el diseño del propio posteo video (v195): si
      // empezara en el diseño N°1, la celda del reel mostraría al inicio
      // (y en foto fija) el mismo diseño que la celda del primer posteo —
      // se lee como repetido. Wrap-around: [idx, idx+1, …, n-1, 0, …, idx-1].
      // Si el diseño del video ya es el primero, nada cambia.
      const start = Math.min(Math.max(idx == null ? 2 : idx, 0), paths.length - 1);
      if (start > 0) paths = paths.slice(start).concat(paths.slice(0, start));
    }
    const isTour = paths.length >= 2;
    const args = isTour
      ? [DEMO_VIDEO_SCRIPT, '--tour', out, '1.4', ...paths]
      : [DEMO_VIDEO_SCRIPT, paths[0], out, '6'];
    const opts = {
      timeout: isTour ? VIDEO_TOUR_TIMEOUT_MS : VIDEO_CLASSIC_TIMEOUT_MS,
      killSignal: 'SIGKILL',
      maxBuffer: 16 * 1024 * 1024,
    };
    execFile('python3', args, opts, (err, stdout, stderr) => {
      if (err) return reject(new Error('video: ' + String(stderr || err.message).slice(0, 200)));
      try { resolve(fs.readFileSync(out)); }
      catch (e) { reject(e); }
    });
  });
}

// ---------- Orquestador ----------
// (FIX-ENTRADA-PRUEBA · 5/11) Variables de plantilla sin reemplazar en
// texto visible de un tema: clave=valor (ej. «tema=tip»), {{...}} o
// ${...}. Un tema que trae una NUNCA llega a la semana (fail-closed):
// dropTemplateVarTopics lo saca del pool antes de elegir la ventana.
// El `=` con espacios («a = b») no se caza acá a propósito: el texto
// normal no trae `=` pegado a una clave, y las vías conocidas (línea del
// draft, minería del fundamento) ya no lo producen — ver draftGoalLines,
// formTextBase e isPlausibleOfferItem.
const TEMPLATE_VAR_RE = /\b[a-zA-Z_][\w.-]*=[^\s]{1,60}|\{\{[^}]*\}\}|\$\{[^}]*\}/;
function topicHasTemplateVar(t) {
  if (!t) return false;
  for (const f of ['headline', 'subline', 'caption', 'cta']) {
    const s = String((t && t[f]) || '');
    if (s && TEMPLATE_VAR_RE.test(s)) return true;
  }
  return false;
}
function dropTemplateVarTopics(list) {
  const out = [];
  for (const t of (Array.isArray(list) ? list : [])) {
    if (topicHasTemplateVar(t)) {
      try { console.error('[demo] tema descartado por variable de plantilla:', String((t && (t.headline || t.caption)) || '').slice(0, 120)); } catch (e) {}
      continue;
    }
    out.push(t);
  }
  return out;
}
// (LOTE CAPTIONS-DE-LA-SEMANA) PUERTA DE TEXTO EN EL ARMADO: todo
// caption que entra a la semana de la prueba — venga del fundamento
// (deriveTopics, que ya la corre en mk) o del catálogo de relleno —
// pasa por captionPuertaTexto: arranque en minúscula por tema crudo
// interpolado o fragmento colgante al inicio o al cierre = el tema no
// entra (fail-closed con registro, la misma vara que la red de
// variables de plantilla de acá arriba). Antes de este lote la única
// puerta de texto era la del slot 0 y solo miraba fragmentos EN: el
// caption del posteo 675 de Blind Barber («bar is one of the most
// requested things…», slot 3) no pasó por ninguna.
function dropCaptionGateTopics(list, lang) {
  const out = [];
  for (const t of (Array.isArray(list) ? list : [])) {
    const clase = t && t.caption ? clientDigest.captionPuertaTexto(t.caption, { en: lang === 'en', names: [t.digest_anchor || ''] }) : null;
    if (clase) {
      try { console.error('[demo] tema descartado por la puerta de captions (' + clase + '):', String((t && t.caption) || '').slice(0, 120)); } catch (e) {}
      continue;
    }
    out.push(t);
  }
  return out;
}

// (LOTE IDIOMA-POSTEO-MARCA · v922) Idioma en que postea LA MARCA.
// REGLA (Valentino, caso Veja 11/11): titular, caption y texto dentro
// de la imagen van en el idioma en que postea la marca, detectado de su
// Instagram (y su web como respaldo), NUNCA en el idioma de la prueba
// o la interfaz. El idioma de la prueba solo manda en el cromo de la UI.
// Detección determinística, sin LLM ni red: conteo de stopwords sobre
// las palabras de la marca. Devuelve 'en' | 'es' o null cuando no hay
// señal clara (el llamador cae al idioma de la prueba como fallback
// documentado, no como regla). Señales en orden: captions de IG primero,
// texto de la web después. Una fuente solo decide con ≥3 aciertos y
// ventaja ≥2: captions cortos, emojis o marcas bilingües caen al
// siguiente nivel en vez de adivinar.
// (LOTE INGESTA) Dos niveles más, sin bajar el umbral v922: el pool
// combinado IG+web (dos fuentes débiles que apuntan al mismo idioma
// deciden juntas) y el idioma declarado del sitio (siteLang, <html
// lang>) como última señal antes del fallback.
const BRAND_LANG_STOPWORDS = {
  en: ['the', 'and', 'for', 'with', 'you', 'your', 'our', 'new', 'shop', 'now', 'from', 'this', 'that', 'are', 'was', 'will', 'can', 'get', 'discover', 'collection', 'available', 'free', 'shipping', 'love', 'thank', 'welcome', 'here', 'today', 'week', 'look', 'feel', 'made', 'wear', 'step', 'into', 'every', 'day', 'all', 'more', 'only', 'just', 'like', 'when', 'their', 'they', 'them', 'his', 'her', 'its', 'out', 'off', 'sale', 'drop', 'limited', 'back', 'stock', 'my', 'we', 'us', 'is', 'it', 'of', 'to', 'be', 'have', 'has', 'by', 'at', 'on', 'or', 'not', 'but', 'what', 'which', 'there', 'any', 'one', 'two', 'first', 'best', 'meet', 'join', 'stay', 'tuned', 'coming', 'soon', 'ready', 'crafted', 'designed'],
  es: ['el', 'la', 'los', 'las', 'de', 'en', 'y', 'con', 'para', 'por', 'un', 'una', 'unos', 'unas', 'tu', 'tus', 'su', 'sus', 'es', 'son', 'está', 'están', 'nuevo', 'nueva', 'nuevos', 'nuevas', 'ahora', 'hoy', 'esta', 'este', 'estas', 'estos', 'también', 'más', 'muy', 'sin', 'cada', 'cuando', 'compra', 'comprar', 'envío', 'gratis', 'descubre', 'mira', 'ven', 'te', 'se', 'que', 'del', 'al', 'lo', 'le', 'nos', 'mi', 'mis', 'nuestro', 'nuestra', 'nuestros', 'nuestras', 'viene', 'llega', 'llegó', 'gracias', 'bienvenidos', 'bienvenidas', 'semana', 'día', 'todos', 'todas', 'siempre', 'nunca', 'donde', 'cómo', 'puedes', 'puede'],
};
function detectBrandLang({ captions, webText, siteLang } = {}) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const score = (text) => {
    const words = norm(text).replace(/https?:\/\/\S+/g, ' ').split(/[^a-z]+/).filter(Boolean);
    let en = 0, es = 0;
    for (const w of words) {
      if (BRAND_LANG_STOPWORDS.en.includes(w)) en++;
      if (BRAND_LANG_STOPWORDS.es.includes(w)) es++;
    }
    return { en, es };
  };
  // Umbral v922 (NO se baja: la suite lo fija — «New drop» 2 hits →
  // null; bilingüe 5v4 → null): una fuente solo decide con ≥3 aciertos
  // y ventaja ≥2. El refuerzo de este lote NO es bajar el umbral: es
  // que las fuentes débiles SUMEN (pool) y que el sitio declare su
  // idioma (siteLang) antes del fallback.
  const decide = ({ en, es }) => {
    if (en >= 3 && en - es >= 2) return 'en';
    if (es >= 3 && es - en >= 2) return 'es';
    return null;
  };
  const capText = (Array.isArray(captions) ? captions : []).map((c) => String(c || '')).join('\n');
  const capScore = score(capText);
  const fromCaps = decide(capScore);
  if (fromCaps) return fromCaps;
  const webScore = score(webText);
  const fromWeb = decide(webScore);
  if (fromWeb) return fromWeb;
  // (LOTE INGESTA) Señal combinada: cada fuente sola puede quedar
  // corta (captions poéticos de una línea; web de nombres propios
  // —«Mojave Ghost», «Esplar»— con casi ningún stopword), pero si
  // AMBAS apuntan al mismo idioma, la suma decide. Sin ponderar: el
  // pool es la suma cruda, con el mismo umbral v922.
  const fromPool = decide({ en: capScore.en + webScore.en, es: capScore.es + webScore.es });
  if (fromPool) return fromPool;
  // (LOTE INGESTA) Idioma declarado del sitio (<html lang>, que
  // fetchBusinessSite trae como webData.siteLang): el contenido
  // principal de un sitio declara su idioma. Última señal antes del
  // fallback — después de las textuales, porque el tema puede mentir
  // declarándolo por defecto.
  const sl = String(siteLang || '').toLowerCase().slice(0, 2);
  if (sl === 'en' || sl === 'es') return sl;
  return null;
}

// (LOTE L2 · FALLBACK HONESTO DE IDIOMA) Decisión del idioma del
// CONTENIDO de la prueba, con la evidencia a la vista. NO cambia
// detectBrandLang ni sus umbrales v922: solo decide QUÉ HACER cuando
// la detección da null. Devuelve { contentLang, needsChoice, source,
// siteLangDeclared, detected, evidence }:
//  - brandLang 'en'/'es' (el usuario lo eligió en el formulario, un
//    toque, solo cuando hizo falta): manda, source 'user'.
//  - detectado ('en'/'es' por captions/web/siteLang): manda, 'detected'.
//  - null Y el sitio declara un tercer idioma (siteLangRaw 'fr', 'de',
//    ...): needsChoice true, contentLang null — NO se cae en silencio
//    al idioma del visitante. El llamador vuelve a pedir el dato
//    (falta_idioma_marca) y la generación NO arranca.
//  - null sin tercer idioma: fallback al visitante, source
//    'visitor-fallback' — el comportamiento v922 documentado, intacto.
// Opción elegida (ver STATUS): preguntar, no adivinar. La (b) —
// bio/otros textos como señal — no resuelve nada cuando TODO el texto
// legible está en el tercer idioma (el caso Veja: ni la bio ni la web
// dicen en qué idioma postea la marca). La (c) — marcar post_lang como
// no-confiable y que el gate lo sepa — se hace ADEMÁS (post_lang_source
// en el digest), pero el gate tampoco sabe el idioma correcto: solo
// reintentaría en el mismo idioma equivocado. Preguntar cuesta un toque
// y SOLO dispara en el caso ambiguo; el onboarding de un clic del caso
// normal queda intacto. Límite honesto: el picker ofrece solo English /
// Español porque son los dos idiomas de contenido que el generador
// soporta (detectBrandLang solo devuelve en/es); una marca que postea
// en francés no tiene opción correcta hoy — pero al menos ya no se le
// genera en silencio en español.
function resolveBrandLangDecision({ captions, webText, siteLang, siteLangRaw, lang, brandLang } = {}) {
  const clean2 = (v) => String(v || '').trim().toLowerCase().slice(0, 2);
  const userLang = clean2(brandLang);
  const raw = clean2(siteLangRaw);
  if (userLang === 'en' || userLang === 'es') {
    return { contentLang: userLang, needsChoice: false, source: 'user', siteLangDeclared: raw, detected: null, evidence: 'brand_lang=' + userLang + ' (elegido por el usuario en el formulario)' };
  }
  const detected = detectBrandLang({ captions, webText, siteLang });
  if (detected) {
    return { contentLang: detected, needsChoice: false, source: 'detected', siteLangDeclared: raw, detected, evidence: 'detectBrandLang=' + detected };
  }
  if (raw && raw !== 'en' && raw !== 'es') {
    return { contentLang: null, needsChoice: true, source: 'unconfirmed', siteLangDeclared: raw, detected: null, evidence: 'site declares ' + raw + ', no captions/text signal — asking the user, no silent visitor fallback' };
  }
  const fb = (String(lang || '').trim().toLowerCase() === 'en') ? 'en' : 'es';
  return { contentLang: fb, needsChoice: false, source: 'visitor-fallback', siteLangDeclared: raw, detected: null, evidence: 'no signal and no third language declared — visitor fallback ' + fb + ' (v922, documentado)' };
}

// (LOTE PRUEBA-CON-FOTOS-REALES) EL MERCADO DEL CONTENIDO sale del
// negocio, no de la landing: si el idioma de SU marca se detectó de SU
// material (sus captions, su web — source 'detected') o lo declaró él
// en el formulario (source 'user'), ese idioma manda el mercado de los
// hashtags y los textos: inglés → US; español → su país declarado si
// es un mercado hispano, y si no, AR (el mercado histórico por defecto
// del catálogo en español). Sin detección (visitor-fallback o sin
// confirmar), manda el país del formulario, como hasta hoy. El país
// del PAYLOAD (riel de pago al registrarse) NO pasa por acá: es otra
// superficie y sigue siendo el declarado en el formulario.
const TRIAL_ES_MARKETS = new Set(['AR', 'UY', 'MX', 'ES', 'CL', 'CO', 'PE', 'VE', 'PY', 'BO', 'EC', 'GT', 'CR', 'PA', 'DO', 'SV', 'HN', 'NI', 'CU']);
function trialMarketCountry({ contentLang, source, formCountry } = {}) {
  const fc = String(formCountry || '').trim().toUpperCase();
  const detected = source === 'detected' || source === 'user';
  if (detected && contentLang === 'en') return 'US';
  if (detected && contentLang === 'es') return TRIAL_ES_MARKETS.has(fc) ? fc : 'AR';
  return fc || (contentLang === 'en' ? 'US' : 'AR');
}

// ---------- LOTE PRIMER-POSTEO-MEJOR (5 mejoras + regla <30 s) ----------
// Presupuesto duro de generación (regla Valentino 12/11 01:24): desde
// que se envía el formulario hasta que el primer posteo se ve, menos de
// 30 segundos. El render de la semana (python) y el video tienen este
// tope; si expira, el primer posteo sale con la foto real (fallback),
// nunca un spinner de minutos sin error.
const FIRST_POST_RENDER_BUDGET_MS = 20000;
const FIRST_POST_VIDEO_BUDGET_MS = 8000;
const FIRST_POST_RETRY_BUDGET_MS = 60000;

// raceMs local (server.js tiene el suyo; demo.js no): una promesa que
// expira devuelve null en vez de colgar. Nunca tira.
function raceMsLocal(p, ms) {
  return Promise.race([Promise.resolve(p), new Promise((r) => setTimeout(() => r(null), ms))]).catch(() => null);
}

// textLangOf: idioma de UN texto corto (titular/caption) con las MISMAS
// listas y umbrales de detectBrandLang (v922: ≥3 aciertos y ventaja ≥2;
// sin señal clara → null). Es el chequeo de idioma del gate.
function textLangOf(text) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = norm(text).replace(/https?:\/\/\S+/g, ' ').split(/[^a-z]+/).filter(Boolean);
  let en = 0, es = 0;
  for (const w of words) {
    if (BRAND_LANG_STOPWORDS.en.includes(w)) en++;
    if (BRAND_LANG_STOPWORDS.es.includes(w)) es++;
  }
  if (en >= 3 && en - es >= 2) return 'en';
  if (es >= 3 && es - en >= 2) return 'es';
  return null;
}

// firstPostGate: el gate ANTES de mostrar el primer posteo.
// DECISIÓN EXPLÍCITA (queda como regla): el gate chequea lo que el
// pipeline SABE — composición aplicada con el logo pegado, estrella
// nombrada, idioma seteado — NO finge ver píxeles. No hay llamada a
// ningún modelo en el camino crítico: es puro y síncrono (instantáneo).
//   - idioma: el texto (titular + caption del topic, mismo lang de
//     construcción) tiene que estar en el idioma de la marca; falla solo
//     si es CLARAMENTE el otro idioma (umbrales v922). El caption final
//     se construye con el mismo lang que el titular, así que el titular
//     es el proxy.
//   - estrella: modelo real, nunca categoría (v924) ni cromo (ingesta).
//   - foto: producto real o póster de marca; nunca foto de tema.
//   - logo: la marca VISIBLE en la foto (tier 0) o el póster (que ES la
//     marca). La instrucción del prompt NO cuenta como logo: el render
//     de la prueba compone la foto real, no regenera la escena — un
//     prompt no pone un logo en una foto real.
//   - voz: puntos extra, NUNCA fail duro.
// El gate NUNCA bloquea: devuelve el puntaje y el mejor disponible se
// muestra igual. `correction` dice qué arreglo aplica el reintento
// (solo 'use-poster': cambiar al póster de marca); null = sin arreglo
// por cambio de candidato (el fallo es del digest, no del candidato).
function firstPostGate(c) {
  const failures = [];
  let score = 100;
  const lang = (c && c.lang) || null;
  const text = [(c && c.headline) || '', (c && c.caption) || ''].filter(Boolean).join(' ');
  if (lang) {
    const got = textLangOf(text);
    if (got && got !== lang) { failures.push('idioma'); score -= 40; }
  }
  const star = String((c && c.star) || '').trim();
  if (!star) { failures.push('sin-estrella'); score -= 40; }
  else if (clientDigest.isGenericCategoryName(star) || clientDigest.isChromeDerivedName(star)) { failures.push('estrella-generica'); score -= 40; }
  const ps = (c && c.photo_source) || '';
  // (LOTE IMAGEN-GENERADA-SIN-FOTO-REAL · v960) 'ai-generated' es una
  // escena de marca generada con el modelo (prompt con marca+paleta y
  // QA visual del brief): nunca foto de tema ni stock. El logo no se
  // regenera sobre foto real (regla 2); en la escena GENERADA el logo
  // va integrado vía prompt con su QA propio (addendum 13/11 15:51).
  if (ps !== 'real-product-brand' && ps !== 'real-product' && ps !== 'brand-poster' && ps !== 'ai-generated' && ps !== 'real-insignia') { failures.push('foto-tema'); score -= 40; }
  const logoOk = !!((c && c.brand_visible)) || ps === 'brand-poster';
  if (!logoOk) { failures.push('sin-logo'); score -= 40; }
  if (c && c.voice_used) score += 10;
  const pass = failures.length === 0;
  // Corrección: solo el logo/foto se arregla cambiando al póster. Un
  // fallo de idioma o de estrella vive en el topic (digest), no en el
  // candidato: cambiar de foto no lo cura.
  let correction = null;
  if (!pass && (failures.includes('sin-logo') || failures.includes('foto-tema'))) correction = 'use-poster';
  return { pass, score: Math.max(0, score), failures, correction };
}

// (LOTE IMAGEN-GENERADA-SIN-FOTO-REAL · v960) Cuando el primer posteo
// no tiene NINGUNA foto real — 0 posteos en IG, sin fotos en la web,
// sin foto de perfil — la imagen SE GENERA con el modelo, en vez de
// dejar un póster tipográfico sin producto. El prompt lleva la marca
// (nombre, rubro, identidad, paleta) y el titular lo compone el código
// después. La estrella viaja SOLO si está confirmada (digest.
// producto_estrella validado por L3): sin estrella confirmada el prompt
// no inventa ningún modelo/producto — la escena es genérica del rubro
// (wow degradado L4: invitación de marca, sin estrella inventada).
// (ADDENDUMS 13/11 — SUPERSEDEN la frase «NUNCA un logo» de v960 SOLO
// para esta imagen generada: por orden de Valentino el logo del
// negocio va SIEMPRE en la imagen (regla absoluta, addendum 5) y en
// la generada entra por el MÉTODO HÍBRIDO (addendum 7): la escena se
// genera con el soporte natural listo y el logo REAL se integra
// desde su archivo con el sello del pipeline — ver la línea del
// prompt más abajo. Sobre foto REAL no cambia nada: el logo se
// compone por código siguiendo su geometría, nunca se regenera.)
// (ADDENDUMS DE VALENTINO 13/11 — la vara: «con el logo que sea parte
// de la imagen» · método híbrido del addendum 7) El soporte natural
// que RECIBE el logo real dentro de la escena, por rubro:
// determinístico, como las superficies del logo estratégico —
// packaging, bolsa, caja, etiqueta, cartel del local; la escena lo
// deja listo y el sello lo integra siguiendo su perspectiva y
// curvatura; nunca un sticker ni la placa sola.
function logoSupportFor(category, subcat) {
  const c = `${String(category || '')} ${String(subcat || '')}`.toLowerCase();
  if (/cafe|café|coffee|cowork/.test(c)) return 'the takeaway cup sleeve and the paper bag on the counter';
  if (/panader|pasteler|bakery|dulce|torta/.test(c)) return 'the pastry box and the paper bag';
  if (/perfum|fragancia/.test(c)) return 'the perfume box and its label';
  if (/belleza|beauty|cosmet|unas|uñas|peluquer|barber/.test(c)) return 'the product box and the bag on the counter';
  if (/joyer|accesor|reloj/.test(c)) return 'the jewelry box and the shopping bag';
  if (/ropa|indumentaria|moda|fashion|calzado|zapatilla|sneaker|deporte/.test(c)) return 'the shopping bag and the clothing tag';
  if (/comida|restaur|pizza|burger|gastro|food|hamburg/.test(c)) return 'the takeaway packaging and the menu board by the counter';
  if (/bar|cervec|vino|drink/.test(c)) return 'the bottle label and the coaster on the bar';
  return 'the packaging and the shop sign';
}

function buildNoPhotoBrandPrompt({ business, category, subcat, paletteHex, paletteNames, description, star } = {}) {
  const name = String(business || '').trim() || 'this business';
  const cat = String(category || 'otro').trim();
  const sub = String(subcat || '').trim();
  const pal = (Array.isArray(paletteHex) ? paletteHex : []).filter(Boolean).slice(0, 3);
  const palNames = (Array.isArray(paletteNames) ? paletteNames : []).filter(Boolean).slice(0, 3);
  const desc = String(description || '').trim().slice(0, 200);
  const starName = String(star || '').trim();
  const lines = [
    `Photorealistic scene for the Instagram post of "${name}", a ${cat}${sub ? ` (${sub})` : ''} business.`,
  ];
  if (desc) lines.push(`About the business: ${desc}`);
  if (starName) lines.push(`Hero product: ${starName} — show it clearly as the protagonist of the scene, true to a real ${cat} business.`);
  else lines.push(`Show a welcoming, true-to-life ${cat} scene — the product and the atmosphere of a real ${cat} business, with no specific product name.`);
  if (pal.length) lines.push(`Brand palette (use these colors in the scene): ${pal.join(', ')}${palNames.length ? ` (${palNames.join(', ')})` : ''}.`);
  // (ADDENDUM 7 DE VALENTINO 13/11 16:11 — MÉTODO HÍBRIDO, reemplaza
  // la integración solo-por-prompt del addendum 1) El prompt arma la
  // escena con el SOPORTE NATURAL LISTO para recibir el logo: limpio,
  // vacío, de frente y bien iluminado. El logo que se ve en la pieza
  // final es el ARCHIVO REAL del negocio, integrado sobre ese soporte
  // por el sello del pipeline (composite-headline.py --logo, la
  // familia de logoSealArgsForUser) siguiendo su perspectiva y
  // curvatura — nunca el logo dibujado por el modelo (con prompt solo
  // sale ausente o deformado una parte de las veces, siempre), nunca
  // sticker plano, nunca la placa sola. La vara del addendum 1 queda:
  // soporte natural, integración en la escena, y la aceptación es el
  // QA del logo sobre la pieza final (demoAi.qaGeneratedLogo).
  lines.push(`Leave ${logoSupportFor(cat, sub)} clean, empty and fully visible, front-facing and well lit, ready to carry the business's logo: the real logo of "${name}" is integrated onto that support afterwards from its own file, following its perspective — do NOT draw any logo, brand name or lettering on it yourself.`);
  lines.push('Vertical 4:5 photograph, natural light, no text, no words, no letters, no logos drawn by you, no watermarks, no people, no faces.');
  return lines.join('\n');
}

// ¿El primer posteo necesita imagen generada? Sí cuando el slot 0 NO
// tiene foto real del producto: (a) el spec no trae ninguna foto
// (photos[0] == null: ni web ni perfil), o (b) ENMIENDA DE DISPARADOR
// (aterrizaje v1015, auditoría .diag-veja7 + orden de Valentino
// 13/11): el GANADOR del slot 0 fue el póster de marca
// (specPosts[0].photo_source === 'brand-poster') — haya o no foto de
// perfil. La premisa original del lote («un póster con foto de perfil
// ya muestra la marca: no se genera») quedó REVOCADA: ese póster es
// la placa con el logo que no enamora; el rescate generado dispara
// también ahí y la placa deja de ser una salida posible del slot 0.
function firstPostNeedsGeneratedImage(spec) {
  if (!spec || !Array.isArray(spec.photos) || !spec.photos.length) return false;
  if (spec.photos[0] == null) return true;
  const p0 = Array.isArray(spec.specPosts) ? spec.specPosts[0] : null;
  return !!p0 && p0.photo_source === 'brand-poster';
}

// Genera la imagen del primer posteo cuando no hay foto real.
// generateImage es inyectado por el server ({prompt, topicText} =>
// {b64, engine, qa} | null): demo.js no conoce claves ni proveedores.
// Devuelve {b64, engine, qa, prompt} o null (sin generador, sin clave,
// fallo del modelo o timeout: el póster queda, como hoy — la prueba
// nunca se rompe por este paso). Nunca inventa estrella: el prompt
// lleva solo la estrella confirmada.
async function generateFirstPostImageIfNeeded({ spec, business, category, subcat, paletteHex, paletteNames, description, star, generateImage, topicText, timeoutMs, promptExtra, force } = {}) {
  if (!force && !firstPostNeedsGeneratedImage(spec)) return null;
  if (typeof generateImage !== 'function') return null;
  // (ADDENDUM 4 · PERFECCIÓN ANTES QUE VELOCIDAD) El timeout default
  // sube a 300 s: ya no es un presupuesto de salida (la regla <30 s
  // quedó SIN EFECTO para el slot 0) — es solo una red anti-cuelgue
  // por intento; la cadena reintenta y el rescate de fondo sigue.
  const prompt = buildNoPhotoBrandPrompt({ business, category, subcat, paletteHex, paletteNames, description, star }) + (promptExtra ? `\n\n${promptExtra}` : '');
  try {
    const gen = await raceMsLocal(generateImage({ prompt, topicText: topicText || '' }), timeoutMs || 300000);
    if (!gen || !gen.b64) return null;
    return { b64: gen.b64, engine: gen.engine || null, qa: gen.qa || null, prompt };
  } catch (e) { return null; }
}

// pickFirstPostCandidates: los DOS candidatos del primer posteo, a nivel
// SPEC (foto + fuente) — la selección corre ANTES del render, así que NO
// hay costo de render extra: el render corre una sola vez sobre el
// ganador. Por eso dos candidatos NO duplican el tiempo (regla <30 s:
// los dos se producen en el mismo pase síncrono, en paralelo).
//   - A = mejor foto real del producto (tier 0: producto + marca
//     visible; tier 1: producto). NUNCA foto de tema (maxTier: 1).
//   - B = póster de marca (foto de perfil). null si no hay foto de perfil.
// «Usable» (idea 1, pineado): foto del propio negocio que muestra el
// producto (producto = estrella, vía photo_map) — tier 0 o tier 1. Sin
// foto usable, el primer posteo es el póster de marca; nunca una foto
// de tema ni stock de otra cosa.
// Devuelve { a, b, winner, gateA, gateB }: winner es 'a' o 'b' (mayor
// puntaje del gate; empate → A; si uno es null, el otro).
function pickFirstPostCandidates(o) {
  const topic = (o && o.topic) || {};
  const webPool = Array.isArray(o && o.webPool) ? o.webPool : [];
  const used = (o && o.used) || new Set();
  const ctx = (o && o.ctx) || {};
  const lang = (o && o.lang) || null;
  const headline = String((o && o.headline) || topic.headline || '');
  const caption = String((o && o.caption) || topic.caption || '');
  const star = String(topic.digest_anchor || '');
  const voiceUsed = topic.voice_used || null;
  let a = null;
  // (ADDENDUM 2 · LA INSIGNIA) LA FOTO DE LA INSIGNIA CALIFICA POR
  // IMAGEN: el mapa foto→producto es un veredicto de VISIÓN (la frase
  // de la insignia viaja en la lista del clasificador desde la ruta:
  // la visión etiqueta la foto CON la insignia cuando la ve). La foto
  // gana si la etiqueta que la visión le dio comparte las palabras
  // distintivas de la insignia — es un camino paralelo al de nombres,
  // nunca el cruce exacto sameItemName del camino de la estrella.
  if (!a && topic && topic._insignia && topic.digest_anchor) {
    const insWords = new Set();
    for (const w of clientDigest.distinctiveWords(topic.digest_anchor)) for (const f of clientDigest.wordForms(w)) insWords.add(f);
    if (insWords.size) {
      for (const w of webPool) {
        if (!w || !w.path || used.has(w.path) || !w.producto) continue;
        const labelWords = new Set();
        for (const lw of clientDigest.distinctiveWords(w.producto)) for (const f of clientDigest.wordForms(lw)) labelWords.add(f);
        if (![...insWords].some((x) => labelWords.has(x))) continue;
        const brandShown = !!(w.marca_visible || w.marca_verdict === true);
        a = { photo: w.path, photo_source: 'real-insignia', brand_visible: brandShown, producto: w.producto || null };
        break;
      }
    }
  }
  const hit = a ? null : pickWebPhoto(topic, webPool, used, ctx, { maxTier: 1 });
  if (hit) {
    // (CORRECTIVO-7) La marca en la escena la prueba el veredicto de
    // presencia además de la anotación del photo_map: una foto del
    // producto con presencia verificada ES 'real-product-brand'.
    const brandShown = !!(hit.marca_visible || hit.marca_verdict === true);
    const isBrand = !!(topic && topic._wow && hit.producto && clientDigest.sameItemName(hit.producto, topic.digest_anchor) && brandShown);
    a = { photo: hit.path, photo_source: isBrand ? 'real-product-brand' : 'real-product', brand_visible: brandShown, producto: hit.producto || null };
  }
  let b = null;
  if (o && o.profilePicPath) b = { photo: o.profilePicPath, photo_source: 'brand-poster', brand_visible: true, producto: null };
  const gateA = a ? firstPostGate({ headline, caption, star, lang, photo_source: a.photo_source, brand_visible: a.brand_visible, voice_used: voiceUsed }) : null;
  const gateB = b ? firstPostGate({ headline, caption, star, lang, photo_source: b.photo_source, brand_visible: b.brand_visible, voice_used: voiceUsed }) : null;
  let winner = null;
  if (a && b) winner = (gateB.score > gateA.score) ? 'b' : 'a';
  else if (a) winner = 'a';
  else if (b) winner = 'b';
  return { a, b, winner, gateA, gateB };
}

// (LOTE PRIMER-POSTEO-PERFECTO — la vara completa del primer posteo:
// orden de Valentino 13/11 15:49 «es importantisimo el primer posteo…
// tiene que ser perfecto» + addendums 1 a 7 del mismo día) EL GATE DE
// MOSTRAR DEL SLOT 0: la verificación ANTES de que el visitante vea el
// primer posteo, con su veredicto REGISTRADO (el registro viaja en el
// payload como out.primer_posteo y en el spec como spec.primer_posteo
// — auditable sin logs, como foto_gate y formato_diag). Puro y
// síncrono a nivel spec (etapa 'spec'); la ruta lo completa con el
// resultado de la cadena de rescate (etapa 'ruta'/'fondo').
// LA VARA, completa:
//   1. LA ESTRELLA MANDA (o LA INSIGNIA, addendum 2): el tema del
//      slot 0 es la estrella validada — o, sin nombres propios en la
//      oferta, la insignia (frase del dueño/feed) — nunca un tema
//      genérico o secundario; una suscripción NO es la estrella
//      (addendum 6B: la guarda corre en deriveFirstPostWow y acá se
//      verifica su registro). La re-tematización corre en el armado;
//      acá se VERIFICA, no se asume.
//   2. NUNCA PLACA: cadena de rescate en orden — foto real → generada
//      (escena de la estrella/insignia con el logo sellado) → esperar
//      y reintentar en el flujo y en fondo. La placa es dato interno
//      del armado, jamás la tarjeta del primer posteo, ni transitoria
//      (addendum 3A) ni final.
//   3. LA FOTO REAL TIENE EL PRESUPUESTO COMPLETO: la presencia se
//      espera completa para decidir el slot 0 (server, rutas).
//   4. TEXTO A LA ALTURA: titular ≤6 palabras que nombra la
//      estrella/insignia; caption con motivo real; CERO fragmentos —
//      la clase subordinante colgante corre al cierre (pieza 4) y al
//      ARRANQUE (addendum 6C) — y PUERTA DE PRECIOS (addendum 3B):
//      ningún precio sin fuente del negocio, y el de suscripción no
//      se afirma sin su calificador.
//   5. FORMATO CON GUARDA: el dominante de la marca, salvo el
//      video-placa: video solo si es video real de producto.
//   6. VERIFICACIÓN ANTES DE MOSTRAR con veredicto registrado.
//   + LOGO SIEMPRE (addendums 5 y 7 — regla absoluta): toda imagen
//     lleva el logo del negocio integrado en la escena sobre un
//     soporte natural, nunca sticker plano. Foto real que ya lo trae
//     en escena: pasa por presencia. Foto real sin logo: entra al
//     camino de integración del logo real (registrado como pendiente
//     hasta que la pieza lo tenga). Generada: método HÍBRIDO — la
//     escena deja el soporte listo y el logo REAL se sella desde su
//     archivo (composite --logo); la aceptación es el QA del logo
//     (presente · integrado · legible) sobre la pieza final. Sin logo
//     verificado, NO se muestra: la cadena sigue (addendum 4:
//     perfección antes que velocidad — ningún timeout fuerza la
//     salida; el límite real es el tope de gasto de IA).

// (LOTE TEXTO-SEGÚN-EL-FEED · pieza 6) EL PESO DEL TITULAR COPIA
// AL FEED: en piezas con texto de un feed con-texto, la escala del
// titular sale del tamaño típico del feed ('large' → 1,45 — la
// escala que vivía solo en el camino ilustrado, ahora en todos los
// compuestos). En limpio no hay titular que escalar; en mixto y
// sin-señal manda la escala 1 de siempre. La banda (la zona) sigue
// siendo la libre de la foto: acá solo se copia el peso.
function headlineScaleForTextoFeed(textoFeed) {
  try {
    const tf = (textoFeed && typeof textoFeed === 'object') ? textoFeed : null;
    if (!tf || tf.modo !== 'con-texto') return 1;
    return tf.tamano === 'large' ? 1.45 : 1;
  } catch (e) { return 1; }
}

function primerPosteoGate(o) {
  const oo = o || {};
  const star = String(oo.star || '').trim();
  const temaFinal = String(oo.temaFinal || '').trim();
  const headline = String(oo.headline || '').trim();
  const caption = String(oo.caption || '').trim();
  const lang = oo.lang || null;
  const photoSource = oo.photoSource || null;
  const brandVisible = !!oo.brandVisible;
  const dominante = oo.dominante || null;
  const formatoSlot0 = oo.formatoSlot0 || 'foto';
  const modo = oo.modo || 'nombre';
  const motivos = [];
  // 1 · Estrella / insignia
  let estrellaOk = true;
  if (star) {
    estrellaOk = modo === 'insignia'
      ? !!(temaFinal && clientDigest.norm(temaFinal) === clientDigest.norm(star))
      : !!(temaFinal && clientDigest.sameItemName(temaFinal, star));
    if (!estrellaOk) motivos.push(modo === 'insignia' ? 'insignia-no-manda' : 'estrella-no-manda');
  }
  // 4 · Texto: titular ≤6 palabras + clases de fragmento (cierre y
  // arranque) + puerta de precios.
  const titularPalabras = headline ? headline.split(/\s+/).filter(Boolean).length : 0;
  let titularOk = !!headline && titularPalabras <= 6;
  // (LOTE TEXTO-SEGÚN-EL-FEED · pieza 3) LA PUERTA DE ENCAJE: con
  // señal de feed limpio, un slot 0 con texto NO pasa (motivo
  // texto-superpuesto-feed-limpio) y a un slot 0 limpio NO se le
  // exige titular (se registra por_feed_limpio: el titular de la
  // pieza no se muestra, así que tampoco se le aplican los chequeos
  // de titular). Sin señal — o con la señal en otro modo — el
  // contrato de siempre no cambia en nada.
  const feedModoGate = oo.textoFeed && typeof oo.textoFeed === 'object' ? (oo.textoFeed.modo || null) : null;
  const modoPiezaGate = oo.textMode === 'clean' ? 'clean' : (oo.textMode === 'text' ? 'text' : null);
  let porFeedLimpio = false;
  if (feedModoGate === 'limpio' && modoPiezaGate === 'text') {
    titularOk = false;
    motivos.push('texto-superpuesto-feed-limpio');
  } else {
    if (feedModoGate === 'limpio' && modoPiezaGate === 'clean') { porFeedLimpio = true; titularOk = true; }
    if (!titularOk) motivos.push('titular-largo-o-vacio');
  }
  // (LOTE ETIQUETA-Y-TEXTO · piezas A/C4) LA PILL ENTRA A LA
  // JURISDICCIÓN DE LA PUERTA: hasta este lote la pill ni era campo
  // del gate — un spec 'text' de novedad la dibujaba igual con la
  // señal perfecta en limpio. Con feed limpio, un slot 0 con pill
  // no pasa (motivo pill-superpuesta-feed-limpio). En la prueba el
  // spec ya nace sin pill (pieza A), así que esta puerta es el
  // registro y la red para cualquier otro llamador. Y la AUSENCIA
  // de señal queda registrada como dato del veredicto
  // (sin_senal: true con feed_modo: null), no como hueco invisible:
  // la corrida de Blind Barber se apagó en silencio porque nadie
  // registraba el null.
  const pillGate = String(oo.pill || '').trim();
  let pillFrenada = false;
  if (feedModoGate === 'limpio' && pillGate) {
    pillFrenada = true;
    motivos.push('pill-superpuesta-feed-limpio');
  }
  let textoClase = null;
  if (lang === 'en') {
    const names = [star, temaFinal].filter(Boolean);
    if (!porFeedLimpio && (clientDigest.enSpliceLint(headline, names) || clientDigest.enHangingTail(headline))) { titularOk = false; textoClase = textoClase || 'fragmento-titular'; }
    if (caption && (clientDigest.enSpliceLint(caption, names)
      || caption.split(/\n+/).some((l) => { const t = l.trim(); return t && !/[.!?…]["']?$/.test(t) && !!clientDigest.enHangingTail(t); }))) textoClase = textoClase || 'fragmento-caption';
  }
  // (LOTE CAPTIONS-DE-LA-SEMANA) La clase del arranque en minúscula
  // también en el slot 0 y en AMBOS idiomas: la puerta de captions la
  // caza en mk y en el armado para los slots 1..n; acá cierra el slot
  // que faltaba (los captions del wow no nacen en mk).
  if (caption && clientDigest.captionArranqueMinuscula(caption)) textoClase = textoClase || 'arranque-minuscula-caption';
  const captionOk = textoClase === null;
  if (textoClase) motivos.push('texto-' + textoClase);
  if (!titularOk && textoClase) motivos.push('titular-' + textoClase);
  // 4b · Puerta de precios (addendum 3B + diseño de la auditoría de
  // origen): todo token con forma de precio en titular+caption tiene
  // que ser precio DEL ÍTEM ANCLA según el fundamento (que a su vez
  // está entre los números del digest); el de suscripción/variante no
  // se afirma sin su calificador. El corte de las oraciones malas
  // corre en el armado/ruta (stripPriceSentences): acá se verifica y
  // se registra.
  let precioReg = { ok: true, sin_fuente: [], sin_calificador: [] };
  if (oo.digest && (headline || caption)) {
    try {
      const an = clientDigest.priceGateAnalyze([headline, caption].filter(Boolean).join('\n'), oo.digest, temaFinal || star);
      precioReg = { ok: an.ok, sin_fuente: an.sin_fuente.map((m) => m.raw), sin_calificador: an.sin_calificador.map((m) => m.raw) };
      if (!an.ok) motivos.push('precio-sin-fuente');
    } catch (e) { /* la puerta jamás frena el armado: el corte va por el strip */ }
  }
  // 5 · Formato
  let guarda = null;
  if (dominante === 'reel') guarda = 'dominante-reel: el slot 0 sale foto o carrusel real — el video del demo anima diseños (video-placa) y nunca es el primer posteo; video solo con video real de producto';
  if (formatoSlot0 === 'video') motivos.push('formato-video-placa');
  // 2 + logo · Cadena de la foto y estado del logo
  const esReal = photoSource === 'real-product-brand' || photoSource === 'real-product' || photoSource === 'real-insignia';
  const logoEnEscena = esReal && (photoSource === 'real-product-brand' || brandVisible);
  let cadena;
  let logoEstado;
  let logoMetodo = null;
  if (esReal && logoEnEscena) { cadena = 'foto-real'; logoEstado = 'en-escena'; }
  else if (esReal) { cadena = 'integracion-o-generada'; logoEstado = 'ausente-en-foto-real'; motivos.push('logo-ausente'); }
  else if (photoSource === 'ai-generated') { cadena = 'generada'; logoEstado = 'sellado-pendiente-de-qa'; logoMetodo = 'hibrido-sello-real'; }
  else { cadena = 'generada'; logoEstado = 'pendiente-rescate'; logoMetodo = 'hibrido-sello-real'; motivos.push('placa-no-es-salida'); }
  // (LOTE TARTINE-FRENOS · P7) SIN ARCHIVO DE LOGO = FRENO, también en
  // la cadena generada: si el llamador declara que NO existe el
  // archivo del logo real (oo.logoFileExists === false), el sello
  // híbrido es IMPOSIBLE y la pieza no puede pasar la vara — antes el
  // veredicto salía positivo con el sello anotado como «ausente» y la
  // pieza generada se entregaba sin logo (corrida Tartine, posteo
  // 671). Solo frena la cadena generada; la foto real con logo en
  // escena no depende del archivo. Sin declarar (undefined), el gate
  // se comporta como siempre.
  if (cadena === 'generada' && oo.logoFileExists === false) {
    logoEstado = 'sin-archivo';
    motivos.push('sin-archivo-de-logo');
  }
  const pasa = motivos.length === 0;
  return {
    v: 2,
    etapa: 'spec',
    estrella: {
      modo,
      esperada: star || null,
      fuente: oo.starSource || null,
      rechazada: oo.starRechazada || null,
      tema_original: oo.temaOriginal || null,
      tema_final: temaFinal || null,
      retematizado: !!oo.retematizado,
      sin_confirmar: !!oo.starMissing,
      ok: estrellaOk,
    },
    texto: {
      titular: porFeedLimpio ? null : (headline || null),
      titular_palabras: porFeedLimpio ? 0 : titularPalabras,
      titular_ok: titularOk,
      titular_reparado: !!oo.titularReparado,
      caption_ok: captionOk,
      clase_frenada: textoClase,
      precio: precioReg,
      // (LOTE TEXTO-SEGÚN-EL-FEED · pieza 3) El juicio de encaje
      // registrado: modo de la pieza, modo del feed y si la pieza
      // salió limpia POR la costumbre del feed.
      modo_pieza: modoPiezaGate,
      feed_modo: feedModoGate,
      por_feed_limpio: porFeedLimpio,
      // (LOTE ETIQUETA-Y-TEXTO · C4) La pill juzgada y la señal
      // usada, visibles en el veredicto: sin_senal=true con
      // feed_modo=null es el dato de que la puerta corrió sin
      // señal (nunca más un apagado silencioso).
      pill: pillGate || null,
      pill_frenada: pillFrenada,
      sin_senal: feedModoGate === null || feedModoGate === 'sin-senal',
    },
    foto: {
      fuente: photoSource,
      cadena,
      via: photoSource === 'real-insignia' ? 'vision-insignia' : (esReal ? 'nombre' : null),
    },
    formato: { dominante, aplicado: formatoSlot0, guarda },
    logo: {
      requerido: true, // (ADDENDUM 5) sin excepciones ni caminos
      estado: logoEstado,
      metodo: logoMetodo, // (ADDENDUM 7) híbrido: escena + sello del archivo real
      soporte: cadena === 'generada' ? logoSupportFor(oo.category, oo.subcat) : null,
      veredicto: null, // lo completa la ruta con demoAi.qaGeneratedLogo
    },
    veredicto: { pasa, cadena, motivos },
  };
}

// scheduleFirstPostRetry: el reintento correctivo EN SEGUNDO PLANO,
// DESPUÉS de mostrar el mejor disponible — nunca retrasa la primera
// vista (la ruta lo llama sin await, vía setImmediate).
// Dispara SOLO cuando el primer posteo salió como fallback de foto real
// (el render expiró): re-renderiza el composite del slot 0 y lo cambia
// en la semana guardada (trial_cache) SOLO si el posteo sigue en
// borrador — la semana todavía no se importó a posteos (sin fila con
// este digest_hash) y la caché todavía tiene la versión entregada.
// Si ya se importó, si no hay caché, si el render expira o si algo
// falla, no pasa nada: el mejor disponible ya está mostrado. Nunca tira.
// o = { cacheKey, digestHash, specPost0, colors, db, renderFn? }.
// renderFn por defecto: renderSpecPngs de UN posteo → primer buffer.
async function scheduleFirstPostRetry(o) {
  try {
    if (!o || !o.specPost0 || !o.cacheKey || !o.db || typeof o.db.prepare !== 'function') return { applied: false, reason: 'sin-datos' };
    const row = o.db.prepare('SELECT payload FROM trial_cache WHERE ig = ?').get(o.cacheKey);
    if (!row || !row.payload) return { applied: false, reason: 'no-cache' };
    const payload = JSON.parse(row.payload);
    if (!payload || !Array.isArray(payload.posts) || !payload.posts.length) return { applied: false, reason: 'no-posts' };
    if (payload.posts[0] && payload.posts[0]._first_post_retried) return { applied: false, reason: 'already-retried' };
    // Borrador = sin importar: ningún posteo con este digest_hash.
    if (o.digestHash) {
      const imported = o.db.prepare('SELECT 1 FROM posts WHERE digest_hash LIKE ? LIMIT 1').get(String(o.digestHash) + '%');
      if (imported) return { applied: false, reason: 'imported' };
    } else {
      return { applied: false, reason: 'sin-digest' };
    }
    const renderFn = o.renderFn || (async (sp, colors) => {
      const r = await renderSpecPngs([sp], colors || {});
      return r && Array.isArray(r.bufs) ? r.bufs[0] : null;
    });
    const buf = await raceMsLocal(Promise.resolve().then(() => renderFn(Object.assign({}, o.specPost0), o.colors || {})), FIRST_POST_RETRY_BUDGET_MS);
    if (!buf || !buf.length) return { applied: false, reason: 'render-fallo' };
    // Re-chequear borrador ANTES de escribir: la importación pudo
    // llegar mientras renderizábamos.
    const row2 = o.db.prepare('SELECT payload FROM trial_cache WHERE ig = ?').get(o.cacheKey);
    if (!row2 || !row2.payload) return { applied: false, reason: 'no-cache' };
    const payload2 = JSON.parse(row2.payload);
    if (!payload2 || !Array.isArray(payload2.posts) || !payload2.posts.length) return { applied: false, reason: 'no-posts' };
    if (payload2.posts[0] && payload2.posts[0]._first_post_retried) return { applied: false, reason: 'already-retried' };
    if (o.digestHash) {
      const imported2 = o.db.prepare('SELECT 1 FROM posts WHERE digest_hash LIKE ? LIMIT 1').get(String(o.digestHash) + '%');
      if (imported2) return { applied: false, reason: 'imported' };
    }
    payload2.posts[0].image = 'data:image/jpeg;base64,' + Buffer.from(buf).toString('base64');
    payload2.posts[0].type = 'image';
    payload2.posts[0]._first_post_retried = true;
    o.db.prepare('INSERT INTO trial_cache (ig, payload, created_at) VALUES (?, ?, ?) ON CONFLICT(ig) DO UPDATE SET payload = excluded.payload, created_at = excluded.created_at').run(o.cacheKey, JSON.stringify(payload2), Date.now());
    return { applied: true, reason: 'ok' };
  } catch (e) {
    return { applied: false, reason: 'error' };
  }
}

// (LOTE JUICIO-FINAL) EL PASE DE JUICIO SOBRE LA PIEZA TERMINADA —
// la vara de Valentino del 14/11: que Posty mire la pieza terminada y
// la juzgue entera contra el feed de la marca antes de mostrarla, como
// se hace a mano. Corre sobre los posteos YA ensamblados de la semana
// de prueba (imagen final compuesta + caption), una pasada de visión
// por pieza (demoAi.juicioFinalPieza), y aplica el veredicto con las
// salidas que la cadena ya tiene — nunca frena la semana ni declara
// nada al cliente:
//   · motivos de texto (texto-no-encaja / titular-tapa) → la pieza se
//     RECOMPONE sin texto por la vía limpia del propio renderer
//     (paraRender: spec 'clean' = foto limpia, sin titular ni pill).
//   · motivos de foto (cromo-ajeno / estrella-ausente / marca-no-
//     visible / no-vende-producto) → la pieza cae al PRÓXIMO CANDIDATO
//     del pool de fotos web admitidas por el foto_gate que la semana
//     no usó, re-renderizada con el mismo tratamiento.
//   · motivos de caption (caption-voz / caption-roto) → el caption se
//     reemplaza por el caption seguro de la casa (safeFallbackCaption)
//     y los hashtags se regeneran del rubro propio.
//   · reparada, la pieza se juzga UNA vez más; si tampoco pasa (o no
//     hay salida aplicable), el slot queda en ARMADO HONESTO
//     (post.armando) y la cadena de rescate de fondo lo completa por
//     el camino generado — el estado que la semana ya usa, jamás una
//     declaración de incompleta.
// COSTO: tope declarado — JUICIO_FINAL_TOPE_POR_PIEZA pasadas por
// slot (la original + una tras la reparación) y un techo absoluto por
// semana; cada pasada consulta además el tope de gasto de IA de la
// prueba (costs.demoAiCapOk, o el capOk inyectado por la ruta, el
// patrón de replacePiecesWithAi). Si el tope no da, la pieza sigue su
// camino SIN pase y el motivo queda registrado ('sin-pase') — nunca
// un freno silencioso ni un cargo fuera de tope.
// REGISTRO: cada veredicto queda en post.juicio (viaja con la pieza en
// el payload, como post.qa/post.engine) y en el registro de la semana
// que devuelve esta función (las rutas lo guardan como
// out.juicio_final, auditable como foto_gate / primer_posteo):
// motivo, modo de feed usado y salida tomada, por pieza.
// ALCANCE: solo la PRUEBA. Las piezas de video no se juzgan en este
// lote (su «imagen» es el tour de los diseños de la semana) y las de
// carrusel se juzgan por su portada, con salidas reducidas (caption o
// armado). Las piezas generadas por IA (post.ai) no se re-renderizan
// acá: sus salidas son caption o armado/rescate. El registrado queda
// declarado como paso siguiente, no construido.
const JUICIO_FINAL_TOPE_POR_PIEZA = 2;
const JUICIO_FINAL_TOPE_SEMANA_MAX = 14;

async function aplicarJuicioFinalTrial(o) {
  const posts = (o && Array.isArray(o.posts)) ? o.posts : [];
  const specPosts = (o && Array.isArray(o.specPosts)) ? o.specPosts : [];
  const digest = (o && o.digest) || null;
  const spec = (o && o.spec) || {};
  const registro = [];
  const cambiados = [];
  const capOk = (o && typeof o.capOk === 'function') ? o.capOk
    : () => { try { return costs.demoAiCapOk(); } catch (e) { return false; } };
  const apiKey = (o && o.apiKey) || '';
  const tf = (digest && digest.texto_feed) || spec.texto_feed || null;
  const feedModo = (tf && tf.modo) || 'sin-senal';

  const esJuzgable = (p) => !!p && !p.armando && (
    (p.type === 'image' && typeof p.image === 'string' && p.image) ||
    (p.type === 'carousel' && Array.isArray(p.images) && p.images.length >= 2)
  );
  const juzgables = posts.filter(esJuzgable).length;
  const topeSemana = Math.min(JUICIO_FINAL_TOPE_POR_PIEZA * juzgables, JUICIO_FINAL_TOPE_SEMANA_MAX);
  let pasadasSemana = 0;

  // La estrella/insignia que la pieza tiene que vender: primero el
  // producto que el mapa vio en SU foto, después la estrella del
  // fundamento, después la insignia derivada.
  const estrellaDe = (i) => {
    const sp = specPosts[i] || {};
    if (sp.photo_product) return String(sp.photo_product);
    if (digest && digest.producto_estrella) return String(digest.producto_estrella);
    try {
      const ins = clientDigest.insigniaOf(digest);
      if (ins && ins.frase) return String(ins.frase);
    } catch (e) { /* sin insignia legible: el pase juzga contra el negocio */ }
    return '';
  };

  // Una pasada de visión, gateada por el tope semanal declarado y por
  // el tope de gasto. Devuelve { v, bloqueo, llamada }.
  const juzgar = async (b64, captionTexto, ctx) => {
    if (pasadasSemana >= topeSemana) return { v: null, bloqueo: 'tope-semana', llamada: false };
    if (!apiKey) return { v: null, bloqueo: 'sin-clave', llamada: false };
    if (!capOk()) return { v: null, bloqueo: 'tope-gasto', llamada: false };
    pasadasSemana++;
    const v = await demoAi.juicioFinalPieza({ b64, caption: captionTexto, ctx, apiKey, fetchImpl: (o && o.fetchImpl) || undefined });
    if (!v) return { v: null, bloqueo: 'sin-veredicto', llamada: true };
    return { v, bloqueo: null, llamada: true };
  };

  // Re-render de UNA pieza por la vía del renderer (el mismo
  // renderSpecPngs del armado y del reintento del primer posteo).
  const renderPieza = async (sp) => {
    try {
      let spR = sp;
      if (sp && sp.photo && typeof sp.photo === 'object' && sp.photo.userPhoto && o.photoPath) {
        spR = { ...sp, photo: o.photoPath };
      }
      const r = await renderSpecPngs([spR], { accent: o.accent, btn: o.btn });
      const buf = (r && Array.isArray(r.bufs) && r.bufs[0] && r.bufs[0].length) ? r.bufs[0] : null;
      if (r && r.runDir) { try { fs.rmSync(r.runDir, { recursive: true, force: true }); } catch (e) {} }
      return buf;
    } catch (e) { return null; }
  };

  // Próximo candidato del pool: foto web ADMITIDA por el foto_gate que
  // ninguna pieza de la semana usa, con su archivo en disco. Primero
  // las que el mapa identificó como el MISMO producto de la pieza.
  const fotoCandidata = (sp) => {
    try {
      const fgFotos = (spec && spec.foto_gate && Array.isArray(spec.foto_gate.fotos)) ? spec.foto_gate.fotos : [];
      const admPorUrl = new Map(fgFotos.filter((f) => f && f.url && f.admitida).map((f) => [f.url, f]));
      if (!admPorUrl.size) return null;
      const usadas = new Set();
      specPosts.forEach((s) => { if (s && typeof s.photo === 'string') usadas.add(s.photo); });
      const cands = [];
      for (const raw of (Array.isArray(o.extraPhotos) ? o.extraPhotos : [])) {
        if (!raw || typeof raw.path !== 'string' || !raw.url) continue;
        if (usadas.has(raw.path)) continue;
        const fg = admPorUrl.get(raw.url);
        if (!fg) continue;
        if (!fs.existsSync(raw.path)) continue;
        cands.push({ path: raw.path, producto: fg.producto || null });
      }
      if (!cands.length) return null;
      const want = sp && sp.photo_product ? String(sp.photo_product) : '';
      cands.sort((a, b) => ((b.producto && b.producto === want) ? 1 : 0) - ((a.producto && a.producto === want) ? 1 : 0));
      return cands[0];
    } catch (e) { return null; }
  };

  const aArmado = (post) => {
    post.image = null;
    if (post.type === 'carousel') { post.type = 'image'; delete post.images; }
    post.armando = true;
  };

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    if (!post || post.armando) continue;
    if (!esJuzgable(post)) {
      const rec = { i, pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', motivo: post.type === 'video' ? 'pieza-video' : 'sin-imagen', pasadas: 0 };
      registro.push(rec);
      post.juicio = { pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', motivo: rec.motivo };
      continue;
    }
    const sp = specPosts[i] || {};
    const imgData = post.type === 'carousel' ? post.images[0] : post.image;
    const mm = /^data:image\/[a-z]+;base64,([\s\S]+)$/.exec(String(imgData || ''));
    if (!mm) {
      registro.push({ i, pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', motivo: 'imagen-ilegible', pasadas: 0 });
      post.juicio = { pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', motivo: 'imagen-ilegible' };
      continue;
    }
    const b64 = mm[1];
    const ctx = { business: o.business || '', rubro: o.category || '', estrella: estrellaDe(i), feed_modo: feedModo, lang: o.lang || '' };
    const capTexto = () => String(post.caption || '') + (post.hashtags ? '\n' + String(post.hashtags) : '');
    const rec = { i, pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', pasadas: 0 };

    const j1 = await juzgar(b64, capTexto(), ctx);
    if (j1.llamada) rec.pasadas++;
    if (!j1.v) {
      rec.motivo = j1.bloqueo;
      registro.push(rec);
      post.juicio = { pasa: null, motivos: [], feed_modo: feedModo, salida: 'sin-pase', motivo: j1.bloqueo };
      continue;
    }
    if (j1.v.pasa) {
      rec.pasa = true;
      rec.salida = 'directa';
      rec.detalle = j1.v.detalle || '';
      registro.push(rec);
      post.juicio = { pasa: true, motivos: [], feed_modo: feedModo, salida: 'directa' };
      continue;
    }

    // NO PASA: una sola reparación, por el motivo dominante (foto >
    // texto > caption), y un solo re-juicio. Sin salida aplicable o
    // con re-juicio reprobado, el slot cae al armado honesto.
    rec.motivos = j1.v.motivos.slice();
    const M = new Set(j1.v.motivos);
    const esCarrusel = post.type === 'carousel';
    const esAi = !!post.ai || sp.photo_source === 'ai-generated';
    const esFotoReal = typeof sp.photo_source === 'string' && sp.photo_source.indexOf('real-') === 0;
    let salida = null;
    let nuevaB64 = null;

    if (!esCarrusel && !esAi && esFotoReal
      && (M.has('cromo-ajeno') || M.has('estrella-ausente') || M.has('marca-no-visible') || M.has('no-vende-producto'))) {
      const cand = fotoCandidata(sp);
      if (cand) {
        const buf = await renderPieza({ ...sp, photo: cand.path });
        if (buf) { nuevaB64 = buf.toString('base64'); salida = 'foto-candidato'; }
      }
    }
    if (!salida && !esCarrusel && !esAi
      && (M.has('texto-no-encaja') || M.has('titular-tapa'))
      && (post.text_mode === 'text' || sp.text_mode === 'text')) {
      const buf = await renderPieza({ ...sp, text_mode: 'clean' });
      if (buf) { nuevaB64 = buf.toString('base64'); salida = 'recompuesta-sin-texto'; }
    }
    if (!salida && (M.has('caption-voz') || M.has('caption-roto'))) {
      try {
        const prev = posts.filter((p, j) => j !== i && p && p.caption).map((p) => p.caption);
        const fb = captions.safeFallbackCaption({ kind: sp.kind, business: o.business, tone: o.tone, lang: o.lang, prevCaptions: prev });
        if (fb && fb.caption && fb.caption !== post.caption) {
          post.caption = fb.caption;
          try { post.hashtags = captions.demoHashtags(o.category, o.country, o.tone, o.lang, o.subcat); } catch (e) { /* hashtags: quedan los de la pieza */ }
          salida = 'caption-seguro';
        }
      } catch (e) { /* sin caption seguro: cae al armado */ }
    }

    if (salida) {
      if (nuevaB64) {
        post.image = 'data:image/jpeg;base64,' + nuevaB64;
        if (salida === 'recompuesta-sin-texto') { post.text_mode = 'clean'; post.headline = ''; }
      }
      if (!cambiados.includes(i)) cambiados.push(i);
      const j2 = await juzgar(nuevaB64 || b64, capTexto(), ctx);
      if (j2.llamada) rec.pasadas++;
      if (!j2.v) {
        // Reparada pero sin re-juicio posible (tope): la reparación
        // es determinística (saca el elemento reprobado o usa el
        // caption pre-verificado) — la pieza reparada sigue su camino
        // y el hueco de juicio queda registrado, nunca silencioso.
        rec.pasa = null;
        rec.motivo = j2.bloqueo;
        rec.salida = salida + '-sin-rejuicio';
        post.juicio = { pasa: null, motivos: rec.motivos, feed_modo: feedModo, salida: rec.salida, motivo: j2.bloqueo };
      } else if (j2.v.pasa) {
        rec.pasa = true;
        rec.salida = salida;
        rec.detalle = j2.v.detalle || '';
        post.juicio = { pasa: true, motivos: rec.motivos, feed_modo: feedModo, salida };
      } else {
        rec.pasa = false;
        rec.motivos_1 = rec.motivos;
        rec.motivos = j2.v.motivos.slice();
        aArmado(post);
        rec.salida = 'armado-rescate';
        post.juicio = { pasa: false, motivos: rec.motivos, feed_modo: feedModo, salida: 'armado-rescate' };
      }
    } else {
      rec.pasa = false;
      aArmado(post);
      rec.salida = 'armado-rescate';
      if (!cambiados.includes(i)) cambiados.push(i);
      post.juicio = { pasa: false, motivos: rec.motivos, feed_modo: feedModo, salida: 'armado-rescate' };
    }
    registro.push(rec);
  }

  return { registro, cambiados, pasadas: pasadasSemana, tope_semana: topeSemana, feed_modo: feedModo };
}

// (LOTE CONTINUIDAD-DE-SERIE) EL PASE DE SERIE SOBRE LA SEMANA
// TERMINADA — la observación de Valentino del 14/11 13:37: el posteo
// de las medialunas del feed propio salió SIN el texto dentro de la
// imagen «como veníamos haciendo», y su regla quedó: «si se viene
// manteniendo algo, mantenerlo». El juicio final (v1053) mira cada
// pieza SOLA contra el feed; nadie miraba la SEMANA como serie. Este
// pase corre DESPUÉS del juicio, sobre las piezas ya finales, y arma
// el PERFIL DE CONTINUIDAD de la serie con rasgos observables:
//   · el sistema de texto dentro de la imagen por pieza (con-texto /
//     sin-texto, del text_mode final entregado),
//   · la estrella que cada pieza vende (el producto que el mapa vio
//     en su foto; si no, la registrada en su plan creativo),
//   · el ritmo de formatos de la serie (foto / video / carrusel),
//   · el sello disponible de la semana (el logo del digest) y el
//     origen de cada pieza — registrado, SIN veredicto en este lote:
//     en la prueba no hay un sistema de sello uniforme que mantener
//     (el logo se compone solo sobre las piezas generadas, con su
//     propia QA fail-closed de v1056/v1057); inventar la regla
//     condenaría por diseño.
// El patrón contra el que se juzga es el de ESE feed — la señal
// texto_feed del digest, el estilo visual declarado de la semana y
// los formatos de sus posteos recientes — nunca una plantilla
// global: el feed propio de Posty tiene su sistema y el de un
// cliente, el suyo.
// VEREDICTOS (lista cerrada CONTINUIDAD_SERIE_MOTIVOS):
//   · sistema-de-texto-roto: el sistema que la serie tiene que
//     mantener (el estilo 'banda'/'limpia' declarado manda; si no,
//     la costumbre del feed: limpio = ninguna pieza con texto;
//     con-texto/mixto = la cantidad que copia el ratio del feed) y
//     una pieza lo abandona. Salidas por el camino vigente del
//     juicio: la que sobra se RECOMPONE sin texto y la que falta se
//     RECOMPONE con su titular, por el mismo renderer; la generada
//     o el carrusel caen al armado honesto. Una pieza a la que el
//     juicio le sacó el texto a propósito (su salida
//     'recompuesta-sin-texto') NUNCA se re-viste en este pase: si
//     el déficit no se puede reparar sin ella, queda registrado.
//   · estrella-repetida: dos o más piezas venden la MISMA estrella
//     por nombre habiendo estrellas nombradas del digest sin usar
//     para cubrir el exceso (si el negocio tiene una sola, la
//     repetición es su verdad y no se condena; si el catálogo
//     nombrado no alcanza para la semana, tampoco). Salida: la
//     pieza repetida (nunca la primera aparición, que es el wow)
//     cae a la próxima foto admitida sin usar cuyo producto es un
//     nombre NUEVO para la serie; sin candidato, armado honesto.
//   · ritmo-roto: el feed es de video (la mitad o más de sus
//     recientes, con al menos 4) y la serie entregada no trae ni
//     video ni carrusel, o la serie trae dos videos. Sin salida
//     segura dentro de este pase (convertir una pieza en video no
//     es un camino vigente): el motivo queda REGISTRADO en la
//     serie, que es lo que la regla exige cuando no hay rehacer.
// DETERMINÍSTICO: el pase no llama IA — lee los rasgos que el
// armado ya conoce de la pieza final, así que no suma costo ni
// pasadas de visión. Tras una reparación, el perfil se re-computa
// (gratis) y confirma; si la pieza reparada sigue rompiendo o el
// render no salió, cae al armado honesto, que el rescate de fondo
// completa. NUNCA declara la semana incompleta y nunca frena la
// prueba: cualquier error del pase deja la semana como estaba (las
// rutas lo llaman en try/catch, como al juicio).
// REGISTRO: post.continuidad por pieza (viaja con la pieza, como
// post.juicio) y el registro completo + el perfil en el payload
// (out.continuidad_serie), auditable como juicio_final.
// ALCANCE: solo la PRUEBA, como el juicio. El registrado, después.
const CONTINUIDAD_SERIE_MOTIVOS = ['sistema-de-texto-roto', 'estrella-repetida', 'ritmo-roto', 'rol-avatar-roto'];
const CONTINUIDAD_SERIE_TOPE_POR_PIEZA = 1;

function continuidadNormNombre(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function continuidadMismoNombre(a, b) {
  if (!a || !b) return false;
  if (continuidadNormNombre(a) === continuidadNormNombre(b)) return true;
  try { return !!clientDigest.sameItemName(a, b); } catch (e) { return false; }
}

// El perfil de continuidad de la serie: rasgos observables por
// pieza + el patrón del feed contra el que se juzgan. Pura (salvo
// el mapa de estrellas reemplazadas que el pase pasa al reparar):
// los tests la fijan sin renderizar nada.
function perfilContinuidadSerie(posts, specPosts, digest, feedRecents, estrellasReemplazadas) {
  const ps = Array.isArray(posts) ? posts : [];
  const sps = Array.isArray(specPosts) ? specPosts : [];
  const tf = (digest && digest.texto_feed) || null;
  const feedModo = (tf && tf.modo) || 'sin-senal';
  const feedRatio = (tf && typeof tf.ratio === 'number') ? tf.ratio : null;
  let estilo = null;
  for (const sp of sps) { if (sp && sp.estilo_visual) { estilo = sp.estilo_visual; break; } }
  const estrellaDePieza = (i) => {
    if (estrellasReemplazadas && estrellasReemplazadas.has(i)) return String(estrellasReemplazadas.get(i) || '');
    const sp = sps[i] || {};
    if (sp.photo_product) return String(sp.photo_product);
    if (sp.creatividad && sp.creatividad.estrella) return String(sp.creatividad.estrella);
    return '';
  };
  const piezas = ps.map((p, i) => {
    const sp = sps[i] || {};
    // (LOTE PATRONES-DE-SERIE) El rol del avatar de la pieza: lo
    // declarado por el plan (spec), lo que la pieza ya trae
    // (post.rol_avatar en memoria o el JSON persistido rol_serie).
    // Sin declaración, 'no_determinado' — un valor de primera clase,
    // nunca una adivinanza (diseño §4.3).
    let rolAvatar = null;
    if (sp.rol_avatar) rolAvatar = sp.rol_avatar;
    else if (p && p.rol_avatar) rolAvatar = p.rol_avatar;
    else if (p && p.rol_serie) {
      try { const rj = typeof p.rol_serie === 'string' ? JSON.parse(p.rol_serie) : p.rol_serie; if (rj && rj.avatar) rolAvatar = rj.avatar; } catch (e) {}
    }
    const rolAvatarOk = ['en_escena', 'sello', 'ausente', 'no_determinado'].includes(rolAvatar) ? rolAvatar : 'no_determinado';
    if (!p || p.armando) return { i, formato: 'armando', texto: 'armando', estrella: estrellaDePieza(i), origen: (p && p.ai) ? 'generada' : 'foto', rol_avatar: rolAvatarOk };
    const formato = p.type === 'video' ? 'video' : p.type === 'carousel' ? 'carousel' : 'image';
    const tm = p.text_mode || sp.text_mode || null;
    const texto = formato === 'video' ? 'video' : (tm === 'clean' ? 'sin-texto' : 'con-texto');
    return { i, formato, texto, estrella: estrellaDePieza(i), origen: p.ai ? 'generada' : (sp.poster ? 'poster' : 'foto'), rol_avatar: rolAvatarOk };
  });
  // Texto: las comparables son las piezas imagen/carrusel entregadas
  // (el video lleva su texto en movimiento: otro dominio, v1077).
  const comparables = piezas.filter((z) => z.formato === 'image' || z.formato === 'carousel');
  const conTexto = comparables.filter((z) => z.texto === 'con-texto').length;
  let esperadas = null;
  if (estilo === 'banda') esperadas = comparables.length;
  else if (estilo === 'limpia') esperadas = 0;
  else if (feedModo === 'limpio') esperadas = 0;
  else if (feedModo === 'con-texto') esperadas = Math.round((feedRatio != null ? feedRatio : 0.5) * comparables.length);
  else if (feedModo === 'mixto') esperadas = Math.round((feedRatio != null ? feedRatio : 0.3) * comparables.length);
  if (esperadas != null) esperadas = Math.max(0, Math.min(comparables.length, esperadas));
  // Estrellas: grupos por nombre + las alternativas del digest que
  // la serie no usó (la materia prima para juzgar la repetición).
  const grupos = [];
  piezas.forEach((z) => {
    if (!z.estrella || z.formato === 'armando') return;
    const g = grupos.find((x) => continuidadMismoNombre(x.nombre, z.estrella));
    if (g) g.indices.push(z.i); else grupos.push({ nombre: z.estrella, indices: [z.i] });
  });
  let estrellasDigest = [];
  try { estrellasDigest = creatividad.estrellasDeDigest(digest, (digest && digest.producto_estrella) || null); } catch (e) { estrellasDigest = []; }
  const alternativas = estrellasDigest.filter((n) => !grupos.some((g) => continuidadMismoNombre(g.nombre, n)));
  // Ritmo: formatos entregados vs. los recientes del feed.
  const entregados = piezas.filter((z) => z.formato !== 'armando');
  const videosSerie = entregados.filter((z) => z.formato === 'video').length;
  const carruselesSerie = entregados.filter((z) => z.formato === 'carousel').length;
  const recents = Array.isArray(feedRecents) ? feedRecents : [];
  const recVideos = recents.filter((r) => r && r.type === 'video').length;
  const feedRatioVideo = recents.length >= 4 ? Math.round((recVideos / recents.length) * 100) / 100 : null;
  // (LOTE PATRONES-DE-SERIE) La dimensión del avatar: qué piezas foto
  // de la serie llevan al personaje EN ESCENA (regla: a lo sumo 1 por
  // tira — la serie de la prueba es una tira) y qué trae el feed real
  // (los recientes clasificados UNA vez al sembrarse el snapshot;
  // sin clasificar, el conteo queda en 0 y el patrón no se inventa).
  // El invariante complementario queda registrado como expectativa:
  // sello ⇔ el personaje NO está en escena.
  const fotosSerie = piezas.filter((z) => z.formato === 'image' || z.formato === 'carousel');
  const avatarEnEscenaIdx = fotosSerie.filter((z) => z.rol_avatar === 'en_escena').map((z) => z.i);
  const avatarSelloIdx = fotosSerie.filter((z) => z.rol_avatar === 'sello').map((z) => z.i);
  const feedAvatar = { en_escena: 0, sello: 0, ausente: 0, determinados: 0 };
  for (const r of recents) {
    if (!r || !['en_escena', 'sello', 'ausente'].includes(r.rol_avatar)) continue;
    feedAvatar[r.rol_avatar] += 1;
    feedAvatar.determinados += 1;
  }
  return {
    feed_modo: feedModo,
    feed_ratio: feedRatio,
    estilo_visual: estilo,
    piezas,
    texto: { comparables: comparables.map((z) => z.i), con_texto: conTexto, esperadas },
    estrellas: {
      grupos: grupos.map((g) => ({ nombre: g.nombre, indices: g.indices.slice() })),
      alternativas,
      del_digest: estrellasDigest,
    },
    ritmo: {
      serie: entregados.map((z) => z.formato),
      videos: videosSerie,
      carruseles: carruselesSerie,
      feed_n: recents.length,
      feed_ratio_video: feedRatioVideo,
    },
    sello: {
      logo_disponible: !!((digest && (digest.logo_file || (digest.logo && digest.logo.file) || digest.logo_url))),
      por_pieza: piezas.map((z) => z.origen),
    },
    avatar: {
      en_escena_idx: avatarEnEscenaIdx,
      sello_idx: avatarSelloIdx,
      sello_complementario: 'sello<=>no-en_escena',
      feed: feedAvatar,
    },
  };
}

// Las fallas de serie que un perfil sostiene, por pieza + la nota
// de ritmo de la serie entera. Pura: el pase la corre antes de
// reparar y otra vez después, para confirmar la reparación.
function fallasContinuidadSerie(perfil, posts) {
  const fallas = new Map();
  const agregar = (i, motivo, accion, estrella) => {
    const f = fallas.get(i) || { motivos: [], accion: null, estrella: '' };
    if (!f.motivos.includes(motivo)) f.motivos.push(motivo);
    // Prioridad de salida (la del juicio): la foto manda sobre el texto.
    if (accion === 'foto-candidato' || !f.accion) { f.accion = accion; if (estrella) f.estrella = estrella; }
    fallas.set(i, f);
  };
  const notas = [];
  // — Sistema de texto —
  const S = (perfil.texto && perfil.texto.comparables) || [];
  const esp = perfil.texto ? perfil.texto.esperadas : null;
  if (esp != null && S.length >= 2) {
    const deficit = esp - perfil.texto.con_texto;
    if (deficit > 0) {
      const limpias = S
        .filter((i) => perfil.piezas[i] && perfil.piezas[i].texto === 'sin-texto')
        .filter((i) => !(posts[i] && posts[i].juicio && posts[i].juicio.salida === 'recompuesta-sin-texto'))
        .sort((a, b) => b - a);
      limpias.slice(0, deficit).forEach((i) => agregar(i, 'sistema-de-texto-roto', 'con-texto'));
      if (limpias.length < deficit) notas.push({ motivo: 'sistema-de-texto-roto', salida: 'registrado', detalle: 'deficit-sin-salida' });
    } else if (deficit < 0 && esp === 0) {
      // Exceso solo condena contra un sistema limpio declarado
      // (feed limpio o estilo limpia): con ratio > 0, las piezas
      // con texto son el diseño, no la ruptura.
      S.filter((i) => perfil.piezas[i] && perfil.piezas[i].texto === 'con-texto')
        .forEach((i) => agregar(i, 'sistema-de-texto-roto', 'sin-texto'));
    }
  }
  // — Estrella repetida —
  const gruposRep = (perfil.estrellas.grupos || []).filter((g) => g.indices.length >= 2);
  const exceso = gruposRep.reduce((a, g) => a + g.indices.length - 1, 0);
  if (exceso > 0 && (perfil.estrellas.alternativas || []).length >= exceso) {
    for (const g of gruposRep) g.indices.slice(1).forEach((i) => agregar(i, 'estrella-repetida', 'foto-candidato', g.nombre));
  }
  // — Rol del avatar (LOTE PATRONES-DE-SERIE · C2: UN SOLO AVATAR EN
  // ESCENA POR TIRA) — La semana de la prueba es una tira (un rubro):
  // dos piezas foto con el personaje EN ESCENA rompen el patrón que
  // el feed real muestra (en las 12 piezas del feed propio de Posty,
  // el avatar interactúa en UNA sola foto de la tira y en la otra va
  // de sello). La falla se REGISTRA, no se repara: rehacer una foto
  // para sacar al personaje es exactamente el incidente que este
  // lote cierra (653). Acción 'registrado': la pieza sale como está
  // y la falla queda visible en post.continuidad y en el armado.
  // Caso cero: el feed trae al personaje en escena (determinado) y
  // la serie — con al menos 2 fotos de rol determinado — no trae
  // ninguna → nota de serie, sin tocar ninguna pieza.
  const fotosRol = (perfil.piezas || []).filter((z) => z.formato === 'image' || z.formato === 'carousel');
  const enEscenaRol = fotosRol.filter((z) => z.rol_avatar === 'en_escena');
  if (enEscenaRol.length > 1) {
    enEscenaRol.slice(1).forEach((z) => agregar(z.i, 'rol-avatar-roto', 'registrado'));
  } else if (enEscenaRol.length === 0) {
    const determinadasRol = fotosRol.filter((z) => z.rol_avatar && z.rol_avatar !== 'no_determinado');
    const feedEnEscena = perfil && perfil.avatar && perfil.avatar.feed ? perfil.avatar.feed.en_escena : 0;
    if (feedEnEscena >= 1 && determinadasRol.length >= 2) {
      notas.push({ motivo: 'rol-avatar-roto', salida: 'registrado', detalle: 'sin-avatar-en-escena' });
    }
  }
  // — Ritmo (de la serie, no de una pieza) —
  const motivosSerie = [];
  const r = perfil.ritmo || {};
  if (r.videos >= 2) motivosSerie.push('ritmo-roto');
  else if (r.feed_ratio_video != null && r.feed_ratio_video >= 0.5 && r.videos === 0 && r.carruseles === 0 && (r.serie || []).length >= 2) motivosSerie.push('ritmo-roto');
  return { fallas, motivosSerie, notas };
}

async function aplicarContinuidadSerieTrial(o) {
  const posts = (o && Array.isArray(o.posts)) ? o.posts : [];
  const specPosts = (o && Array.isArray(o.specPosts)) ? o.specPosts : [];
  const digest = (o && o.digest) || null;
  const spec = (o && o.spec) || {};
  const feedRecents = (o && Array.isArray(o.feedRecents)) ? o.feedRecents : [];
  const registro = [];
  const cambiados = [];
  const reemplazadas = new Map();
  const perfilDe = () => perfilContinuidadSerie(posts, specPosts, digest, feedRecents, reemplazadas);
  let perfil = perfilDe();

  // Re-render de UNA pieza por la vía del renderer (el mismo
  // renderSpecPngs del armado y del juicio).
  const renderPieza = async (sp) => {
    try {
      let spR = sp;
      if (sp && sp.photo && typeof sp.photo === 'object' && sp.photo.userPhoto && o.photoPath) {
        spR = { ...sp, photo: o.photoPath };
      }
      const r = await renderSpecPngs([spR], { accent: o.accent, btn: o.btn });
      const buf = (r && Array.isArray(r.bufs) && r.bufs[0] && r.bufs[0].length) ? r.bufs[0] : null;
      if (r && r.runDir) { try { fs.rmSync(r.runDir, { recursive: true, force: true }); } catch (e) {} }
      return buf;
    } catch (e) { return null; }
  };

  // Próxima foto ADMITIDA por el foto_gate que la semana no usa y
  // cuyo producto es un nombre NUEVO para la serie (no repite la
  // estrella rota ni ninguna otra de las que ya salen). Primero las
  // que el digest nombra y la serie no usó.
  const fotoCandidataNueva = (preferidas) => {
    try {
      const fgFotos = (spec && spec.foto_gate && Array.isArray(spec.foto_gate.fotos)) ? spec.foto_gate.fotos : [];
      const admPorUrl = new Map(fgFotos.filter((f) => f && f.url && f.admitida).map((f) => [f.url, f]));
      if (!admPorUrl.size) return null;
      const usadas = new Set();
      specPosts.forEach((s) => { if (s && typeof s.photo === 'string') usadas.add(s.photo); });
      const nombresSerie = new Set();
      perfil.piezas.forEach((z) => { if (z.estrella) nombresSerie.add(continuidadNormNombre(z.estrella)); });
      reemplazadas.forEach((v) => { if (v) nombresSerie.add(continuidadNormNombre(v)); });
      const cands = [];
      for (const raw of (Array.isArray(o.extraPhotos) ? o.extraPhotos : [])) {
        if (!raw || typeof raw.path !== 'string' || !raw.url) continue;
        if (usadas.has(raw.path)) continue;
        const fg = admPorUrl.get(raw.url);
        if (!fg || !fg.producto) continue;
        if (nombresSerie.has(continuidadNormNombre(fg.producto))) continue;
        if (!fs.existsSync(raw.path)) continue;
        cands.push({ path: raw.path, producto: fg.producto });
      }
      if (!cands.length) return null;
      const pref = Array.isArray(preferidas) ? preferidas : [];
      cands.sort((a, b) => ((pref.some((n) => continuidadMismoNombre(n, b.producto))) ? 1 : 0) - ((pref.some((n) => continuidadMismoNombre(n, a.producto))) ? 1 : 0));
      return cands[0];
    } catch (e) { return null; }
  };

  const aArmado = (post) => {
    post.image = null;
    if (post.type === 'carousel') { post.type = 'image'; delete post.images; }
    post.armando = true;
  };

  const { fallas, motivosSerie, notas } = fallasContinuidadSerie(perfil, posts);
  const recs = new Map();

  for (const [i, falla] of fallas) {
    const post = posts[i];
    const sp = specPosts[i] || {};
    if (!post || post.armando) continue;
    const esCarrusel = post.type === 'carousel';
    const esAi = !!post.ai || sp.photo_source === 'ai-generated';
    let salida = null;
    let intento = null;
    if (falla.accion === 'registrado') {
      // (LOTE PATRONES-DE-SERIE) La falla de rol se REGISTRA y la
      // pieza sale como está: el pase nunca rehace una foto por un
      // rol (ese rehacer es el incidente del 653). Sin intento, sin
      // tocar el medio, sin mandar la pieza al armado.
      salida = 'registrado';
    } else if (falla.accion === 'foto-candidato' && !esAi && post.type !== 'video') {
      intento = 'foto-candidato';
      const cand = fotoCandidataNueva(perfil.estrellas.alternativas);
      if (cand) {
        const buf = await renderPieza({ ...sp, photo: cand.path });
        if (buf) {
          post.image = 'data:image/jpeg;base64,' + buf.toString('base64');
          reemplazadas.set(i, cand.producto);
          salida = 'foto-candidato';
        }
      }
    } else if (falla.accion === 'con-texto' && !esCarrusel && !esAi) {
      intento = 'recompuesta-con-texto';
      const buf = await renderPieza({ ...sp, text_mode: 'text' });
      if (buf) {
        post.image = 'data:image/jpeg;base64,' + buf.toString('base64');
        post.text_mode = 'text';
        salida = 'recompuesta-con-texto';
      }
    } else if (falla.accion === 'sin-texto' && !esCarrusel && !esAi) {
      intento = 'recompuesta-sin-texto';
      const buf = await renderPieza({ ...sp, text_mode: 'clean' });
      if (buf) {
        post.image = 'data:image/jpeg;base64,' + buf.toString('base64');
        post.text_mode = 'clean';
        post.headline = '';
        salida = 'recompuesta-sin-texto';
      }
    }
    if (!salida) {
      aArmado(post);
      salida = 'armado-rescate';
    }
    if (salida !== 'registrado' && !cambiados.includes(i)) cambiados.push(i);
    recs.set(i, { i, pasa: null, motivos: falla.motivos.slice(), salida, intento, pasadas: CONTINUIDAD_SERIE_TOPE_POR_PIEZA });
  }

  // Confirmación determinística: el perfil se re-computa con las
  // reparaciones aplicadas; la pieza reparada que SIGUE rompiendo
  // cae al armado honesto (si no cayó ya).
  if (fallas.size) {
    perfil = perfilDe();
    const otra = fallasContinuidadSerie(perfil, posts);
    for (const [i, rec] of recs) {
      const post = posts[i];
      if (otra.fallas.has(i) && rec.salida !== 'armado-rescate' && rec.salida !== 'registrado') {
        aArmado(post);
        rec.salida = 'armado-rescate';
        rec.detalle = 'reparada-sigue-rompiendo';
      }
      rec.pasa = rec.salida === 'armado-rescate' ? false : !otra.fallas.has(i);
    }
  }

  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    if (!post) continue;
    let rec = recs.get(i);
    if (!rec) {
      if (post.armando) rec = { i, pasa: null, motivos: [], salida: 'sin-pase', motivo: 'en-armado', pasadas: 0 };
      else if (post.type === 'video') rec = { i, pasa: null, motivos: [], salida: 'sin-pase', motivo: 'pieza-video', pasadas: 0 };
      else rec = { i, pasa: true, motivos: [], salida: 'directa', pasadas: 0 };
    }
    registro.push(rec);
    post.continuidad = { pasa: rec.pasa, motivos: rec.motivos, salida: rec.salida };
    // (LOTE PATRONES-DE-SERIE) El rol DETERMINADO viaja con la pieza
    // (payload → trial_cache → importación): la cuenta lo hereda en
    // posts.rol_serie sin re-clasificar. 'no_determinado' no se
    // estampa: la ausencia del dato es el estado honesto.
    const rolFinalPieza = perfil.piezas[i] && perfil.piezas[i].rol_avatar;
    if (rolFinalPieza && rolFinalPieza !== 'no_determinado') post.rol_avatar = rolFinalPieza;
  }

  const serie = {
    pasa: motivosSerie.length === 0,
    motivos: motivosSerie,
    salida: motivosSerie.length ? 'registrado' : 'directa',
    notas,
  };
  return { registro, cambiados, perfil, serie };
}


// (LOTE VOZ-PROPIA-EN-LA-PRUEBA · 7/11) La voz del cliente en la semana
// de la prueba: sus frases reales que se repiten (digest.voz_marcadores,
// extraídas de SUS captions + sus respuestas por
// personalizacion.extraerMarcadoresVoz). Solo frases extraídas — nunca
// se inventa voz, nunca se inventan frases.
// trialVoiceEcho: la línea corta que cierra el caption de la pieza idx —
// un marcador por pieza, rotando (pieza 0 → marcador 0, pieza 1 →
// marcador 1...). Sin marcadores, '' (la prueba sigue como hoy).
function trialVoiceEcho(markers, idx, lang) {
  const ms = (Array.isArray(markers) ? markers : []).map((m) => String(m || '').trim()).filter(Boolean);
  if (!ms.length) return '';
  const m = ms[(((idx | 0) % ms.length) + ms.length) % ms.length];
  return '\n' + (lang === 'en' ? 'In your words: ' : 'En tus palabras: ') + '«' + m + '»';
}
// applyVoiceToTopics: el titular de UNA pieza lleva su frase (espejo de
// applyGoal: solo el primer match). Una frase-marcador de 2 palabras se
// usa como titular de la primera pieza cuyo ancla de digest (o su
// titular+caption) comparte una palabra de contenido con la frase — la
// frase describe ese producto, no otro. Solo frases (una palabra suelta
// nunca es titular). No muta el pool (los objetos son compartidos):
// devuelve un array nuevo con el tema reemplazado por clon.
function applyVoiceToTopics(topics, markers) {
  const list = Array.isArray(topics) ? topics : [];
  const ms = (Array.isArray(markers) ? markers : []).map((m) => String(m || '').trim()).filter(Boolean);
  if (!list.length || !ms.length) return list;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const wordMatch = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return a.length >= 3;
    if (a.length < 4 || b.length < 4) return false;
    return a.startsWith(b) || b.startsWith(a);
  };
  for (const m of ms) {
    const words = norm(m).split(' ').filter((w) => w.length >= 3);
    if (words.length < 2) continue; // solo frases
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t) continue;
      // (v907) El gancho del primer posteo wow no se toca: la línea de
      // voz no reescribe su titular (el gancho ES el wow).
      if (t._wow) continue;
      const hay = norm(`${t.digest_anchor || ''} ${t.headline || ''} ${t.caption || ''}`).split(' ');
      if (!words.some((w) => hay.some((h) => wordMatch(w, h)))) continue;
      const out = list.slice();
      out[i] = { ...t, headline: m.charAt(0).toUpperCase() + m.slice(1) };
      return out;
    }
  }
  return list;
}

// count: cantidad de posteos a generar (3 = demo clásica 2+1; 5 = semana de prueba Pro)
// Construye el spec de diseño (textos, estilos, fotos) sin renderizar.
// Si recibe `base` ({styles, photos}), reusa esos diseños/fotos en vez de
// sortear nuevos: así el recolor cambia SOLO los colores, nada más.
// (LOTE ESTILO-ONBOARDING · v855 · 9/11) El estilo visual de la semana,
// elegido tocando una imagen en el onboarding: 'limpia' (foto real sin
// texto), 'banda' (titular grande en banda) o 'editorial' (marco y aire).
// Validación estricta fail-closed, como draftGustoFrom: cualquier otro
// valor se ignora y la semana se genera como hoy, nunca se frena.
function parseEstiloVisual(v) {
  const s = String(v || '').trim().toLowerCase();
  return (s === 'limpia' || s === 'banda' || s === 'editorial') ? s : null;
}

// (ONBOARDING-SIMPLE · 11/11 · ACT.5) ROTACIÓN DE LA SEMANA: el día 1
// fija un producto y un ángulo; ningún día repite el producto ni el
// ángulo del día anterior (Valentino: «cada día el posteo es DISTINTO
// al anterior»). Producto = digest_anchor normalizado (el ítem real
// del cliente); ángulo = kind + angle (el tipo de posteo + el ángulo
// comercial declarado). La pasada solo REEMPLAZA (nunca reordena: el
// día 1 es la estrella y los slots tienen semántica) con temas del
// pool fuera de la ventana; si el pool no tiene un reemplazo que no
// choque con ningún vecino, el slot queda como está (no se inventa
// un tema). Pura y testeable; la usa buildDemoSpec (generate y stream).
function topicProductKey(t) {
  try { return String((t && t.digest_anchor) || '').trim().toLowerCase().replace(/\s+/g, ' '); } catch (e) { return ''; }
}
function topicAngleKey(t) {
  const kind = String((t && t.kind) || '').trim().toLowerCase();
  const angle = String((t && t.angle) || '').trim().toLowerCase();
  return kind + ':' + angle;
}
function topicsConflict(a, b) {
  if (!a || !b) return false;
  const pa = topicProductKey(a), pb = topicProductKey(b);
  if (pa && pb && pa === pb) return true;
  if (topicAngleKey(a) === topicAngleKey(b)) return true;
  return false;
}
function enforceTopicRotation(topics, pool) {
  const win = Array.isArray(topics) ? topics.slice() : [];
  const rest = (Array.isArray(pool) ? pool : []).filter((t) => t && !win.includes(t));
  if (win.length < 2) return win;
  for (let i = 1; i < win.length; i++) {
    if (!topicsConflict(win[i - 1], win[i])) continue;
    // El día 1 (i=0) nunca se toca: fija la semana. El slot en conflicto
    // se reemplaza por el primer tema del pool que no choque con NINGÚN
    // vecino (anterior y siguiente). Con ancla, primero: no se pierde
    // un producto real por un relleno sin ancla.
    const prev = win[i - 1], next = win[i + 1] || null;
    let candIdx = -1;
    for (let pass = 0; pass < 2 && candIdx < 0; pass++) {
      for (let j = 0; j < rest.length; j++) {
        const c = rest[j];
        if (pass === 0 && !topicProductKey(c)) continue;
        if (topicsConflict(prev, c)) continue;
        if (next && topicsConflict(c, next)) continue;
        candIdx = j; break;
      }
    }
    if (candIdx >= 0) {
      const cand = rest[candIdx];
      rest.splice(candIdx, 1);
      win[i] = cand;
    }
    // Sin candidato: el slot queda (no se inventa un tema).
  }
  return win;
}
/* (LOTE PRUEBA-SIN-VIDEO-CARO + PRIMER-POSTEO-IMAGEN · REGLA 2 —
 * Valentino, 13/11: «el primer posteo me gustaria que sea imagen
 * generalmente») EL PRIMER POSTEO DE LA PRUEBA ES IMAGEN. El wow abre
 * con imagen por defecto: la foto real de la estrella/insignia es la
 * prueba más rápida de «esto es TU negocio», el logo se verifica mejor
 * en fija y no se quema video en un invitado. El video vive ADENTRO de
 * la semana (ritmo foto · video · foto), nunca abriendo. EXCEPCIÓN
 * ANGOSTA, codificada acá como predicado único (lo consumen el spec —
 * como registro auditable — y la importación de la semana en
 * server.js — como enforcement): un video solo puede abrir si el feed
 * de la marca es CASI TODO video (dominante reel con ≥ 2/3 de la
 * ventana reciente) Y hay un video REAL del producto (realVideo).
 * Jamás un reel generado abriendo: el video del demo es el tour local
 * de diseños (renderDemoVideo, ffmpeg local, sin costo por llamada) y
 * ese activo NUNCA cuenta como video real — ningún camino de la
 * prueba produce hoy un video real del producto, así que la excepción
 * queda codificada pero sin activo que la habilite (excepcion=false
 * en toda prueba real hasta que exista ese plumbing). */
function trialVideoAperturaInfo({ dominante, conteos, total, realVideo } = {}) {
  const reelN = (conteos && Number.isFinite(conteos.reel)) ? conteos.reel : 0;
  const totN = Number.isFinite(total) ? total : 0;
  const feedCasiTodoVideo = !!(dominante === 'reel' && totN > 0 && reelN * 3 >= totN * 2);
  return {
    dominante: dominante || null,
    feed_casi_todo_video: feedCasiTodoVideo,
    video_real: !!realVideo,
    excepcion: !!(feedCasiTodoVideo && realVideo),
  };
}
function buildDemoSpec({ business, category, country, tone, photoPath, goal, goal_key, accent, btn, count, base, topicOffset = 0, excludePhotos = null, bioText = '', profilePicPath = null, feedRegister = null, extraPhotos = null, digest = null, lang, trialNoStock = false, draft = null, firmaStyle = null, firmaSinVideo = false, estiloVisual = null, feedPhotos = null }) {
  // (v274 · MODO EN) lang 'en': catálogo de temas EN, frames del digest EN,
  // goalLine "As you asked:" y caps de titular con hang-words EN. Sin lang
  // (o 'es') el comportamiento es idéntico al histórico.
  const en = lang === 'en';
  const n = Math.min(Math.max(parseInt(count, 10) || 3, 1), 6);
  const cat = CATEGORIES.includes(category) ? category : 'otro';
  // (v212) Fotos del SITIO WEB del negocio (extraPhotos: [{path, temas}]):
  // son fotos SUYAS — como las del álbum, no como las del feed (que nunca se
  // republican). (LOTE POOL-REAL) La admisión ya NO es «temas o afuera»:
  // entra toda foto suya identificable (temas, photo_map o URL de
  // producto — ver webPhotoAdmitida); el gate foto↔tema sigue mandando
  // al ELEGIR (pickWebPhoto), no al admitir.
  const webPool = (Array.isArray(extraPhotos) ? extraPhotos : [])
    .filter((w) => webPhotoAdmitida(w, digest))
    .map((w) => {
      const c = { ...w, temas: Array.isArray(w.temas) ? w.temas.slice() : [] }; // copias: el spec anota (mapa) sin mutar al llamador
      // La foto de una página de producto trae su tema aunque la
      // derivación de origen no lo haya puesto (payloads de antes del
      // vocabulario EN de web-extract): señal de ranking para el gate.
      if (urlEsDeProducto(c.url) && !c.temas.includes('producto')) c.temas.push('producto');
      return c;
    });
  // (LOTE PRUEBA-CON-FOTOS-REALES) LAS FOTOS DE SU INSTAGRAM: el flujo
  // ya leyó su feed y localizó sus posteos (feedPhotos = rutas locales,
  // en orden de feed). Son material DEL NEGOCIO — como las de su web,
  // no stock: entran al pool de fotos reales de la semana. Sin
  // feedPhotos (llamadas históricas), el pool queda vacío y nada cambia.
  const feedPool = (Array.isArray(feedPhotos) ? feedPhotos : [])
    .filter((p) => typeof p === 'string' && p)
    .filter((p, i, a) => a.indexOf(p) === i)
    .slice(0, 6);
  const usedFeed = new Set((excludePhotos || []).filter((p) => feedPool.includes(p)));
  // (v230) MAPA FOTO→PRODUCTO: si el digest trae photo_map, cada foto de
  // la web queda anotada con el producto que la visión identificó en
  // ella (clave = su URL). pickWebPhoto usa esa anotación como rango 0.
  if (digest && digest.photo_map && digest.photo_map.entries) {
    for (const w of webPool) {
      const prod = w.url ? clientDigest.photoProductFor(digest, w.url) : null;
      if (prod) w.producto = prod;
      // (v907) La marca DENTRO de la escena: la foto queda anotada si la
      // visión vio el logo/packaging/letrero en ella.
      if (w.url && clientDigest.photoBrandVisible(digest, w.url)) w.marca_visible = true;
    }
  }
  // (CORRECTIVO-7 · GATE DE MARCA) Veredicto de presencia por foto del
  // pool: true (la visión verificó que el negocio se ve en la escena) ·
  // false (la vio y NO se ve) · sin anotar = SIN VERIFICAR. El veredicto
  // se computó UNA vez, al ingerir las fotos de la prueba (server:
  // trialBrandPresence → digest), y vive cacheado en el fundamento:
  // armar el spec — y cada pieza que consume la foto — lo lee, no lo
  // re-paga. pickWebPhoto lo exige en la prueba (ver su gate).
  if (digest) {
    for (const w of webPool) {
      if (!w.url) continue;
      const v = clientDigest.brandPresenceOf(digest, w.url);
      if (v !== null) w.marca_verdict = v;
      // (LOTE LOGO-PRUEBA-REARME · punto 4) La vara de LOGO viaja con
      // la foto igual que la de presencia: true (el logo gráfico está
      // en la escena) · false (la visión vio la marca SOLO como texto
      // impreso) · sin anotar (esta vara no se pronuncia).
      const lv = clientDigest.brandLogoOf(digest, w.url);
      if (lv !== null) w.logo_verdict = lv;
      // (LOTE ETIQUETA-Y-TEXTO · pieza B) La vara de CROMO viaja con
      // la foto igual que las de presencia y logo: true (la visión
      // dictaminó banner/insignia/botón de la tienda web, con su
      // texto para el registro) · false (mirada, sin cromo) · sin
      // anotar (el detector no se pronunció sobre esta foto).
      const cv = clientDigest.brandCromoOf(digest, w.url);
      if (cv !== null) {
        w.cromo_verdict = cv;
        const ct = clientDigest.brandCromoTextoOf(digest, w.url);
        if (ct) w.cromo_texto = ct;
      }
    }
  }
  // (LOTE LOGO-INTEGRADO) RESCATE: si la ingesta integró el logo real
  // en la escena de esta foto y el chequeo de presencia lo verificó
  // (digest.logo_integrado, status 'integrada'), el pool usa la foto
  // EDITADA y la marca cuenta como visible — es la misma foto, con el
  // negocio adentro. Sin 'integrada' no se toca nada: la foto sigue el
  // comportamiento vigente (con el correctivo-7, el gate la frena).
  if (digest && digest.logo_integrado && digest.logo_integrado.entries) {
    for (const w of webPool) {
      const li = w.url ? clientDigest.logoIntegradoOf(digest, w.url) : null;
      if (li && li.status === 'integrada' && li.path) {
        w.path = li.path;
        w.marca_visible = true;
        w.logo_integrado = true;
      }
    }
  }
  // Subrubro (makeup ≠ peluquería; contenido ≠ servicios genéricos): cambia
  // los ÁNGULOS, no la categoría. bioText = la bio real del perfil (v192):
  // la semana hereda los temas de SU línea, no solo los del formulario.
  // (v235) Manda el subrubro del DIGEST (clasificador multi-señal de
  // rubro-id.js, confirmado por pregunta o detectado con certeza); el
  // demoSubcat histórico queda como respaldo cuando el digest no trae.
  const subcat = (digest && digest.subcat && rubroId.SUBRUBROS[cat] && rubroId.SUBRUBROS[cat].includes(digest.subcat))
    ? digest.subcat
    : ((digest && digest.subcat === 'contenido') ? 'contenido' : demoSubcat({ business, category: cat, goal, bioText }));
  // (v235) Belleza sin subrubro confirmado en contexto de digest: el
  // gate de fotos usa el mundo NEUTRO (ver photoGateCtx).
  const neutralDefault = !!(digest && !subcat);
  // (LOTE POOL-REAL) El mundo del gate suma 'producto'/'calzado' si el
  // fundamento dice que el negocio vende producto físico.
  const vendeProducto = digestVendeProducto(digest);
  const TOPICS_SRC = en ? captions.DEMO_TOPICS_EN : captions.DEMO_TOPICS;
  const topicsBase = (subcat && TOPICS_SRC[subcat])
    ? TOPICS_SRC[subcat]
    : (TOPICS_SRC[cat] || TOPICS_SRC.otro);
  const { topics: goalTopics, goalLine } = applyGoal(topicsBase, goal, goal_key, !!photoPath, lang);
  // (v229) FUNDAMENTO: los temas se derivan PRIMERO del digest del
  // negocio (sus productos/servicios/promos/temas reales — ver
  // client-digest.deriveTopics) y el catálogo por rubro SOLO rellena los
  // slots sin dato. Solo en la semana principal (topicOffset 0): los
  // visuales extra de la grilla no repiten los temas del fundamento.
  const digestTopics = dropTemplateVarTopics((digest && topicOffset === 0)
    ? clientDigest.deriveTopics(digest, { count: n, category: cat, lang })
    : []);
  // (FIX-ENTRADA-PRUEBA · 5/11) RED FAIL-CLOSED: un tema cuyo texto
  // visible trae una variable de plantilla sin reemplazar (clave=valor,
  // {{...}}, ${...}) NUNCA llega a la semana — se saca del pool antes de
  // elegir la ventana y el hueco lo cubre el siguiente tema limpio. Un
  // posteo con una variable sin reemplazar no se muestra ni se sirve.
  const allTopics = dropCaptionGateTopics(clientDigest.dropVetoTopics(dropTemplateVarTopics(digestTopics.length ? [...digestTopics, ...goalTopics] : goalTopics), digest && digest.onboarding), lang);
  // topicOffset (v187): temas desde una posición del pool — lo usan los
  // visuales extra de la grilla CON Posty para NO repetir los temas (ni las
  // fotos, vía excludePhotos) de la semana ya generada.
  let topics = allTopics.slice(topicOffset, topicOffset + n);
  // (v231) AUDITORÍA DE INTENCIÓN también en la prueba (adopción
  // Predis): si la ventana sale degenerada (casi toda venta), la
  // última pieza de venta se canjea por el primer tema no-venta del
  // pool fuera de la ventana. En clientes el mismo criterio vive en
  // clean-pieces.rebalanceIntentPicks (generateWeekDrafts).
  try {
    const VENTA = new Set(['promo', 'reserva', 'novedad', 'sorteo']);
    if (topics.length >= 4) {
      const ventaN = topics.filter((t) => t && VENTA.has(t.kind)).length;
      if (ventaN >= topics.length - 1) {
        const inUse = new Set(topics);
        const cand = allTopics.slice(topicOffset + n).find((t) => t && !VENTA.has(t.kind) && !inUse.has(t));
        if (cand) {
          const ventaIdx = topics.map((t, i) => (t && VENTA.has(t.kind) ? i : -1)).filter((i) => i >= 0);
          const lastVenta = ventaIdx[ventaIdx.length - 1];
          if (lastVenta != null) topics[lastVenta] = cand;
        }
      }
    }
  } catch (e) { /* la auditoría nunca frena la prueba */ }
  // (ONBOARDING-SIMPLE · ACT.5) ROTACIÓN: dos días seguidos nunca muestran
  // el mismo producto ni el mismo ángulo. Corre ACÁ (ventana cerrada,
  // antes de estilos/fotos): la foto se elige después, sobre el tema
  // final, así que nunca se cambia un tema con su foto ya puesta.
  topics = enforceTopicRotation(topics, allTopics);
  const bar = String(business || '').toUpperCase().slice(0, 26) || (en ? 'YOUR BUSINESS' : 'TU NEGOCIO');

  // (v196, acotado en v197) MODO PÓSTER DE MARCA: un perfil de
  // servicios/contenido (agencia, CM, profesionales) no es un catálogo
  // de fotos — su semana incluye UNA pieza de marca: un póster de color
  // pleno con su foto de perfil como medallón protagonista. En v196 las
  // posiciones pares salían TODAS como ese mismo póster (3 plantillas
  // idénticas con distinto titular: "estilos repetidos", veredicto de
  // Valentino) — ahora el póster es la PRIMERA pieza de la semana
  // principal y nada más: máximo 1 por semana, elegido como un estilo
  // más dentro de la variedad estructural (enforceSkeletonVariety).
  const posterMode = !photoPath && (subcat === 'contenido' || cat === 'profesionales' || cat === 'servicios');
  const posterAt = new Set();

  // (v234) SELECCIÓN QUE SABE en la prueba: perfiles para el dataset
  // de selección — feed desde la herencia visual ya calculada (el
  // digest de la prueba + el registro medido del feed) y oferta desde
  // el digest. Sin digest ni registro, el pick queda como hasta v233.
  let demoFeedProfile = null, demoOfferProfile = null;
  try {
    const ISx = imageStyles();
    if (ISx && ISx.feedProfileFromDigest) demoFeedProfile = ISx.feedProfileFromDigest(digest, { registro: feedRegister });
    if (ISx && ISx.offerProfileFromDigest) demoOfferProfile = ISx.offerProfileFromDigest(digest);
  } catch (e) { /* sin perfiles: comportamiento histórico */ }
  let styleObjs, photos;
  let wowFirst = null; // (v907) El tema wow del primer posteo de la prueba; lo pone la rama sin foto (trial) y lo lee la dosificación de texto.
  const photoProductOf = new Map(); // (v230) idx → producto, cuando la foto elegida vino del mapa foto→producto
  // (LOTE PRIMER-POSTEO-MEJOR) Origen de la foto por slot + gate del
  // primer posteo: se fijan en la rama wow del loop (rama trial) y se
  // vuelcan en specPosts. Alcance de función: el loop vive en la rama
  // `else` y el mapa de specPosts está afuera del if/else.
  const photoSourceOf = new Map();
  let wowGateInfo = null;
  var variedadReg = null; // (LOTE FUNDAMENTO-QUE-DUDA) registro de la variedad dura (foto/producto), lo lee foto_gate
  // (LOTE PRIMER-POSTEO-PERFECTO) Registro del gate de mostrar del
  // slot 0: el tema que ocupaba el slot ANTES del wow (para declarar la
  // re-tematización de la pieza 1) y si el titular se reparó (pieza 4).
  let ppTemaOriginal = null;
  let ppTitularReparado = false;
  let ppPrecioCortado = [];
  const baseStylesOk = base && Array.isArray(base.styles) && base.styles.length >= n
    && base.styles.every((c) => { const IS = imageStyles(); return IS && IS.getStyle(c); });
  if (baseStylesOk && Array.isArray(base.photos) && base.photos.length >= n) {
    const IS = imageStyles();
    styleObjs = base.styles.slice(0, n).map((c) => IS.getStyle(c));
    photos = base.photos.slice(0, n);
  } else if (photoPath) {
    // Estilos REALES del catálogo del producto: uno distinto por posteo.
    styleObjs = pickDemoStyles({ topics, category: cat, subcat, business, feedProfile: demoFeedProfile, offerProfile: demoOfferProfile, firmaStyle, firmaSinVideo });
    photos = topics.map(() => ({ userPhoto: true }));
  } else {
    // (v196) SELECCIÓN CON GATE DURO: se recorren los temas del pool desde
    // topicOffset y un tema SOLO entra a la semana si alguna foto pasa el
    // gate para él (o si su posición es de póster, que no necesita foto).
    // El que no matchea se cambia por el siguiente que sí — la foto jamás
    // se fuerza (así murió el "sorteo de auditoría" sobre la foto de playa).
    const isCafe = (cat === 'gastronomia' || cat === 'cafeteria') && isCafeBusiness(business);
    const poolFams = isCafe
      ? CAFE_POOL.slice()
      : (CATEGORY_PHOTOS[subcat === 'makeup' ? 'belleza' : cat] || CATEGORY_PHOTOS.otro).slice();
    const chosen = [];
    const chosenPoster = [];
    for (let k = topicOffset; k < allTopics.length && chosen.length < n; k++) {
      const t = allTopics[k];
      const isPoster = posterMode && topicOffset === 0 && chosen.length === 0;
      // (LOTE PRUEBA-PRODUCTO-REAL · trialNoStock) En la prueba el tema
      // no necesita que el stock lo ilustre: un tema del fundamento
      // entra igual y, sin foto real, sale como póster de marca. Sin
      // este bypass, una semana sin web (vía @) quedaría en 1 pieza.
      if (!isPoster && !trialNoStock) {
        const ctx = photoGateCtx({ category: cat, subcat, topic: t, isCafe, neutralDefault, vendeProducto });
        // Un tema entra si lo puede ilustrar el stock O una foto de su web.
        // (v230) También entra si el mapa foto→producto cubre una foto de
        // su web con EL producto del tema (aunque sus tags no matcheen).
        if (!topicPhotoMatchable(t, poolFams, ctx)
          && !webPool.some((w) => temasPassGate(w.temas, ctx))
          && !(t.digest_anchor && webPool.some((w) => w.producto
            && clientDigest.sameItemName(w.producto, t.digest_anchor)
            && !(w.temas || []).some((x) => ctx.forb.has(x))))) continue;
      }
      chosen.push(t);
      chosenPoster.push(isPoster);
    }
    if (chosen.length) {
      topics = chosen;
      chosenPoster.forEach((b, i) => { if (b) posterAt.add(i); });
    }
    // (v229) FUNDAMENTO — chequeo de pertenencia ANTES de renderizar: un
    // tema de relleno cuyo titular+caption no contiene NINGUNA ancla del
    // digest (podría salir igual en la cuenta de otro negocio) se
    // reemplaza por el siguiente tema derivado del digest que pase el
    // gate de fotos. El slot de póster no se toca (es la pieza de marca).
    if (digest && digestTopics.length && topics.length) {
      try {
        const anchors = clientDigest.anchorsOf(digest);
        if (anchors.length) {
          const inUse = new Set(topics.map((t) => t && t.digest_anchor).filter(Boolean));
          for (let i = 0; i < topics.length; i++) {
            const t = topics[i];
            if (!t || t._digest || posterAt.has(i)) continue;
            const chk = clientDigest.pieceAnchored(`${t.headline || ''} ${t.caption || ''}`, anchors);
            if (chk.ok) continue;
            // (ONBOARDING-SIMPLE · ACT.5) El reemplazo tampoco repite el
            // ángulo de los vecinos: el ancla distinta ya la garantiza
            // inUse; acá se exige además otro ángulo (kind+angle) que el
            // del día anterior y el siguiente.
            const cand = digestTopics.find((dt) => dt && !inUse.has(dt.digest_anchor)
              && !(i > 0 && topicsConflict(topics[i - 1], dt))
              && !(i + 1 < topics.length && topicsConflict(dt, topics[i + 1]))
              && (trialNoStock || topicPhotoMatchable(dt, poolFams, photoGateCtx({ category: cat, subcat, topic: dt, isCafe, neutralDefault, vendeProducto }))));
            if (cand) {
              inUse.add(cand.digest_anchor);
              topics[i] = cand;
            }
          }
        }
      } catch (e) { /* el chequeo nunca frena la prueba */ }
    }
    // (LOTE PRIMER-POSTEO-ESPECTACULAR · v907) El primer posteo de la
    // PRUEBA es el wow: la estrella real del fundamento con gancho,
    // nunca una plantilla genérica del catálogo. Solo en la semana de
    // prueba (trialNoStock): el slot 0 se reemplaza por el tema wow de
    // deriveFirstPostWow; si el día 2 repetía la misma estrella, se
    // canjea por el siguiente tema del digest sin usar (la rotación
    // día 1 → día 2 se mantiene). El resto de la semana no se toca.
    wowFirst = null;
    if (trialNoStock && digest) {
      try { wowFirst = clientDigest.deriveFirstPostWow(digest, { category: cat, lang }); } catch (e) { wowFirst = null; }
      if (wowFirst && topics.length) {
        // (LOTE PRIMER-POSTEO-PERFECTO · pieza 1) El tema que el slot 0
        // traía ANTES del wow queda registrado: si no era la estrella,
        // el reemplazo ES la re-tematización y el gate lo declara.
        ppTemaOriginal = topics[0] ? (topics[0].digest_anchor || topics[0].headline || null) : null;
        topics[0] = wowFirst;
        if (topics.length > 1 && topics[1] && topicProductKey(topics[1]) && topicProductKey(topics[1]) === topicProductKey(wowFirst)) {
          const inUseWow = new Set(topics.map((t) => topicProductKey(t)).filter(Boolean));
          const replWow = (digestTopics || []).find((dt) => dt && topicProductKey(dt) && !inUseWow.has(topicProductKey(dt)))
            || allTopics.find((t) => t && topicProductKey(t) && !inUseWow.has(topicProductKey(t)));
          if (replWow) topics[1] = replWow;
        }
      }
      // (ADDENDUM 2 · LA INSIGNIA) Sin estrella validada por nombre
      // (sale categoría/genérico o no hay), la estrella del primer
      // posteo es LA INSIGNIA — la cosa que el negocio es conocido por
      // vender (frase del dueño a la Q1, lo que el feed repite o el
      // fundamento sembrado). Reemplaza al wow degradado (invitación
      // de marca sin producto) y a la rotación genérica cuando la
      // fuente es el dueño: el primer posteo NOMBRA la insignia.
      try {
        const effStarPP = clientDigest.effectiveStarOf(digest);
        const sinEstrellaNombre = !effStarPP || clientDigest.isGenericCategoryName(effStarPP.item);
        if (sinEstrellaNombre && topics.length) {
          const insPP = clientDigest.insigniaOf(digest);
          // (LOTE TARTINE-FRENOS · P4) La degradación mide la VALIDEZ
          // del ancla, no su presencia: un ancla que es un rótulo del
          // sitio o un nombre sin evidencia («Welcome to Tartine»)
          // degrada IGUAL que una estrella ausente — antes el rótulo
          // contaba como ancla y la insignia nunca tomaba el slot 0.
          const wowDegradadoPP = !wowFirst || (wowFirst.star_missing && !(wowFirst.digest_anchor && clientDigest.starAnchorValida(digest, wowFirst.digest_anchor)));
          if (insPP && (wowDegradadoPP || insPP.fuente === 'dueno')) {
            const insWow = clientDigest.deriveInsigniaWow(digest, { category: cat, lang });
            if (insWow) {
              if (ppTemaOriginal === null) ppTemaOriginal = topics[0] ? (topics[0].digest_anchor || topics[0].headline || null) : null;
              topics[0] = insWow;
              wowFirst = insWow;
            }
          }
        }
      } catch (e) { /* la insignia nunca frena la prueba */ }
      // (ADDENDUM 3B · PUERTA DE PRECIOS) El caption del topic del
      // slot 0 pasa la puerta ANTES de que lo consuma el resolvedor de
      // captions: las oraciones con precio sin fuente (o de
      // suscripción sin calificador) se cortan acá y el corte queda
      // registrado para el gate (ppPrecioCortado).
      try {
        const t0pp = topics[0];
        if (t0pp && t0pp.caption) {
          const sourcedPP = clientDigest.sourcedPricesOf(digest, t0pp.digest_anchor || '');
          const stripPP = clientDigest.stripPriceSentences(t0pp.caption, sourcedPP, (valor) => clientDigest.priceQualifierOf(digest, t0pp.digest_anchor || '', valor));
          if (stripPP.quitados.length) {
            t0pp.caption = stripPP.text;
            ppPrecioCortado = stripPP.quitados;
          }
        }
      } catch (e) { /* la puerta jamás frena el armado */ }
    }
    // Estilos REALES del catálogo del producto: uno distinto por posteo.
    // (La variedad de esqueletos la garantiza enforceSkeletonVariety más
    // abajo, para todas las ramas — el remiendo puntual de v196 que solo
    // miraba los dos primeros posteos con foto quedó subsumido.)
    styleObjs = pickDemoStyles({ topics, category: cat, subcat, business, feedProfile: demoFeedProfile, offerProfile: demoOfferProfile, firmaStyle, firmaSinVideo });
    // Fotos con el gate, en dos pasadas: primero los temas CON tema (las
    // fotos exactas son pocas y son para ellos), después los genéricos — si
    // no, un posteo sin tema se queda con la única foto de pelo y los de
    // pelo caen en fotos de otro servicio (caso real 2026-10-17).
    photos = new Array(topics.length).fill(null);
    const usedFams = new Set((excludePhotos || []).map((x) => path.basename(String(x)).replace(/\.webp$/i, '')));
    const order = topics.map((t, i) => i)
      .filter((i) => !posterAt.has(i))
      .sort((a, b) => (topics[b].tema ? 1 : 0) - (topics[a].tema ? 1 : 0));
    const usedWeb = new Set();
    for (const i of order) {
      const ctx = photoGateCtx({ category: cat, subcat, topic: topics[i], isCafe, neutralDefault, trialNoStock, vendeProducto });
      // (LOTE PRIMER-POSTEO-MEJOR · ideas 1-3) El primer posteo (wow)
      // elige entre DOS candidatos a nivel spec (foto real del producto
      // vs póster de marca) y el gate decide; nunca foto de tema. El
      // ganador fija la foto, el póster y el origen; el resto de la
      // semana no cambia.
      if (i === 0 && topics[0] && topics[0]._wow) {
        let headline0 = topics[0].headline || '';
        if (tone === 'tu') headline0 = captions.TU_HEADLINES[headline0] || headline0;
        headline0 = captions.capHeadlineWords(headline0, 6, lang);
        // (LOTE PRIMER-POSTEO-PERFECTO · pieza 4) El titular del slot 0
        // pasa la clase subordinante ANTES de elegir foto y de
        // renderizar: si el titular renderizado está roto (la fórmula
        // embebió un nombre cortado — «Try Salar, where today»,
        // auditoría Veja #7), cae al nombre limpio de la estrella y el
        // tema queda reparado para el spec entero (specPosts lee el
        // titular del tema). El texto roto nunca llega al render.
        if (lang === 'en' && clientDigest.enSpliceLint(headline0, [topics[0].digest_anchor || '', topics[0].headline || ''])) {
          const cleanStar = clientDigest.trimFunctionTail(topics[0].digest_anchor || headline0);
          if (cleanStar && cleanStar !== headline0) {
            headline0 = captions.capHeadlineWords(cleanStar, 6, lang);
            topics[0] = { ...topics[0], headline: headline0 };
            ppTitularReparado = true;
          }
        }
        const cands = pickFirstPostCandidates({ topic: topics[0], headline: headline0, webPool, used: usedWeb, ctx, lang, profilePicPath });
        wowGateInfo = cands;
        const win = cands.winner === 'b' ? cands.b : cands.a;
        if (win) {
          if (cands.winner === 'b') { posterAt.add(0); photos[0] = win.photo; photoSourceOf.set(0, 'brand-poster'); }
          else {
            usedWeb.add(win.photo); photos[0] = win.photo; photoSourceOf.set(0, win.photo_source);
            if (win.producto && topics[0].digest_anchor && (clientDigest.sameItemName(win.producto, topics[0].digest_anchor) || topics[0]._insignia)) photoProductOf.set(0, win.producto);
          }
        } else {
          // Sin foto real ni foto de perfil: póster sin foto (el render
          // dibuja el póster igual); el gate lo registra como sin-logo.
          posterAt.add(0); photos[0] = profilePicPath || null; photoSourceOf.set(0, 'brand-poster');
        }
        continue;
      }
      // (v212) Primero las fotos de SU web (son suyas y venden más): match
      // exacto de tema, después cualquier pase del gate; sin uso repetido
      // salvo que no quede otra que pase.
      const webHit = pickWebPhoto(topics[i], webPool, usedWeb, ctx);
      if (webHit) {
        usedWeb.add(webHit.path); photos[i] = webHit.path;
        if (webHit.producto && topics[i].digest_anchor && clientDigest.sameItemName(webHit.producto, topics[i].digest_anchor)) {
          photoProductOf.set(i, webHit.producto);
        }
        continue;
      }
      // (LOTE PRUEBA-CON-FOTOS-REALES) Sin foto de su web para este
      // tema, la foto sale de SU INSTAGRAM: un posteo real suyo, nunca
      // repetido dentro de la semana (usedFeed). Es SU material — no
      // pasa el gate de stock porque no es stock: es su feed.
      const feedHit = feedPool.find((p) => !usedFeed.has(p));
      if (feedHit) {
        usedFeed.add(feedHit); photos[i] = feedHit; photoSourceOf.set(i, 'feed');
        continue;
      }
      // (LOTE PRUEBA-PRODUCTO-REAL · trialNoStock) Sin stock en la
      // prueba: si no hay foto real (web con match o producto), el slot
      // sale como póster de marca (medallón + titular + paleta del
      // negocio) — nunca una foto de stock de otra cosa.
      const famName = trialNoStock ? null : pickPhotoGated(topics[i], poolFams, usedFams, ctx);
      if (!famName) {
        if (trialNoStock) { posterAt.add(i); photos[i] = profilePicPath || null; continue; }
        // No debería pasar (la selección ya exigió match): si pasa, el
        // slot sale como póster SOLO si la semana todavía no tiene el
        // suyo (v197: máximo 1) y si no, con la primera foto del pool —
        // nunca con una foto que el gate rechazó.
        if (posterMode && posterAt.size === 0) { posterAt.add(i); photos[i] = profilePicPath || null; continue; }
        const p0 = path.join(STOCK_DIR, poolFams[0] + '.webp');
        if (!fs.existsSync(p0)) throw new Error('Foto de muestra no disponible');
        photos[i] = p0;
        continue;
      }
      usedFams.add(famName);
      const p = path.join(STOCK_DIR, famName + '.webp');
      if (!fs.existsSync(p)) throw new Error('Foto de muestra no disponible');
      photos[i] = p;
    }
    for (const i of posterAt) { photos[i] = profilePicPath || null; if (!photoSourceOf.has(i)) photoSourceOf.set(i, 'brand-poster'); }
    // (LOTE FUNDAMENTO-QUE-DUDA · VARIEDAD DURA — vara Ligre,
    // diagnóstico Blind Barber punto 3.5) Ningún PRODUCTO ni ninguna
    // FOTO se repite entre piezas de la semana. El loop de arriba
    // evita repetir la foto DENTRO de su pasada (usedWeb), pero la
    // corrida repitió igual: el topic social sin ancla tomó por
    // pickWebPhoto el MISMO hero (el Discovery Set) que el video de
    // otra pieza usaba de escena — dos piezas vendían el mismo
    // producto con la misma foto. Esta pasada corre sobre el
    // resultado FINAL (fotos + producto de cada pieza ya elegidos):
    // la pieza posterior que repite foto o producto RE-ELIGE otra
    // foto del pool con el mismo gate (excluidas las fotos ya usadas
    // y las del producto repetido); si el pool no alcanza, en la
    // prueba la pieza va a póster/rescate — nunca a repetir. Fuera
    // de la prueba, sin alternativa la pieza queda como está (la
    // semana registrada no se queda sin foto por esta regla).
    try {
      const poolPathsV = new Set(webPool.map((w) => w.path));
      // El producto de la foto sale del registro de la pieza o, si la
      // pieza no tenía ancla (el topic social de la corrida), del
      // propio pool: el mapa foto→producto anotó la foto aunque la
      // pieza no la haya reclamado por nombre.
      const prodDePathV = new Map(webPool.map((w) => [w.path, w.producto || null]));
      const slotDePath = new Map(); const slotDeProd = new Map();
      const dupSlotsV = [];
      for (let i = 0; i < topics.length; i++) {
        if (posterAt.has(i)) continue;
        const pV = photos[i];
        if (typeof pV !== 'string' || !poolPathsV.has(pV)) continue;
        const prodV = photoProductOf.get(i) || prodDePathV.get(pV) || null;
        let dupV = slotDePath.has(pV);
        if (prodV && slotDeProd.has(clientDigest.norm(prodV))) dupV = true;
        if (dupV) dupSlotsV.push(i);
        else { slotDePath.set(pV, i); if (prodV) slotDeProd.set(clientDigest.norm(prodV), i); }
      }
      if (dupSlotsV.length) {
        variedadReg = { repetidas: dupSlotsV.length, resueltas: 0, a_poster: 0 };
        for (const i of dupSlotsV) {
          const usedV = new Set();
          for (let j = 0; j < topics.length; j++) { if (j !== i && typeof photos[j] === 'string') usedV.add(photos[j]); }
          const prodDupV = photoProductOf.get(i) || prodDePathV.get(photos[i]) || null;
          if (prodDupV) for (const w of webPool) { if (w.producto && clientDigest.sameItemName(w.producto, prodDupV)) usedV.add(w.path); }
          const ctxV = photoGateCtx({ category: cat, subcat, topic: topics[i], isCafe, neutralDefault, trialNoStock, vendeProducto });
          const hitV = pickWebPhoto(topics[i], webPool, usedV, ctxV);
          if (hitV) {
            photos[i] = hitV.path; usedWeb.add(hitV.path);
            if (hitV.producto && topics[i].digest_anchor && clientDigest.sameItemName(hitV.producto, topics[i].digest_anchor)) photoProductOf.set(i, hitV.producto);
            else photoProductOf.delete(i);
            variedadReg.resueltas++;
          } else if (trialNoStock) {
            posterAt.add(i); photos[i] = profilePicPath || null; photoSourceOf.set(i, 'brand-poster'); photoProductOf.delete(i);
            variedadReg.a_poster++;
          }
        }
      }
    } catch (e) { /* la variedad jamás frena el spec */ }
  }
  // (v197) VARIEDAD ESTRUCTURAL: ningún esqueleto de render se repite
  // en la semana (garantía, no puntaje — ver enforceSkeletonVariety).
  const treatmentOverrides = enforceSkeletonVariety({ styleObjs, topics, category: cat, subcat, business, posterAt, feedProfile: demoFeedProfile, offerProfile: demoOfferProfile });
  // (v205) VARIEDAD DE LENGUAJES DE DISEÑO: sobre los esqueletos ya
  // únicos de v197, la semana reparte ≥3 lenguajes distinguibles a
  // ojo y ninguno pasa de 2 posteos (ver enforceDesignLanguages).
  enforceDesignLanguages({ styleObjs, topics, overrides: treatmentOverrides, posterAt });
  const focuses = Array.from({ length: n }, (_, i) => 0.3 + (i % 4) * 0.13);
  // 🧠 (v232) CEREBRO COMERCIAL en la prueba: los topics derivados del
  // digest ya traen intención/ángulo/prueba (deriveTopics); los de
  // RELLENO (DEMO_TOPICS) quedan CAPADOS a intenciones no vendedoras —
  // el relleno nunca vende lo que no conoce. El spec registra la
  // intención de cada pieza (design.posts[i].sales_intent).
  for (const t of topics) {
    if (!t) continue;
    if (!t._digest && !t.intent) { t.intent = 'autoridad'; t.angle = 'directo'; t.proof = ''; t._filler = 1; }
  }
  // (DRAFT-ONBOARDING · 4/11) El gusto del draft mueve la ventana de
  // temas ANTES del filtro de pre-lanzamiento: la etapa del negocio
  // sigue mandando (un tema de relleno que el draft metió se reescribe
  // igual abajo), y los temas del digest (reales) no los toca ese
  // filtro. Sin draft, cero cambio. Nunca achica la ventana ni inventa
  // un tema: sin reemplazo válido, el slot queda como está.
  if (draft) {
    try { topics = draftMod.applyDraftToTopics({ topics, pool: allTopics, draft }); } catch (e) { /* el draft nunca frena la prueba */ }
  }
  // (v348 · D2) FILTRO DE RELLENO PRE-LANZAMIENTO: el fundamento ya
  // derivó sus temas en clave de presentación/lista de espera, pero el
  // RELLENO de pool trae captions de negocio operando ("Agenda abierta
  // esta semana", "Sorteo: un servicio sin cargo"). Si el negocio
  // todavía no lanzó, todo tema de relleno con kind de operación actual
  // (reserva/promo/sorteo) se reescribe como presentación de marca
  // (CLON: los objetos del pool son compartidos — jamás se mutan).
  // Va ACÁ, con los temas ya cerrados: la selección con gate de foto
  // re-elige desde allTopics y pisaría una reescritura anterior.
  try {
    const pre = digest && (digest.etapa === 'pre-lanzamiento'
      || (clientDigest.detectEtapa && clientDigest.detectEtapa(digest).etapa === 'pre-lanzamiento'));
    if (pre) {
      const OPERATE_NOW = new Set(['reserva', 'promo', 'sorteo']);
      const variants = en ? [
        { headline: 'Coming soon', subline: 'We are getting ready.', cta: 'Keep me posted', caption: 'Coming soon ✨\n\nWe are getting everything ready at {BIZ}.\n\nSign up and be the first to know 📩' },
        { headline: 'Almost there', subline: 'The final touches.', cta: 'Keep me posted', caption: 'Almost there ✨\n\nFinal touches at {BIZ} before opening day.\n\nSign up and be the first to know 📩' },
      ] : [
        { headline: 'Muy pronto', subline: 'Estamos llegando.', cta: 'Quiero enterarme', caption: 'Muy pronto ✨\n\nEstamos preparando todo para abrir en {BIZ}.\n\nEscribinos por DM y enterate antes que nadie 📩' },
        { headline: 'Ya casi estamos', subline: 'Últimos detalles.', cta: 'Quiero enterarme', caption: 'Ya casi estamos ✨\n\nÚltimos detalles en {BIZ} antes de abrir.\n\nEscribinos por DM y enterate antes que nadie 📩' },
      ];
      let vi = 0;
      topics = topics.map((t) => {
        if (!t || t._digest || !OPERATE_NOW.has(t.kind)) return t;
        const v = variants[vi++ % variants.length];
        return { ...t, kind: 'social', tag: en ? 'COMING SOON' : 'MUY PRONTO', headline: v.headline, subline: v.subline, cta: v.cta, caption: v.caption, _prelaunchRewrite: 1 };
      });
    }
  } catch (e) { /* el filtro nunca frena la prueba */ }
  // (LOTE VOZ-PROPIA-EN-LA-PRUEBA) La línea de voz (mismo helper que la
  // semana del cliente: personalizacion.lineaVoz) y los marcadores
  // viajan en el spec para la generación y el chat de la prueba; el
  // titular de una pieza lleva su frase (primer match, como applyGoal).
  // Sin marcadores, todo queda como hoy (rama honesta).
  let voiceMarkers = [];
  let voiceLine = '';
  try {
    voiceMarkers = (digest && Array.isArray(digest.voz_marcadores)) ? digest.voz_marcadores.map((m) => String(m || '').trim()).filter(Boolean).slice(0, 8) : [];
    voiceLine = personalizacion.lineaVoz(voiceMarkers, lang);
  } catch (e) { voiceMarkers = []; voiceLine = ''; }
  try { topics = applyVoiceToTopics(topics, voiceMarkers); } catch (e) { /* la voz nunca frena la prueba */ }
  // 🎨 (LOTE CREATIVIDAD-COMO-SISTEMA · v1002) PLAN DE SECUENCIA de
  // la semana de prueba: cada posición lleva su ROL de la rotación
  // estratégica (héroe → detrás → prueba social → lugar → oferta →
  // tip → comunidad, saltando los roles sin material honesto: una
  // oferta sin promo real del digest NO se inventa), su ESCENA
  // concreta para el brief de imagen y su ESTRELLA registrada. La
  // estrella que el cliente ve la sigue mandando el tema (su
  // digest_anchor, ya rotado por enforceTopicRotation); el plan la
  // registra y, si el tema no trae ancla y el rol es de producto,
  // aporta la que le toca por rotación. Solo la ventana principal
  // (topicOffset 0): las ventanas extra de grilla no son la semana.
  let creaDemo = [];
  if (topicOffset === 0) {
    try {
      const ctxD = creatividad.ctxDesdeDigest(digest);
      let starD = null;
      try { starD = digest ? clientDigest.effectiveStarOf(digest) : null; } catch (e) { starD = null; }
      if (starD && starD.evidence && starD.evidence.length) ctxD.tienePrueba = true;
      const planD = creatividad.planSecuencia(topics.length, ctxD);
      const estrellasD = creatividad.estrellasDeDigest(digest, starD && starD.item);
      creatividad.asignarEstrellas(planD.pasos, estrellasD);
      for (let i = 0; i < planD.pasos.length; i++) {
        const paso = planD.pasos[i];
        let rol = paso.rol;
        // Ajuste honesto al tema real: el rol 'oferta' solo queda si
        // el tema de esa posición ES promo; si no, la posición cae a
        // 'tip' (la secuencia no miente sobre la pieza que sale).
        if (rol === 'oferta' && (!topics[i] || topics[i].kind !== 'promo')) rol = 'tip';
        const esc = creatividad.escenarioPara(rol, `demo:${String(business || '')}:${i}`, i > 0 ? creaDemo[i - 1].escena_key : '');
        creaDemo.push({
          rol,
          estrella: (topics[i] && topics[i].digest_anchor) || paso.estrella || '',
          escena_key: esc.key,
          escena: esc.texto,
          ...(planD.saltados.length ? { roles_saltados: planD.saltados } : {}),
        });
      }
    } catch (e) { creaDemo = []; }
  }
  const specPosts = topics.map((t, i) => {
    let headline = t.headline;
    let subline = t.subline;
    if (tone === 'tu') {
      headline = captions.TU_HEADLINES[headline] || headline;
      subline = captions.toTu(subline);
    }
    // (v209) TITULARES ≤ 6 PALABRAS, DURO (regla de pieza de Valentino):
    // el catálogo cumple, pero NINGÚN titular sale del armado sin pasar
    // por el cap — recorte limpio por cláusula, nunca a mitad de idea.
    headline = captions.capHeadlineWords(headline, 6, lang);
    const st = styleObjs[i] || null;
    const isPoster = posterAt.has(i);
    // (v196) El slot de póster manda sobre el tratamiento del estilo: la
    // pieza es un póster de marca (fondo pleno + medallón), no una foto.
    const trFinal = isPoster
      ? { skeleton: 'poster', grade: 'neutral', crop: 'normal' }
      : (treatmentOverrides.get(i) || (st ? treatmentForStyle(st) : null));
    // (v231) subject_scale: el rango de ocupación del héroe de la
    // familia de arte de ESTE estilo (rangos medidos del estudio).
    // Viaja en el spec; el renderer lo verifica con analyze_photo y
    // ajusta el zoom si la foto no lo cumple.
    let subjectScale;
    try {
      const fam = demoAi.artFamilyFor(st);
      subjectScale = (demoAi.ART_DIRECTIONS[fam] || {}).subject_scale || undefined;
    } catch (e) { subjectScale = undefined; }
    return {
      photo: photos[i],
      // (LOTE PRIMER-POSTEO-MEJOR · idea 1) De dónde salió la foto:
      // 'real-product-brand' (producto + marca visible) | 'real-product'
      // (producto) | 'brand-poster' (póster de marca). Solo el slot 0 lo
      // tiene garantizado; el resto, cuando el loop lo registró.
      photo_source: photoSourceOf.get(i) || undefined,
      // (v230) Trazabilidad del gate foto↔PRODUCTO: el producto exacto
      // que el mapa identificó en la foto elegida (si vino del mapa).
      photo_product: photoProductOf.get(i) || undefined,
      style: st ? st.code : 'promo',
      style_name: st ? st.name : '',
      treatment: trFinal,
      // (v205) El lenguaje de diseño de la pieza, registrado en el
      // payload (design.posts[i].design_code) y exigible por tests.
      design_code: designLanguageOf(trFinal ? trFinal.skeleton : 'abajo'),
      subject_scale: subjectScale,
      poster: isPoster || undefined,
      kind: t.kind,
      // (LOTE ETAPA-INSTAGRAM) 'listing' = el Día 2 del arco de
      // lanzamiento: el render debe componer la card COMPLETA del
      // listing (marca + foto + precio + vendedor), nunca la foto
      // recortada como héroe. El render que lo honre es trabajo
      // siguiente; acá solo viaja la señal.
      visual: t.visual || undefined,
      // (v232) Intención de venta + ángulo declarados de la pieza.
      sales_intent: t.intent || 'autoridad',
      sales_angle: t.angle || 'directo',
      tema: t.tema || null,
      focus: focuses[i],
      pill: t.tag,
      bar,
      headline,
      subline,
      cta: t.cta,
      // (v907) Prompt de imagen del primer posteo wow: estrella por
      // nombre + ritual + negativos (lo que la marca no vende). Viaja en
      // el spec y lo consume la ruta de imagen; trialPostPrompt lo
      // muestra en el detalle.
      image_prompt: t.image_prompt || undefined,
      // (v1002) El plan creativo de la posición: rol de la secuencia,
      // estrella registrada y escena. La ruta IA de la prueba usa la
      // escena como sceneRole del brief; la importación a la cuenta
      // (importTrialWeek) lo estampa en posts.creatividad.
      creatividad: creaDemo[i] || undefined,
    };
  });
  // (LOTE L4) Estrella null: el primer posteo es un wow degradado
  // honesto — la marca viaja en specPosts[0] para que el gate, el
  // reintento correctivo y el servidor lo sepan ANTES de mostrar.
  // (Contrato del reintento: star_retry_hint 'confirm-from-photo' =
  // confirmar el ancla desde la foto real del producto;
  // 'rederive-from-photo' = derivar la estrella de la foto real. Si
  // el reintento no confirma ninguna estrella real, el degradado se
  // queda como está — nunca se rearma un wow sobre un tema genérico.)
  if (wowFirst && wowFirst.star_missing && specPosts[0]) {
    specPosts[0].star_missing = true;
    specPosts[0].star_retry_hint = wowFirst.star_retry_hint || 'rederive-from-photo';
  }
  // (LOTE PRIMER-POSTEO-MEJOR · ideas 1-3) El gate del primer posteo
  // viaja en el spec (design.posts[0]._gate) para observabilidad; `fast`
  // marca el camino rápido (<30 s): foto real usable, sin modelo.
  if (wowGateInfo && specPosts[0]) {
    const g = wowGateInfo.winner === 'b' ? wowGateInfo.gateB : wowGateInfo.gateA;
    if (g) {
      // El gate del ganador + el del perdedor (para ver por qué perdió).
      const loserGate = wowGateInfo.winner === 'b' ? wowGateInfo.gateA : wowGateInfo.gateB;
      specPosts[0]._gate = { pass: g.pass, score: g.score, failures: g.failures, correction: g.correction, winner: wowGateInfo.winner, loser: loserGate || null };
    }
    specPosts[0].fast = (photoSourceOf.get(0) === 'real-product-brand' || photoSourceOf.get(0) === 'real-product' || photoSourceOf.get(0) === 'real-insignia');
  }
  // (v209) DOSIFICACIÓN DE TEXTO: exactamente 2 piezas de la semana
  // llevan titular+CTA quemados sobre la imagen; las demás salen con la
  // foto limpia y su idea+CTA viven en el caption (que cierra con el
  // CTA: ver generateDemo y el stream de /prueba). El modo queda
  // registrado en el payload (design.posts[i].text_mode) y el renderer
  // lo cumple vía paraRender + la vía limpia de render_v2.
  // (DRAFT-ONBOARDING · 4/11) La ronda de texto del draft manda la
  // cantidad (limpia 0 / equilibrada 2 / titulares 3); sin draft, 2.
  // (LOTE ESTILO-ONBOARDING · v855 · 9/11) El estilo elegido tocando una
  // imagen manda sobre la ronda de texto: limpia → 0 piezas con texto
  // (foto limpia), banda → titular en todas las piezas imagen,
  // editorial → no toca la dosificación (queda la del draft, 2 por
  // defecto). El estilo se elige DESPUÉS del draft, así que es la
  // última palabra sobre el look de la semana. Sin estilo válido, la
  // semana es exactamente la de hoy.
  const estiloOK = parseEstiloVisual(estiloVisual);
  if (estiloOK) specPosts.forEach((sp) => { sp.estilo_visual = estiloOK; });
  // (LOTE TEXTO-SEGÚN-EL-FEED · pieza 2) LA SEÑAL DEL FEED GOBIERNA
  // LA DOSIFICACIÓN: la costumbre de la marca manda sobre el gusto
  // del visitante. Con feed limpio, las 5 piezas salen 'clean'
  // (incluidos el slot 0 y los forzados de póster/wow/campeona, que
  // quedan subordinados abajo: ese text_mode viaja al rescate de
  // fondo, así que si el titular sobrevive acá reaparece ahí). Con
  // con-texto, la frecuencia copia el ratio del feed. Con mixto,
  // copia el ratio acotado a 1..3. Sin señal, la cadena actual
  // (estilo del visitante → draft → default 2) manda como hoy.
  const tfSpec = (digest && digest.texto_feed && typeof digest.texto_feed === 'object') ? digest.texto_feed : null;
  const tfModo = tfSpec && (tfSpec.modo === 'limpio' || tfSpec.modo === 'con-texto' || tfSpec.modo === 'mixto') ? tfSpec.modo : null;
  // (LOTE ETIQUETA-Y-TEXTO · pieza C2) SIN SEÑAL, EL WOW DE LA
  // PRUEBA SALE LIMPIO: si el digest no trae una señal de texto
  // utilizable (ausente, o con el modo honesto 'sin-senal'), el slot
  // 0 no recibe titular superpuesto por la cadena por defecto — la
  // marca sin costumbre conocida no recibe el vestido tipográfico
  // de la casa sobre su mejor foto: sale la foto limpia con su
  // caption, que nunca es un papelón (corrida Blind Barber: la
  // señal llegó null y v1022 se apagó en silencio). Es SOLO el wow
  // y SOLO la prueba: el resto de la semana sigue la dosificación
  // de siempre y fuera de la prueba nada cambia.
  const sinSenalTextoFeed = !!(trialNoStock && tfModo === null);
  let draftTextN;
  if (tfModo === 'limpio') draftTextN = 0;
  else if (tfModo === 'con-texto') draftTextN = Math.round((typeof tfSpec.ratio === 'number' ? tfSpec.ratio : 0.5) * specPosts.length);
  else if (tfModo === 'mixto') draftTextN = Math.min(3, Math.max(1, Math.round((typeof tfSpec.ratio === 'number' ? tfSpec.ratio : 0.3) * specPosts.length)));
  else draftTextN = estiloOK === 'limpia' ? 0 : estiloOK === 'banda' ? specPosts.length : draftMod.draftTextCount(draft);
  const textModes = captions.assignTextModes(topics, Math.min(2, Math.max(0, specPosts.length - 1)), draftTextN);
  // El póster es una pieza tipográfica: sin texto no existe. Si quedó
  // limpio, entra en las 2 y sale la pieza con texto de menor prioridad.
  // (LOTE TEXTO-SEGÚN-EL-FEED) Con feed limpio el forzado NO corre:
  // el póster con texto sobre un feed limpio es exactamente la falla
  // que esta regla cierra (la pieza ganadora de póster la resuelve
  // la cadena de rescate, no un titular).
  if (tfModo !== 'limpio') for (const pi of posterAt) {
    if (textModes[pi] !== 'text') {
      textModes[pi] = 'text';
      let worst = -1; let worstRank = -1;
      textModes.forEach((m, j) => {
        if (m === 'text' && j !== pi && !posterAt.has(j)) {
          const r = captions.TEXT_KIND_RANK[topics[j] && topics[j].kind] != null ? captions.TEXT_KIND_RANK[topics[j].kind] : 5;
          if (r >= worstRank) { worstRank = r; worst = j; }
        }
      });
      if (worst >= 0 && textModes.filter((m) => m === 'text').length > draftTextN) textModes[worst] = 'clean';
    }
  }
  // (v907) El wow del día 1 SE VE: si no es póster (el póster ya tiene
  // texto) y no quedó con texto, entra en la dosificación y sale la
  // pieza con texto de menor prioridad — el total sigue siendo el mismo
  // (la dosificación no crece). Con estilo 'limpia' (0 textos) no se
  // fuerza: la elección del visitante manda.
  if (wowFirst && specPosts[0] && !specPosts[0].poster && draftTextN > 0 && textModes[0] !== 'text' && !sinSenalTextoFeed) {
    textModes[0] = 'text';
    let worstWow = -1; let worstWowRank = -1;
    textModes.forEach((m, j) => {
      if (m === 'text' && j !== 0 && !posterAt.has(j)) {
        const r = captions.TEXT_KIND_RANK[topics[j] && topics[j].kind] != null ? captions.TEXT_KIND_RANK[topics[j].kind] : 5;
        if (r >= worstWowRank) { worstWowRank = r; worstWow = j; }
      }
    });
    if (worstWow >= 0 && textModes.filter((m) => m === 'text').length > draftTextN) textModes[worstWow] = 'clean';
  }
  specPosts.forEach((sp, i) => { sp.text_mode = textModes[i] || 'text'; });
  // (DRAFT-ONBOARDING · 4/11) La campeona de texto marca la pieza
  // principal: titulares → con texto, limpia → limpia. Nunca sobre un
  // póster (tipográfico por naturaleza) ni sobre el slot del video.
  try {
    // (v855) Con estilo elegido, la campeona de texto no marca la pieza
    // principal: el estilo es la última palabra sobre el look.
    const champText = estiloOK ? null : draftMod.draftChampionText(draft);
    const vIdx0 = Math.min(2, Math.max(0, specPosts.length - 1));
    // (LOTE TEXTO-SEGÚN-EL-FEED) Con feed limpio la campeona queda
    // subordinada a la señal: no puede imponer texto al slot 0.
    if (champText && tfModo !== 'limpio' && specPosts[0] && !specPosts[0].poster && vIdx0 !== 0) specPosts[0].text_mode = champText;
  } catch (e) { /* el draft nunca frena la prueba */ }
  // (LOTE ETIQUETA-Y-TEXTO · pieza C2) El default fail-closed se
  // aplica AL FINAL de la dosificación: ni la asignación ni la
  // campeona pueden dejar texto en el wow de una prueba sin señal.
  // El motivo queda registrado EN la pieza (texto_sin_senal).
  if (sinSenalTextoFeed && specPosts[0] && !specPosts[0].poster) {
    specPosts[0].text_mode = 'clean';
    specPosts[0].texto_sin_senal = true;
  }
  // (2026-10-18) PILA DE TEXTO ACOTADA (amendment, misma vara que
  // clientes): en las piezas CON texto, el máximo es titular (≤6) + UN
  // solo elemento extra — la bajada (≤8 palabras) o la pastilla, nunca
  // los dos juntos. El catálogo trae tag Y bajada en los 162 temas, así
  // que hoy TODOS los sistemas apilan titular + bajada + pastilla. Gana
  // la bajada (vende más que la etiqueta): si la pieza tiene bajada, la
  // pastilla sale; la bajada se capa a 8 palabras por cláusula. Se aplica
  // en el spec, antes de cualquier renderer, así que alcanza a todos los
  // esqueletos que dibujan pill (claro, abajo, dúo, póster, workspace y
  // el resto de demo_render.py) y a la ruta IA de /prueba, que consume
  // este mismo spec. Las limpias no cambian: paraRender ya las desnuda.
  specPosts.forEach((sp) => {
    if (sp.text_mode !== 'text') return;
    if (sp.subline) sp.subline = captions.capHeadlineWords(sp.subline, 8, lang);
    if (sp.subline && sp.pill) sp.pill = '';
  });
  // (LOTE ETIQUETA-Y-TEXTO · pieza A) LA PILL SALE DE LA PRUEBA
  // ENTERA: la familia de tags del catálogo (NEW/NUEVO, TIP,
  // GIVEAWAY/SORTEO, DEAL, COMBO, 2X1, COMING SOON…) es cromo de
  // listado — una píldora de esquina genérica, igual para todos los
  // negocios, con el borde en el color de la casa — y NO es diseño
  // de la marca: el renderer la dibujó sobre la foto real limpia de
  // Blind Barber y Valentino la leyó como la etiqueta de la tienda
  // («arriba de la imagen dice "new". un papelon eso»). Ninguna
  // pieza de la prueba la dibuja, sobre foto real o generada; fuera
  // de la prueba la pill sigue como siempre. Se apaga en el SPEC:
  // el JSON que viaja al renderer ya sale sin pill.
  if (trialNoStock) specPosts.forEach((sp) => { if (sp) sp.pill = ''; });
  // (v231) CANDADO DE NÚMEROS DE PROMO (adopción Predis + regla de
  // verdad): en la prueba, una pieza promo cuyo titular/bajada/caption
  // trae un número (precio, %, NxM) que NO está en el digest del
  // negocio sale SIN ese número — inventarlo es humo. Los temas del
  // digest pasan siempre (sus números SON los del digest, incluida la
  // promo con precio que deriveTopics sube al titular). Sin digest no
  // hay verdad que contrastar: la vidriera genérica no se toca.
  if (digest) {
    const stripNums = (s) => String(s || '')
      .replace(/\$\s?\d[\d.,]*/g, '')
      .replace(/\b\d+(?:[.,]\d+)?\s?%/g, '')
      .replace(/\b\d+\s?x\s?\d+\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,;:!?)])/g, '$1')
      .trim();
    specPosts.forEach((sp, i) => {
      if (!sp || sp.kind !== 'promo') return;
      const t = topics[i] || {};
      const g = clientDigest.promoNumberGuard(
        { kind: 'promo', headline: `${sp.headline || ''} ${sp.subline || ''}`, subline: String(t.caption || '') }, digest);
      if (g.ok) return;
      const promoTitle = ((digest.promos || [])[0] || {}).titulo || '';
      sp.headline = stripNums(sp.headline)
        || captions.capHeadlineWords(String(promoTitle || ''), 6)
        || 'Promo de la semana';
      if (sp.subline) sp.subline = stripNums(sp.subline);
      if (t.caption) t.caption = stripNums(t.caption);
    });
  }
  // (M3 FICHA-OFERTA · PUERTA EN LA GENERACIÓN) Defensa en profundidad
  // sobre el candado de números: cualquier pieza promo que llegue al
  // spec sin una oferta con fecha vigente en el fundamento se reescribe
  // como novedad (sin reclamo de promo, sin números, sin urgencia). La
  // derivación de temas ya la frena (deriveTopics); esto cubre los temas
  // de relleno/catálogo que también nacen promo. Sin ficha en el digest,
  // el gate no actúa (legacy).
  if (digest && digest.offerSheet) {
    specPosts.forEach((sp, i) => {
      if (!sp || sp.kind !== 'promo') return;
      const r = studyOffer.sanitizePromoPost(sp, topics[i], digest, new Date());
      specPosts[i] = r.post;
      if (r.topic) topics[i] = r.topic;
    });
  }
  // (v197) La foto de perfil aparece como máximo en 2 piezas y con
  // tratamientos DISTINTOS entre sí: el medallón protagonista del
  // póster (si lo hay) y una marca suave grande sobre UNA pieza con
  // foto. Jamás el mismo medallón centrado repetido; si no hay póster
  // o no hay foto de perfil, la identidad la cargan paleta+temas.
  if (posterMode && profilePicPath && posterAt.size) {
    const wi = specPosts.findIndex((p, i) => !posterAt.has(i)
      && typeof p.photo === 'string'
      && (!p.treatment || p.treatment.skeleton !== 'duo'));
    if (wi >= 0) {
      specPosts[wi].pic_mark = 'watermark';
      specPosts[wi].pic_path = profilePicPath;
    }
  }
  // (LOTE ESTILO-PROPIO · 7/11) Cliente sin video: el reel de muestra
  // sale como muestra en estilo neutro — etiquetado, no inventado. La
  // marca viaja en el spec (y en el posteo generado) para que el front
  // la presente como muestra; el estilo de esa pieza ya lo puso
  // pickDemoStyles (la firma propia, no un estilo de video inventado).
  if (firmaSinVideo && specPosts.length) {
    const vIdx = Math.min(2, Math.max(0, specPosts.length - 1));
    if (specPosts[vIdx]) specPosts[vIdx].muestra_neutra = true;
  }
  // (LOTE CORRECTIVO-5 · FORMATO DE LA MARCA) El formato sigue a la
  // marca (digest.formatos, calculado de su feed ya leído): si el
  // dominante es CARRUSEL, las piezas con foto real propia (web o la
  // subida por el dueño — nunca stock, nunca el póster) se arman en
  // carrusel: la pieza diseñada es la portada y las láminas extra son
  // fotos reales del negocio del pool web que no son portada de otra
  // pieza (reparto en ronda, tope 3 extra por pieza). Sin material
  // (portada no real, o ninguna lámina extra), la pieza cae a foto y el
  // fallback queda REGISTRADO en la pieza (formato_fallback) y en el
  // resumen del spec (spec.formato) — jamás un «carrusel» de una sola
  // foto ni un formato fingido. Dominante reel/foto/sin dato: las
  // piezas quedan como siempre (el video del demo ya es el camino de
  // video; la foto es el histórico) y solo viaja el registro.
  // (LOTE B · FORMATO SIN SILENCIO) El diagnóstico estructurado del
  // formato (formato_diag): el resumen spec.formato de C5 cuenta, pero
  // el detalle de cada fallback (pieza + motivo) vivía solo embebido en
  // las piezas, y el caso «digest sin formatos» no dejaba registro
  // alguno. formato_diag se construye SIEMPRE (también sin dominante):
  // dominante, posteos del feed leídos, tamaño del pool, candidatos,
  // carruseles marcados, fallbacks por motivo con su detalle por pieza
  // y (lo completa el armado/la ruta) las promociones fallidas. No
  // cambia ninguna decisión de formato: solo observa y registra.
  let formatoDomB = null;
  let formatoCandidatosB = 0;
  const formatoFallbackMotivosB = {};
  const formatoFallbackDetalleB = [];
  const regFormatoFallbackB = (i, motivo) => {
    formatoFallbackMotivosB[motivo] = (formatoFallbackMotivosB[motivo] || 0) + 1;
    formatoFallbackDetalleB.push({ idx: i, motivo });
  };
  let formatoSpec = null;
  try {
    const domF = (digest && clientDigest.formatoDominanteDe) ? clientDigest.formatoDominanteDe(digest) : null;
    formatoDomB = domF;
    if (domF) {
      formatoSpec = { dominante: domF, carrusel: 0, fallback: 0 };
      if (domF === 'carrusel') {
        const webPaths = new Set(webPool.map((w) => w.path).filter(Boolean));
        const heroPaths = new Set(specPosts.map((p) => (p && typeof p.photo === 'string') ? p.photo : null).filter(Boolean));
        const extraPool = webPool.map((w) => w.path).filter((pth) => pth && !heroPaths.has(pth));
        const candidatos = [];
        specPosts.forEach((sp, i) => {
          if (!sp || posterAt.has(i)) return;
          const heroReal = (typeof sp.photo === 'string' && webPaths.has(sp.photo))
            || (sp.photo && typeof sp.photo === 'object' && sp.photo.userPhoto && photoPath);
          if (heroReal) candidatos.push(i);
          else { sp.formato_fallback = { pedido: 'carrusel', aplicado: 'foto', motivo: 'sin-foto-real' }; formatoSpec.fallback++; regFormatoFallbackB(i, 'sin-foto-real'); }
        });
        formatoCandidatosB = candidatos.length;
        const extrasPorPieza = new Map(candidatos.map((i) => [i, []]));
        let ronda = 0;
        for (const pth of extraPool) {
          if (!candidatos.length) break;
          const i = candidatos[ronda % candidatos.length];
          const arr = extrasPorPieza.get(i);
          if (arr.length < 3) arr.push(pth);
          ronda++;
        }
        for (const i of candidatos) {
          const extras = extrasPorPieza.get(i) || [];
          if (extras.length >= 1) {
            specPosts[i].formato = 'carrusel';
            specPosts[i].slides = extras;
            formatoSpec.carrusel++;
          } else {
            specPosts[i].formato_fallback = { pedido: 'carrusel', aplicado: 'foto', motivo: 'sin-material' };
            formatoSpec.fallback++;
            regFormatoFallbackB(i, 'sin-material');
          }
        }
      }
    }
  } catch (e) { formatoSpec = null; /* el formato jamás frena la prueba */ }
  // (LOTE B) El resumen estructurado viaja como salida del spec (no
  // solo embebido en las piezas): es la materia prima del log
  // [formato-marca] y de out.formato_diag de las rutas de la prueba.
  const formatoDiagB = {
    dominante: formatoDomB,
    feed_posts: (digest && digest.formatos && Number.isFinite(digest.formatos.total)) ? digest.formatos.total : 0,
    // (LOTE FORMATO-VENTANA · L4 del diagnóstico de la corrida #6) El
    // cálculo de formatos del digest viaja EN el payload: dominante,
    // conteos, total de la ventana reciente, total_feed y ventana.
    // digest sin formatos (trialData no llegó) → null, registrado
    // como ausencia y no como cero: es el dato que a la corrida #6 le
    // faltó para distinguir «dominante foto» de «sin dato».
    formatos: (digest && digest.formatos && typeof digest.formatos === 'object')
      ? { ...digest.formatos, conteos: (digest.formatos.conteos && typeof digest.formatos.conteos === 'object') ? { ...digest.formatos.conteos } : digest.formatos.conteos }
      : null,
    pool: webPool.length,
    candidatos: formatoCandidatosB,
    carruseles: formatoSpec ? formatoSpec.carrusel : 0,
    fallback: formatoFallbackMotivosB,
    fallbacks: formatoFallbackDetalleB,
    promocion_fallida: 0,
  };
  // (LOTE FOTOS-ELEGIBILIDAD · L2b) EL RESULTADO DEL GATE VIAJA EN EL
  // SPEC: qué fotos del sitio entraron al pool, qué veredicto tuvo cada
  // una (el producto que el mapa vio en ella / el veredicto de
  // presencia), por qué vía quedó elegible y en qué pieza se usó. Sin
  // este registro, una semana de pósteres era indistinguible de una
  // semana sin fotos — el diagnóstico de la corrida Veja #6 (§2) tuvo
  // que reconstruir a mano lo que el payload no decía. SOLO REGISTRA:
  // no cambia ninguna decisión del spec (la puerta sigue fail-closed).
  let fotoGate = null;
  try {
    const usadasPorPath = new Map();
    (Array.isArray(photos) ? photos : []).forEach((p, i) => {
      if (typeof p !== 'string') return;
      if (!usadasPorPath.has(p)) usadasPorPath.set(p, []);
      usadasPorPath.get(p).push(i);
    });
    const poolPorUrl = new Map();
    for (const w of webPool) if (w && w.url && !poolPorUrl.has(w.url)) poolPorUrl.set(w.url, w);
    const fotosGate = [];
    const vistasGate = new Set();
    for (const raw of (Array.isArray(extraPhotos) ? extraPhotos : [])) {
      if (!raw || typeof raw.path !== 'string') continue;
      const claveGate = raw.url || raw.path;
      if (vistasGate.has(claveGate)) continue;
      vistasGate.add(claveGate);
      const wPool = raw.url ? (poolPorUrl.get(raw.url) || null) : null;
      const productoGate = wPool ? (wPool.producto || null) : (raw.url ? clientDigest.photoProductFor(digest, raw.url) : null);
      const marcaVisibleGate = wPool ? !!wPool.marca_visible : (raw.url ? clientDigest.photoBrandVisible(digest, raw.url) : false);
      const mvGate = wPool && typeof wPool.marca_verdict === 'boolean' ? wPool.marca_verdict : (raw.url ? clientDigest.brandPresenceOf(digest, raw.url) : null);
      // (LOTE LOGO-PRUEBA-REARME · punto 4) El registro distingue el
      // LOGO del texto: logo_visible=true solo si la marca gráfica
      // está en la escena; una foto con marca_visible por texto de
      // etiqueta queda registrada como lo que es (logo_visible=false).
      const lvGate = wPool && typeof wPool.logo_verdict === 'boolean' ? wPool.logo_verdict : (raw.url ? clientDigest.brandLogoOf(digest, raw.url) : null);
      // (LOTE ETIQUETA-Y-TEXTO · pieza B) El veredicto de CROMO de
      // cada foto queda registrado igual que los de presencia y
      // logo: el conserje y las diagnosis ven qué foto era el
      // banner de la tienda y con qué texto, sin reconstruir a mano.
      const cvGate = wPool && typeof wPool.cromo_verdict === 'boolean' ? wPool.cromo_verdict : (raw.url ? clientDigest.brandCromoOf(digest, raw.url) : null);
      const ctGate = cvGate === true ? (wPool && wPool.cromo_texto ? wPool.cromo_texto : (raw.url ? clientDigest.brandCromoTextoOf(digest, raw.url) : null)) : null;
      fotosGate.push({
        url: raw.url || null,
        temas: Array.isArray(raw.temas) ? raw.temas.slice(0, 8) : [],
        admitida: !!wPool,
        producto: productoGate || null,
        marca_visible: marcaVisibleGate,
        marca_verdict: typeof mvGate === 'boolean' ? mvGate : null,
        logo_visible: typeof lvGate === 'boolean' ? lvGate : null,
        cromo_tienda: typeof cvGate === 'boolean' ? cvGate : null,
        cromo_texto: ctGate || null,
        via: productoGate ? 'producto' : (mvGate === true || marcaVisibleGate) ? 'marca' : 'ninguna',
        piezas: (usadasPorPath.get(raw.path) || []).slice(),
      });
    }
    fotoGate = {
      // (LOTE FUNDAMENTO-QUE-DUDA) Variedad dura: cuántas piezas
      // repetían foto/producto y cómo se resolvió (null = sin
      // repeticiones detectadas en el spec).
      variedad: variedadReg,
      fotos: fotosGate,
      piezas: specPosts.map((sp, i) => ({
        i,
        origen: photoSourceOf.get(i) || null,
        producto: photoProductOf.get(i) || null,
        poster: posterAt.has(i),
      })),
      resumen: {
        sitio: fotosGate.length,
        admitidas: fotosGate.filter((f) => f.admitida).length,
        con_producto: fotosGate.filter((f) => !!f.producto).length,
        con_marca: fotosGate.filter((f) => f.via === 'marca' || f.marca_visible).length,
        con_logo: fotosGate.filter((f) => f.logo_visible === true).length,
        con_cromo: fotosGate.filter((f) => f.cromo_tienda === true).length,
        solo_texto: fotosGate.filter((f) => f.logo_visible === false && (f.marca_verdict === true || f.marca_visible)).length,
        piezas_con_foto_web: fotosGate.reduce((a, f) => a + f.piezas.length, 0),
        piezas_poster: specPosts.filter((sp, i) => posterAt.has(i)).length,
      },
    };
  } catch (e) { fotoGate = null; /* el registro jamás frena el spec */ }
  // (LOTE PRIMER-POSTEO-PERFECTO · pieza 6) EL REGISTRO DEL GATE DE
  // MOSTRAR DEL SLOT 0 (etapa spec): la ruta lo completa con el
  // resultado de la cadena de rescate (foto final, sello del logo y su
  // QA, veredicto final). Solo la semana de prueba es esta superficie.
  let primerPosteo = null;
  if (trialNoStock && specPosts[0]) {
    try {
      const t0 = topics[0] || {};
      const effPP = digest ? clientDigest.effectiveStarOf(digest) : null;
      const modoPP = t0._insignia ? 'insignia' : 'nombre';
      const esperadoPP = t0._insignia ? (t0.digest_anchor || null) : (effPP ? effPP.item : (t0._star ? (t0.digest_anchor || null) : null));
      const ganadorPP = wowGateInfo ? (wowGateInfo.winner === 'b' ? wowGateInfo.b : wowGateInfo.a) : null;
      const w0pp = (typeof photos[0] === 'string') ? webPool.find((w) => w && w.path === photos[0]) : null;
      primerPosteo = primerPosteoGate({
        star: esperadoPP,
        starSource: t0._insignia ? ('insignia:' + (t0._insignia_fuente || '')) : (t0._star_source || (effPP && effPP.source) || null),
        starRechazada: t0._star_rechazada || null,
        modo: modoPP,
        temaOriginal: ppTemaOriginal,
        temaFinal: t0.digest_anchor || t0.headline || null,
        retematizado: !!(ppTemaOriginal && esperadoPP && ppTemaOriginal !== esperadoPP),
        headline: specPosts[0].headline || '',
        textMode: specPosts[0].text_mode || 'text',
        pill: specPosts[0].pill || '',
        textoFeed: (digest && digest.texto_feed) || null,
        caption: t0.caption || '',
        lang,
        photoSource: photoSourceOf.get(0) || null,
        brandVisible: ganadorPP ? !!ganadorPP.brand_visible : (w0pp ? !!(w0pp.marca_visible || w0pp.marca_verdict === true) : false),
        dominante: formatoDomB,
        formatoSlot0: specPosts[0].formato === 'carrusel' ? 'carrusel' : 'foto',
        starMissing: !!t0.star_missing,
        titularReparado: ppTitularReparado,
        category: cat, subcat,
        digest,
        // (LOTE TARTINE-FRENOS · P7) El archivo del logo real, según
        // el fundamento: con digest, logo_file vacío = no hay archivo
        // (la descarga de la foto de perfil/logo corre ANTES del spec
        // en ambas rutas) y la cadena generada frena en el gate.
        logoFileExists: digest ? !!digest.logo_file : undefined,
      });
      if (ppPrecioCortado.length) primerPosteo.texto.precio_cortado = ppPrecioCortado;
    } catch (e) { primerPosteo = null; /* el registro jamás frena el spec */ }
  }
  const stylesN = specPosts.map((p) => p.style);
  // (LOTE PRUEBA-SIN-VIDEO-CARO + PRIMER-POSTEO-IMAGEN · REGLA 2) El
  // registro de apertura de la semana de prueba: ¿el feed es casi todo
  // video? ¿hay video real del producto? El video del demo (tour local)
  // vive en su slot interior (videoIdx posicional, jamás 0 con 2+
  // piezas) y la excepción de apertura — que exigiría un video REAL —
  // no tiene activo en la prueba (realVideo siempre false acá): el
  // enforcement de «la primera pieza entregada es imagen» vive en la
  // importación (server.js importTrialWeek), que consume este mismo
  // predicado sobre el digest del payload.
  let videoAperturaB = null;
  let videoIdxB = Math.min(2, Math.max(0, specPosts.length - 1));
  if (trialNoStock) {
    try {
      const fmtsB = (digest && digest.formatos && typeof digest.formatos === 'object') ? digest.formatos : null;
      videoAperturaB = trialVideoAperturaInfo({
        dominante: formatoDomB,
        conteos: fmtsB ? fmtsB.conteos : null,
        total: fmtsB ? fmtsB.total : 0,
        realVideo: false,
      });
    } catch (e) { videoAperturaB = null; /* el registro jamás frena la prueba */ }
  }
  return { specPosts, estilo_visual: estiloOK || null, styles: stylesN, photos, videoIdx: videoIdxB, count: specPosts.length, goalLine, topics, subcat, feedRegister: feedRegister || null, voiceLine, voiceMarkers, formato: formatoSpec, foto_gate: fotoGate, formato_diag: formatoDiagB, primer_posteo: primerPosteo, texto_feed: tfSpec || null, texto_feed_motivo: tfSpec ? null : (trialNoStock ? 'sin-senal-en-digest' : null), video_apertura: videoAperturaB, draft_aplicado: (draft && Array.isArray(draft.rondas) && draft.rondas.length === 4) ? { dims: (draft.dims || []).slice(), rondas: (draft.rondas || []).map((r) => ({ dim: r.dim, elegida: r.elegida })), campeona: draft.campeona || null } : null };
}

// Renderiza un spec (lista de posteos) a PNGs con los colores dados.
// Devuelve los buffers en el mismo orden. No toca textos: solo diseño.
// La etiqueta de estilo (nombre interno del catálogo, ej "Depilación láser")
// NO se dibuja en la imagen del cliente: es jerga interna (pedido 2026-10-17).
const sinEtiqueta = (posts) => posts.map((p) => ({ ...p, label: '', style_name: '' }));
// (v209) Proyección de RENDER de la dosificación: las piezas 'clean' le
// llegan al renderer SIN titular, sublínea, CTA ni pill — la foto sale
// limpia de verdad (el renderer además tiene su vía limpia en
// render_v2). El spec guardado conserva los textos (payload/captions).
const paraRender = (posts) => posts.map((p) => (p && p.text_mode === 'clean'
  ? { ...p, label: '', style_name: '', headline: '', subline: '', cta: '', pill: '' }
  : { ...p, label: '', style_name: '' }));
async function renderSpecPngs(specPosts, colors) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-spec-'));
  try {
    const specPath = path.join(runDir, 'spec.json');
    fs.writeFileSync(specPath, JSON.stringify({ fonts_dir: FONTS_DIR, colors: demoColors(colors.accent, colors.btn, colors.register), posts: paraRender(specPosts) }));
    await runDemoRender([DEMO_SCRIPT, specPath, runDir]);
    return { bufs: specPosts.map((_, i) => fs.readFileSync(path.join(runDir, `post-${i}.jpg`))), runDir };
  } catch (e) {
    try { fs.rmSync(runDir, { recursive: true, force: true }); } catch (_) {}
    throw e;
  }
}

/* (LOTE TARTINE-FRENOS · P6 — corrida Tartine, 13/11) EL TOUR SIN
 * PLACAS: el video de la semana recorría TODOS los diseños del runDir,
 * incluidos los diseños-póster internos de las piezas sin foto — el
 * video 672 cerró con la placa del logo a pantalla completa. Las
 * escenas del tour ahora excluyen todo diseño póster; y si el diseño
 * de la PROPIA pieza de video es una placa, no hay video (null): la
 * pieza sale como imagen o en armado, nunca como video-placa.
 * `finales` (opcional) es el array de posteos ya ensamblados: una
 * pieza en armado es placa segura; una pieza que la IA reemplazó ya
 * no lo es (su JPG es la escena generada, aunque el spec conserve el
 * photo_source del póster). */
function esDisenoPoster(specPost, finalPost) {
  if (finalPost) {
    if (finalPost.armando) return true;
    if (finalPost.ai) return false;
  }
  if (!specPost) return true;
  if (specPost.photo_source === 'brand-poster') return true;
  if (specPost.treatment && specPost.treatment.skeleton === 'poster' && specPost.photo_source !== 'ai-generated') return true;
  return false;
}
function tourScenesFor(specPosts, designPaths, videoIdx, finales) {
  const paths0 = Array.isArray(designPaths) ? designPaths : [];
  if (!paths0.length) return null;
  const vi = Math.min(Math.max(videoIdx == null ? 0 : videoIdx, 0), paths0.length - 1);
  if (esDisenoPoster(specPosts && specPosts[vi], finales && finales[vi])) return null;
  const paths = [];
  for (let k = 0; k < paths0.length; k++) {
    const i = (vi + k) % paths0.length;
    if (esDisenoPoster(specPosts && specPosts[i], finales && finales[i])) continue;
    if (paths0[i]) paths.push(paths0[i]);
  }
  if (!paths.length) return null;
  return { paths, idx: 0 };
}

async function renderVideoB64(imagePaths, runDir, idx) {
  // Política de degradación rápida (fix 2026-10-18): UN intento principal
  // (tour si hay 2+ diseños) y, si falla, UN solo intento barato con el Ken
  // Burns del diseño del propio posteo video. Nada de reintentar el tour:
  // sus fallos reales son deterministas (memoria del contenedor: el grafo
  // del tour sostiene las 5 entradas a la vez y ffmpeg muere por
  // allocation; binario ausente) y la política vieja — 4 intentos del tour
  // con esperas 1,5/3/6 s + fallback — quemaba 10+ s extra y moría igual.
  // El clásico usa una sola entrada y una fracción de la memoria: es la
  // degradación que sí puede pasar cuando el tour no. Peor caso acotado:
  // timeout del tour (60 s) + timeout del clásico (45 s); un fallo de video
  // nunca bloquea la entrega de la semana (el llamador cae a celda imagen).
  try {
    return (await renderDemoVideo(imagePaths, runDir, idx)).toString('base64');
  } catch (e) {
    console.error('[posta] Video falló (intento principal):', e.message);
  }
  const paths = (Array.isArray(imagePaths) ? imagePaths : [imagePaths]).filter(Boolean);
  if (paths.length >= 2) {
    const vi = Math.min(Math.max(idx == null ? 2 : idx, 0), paths.length - 1);
    try { return (await renderDemoVideo(paths[vi], runDir, idx)).toString('base64'); }
    catch (e) { console.error('[posta] Video degradado (Ken Burns) también falló:', e.message); }
  }
  console.error('[posta] ⚠️ VIDEO FALLÓ — la semana sale sin reel');
  return null;
}

// Resuelve las fotos del spec a rutas reales. {userPhoto:true} se restaura
// desde el dataUrl (la subida original se borra tras generar).
function resolveSpecPhotos(specPosts, userPhotoDataUrl) {
  const cleanups = [];
  const resolved = specPosts.map((p) => {
    const ph = p.photo;
    if (ph && typeof ph === 'object' && ph.userPhoto) {
      const m = /^data:(image\/(png|jpeg|webp));base64,([\s\S]+)$/.exec(String(userPhotoDataUrl || ''));
      if (!m) throw new Error('No encontramos tu foto original');
      const tmp = path.join(os.tmpdir(), `posta-reup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
      fs.writeFileSync(tmp, Buffer.from(m[3], 'base64'));
      cleanups.push(tmp);
      return { ...p, photo: tmp };
    }
    // data URL persistida en el spec (foto subida en un rediseño anterior)
    if (typeof ph === 'string' && ph.startsWith('data:image/')) {
      const m = /^data:(image\/(png|jpeg|webp));base64,([\s\S]+)$/.exec(ph);
      if (m) {
        const tmp = path.join(os.tmpdir(), `posta-redata-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
        fs.writeFileSync(tmp, Buffer.from(m[3], 'base64'));
        cleanups.push(tmp);
        return { ...p, photo: tmp };
      }
    }
    return p;
  });
  return { resolved, cleanups };
}

/* 🧠 (v232) Cierre de caption de la PRUEBA según la intención de
 * venta del topic: si el topic declara intención (los derivados del
 * digest la traen; el relleno quedó capado a autoridad), manda la
 * intención; si no, el cierre por kind de siempre. */
function closeTrialCaption(caption, topic, tone, lang) {
  const t = topic || {};
  if (t.intent) return captions.ensureCaptionCloseForIntent(caption, t.intent, tone, lang);
  return captions.ensureCaptionCtaClose(caption, t.kind, tone, lang);
}

// (M3 FICHA-OFERTA) Términos de la oferta en el caption final: el gate
// de captions puede reescribir el caption del tema y perder la fecha de
// fin — la línea de vigencia se repone DESPUÉS del gate, con la fecha
// del fundamento. Solo en piezas promo con oferta vigente (topic con
// offer_ends_at); si el caption ya trae la fecha, no se duplica. La
// línea es una cadena fija con la fecha (no copy generado), así que no
// necesita volver a pasar por el gate.
function appendOfferTerms(caption, topic, lang) {
  try {
    const ends = topic && topic.offer_ends_at;
    if (!ends || !topic || topic.kind !== 'promo') return caption;
    const parts = String(ends).split('-').map(Number);
    const y = parts[0], m = parts[1], d = parts[2];
    if (!y || !m || !d) return caption;
    const en = lang === 'en';
    const txt = en
      ? `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${d}, ${y}`
      : `${d}/${m}/${y}`;
    if (String(caption || '').includes(txt)) return caption;
    const line = en ? `Valid until ${txt}.` : `Válido hasta el ${txt}.`;
    return String(caption || '').trim() + '\n\n' + line;
  } catch (e) { return caption; }
}

/* (LOTE CORRECTIVO-5 · FORMATO DE LA MARCA) Foto real del negocio como
 * data URL (para las láminas extra de un carrusel): mime por extensión;
 * archivo ilegible o inexistente → null (la lámina se salta, nunca se
 * finge). */
function dataUrlDeArchivo(p) {
  try {
    if (!p || typeof p !== 'string' || !fs.existsSync(p)) return null;
    const ext = (p.split('.').pop() || '').toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    return `data:${mime};base64,` + fs.readFileSync(p).toString('base64');
  } catch (e) { return null; }
}

async function generateDemo({ business, category, country, tone, photoPath, goal, goal_key, accent, btn, count, bioText, profilePicPath, feedRegister, extraPhotos, digest, lang, trialNoStock = false, draft = null, firmaStyle = null, firmaSinVideo = false, estiloVisual = null, renderTimeoutMs = null, generateImage = null, logoPath = null, verifySealedPiece = null, feedPhotos = null }) {  if (!pythonAvailable()) throw new Error('Generador no disponible en este momento');
  // (LOTE PRIMER-POSTEO-MEJOR · regla <30 s) Presupuesto duro del
  // render+video: si expira, el primer posteo sale con la foto real.
  const t0 = Date.now();
  const renderBudget = renderTimeoutMs || FIRST_POST_RENDER_BUDGET_MS;
  const spec = buildDemoSpec({ business, category, country, tone, photoPath, goal, goal_key, accent, btn, count, bioText: bioText || '', profilePicPath: profilePicPath || null, feedRegister: feedRegister || null, extraPhotos: extraPhotos || null, digest: digest || null, lang, trialNoStock, draft, firmaStyle, firmaSinVideo, estiloVisual, feedPhotos: feedPhotos || null });
  const { specPosts, videoIdx, count: n, goalLine, topics, voiceMarkers } = spec;
  const cat = CATEGORIES.includes(category) ? category : 'otro';

  // Las fotos del spec guardado usan marcador para la subida del usuario
  // (el tmp se borra); las de stock son rutas estables.
  const savedSpec = {
    posts: specPosts,
    styles: spec.styles,
    photos: spec.photos,
    videoIdx, count: n,
    engine: DEMO_ENGINE_V,
    subcat: spec.subcat || null,
    // (LOTE FOTOS-ELEGIBILIDAD · L2b) El registro del gate viaja en el
    // spec guardado: la ruta sync lo levanta al payload (out.foto_gate).
    foto_gate: spec.foto_gate || null,
    // (LOTE PRIMER-POSTEO-PERFECTO · pieza 6) El registro del gate de
    // mostrar del slot 0 viaja igual (se completa más abajo con el
    // resultado de la cadena de rescate) + el registro del rescate de
    // semana entera (addendum 6A).
    primer_posteo: spec.primer_posteo || null,
    rescate_semana: [],
  };
  // En generación inicial photoPath existe: lo inyectamos directo.
  const withPhotos = specPosts.map((p) => (
    (p.photo && typeof p.photo === 'object' && p.photo.userPhoto && photoPath) ? { ...p, photo: photoPath } : p
  ));
  // (LOTE IMAGEN-GENERADA-SIN-FOTO-REAL · v960) Sin foto real para el
  // primer posteo, la imagen se genera con el modelo (inyectado por el
  // server: demo.js no conoce claves ni proveedores). Arranca EN
  // PARALELO al render para no sumar su latencia al camino rápido; si
  // no está disponible, el póster queda como hoy. No marca la prueba
  // como usada: es el mismo intento de generación, no uno nuevo.
  // (LOTE PRIMER-POSTEO-PERFECTO · piezas 2/3 + addendums 4/5/7) El
  // rescate del slot 0 corre si el ganador fue el póster (mecanismo
  // v960) O si la foto real ganadora no trae el logo en escena (la
  // vara del logo es absoluta: sin logo no se muestra). La estrella
  // del prompt es la del topic armado (wow/insignia validada), no la
  // sembrada cruda del digest.
  const pp0 = spec.primer_posteo || null;
  const slot0LogoAusente = !!(pp0 && pp0.veredicto && Array.isArray(pp0.veredicto.motivos) && pp0.veredicto.motivos.includes('logo-ausente'));
  const slot0NeedsRescue = trialNoStock && (firstPostNeedsGeneratedImage(spec) || slot0LogoAusente);
  const starPP0 = (topics[0] && topics[0]._insignia) ? (topics[0].digest_anchor || null)
    : ((topics[0] && topics[0]._star) ? (topics[0].digest_anchor || null) : ((digest && digest.producto_estrella) || null));
  const topicTextPP0 = topics[0] ? [topics[0].headline, topics[0].subline].filter(Boolean).join(' ') : '';
  const genFirstPromise = (typeof generateImage === 'function' && slot0NeedsRescue)
    ? generateFirstPostImageIfNeeded({ spec, business, category, subcat: spec.subcat, paletteHex: [accent, btn].filter(Boolean), paletteNames: null, description: bioText || '', star: starPP0, generateImage, topicText: topicTextPP0, force: true })
    : Promise.resolve(null);
  const { bufs, runDir, timedOut } = await renderSpecPngsStream(withPhotos, { accent, btn, register: spec.feedRegister }, () => {}, renderBudget);
  // (LOTE PRIMER-POSTEO-MEJOR · regla <30 s) Si el render expiró, cada
  // pieza sin JPG sale con su FOTO REAL (sin componer): el primer
  // posteo se ve igual, con su foto y su caption, en vez de un spinner.
  // Último recurso (póster sin foto ni perfil): la primera foto real
  // disponible del negocio, antes que romper la semana.
  const filledBufs = (bufs || []).map((b, i) => {
    if (b && b.length) return b;
    try {
      const raw = withPhotos[i] && withPhotos[i].photo;
      if (typeof raw === 'string' && raw && fs.existsSync(raw)) return fs.readFileSync(raw);
    } catch (e) {}
    return null;
  });
  const firstReal = filledBufs.find((b) => b && b.length) || null;
  const finalBufs = filledBufs.map((b) => (b && b.length ? b : firstReal));
  // (LOTE IMAGEN-GENERADA-SIN-FOTO-REAL · v960) La imagen generada
  // reemplaza al póster del slot 0 (mismo bypass que las piezas IA del
  // stream: la escena la genera el modelo y el titular lo compone el
  // código, no el modelo). El JPG también pisa runDir/post-0.jpg para
  // que el video-tour la recorra. Va ANTES del throw: sin foto real y
  // sin generación, el throw de siempre sigue mandando.
  // (LOTE PRIMER-POSTEO-PERFECTO · addendums 5/7) EL SELLO HÍBRIDO:
  // la escena cruda se compone con el titular y el LOGO REAL desde su
  // archivo (composite --logo), y la pieza sellada pasa el QA del
  // logo (la ruta inyecta verifySealedPiece: demo.js no conoce claves).
  // Sin logo verificado la pieza NO entra: la cadena reintenta la
  // generación con la directiva del logo (hasta 3 generaciones en
  // esta ruta; el rescate de fondo sigue después). Sin sello posible
  // (sin archivo de logo o sin verificador) la pieza queda en armado
  // honesto — jamás sale la placa ni una generada sin logo.
  let generatedFirstInfo = null;
  let firstLogoQa = null;
  let slot0Arming = false;
  const sealFirstAttempt = async (gen) => {
    if (!gen || !gen.b64) return false;
    // (LOTE TARTINE-FRENOS · P7) Sin archivo de logo no hay sello
    // posible: la pieza NO entra (queda en armado honesto y el
    // rescate de fondo sigue) — antes entraba sin sellar y el
    // registro la anotaba «sin-archivo-de-logo» con veredicto de
    // éxito, la falla exacta de la corrida Tartine.
    if (!logoPath) { firstLogoQa = { estado: 'sin-archivo-de-logo' }; return false; }
    const compBuf = await demoAi.compositeDemoPiece({ b64: gen.b64, headline: specPosts[0] && specPosts[0].text_mode === 'clean' ? '' : (specPosts[0] && specPosts[0].headline ? specPosts[0].headline : ''), gradeHex: accent, workDir: runDir, index: 0, logoPath: logoPath || null, headlineScale: headlineScaleForTextoFeed(digest && digest.texto_feed) }).catch(() => null);
    if (!compBuf) return false;
    if (logoPath) {
      if (typeof verifySealedPiece !== 'function') { firstLogoQa = { estado: 'sin-verificador' }; return false; }
      try { firstLogoQa = await verifySealedPiece({ b64: compBuf.toString('base64'), business }); } catch (e) { firstLogoQa = null; }
      if (!firstLogoQa || !firstLogoQa.ok) return false;
    }
    finalBufs[0] = compBuf;
    try { fs.writeFileSync(path.join(runDir, 'post-0.jpg'), compBuf); } catch (e) {}
    if (specPosts[0]) specPosts[0].photo_source = 'ai-generated';
    generatedFirstInfo = { engine: gen.engine || null, qa: gen.qa || null, logo: firstLogoQa };
    return true;
  };
  {
    let generatedFirst = await genFirstPromise.catch(() => null);
    let sealedFirst = await sealFirstAttempt(generatedFirst);
    // (LOTE TARTINE-FRENOS · P7) Sin archivo de logo no hay reintento
    // que valga: el freno es el archivo, no la escena — no se quema
    // generación repitiendo un sello imposible.
    for (let att = 2; !sealedFirst && slot0NeedsRescue && att <= 3 && !!logoPath; att++) {
      const extra = firstLogoQa ? demoAi.logoQaRetryDirective(firstLogoQa, business) : '';
      generatedFirst = await generateFirstPostImageIfNeeded({ spec, business, category, subcat: spec.subcat, paletteHex: [accent, btn].filter(Boolean), paletteNames: null, description: bioText || '', star: starPP0, generateImage, topicText: topicTextPP0, force: true, promptExtra: extra }).catch(() => null);
      if (!generatedFirst) break;
      sealedFirst = await sealFirstAttempt(generatedFirst);
    }
    slot0Arming = !!(slot0NeedsRescue && !generatedFirstInfo);
  }
  // (ADDENDUM 6A · ALCANCE DE SEMANA ENTERA) Toda pieza de la prueba
  // cuyo ganador fue el póster entra a la MISMA cadena: generar su
  // escena (su producto si el topic lo tiene; rubro si no) y sellarla
  // con el logo real. La que no se logra queda en armado honesto y el
  // rescate de fondo la sigue trabajando — el video-placa y la placa
  // quedan prohibidos como CUALQUIER pieza, no solo la primera.
  const rescateSemana = [];
  if (trialNoStock && typeof generateImage === 'function') {
    for (let i = 1; i < specPosts.length; i++) {
      const spI = specPosts[i];
      if (!spI || spI.photo_source !== 'brand-poster') continue;
      const tI = topics[i] || {};
      const starI = (tI._insignia || tI._star) ? (tI.digest_anchor || null) : null;
      const promptI = buildNoPhotoBrandPrompt({ business, category, subcat: spec.subcat, paletteHex: [accent, btn].filter(Boolean), paletteNames: null, description: bioText || '', star: starI });
      const topicTextI = [tI.headline, tI.subline].filter(Boolean).join(' ');
      // (LOTE TARTINE-FRENOS · P7) Sin archivo de logo, la pieza ni se
      // genera: queda en rescate con el motivo declarado (fail-closed
      // en esta cadena también, sin gastar generación).
      if (!logoPath) { rescateSemana.push({ idx: i, cadena: 'en-rescate', motivo: 'sin-archivo-de-logo' }); continue; }
      const genI = await raceMsLocal(generateImage({ prompt: promptI, topicText: topicTextI }), 300000).catch(() => null);
      if (!genI || !genI.b64) { rescateSemana.push({ idx: i, cadena: 'en-rescate', motivo: 'generacion-fallo' }); continue; }
      const compI = await demoAi.compositeDemoPiece({ b64: genI.b64, headline: spI.text_mode === 'clean' ? '' : (spI.headline || ''), gradeHex: accent, workDir: runDir, index: i, logoPath: logoPath || null, headlineScale: headlineScaleForTextoFeed(digest && digest.texto_feed) }).catch(() => null);
      let logoQaI = null;
      if (compI && typeof verifySealedPiece === 'function') { try { logoQaI = await verifySealedPiece({ b64: compI.toString('base64'), business }); } catch (e) { logoQaI = null; } }
      if (compI && logoQaI && logoQaI.ok) {
        finalBufs[i] = compI;
        try { fs.writeFileSync(path.join(runDir, `post-${i}.jpg`), compI); } catch (e) {}
        spI.photo_source = 'ai-generated';
        rescateSemana.push({ idx: i, cadena: 'generada', logo: { ok: true, detalle: logoQaI.detalle || null } });
      } else {
        rescateSemana.push({ idx: i, cadena: 'en-rescate', motivo: 'logo-qa', logo: logoQaI });
      }
    }
  }
  // (LOTE PRIMER-POSTEO-PERFECTO) El registro del gate se completa
  // con el resultado real de la cadena de rescate (etapa 'ruta'): qué
  // salió, con qué sello y con qué veredicto — auditable en el payload.
  if (savedSpec.primer_posteo) {
    const recPP = savedSpec.primer_posteo;
    recPP.etapa = 'ruta';
    if (generatedFirstInfo) {
      recPP.foto = { fuente: 'ai-generated', cadena: 'generada', via: null };
      recPP.logo.veredicto = generatedFirstInfo.logo || { estado: 'sin-archivo-de-logo' };
      recPP.logo.estado = generatedFirstInfo.logo ? 'sellado-verificado' : 'sin-archivo-de-logo';
      const qaOkPP = !(generatedFirstInfo.qa && generatedFirstInfo.qa.passed === false);
      recPP.veredicto = { pasa: qaOkPP, cadena: 'generada', motivos: qaOkPP ? [] : ['qa-concepto'] };
    } else if (slot0Arming) {
      recPP.veredicto = { pasa: false, cadena: 'en-rescate', motivos: ['rescate-en-fondo'] };
      recPP.armando = true;
    }
  }
  savedSpec.rescate_semana = rescateSemana;
  if (finalBufs.some((b) => !b)) throw new Error('Render expiró sin foto real para el fallback');
  try {
    // Captions gateados por captionPasses (demo-captions.js): si una plantilla
    // no pasa el gate, se reintenta con otro tema del rubro. Nunca sale un
    // caption que el gate rechazaría.
    // (v348 · D1) prevCaptions se acumula pieza a pieza: la resolución
    // de captions de la prueba por fin alimenta las defensas intra-
    // semana del gate (dedupe de cuerpos + rotación de aperturas).
    const prevCaps = [];
    const made = topics.map((t, i) => {
      const r = captions.resolveTrialCaption(topics, cat, {
        business, tone, country, idx: i, goalLine, lang, prevCaptions: prevCaps,
        // (LOTE VOZ-PROPIA-EN-LA-PRUEBA) Cada caption cierra con una
        // frase real del cliente (un marcador por pieza, rotando).
        voiceLine: trialVoiceEcho(voiceMarkers, i, lang),
        // (LOTE ILUSTRADA-BAJO-LA-VARA · pieza 8) El subrubro entra a
        // la elección de hashtags (pool por rubro+subrubro).
        subcat: (spec && spec.subcat) || '',
      });
      // (v209) Pieza LIMPIA: sin titular ni botón en la imagen, el
      // caption carga la idea y CIERRA con el CTA — garantizado acá.
      // (M3 FICHA-OFERTA) Los términos van ANTES del cierre: el caption
      // gateado ya pasó y la fecha no se vuelve a perder.
      const baseCaption = appendOfferTerms(r.caption, topics[r.topicIndex] || t, lang);
      const cleanPiece = specPosts[i].text_mode === 'clean';
      const finalCaption = cleanPiece
        ? closeTrialCaption(baseCaption, topics[r.topicIndex] || t, tone, lang)
        : baseCaption;
      prevCaps.push(finalCaption);
      return {
        image: 'data:image/jpeg;base64,' + finalBufs[i].toString('base64'),
        caption: finalCaption,
        hashtags: r.hashtags,
        headline: specPosts[i].headline, // titular del diseño (en piezas limpias vive solo en el caption)
        style: specPosts[i].style,
        style_name: specPosts[i].style_name,
        text_mode: specPosts[i].text_mode || 'text',
      };
    });

    // El video recorre TODOS los diseños con cortes (tour): ya no es una
    // sola tarjeta estática animada. Los JPG ya están en runDir.
    // (LOTE PRIMER-POSTEO-MEJOR · regla <30 s) El video comparte el
    // presupuesto del render: si no entra, la celda sale como imagen
    // (el video es un extra; el primer posteo nunca lo espera).
    const designPaths = specPosts.map((_, i) => path.join(runDir, `post-${i}.jpg`));
    const videoBudget = Math.max(2000, renderBudget - (Date.now() - t0));
    // (LOTE TARTINE-FRENOS · P6) El tour recorre solo escenas que NO
    // son diseños póster; si la pieza de video es una placa, no hay
    // video (la pieza sale como imagen o en armado honesto).
    const tourS = tourScenesFor(specPosts, designPaths, videoIdx, null);
    const videoB64 = tourS ? await raceMsLocal(renderVideoB64(tourS.paths, runDir, tourS.idx), videoBudget) : null;

    // (LOTE B) Promociones de carrusel fallidas en ESTE armado (pieza
    // marcada carrusel cuyas láminas no se pudieron leer): se cuentan
    // para formato_diag.promocion_fallida — antes solo quedaba el warn.
    let promocionFallidaB = 0;
    // (ADDENDUM 3B · PUERTA DE PRECIOS) La puerta corre también sobre
    // el caption FINAL del slot 0 (el caption resuelto puede traer un
    // precio que el topic no traía): las oraciones sin fuente se
    // cortan antes de que la pieza exista, y el corte se registra.
    try {
      if (trialNoStock && made[0] && digest) {
        const anchorPP0 = (topics[0] && topics[0].digest_anchor) || '';
        const sourcedPP0 = clientDigest.sourcedPricesOf(digest, anchorPP0);
        const stripPP0 = clientDigest.stripPriceSentences(made[0].caption, sourcedPP0, (v) => clientDigest.priceQualifierOf(digest, anchorPP0, v));
        if (stripPP0.quitados.length) {
          made[0].caption = stripPP0.text;
          if (savedSpec.primer_posteo) savedSpec.primer_posteo.texto.precio_cortado_final = stripPP0.quitados;
        }
      }
    } catch (e) { /* la puerta jamás frena el armado */ }
    const posts = made.map((m, i) => {
      // (ADDENDUM 3A · EL TRANSITORIO NO ES EL PÓSTER DISFRAZADO) Una
      // pieza que la cadena de rescate no logró todavía sale en
      // ESTADO DE ARMADO HONESTO (armando:true, sin imagen): la
      // superficie muestra el progreso real, nunca la placa con pinta
      // de posteo. El rescate de fondo la reemplaza en trial_cache.
      const spArm = specPosts[i] || {};
      const enArmado = trialNoStock && ((i === 0 && slot0Arming) || (i > 0 && spArm.photo_source === 'brand-poster'));
      if (enArmado) {
        return { type: 'image', image: null, armando: true, caption: m.caption, hashtags: m.hashtags, headline: m.headline, style: m.style, style_name: m.style_name, text_mode: m.text_mode, estilo_visual: spArm.estilo_visual || null };
      }
      // (LOTE CORRECTIVO-5 · FORMATO DE LA MARCA) Pieza carrusel: la
      // portada es la pieza diseñada y las láminas son las fotos reales
      // del spec (sp.slides). Manda sobre el video: una marca de
      // carruseles no recibe una pieza de video en su lugar. Si alguna
      // lámina no se puede leer, se salta; si el total queda en 1, la
      // pieza degrada a foto (registrado en el log) — nunca un
      // «carrusel» de una sola imagen.
      const spF = specPosts[i] || {};
      if (spF.formato === 'carrusel' && Array.isArray(spF.slides) && spF.slides.length) {
        const imgs = [m.image];
        for (const sPath of spF.slides) { const du = dataUrlDeArchivo(sPath); if (du) imgs.push(du); }
        if (imgs.length >= 2) {
          return { type: 'carousel', image: m.image, images: imgs, caption: m.caption, hashtags: m.hashtags, headline: m.headline, style: m.style, style_name: m.style_name, text_mode: m.text_mode, estilo_visual: spF.estilo_visual || null, formato: 'carrusel' };
        }
        console.warn('[formato-marca] pieza carrusel sin láminas legibles en el armado: sale como foto');
        promocionFallidaB++;
      }
      return (i === videoIdx && videoB64)
        ? { type: 'video', video: 'data:video/mp4;base64,' + videoB64, caption: m.caption, hashtags: m.hashtags, headline: m.headline, style: m.style, style_name: m.style_name, text_mode: m.text_mode, estilo_visual: (specPosts[i] && specPosts[i].estilo_visual) || null, ...(specPosts[i].muestra_neutra ? { muestra_neutra: true } : {}), ...(i === 0 && generatedFirstInfo ? { ai: true, engine: generatedFirstInfo.engine, qa: generatedFirstInfo.qa } : {}) }
        : { type: 'image', image: m.image, caption: m.caption, hashtags: m.hashtags, headline: m.headline, style: m.style, style_name: m.style_name, text_mode: m.text_mode, estilo_visual: (specPosts[i] && specPosts[i].estilo_visual) || null, ...(i === 0 && generatedFirstInfo ? { ai: true, engine: generatedFirstInfo.engine, qa: generatedFirstInfo.qa } : {}) };
    });
    // (LOTE B) El diagnóstico de formato del spec, completado con las
    // promociones fallidas de este armado, sale como campo propio: la
    // ruta sync lo vuelca a out.formato_diag y a la línea de log.
    const formatoDiagGen = spec.formato_diag ? { ...spec.formato_diag, promocion_fallida: promocionFallidaB } : null;
    return { posts, spec: savedSpec, timedOut: !!timedOut, formato_diag: formatoDiagGen };
  } finally {
    try { fs.rmSync(runDir, { recursive: true, force: true }); } catch (_) {}
  }
}

// Rediseño de la prueba: re-renderiza los posteos del spec guardado con
// nuevos colores y/o nuevas fotos, SIN tocar textos ni diseños.
// colors: {accent, btn} (re-render completo). photoOverrides: [{index, photo}]
// donde photo es ruta de stock o dataUrl subido. Devuelve imágenes nuevas.
async function redesignDemo({ spec, colors, photoOverrides, userPhotoDataUrl }) {
  if (!pythonAvailable()) throw new Error('Generador no disponible en este momento');
  if (!spec || !Array.isArray(spec.posts) || !spec.posts.length) throw new Error('Sin diseño guardado');
  const n = spec.posts.length;
  const idxs = photoOverrides && photoOverrides.length
    ? [...new Set(photoOverrides.map((o) => o.index).filter((i) => Number.isInteger(i) && i >= 0 && i < n))]
    : spec.posts.map((_, i) => i); // sin overrides = todos (recolor)
  if (!idxs.length) throw new Error('Nada para rediseñar');

  const { resolved, cleanups } = resolveSpecPhotos(spec.posts, userPhotoDataUrl);
  const tmpUploads = [];
  try {
    const sub = idxs.map((i) => {
      let p = { ...resolved[i] };
      const ov = (photoOverrides || []).find((o) => o.index === i);
      if (ov && ov.photo) {
        const ph = String(ov.photo);
        const m = /^data:(image\/(png|jpeg|webp));base64,([\s\S]+)$/.exec(ph);
        if (m) {
          const tmp = path.join(os.tmpdir(), `posta-reph-${Date.now()}-${i}-${crypto.randomBytes(4).toString('hex')}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`);
          fs.writeFileSync(tmp, Buffer.from(m[3], 'base64'));
          tmpUploads.push(tmp);
          p.photo = tmp;
        } else if (fs.existsSync(ph)) {
          p.photo = ph;
        }
      }
      return p;
    });
    const { bufs, runDir } = await renderSpecPngs(sub, colors || {});
    try {
      const images = bufs.map((b) => 'data:image/jpeg;base64,' + b.toString('base64'));
      let video = null;
      const vIdx = idxs.indexOf(spec.videoIdx);
      // (LOTE TARTINE-FRENOS · P6) Ni en el rediseño sale un video
      // sobre un diseño póster: si la pieza de video es una placa, el
      // rediseño sale sin video.
      if (vIdx >= 0 && !esDisenoPoster(sub[vIdx], null)) {
        const vpath = path.join(runDir, `post-${vIdx}.jpg`);
        fs.writeFileSync(vpath, bufs[vIdx]);
        const b64 = await renderVideoB64(vpath, runDir, vIdx);
        if (b64) video = 'data:video/mp4;base64,' + b64;
      }
      return { idxs, images, videoIdx: spec.videoIdx, video };
    } finally {
      try { fs.rmSync(runDir, { recursive: true, force: true }); } catch (_) {}
    }
  } finally {
    for (const f of [...cleanups, ...tmpUploads]) { try { fs.unlinkSync(f); } catch (_) {} }
  }
}

// Opciones de fotos "nuestras" para cambiar la foto de un posteo de la prueba:
// devuelve URLs públicas del pool del rubro (excluye las ya usadas).
// (v199, cierre del gate) Las opciones pasan por el MISMO gate foto↔tema
// que la generación de la semana (photoPassesGate): antes salía el pool
// crudo de la categoría y el usuario podía elegir a mano justo lo que la
// generación ya no deja pasar — una foto de makeup para una peluquería,
// una fashion para un estudio de makeup. El contexto se deriva de lo que
// la función ya recibe: demoSubcat sobre el texto del negocio (igual que
// en buildDemoSpec; sin subrubro, belleza = mundo peluqueria) y, sin tema
// de posteo, mandan el mundo del subrubro + los temas prohibidos por
// público. Las exclusiones del llamador ya traen TODA la semana (la foto
// actual del posteo y las usadas en los demás).
function trialPhotoOptions(category, business, excludeFams, n) {
  const cat = CATEGORIES.includes(category) ? category : 'otro';
  const cafeBiz = isCafeBusiness(business);
  const basePool = (cat === 'gastronomia' && cafeBiz)
    ? CAFE_POOL.slice()
    : (CATEGORY_PHOTOS[cat] || CATEGORY_PHOTOS.otro).slice();
  const subcat = demoSubcat({ business, category: cat });
  const ctx = photoGateCtx({
    category: cat, subcat, topic: null,
    isCafe: (cat === 'gastronomia' || cat === 'cafeteria') && cafeBiz,
  });
  const gated = (fams) => fams.filter((f) => photoPassesGate(f, ctx));
  const excl = new Set(excludeFams || []);
  let pool = gated(basePool).filter((f) => !excl.has(f));
  // Si quedan pocas (pool chico como el de café), completar con el pool general del rubro
  const want = n || 8;
  if (pool.length < Math.min(4, want)) {
    const extra = gated((CATEGORY_PHOTOS[cat] || CATEGORY_PHOTOS.otro).slice())
      .filter((f) => !excl.has(f) && !pool.includes(f));
    pool = pool.concat(extra);
  }
  if (!pool.length) {
    // El selector nunca queda vacío: primero las fotos del mundo aunque
    // ya estén usadas en la semana; solo si el pool no tiene NINGUNA foto
    // que pase el gate se vuelve al pool crudo sin las excluidas.
    pool = gated(basePool);
    if (!pool.length) pool = basePool.filter((f) => !excl.has(f));
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, want).map((fam) => ({ fam, url: '/demo-stock/' + fam + '.webp' }));
}
const CATEGORY_COLORS = {
  moda: ['#232323', '#F0B429'],
  gastronomia: ['#8B2E2E', '#F2A93B'],
  cafeteria: ['#5C3D2E', '#D9A679'],
  bar: ['#1F2A44', '#E8B44A'],
  belleza: ['#C98BA6', '#F6E7EC'],
  barberia: ['#1C1C1E', '#C9A227'],
  fitness: ['#16283F', '#FF5A3C'],
  mascotas: ['#2E7D6F', '#FFC53D'],
  salud: ['#2A9DB8', '#E8F6F8'],
  hogar: ['#4A6741', '#E9D8A6'],
  deco: ['#B08968', '#F1E3D3'],
  inmobiliaria: ['#1F3A5F', '#F2C14E'],
  autos: ['#333333', '#E63946'],
  educacion: ['#2B6CB0', '#F6C453'],
  tecnologia: ['#2D2D44', '#00D2FF'],
  turismo: ['#1B9AAA', '#FFC300'],
  viajes: ['#0E7C7B', '#F4D35F'],
  eventos: ['#7B2D8B', '#FEC14D'],
  fotografia: ['#262626', '#E8B44A'],
  arte: ['#E4572E', '#F3A712'],
  joyeria: ['#8C6A3C', '#F6E7C1'],
  flores: ['#3E7C4F', '#F2A7C3'],
  profesionales: ['#1F3A5F', '#7FB3D5'],
  servicios: ['#1F2937', '#F59E0B'],
  otro: ['#2793C8', '#FEC14D'],
};

// ---------- Colores reales del perfil de Instagram (best-effort) ----------
// Trae la foto de perfil pública vía la página de embed (sin login ni API)
// y extrae hasta 2 colores dominantes. Timeouts acotados: si Instagram no
// colabora, devuelve null y se usa la paleta del rubro.
const IG_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
// (LOTE L1 · CAPTIONS-IG) UA de crawler: Instagram sirve el embed como shell
// JS sin datos para un UA de navegador, pero con un UA de crawler sirve la
// variante SSR con los posteos embebidos en el formato clásico que ya parsea
// parseEmbedPosts. Es la única fuente sin sesión que trae captions: la API
// web_profile_info devuelve 429 desde acá y la API oficial no lee marcas
// ajenas. Verificado en vivo 12/11 con @veja, @officialbyredo y @crumbl.
const IG_CRAWLER_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const EXTRACT_COLORS_SCRIPT = path.join(__dirname, 'extract_colors.py');

// Extrae hasta 2 colores dominantes (hex) de un buffer de imagen.
// Para el logo del cliente: así los colores quedan idénticos a su marca.
function extractColorsFromBuffer(buf) {
  return new Promise((resolve, reject) => {
    if (!Buffer.isBuffer(buf) || !buf.length) return reject(new Error('Imagen vacía'));
    const tmp = path.join(os.tmpdir(), `posta-logo-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`);
    fs.writeFileSync(tmp, buf);
    execFile('python3', [EXTRACT_COLORS_SCRIPT, tmp], { timeout: 10000 }, (err, stdout) => {
      try { fs.unlinkSync(tmp); } catch (_) {}
      if (err) return reject(new Error('No pudimos leer los colores'));
      const cols = String(stdout || '').trim().split(/\s+/).filter((c) => /^#[0-9A-F]{6}$/.test(c));
      if (!cols.length) return reject(new Error('No encontramos colores en esa imagen'));
      resolve(cols.slice(0, 2));
    });
  });
}

// Variante "rica" de la extracción, SOLO para la paleta del feed: hasta 10
// colores por foto con la fracción de píxeles que ocupa cada uno
// (extract_colors.py rich). El modo clásico de 2 colores queda intacto para
// los logos. Si el script no devuelve el formato con pesos (deploy parcial),
// resuelve [] y extractPaletteFromBuffers degrada al modo clásico.
function extractRichColorsFromBuffer(buf) {
  return new Promise((resolve) => {
    if (!Buffer.isBuffer(buf) || !buf.length) return resolve([]);
    const tmp = path.join(os.tmpdir(), `posta-feed-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`);
    try { fs.writeFileSync(tmp, buf); } catch (e) { return resolve([]); }
    execFile('python3', [EXTRACT_COLORS_SCRIPT, tmp, 'rich'], { timeout: 10000 }, (err, stdout) => {
      try { fs.unlinkSync(tmp); } catch (_) {}
      if (err) return resolve([]);
      const out = [];
      for (const line of String(stdout || '').split('\n')) {
        const m = /^#([0-9A-F]{6})\s+([0-9]*\.?[0-9]+)$/.exec(line.trim());
        if (m) out.push({ hex: '#' + m[1], w: parseFloat(m[2]) });
      }
      resolve(out);
    });
  });
}

// ---------- Paleta HEREDADA del feed (v192, criterio v202) ----------
// La semana hereda la línea visual del perfil que ya existe. El criterio
// viejo contaba recurrencia por HEX EXACTO entre fotos (el mismo verde de
// marca con dos hex apenas distintos contaba como dos colores distintos) y
// desempataba por saturación: ganaba el color más vivo de UNA foto suelta
// (el rosa de un refresher de Starbucks, el rojo de una zapatilla de
// Adidas). El criterio nuevo:
//  1. Se leen hasta 10 colores por foto CON su fracción de píxeles
//     (extractRichColorsFromBuffer) y se AGRUPAN por cercanía (distancia
//     RGB < 48, la misma diversidad que usa extract_colors.py) ANTES de
//     contar: la recurrencia se mide por GRUPO entre fotos, y el tono que
//     representa al grupo es el hex exacto con más píxeles del grupo
//     (tono real, no promedio — la misma filosofía que para los logos).
//  2. Orden de mérito: primero en cuántas fotos aparece el grupo; la
//     fracción total de píxeles y la saturación solo desempatan. "Aparecer"
//     exige presencia real: >= 0,5% de los píxeles de esa foto (un logo o
//     un detalle de 0,2% no es el color de la foto, y sin este piso los
//     tonos residuales de un collage "aparecen" en todas las fotos y le
//     ganan a un color que ocupa media foto en dos). El accent tiene que
//     ser un color VIVO (saturación >= 0.25): un fondo crema repetido es
//     fondo, no acento de marca. Y tiene que tener PRESENCIA LUMINOSA:
//     luminancia relativa (WCAG) >= 0.18. El accent es el color de ACCIÓN
//     de las piezas — tiñe botones, resaltados y CTAs — y un tono
//     casi-negro no funciona ahí aunque se repita en todas las fotos (el
//     marrón piel/estadio que domina un feed de deportes, el navy de un
//     logo): para los fondos oscuros ya existe el rol oscuro derivado
//     (poster_dark), que se calcula aparte. Un grupo que no llega al piso
//     de luz no desaparece del feed: sigue pudiendo ser botón si cumple
//     el criterio del botón (punto 4, que ya excluye casi-negros y
//     casi-blancos: ambos pisos son la misma idea — los extremos de luz
//     no son colores de acción).
//  3. Un color de una sola foto NO es accent si existe algún grupo vivo
//     presente en 2+ fotos. Y si NINGÚN grupo vivo se repite, solo gana
//     uno que DOMINE el color del feed: más de la mitad del peso de
//     todos los grupos vivos y al menos ~1/3 de foto de píxeles. Si no
//     hay ni recurrencia ni dominancia, se devuelve null y el llamador
//     conserva la paleta anterior (foto de perfil o rubro): el feed no
//     tenía un color de marca claro y es más honesto no inventarlo.
//  4. El botón es un color de acción: distinguible del accent (distancia
//     RGB > 90), nunca un extremo casi-negro o casi-blanco (eso no es un
//     color, es una sombra o un brillo), y preferentemente vivo de verdad
//     (saturación >= 0.40: un tierra de fondo con 0,35 no es un CTA) con
//     presencia real (>= 2% de píxeles del feed) y recurrente; si no hay
//     uno así, el distinguible más recurrente/pesado, aunque sea apagado.
// El contraste legible lo sigue garantizando demoColors/textOn, como hoy.
const PALETTE_GROUP_DIST = 48;   // cercanía RGB para agrupar tonos
const PALETTE_SAT_MIN = 0.25;    // saturación mínima de un color "vivo"
const PALETTE_PRESENCE_MIN_W = 0.005; // presencia real de un grupo en una foto
const PALETTE_DOM_SHARE = 0.5;   // cuota de dominancia sobre grupos vivos
const PALETTE_DOM_MIN_W = 0.3;   // peso absoluto mínimo del dominante
const PALETTE_BTN_SAT_MIN = 0.40; // saturación mínima de un botón "vivo"
const PALETTE_BTN_MIN_W = 0.02;  // presencia mínima de un botón vivo
const PALETTE_ACCENT_LUM_MIN = 0.18; // luminancia relativa (WCAG) mínima del accent: es color de acción, necesita presencia luminosa
function hexToRgbArr(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function colorSat(hex) {
  const [r, g, b] = hexToRgbArr(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}
function colorDist(a, b) {
  const A = hexToRgbArr(a), B = hexToRgbArr(b);
  return Math.sqrt((A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2);
}
// Luminancia relativa WCAG (sRGB linealizado): 0 = negro, 1 = blanco.
function colorLum(hex) {
  const [r, g, b] = hexToRgbArr(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
async function extractPaletteFromBuffers(buffers) {
  const list = (buffers || []).filter((b) => Buffer.isBuffer(b) && b.length).slice(0, 6);
  if (!list.length) return null;
  // Colores por foto con su peso (fracción de píxeles). Si el modo rico no
  // devolvió nada en NINGUNA foto, se degrada al modo clásico de 2 colores
  // por foto con peso 1 (la recurrencia por grupo sigue funcionando).
  let perPhoto = [];
  for (const b of list) perPhoto.push(await extractRichColorsFromBuffer(b).catch(() => []));
  if (perPhoto.every((cols) => !cols.length)) {
    perPhoto = [];
    for (const b of list) {
      let cols = [];
      try { cols = await extractColorsFromBuffer(b); } catch (e) { cols = []; }
      perPhoto.push(cols.map((hex) => ({ hex, w: 1 })));
    }
  }
  // Agrupar por cercanía ANTES de contar recurrencia: cada color entra al
  // primer grupo cuyo tono representativo esté a < 48 RGB; si no hay, abre
  // grupo nuevo. El representativo es el hex exacto con más peso del grupo.
  const groups = []; // { hexW: Map(hex->peso), pesoFoto: Map(foto->peso), peso }
  const repOf = (g) => [...g.hexW.entries()].sort((a, b) => b[1] - a[1])[0][0];
  // Presencia real del grupo: en cuántas fotos pesa >= PALETTE_PRESENCE_MIN_W.
  const fotosDe = (g) => [...g.pesoFoto.values()].filter((w) => w >= PALETTE_PRESENCE_MIN_W).length;
  const flat = [];
  perPhoto.forEach((cols, i) => cols.forEach((c) => flat.push({ hex: c.hex, w: c.w, photo: i })));
  flat.sort((a, b) => b.w - a.w);
  for (const c of flat) {
    let g = null;
    for (const cand of groups) {
      if (colorDist(c.hex, repOf(cand)) < PALETTE_GROUP_DIST) { g = cand; break; }
    }
    if (!g) { g = { hexW: new Map(), pesoFoto: new Map(), peso: 0 }; groups.push(g); }
    g.hexW.set(c.hex, (g.hexW.get(c.hex) || 0) + c.w);
    g.pesoFoto.set(c.photo, (g.pesoFoto.get(c.photo) || 0) + c.w);
    g.peso += c.w;
  }
  if (!groups.length) return null;
  // Mérito: recurrencia entre fotos → peso total → saturación.
  const byMerit = (a, b) =>
    (fotosDe(b) - fotosDe(a)) || (b.peso - a.peso) || (colorSat(repOf(b)) - colorSat(repOf(a)));
  const vivos = groups.filter((g) => colorSat(repOf(g)) >= PALETTE_SAT_MIN);
  if (!vivos.length) return null;
  // Piso de luz del accent (punto 2): solo los grupos vivos con
  // luminancia relativa >= PALETTE_ACCENT_LUM_MIN compiten por accent.
  // Los demás no se descartan del todo: quedan en `groups` y pueden
  // salir como botón si cumplen su propio criterio.
  const elegibles = vivos.filter((g) => colorLum(repOf(g)) >= PALETTE_ACCENT_LUM_MIN);
  if (!elegibles.length) return null; // hay color vivo pero ninguno sirve de acción: fallback del llamador
  let accentG = elegibles.filter((g) => fotosDe(g) >= 2).sort(byMerit)[0] || null;
  if (!accentG) {
    // Sin recurrencia: solo un dominante claro del color vivo y
    // luminoso del feed (la cuota se mide sobre los elegibles).
    const totalElegibles = elegibles.reduce((s, g) => s + g.peso, 0);
    accentG = elegibles
      .filter((g) => g.peso >= PALETTE_DOM_MIN_W && totalElegibles > 0 && g.peso / totalElegibles > PALETTE_DOM_SHARE)
      .sort(byMerit)[0] || null;
  }
  if (!accentG) return null; // el feed no tiene color de marca claro: fallback del llamador
  const accent = repOf(accentG);
  // Botón: distinguible del accent y jamás un extremo (casi-negro o
  // casi-blanco, con el mismo criterio con que extract_colors.py ignora
  // esos píxeles). Se prefiere un color de acción de verdad: vivo
  // (sat >= PALETTE_BTN_SAT_MIN) con presencia (peso >= PALETTE_BTN_MIN_W).
  const esExtremo = (hex) => {
    const [r, g, b] = hexToRgbArr(hex);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mx < 60 || (mx > 242 && mn > 225);
  };
  const distinguibles = groups
    .filter((g) => g !== accentG && !esExtremo(repOf(g)) && colorDist(repOf(g), accent) > 90)
    .sort(byMerit);
  const btnG = distinguibles.find((g) => colorSat(repOf(g)) >= PALETTE_BTN_SAT_MIN && g.peso >= PALETTE_BTN_MIN_W)
    || distinguibles[0] || null;
  return { accent, btn: btnG ? repOf(btnG) : null };
}

// ---------- Paleta COMPLETA de los últimos posteos (v203) ----------
// Sobre extractPaletteFromBuffers (accent/btn), esta variante devuelve
// el SET COMPLETO de roles desde los posteos MÁS RECIENTES del feed
// (hasta 6 buffers, en orden de feed): principal, acento, oscuro,
// claro/crema y fondo dominante. Es la fuente de la directiva dura de
// paleta del demo con IA: los fondos de las piezas salen de ESTOS hex,
// no de colores que el modelo inventa. Los grupos se forman con la
// misma agrupación por cercanía que la paleta base. oscuro/claro salen
// de los grupos reales del feed cuando tienen presencia; si no, se
// derivan del principal preservando el tono (misma matemática que
// posterBgFor/posterBgLightFor: bajar o subir luminancia).
function lumOfHex(hex) {
  const [r, g, b] = hexToRgbArr(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function hexToLum(hex, target) {
  let [r, g, b] = hexToRgbArr(hex);
  const L = lumOfHex(hex) || 1;
  if (Math.abs(L - target) < 0.01) return String(hex).toUpperCase();
  if (L > target) {
    const s = target / L;
    r = Math.round(r * s); g = Math.round(g * s); b = Math.round(b * s);
  } else {
    const t = (target - L) / (1 - L);
    const mix = (c) => Math.round(c + (255 - c) * t);
    r = mix(r); g = mix(g); b = mix(b);
  }
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}
async function extractFeedPaletteFromBuffers(buffers) {
  const list = (buffers || []).filter((b) => Buffer.isBuffer(b) && b.length).slice(0, 6);
  if (!list.length) return null;
  const base = await extractPaletteFromBuffers(list).catch(() => null);
  if (!base || !base.accent) return null; // sin color de marca claro no se fuerza paleta
  let perPhoto = [];
  for (const b of list) perPhoto.push(await extractRichColorsFromBuffer(b).catch(() => []));
  if (perPhoto.every((cols) => !cols.length)) {
    perPhoto = [];
    for (const b of list) {
      let cols = [];
      try { cols = await extractColorsFromBuffer(b); } catch (e) { cols = []; }
      perPhoto.push(cols.map((hex) => ({ hex, w: 1 })));
    }
  }
  const groups = [];
  const repOf = (g) => [...g.hexW.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const flat = [];
  perPhoto.forEach((cols, i) => cols.forEach((c) => flat.push({ hex: c.hex, w: c.w, photo: i })));
  flat.sort((a, b) => b.w - a.w);
  for (const c of flat) {
    let g = null;
    for (const cand of groups) {
      if (colorDist(c.hex, repOf(cand)) < PALETTE_GROUP_DIST) { g = cand; break; }
    }
    if (!g) { g = { hexW: new Map(), fotos: new Set(), peso: 0 }; groups.push(g); }
    g.hexW.set(c.hex, (g.hexW.get(c.hex) || 0) + c.w);
    g.fotos.add(c.photo);
    g.peso += c.w;
  }
  const principal = base.accent;
  const acento = base.btn || null;
  let bg = null, dark = null, light = null;
  if (groups.length) {
    const byPeso = [...groups].sort((a, b) => b.peso - a.peso);
    bg = repOf(byPeso[0]); // fondo dominante: el grupo con más píxeles del feed reciente
    const darkG = byPeso.find((g) => lumOfHex(repOf(g)) <= 0.30);
    if (darkG) dark = hexToLum(repOf(darkG), Math.min(0.22, lumOfHex(repOf(darkG))));
    const lightG = byPeso.find((g) => lumOfHex(repOf(g)) >= 0.70);
    if (lightG) light = hexToLum(repOf(lightG), Math.max(0.86, lumOfHex(repOf(lightG))));
  }
  if (!dark) dark = posterBgFor(principal, acento || principal);
  if (!light) light = posterBgLightFor(principal, acento || principal);
  if (!bg) bg = light;
  const hexes = [...new Set([principal, acento, dark, light, bg].filter(Boolean))];
  return { principal, accent: acento, dark, light, bg, hexes, source: 'latest-posts' };
}

// ---------- (v197) REGISTRO LUMÍNICO heredado del feed ----------
// La luminancia media de hasta 3 fotos del feed (las mismas que ya se
// leyeron para la paleta — cero fetches nuevos) decide el registro de
// las piezas gráficas de la semana: un feed luminoso (crema, amarillo,
// pastel — como el de @posty.communitymanager, que mide ~0,62) produce fondos
// CLAROS; un feed oscuro mantiene el registro oscuro. Devuelve la
// luminancia 0..1 o null si no se pudo medir (sin perfil → el llamador
// conserva el comportamiento de siempre). El umbral vive en el
// llamador (server.js): >= 0,55 = luminoso.
const FEED_LUMINANCE_SCRIPT = path.join(__dirname, 'feed-luminance.py');
function feedLuminanceFromBuffers(buffers) {
  const list = (buffers || []).filter((b) => Buffer.isBuffer(b) && b.length).slice(0, 3);
  if (!list.length) return Promise.resolve(null);
  const tmps = list.map((b, i) => {
    const tmp = path.join(os.tmpdir(), `posta-lum-${Date.now()}-${i}-${crypto.randomBytes(4).toString('hex')}.jpg`);
    fs.writeFileSync(tmp, b);
    return tmp;
  });
  return new Promise((resolve) => {
    execFile('python3', [FEED_LUMINANCE_SCRIPT, ...tmps], { timeout: 10000 }, (err, stdout) => {
      for (const t of tmps) { try { fs.unlinkSync(t); } catch (_) {} }
      if (err) return resolve(null);
      const v = parseFloat(String(stdout || '').trim());
      resolve(Number.isFinite(v) && v >= 0 && v <= 1 ? v : null);
    });
  });
}

function httpsGet(url, timeoutMs, extraHeaders) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    const req = https.get({
      hostname: u.hostname,
      path: u.pathname + u.search,
      headers: Object.assign({ 'User-Agent': IG_UA, 'Accept-Language': 'es-AR,es;q=0.9' }, extraHeaders || {}),
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return httpsGet(res.headers.location, timeoutMs, extraHeaders).then(resolve, reject);
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('http ' + res.statusCode)); }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout')));
  });
}

// (LOTE PRUEBA-PRODUCTO-REAL) Decodifica un full_name del embed y corta
// el tagline («Nombre • eslogan» → «Nombre»). El embed trae el JSON
// DOBLE escapado (\\u2022 en el HTML = \u2022 tras un nivel = • tras
// dos): se decodifica en dos pasadas, cada una de un solo nivel, para
// no comerse una barra ni decodificar de más.
// (LOTE NOMBRE-COMPLETO · dueño 24/11) El nombre NO se corta en la «•»:
// el nombre del producto es el nombre COMPLETO de Instagram en todas las
// cuentas y en todo estado (la versión vieja devolvía solo la primera
// parte: «Posty • Your community managers» volvía como «Posty»).
function decodeIgName(raw) {
  let name = String(raw || '');
  for (let k = 0; k < 2; k++) {
    name = name.replace(/\\(\\|u[0-9a-fA-F]{4}|[nrt\/])/g, (_, esc) => {
      if (esc === '\\') return '\\';
      if (esc === '/') return '/';
      if (esc[0] === 'u') {
        try { return String.fromCharCode(parseInt(esc.slice(1), 16)); } catch (e) { return ''; }
      }
      return ' '; // \n \r \t
    });
  }
  name = name.replace(/[\u0000-\u001F]/g, '');
  return name.trim().slice(0, 60);
}

async function fetchIgProfile(ig) {
  // Devuelve { colors, pic, name } o null. Best-effort con timeouts acotados.
  const user = String(ig || '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 40);
  if (!user) return null;
  const page = await httpsGet('https://www.instagram.com/' + user + '/embed/', 8000);
  const html = page.body.toString('utf8');
  // Verificamos que la página sea realmente del usuario pedido (no un challenge)
  const who = '\\"username\\":\\"' + user.toLowerCase() + '\\"';
  if (!html.toLowerCase().includes(who)) return null;
  const m = html.match(/profile_pic_url.{0,6}?"(https:[^"]+)"/);
  if (!m) return null;
  const picUrl = m[1].replace(/\\/g, '');
  // Solo aceptamos la CDN oficial de Instagram (anti-SSRF)
  if (!/^https:\/\/[a-z0-9.-]*cdninstagram\.com\//i.test(picUrl)) return null;
  const img = await httpsGet(picUrl, 6000);
  if (!String(img.headers['content-type'] || '').startsWith('image/')) return null;
  // (LOTE PRUEBA-PRODUCTO-REAL) full_name con escapes: el nombre real
  // trae \uXXXX (la • de «Posty • Tu community manager») y el [^\\]+
  // viejo cortaba el match entero → nombre vacío y la vía por @ moría
  // en «Contanos el nombre». Mismo patrón que extractIgBiography.
  const nm = html.match(/\\"full_name\\":\\"((?:\\[nrt\\/]|\\u[0-9a-fA-F]{4}|[^"\\])*)\\"/);
  const name = nm ? decodeIgName(nm[1]) : '';
  const tmp = path.join(os.tmpdir(), 'igpic-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.jpg');
  fs.writeFileSync(tmp, img.body);
  try {
    const out = await new Promise((resolve, reject) => {
      execFile('python3', [EXTRACT_COLORS_SCRIPT, tmp], { timeout: 8000 }, (err, stdout) => {
        if (err) return reject(err);
        resolve(String(stdout || '').trim());
      });
    });
    const cols = out.split(/\s+/).filter((c) => /^#[0-9A-F]{6}$/.test(c));
    return {
      colors: cols.length ? cols : null,
      pic: 'data:image/jpeg;base64,' + img.body.toString('base64'),
      name,
    };
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
}
// ---------- Prueba en 1 campo: prefill por @ de Instagram ----------
// (LOTE L1 · CAPTIONS-IG) ¿El HTML del embed trae posteos que parseEmbedPosts
// pueda leer? El marcador es el mismo que ancla el parser: un nodo
// __typename GraphImage/GraphVideo/GraphSidecar, con comillas planas o
// escapadas (el SSR las trae escapadas: \"__typename\":\"GraphImage\"). El
// shell JS que sirve Instagram a un UA de navegador no trae ninguno.
function embedHtmlHasPosts(html) {
  return typeof html === 'string' && /__typename\\?":\\?"Graph(?:Image|Video|Sidecar)/.test(html);
}

// Devuelve el HTML crudo de la página embed del perfil, o null si el perfil
// no existe, es privado o Instagram devuelve otra cosa (mismo chequeo de
// identidad que fetchIgProfile). No descarga la foto: solo el HTML.
// (LOTE L1 · CAPTIONS-IG) Dos intentos, en orden: primero con UA de crawler,
// que sirve la variante SSR con los posteos embebidos (se acepta solo si
// trae posteos legibles —si Instagram deja de servir SSR a crawlers, ese
// intento se descarta—); si no, con el UA actual (IG_UA), comportamiento de
// hoy, que se acepta con el chequeo de identidad de siempre. Nunca se
// devuelve peor que hoy: el fallback es exactamente el fetch anterior.
async function fetchIgEmbedHtml(ig) {
  const user = String(ig || '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 40);
  if (!user) return null;
  // Verificamos que la página sea realmente del usuario pedido (no un challenge)
  const who = '\\"username\\":\\"' + user.toLowerCase() + '\\"';
  const attempts = [
    { headers: { 'User-Agent': IG_CRAWLER_UA, 'Accept': 'text/html,application/xhtml+xml' }, needPosts: true },
    { headers: null, needPosts: false },
  ];
  for (const a of attempts) {
    let page;
    try {
      page = await httpsGet('https://www.instagram.com/' + user + '/embed/', 8000, a.headers);
    } catch (e) {
      continue;
    }
    const html = page.body.toString('utf8');
    if (!html.toLowerCase().includes(who)) continue;
    if (a.needPosts && !embedHtmlHasPosts(html)) continue;
    return html;
  }
  return null;
}

// (LOTE TIC-FUENTE) HTML crudo de la PÁGINA del perfil, o null.
// La página del perfil es la única fuente que refleja el verificado tal
// como lo ve el usuario en Instagram: el embed dice is_verified:false
// para @posty.communitymanager aunque su página diga true (verificado
// 1/11 en vivo: página true 1 vez con identidad por username+bio; embed
// false 7 veces; API oficial false). Mismo patrón que fetchIgEmbedHtml
// (httpsGet con IG_UA, 8 s, chequeo de identidad), pero la página usa
// comillas planas ("username":"x") además de escapadas: se aceptan ambas.
// Solo la usa homeProfileReadAndStore, en cadencia de refresh del
// snapshot — nunca por render ni por auditoría.
async function fetchIgProfilePageHtml(ig) {
  const user = String(ig || '').replace(/[^A-Za-z0-9._]/g, '').slice(0, 40);
  if (!user) return null;
  let page;
  try {
    // Los headers importan: sin Accept: text/html Instagram sirve una
    // variante liviana SIN el bloque del perfil (708 KB, 0 is_verified);
    // con el juego exacto probado en vivo sirve la página completa
    // (838 KB, is_verified presente). No cambiar sin re-verificar.
    page = await httpsGet('https://www.instagram.com/' + user + '/', 8000,
      { 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8' });
  } catch (e) {
    return null;
  }
  const html = page.body.toString('utf8');
  const low = html.toLowerCase();
  const whoPlain = '"username":"' + user.toLowerCase() + '"';
  const whoEsc = '\\"username\\":\\"' + user.toLowerCase() + '\\"';
  if (!low.includes(whoPlain) && !low.includes(whoEsc)) return null;
  return html;
}

// (v363) Corte por palabra (mismo criterio que analysis-engine.js):
// nunca amputa una palabra cuando existe un límite razonable.
function cutWords(text, max) {
  const s = String(text == null ? '' : text);
  const m = Math.floor(Number(max) || 0);
  if (m <= 0) return '';
  if (s.length <= m) return s;
  if (m === 1) return '…';
  const limit = m - 1;
  let cut = s.slice(0, limit);
  const idx = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), cut.lastIndexOf('\t'));
  if (idx > 0) cut = cut.slice(0, idx);
  cut = cut.replace(/[\s.,;:!?…·—–-]+$/u, '');
  if (!cut) cut = s.slice(0, limit).replace(/\s+$/u, '');
  return cut + '…';
}

// Extrae la biografía del HTML del embed (mismo patrón de JSON escapado que
// full_name en fetchIgProfile). Solo acepta escapes conocidos (\n \r \t \/
// \uXXXX) dentro del valor: así el match se detiene en el PRIMER cierre \" y
// no se come el resto del HTML. Devuelve '' si no hay biografía.
function extractIgBiography(html) {
  const m = String(html || '').match(/\\"biography\\":\\"((?:\\[nrt\\/]|\\u[0-9a-fA-F]{4}|[^"\\])*)\\"/);
  if (!m) return '';
  let decoded = m[1]
    .replace(/\\([nrt])/g, ' ')
    .replace(/\\\//g, '/')
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => {
      try { return String.fromCharCode(parseInt(h, 16)); } catch (e) { return ''; }
    })
    .replace(/[\u0000-\u001F]/g, '');
  // (LOTE GLASS) La bio del embed puede venir con entidades HTML
  // (&#x2022; •, &#064; @): decodificarlas acá para que el snapshot
  // nazca limpio; el render vuelve a decodificar por si el snapshot
  // viejo todavía las trae (decodificar dos veces texto limpio no
  // cambia nada).
  try {
    let _prev = null;
    for (let _i = 0; _i < 3 && decoded !== _prev; _i++) {
      _prev = decoded;
      decoded = decoded
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ''; } })
        .replace(/&#([0-9]+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch (e) { return ''; } })
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    }
  } catch (e) {}
  return cutWords(decoded, 500);
}

// Keywords → una de las 25 CATEGORIES. Orden: primero las más específicas
// (barberia antes que bar, cafeteria antes que gastronomia genérica).
const CATEGORY_KEYWORDS = [
  [/caf[eé]|coffee|cafeter[ií]a|barista|tostadur[ií]a|espresso|cappuccino|latte|pasteler[ií]a|panader[ií]a|brunch|medialuna|churro|desayuno|merienda/i, 'cafeteria'],
  // (v235) "peluquería canina" salió de esta fila: es mascotas, no barbería.
  [/peluquer[ií]a|barber[ií]a|\bbarber\b|corte de pelo/i, 'barberia'],
  [/\bbar\b|pub|cocteler[ií]a|cocktail|trago|cervecer[ií]a|birra|\bvino\b|vinoteca/i, 'bar'],
  // (v235) entrenador personal / preparador físico / entrenamiento: fitness.
  [/gimnasio|fitness|\bgym\b|entreno|entrenamiento|entrenador|preparador f[ií]sico|crossfit|personal trainer|musculaci[oó]n|yoga|pilates/i, 'fitness'],
  // (v235) muebles ANTES que gastronomía: "muebles de cocina" es hogar,
  // no cocina — la fila específica gana a la genérica de más abajo.
  [/muebler[ií]a|f[aá]brica de muebles|muebles de cocina|muebles a medida/i, 'hogar'],
  [/restaurant|parrilla|pizzer[ií]a|sushi|hamburguesa|comida|empanada|men[uú]|chef|cocina|gastronom|rotiser[ií]a|helader[ií]a|chiviter[ií]a/i, 'gastronomia'],
  [/hotel|hostel|excursi[oó]n|aerol[ií]nea|vacaci[oó]n|posada|caba[nñ]a|apart hotel/i, 'turismo'],
  [/ropa|moda|indumentaria|vestimenta|boutique|streetwear|prenda|tienda de ropa|calzado|zapatilla/i, 'moda'],
  // (v235) bordes \b en uñas/pestañas: "vacunas" y "algunas" NO son uñas.
  [/belleza|beauty|maquillaje|make ?up|est[eé]tica|skincare|\bspa\b|\bu[nñ]as\b|\bpesta[nñ]as\b|depilaci[oó]n|masaje|cosm[eé]tica/i, 'belleza'],
  // (v235) peluquería canina, baño canino, pet shop y vacunas: mascotas.
  [/mascota|perr[oa]|gat[oa]|veterinari[oa]|vacunas|peluquer[ií]a canina|ba[ñn]o canino|pet ?shop|\bpet\b|guarder[ií]a canina/i, 'mascotas'],
  [/odontolog|cl[ií]nica|kinesiolog|nutricionista|psic[oó]log|m[eé]dic[oa]|salud dental|fisioterapia|optica/i, 'salud'],
  [/mueble|muebler[ií]a|colch[oó]n|blanquer[ií]a|\bhogar\b/i, 'hogar'],
  // (v235) construcción/obra: constructora es inmobiliaria, no 'otro'.
  [/inmobiliaria|real estate|propiedad|alquiler|departamento|terreno|tasaci[oó]n|constructora|construcci[oó]n|\bobras\b|desarrollos inmobiliarios|reformas integrales/i, 'inmobiliaria'],
  [/concesionaria|veh[ií]culo|taller mec[aá]nico|repuesto|\bmoto\b|neum[aá]tico|gomer[ií]a/i, 'autos'],
  [/escuela|colegio|universidad|curs[ao]s|clases|academia|instituto|educaci[oó]n|taller de/i, 'educacion'],
  [/hotel|hostel|excursi[oó]n|aerol[ií]nea|vacaci[oó]n|posada|caba[nñ]a|apart hotel/i, 'turismo'],
  [/casamiento|boda|quince|fiesta de 15|\bdj\b|sal[oó]n de|organizaci[oó]n de eventos|catering/i, 'eventos'],
  [/software|celular|smartphone|iphone|inform[aá]tica|computaci[oó]n|desarrollo web|programaci[oó]n|desarrollo de apps|aplicaciones m[oó]viles|apps m[oó]viles/i, 'tecnologia'],
  [/interiorismo|diseño de interiores|diseno de interiores|decoraci[oó]n de interiores/i, 'deco'],
  [/joyer[ií]a|relojer[ií]a|\boro\b|plater[ií]a|anillo/i, 'joyeria'],
  [/fotograf|photography|retrato|estudio fotogr[aá]fico/i, 'fotografia'],
  [/abogad|contad[oó]r|arquitecto|ingeniero|escribano|estudio jur[ií]dico|consultora/i, 'profesionales'],
  // (v235) vivero/plantas: flores, no 'otro'.
  [/flores|florer[ií]a|florister[ií]a|vivero|plantas|macetas|suculentas|jardiner[ií]a/i, 'flores'],
  [/plomero|electricista|alba[nñ]il|carpintero|limpieza|fumigaci[oó]n|reparaci[oó]n|servicio t[eé]cnico/i, 'servicios'],
  [/viajes|agencia de viajes/i, 'viajes'],
  [/tatuaje|tattoo|galer[ií]a|m[uú]sic[oa]|banda|\barte\b|artista/i, 'arte'],
];
// Mapea texto libre (biografía + nombre) a una categoría válida. Si nada
// matchea, devuelve 'otro'.
function categoryFromText(text) {
  const t = String(text || '');
  // (v235) La peluquería CANINA es mascotas, no belleza: esta guarda va
  // ANTES del atajo de makeup (cuya regex incluye "peluquer").
  if (/peluquer[ií]a canina|ba[ñn]o canino|pet ?shop/i.test(t)) return 'mascotas';
  // La palabra ESPECÍFICA manda sobre la familia genérica: una bio que dice
  // maquillaje/make-up es belleza (y el subrubro makeup lo resuelve
  // demoSubcat), aunque también mencione "peluquería" al pasar. Solo una
  // barbería declarada (barbero/barba) le gana a esa regla.
  if (MAKEUP_RE.test(t) && !/barber|barba/i.test(t)) return 'belleza';
  // (v192) Un servicio de contenido / community manager NO es "tecnología"
  // aunque su bio diga "app" o "celular" (así se contaminó la semana de
  // @posty.hacetodo: reparación de celulares para un CM). Vende contenido,
  // comunidad y ventas: su base es 'profesionales' y demoSubcat le da los
  // temas de 'contenido'. Y la palabra "app" sola ya no categoriza en la
  // tabla de abajo: hoy la tiene cualquier negocio (pedidos, turnos...).
  if (CONTENIDO_SERVICE_RE.test(t)) return 'profesionales';
  for (const [re, cat] of CATEGORY_KEYWORDS) {
    if (re.test(t)) return cat;
  }
  return 'otro';
}

// ---------- Render con streaming: emite cada PNG a medida que aparece ----------
// Variante de renderSpecPngs para el endpoint SSE: el python corre en segundo
// plano y hacemos poll del runDir cada ~400ms. Cuando post-{i}.png aparece y
// su tamaño queda estable ≥400ms (ya no lo está escribiendo el render), se
// llama a onPng(i, buf) en orden de índice. Resuelve { bufs, runDir } como
// renderSpecPngs. Si el render falla a mitad de camino, rechaza.
async function renderSpecPngsStream(specPosts, colors, onPng, deadlineMs) {
  if (!pythonAvailable()) throw new Error('Generador no disponible en este momento');
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posta-spec-'));
  const specPath = path.join(runDir, 'spec.json');
  fs.writeFileSync(specPath, JSON.stringify({ fonts_dir: FONTS_DIR, colors: demoColors(colors.accent, colors.btn, colors.register), posts: paraRender(specPosts) }));
  let renderErr = null;
  let renderDone = false;
  // NOTA (2026-10-17): se probó partir el render en dos procesos Python
  // en paralelo y en la instancia actual NO ayudó (la CPU es compartida:
  // el trabajo total manda). Queda el proceso único de siempre.
  // (LOTE PRIMER-POSTEO-MEJOR · regla <30 s) deadlineMs: si expira
  // antes de que salgan todos los PNGs, resuelve con los que hay (null
  // para los que faltan) + timedOut: true, en vez de esperar al render
  // completo. El proceso python sigue hasta su timeout (90 s) y el
  // llamador limpia runDir; el render parcial nunca se pierde.
  const renderPromise = runDemoRender([DEMO_SCRIPT, specPath, runDir])
    .then(() => { renderDone = true; }, (e) => { renderErr = e; renderDone = true; });
  try {
    const n = specPosts.length;
    const emitted = new Array(n).fill(false);
    const lastSize = new Array(n).fill(-1);
    let emittedCount = 0;
    const deadlineAt = deadlineMs ? Date.now() + deadlineMs : null;
    let timedOut = false;
    const readBufs = () => specPosts.map((_, i) => {
      if (!emitted[i]) return null;
      try { return fs.readFileSync(path.join(runDir, `post-${i}.jpg`)); } catch (_) { return null; }
    });
    while (emittedCount < n) {
      if (renderErr) throw renderErr; // el render murió: no van a aparecer más PNGs
      if (deadlineAt && Date.now() > deadlineAt) { timedOut = true; break; }
      await new Promise((r) => setTimeout(r, 150));
      for (let i = 0; i < n; i++) {
        if (emitted[i]) continue;
        const p = path.join(runDir, `post-${i}.jpg`);
        let st;
        try { st = fs.statSync(p); } catch (_) { continue; }
        if (!st.isFile() || st.size < 1024) continue;
        if (lastSize[i] === st.size) {
          // Tamaño estable por ≥400ms: el python ya terminó de escribirlo.
          let buf;
          try { buf = fs.readFileSync(p); } catch (_) { continue; }
          emitted[i] = true;
          emittedCount++;
          try { await onPng(i, buf); } catch (_) { /* el consumidor maneja sus errores */ }
        } else {
          lastSize[i] = st.size;
        }
      }
    }
    if (timedOut) return { bufs: readBufs(), runDir, timedOut: true };
    await renderPromise;
    if (renderErr) throw renderErr;
    const bufs = specPosts.map((_, i) => fs.readFileSync(path.join(runDir, `post-${i}.jpg`)));
    return { bufs, runDir, timedOut: false };
  } catch (e) {
    try { fs.rmSync(runDir, { recursive: true, force: true }); } catch (_) {}
    throw e;
  }
}
module.exports = {
  parseMultipart,
  validImageKind,
  checkRateLimit,
  checkTrialAllowed,
  consumeTrialAttempt,
  refundTrialAttempt,
  clientIp,
  generateDemo,
  buildDemoSpec,
  parseEstiloVisual,
  redesignDemo,
  trialPhotoOptions,
  extractColorsFromBuffer,
  extractPaletteFromBuffers,
  extractFeedPaletteFromBuffers,
  feedLuminanceFromBuffers,
  demoColors,
  posterBgLightFor,
  toTu: captions.toTu,
  demoHashtags: captions.demoHashtags,
  // Prueba en 1 campo (prefill + streaming)
  fetchIgEmbedHtml,
  // (LOTE L1 · CAPTIONS-IG) ¿El HTML del embed trae posteos legibles?
  embedHtmlHasPosts,
  fetchIgProfilePageHtml,
  fetchIgProfile,
  decodeIgName,
  extractIgBiography,
  cutWords,
  categoryFromText,
  renderSpecPngs,
  renderSpecPngsStream,
  renderVideoB64, tourScenesFor, esDisenoPoster,
  // (LOTE PRUEBA-SIN-VIDEO-CARO + PRIMER-POSTEO-IMAGEN · REGLA 2) El
  // predicado único de la excepción de apertura en video de la prueba.
  trialVideoAperturaInfo,
  DEMO_TOPICS: captions.DEMO_TOPICS,
  resolveTrialCaption: captions.resolveTrialCaption,
  // (LOTE JUICIO-FINAL) El pase de juicio sobre la pieza terminada de
  // la prueba: veredicto por pieza + salidas de la cadena + registro.
  aplicarJuicioFinalTrial,
  // (LOTE CONTINUIDAD-DE-SERIE) El pase de serie sobre la semana
  // terminada: perfil de continuidad + veredictos + salidas.
  aplicarContinuidadSerieTrial,
  perfilContinuidadSerie,
  fallasContinuidadSerie,
  CONTINUIDAD_SERIE_MOTIVOS,
  // (LOTE VOZ-PROPIA-EN-LA-PRUEBA) Eco de voz por pieza + titular con su frase.
  trialVoiceEcho,
  // (LOTE IDIOMA-POSTEO-MARCA · v922) Idioma en que postea la marca (IG, respaldo web).
  detectBrandLang,
  // (LOTE L2) Decisión honesta del idioma del contenido (nunca cae en
  // silencio al visitante cuando el sitio declara un tercer idioma).
  resolveBrandLangDecision,
  trialMarketCountry,
  // (LOTE PRIMER-POSTEO-MEJOR · 5 mejoras + regla <30 s) Gate, candidatos,
  // reintento en segundo plano y presupuesto duro de generación.
  textLangOf, firstPostGate, pickFirstPostCandidates, scheduleFirstPostRetry,
  // (LOTE IMAGEN-GENERADA-SIN-FOTO-REAL · v960) Prompt de marca, predicado
  // sin-foto-real y generador del primer posteo (inyectado por el server).
  buildNoPhotoBrandPrompt, firstPostNeedsGeneratedImage, generateFirstPostImageIfNeeded,
  primerPosteoGate, logoSupportFor, headlineScaleForTextoFeed,
  FIRST_POST_RENDER_BUDGET_MS, FIRST_POST_VIDEO_BUDGET_MS, FIRST_POST_RETRY_BUDGET_MS,
  raceMsLocal,
  applyVoiceToTopics,
  // (ONBOARDING-SIMPLE · ACT.5) Rotación de la semana de la prueba.
  enforceTopicRotation,
  topicProductKey,
  topicAngleKey,
  topicsConflict,
  capHeadlineWords: captions.capHeadlineWords,
  assignTextModes: captions.assignTextModes,
  captionEndsWithCta: captions.captionEndsWithCta,
  ensureCaptionCtaClose: captions.ensureCaptionCtaClose,
  ensureCaptionCloseForIntent: captions.ensureCaptionCloseForIntent,
  closeTrialCaption,
  appendOfferTerms,
  // (FIX-ENTRADA-PRUEBA) red fail-closed de variables de plantilla
  topicHasTemplateVar,
  dropTemplateVarTopics,
  DEMO_LIMIT_PER_DAY,
  demoLimitPerDay,
  DEMO_ENGINE_V,
  PHOTO_TAGS,
  TEMA_CONFLICTS,
  AUDIENCE_FORBIDDEN_TEMAS,
  PHOTO_WORLD,
  PHOTO_STRONG_TEMAS,
  temasPassGate,
  photoGateCtx,
  urlEsDeProducto,
  webPhotoAdmitida,
  digestVendeProducto,
  photoPassesGate,
  pickPhotoGated,
  pickWebPhoto,
  topicPhotoMatchable,
  posterBgFor,
  treatmentForStyle,
  dishOf,
  demoSubcat,
  pickDemoStyles,
  DESIGN_LANGUAGES,
  designLanguageOf,
  enforceDesignLanguages,
  pickPhotoTagged,
  MAX_FILE_BYTES,
  CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_PHOTOS,
  CATEGORY_COLORS,
  COUNTRIES,
  fetchIgProfile,
};
