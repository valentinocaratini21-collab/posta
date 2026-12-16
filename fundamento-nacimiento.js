'use strict';
// FUNDAMENTO-NACIMIENTO (Juli, 2026-12-16 — puerta M371, línea 2170).
//
// Origen medido en producción: la cuenta 161 (La Vita) nació como
// espacio con category='otro', description/goal vacíos y zona
// America/New_York por idioma; las altas 162/163/164 nacieron trial
// sin IG, sin fundamento y con 0 posteos, invisibles en el Conserje
// (clase null) hasta vencer; la 165 generó su primer posteo a los
// 52 min del alta con description/goal vacíos y rubro cruzado.
// Este módulo es el predicado único de nacimiento: fundamento vacío,
// clase al nacer (casa/espacio/test/real), freno del primer posteo
// (≥1 h del alta y nada desde fundamento vacío), zona por país y el
// barrido de rescate (email T1-b pidiendo @/web antes de las 48 h,
// con catch-up único hasta 7 días para las altas ya vencidas en
// silencio). Puro donde se puede: el barrido recibe el envío por
// dependencia para testearse sin red.

const PAIS_ZONA = {
  AR: 'America/Argentina/Buenos_Aires', UY: 'America/Montevideo',
  US: 'America/New_York', CA: 'America/Toronto',
  MX: 'America/Mexico_City', BR: 'America/Sao_Paulo',
  CL: 'America/Santiago', CO: 'America/Bogota', PE: 'America/Lima',
  PY: 'America/Asuncion', BO: 'America/La_Paz', EC: 'America/Guayaquil',
  VE: 'America/Caracas', PA: 'America/Panama', CR: 'America/Costa_Rica',
  DO: 'America/Santo_Domingo', GT: 'America/Guatemala',
  SV: 'America/El_Salvador', HN: 'America/Tegucigalpa',
  NI: 'America/Managua', CU: 'America/Havana', PR: 'America/Puerto_Rico',
  ES: 'Europe/Madrid', GB: 'Europe/London', PT: 'Europe/Lisbon',
  FR: 'Europe/Paris', DE: 'Europe/Berlin', IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam', BE: 'Europe/Brussels',
};

// La zona nace del PAÍS del negocio, nunca del idioma de la
// superficie (el hueco exacto de 161: ES→Asunción / EN→Nueva York).
function zonaDePais(country) {
  const c = String(country || '').trim().toUpperCase();
  return PAIS_ZONA[c] || '';
}

const DOMINIOS_TEST = [
  'posta.interno', // espacios del dueño (161 incluida)
  'postyhacetodo.com', 'postahacetodo.com', 'postatest.com',
  'bambooty.test', 'guest.invalid', 'gestyofficemanager.com',
  'test.com', 'example.com',
];
function esEmailTest(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e || !e.includes('@')) return false;
  return DOMINIOS_TEST.includes(e.split('@').pop());
}

// Clasificación al nacer, derivada (sin columna nueva): la casa y
// los espacios no son clientes, el test no es churn, el resto es
// real. La usa el evento account_created y el filtro de churn
// (15 → los reales que queden, meta ≤3).
function claseAlNacer({ email, igUsername, isSpace, isHouse, isGuest } = {}) {
  const ig = String(igUsername || '').replace(/^@+/, '').trim().toLowerCase();
  if (isHouse || ig === 'posty.communitymanager' || ig === 'postycommunitymanager') return 'casa';
  if (isSpace) return 'espacio';
  if (isGuest || esEmailTest(email)) return 'test';
  return 'real';
}

const texto = (v) => String(v == null ? '' : v).trim();
function tieneProducto(fuente) {
  if (!fuente || typeof fuente !== 'object') return false;
  if (texto(fuente.producto_estrella).length >= 3) return true;
  if (texto(fuente.producto).length >= 3) return true;
  for (const k of ['productos', 'servicios', 'oferta', 'items']) {
    const v = fuente[k];
    if (Array.isArray(v) && v.some((x) => texto(typeof x === 'string' ? x : (x && (x.nombre || x.name || x.titulo))).length >= 3)) return true;
    if (typeof v === 'string' && v.trim().length >= 3) return true;
  }
  return false;
}

