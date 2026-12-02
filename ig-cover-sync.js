'use strict';
// ig-cover-sync.js — Portada espejo de Instagram (LOTE PORTADA-ESPEJO).
//
// Defecto que corrige (dueño, 2026-12-01 22:51): el dueño cambió en
// Instagram la portada de un reel ya publicado (eligió otro momento del
// video como tapa de la grilla) y la grilla de Posty siguió mostrando el
// principio del video. Causa raíz: la celda de un posteo publicado con
// fila local se pinta SIEMPRE con material local — la portada extraída
// del video al crearlo (posts.cover_path) o, sin portada, el primer
// frame que el navegador pinta del <video preload="metadata"> — y el
// recent del snapshot con el mismo shortcode se descarta en la
// composición de la grilla (dedupe por shortcode en homeGridCompose).
// La portada vigente de Instagram nunca llegaba a la celda.
//
// Regla del espejo: para un posteo de video YA PUBLICADO, la portada
// que manda es la de Instagram — el thumbnail_url que la API oficial
// devuelve para ese media es la tapa que el dueño eligió en IG para su
// grilla (verificado en vivo con el reel 844 de la cuenta 12: tras el
// cambio del dueño, el thumbnail vigente muestra la escena elegida,
// «Conectás tu Instagram.», no el título de apertura que la app seguía
// pintando). Este módulo sincroniza esa portada a la fila local:
// posts.ig_cover_path (copia LOCAL en /media — las URLs de la CDN de
// IG expiran y no se hotlinkean, mismo criterio que los recents) +
// posts.ig_cover_src (la URL remota vigente, para detectar el cambio:
// solo se re-localiza cuando Instagram devuelve otra).
//
// Cadencia (decisión del lote): la sincronización corre dentro del
// refresco del perfil de la home (homeProfileReadAndStore), que ya lee
// la media oficial con thumbnail_url (ig-media.fetchOfficialMedia) y
// ya corre al abrir Inicio (vía /api/home/live-grid), con el
// pull-to-refresh y al vencer el snapshot (24 h). Costo agregado casi
// nulo: ninguna llamada nueva a la API; solo se descargan las
// miniaturas cuyo thumbnail_url CAMBIÓ desde la última sincronización.
// El dueño no hace nada manual en la app: cambia la portada en
// Instagram, abre Posty, y la grilla la refleja.
//
// Alcance: SOLO posteos publicados de video/reel con permalink. Lo no
// publicado no se toca (su portada es la local de siempre, incluida la
// que el dueño elige en la app con el selector de cuadros). Fotos y
// carruseles no tienen «portada elegible» en IG: su miniatura oficial
// es la propia imagen (o la primera lámina), que ya es lo que la fila
// local muestra — fuera de alcance a propósito.
//
// Fail-safe total: cualquier fallo (sin filas, API sin datos,
// localización caída) deja la fila como estaba y la grilla pinta el
// material local de siempre. Nunca lanza, nunca borra una portada ya
// sincronizada por una lectura vacía.

const feedAudit = require('./feed-audit');

// Shortcode desde el permalink oficial: /p/{sc}/, /reel/{sc}/, /tv/{sc}.
// La misma llave de dedupe que usa el resto del espejo (ig-media,
// homeGridCompose): sin shortcode no hay pareja confiable.
function shortcodeFromPermalink(url) {
  try {
    const m = /\/(p|reel|tv)\/([A-Za-z0-9_-]+)/.exec(String(url || ''));
    return m ? m[2] : null;
  } catch (e) { return null; }
}

// Localización por defecto: la de la casa para miniaturas de IG
// (feedAudit.localizeTrialPhotos muta profile.photos a rutas /media y
// descarta lo que no es imagen de verdad). Inyectable para tests.
async function localizeDefault(urls, handle, mediaDir) {
  const prof = { handle: handle || 'ig', photos: urls.slice() };
  await feedAudit.localizeTrialPhotos(prof, mediaDir);
  return prof.photos;
}

// Sincroniza las portadas IG de los posteos publicados de video del
// usuario contra los ítems oficiales ya leídos (mapMediaItem de
// ig-media: { type:'GraphVideo', shortcode, thumb }). Devuelve el
// conteo de lo hecho; opts: { mediaDir, handle, localize }.
async function syncPublishedCovers(db, uid, officialItems, opts) {
  const stats = { seen: 0, matched: 0, updated: 0, fresh: 0, failed: 0 };
  try {
    if (!db || !uid || !Array.isArray(officialItems)) return stats;
    const o = opts || {};
    if (!o.mediaDir) return stats;
    const videos = officialItems.filter((it) => it && it.type === 'GraphVideo' && it.shortcode && it.thumb);
    if (!videos.length) return stats;
    stats.seen = videos.length;
    let rows = [];
    try {
      rows = db.prepare(`SELECT id, ig_permalink, ig_cover_src FROM posts WHERE user_id = ? AND status = 'published' AND media_type IN ('video','reel','reels')`).all(uid);
    } catch (e) { return stats; }
    const byCode = new Map();
    for (const r of (rows || [])) {
      const sc = shortcodeFromPermalink(r && r.ig_permalink);
      if (sc && !byCode.has(sc)) byCode.set(sc, r);
    }
    if (!byCode.size) return stats;
    const localize = (typeof o.localize === 'function') ? o.localize : localizeDefault;
    for (const it of videos) {
      const row = byCode.get(String(it.shortcode));
      if (!row) continue;
      stats.matched++;
      // Sin cambio en la URL remota, la copia local ya es la vigente:
      // no se re-descarga nada (el thumbnail_url cambia cuando el
      // dueño cambia la portada; la firma de la CDN puede rotar sin
      // cambiar la imagen — en ese caso se re-localiza una vez y la
      // nueva URL queda como vigente, sin costo recurrente).
      if (String(row.ig_cover_src || '') === String(it.thumb)) { stats.fresh++; continue; }
      try {
        const out = await localize([String(it.thumb)], o.handle || 'ig', o.mediaDir);
        const local = out && out[0];
        if (local && String(local).indexOf('/media/') === 0) {
          db.prepare('UPDATE posts SET ig_cover_path = ?, ig_cover_src = ? WHERE id = ?')
            .run(String(local), String(it.thumb), row.id);
          stats.updated++;
        } else { stats.failed++; }
      } catch (e) { stats.failed++; }
    }
  } catch (e) { /* la portada espejo nunca rompe el refresco de la home */ }
  return stats;
}

module.exports = { syncPublishedCovers, shortcodeFromPermalink };