// Fundamento vacío = TODO vacío a la vez (AND, no OR): rubro sin
// definir, sin descripción que ancle, sin objetivo y sin producto
// en ADN ni digest. Un negocio real con descripción corta pero
// producto en el digest pasa; category='otro' sola no frena.
function fundamentoVacioDe({ profile, dna, digest } = {}) {
  const p = profile || {};
  const cat = texto(p.category).toLowerCase();
  const sinRubro = !cat || cat === 'otro';
  const sinDescripcion = texto(p.description).length < 20;
  const sinObjetivo = !texto(p.goal) && !texto(p.monthly_goal);
  const sinProducto = !tieneProducto(dna) && !tieneProducto(digest);
  return sinRubro && sinDescripcion && sinObjetivo && sinProducto;
}

function parseCreatedMs(v) {
  if (typeof v === 'number' && v > 0) return v;
  const s = texto(v);
  if (!s) return 0;
  const t = Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? t : 0;
}

const UNA_HORA_MS = 3600 * 1000;
// Freno del PRIMER posteo: antes de 1 h del alta no sale nada (la
// preparación sí: borradores), y desde fundamento vacío no sale el
// primero aunque pase la hora. Con un publicado encima, este freno
// ya no aplica (161 publica editado a mano; su fundamento se
// completa como dato, no se le corta la tienda).
function frenoPrimerPosteo({ createdAtMs, nowMs, publicados, fundamentoVacio } = {}) {
  if (Number(publicados) > 0) return null;
  const ahora = Number(nowMs) || Date.now();
  const alta = Number(createdAtMs) || 0;
  if (alta && ahora - alta < UNA_HORA_MS) {
    return { codigo: 'primer_posteo_1h', motivo: 'primer posteo retenido: todavía no pasó 1 h desde el alta (se prepara, no sale)' };
  }
  if (fundamentoVacio) {
    return { codigo: 'fundamento_vacio', motivo: 'primer posteo retenido: fundamento vacío (rubro, descripción, objetivo y producto sin cargar) — completar la ficha o conectar el Instagram antes de publicar' };
  }
  return null;
}

// Estado de nacimiento leído de la DB (server/scheduler/conserje).
// Fail-open: ante error de lectura devuelve freno null — la puerta
// frena ante el vacío probado, no ante su propio fallo.
function estadoNacimiento(db, uid, nowMs) {
  const out = { freno: null, fundamentoVacio: false, publicados: 0, clase: 'real', user: null, profile: null };
  try {
    const u = db.prepare('SELECT id, email, lang, plan_status, created_at, is_guest FROM users WHERE id = ?').get(uid);
    if (!u) return out;
    out.user = u;
    let prof = {};
    try { prof = db.prepare('SELECT business_name, category, description, goal, monthly_goal, ig_username, ig_connected FROM profiles WHERE user_id = ?').get(uid) || {}; } catch (e) {}
    out.profile = prof;
    let dna = {};
    try {
      const r = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(uid);
      if (r && r.dna_json) dna = JSON.parse(r.dna_json) || {};
    } catch (e) {}
    let digest = null;
    try { digest = require('./client-digest').getStoredDigest(db, uid); } catch (e) {}
    out.fundamentoVacio = fundamentoVacioDe({ profile: prof, dna, digest });
    try {
      const c = db.prepare(`SELECT COUNT(*) AS c FROM posts WHERE user_id = ? AND status = 'published'
        AND COALESCE(media_type, '') != 'story'`).get(uid);
      out.publicados = Number(c && c.c) || 0;
    } catch (e) {}
    let isSpace = false;
    try { isSpace = !!db.prepare('SELECT 1 AS x FROM login_spaces WHERE space_user_id = ? LIMIT 1').get(uid); } catch (e) {}
    out.clase = claseAlNacer({ email: u.email, igUsername: prof.ig_username, isSpace, isGuest: !!u.is_guest });
    out.freno = frenoPrimerPosteo({
      createdAtMs: parseCreatedMs(u.created_at),
      nowMs: Number(nowMs) || Date.now(),
      publicados: out.publicados,
      fundamentoVacio: out.fundamentoVacio,
    });
  } catch (e) { /* fail-open */ }
  return out;
}

// Rescate T1-b: alta real sin IG conectado o con fundamento vacío,
// sin ningún publicado, entre 2 h y 7 días del alta (la ventana
// normal cierra antes de las 48 h con el barrido horario; el
// catch-up hasta 7 días levanta a las que ya quedaron en silencio,
// 162/163/164). Un solo email por cuenta (nudges.kind), reclamo
// insertado ANTES de enviar: jamás duplicado.
function candidatosRescate(db, nowMs) {
  const ahora = Number(nowMs) || Date.now();
  let rows = [];
  try {
    rows = db.prepare(`
      SELECT u.id, u.email, u.lang, u.created_at,
             p.business_name, p.category, p.description, p.goal, p.monthly_goal,
             p.ig_username, p.ig_connected
      FROM users u LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.plan_status = 'trial' AND COALESCE(u.is_guest, 0) = 0
        AND NOT EXISTS (SELECT 1 FROM posts po WHERE po.user_id = u.id AND po.status = 'published')
        AND NOT EXISTS (SELECT 1 FROM nudges n WHERE n.user_id = u.id AND n.kind = 'fundamento_rescate')
        AND NOT EXISTS (SELECT 1 FROM login_spaces ls WHERE ls.space_user_id = u.id)
      ORDER BY u.id ASC LIMIT 200`).all();
  } catch (e) { return []; }
  return rows.filter((r) => {
    if (esEmailTest(r.email)) return false;
    const edad = ahora - parseCreatedMs(r.created_at);
    if (!(edad >= 2 * UNA_HORA_MS && edad <= 7 * 24 * UNA_HORA_MS)) return false;
    const sinIg = !Number(r.ig_connected);
    let dna = {};
    try {
      const d = db.prepare('SELECT dna_json FROM business_dna WHERE user_id = ?').get(r.id);
      if (d && d.dna_json) dna = JSON.parse(d.dna_json) || {};
    } catch (e) {}
    let digest = null;
    try { digest = require('./client-digest').getStoredDigest(db, r.id); } catch (e) {}
    const vacio = fundamentoVacioDe({ profile: r, dna, digest });
    return sinIg || vacio;
  });
}

async function barridoRescate(db, { nowMs, send } = {}) {
  const cands = candidatosRescate(db, nowMs);
  let enviados = 0;
  for (const r of cands) {
    try {
      db.prepare(`INSERT INTO nudges (user_id, kind) VALUES (?, 'fundamento_rescate')`).run(r.id);
    } catch (e) { continue; }
    try {
      const ok = send ? await send(r) : false;
      if (ok) enviados++;
      else console.log(`[fundamento-rescate] email no confirmado para usuario ${r.id} (reclamo registrado, no se duplica)`);
    } catch (e) {
      console.error('[fundamento-rescate] envío usuario', r.id, e && e.message);
    }
  }
  if (enviados) console.log(`[fundamento-rescate] ${enviados} email(s) T1-b enviados`);
  return { candidatos: cands.length, enviados };
}

module.exports = {
  PAIS_ZONA, zonaDePais, DOMINIOS_TEST, esEmailTest, claseAlNacer,
  fundamentoVacioDe, parseCreatedMs, frenoPrimerPosteo,
  estadoNacimiento, candidatosRescate, barridoRescate, UNA_HORA_MS,
};
