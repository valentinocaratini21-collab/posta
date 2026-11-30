/* chunk-conserje.js — Lazy chunk de Posty.
 * Se carga bajo demanda vía loadChunk('conserje') desde app.js (NO va con <script> en index.html).
 * Es un <script> clásico: comparte el scope global con app.js; las funciones declaradas
 * acá quedan disponibles como globales una vez cargado el chunk.
 * REGLA: no agregar top-level let/const/var con nombres que ya existan en app.js u otro chunk
 * (duplicar un let/const entre scripts clásicos es SyntaxError).
 * Versión del archivo: ?v=PLACEHOLDER — la reemplaza el coordinador al armar el zip.
 */

/* ---------- 🧑‍💼 Conserje — la revisión de la noche (solo el dueño) ---------- */
// Ruta #/app/conserje. Gate: token de admin (el mismo ADMIN_TOKEN del servidor).
// Valentino + Posty revisan juntos, DE NOCHE (19:00–00:00), los posteos DEL
// DÍA SIGUIENTE y deciden qué posteo va en cada perfil. La revisión es una
// capa extra del dueño: nunca publica por sí sola y nunca veta el ritual
// del cliente de las 9:00. La ficha de cada cliente está en su detalle,
// ahí mismo donde se decide.
var conserjeEstado = { datos: null, vistaId: null, notaGuardada: null, pedidosVoz: null, pedidoAbierto: 0, pedidosSubir: null, pedidoSubirAbierto: 0, conteos: null, eventos: null, numeros: null, alertas: null, emails: null, vivo: null, focoUid: null };
// (v849) Deep link de la push de cambio de posteo: #/app/conserje?user=<uid>
// abre el detalle de ese cliente. Parser puro: 0 si no hay ?user= válido.
// Un uid que no está en la revisión de esa noche no abre nada (fail-soft:
// vistaId se resetea al cargar y el conserje cae en la lista).
function conserjeUserFromHash(hash) {
  try {
    const h = String(hash || '');
    const q = h.split('?')[1] || '';
    const m = q.split('&').find((p) => p.split('=')[0] === 'user');
    if (!m) return 0;
    const n = Number(decodeURIComponent(m.split('=')[1] || ''));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch (e) { return 0; }
}

// Etiqueta corta para mostrar una decisión ya tomada (solo presentación:
// la decisión guardada sigue siendo 'sale'/'arreglar'/'no_sale'/'pedir').
function conserjeEtiquetaCorta(dec) {
  const d = typeof dec === 'string' ? dec : (dec && dec.decision) || '';
  if (d === 'arreglar') return 'A arreglar';
  if (d === 'sale') return 'Sale así';
  if (d === 'no_sale') return 'No sale';
  if (d === 'pedir') return 'Posty lo arma';
  if (d === 'retenido') return 'Retenido';
  return (dec && dec.etiqueta) || d || '';
}

// Conteo local de la noche: TODOS los clientes de la revisión cuentan,
// también los sin posteo (el resumen del servidor solo cuenta los que
// tienen posteo). Es solo presentación; los endpoints no cambian.
function conserjeConteo(d) {
  const todos = d ? (d.items || []).concat(d.sin_posteo || []) : [];
  const decididos = todos.filter((i) => i.decision).length;
  return { total: todos.length, decididos, todo: todos.length > 0 && decididos === todos.length };
}

// Siguiente cliente pendiente: el siguiente sin decidir DESPUÉS del
// actual en el orden de la lista (atención primero, después el resto,
// después los sin posteo); si no hay ninguno después, el primer pendiente
// de la lista. null si no queda ninguno. Así la revisión se camina de
// arriba abajo sin volver a la lista a buscar el siguiente.
function conserjeSiguientePendiente(d, uidActual) {
  const todos = d ? (d.items || []).concat(d.sin_posteo || []) : [];
  const idx = todos.findIndex((i) => String(i.user_id) === String(uidActual));
  for (let k = idx + 1; k < todos.length; k++) { if (!todos[k].decision) return todos[k]; }
  for (let k = 0; k < todos.length; k++) { if (!todos[k].decision && String(todos[k].user_id) !== String(uidActual)) return todos[k]; }
  return null;
}

function conserjeFechaLinda(fecha) {
  try {
    const d = new Date(String(fecha || '') + 'T12:00:00');
    if (isNaN(d)) return String(fecha || '');
    const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    return dias[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
  } catch (e) { return String(fecha || ''); }
}

function conserjeEtapaDot(etapa) {
  const e = etapa || {};
  const color = e.color === 'rojo' ? '#d64545' : (e.color === 'amarillo' ? '#e8a100' : '#22a06b');
  const label = e.etiqueta || '';
  return '<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--mut)">'
    + '<span style="width:9px;height:9px;border-radius:50%;background:' + color + ';display:inline-block"></span>'
    + esc(label) + '</span>';
}

// (LOTE CONSERJE-FOTO-VIDEO) Un posteo de video se muestra por su
// póster (poster_url del payload), con su marca ▶; sin póster, un
// marcador de video visible y honesto. Nunca un <img> con el .mp4
// (el bloque oscuro con ícono roto de la captura del 14/11) ni un
// hueco oculto en silencio.
function conserjeEsVideo(tipo) { return ['video', 'reel', 'reels'].indexOf(String(tipo || '').toLowerCase()) >= 0; }
function conserjeBadgeVideoHTML() {
  return '<span style="position:absolute;top:5px;left:5px;background:rgba(10,30,51,.75);color:#fff;font-size:11px;border-radius:8px;padding:2px 6px">▶</span>';
}

function conserjeFotoHTML(it, grande) {
  const post = (it && it.post) || null;
  const h = grande ? 240 : 180;
  if (post && conserjeEsVideo(post.media_type)) {
    if (post.poster_url) {
      return '<div style="position:relative;border-radius:14px;overflow:hidden;background:#0A1E33"><img src="' + esc(post.poster_url) + '" alt="" data-cj-img style="width:100%;height:' + h + 'px;object-fit:cover;display:block;cursor:zoom-in">' + conserjeBadgeVideoHTML() + '</div>';
    }
    return '<div style="border-radius:14px;background:#0A1E33;display:flex;flex-direction:column;gap:3px;align-items:center;justify-content:center;height:' + h + 'px;color:#fff;font-size:15px;font-weight:800"><span style="font-size:26px">▶</span>Video</div>';
  }
  const url = post && post.image_url ? post.image_url : '';
  if (url) {
    // (v951) data-cj-img: el click abre la imagen en grande en el mismo
    // lugar (el handler de la tarjeta la atiende antes que data-cj="ver").
    return '<div style="border-radius:14px;overflow:hidden;background:#0A1E33"><img src="' + esc(url) + '" alt="" data-cj-img style="width:100%;height:' + h + 'px;object-fit:cover;display:block;cursor:zoom-in"></div>';
  }
  const ini = String((it && it.business_name) || '?').trim().charAt(0).toUpperCase() || '?';
  return '<div style="border-radius:14px;background:#2793C8;display:flex;align-items:center;justify-content:center;height:' + h + 'px;color:#fff;font-size:44px;font-weight:800">' + esc(ini) + '</div>';
}

// Mini de la revisión (v887 detalle, v906 lista): la foto COMPLETA en
// chiquito (96×96, contain — sin recortar), con el fondo oscuro actual
// detrás. La lista también la usa desde v906; conserjeFotoHTML queda sin
// uso (se conserva: la suite v887 A7 afirma que existe intacta).
function conserjeMiniFotoHTML(it) {
  const post = (it && it.post) || null;
  if (post && conserjeEsVideo(post.media_type)) {
    if (post.poster_url) {
      return '<div style="position:relative;width:96px;height:96px;flex:none;border-radius:12px;overflow:hidden;background:#0A1E33;display:flex;align-items:center;justify-content:center"><img src="' + esc(post.poster_url) + '" alt="" data-cj-img style="width:96px;height:96px;object-fit:contain;display:block;cursor:zoom-in">' + conserjeBadgeVideoHTML() + '</div>';
    }
    return '<div style="width:96px;height:96px;flex:none;border-radius:12px;background:#0A1E33;display:flex;flex-direction:column;gap:2px;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800"><span style="font-size:19px">▶</span>Video</div>';
  }
  const url = post && post.image_url ? post.image_url : '';
  if (url) {
    // (v951) data-cj-img: el click abre la imagen en grande en el mismo lugar.
    return '<div style="width:96px;height:96px;flex:none;border-radius:12px;overflow:hidden;background:#0A1E33;display:flex;align-items:center;justify-content:center"><img src="' + esc(url) + '" alt="" data-cj-img style="width:96px;height:96px;object-fit:contain;display:block;cursor:zoom-in"></div>';
  }
  const ini = String((it && it.business_name) || '?').trim().charAt(0).toUpperCase() || '?';
  return '<div style="width:96px;height:96px;flex:none;border-radius:12px;background:#2793C8;display:flex;align-items:center;justify-content:center;color:#fff;font-size:28px;font-weight:800">' + esc(ini) + '</div>';
}

// El «Ver más» del caption solo aparece si el texto no entra en 3 líneas.
// Fail-soft en vm (document.querySelector puede no existir): try/catch.
function conserjeCapAjustar() {
  try {
    // (v906) La lista tiene UN caption por tarjeta: se ajusta cada par
    // caption/botón dentro de su propia tarjeta. En el detalle el caption
    // no vive dentro de una .card y el fallback document-wide lo cubre.
    const todos = document.querySelectorAll('.cj-cap-txt');
    todos.forEach((txt) => {
      const cardEl = txt.closest ? txt.closest('.card') : null;
      const mas = (cardEl && cardEl.querySelector('[data-cj="cap-mas"]')) || document.querySelector('[data-cj="cap-mas"]');
      if (!txt || !mas) return;
      if (txt.scrollHeight <= txt.clientHeight + 1) mas.style.display = 'none';
    });
  } catch (e) {}
}

// (LOTE VER-EN-EL-FEED · Valentino 13/11 14:51) «Ver en el feed»: la
// grilla espejo del perfil del cliente con ESTE posteo puesto en su
// posición final entre sus posteos reales, para juzgar el conjunto sin
// salir de Conserje. La composición y el orden los arma el servidor con
// las mismas fuentes y el mismo criterio que la home del dueño
// (GET support/conserje/feed); acá solo se rinde lo que vino. El overlay
// vive en document.body, como el visor de imagen (ningún re-render lo
// borra), y cerrar (X, tocar fuera, Escape) vuelve exactamente a la
// tarjeta o al detalle donde estaba: no se decide desde acá — las
// decisiones siguen en la tarjeta, en el detalle y en el visor grande;
// cerrar es un toque y la vista queda intacta detrás. Sin feed real
// (disponible:false) se muestra UNA línea honesta y ninguna celda: el
// feed de un cliente no se inventa.
function conserjeFeedTileHTML(t, inicial) {
  const esRev = !!(t && t.es_revision);
  const tipo = String((t && t.media_type) || '');
  const badge = (tipo === 'video' || tipo === 'reel' || tipo === 'reels')
    ? '<span style="position:absolute;top:6px;left:6px;background:rgba(10,30,51,.75);color:#fff;font-size:11px;border-radius:8px;padding:2px 6px">▶</span>' : '';
  const pin = (t && t.pinned && !esRev)
    ? '<span style="position:absolute;bottom:6px;left:6px;background:rgba(10,30,51,.75);color:#fff;font-size:11px;border-radius:8px;padding:2px 6px">📌 Fijado</span>' : '';
  const chip = esRev
    ? '<span style="position:absolute;bottom:6px;left:6px;background:#FEC14D;color:#0A1E33;font-size:11px;font-weight:800;border-radius:8px;padding:2px 7px">En revisión</span>' : '';
  const ring = esRev ? 'outline:3px solid #FEC14D;outline-offset:-3px;' : '';
  // (LOTE CONSERJE-FOTO-VIDEO) La celda de un posteo de video pinta su
  // póster (poster_url); su img es el .mp4 y jamás va a un <img>. Las
  // celdas de IG ya traen una imagen real en img, también para video.
  const esPostVideo = !!(t && t.kind === 'post' && conserjeEsVideo(tipo));
  const foto = (t && t.poster_url)
    ? '<img src="' + esc(t.poster_url) + '" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">'
    : (t && t.img && !esPostVideo)
      ? '<img src="' + esc(t.img) + '" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">'
      : '<div style="width:100%;height:100%;background:#2793C8;color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800">' + esc(inicial || '?') + '</div>';
  return '<div style="position:relative;aspect-ratio:1/1;overflow:hidden;background:#0A1E33;' + ring + '">' + foto + badge + pin + chip + '</div>';
}

function conserjeFeedHTML(j, negocio) {
  const nombre = (j && (j.name || j.username)) || negocio || 'el cliente';
  const ini = String(negocio || (j && j.username) || '?').trim().charAt(0).toUpperCase() || '?';
  let h = '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">'
    + (j && j.pic ? '<img src="' + esc(j.pic) + '" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;display:block">' : '')
    + '<div style="min-width:0"><div style="font-weight:800;font-size:15.5px;color:#0A1E33">' + esc(nombre) + '</div>'
    + (j && j.username ? '<div style="font-size:12.5px;color:var(--mut)">@' + esc(j.username) + '</div>' : '')
    + '</div></div>';
  if (!j || !j.disponible) {
    return h + '<p style="font-size:14px;line-height:1.6;color:#0A1E33;margin:0">Todavía no tenemos el feed de este cliente para mostrarlo: se arma con la lectura de su Instagram, y acá no lo inventamos.</p>';
  }
  const tiles = Array.isArray(j.tiles) ? j.tiles : [];
  h += '<div class="cj-feed-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:3px">'
    + tiles.map((t) => conserjeFeedTileHTML(t, ini)).join('') + '</div>';
  h += j.revision_encontrada
    ? '<p style="font-size:13px;line-height:1.55;color:#0A1E33;margin:12px 0 0">Así va a quedar su feed: el posteo en revisión es la celda marcada, en el lugar donde va a salir.</p>'
    : '<p style="font-size:13px;line-height:1.55;color:#0A1E33;margin:12px 0 0">Este es su feed hoy; el posteo en revisión todavía no tiene lugar en la grilla.</p>';
  return h;
}

function conserjeFeedAbrir(uid, postId) {
  try {
    conserjeImgGrandeCerrar();
    conserjeFeedCerrar();
    if (!document || !document.body || !document.createElement) return;
    const d = conserjeEstado.datos || {};
    const it = (d.items || []).concat(d.sin_posteo || []).find((x) => String(x.user_id) === String(uid));
    const negocio = (it && it.business_name) || '';
    const over = document.createElement('div');
    over.id = 'cjFeed';
    over.setAttribute('role', 'dialog');
    over.setAttribute('aria-label', 'El posteo en el feed del cliente');
    over.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,30,51,.92);display:flex;align-items:flex-start;justify-content:center;padding:16px;box-sizing:border-box;overflow-y:auto';
    const panel = document.createElement('div');
    panel.style.cssText = 'background:#fff;border-radius:16px;max-width:430px;width:100%;padding:16px;box-sizing:border-box;position:relative';
    panel.innerHTML = '<button type="button" data-cj-feed-cerrar style="position:absolute;top:10px;right:10px;width:40px;height:40px;border-radius:50%;border:0;background:#E2EDF5;color:#0A1E33;font-size:19px;font-weight:800;cursor:pointer;line-height:1">✕</button>';
    const body = document.createElement('div');
    body.id = 'cjFeedBody';
    body.innerHTML = '<div class="d">⏳ Cargando el feed…</div>';
    panel.appendChild(body);
    over.appendChild(panel);
    over.addEventListener('click', (ev) => {
      const tg = ev && ev.target;
      if (tg === over || (tg && tg.getAttribute && tg.getAttribute('data-cj-feed-cerrar') !== null)) conserjeFeedCerrar();
    });
    document.body.appendChild(over);
    conserjeEstado.feedEsc = (ev) => { if (ev && ev.key === 'Escape') conserjeFeedCerrar(); };
    document.addEventListener('keydown', conserjeEstado.feedEsc);
    if (typeof adminApi !== 'function') throw new Error('sin adminApi');
    adminApi('support/conserje/feed?user_id=' + encodeURIComponent(String(uid)) + '&post_id=' + encodeURIComponent(String(postId || '')), 'GET')
      .then((j) => {
        if (!over.parentNode) return; // ya se cerró
        if (!j || !j.ok) { body.innerHTML = '<p style="font-size:14px;line-height:1.6;color:#0A1E33;margin:0">No se pudo cargar el feed. Probá de nuevo.</p>'; return; }
        body.innerHTML = conserjeFeedHTML(j, negocio);
      })
      .catch(() => {
        if (over.parentNode) body.innerHTML = '<p style="font-size:14px;line-height:1.6;color:#0A1E33;margin:0">No se pudo cargar el feed. Probá de nuevo.</p>';
      });
  } catch (e) {}
}

function conserjeFeedCerrar() {
  try {
    if (conserjeEstado.feedEsc) {
      if (document && document.removeEventListener) document.removeEventListener('keydown', conserjeEstado.feedEsc);
      conserjeEstado.feedEsc = null;
    }
    const over = document ? document.getElementById('cjFeed') : null;
    if (over && over.parentNode) over.parentNode.removeChild(over);
  } catch (e) {}
}

// (v951) Visor de imagen en grande, EN EL MISMO LUGAR: el click en una
// imagen de Conserje (portada de la tarjeta, mini del detalle, fotos del
// chat) la abre en grande sobre la vista actual, sin navegar ni perder
// el scroll ni el contexto. Cerrar (X, tocar fuera de la imagen, Escape)
// vuelve exactamente a donde estaba: el overlay vive en document.body
// (fuera de #conserjeCard, así ningún re-render lo borra) y abrir/cerrar
// no toca el scroll de la página. Una imagen a la vez; sin galería.
function conserjeImgGrandeAbrir(src) {
  try {
    conserjeImgGrandeCerrar();
    const url = String(src || '').trim();
    if (!url || !document || !document.body || !document.createElement) return;
    const over = document.createElement('div');
    over.id = 'cjImgGrande';
    over.setAttribute('role', 'dialog');
    over.setAttribute('aria-label', 'Imagen en grande');
    over.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,30,51,.92);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box';
    over.innerHTML = '<img src="' + esc(url) + '" alt="" style="max-width:100%;max-height:86vh;object-fit:contain;border-radius:12px;display:block">'
      + '<button type="button" data-cj-img-cerrar style="position:absolute;top:14px;right:14px;width:44px;height:44px;border-radius:50%;border:0;background:#fff;color:#0A1E33;font-size:22px;font-weight:800;cursor:pointer;line-height:1">✕</button>';
    over.addEventListener('click', (ev) => {
      const tg = ev && ev.target;
      if (tg === over || (tg && tg.getAttribute && tg.getAttribute('data-cj-img-cerrar') !== null)) conserjeImgGrandeCerrar();
    });
    document.body.appendChild(over);
    conserjeEstado.imgGrandeEsc = (ev) => { if (ev && ev.key === 'Escape') conserjeImgGrandeCerrar(); };
    document.addEventListener('keydown', conserjeEstado.imgGrandeEsc);
  } catch (e) {}
}

function conserjeImgGrandeCerrar() {
  try {
    if (conserjeEstado.imgGrandeEsc) {
      if (document && document.removeEventListener) document.removeEventListener('keydown', conserjeEstado.imgGrandeEsc);
      conserjeEstado.imgGrandeEsc = null;
    }
    const over = document ? document.getElementById('cjImgGrande') : null;
    if (over && over.parentNode) over.parentNode.removeChild(over);
  } catch (e) {}
}

function conserjeFichaHTML(f) {
  if (!f || !f.ok) return '';
  const v = f.vende || {};
  const g = f.gusta || {};
  const et = f.etapa || {};
  const est = f.estrategia || {};
  const pp = f.proximo_paso || {};
  const nota = f.nota || {};
  const falta = (f.faltantes || []).length ? '<p style="color:var(--mut);font-size:12px;margin:8px 0 0">Sin registrar todavía: ' + esc(f.faltantes.join(', ').replace(/_/g, ' ')) + '.</p>' : '';
  const paleta = (f.paleta || []).map((p) => '<span title="' + esc(p.hex) + '" style="display:inline-block;width:22px;height:22px;border-radius:7px;background:' + esc(p.hex) + ';border:1px solid var(--line);margin-right:6px"></span>').join('');
  const hist = (f.historial || []).map((h) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><span>' + esc(h.etiqueta) + (h.nota ? ' — ' + esc(h.nota) : '') + '</span><span style="color:var(--mut);white-space:nowrap">' + esc(String(h.fecha_posteo || '').slice(5)) + '</span></div>').join('');
  return '<div class="card" style="padding:16px;margin-top:12px">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="font-size:16px;font-weight:800">Ficha de ' + esc(f.business_name || '') + '</div>' + conserjeEtapaDot(et) + '</div>'
    + '<div style="font-size:13.5px;line-height:1.55;margin-top:8px">'
    + '<div><b>Lo que vende:</b> ' + esc(v.estrella || 'Sin estrella registrada') + (v.rubro ? ' · ' + esc(v.rubro) : '') + '</div>'
    + ((v.productos || []).length ? '<div style="color:var(--mut)">También: ' + esc(v.productos.join(' · ')) + '</div>' : '')
    + (v.diferencial ? '<div style="color:var(--mut)">Diferencial: ' + esc(v.diferencial) + '</div>' : '')
    + (v.objetivo ? '<div style="color:var(--mut)">Quiere: ' + esc(v.objetivo) + '</div>' : '')
    + '<div style="margin-top:8px"><b>Le gusta:</b> ' + esc(g.tono || 'Sin tono registrado') + '</div>'
    + ((g.gustos || []).length ? '<div style="color:var(--mut)">' + esc(g.gustos.join(' · ')) + '</div>' : '')
    + ((g.pidio_cambiar || []).length ? '<div style="color:var(--mut)">Pidió cambiar: ' + esc(g.pidio_cambiar.join(' · ')) + '</div>' : '')
    + '<div style="margin-top:8px"><b>Líneas rojas:</b> ' + ((f.lineas_rojas || []).length ? esc(f.lineas_rojas.join(' · ')) : 'Sin líneas rojas registradas') + '</div>'
    + (paleta ? '<div style="margin-top:8px"><b>Paleta:</b><br>' + paleta + '</div>' : '')
    + '<div style="margin-top:8px"><b>Plan:</b> ' + esc((f.plan && f.plan.plan) || '') + ' · ' + esc((f.plan && f.plan.plan_status) || '') + ' · cliente desde ' + esc((f.plan && f.plan.desde) || '') + '</div>'
    + '<div style="margin-top:8px"><b>Estrategia:</b> ' + (est.linea ? esc(est.linea) : 'Sin estrategia registrada todavía') + '</div>'
    + '<div style="margin-top:4px"><b>Próximo paso:</b> ' + esc(pp.texto || '') + '</div>'
    + '</div>'
    + (hist ? '<div style="margin-top:12px"><div style="font-weight:800;font-size:13.5px">Decisiones de cada noche</div>' + hist + '</div>'
      : '<p style="color:var(--mut);font-size:12.5px;margin:10px 0 0">Todavía no hay decisiones de noche registradas para este cliente.</p>')
    + '<div style="margin-top:12px"><label style="font-size:13px;font-weight:700" for="cjNota">Tu nota (solo vos la ves, una línea)</label>'
    + '<div style="display:flex;gap:8px;margin-top:6px"><input id="cjNota" type="text" maxlength="200" placeholder="Algo que solo vos sabés de este cliente…" value="' + esc(nota.texto || '') + '" style="flex:1;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px">'
    + '<button class="btn btn-secondary" data-cj="nota-guardar" data-user="' + esc(String(f.user_id)) + '">Guardar</button></div>'
    + '<div id="cjNotaMsg" style="font-size:12.5px;color:#14743f;font-weight:700;margin-top:4px">' + (conserjeEstado.notaGuardada === String(f.user_id) ? 'Guardada ✓' : '') + '</div></div>'
    + falta
    + '</div>';
}

// (LOTE PRECIO-ESPECIAL-EN-EL-PASE · ampliación) La caja «Precio»
// también vive en el detalle del cliente de ESTA vista (el conserje
// móvil de la app, la otra pantalla que el dueño toca): el mismo
// endpoint del v1445 (/api/admin/conserje/precio-especial) y las
// mismas palabras que la ficha web — precio efectivo con su
// explicación, fijar o quitar el especial con su motivo, el aviso
// honesto de sincronización pendiente y el registro de cambios.
// Carga y guarda contra el cliente abierto en el detalle.
var conserjePrecioData = null; // { uid, precio }
function conserjePrecioFmt(monto, moneda) {
  const n = Number(monto) || 0;
  if (moneda === 'ARS') return '$' + Math.round(n).toLocaleString('es-AR');
  return 'US$ ' + (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}
function conserjePrecioFecha(iso) { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('es-AR'); }
function conserjePrecioInner() {
  if (!conserjePrecioData || !conserjePrecioData.precio) return '<p style="color:var(--mut);font-size:13px;margin:8px 0 0">Cargando precio…</p>';
  const p = conserjePrecioData.precio;
  const esp = p.especial;
  let lineaBase;
  if (esp && esp.aplica) lineaBase = 'Paga <b>' + conserjePrecioFmt(p.efectivo, p.moneda) + '</b> por mes — <b>precio especial tuyo</b>';
  else if (p.es_fundador) lineaBase = 'Paga <b>' + conserjePrecioFmt(p.efectivo, p.moneda) + '</b> por mes — precio fundador' + (p.descuento ? ' con ' + p.descuento.percent_off + '% off' : '');
  else if (p.descuento) lineaBase = 'Paga <b>' + conserjePrecioFmt(p.efectivo, p.moneda) + '</b> por mes — ' + p.descuento.percent_off + '% off por ' + (p.descuento.fuente === 'codigo' ? 'código' : p.descuento.fuente === 'referidos' ? 'referidos' : p.descuento.fuente === 'espacio' ? 'segundo negocio' : 'invitado') + ' (estándar ' + conserjePrecioFmt(p.estandar, p.moneda) + ')';
  else lineaBase = 'Paga <b>' + conserjePrecioFmt(p.efectivo, p.moneda) + '</b> por mes — precio estándar';
  let out = '<div style="font-size:14px;line-height:1.55;margin-top:8px">💲 ' + lineaBase + '</div>';
  if (esp && !esp.aplica) out += '<div style="font-size:13px;color:#B3261E;font-weight:700;margin-top:6px">⚠ Hay un precio especial en ' + esc(esp.moneda) + ', pero este negocio cobra en ' + esc(p.moneda) + ': no se aplica.</div>';
  if (esp && esp.aplica) out += '<div style="font-size:13px;color:var(--mut);margin-top:4px">Especial: ' + conserjePrecioFmt(esp.monto, esp.moneda) + (esp.en ? ' · fijado el ' + conserjePrecioFecha(esp.en) : '') + (esp.nota ? ' · «' + esc(esp.nota) + '»' : '') + '</div>';
  if (p.pagando && p.sync === 'pendiente') out += '<div style="font-size:13px;color:#B3261E;font-weight:700;margin-top:6px">⚠ Este negocio ya está pagando: el precio especial aplica cuando se re-suscriba.</div>';
  if (p.pagando && esp && esp.aplica && p.sync === 'aplicado') out += '<div style="font-size:13px;color:var(--mut);margin-top:4px">Su suscripción ya cobra este precio.</div>';
  out += '<div style="margin-top:12px"><label style="font-size:13px;font-weight:700" for="cjPrecioMonto">Precio especial (' + (p.moneda === 'ARS' ? '$' : 'US$') + ')</label>'
    + '<div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"><input id="cjPrecioMonto" type="number" min="0" step="' + (p.moneda === 'ARS' ? '1' : '0.01') + '" placeholder="' + conserjePrecioFmt(p.estandar, p.moneda) + '" value="' + (esp && esp.aplica ? esp.monto : '') + '" style="width:150px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px">'
    + '<input id="cjPrecioNota" type="text" maxlength="200" placeholder="Motivo (opcional)" value="' + esc((esp && esp.aplica && esp.nota) || '') + '" style="flex:1;min-width:160px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px"></div>'
    + '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn btn-primary" data-cj="precio-guardar" data-user="' + esc(String(conserjePrecioData.uid)) + '">Guardar precio especial</button>'
    + (esp ? '<button class="btn btn-secondary" data-cj="precio-quitar" data-user="' + esc(String(conserjePrecioData.uid)) + '">Volver al precio estándar</button>' : '')
    + '</div><div id="cjPrecioMsg" style="font-size:12.5px;color:#B3261E;font-weight:700;margin-top:6px"></div></div>';
  const hist = (p.historial || []).slice(0, 5).map((h) => {
    const txt = h.nuevo == null ? 'volvió al precio estándar (estaba en ' + conserjePrecioFmt(h.anterior, h.moneda || p.moneda) + ')'
      : h.anterior == null ? 'precio especial fijado en ' + conserjePrecioFmt(h.nuevo, h.moneda || p.moneda)
      : 'precio especial: ' + conserjePrecioFmt(h.anterior, h.moneda || p.moneda) + ' → ' + conserjePrecioFmt(h.nuevo, h.moneda || p.moneda);
    return '<div style="font-size:12.5px;color:var(--mut);padding:5px 0;border-bottom:1px solid var(--line)">' + esc(conserjePrecioFecha(h.en)) + ' · ' + esc(txt) + (h.nota ? ' · «' + esc(h.nota) + '»' : '') + '</div>';
  }).join('');
  if (hist) out += '<div style="margin-top:10px">' + hist + '</div>';
  return out;
}
function conserjePrecioHTML(it) {
  return '<div class="card" style="padding:16px;margin-top:12px">'
    + '<div style="font-size:16px;font-weight:800">Precio</div>'
    + '<div id="cjPrecioBox" data-uid="' + esc(String(it.user_id)) + '"><p style="color:var(--mut);font-size:13px;margin:8px 0 0">Cargando precio…</p></div>'
    + '</div>';
}
function conserjePrecioPintar() {
  const box = document.getElementById('cjPrecioBox');
  if (!box || !conserjePrecioData) return;
  if (String(box.getAttribute('data-uid')) !== String(conserjePrecioData.uid)) return;
  box.innerHTML = conserjePrecioInner();
}
async function conserjePrecioCargar(uid) {
  if (conserjePrecioData && String(conserjePrecioData.uid) === String(uid) && conserjePrecioData.precio) { conserjePrecioPintar(); return; }
  conserjePrecioData = { uid: Number(uid), precio: null };
  try {
    const j = await adminApi('conserje/precio-especial?user_id=' + Number(uid), 'GET');
    if (j && j.ok && conserjePrecioData && String(conserjePrecioData.uid) === String(uid)) { conserjePrecioData.precio = j.precio; conserjePrecioPintar(); }
  } catch (e) { /* la caja reintenta en la próxima apertura del detalle */ }
}

// (v906) Tarjeta de la LISTA con el diseño aprobado de la variante 1
// (v887), igual que el detalle: foto completa en chiquito a la izquierda,
// caption a la derecha, botones para decidir abajo. La píldora ya NO va
// encima de la foto (tapaba la imagen): vive en línea en el encabezado,
// sin tapar nada. El titular va ARRIBA de la fila, nunca encima de la
// foto. Un toque en la tarjeta abre el detalle; los botones deciden sin
// salir de la lista (mismo data-cj, mismo flujo que el detalle).
function conserjeCardHTML(it, fecha) {
  const p = it.post;
  const dec = it.decision;
  const pillTxt = dec ? conserjeEtiquetaCorta(dec)
    : (it.necesita_atencion ? '⚠ Necesita atención' : '✓ Listo');
  const pillBg = dec ? 'background:#2793C8;color:#fff'
    : (it.necesita_atencion ? 'background:#FEC14D;color:#0A1E33' : 'background:#e7f6ee;color:#14743f');
  const botones = p
    ? '<div style="display:flex;gap:8px;margin-top:12px">'
      + '<button class="btn" style="flex:1;min-height:48px;font-size:15px;background:#14743F;color:#fff" data-cj="decidir" data-decision="sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(fecha || '')) + '">✓ Sale así</button>'
      + '<button class="btn btn-secondary" style="flex:1;min-height:48px;font-size:15px" data-cj="arreglar" data-user="' + esc(String(it.user_id)) + '">✎ Editar</button>'
      + '</div>'
      + '<div style="text-align:center;margin-top:8px"><button type="button" data-cj="decidir" data-decision="no_sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(fecha || '')) + '" style="background:none;border:0;color:#B3261E;font-size:13.5px;font-weight:700;padding:6px 0;cursor:pointer">✕ No sale</button></div>'
      + '<div class="cj-arreglo" style="display:none;margin-top:12px"><label style="font-size:13px;font-weight:700">Qué hay que arreglar</label>'
      + '<textarea class="cj-arreglo-nota" rows="2" placeholder="Ej.: que no hable del precio, que el producto se vea entero" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px;margin-top:6px"></textarea>'
      + '<button class="btn btn-primary" style="margin-top:8px;min-height:48px;font-size:15px" data-cj="decidir" data-decision="arreglar" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(fecha || '')) + '" data-nota="1">Enviar arreglo</button></div>'
    : '';
  return '<div class="card" style="padding:14px;cursor:pointer" data-cj="ver" data-user="' + esc(String(it.user_id)) + '">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap"><div style="font-weight:800;font-size:15px;flex:1;min-width:0">' + esc(it.business_name || '') + '</div>' + conserjeEtapaDot(it.ficha && it.ficha.etapa) + '<span class="pill" style="margin:0;flex:none;' + pillBg + '">' + esc(pillTxt) + '</span></div>'
    + '<div style="font-size:14px;font-weight:700;margin-top:10px;line-height:1.35">' + esc(p ? p.titulo : 'Sin posteo para mañana') + '</div>'
    + (p ? '<div style="display:flex;gap:12px;margin-top:10px;align-items:flex-start">' + conserjeMiniFotoHTML(it)
      + '<div style="flex:1;min-width:0">'
      + (p.caption
        ? '<div class="cj-cap-txt" style="font-size:14px;line-height:1.6;white-space:pre-wrap">' + esc(p.caption) + '</div>'
          + '<button type="button" data-cj="cap-mas" style="background:none;border:0;color:#2793C8;font-size:13px;font-weight:700;padding:4px 0;cursor:pointer">Ver más</button>'
        : '<div style="font-size:13.5px;color:var(--mut)">Sin texto todavía.</div>')
      + '<div style="font-size:13px;color:var(--mut);margin-top:4px">' + esc(p.cuando || 'Mañana · hora por confirmar') + (p.tipo ? ' · ' + esc(p.tipo) : '') + '</div>'
      + '</div></div>' : '')
    + (dec && dec.nota ? '<div style="font-size:12.5px;color:var(--mut);margin-top:8px">' + esc(String(dec.nota).slice(0, 90)) + '</div>' : '')
    + (it.necesita_atencion && it.motivo_atencion ? '<div style="font-size:12.5px;color:#8a6d00;margin-top:6px">' + esc(it.motivo_atencion) + '</div>' : '')
    + botones
    // (VER-EN-EL-FEED) El botón va DENTRO de la tarjeta: el handler
    // delegado resuelve el [data-cj] más cercano (el botón), así que
    // tocarlo abre el feed y NO el detalle.
    + (p ? '<div style="margin-top:10px"><button type="button" class="btn btn-secondary" style="min-height:40px;font-size:13.5px;padding:6px 14px" data-cj="feed" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '">🖼 Ver en el feed</button></div>' : '')
    + '</div>';
}

function conserjeDetalleHTML(it, d) {
  const p = it.post;
  const dec = it.decision;
  const f = it.ficha || {};
  const ig = it.ig_username ? '<a href="https://instagram.com/' + esc(it.ig_username) + '" target="_blank" rel="noopener" style="font-size:13.5px">Ver el feed de ' + esc(it.business_name) + ' →</a>' : '';
  const sig = it.siguiente ? '<div class="card" style="padding:14px;margin-top:12px"><div style="font-size:13px;color:var(--mut)">Siguiente posteo</div><div style="font-weight:700;margin-top:2px">' + esc(it.siguiente.titulo) + '</div><div style="font-size:12.5px;color:var(--mut)">' + esc(it.siguiente.scheduled_at || '') + '</div></div>' : '';
  let botones = '';
  if (p) {
    // Un toque por decisión, sin confirmaciones: los botones son grandes
    // (52 px) y van justo después del posteo, sin bajar a buscarlos.
    // (v887) Un toque por decisión, sin confirmaciones: los dos botones
    // van A LA PAR (flex:1) justo debajo de la fila del posteo. «Sale así»
    // es VERDE #14743F, como en el mock aprobado; «Editar» reusa el flujo
    // arreglar existente (mismo data-cj, mismo textarea). «No sale» queda
    // como link chico debajo: no se pierde ninguna decisión.
    botones = '<div style="display:flex;gap:8px;margin-top:12px">'
      + '<button class="btn" style="flex:1;min-height:52px;font-size:16px;background:#14743F;color:#fff" data-cj="decidir" data-decision="sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(d.fecha) + '">✓ Sale así</button>'
      + '<button class="btn btn-secondary" style="flex:1;min-height:52px;font-size:16px" data-cj="arreglar" data-user="' + esc(String(it.user_id)) + '">✎ Editar</button>'
      + '</div>'
      + '<div style="text-align:center;margin-top:10px"><button type="button" data-cj="decidir" data-decision="no_sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(d.fecha) + '" style="background:none;border:0;color:#B3261E;font-size:13.5px;font-weight:700;padding:6px 0;cursor:pointer">✕ No sale</button></div>'
      + '<div id="cjArreglo" class="cj-arreglo" style="display:none;margin-top:12px"><label style="font-size:13px;font-weight:700" for="cjArregloNota">Qué hay que arreglar</label>'
      + '<textarea id="cjArregloNota" class="cj-arreglo-nota" rows="2" placeholder="Ej.: que no hable del precio, que el producto se vea entero" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px;margin-top:6px"></textarea>'
      + '<button class="btn btn-primary" style="margin-top:8px;min-height:48px;font-size:15px" data-cj="decidir" data-decision="arreglar" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(d.fecha) + '" data-nota="1">Enviar arreglo</button></div>';
  } else {
    botones = '<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">'
      + '<button class="btn btn-primary" style="min-height:52px;font-size:16px" data-cj="armar" data-user="' + esc(String(it.user_id)) + '" data-fecha="' + esc(d.fecha) + '">Posty lo arma</button></div>';
  }
  const conteoDet = conserjeConteo(d);
  return '<button class="btn btn-secondary" data-cj="volver" style="margin-bottom:12px">← Volver a la revisión</button>'
    + '<div style="font-size:20px;font-weight:800">' + esc(it.business_name || '') + '</div>'
    + '<div style="margin-top:4px">' + conserjeEtapaDot(f.etapa) + '</div>'
    + '<div style="font-size:13px;color:var(--mut);margin-top:6px">' + conteoDet.decididos + ' de ' + conteoDet.total + ' revisados</div>'
    + (p ? '<div style="font-size:17px;font-weight:800;margin-top:12px;line-height:1.35">' + esc(p.titulo) + '</div>'
      + (p.status === 'draft' ? '<div style="font-size:13px;color:var(--mut);margin-top:2px">Propuesta · todavía no está programada</div>' : '')
      // (v887) Fila de revisión: foto completa en chiquito a la izquierda,
      // caption a la derecha. El dueño ve el posteo COMPLETO aunque para el
      // cliente siga oculto/velado: sin el texto no se puede decidir — el
      // caption entero sigue en el HTML, recortado a 3 líneas con «Ver más»
      // que lo expande en el mismo lugar (sin navegar).
      + '<style>.cj-cap-txt{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.cj-cap-txt.cj-cap-full{display:block;-webkit-line-clamp:unset;overflow:visible}</style>'
      + '<div style="display:flex;gap:12px;margin-top:12px;align-items:flex-start">' + conserjeMiniFotoHTML(it)
      + '<div style="flex:1;min-width:0">'
      + (p.caption
        ? '<div class="cj-cap-txt" style="font-size:14px;line-height:1.6;white-space:pre-wrap">' + esc(p.caption) + '</div>'
          + '<button type="button" data-cj="cap-mas" style="background:none;border:0;color:#2793C8;font-size:13px;font-weight:700;padding:4px 0;cursor:pointer">Ver más</button>'
        : '<div style="font-size:13.5px;color:var(--mut)">Sin texto todavía.</div>')
      + '<div style="font-size:13px;color:var(--mut);margin-top:4px">' + esc(p.cuando || 'Mañana · hora por confirmar') + (p.tipo ? ' · ' + esc(p.tipo) : '') + '</div>'
      + '</div></div>' : '')
    + (it.necesita_atencion && it.motivo_atencion ? '<div class="card" style="padding:14px;margin-top:12px;background:#FFF6D6;border:1px solid #FEC14D"><div style="font-weight:800;font-size:14px">⚠ Qué pasó</div><div style="font-size:13.5px;line-height:1.55;margin-top:4px">' + esc(it.motivo_atencion) + '</div><div style="font-size:12.5px;color:var(--mut);margin-top:6px">No sale hasta que lo revises.</div></div>' : '')
    + (dec ? '<div class="card" style="padding:14px;margin-top:12px"><div style="font-size:13.5px">Ya decidiste: <b>' + esc(conserjeEtiquetaCorta(dec)) + '</b>' + (dec.nota ? ' — ' + esc(dec.nota) : '') + '</div><div style="font-size:12.5px;color:var(--mut)">Podés cambiarlo: elegí de nuevo abajo.</div></div>' : '')
    + botones
    + '<div style="margin-top:12px"><button class="btn btn-secondary" data-cj="chat" data-user="' + esc(String(it.user_id)) + '">💬 Ver el chat con Posty</button><div id="cjChat" style="margin-top:12px"></div></div>'
    + (p ? '<div style="margin-top:12px"><button class="btn btn-secondary" data-cj="feed" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '">🖼 Ver en el feed</button></div>' : '')
    + '<div style="margin-top:12px">' + ig + '</div>'
    + conserjeFichaHTML(f)
    + conserjePrecioHTML(it)
    + sig;
}

// (LOTE CONSERJE-REVISAR-COMPLETO) Señal de pendientes: el conteo de
// pedidos por audio esperando revisión se ve desde la carga del
// conserje, en el encabezado de cada sección, sin abrirla. Una sola
// fuente de verdad por número: el payload de la revisión trae
// pedidos_pendientes (conteosPedidos del servidor, la misma base que
// lista cada sección) y cada sección, al pintarse con su lista ya
// cargada, refresca su número desde esa misma lista.
function conserjeBadgePendientesHTML(id, n) {
  const num = Number(n) || 0;
  return '<span class="pill" id="' + id + '" style="background:#B3261E;color:#fff;margin:0 0 0 8px' + (num ? '' : ';display:none') + '">' + num + ' pendiente' + (num === 1 ? '' : 's') + '</span>';
}
function conserjeConteosPintar() {
  try {
    const c = conserjeEstado.conteos || {};
    const set = (id, n) => {
      const el = document.getElementById(id);
      if (!el) return;
      const num = Number(n) || 0;
      el.textContent = num + ' pendiente' + (num === 1 ? '' : 's');
      el.style.display = num ? '' : 'none';
    };
    set('cjBadgeVoz', c.voz);
    set('cjBadgeSubir', c.subir);
  } catch (e) { /* sin DOM (vm): la señal se pinta al renderizar */ }
}
function conserjeConteoSeccionActualizar(clave, n) {
  const c = conserjeEstado.conteos || {};
  c[clave] = Number(n) || 0;
  conserjeEstado.conteos = c;
  conserjeConteosPintar();
}

/* ---------- 🏠 HOME · FLUJO ÚNICO (LOTE CONSERJE-FLUJO-UNICO) ----------
 * La home del Conserje es UNA sola columna, en este orden (diseño
 * cerrado por Valentino, mock vivo-1-flujo + embudo-final-v3 +
 * opcion-2-foco):
 *   1 · el panel de números (el embudo real, /api/admin/funnel?era=all);
 *   2 · EN VIVO AHORA: solo mientras hay una corrida corriendo; sin
 *       corrida la sección no existe (sin estados vacíos) y la cola sube;
 *   3 · la cola en MODO FOCO: un posteo por vez, grande, con las dos
 *       decisiones grandes y avance automático al decidir.
 * Las secciones de trabajo del equipo (pedidos por voz, pedidos desde
 * Subir, eventos) siguen debajo, sin cambios. Nada de lo que se pinta
 * acá se inventa: cada número y cada paso sale de un endpoint real; si
 * una fuente falla, su sección no se pinta (fail-soft), nunca se
 * rellena. */

// Número con separador de miles es-AR (17.313), como la vista admin.
function conserjeFmtNum(n) {
  const v = Math.round(Number(n) || 0);
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Tasa pelada con coma decimal y un solo decimal: «3,5%», «18%».
function conserjeFmtTasa(x) {
  const v = Math.round((Number(x) || 0) * 10) / 10;
  return String(v).replace('.', ',').replace(/,0$/, '') + '%';
}

// ---------- 1 · EL PANEL DE NÚMEROS (embudo-final-v3) ----------
// Cuatro trapecios reales del funnel: visitaron → completaron →
// pruebas (crearon cuenta) → PAGOS en amarillo #FEC14D. Los chips de
// tasa van PELADOS (solo el número, sin subtítulo): el de arriba es la
// conversión a prueba desde el inicio (pct_first de prueba_register);
// el de abajo, pagos sobre pruebas. Las tres mini-tarjetas salen del
// goal del mismo endpoint (nuevos del mes · MRR · suscriptores). La
// línea fina de salud aparece SOLO si hay una alerta real cruzando un
// umbral (familia /api/admin/alerts: sev high, o med si no hay high).
function conserjeNumerosHTML() {
  const n = conserjeEstado.numeros;
  if (!n || !Array.isArray(n.funnel)) return '';
  const byKey = {};
  for (const s of n.funnel) byKey[s.key] = s;
  const pasos = [
    { key: 'prueba_view', label: 'VISITARON', w: 100, bg: 'linear-gradient(180deg,#2E9BD6,#1B6FA8)', color: '#fff' },
    { key: 'prueba_complete', label: 'COMPLETARON', w: 84, bg: 'linear-gradient(180deg,#2793C8,#1F74A6)', color: '#fff' },
    { key: 'prueba_register', label: 'PRUEBAS', w: 68, bg: 'linear-gradient(180deg,#93C6E7,#5E9CC9)', color: '#fff' },
    { key: 'payment_ok', label: 'PAGOS', w: 52, bg: 'linear-gradient(180deg,#FFD97A,#FEC14D)', color: '#0A1E33' },
  ];
  const users = (k) => (byKey[k] ? Number(byKey[k].users) || 0 : 0);
  const trap = (p) => '<div style="width:' + p.w + '%;margin:6px auto 0;background:' + p.bg + ';clip-path:polygon(0 0,100% 0,calc(100% - 16px) 100%,16px 100%);padding:13px 10px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:10px;color:' + p.color + '"><span style="font-size:12px;font-weight:800;letter-spacing:.14em">' + p.label + '</span><span style="font-size:21px;font-weight:800">' + conserjeFmtNum(users(p.key)) + '</span></div>';
  const chip = (txt) => '<div class="cj-tasa" style="position:relative;z-index:2;width:fit-content;margin:-9px auto -3px;background:#0A1E33;color:#fff;font-size:12.5px;font-weight:800;border-radius:999px;padding:3px 12px">' + esc(txt) + '</div>';
  const reg = byKey.prueba_register || {};
  const chipA = users('prueba_view') > 0 ? chip(conserjeFmtTasa(reg.pct_first)) : '';
  const chipB = users('prueba_register') > 0 ? chip(conserjeFmtTasa(users('payment_ok') / users('prueba_register') * 100)) : '';
  const g = n.goal || {};
  const mini = (label, val, color) => '<div style="flex:1;border:1px solid var(--line);border-radius:14px;padding:10px 6px;text-align:center"><div style="font-size:11px;font-weight:800;letter-spacing:.1em;color:var(--mut)">' + label + '</div><div style="font-size:20px;font-weight:800;margin-top:3px' + (color ? ';color:' + color : '') + '">' + val + '</div></div>';
  const alertas = Array.isArray(conserjeEstado.alertas) ? conserjeEstado.alertas : [];
  const alerta = alertas.find((a) => a && a.sev === 'high') || alertas.find((a) => a && a.sev === 'med');
  // (LOTE CONSERJE-EMAILS) La línea de emails del programa, debajo de las
  // tres mini-tarjetas: SOLO dos números — los mandados del mes y la meta
  // del mes (decisión de Valentino 2026-11-16; sin abiertos, sin tasas).
  // Fail-soft como el resto del panel: sin respuesta del endpoint la línea
  // no se pinta; sin meta configurada, la tarjeta muestra «—» — nunca un
  // número inventado.
  const em = conserjeEstado.emails;
  const emailsRow = (em && isFinite(Number(em.mandados)))
    ? '<div style="display:flex;gap:10px;margin-top:10px">'
      + mini('EMAILS DEL MES', conserjeFmtNum(em.mandados))
      + mini('META DEL MES', (em.meta != null && isFinite(Number(em.meta))) ? conserjeFmtNum(em.meta) : '—', '#2793C8')
      + '</div>'
    : '';
  return '<div class="card" style="padding:16px">'
    + '<div style="font-size:12px;font-weight:800;letter-spacing:.14em;color:#2793C8;text-align:center">EMBUDO DE HOY</div>'
    + trap(pasos[0]) + trap(pasos[1]) + chipA + trap(pasos[2]) + chipB + trap(pasos[3])
    + '<div style="display:flex;gap:10px;margin-top:14px">'
    + mini('MES', conserjeFmtNum(g.new_30d || 0))
    + mini('INGRESOS DEL MES', '$' + conserjeFmtNum(g.mrr || 0))
    + mini('TOTAL', conserjeFmtNum(g.subscribers || 0), '#2793C8')
    + '</div>'
    + emailsRow
    + (alerta ? '<div style="margin-top:12px;background:#FDECEC;border:1px solid #F5C6C6;color:#B3261E;border-radius:10px;padding:7px 10px;font-size:12.5px;font-weight:700;text-align:center">⚠ ' + esc(alerta.title || '') + '</div>' : '')
    + '</div>';
}

// ---------- 2 · EN VIVO AHORA ----------
// Las corridas salen de los casos abiertos del Conserje (la línea a
// mano del vigilante, v1118, y las frenadas declaradas de DESTRABE) y
// los pasos se derivan de la semana real del invitado (/api/trial/week)
// y su gen-status: hitos, no texto libre. La única pregunta que se
// muestra es la del freno de duda cuando está abierta en la lectura.
function conserjePreguntaAbierta(week) {
  if (!week) return null;
  const rc = week.rubro_check || {};
  const dg = week.digest || {};
  const rid = dg.rubro_id || {};
  if (!rc.needed && !rid.needs_question) return null;
  const qc = Array.isArray(dg.question_candidates) ? dg.question_candidates : [];
  const texto = (qc[0] && qc[0].texto) ? String(qc[0].texto) : 'Posty tiene una duda antes de seguir con esta prueba.';
  return { texto };
}

function conserjeCorridaArmar(o) {
  const week = (o.week && Array.isArray(o.week.posts)) ? o.week : null;
  const st = (o.status && o.status.ok) ? o.status : {};
  const digest = (week && week.digest) || null;
  const posts = week ? week.posts : [];
  const piezas = [0, 1, 2].map((i) => {
    const p = posts[i] || null;
    if (!p) return { dia: i + 1, estado: 'espera' };
    if (p.armando) return { dia: i + 1, estado: 'armando' };
    const cap = String(p.caption || '').split('\n').map((s) => s.trim()).filter(Boolean)[0] || '';
    return { dia: i + 1, estado: 'lista', tipo: String(p.type || 'image'), cita: cap.slice(0, 64), imagen: (typeof p.image === 'string' && (p.image.indexOf('data:') === 0 || p.image.indexOf('/') === 0)) ? p.image : '' };
  });
  const listas = piezas.filter((p) => p.estado === 'lista').length;
  const algunaArmando = piezas.some((p) => p.estado === 'armando');
  const pregunta = conserjePreguntaAbierta(week);
  const activa = !!(st.generating || st.rescuing || (Number(st.arming) || 0) > 0 || algunaArmando || pregunta);
  if (!o.frenada && !activa) return null;
  const estrella = digest ? String((digest.onboarding && digest.onboarding.producto_estrella) || (digest.inferred_star && digest.inferred_star.item) || digest.protagonista || '') : '';
  const rubro = week ? String(week.category || (digest && digest.category) || '') : '';
  const pasos = [
    { titulo: 'Leyó el Instagram y la web', estado: (digest || week) ? 'ok' : (st.generating ? 'actual' : 'espera'), detalle: digest ? ((rubro ? rubro + ', ' : '') + 'confirmado en las dos fuentes.') : '' },
    { titulo: 'Fundamento armado', estado: digest ? 'ok' : 'espera', detalle: estrella ? ('Estrella: ' + estrella + '. Tono y paleta de su feed.') : '' },
  ];
  for (const pz of piezas) {
    if (pz.estado === 'lista') pasos.push({ titulo: 'Posteo ' + pz.dia + ' de 3 · listo', estado: 'ok', minicard: { etiqueta: (pz.tipo === 'video' ? 'VIDEO' : 'IMAGEN') + ' · DÍA ' + pz.dia, cita: pz.cita, imagen: pz.imagen } });
    else if (pz.estado === 'armando') pasos.push({ titulo: 'Posteo ' + pz.dia + ' de 3 · generando ahora', estado: 'actual', barra: Math.round(((listas + 0.5) / 3) * 100) });
    else pasos.push({ titulo: 'Posteo ' + pz.dia + ' de 3 · en espera', estado: 'espera' });
  }
  let minutos = null;
  try {
    const t = Date.parse(String(o.desde || '').replace(' ', 'T') + 'Z');
    if (isFinite(t)) minutos = Math.max(0, Math.round((Date.now() - t) / 60000));
  } catch (e) {}
  return {
    user_id: o.user_id, business: o.business || '', ig: o.ig || '',
    pic: (week && typeof week.ig_pic === 'string' && week.ig_pic.indexOf('data:') === 0) ? week.ig_pic : '',
    frenada: o.frenada || null, pregunta, pasos, minutos,
  };
}

async function conserjeVivoCargar() {
  const corridas = [];
  try {
    const pedir = async (tipo) => {
      try { const r = await adminApi('support/cases?tipo=' + tipo + '&estado=abierto&limit=20', 'GET'); return (r && r.casos) || []; }
      catch (e) { return []; }
    };
    const casos = [].concat(await pedir('prueba_linea_mano'), await pedir('prueba_trabada'));
    const porUser = {};
    for (const c of casos) {
      const k = String(c.user_id);
      if (!porUser[k]) porUser[k] = { casos: [], desde: c.created_at || '' };
      porUser[k].casos.push(c);
      if (String(c.created_at || '') && String(c.created_at) < String(porUser[k].desde || '￿')) porUser[k].desde = c.created_at;
    }
    for (const k of Object.keys(porUser)) {
      const g = porUser[k];
      const c0 = g.casos[0];
      const ig = String(c0.ig_username || '').replace(/^@/, '').toLowerCase();
      const casoFreno = g.casos.find((c) => c.tipo === 'prueba_trabada') || null;
      let week = null, status = null;
      if (ig && typeof api !== 'undefined' && api && typeof api.get === 'function') {
        try { week = await api.get('/api/trial/week?ig=' + encodeURIComponent(ig)); } catch (e) { week = null; }
        try { status = await api.get('/api/trial/gen-status?ig=' + encodeURIComponent(ig)); } catch (e) { status = null; }
      }
      const corrida = conserjeCorridaArmar({
        user_id: Number(k), business: c0.business_name || '', ig, desde: g.desde,
        frenada: casoFreno ? { titulo: casoFreno.titulo || '', detalle: casoFreno.detalle || '', paso: casoFreno.siguiente_paso || '' } : null,
        week, status,
      });
      if (corrida) corridas.push(corrida);
    }
  } catch (e) {}
  return { corridas };
}

function conserjeCorridaHTML(c) {
  const ini = String(c.business || c.ig || '?').trim().charAt(0).toUpperCase() || '?';
  const avatar = c.pic
    ? '<img src="' + esc(c.pic) + '" alt="" style="width:46px;height:46px;border-radius:12px;object-fit:cover;display:block">'
    : '<div style="width:46px;height:46px;border-radius:12px;background:#FEC14D;color:#0A1E33;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:800">' + esc(ini) + '</div>';
  const tiempo = c.frenada
    ? '<div style="text-align:right"><div style="font-size:16px;font-weight:800;color:#B3261E">Frenada</div><div style="font-size:12px;color:var(--mut)">espera al equipo</div></div>'
    : (c.minutos != null
      ? '<div style="text-align:right"><div style="font-size:16px;font-weight:800;color:#2793C8">' + (c.minutos < 60 ? c.minutos + ' min' : Math.floor(c.minutos / 60) + ' h' + (c.minutos % 60 ? ' ' + (c.minutos % 60) + ' min' : '')) + '</div><div style="font-size:12px;color:var(--mut)">en curso</div></div>'
      : '');
  let h = '<div class="card" style="padding:16px;margin-bottom:12px;border:1.5px solid #2793C8">'
    + '<div style="display:flex;align-items:center;gap:10px">' + avatar
    + '<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:16px">' + esc(c.business || ('@' + c.ig)) + '</div>'
    + '<div style="font-size:12.5px;color:var(--mut)">Prueba' + (c.frenada ? ' · frenada' : ' · línea a mano') + (c.ig ? ' · @' + esc(c.ig) : '') + '</div></div>' + tiempo + '</div>';
  if (c.frenada) {
    h += '<div style="margin-top:12px;background:#FDECEC;border:1px solid #F5C6C6;border-radius:12px;padding:10px 12px"><div style="font-weight:800;font-size:13.5px;color:#B3261E">' + esc(c.frenada.titulo || 'La corrida se frenó') + '</div>'
      + (c.frenada.detalle ? '<div style="font-size:13px;line-height:1.5;margin-top:3px">' + esc(c.frenada.detalle) + '</div>' : '')
      + (c.frenada.paso ? '<div style="font-size:12.5px;color:var(--mut);margin-top:4px">' + esc(c.frenada.paso) + '</div>' : '') + '</div>';
  }
  if (c.pregunta) {
    h += '<div style="margin-top:12px;background:#FFF6D6;border:1px solid #FEC14D;border-radius:12px;padding:10px 12px;font-size:13.5px;line-height:1.5"><b>❓ La duda que frena esta corrida:</b> ' + esc(c.pregunta.texto) + '</div>';
  }
  h += '<div style="margin-top:14px">' + c.pasos.map((p, i) => {
    const dot = p.estado === 'ok'
      ? '<span style="width:26px;height:26px;border-radius:50%;background:#2793C8;color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;flex:none">✓</span>'
      : (p.estado === 'actual'
        ? '<span style="width:26px;height:26px;border-radius:50%;background:#FEC14D;color:#0A1E33;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;flex:none">◌</span>'
        : '<span style="width:26px;height:26px;border-radius:50%;background:#E2EDF5;color:var(--mut);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;flex:none">' + (i + 1) + '</span>');
    const linea = i < c.pasos.length - 1 ? '<span style="width:2px;flex:1;min-height:12px;background:#E2EDF5;margin:3px 0"></span>' : '';
    let s = '<div style="display:flex;gap:10px"><div style="display:flex;flex-direction:column;align-items:center">' + dot + linea + '</div>'
      + '<div style="flex:1;min-width:0;padding-bottom:12px"><div style="font-weight:700;font-size:14.5px' + (p.estado === 'espera' ? ';color:var(--mut)' : '') + '">' + esc(p.titulo) + '</div>'
      + (p.detalle ? '<div style="font-size:13px;color:var(--mut);line-height:1.5">' + esc(p.detalle) + '</div>' : '');
    if (p.minicard) {
      s += '<div style="display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin-top:6px">'
        + (p.minicard.imagen ? '<img src="' + esc(p.minicard.imagen) + '" alt="" style="width:44px;height:44px;border-radius:9px;object-fit:cover;display:block">' : '<div style="width:44px;height:44px;border-radius:9px;background:#FEC14D;display:flex;align-items:center;justify-content:center;font-size:17px">✿</div>')
        + '<div style="min-width:0"><span class="pill" style="background:#E8F4FB;color:#1B6FA8;margin:0;font-size:11px">' + esc(p.minicard.etiqueta) + '</span>'
        + (p.minicard.cita ? '<div style="font-size:13px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">«' + esc(p.minicard.cita) + '»</div>' : '') + '</div></div>';
    }
    if (p.barra != null) {
      s += '<div style="height:7px;border-radius:999px;background:#E2EDF5;margin-top:8px;overflow:hidden"><div style="width:' + p.barra + '%;height:100%;border-radius:999px;background:linear-gradient(90deg,#2793C8,#FEC14D)"></div></div>';
    }
    return s + '</div></div>';
  }).join('') + '</div></div>';
  return h;
}

function conserjeVivoHTML() {
  const corridas = (conserjeEstado.vivo && conserjeEstado.vivo.corridas) || [];
  if (!corridas.length) return '';
  return '<div style="font-size:12.5px;font-weight:800;letter-spacing:.08em;color:var(--mut);margin:18px 0 8px">EN VIVO AHORA</div>'
    + corridas.map(conserjeCorridaHTML).join('');
}

// ---------- 3 · LA COLA EN MODO FOCO (opcion-2-foco) ----------
// La cola son los posteos de la revisión: primero los que necesitan
// atención, después el resto (el mismo orden en que la lista los
// mostraba). Un posteo por vez; el caption se lee UNA sola vez, entero.
function conserjeColaFoco(d) {
  const items = d.items || [];
  return items.filter((i) => i.necesita_atencion && i.post).concat(items.filter((i) => !i.necesita_atencion && i.post));
}

// Siguiente pendiente de la cola DESPUÉS del actual (con wrap al
// primero si el actual era el último); null si no queda ninguno.
function conserjeSiguienteFoco(d, uidActual) {
  const cola = conserjeColaFoco(d || {});
  const pend = cola.filter((i) => !i.decision);
  if (!pend.length) return null;
  const idx = pend.findIndex((i) => String(i.user_id) === String(uidActual));
  if (idx >= 0 && idx < pend.length - 1) return pend[idx + 1];
  if (idx === pend.length - 1) return pend.length > 1 ? pend[0] : null;
  return pend[0];
}

function conserjeTipoTxt(p) {
  const t = String((p && (p.tipo || p.media_type)) || '').toLowerCase();
  if (t === 'video' || t === 'reel' || t === 'reels') return 'video';
  if (t === 'carousel' || t === 'carrusel') return 'carrusel';
  return 'foto';
}

// La foto del foco: protagonista, a todo el ancho de la tarjeta. Video
// → su póster con la marca ▶ (nunca el .mp4 en un <img>); sin foto, la
// inicial del negocio a lo grande, como en el resto del Conserje.
function conserjeFocoFotoHTML(it) {
  const post = (it && it.post) || null;
  const H = 320;
  if (post && conserjeEsVideo(post.media_type)) {
    if (post.poster_url) {
      return '<div style="position:relative;background:#0A1E33"><img src="' + esc(post.poster_url) + '" alt="" data-cj-img style="width:100%;height:' + H + 'px;object-fit:cover;display:block;cursor:zoom-in">' + conserjeBadgeVideoHTML() + '</div>';
    }
    return '<div style="background:#0A1E33;display:flex;flex-direction:column;gap:3px;align-items:center;justify-content:center;height:' + H + 'px;color:#fff;font-size:16px;font-weight:800"><span style="font-size:30px">▶</span>Video</div>';
  }
  const url = post && post.image_url ? post.image_url : '';
  if (url) {
    return '<div style="background:#0A1E33"><img src="' + esc(url) + '" alt="" data-cj-img style="width:100%;height:' + H + 'px;object-fit:cover;display:block;cursor:zoom-in"></div>';
  }
  const ini = String((it && it.business_name) || '?').trim().charAt(0).toUpperCase() || '?';
  return '<div style="background:#2793C8;display:flex;align-items:center;justify-content:center;height:' + H + 'px;color:#fff;font-size:52px;font-weight:800">' + esc(ini) + '</div>';
}

function conserjeFocoCardHTML(it, d) {
  const p = it.post;
  const f = it.ficha || {};
  const pal0 = (f.paleta && f.paleta[0] && f.paleta[0].hex) || '#2793C8';
  const ini = String(it.business_name || '?').trim().charAt(0).toUpperCase() || '?';
  return '<div class="card" style="padding:0;overflow:hidden">'
    + '<div style="display:flex;align-items:center;gap:10px;padding:13px 16px">'
    + '<span style="width:38px;height:38px;border-radius:50%;background:' + esc(pal0) + ';color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800;flex:none">' + esc(ini) + '</span>'
    + '<div style="flex:1;min-width:0"><span style="font-weight:800;font-size:15.5px">' + esc(it.business_name || '') + '</span> ' + conserjeEtapaDot(f.etapa) + '</div>'
    + '<span class="pill" style="background:#F5EFE2;color:#6b5d43;margin:0;flex:none">' + esc(p.cuando || 'Mañana · hora por confirmar') + ' · ' + conserjeTipoTxt(p) + '</span></div>'
    + (it.necesita_atencion && it.motivo_atencion ? '<div style="background:#FFF6D6;border-top:1px solid #FEC14D;border-bottom:1px solid #FEC14D;padding:8px 16px;font-size:13px;line-height:1.5"><b>⚠ Qué pasó:</b> ' + esc(it.motivo_atencion) + '</div>' : '')
    + conserjeFocoFotoHTML(it)
    + '<div style="padding:14px 16px 16px">'
    + '<div style="font-size:18px;font-weight:800;line-height:1.35">' + esc(p.titulo || '') + '</div>'
    + (p.caption
      ? '<div class="cj-foco-cap" style="font-size:14.5px;line-height:1.6;white-space:pre-wrap;margin-top:6px">' + esc(p.caption) + '</div>'
      : '<div style="font-size:13.5px;color:var(--mut);margin-top:6px">Sin texto todavía.</div>')
    + '<div style="display:flex;gap:10px;margin-top:14px">'
    + '<button class="btn" style="flex:1.2;min-height:54px;font-size:16px;background:#14743F;color:#fff" data-cj="decidir" data-decision="sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(d.fecha || '')) + '">✓ Sale así</button>'
    + '<button class="btn" style="flex:1;min-height:54px;font-size:16px;background:#fff;color:#B3261E;border:1.5px solid #E8B4B0" data-cj="decidir" data-decision="no_sale" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(d.fecha || '')) + '">✕ No sale</button>'
    + '</div>'
    + '<div style="display:flex;gap:18px;justify-content:center;margin-top:12px">'
    + '<button type="button" data-cj="arreglar" data-user="' + esc(String(it.user_id)) + '" style="background:none;border:0;color:#2793C8;font-size:14px;font-weight:700;cursor:pointer;padding:4px 0">✎ Editar</button>'
    + '<button type="button" data-cj="feed" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" style="background:none;border:0;color:#2793C8;font-size:14px;font-weight:700;cursor:pointer;padding:4px 0">Ver en el feed</button>'
    + '</div>'
    + '<div class="cj-arreglo" style="display:none;margin-top:12px"><label style="font-size:13px;font-weight:700">Qué hay que arreglar</label>'
    + '<textarea class="cj-arreglo-nota" rows="2" placeholder="Ej.: que no hable del precio, que el producto se vea entero" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px;margin-top:6px"></textarea>'
    + '<button class="btn btn-primary" style="margin-top:8px;min-height:48px;font-size:15px" data-cj="decidir" data-decision="arreglar" data-user="' + esc(String(it.user_id)) + '" data-post="' + esc(String(p.id)) + '" data-fecha="' + esc(String(d.fecha || '')) + '" data-nota="1">Enviar arreglo</button></div>'
    + '</div></div>';
}

function conserjeSigueHTML(sig) {
  const ini = String(sig.business_name || '?').trim().charAt(0).toUpperCase() || '?';
  return '<div style="display:flex;align-items:center;gap:10px;border:1.5px dashed var(--line);border-radius:14px;padding:10px 14px;margin-top:12px">'
    + '<span style="width:34px;height:34px;border-radius:9px;background:#0A1E33;color:#fff;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;flex:none">' + esc(ini) + '</span>'
    + '<div style="flex:1;min-width:0"><div style="font-size:10.5px;font-weight:800;letter-spacing:.12em;color:var(--mut)">SIGUE</div>'
    + '<div style="font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(sig.business_name || '') + (sig.post && sig.post.titulo ? ' · ' + esc(sig.post.titulo) : '') + '</div></div>'
    + '<button type="button" data-cj="foco-saltear" data-user="' + esc(String(sig.user_id)) + '" style="background:none;border:0;color:var(--mut);font-size:13.5px;font-weight:700;cursor:pointer;flex:none">Saltear →</button></div>';
}

function conserjeDecididosHTML(decididos) {
  return '<div style="font-size:14px;font-weight:800;margin:16px 0 8px">Ya decididos</div>'
    + decididos.map((it) => '<div class="card" style="padding:11px 14px;margin-bottom:8px;cursor:pointer" data-cj="ver" data-user="' + esc(String(it.user_id)) + '">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="font-weight:800;font-size:14px;flex:1;min-width:0">' + esc(it.business_name || '') + '</div>'
      + '<span class="pill" style="background:#2793C8;color:#fff;margin:0;flex:none">' + esc(conserjeEtiquetaCorta(it.decision)) + '</span></div>'
      + (it.decision && it.decision.nota ? '<div style="font-size:12.5px;color:var(--mut);margin-top:4px">' + esc(String(it.decision.nota).slice(0, 90)) + '</div>' : '')
      + '</div>').join('');
}

function conserjeSinPosteoHTML(d) {
  const sinPosteo = d.sin_posteo || [];
  if (!sinPosteo.length) return '';
  return '<div style="font-size:14px;font-weight:800;margin:16px 0 8px">Sin posteo para mañana</div>'
    + sinPosteo.map((it) => {
      // Un cliente ya decidido (p. ej. "No sale", cuyo posteo rechazado
      // ya no está en la cola) muestra su decisión, no "Posty lo arma".
      const decTxt = it.decision ? conserjeEtiquetaCorta(it.decision) : '';
      return '<div class="card" style="padding:14px;cursor:pointer" data-cj="ver" data-user="' + esc(String(it.user_id)) + '">'
      + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="font-weight:800;font-size:15px">' + esc(it.business_name || '') + '</div>' + conserjeEtapaDot(it.ficha && it.ficha.etapa) + '</div>'
      + '<div style="font-size:13.5px;color:var(--mut);margin-top:8px">No tiene posteo programado para mañana.</div>'
      + (it.decision
        ? '<div style="margin-top:8px"><span class="pill" style="background:#2793C8;color:#fff;margin:0">' + esc(decTxt) + '</span>' + (it.decision.nota ? '<span style="font-size:12.5px;color:var(--mut);margin-left:8px">' + esc(String(it.decision.nota).slice(0, 90)) + '</span>' : '') + '</div>'
        : '<div style="font-size:13.5px;margin-top:8px;font-weight:700">Posty lo arma →</div>')
      + '</div>';
    }).join('');
}

function conserjeFocoSeccionHTML(d) {
  const r = d.resumen || {};
  const cola = conserjeColaFoco(d);
  const pendientes = cola.filter((i) => !i.decision);
  const decididos = cola.filter((i) => i.decision);
  const total = cola.length;
  let h = '<div style="font-size:12.5px;font-weight:800;letter-spacing:.08em;color:var(--mut);margin:18px 0 8px">COLA · MODO FOCO</div>';
  if (!total && !(d.sin_posteo || []).length) {
    return h + '<div class="card" style="padding:18px"><p style="font-size:14px;line-height:1.6;margin:0">Nada para revisar esta noche: no hay clientes con posteo para mañana.</p></div>';
  }
  if (!pendientes.length) {
    h += '<div class="card" style="padding:18px"><div style="font-size:16px;font-weight:800;color:#14743f">✓ Todo decidido — la noche está cerrada</div>'
      + '<div style="font-size:13.5px;color:var(--mut);margin-top:4px">Mañana salen ' + esc(String(r.total || 0)) + ' posteos.</div></div>';
  } else {
    const actual = pendientes.find((i) => String(i.user_id) === String(conserjeEstado.focoUid)) || pendientes[0];
    const pos = decididos.length + 1;
    const pct = total ? Math.round((pos / total) * 100) : 0;
    h += '<div style="display:flex;justify-content:space-between;align-items:baseline;font-size:13.5px"><span><b>' + pos + ' de ' + total + '</b> <span style="color:var(--mut)">pendientes</span></span><span style="color:var(--mut)">Te quedan ' + (pendientes.length - 1) + '</span></div>'
      + '<div style="height:8px;border-radius:999px;background:#EFE7D8;margin-top:6px;overflow:hidden"><div style="width:' + pct + '%;height:100%;border-radius:999px;background:#FEC14D"></div></div>'
      + '<div style="font-size:13px;color:var(--mut);margin-top:8px">Mañana salen ' + esc(String(r.total || 0)) + ' posteos' + (r.necesitan_atencion ? ' · ' + esc(String(r.necesitan_atencion)) + ' necesitan atención' : ' · ninguno necesita atención') + '</div>'
      + '<div style="margin-top:10px">' + conserjeFocoCardHTML(actual, d) + '</div>';
    const sig = conserjeSiguienteFoco(d, actual.user_id);
    if (sig && String(sig.user_id) !== String(actual.user_id)) h += conserjeSigueHTML(sig);
  }
  if (decididos.length) h += conserjeDecididosHTML(decididos);
  h += conserjeSinPosteoHTML(d);
  return h;
}

function conserjeHomeHeadHTML(d) {
  const corridas = (conserjeEstado.vivo && conserjeEstado.vivo.corridas) || [];
  const ventana = d.ventana || {};
  const estadoVentana = ventana.estado === 'abierta' ? 'Abierta ahora · ' + esc(ventana.ahora || '') : 'Abre a las 19:00';
  return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">'
    + '<div style="font-size:13px;color:var(--mut)">Tu consola · solo vos ves esto</div>'
    + (corridas.length ? '<span class="pill" style="background:#FFF3D6;color:#8a6d00;border:1px solid #FEC14D;margin:0;flex:none">● ' + corridas.length + ' EN CURSO</span>' : '')
    + '</div>'
    + '<div style="font-size:13px;color:var(--mut);margin-top:2px">Revisión de la noche · ' + esc(conserjeFechaLinda(d.fecha)) + ' · 19:00–00:00 · ' + estadoVentana + '</div>';
}

function conserjeRender() {
  const card = $('#conserjeCard');
  if (!card) return;
  const d = conserjeEstado.datos;
  if (!d || !d.ok) {
    card.innerHTML = '<div class="d">No se pudo cargar la revisión. Probá de nuevo.</div>';
    return;
  }
  if (conserjeEstado.vistaId) {
    const it = (d.items || []).concat(d.sin_posteo || []).find((x) => String(x.user_id) === String(conserjeEstado.vistaId));
    if (it) { card.innerHTML = conserjeDetalleHTML(it, d); conserjeCapAjustar(); conserjePrecioCargar(it.user_id); return; }
    conserjeEstado.vistaId = null;
  }
  // (LOTE CONSERJE-FLUJO-UNICO) La home es el flujo único: números →
  // en vivo (solo si hay una corrida) → la cola en modo foco. Las
  // secciones del equipo (pedidos, eventos) siguen debajo, intactas.
  let html = conserjeHomeHeadHTML(d)
    + conserjeNumerosHTML()
    + conserjeVivoHTML()
    + conserjeFocoSeccionHTML(d);
  // (LOTE CONSERJE-PEDIDOS-VOZ) Sección propia, fuera de la revisión de
  // la noche: los pedidos por voz de los clientes con lo que salió.
  html += '<div style="font-size:14px;font-weight:800;margin:16px 0 8px">🎙 Pedidos por voz · cambios a un posteo' + conserjeBadgePendientesHTML('cjBadgeVoz', (conserjeEstado.conteos || {}).voz) + '</div>'
    + '<div class="card" style="padding:14px">'
    + '<div style="font-size:13.5px;color:var(--mut);line-height:1.55">El pedido específico por voz no se hace en el momento: queda <b>pendiente de revisión</b>. Acá se ve qué pidió el cliente y qué entendió Posty; al aprobar, el pedido queda listo para armarlo al día siguiente — descartar lo cierra sin construir nada. Sin la interpretación de Posty no se aprueba: aprobar a ciegas no. El audio no se guarda: lo que se lee es la transcripción, tal cual la usó Posty.</div>'
    + '<div style="font-size:13px;color:var(--mut);line-height:1.5;margin-top:6px">Ojo: esta lista es la de la tira (cambios sobre un posteo que ya existe, o sobre la semana). Los pedidos desde el tab Subir, con material nuevo y una nota de voz, también se guardan y quedan en revisión: se ven en la sección «📤 Pedidos desde Subir», acá abajo.</div>'
    + '<button class="btn btn-secondary" data-cj="pedidos-voz" style="margin-top:10px">' + (conserjeEstado.pedidosVoz ? 'Actualizar los pedidos' : 'Ver los pedidos') + '</button>'
    + '<div id="cjPedidosVoz" style="margin-top:12px"></div></div>';
  // (LOTE CONSERJE-PEDIDOS-SUBIR-VISTA) La otra puerta: los pedidos que
  // nacen en el tab Subir (material nuevo + nota de voz específica).
  // Sección propia, sin mezclar con la de la tira: acá el cliente pide
  // un posteo NUEVO, no un cambio sobre uno que ya existe.
  html += '<div style="font-size:14px;font-weight:800;margin:16px 0 8px">📤 Pedidos desde Subir · posteo nuevo' + conserjeBadgePendientesHTML('cjBadgeSubir', (conserjeEstado.conteos || {}).subir) + '</div>'
    + '<div class="card" style="padding:14px">'
    + '<div style="font-size:13.5px;color:var(--mut);line-height:1.55">El cliente subió material nuevo desde el tab Subir con una nota de voz pidiendo algo puntual. El pedido queda <b>pendiente de revisión</b>: al aprobar, Posty arma el posteo para el día siguiente, a la hora de siempre del cliente; al descartar, se cierra sin construir nada. Sin aprobación no se arma nada, nunca. El audio no se guarda: lo que se lee es la transcripción, tal cual la dictó el cliente.</div>'
    + '<button class="btn btn-secondary" data-cj="pedidos-subir" style="margin-top:10px">' + (conserjeEstado.pedidosSubir ? 'Actualizar los pedidos' : 'Ver los pedidos') + '</button>'
    + '<div id="cjPedidosSubir" style="margin-top:12px"></div></div>';
  // (LOTE CONSERJE-REVISAR-COMPLETO) La línea de tiempo del equipo:
  // todo lo que soporte hizo (respuestas, reprogramaciones, rehaceres)
  // con su cliente y su cuándo, de solo lectura, en el mismo conserje.
  html += '<div style="font-size:14px;font-weight:800;margin:16px 0 8px">🗂 Eventos del equipo</div>'
    + '<div class="card" style="padding:14px">'
    + '<div style="font-size:13.5px;color:var(--mut);line-height:1.55">Todo lo que el equipo hizo en soporte, en orden: qué pasó, sobre qué cliente o posteo y cuándo. Es el registro real (support_team_log); esta vista solo lo lee, no cambia nada.</div>'
    + '<button class="btn btn-secondary" data-cj="eventos" style="margin-top:10px">' + (conserjeEstado.eventos ? 'Actualizar los eventos' : 'Ver los eventos') + '</button>'
    + '<div id="cjEventos" style="margin-top:12px"></div></div>';
  card.innerHTML = html;
  conserjeCapAjustar();
  conserjePedidosVozPintar();
  conserjePedidosSubirPintar();
  conserjeEventosPintar();
}

// ---------- 🎙 Pedidos por voz (LOTE CONSERJE-PEDIDOS-VOZ) ----------
// Lee GET support/conserje/pedidos-voz (voiceRequests en el servidor):
// cada pedido trae su respuesta de Posty y, si fue sobre un posteo, el
// posteo que quedó. Pedido y entregado se miran lado a lado al abrirlo.
function conserjePedidoEstadoLabel(status) {
  const m = { draft: 'Borrador', scheduled: 'Programado', published: 'Publicado', publishing: 'Publicando', paused: 'Pausado', cancelled: 'Cancelado', dismissed: 'Descartado' };
  return m[String(status || '')] || String(status || '');
}

// (LOTE CONSERJE-FOTO-VIDEO) El visual del posteo resultante en el
// detalle lado a lado: foto → la foto; video → su póster VISIBLE con
// la marca ▶; video sin póster → marcador honesto. Acá vivía el
// onerror que ocultaba la imagen en silencio: el revisor no veía
// nada y no sabía que faltaba.
function conserjePedidoMediaHTML(po) {
  if (!po) return '';
  if (conserjeEsVideo(po.media_type)) {
    if (po.poster_url) {
      return '<div style="position:relative;border-radius:10px;overflow:hidden;background:#0A1E33;margin-bottom:8px"><img src="' + esc(po.poster_url) + '" alt="" style="width:100%;height:200px;object-fit:contain;display:block">' + conserjeBadgeVideoHTML() + '</div>';
    }
    return '<div style="border-radius:10px;background:#0A1E33;margin-bottom:8px;height:120px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;font-weight:800">▶ Video · sin portada</div>';
  }
  if (po.image_url) {
    return '<div style="border-radius:10px;overflow:hidden;background:#0A1E33;margin-bottom:8px"><img src="' + esc(po.image_url) + '" alt="" style="width:100%;height:200px;object-fit:contain;display:block"></div>';
  }
  return '';
}

function conserjePedidoDetalleHTML(p) {
  const izq = '<div style="flex:1;min-width:240px;background:#E8F4FB;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
    + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">Lo que pidió</div>'
    + '<div style="font-size:13.5px;line-height:1.55">' + esc(p.pedido) + '</div>'
    + '<div style="font-weight:800;font-size:13px;margin:12px 0 6px">Lo que entendió Posty</div>'
    + (p.entendido
      ? '<div style="font-size:13.5px;line-height:1.55">' + esc(p.entendido) + '</div>'
      : '<div style="font-size:13.5px;color:#B3261E">Sin entregar todavía: Posty todavía no respondió este pedido, así que tampoco hay una interpretación registrada para revisar.</div>')
    + '</div>';
  let der;
  if (p.ambito === 'semana') {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">Fue un pedido sobre la semana, no sobre un posteo puntual: no hay un único posteo para mostrar. Lo entregado se lee en la respuesta de Posty.</div></div>';
  } else if (!p.posteo) {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">El posteo de este pedido ya no está: no se puede mostrar lo entregado.</div></div>';
  } else {
    const po = p.posteo;
    const fecha = po.status === 'published'
      ? 'Publicado' + (po.published_at ? ' · ' + esc(String(po.published_at).slice(0, 16)) : '')
      : (po.scheduled_at ? 'Programado · ' + esc(String(po.scheduled_at).slice(0, 16)) : 'Sin fecha');
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + conserjePedidoMediaHTML(po)
      + '<div><span class="pill" style="background:#2793C8;color:#fff;margin:0">' + esc(conserjePedidoEstadoLabel(po.status)) + '</span> <span style="font-size:12.5px;color:var(--mut)">' + fecha + '</span></div>'
      + (po.caption ? '<div style="font-size:13.5px;line-height:1.5;margin-top:6px">' + esc(po.caption) + '</div>' : '')
      + (po.tiene_anterior ? '<div style="font-size:12.5px;color:var(--mut);margin-top:6px">Tiene una imagen anterior guardada (se puede volver).</div>' : '')
      + '</div>';
  }
  // La puerta de revisión: se aprueba lo entendido, no a ciegas (sin
  // interpretación registrada el botón de aprobar nace deshabilitado y
  // el servidor además lo rechaza). Aprobar = listo para el armado de
  // mañana; descartar = se cierra sin construir nada.
  const estado = (p.revision && p.revision.estado) || 'pendiente';
  let acciones;
  if (estado === 'aprobado') {
    acciones = '<div style="font-size:13.5px;font-weight:700;color:#14743F">✅ Aprobado: queda listo para armarlo mañana.</div>'
      + '<div style="margin-top:8px"><button type="button" class="btn-mod bad" data-cj="pedido-decidir" data-id="' + esc(String(p.id)) + '" data-decision="descartado">Descartar</button>'
      + '<button type="button" class="btn-mod" data-cj="pedido-decidir" data-id="' + esc(String(p.id)) + '" data-decision="pendiente">Volver a pendiente</button></div>';
  } else if (estado === 'descartado') {
    acciones = '<div style="font-size:13.5px;font-weight:700;color:var(--mut)">Descartado: no se construye nada.</div>'
      + '<div style="margin-top:8px"><button type="button" class="btn-mod" data-cj="pedido-decidir" data-id="' + esc(String(p.id)) + '" data-decision="pendiente">Volver a pendiente</button></div>';
  } else {
    acciones = '<div>'
      + '<button type="button" class="btn-mod ok" data-cj="pedido-decidir" data-id="' + esc(String(p.id)) + '" data-decision="aprobado"' + (p.entendido ? '' : ' disabled') + '>✓ Aprobar — se arma mañana</button>'
      + '<button type="button" class="btn-mod bad" data-cj="pedido-decidir" data-id="' + esc(String(p.id)) + '" data-decision="descartado">Descartar</button></div>'
      + (p.entendido ? '' : '<div style="font-size:12.5px;color:#B3261E;margin-top:6px">Sin la interpretación de Posty no se aprueba: aprobar a ciegas no.</div>');
  }
  return '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">' + izq + der + '</div>'
    + '<div style="margin-top:10px">' + acciones + '</div>';
}

async function conserjePedidoDecidir(t) {
  const id = Number(t.getAttribute('data-id') || '');
  const dec = t.getAttribute('data-decision') || '';
  if (!id || !dec) return;
  t.disabled = true;
  try {
    const r = await adminApi('support/conserje/pedidos-voz/decidir', 'POST', { message_id: id, decision: dec });
    if (!r || !r.ok) {
      t.disabled = false;
      const box = $('#cjPedidosVoz');
      if (box) {
        const warn = document.createElement('div');
        warn.className = 'warn';
        warn.textContent = (r && r.error === 'sin_interpretacion')
          ? 'No se aprobó: Posty todavía no registró qué entendió de este pedido.'
          : 'No se pudo guardar la decisión. Probá de nuevo.';
        box.prepend(warn);
      }
      return;
    }
    const d = conserjeEstado.pedidosVoz;
    if (d && d.pedidos) {
      const it = d.pedidos.find((x) => Number(x.id) === id);
      if (it) it.revision = { estado: r.estado, decidido_en: r.decidido_en || null };
    }
    conserjePedidosVozPintar();
  } catch (e) { t.disabled = false; }
}

function conserjePedidoRevisionChip(p) {
  const estado = (p.revision && p.revision.estado) || 'pendiente';
  if (estado === 'aprobado') return '<span class="pill" style="background:#14743F;color:#fff;margin:0">Aprobado · para mañana</span>';
  if (estado === 'descartado') return '<span class="pill" style="background:#E2EDF5;color:#0A1E33;margin:0">Descartado</span>';
  return '<span class="pill" style="background:#FEC14D;color:#0A1E33;margin:0">Pendiente de revisión</span>';
}

function conserjePedidoItemHTML(p) {
  const abierto = String(conserjeEstado.pedidoAbierto || '') === String(p.id);
  const chip = conserjePedidoRevisionChip(p);
  let h = '<div class="card" style="padding:12px;margin-bottom:10px;background:#FBFDFE">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="font-weight:800;font-size:14.5px">' + esc(p.business_name || ('Cliente ' + p.user_id)) + (p.ig_username ? ' <span style="font-weight:600;color:var(--mut);font-size:13px">@' + esc(p.ig_username) + '</span>' : '') + '</div>' + chip + '</div>'
    + '<div style="font-size:12.5px;color:var(--mut);margin-top:2px">' + esc(p.cuando || '') + (p.ambito === 'semana' ? ' · sobre la semana' : '') + '</div>'
    + '<div style="font-size:14px;line-height:1.5;margin-top:6px">🎙 ' + esc(p.pedido) + '</div>'
    + '<button type="button" class="btn btn-secondary" data-cj="pedido-ver" data-id="' + esc(String(p.id)) + '" style="margin-top:8px;min-height:40px;font-size:13.5px">' + (abierto ? 'Ocultar' : 'Ver qué salió →') + '</button>';
  if (abierto) h += conserjePedidoDetalleHTML(p);
  return h + '</div>';
}

function conserjePedidosVozHTML() {
  const d = conserjeEstado.pedidosVoz;
  if (!d) return '';
  if (!d.pedidos || !d.pedidos.length) return '<div class="d">Todavía no hay pedidos por voz de clientes.</div>';
  return d.pedidos.map(conserjePedidoItemHTML).join('');
}

function conserjePedidosVozPintar() {
  // (LOTE CONSERJE-REVISAR-COMPLETO) Cada pintado refresca la señal
  // de la sección desde su propia lista: el conteo nunca diverge de
  // lo que la sección muestra.
  try {
    const d = conserjeEstado.pedidosVoz;
    if (d && d.pedidos) conserjeConteoSeccionActualizar('voz', d.pedidos.filter((x) => ((x.revision || {}).estado || 'pendiente') === 'pendiente').length);
  } catch (e) {}
  try {
    const box = $('#cjPedidosVoz');
    if (box && conserjeEstado.pedidosVoz) box.innerHTML = conserjePedidosVozHTML();
  } catch (e) { /* sin DOM (vm): la sección se pinta al cargar */ }
}

async function conserjePedidosVozCargar() {
  const box = $('#cjPedidosVoz');
  if (box) box.innerHTML = '<div class="d">⏳ Cargando los pedidos…</div>';
  try {
    const d = await adminApi('support/conserje/pedidos-voz', 'GET');
    if (!d || !d.ok) throw new Error('sin datos');
    conserjeEstado.pedidosVoz = d;
    // El servidor cuenta los pendientes desde esta misma lista.
    if (typeof d.pendientes === 'number') conserjeConteoSeccionActualizar('voz', d.pendientes);
    conserjePedidosVozPintar();
    const btn = document.querySelector('[data-cj="pedidos-voz"]');
    if (btn) btn.textContent = 'Actualizar los pedidos';
  } catch (e) { if (box) box.innerHTML = '<div class="d">No se pudieron cargar los pedidos. Probá de nuevo.</div>'; }
}

// ---------- 📤 Pedidos desde Subir (LOTE CONSERJE-PEDIDOS-SUBIR-VISTA) ----------
// Lee GET support/conserje/pedidos-subir (subir_pedidos_voz, LOTE
// PEDIDO-VOZ-REVISION): cada pedido trae la nota transcripta, las
// respuestas que el cliente dio en Subir (cuándo, promo, mejora,
// caption, subtítulos), su estado y, cuando ya se armó, el posteo que
// salió vinculado. «Lo que entendió Posty» de ESTA puerta son esas
// respuestas: el pedido de Subir es la especificación del propio
// cliente y el armado la sigue tal cual — no hay una interpretación
// en texto libre como en la tira. Las decisiones van a los endpoints
// que ya existen (aprobar / descartar): la puerta vive en el servidor
// (sin aprobación el posteo no se arma nunca); esta vista no agrega
// ninguna puerta propia, solo pinta y decide por esos endpoints.
function conserjePedidoSubirUrl(p) {
  const s = String(p || '');
  if (!s) return '';
  if (/^(https?:|data:|\/)/.test(s)) return s;
  return '/' + s;
}

function conserjePedidoSubirChip(pe) {
  if (pe.estado === 'armado') return '<span class="pill" style="background:#14743F;color:#fff;margin:0">Armado ✓</span>';
  if (pe.estado === 'aprobado') return '<span class="pill" style="background:#2793C8;color:#fff;margin:0">Aprobado · falta armar</span>';
  if (pe.estado === 'descartado') return '<span class="pill" style="background:#E2EDF5;color:#0A1E33;margin:0">Descartado</span>';
  return '<span class="pill" style="background:#FEC14D;color:#0A1E33;margin:0">Pendiente de revisión</span>';
}

function conserjePedidoSubirEntendidoHTML(pe) {
  const r = pe.respuestas || {};
  const filas = [];
  filas.push(['Material', pe.kind === 'video' ? 'Un video' : 'Una foto']);
  filas.push(['Cuándo sale', r.cuando === 'semana' ? 'Esta semana' : 'Lo ubica Posty']);
  if (r.promo === '2x1') filas.push(['Promo', '2x1']);
  else if (r.promo === 'desc') filas.push(['Promo', 'Con descuento']);
  else if (r.promo === 'envio') filas.push(['Promo', 'Envío gratis']);
  else filas.push(['Promo', 'Sin promo']);
  if (pe.kind === 'video') filas.push(['Subtítulos', r.subs === 'no' ? 'No' : 'Sí']);
  else filas.push(['Mejorar la foto', r.mejora === 'no' ? 'No, tal cual la subió' : 'Sí']);
  if (r.caption_modo === 'mio') filas.push(['Caption', 'Lo escribió el cliente: «' + String(r.caption_text || '') + '»']);
  else filas.push(['Caption', 'Lo escribe Posty']);
  return filas.map((f) => '<div style="font-size:13.5px;line-height:1.55"><b>' + esc(f[0]) + ':</b> ' + esc(f[1]) + '</div>').join('');
}

function conserjePedidoSubirDetalleHTML(pe) {
  const assetUrl = conserjePedidoSubirUrl(pe.asset_path);
  const izq = '<div style="flex:1;min-width:240px;background:#E8F4FB;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
    + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">Lo que pidió</div>'
    + '<div style="font-size:13.5px;line-height:1.55">🎙 ' + esc(pe.nota || '') + '</div>'
    + (assetUrl && pe.kind !== 'video' ? '<div style="border-radius:10px;overflow:hidden;background:#0A1E33;margin:8px 0"><img src="' + esc(assetUrl) + '" alt="" style="width:100%;height:180px;object-fit:contain;display:block" onerror="this.style.display=\'none\'"></div>' : '')
    + (assetUrl && pe.kind === 'video' ? '<div style="font-size:12.5px;color:var(--mut);margin-top:6px">El material es un video (no se previsualiza acá).</div>' : '')
    + '<div style="font-weight:800;font-size:13px;margin:12px 0 6px">Lo que entendió Posty</div>'
    + conserjePedidoSubirEntendidoHTML(pe)
    + '</div>';
  let der;
  if (pe.estado === 'armado' && pe.post) {
    const po = pe.post;
    // (LOTE CONSERJE-FOTO-VIDEO) El posteo armado se muestra como en
    // el detalle de pedidos por voz: si es video, su póster (el
    // image_path crudo es el .mp4 y jamás va a un <img>).
    const poMedia = conserjeEsVideo(po.media_type)
      ? { media_type: po.media_type, poster_url: po.poster_url || '', image_url: '' }
      : { media_type: po.media_type, poster_url: '', image_url: conserjePedidoSubirUrl(po.image_path) };
    const fecha = po.status === 'published'
      ? 'Publicado' + (po.published_at ? ' · ' + esc(String(po.published_at).slice(0, 16)) : '')
      : (po.scheduled_at ? 'Programado · ' + esc(String(po.scheduled_at).slice(0, 16)) : 'Sin fecha');
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + conserjePedidoMediaHTML(poMedia)
      + '<div><span class="pill" style="background:#2793C8;color:#fff;margin:0">' + esc(conserjePedidoEstadoLabel(po.status)) + '</span> <span style="font-size:12.5px;color:var(--mut)">' + fecha + '</span></div>'
      + (po.caption ? '<div style="font-size:13.5px;line-height:1.5;margin-top:6px">' + esc(po.caption) + '</div>' : '')
      + '</div>';
  } else if (pe.estado === 'armado') {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">El pedido quedó armado, pero el posteo ya no se puede mostrar.</div></div>';
  } else if (pe.estado === 'aprobado') {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">Todavía no hay posteo: se aprobó pero el armado no salió' + (pe.error ? ' (' + esc(pe.error) + ')' : '') + '. Aprobar de nuevo lo reintenta.</div></div>';
  } else if (pe.estado === 'descartado') {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">No se construyó nada: el pedido se descartó.</div></div>';
  } else {
    der = '<div style="flex:1;min-width:240px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px">'
      + '<div style="font-weight:800;font-size:13px;margin-bottom:6px">El posteo que quedó</div>'
      + '<div style="font-size:13.5px;line-height:1.55;color:var(--mut)">Todavía no hay posteo: sale recién si se aprueba el pedido, y se arma para el día siguiente.</div></div>';
  }
  // Las acciones son las del estado, y siempre por los endpoints que
  // ya existen: aprobar dispara el armado en el servidor; descartar
  // es terminal (el servidor rechaza aprobar un descartado y
  // descartar un armado).
  let acciones;
  if (pe.estado === 'aprobado') {
    acciones = '<div style="font-size:13.5px;font-weight:700;color:#B3261E">⚠ Aprobado, pero el armado no salió' + (pe.error ? ': ' + esc(pe.error) : '') + '</div>'
      + '<div style="margin-top:8px"><button type="button" class="btn-mod ok" data-cj="pedido-subir-decidir" data-id="' + esc(String(pe.id)) + '" data-decision="aprobar">Reintentar el armado</button>'
      + '<button type="button" class="btn-mod bad" data-cj="pedido-subir-decidir" data-id="' + esc(String(pe.id)) + '" data-decision="descartar">Descartar</button></div>';
  } else if (pe.estado === 'armado') {
    const a = pe.armado || {};
    acciones = '<div style="font-size:13.5px;font-weight:700;color:#14743F">✅ Armado: sale ' + esc(a.dia ? conserjeFechaLinda(a.dia) : '') + (a.hora ? ' · ' + esc(a.hora) : '') + '</div>'
      + (a.desplazado_post_id ? '<div style="font-size:12.5px;color:var(--mut);margin-top:4px">El posteo de Posty de ese día se movió para no pisarlo (un día, un posteo).</div>' : '');
  } else if (pe.estado === 'descartado') {
    acciones = '<div style="font-size:13.5px;font-weight:700;color:var(--mut)">Descartado: no se construye nada.</div>';
  } else {
    acciones = '<div>'
      + '<button type="button" class="btn-mod ok" data-cj="pedido-subir-decidir" data-id="' + esc(String(pe.id)) + '" data-decision="aprobar">✓ Aprobar — se arma para mañana</button>'
      + '<button type="button" class="btn-mod bad" data-cj="pedido-subir-decidir" data-id="' + esc(String(pe.id)) + '" data-decision="descartar">Descartar</button></div>';
  }
  return '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">' + izq + der + '</div>'
    + '<div style="margin-top:10px">' + acciones + '</div>';
}

function conserjePedidoSubirItemHTML(pe) {
  const abierto = String(conserjeEstado.pedidoSubirAbierto || '') === String(pe.id);
  // (MICRO-PIEZA DEL TABLERO · compuesto conserje) El cliente se
  // identifica por su negocio y su @ cuando el payload los trae
  // (subirPedidoPublico los suma desde profiles); el email queda de
  // respaldo, como hasta v1044.
  const quien = pe.business_name
    ? esc(pe.business_name) + (pe.ig_username ? ' <span style="font-weight:600;font-size:13px;color:var(--mut)">@' + esc(pe.ig_username) + '</span>' : '')
    : esc(pe.email || ('Cliente ' + pe.user_id));
  let h = '<div class="card" style="padding:12px;margin-bottom:10px;background:#FBFDFE">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="font-weight:800;font-size:14.5px">' + quien + '</div>' + conserjePedidoSubirChip(pe) + '</div>'
    + '<div style="font-size:12.5px;color:var(--mut);margin-top:2px">' + esc(String(pe.created_at || '').slice(0, 16)) + ' · desde el tab Subir</div>'
    + '<div style="font-size:14px;line-height:1.5;margin-top:6px">🎙 ' + esc(pe.nota || '') + '</div>'
    + '<button type="button" class="btn btn-secondary" data-cj="pedido-subir-ver" data-id="' + esc(String(pe.id)) + '" style="margin-top:8px;min-height:40px;font-size:13.5px">' + (abierto ? 'Ocultar' : 'Ver qué salió →') + '</button>';
  if (abierto) h += conserjePedidoSubirDetalleHTML(pe);
  return h + '</div>';
}

function conserjePedidosSubirHTML() {
  const d = conserjeEstado.pedidosSubir;
  if (!d) return '';
  if (!d.pedidos || !d.pedidos.length) return '<div class="d">Todavía no hay pedidos desde Subir.</div>';
  return d.pedidos.map(conserjePedidoSubirItemHTML).join('');
}

function conserjePedidosSubirPintar() {
  // (LOTE CONSERJE-REVISAR-COMPLETO) Ídem pedidos por voz: la señal
  // de la sección se refresca desde su propia lista al pintar.
  try {
    const d = conserjeEstado.pedidosSubir;
    if (d && d.pedidos) conserjeConteoSeccionActualizar('subir', d.pedidos.filter((x) => x.estado === 'pendiente_revision').length);
  } catch (e) {}
  try {
    const box = $('#cjPedidosSubir');
    if (box && conserjeEstado.pedidosSubir) box.innerHTML = conserjePedidosSubirHTML();
  } catch (e) { /* sin DOM (vm): la sección se pinta al cargar */ }
}

async function conserjePedidosSubirCargar() {
  const box = $('#cjPedidosSubir');
  if (box) box.innerHTML = '<div class="d">⏳ Cargando los pedidos…</div>';
  try {
    const d = await adminApi('support/conserje/pedidos-subir', 'GET');
    if (!d || !d.ok) throw new Error('sin datos');
    conserjeEstado.pedidosSubir = d;
    // El servidor cuenta los pendientes desde esta misma tabla.
    if (typeof d.pendientes === 'number') conserjeConteoSeccionActualizar('subir', d.pendientes);
    conserjePedidosSubirPintar();
    const btn = document.querySelector('[data-cj="pedidos-subir"]');
    if (btn) btn.textContent = 'Actualizar los pedidos';
  } catch (e) { if (box) box.innerHTML = '<div class="d">No se pudieron cargar los pedidos. Probá de nuevo.</div>'; }
}

async function conserjePedidoSubirDecidir(t) {
  const id = Number(t.getAttribute('data-id') || '');
  const dec = t.getAttribute('data-decision') || '';
  if (!id || (dec !== 'aprobar' && dec !== 'descartar')) return;
  t.disabled = true;
  const avisar = (msg) => {
    const box = $('#cjPedidosSubir');
    if (box) {
      const warn = document.createElement('div');
      warn.className = 'warn';
      warn.textContent = msg;
      box.prepend(warn);
    }
  };
  try {
    const r = await adminApi('support/conserje/pedidos-subir/' + id + '/' + dec, 'POST', {});
    if (!r || !r.ok) throw new Error('sin ok');
    const d = conserjeEstado.pedidosSubir;
    if (d && d.pedidos && r.pedido) {
      const i = d.pedidos.findIndex((x) => Number(x.id) === id);
      if (i >= 0) d.pedidos[i] = r.pedido;
    }
    conserjePedidosSubirPintar();
  } catch (e) {
    t.disabled = false;
    const data = (e && e.data) || {};
    if (data.pedido) {
      // 502: la aprobación quedó registrada pero el armado no salió;
      // el pedido actualizado viaja en el cuerpo y se pinta tal cual
      // quedó (aprobado, con el motivo, reintentable).
      const d = conserjeEstado.pedidosSubir;
      if (d && d.pedidos) {
        const i = d.pedidos.findIndex((x) => Number(x.id) === id);
        if (i >= 0) d.pedidos[i] = data.pedido;
      }
      conserjePedidosSubirPintar();
      avisar('Se aprobó, pero el armado no salió (' + (data.error || 'armado_fallido') + '). El pedido quedó aprobado: se puede reintentar.');
    } else if (data.error === 'ya_armado' || data.error === 'ya_descartado') {
      avisar('Ese pedido ya estaba ' + (data.error === 'ya_armado' ? 'armado' : 'descartado') + '. Actualizá la lista.');
    } else {
      avisar('No se pudo guardar la decisión. Probá de nuevo.');
    }
  }
}

// ---------- 🗂 Eventos del equipo (LOTE CONSERJE-REVISAR-COMPLETO) ----------
// Lee GET support/team-log: el registro support_team_log tal cual lo
// escribe cada acción del equipo. Cada fila ya trae del servidor la
// etiqueta legible de la acción, el negocio del cliente y el cuándo
// en la zona de la cuenta. Solo lectura: sin botones de acción.
function conserjeEventoItemHTML(e) {
  const quien = e.business_name
    ? esc(e.business_name) + (e.ig_username ? ' <span style="font-weight:600;color:var(--mut)">@' + esc(e.ig_username) + '</span>' : '')
    : (e.user_id ? 'Cliente ' + esc(String(e.user_id)) : 'General');
  const ref = e.post_id ? ' · posteo #' + esc(String(e.post_id)) : (e.case_id ? ' · caso #' + esc(String(e.case_id)) : '');
  return '<div style="padding:10px 0;border-bottom:1px solid var(--line)">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="font-weight:800;font-size:13.5px">' + esc(e.etiqueta || e.action || '') + '</div><div style="font-size:12px;color:var(--mut);white-space:nowrap">' + esc(e.cuando || String(e.created_at || '').slice(0, 16)) + '</div></div>'
    + '<div style="font-size:12.5px;color:var(--mut);margin-top:2px">' + quien + ref + (e.actor ? ' · ' + esc(e.actor) : '') + '</div>'
    + (e.detalle ? '<div style="font-size:13px;line-height:1.5;margin-top:4px">' + esc(e.detalle) + '</div>' : '')
    + '</div>';
}
function conserjeEventosHTML() {
  const d = conserjeEstado.eventos;
  if (!d) return '';
  if (!d.log || !d.log.length) return '<div class="d">Todavía no hay eventos registrados.</div>';
  return d.log.map(conserjeEventoItemHTML).join('');
}
function conserjeEventosPintar() {
  try {
    const box = $('#cjEventos');
    if (box && conserjeEstado.eventos) box.innerHTML = conserjeEventosHTML();
  } catch (e) { /* sin DOM (vm): la sección se pinta al cargar */ }
}
async function conserjeEventosCargar() {
  const box = $('#cjEventos');
  if (box) box.innerHTML = '<div class="d">⏳ Cargando los eventos…</div>';
  try {
    const d = await adminApi('support/team-log?limit=50', 'GET');
    if (!d || !d.ok) throw new Error('sin datos');
    conserjeEstado.eventos = d;
    conserjeEventosPintar();
    const btn = document.querySelector('[data-cj="eventos"]');
    if (btn) btn.textContent = 'Actualizar los eventos';
  } catch (e) { if (box) box.innerHTML = '<div class="d">No se pudieron cargar los eventos. Probá de nuevo.</div>'; }
}

async function conserjeCargar() {
  const card = $('#conserjeCard');
  if (card) card.innerHTML = '<div class="d">⏳ Cargando…</div>';
  if (typeof adminApi !== 'function') {
    if (card) card.innerHTML = '<div class="d">No se pudo cargar el conserje. Probá de nuevo.</div>';
    return;
  }
  try {
    const d = await adminApi('support/conserje/revision', 'GET');
    conserjeEstado.datos = d;
    // (LOTE CONSERJE-REVISAR-COMPLETO) El conteo de pendientes de
    // pedidos por audio viaja con la revisión: queda en el estado y
    // los encabezados de sección lo muestran desde esta misma carga.
    if (d && d.pedidos_pendientes) conserjeEstado.conteos = d.pedidos_pendientes;
    // (LOTE CONSERJE-FLUJO-UNICO) Las fuentes de la home nueva: el
    // embudo, las alertas de salud y las corridas en vivo. Cada una es
    // fail-soft: si una falla, su sección no se pinta — la revisión
    // (la fuente principal) ya cargó y manda.
    try { conserjeEstado.numeros = await adminApi('funnel?era=all', 'GET'); } catch (e) { conserjeEstado.numeros = null; }
    try { const al = await adminApi('alerts', 'GET'); conserjeEstado.alertas = (al && al.alerts) || []; } catch (e) { conserjeEstado.alertas = null; }
    try { conserjeEstado.emails = await adminApi('conserje/emails-mes', 'GET'); } catch (e) { conserjeEstado.emails = null; }
    conserjeEstado.vivo = await conserjeVivoCargar();
    conserjeRender();
  } catch (e) {
    if (e && e.adminAuthFailed) return;
    if (card) card.innerHTML = '<div class="d">No se pudo cargar la revisión. Probá de nuevo.</div>';
  }
}

async function conserjeView() {
  return `<div class="page-head"><div class="ph-ico">${pzIc('concierge', 26) || pzIc('users', 26)}</div><div class="ph-txt"><h1>Conserje</h1><p class="sub">La revisión de la noche · para mañana</p></div></div>
  <div id="conserjeCard"><div class="d">⏳ Cargando…</div></div>`;
}

async function bindConserje() {
  const card = $('#conserjeCard');
  if (!card) return;
  // adminToken/adminApi viven en chunk-admin.js: si se entra directo a
  // #/app/conserje, ese chunk todavía no cargó — se trae antes de usarlos.
  try { await loadChunk('admin'); } catch (e) {}
  if (typeof adminToken !== 'function' || typeof adminApi !== 'function') {
    card.innerHTML = '<div class="d">No se pudo cargar el conserje. Probá de nuevo.</div>';
    return;
  }
  if (!adminToken()) {
    let gateMsg = '';
    try { gateMsg = sessionStorage.getItem('posta_admin_msg') || ''; sessionStorage.removeItem('posta_admin_msg'); } catch (e) {}
    card.innerHTML = `<h3 style="margin:0 0 8px">${pzIc('lock', 16)} Acceso restringido</h3>
      <p style="color:var(--mut);font-size:13.5px;line-height:1.6">El conserje es solo para el dueño. Pegá el token de admin para entrar.</p>
      ${gateMsg ? `<p style="color:var(--mut);font-size:13px">${esc(gateMsg)}</p>` : ''}
      <div style="display:flex;gap:8px;margin-top:12px"><input id="cjToken" type="password" placeholder="Token de admin" autocomplete="off" style="flex:1;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:14px"><button class="btn btn-primary" id="cjTokenBtn">Entrar</button></div>`;
    const btn = $('#cjTokenBtn');
    if (btn) btn.onclick = () => {
      const v = ($('#cjToken') || {}).value || '';
      if (!v.trim()) return;
      try { localStorage.setItem('posta_admin_token', v.trim()); } catch (e) {}
      conserjeCargar();
    };
    return;
  }
  if (card.__cjBound) return;
  card.__cjBound = true;
  card.addEventListener('click', async (ev) => {
    // (v951) Imagen en grande: el click en una imagen de Conserje abre el
    // visor en el mismo lugar, sin disparar la acción de la tarjeta (en
    // la lista, la foto NO abre el detalle; el resto de la tarjeta sí).
    const img = ev.target && ev.target.closest ? ev.target.closest('img[data-cj-img]') : null;
    if (img) { conserjeImgGrandeAbrir(img.getAttribute('src')); return; }
    const t = ev.target.closest('[data-cj]');
    if (!t) return;
    const acc = t.getAttribute('data-cj');
    const uid = t.getAttribute('data-user');
    const d = conserjeEstado.datos || {};
    if (acc === 'ver') {
      // (v906) Un clic dentro de la caja de arreglo de una tarjeta de la
      // lista (el textarea) no debe abrir el detalle: la caja no tiene
      // data-cj y el closest caería en la tarjeta (data-cj="ver").
      if (ev.target.closest && ev.target.closest('.cj-arreglo')) return;
      conserjeEstado.notaGuardada = null; conserjeEstado.vistaId = uid; conserjeRender(); window.scrollTo(0, 0); return;
    }
    if (acc === 'feed') { conserjeFeedAbrir(uid, t.getAttribute('data-post')); return; }
    if (acc === 'volver') { conserjeEstado.notaGuardada = null; conserjeEstado.vistaId = null; conserjeRender(); window.scrollTo(0, 0); return; }
    if (acc === 'arreglar') {
      // (v906) En la lista, cada tarjeta lleva su propia caja (.cj-arreglo):
      // se busca dentro de la tarjeta del botón. En el detalle la caja no
      // vive dentro de una .card y el fallback por id la cubre.
      const cardEl = t.closest ? t.closest('.card') : null;
      const box = (cardEl && cardEl.querySelector && cardEl.querySelector('.cj-arreglo')) || $('#cjArreglo');
      if (box) { box.style.display = box.style.display === 'none' ? 'block' : 'none'; }
      return;
    }
    if (acc === 'cap-mas') {
      // (v906) En la lista hay UN caption por tarjeta: se expande el de la
      // propia tarjeta. En el detalle el caption no vive dentro de una
      // .card y el fallback document-wide lo cubre.
      const cardEl = t.closest ? t.closest('.card') : null;
      const txt = (cardEl && cardEl.querySelector && cardEl.querySelector('.cj-cap-txt')) || document.querySelector('.cj-cap-txt');
      if (txt) {
        const full = txt.classList.toggle('cj-cap-full');
        t.textContent = full ? 'Ver menos' : 'Ver más';
      }
      return;
    }
    if (acc === 'nota-guardar') {
      const inp = $('#cjNota');
      const msg = $('#cjNotaMsg');
      const nota = inp ? inp.value : '';
      try {
        await adminApi('support/conserje/nota', 'POST', { user_id: Number(uid), nota });
        // Guardar en local y mostrar "Guardada ✓" sin recargar toda la
        // revisión: el reload borraba el aviso. La nota ya vive en la
        // ficha del ítem, que es lo que re-renderiza.
        const dd = conserjeEstado.datos;
        const todos = dd ? (dd.items || []).concat(dd.sin_posteo || []) : [];
        const it2 = todos.find((x) => String(x.user_id) === String(uid));
        if (it2 && it2.ficha) it2.ficha.nota = { texto: nota };
        conserjeEstado.notaGuardada = String(uid);
        conserjeRender();
      } catch (e) { if (msg) { msg.textContent = 'No se pudo guardar. Probá de nuevo.'; msg.style.color = '#d64545'; } }
      return;
    }
    if (acc === 'precio-guardar') {
      // (LOTE PRECIO-ESPECIAL-EN-EL-PASE · ampliación) Guarda el
      // especial del cliente abierto contra el endpoint del v1445 y
      // repinta la caja con la respuesta (precio efectivo + sync).
      const montoInp = $('#cjPrecioMonto');
      const notaInp = $('#cjPrecioNota');
      const msgP = $('#cjPrecioMsg');
      t.disabled = true;
      try {
        const j = await adminApi('conserje/precio-especial', 'POST', { user_id: Number(uid), monto: Number(montoInp ? montoInp.value : 0), nota: notaInp ? notaInp.value : '' });
        if (!j || !j.ok) throw new Error((j && j.error) || 'error');
        conserjePrecioData = { uid: Number(uid), precio: j.precio };
        conserjePrecioPintar();
        const msg2 = $('#cjPrecioMsg');
        if (msg2) { msg2.textContent = j.sync === 'pendiente' ? 'Precio guardado. Ya está pagando: aplica cuando se re-suscriba.' : 'Precio especial guardado ✓'; msg2.style.color = '#14743f'; }
      } catch (e) {
        if (msgP) { msgP.textContent = (e && e.data && e.data.texto) || 'No se pudo guardar el precio. Probá de nuevo.'; msgP.style.color = '#B3261E'; }
        t.disabled = false;
      }
      return;
    }
    if (acc === 'precio-quitar') {
      const msgQ = $('#cjPrecioMsg');
      t.disabled = true;
      try {
        const j = await adminApi('conserje/precio-especial', 'POST', { user_id: Number(uid), quitar: true });
        if (!j || !j.ok) throw new Error((j && j.error) || 'error');
        conserjePrecioData = { uid: Number(uid), precio: j.precio };
        conserjePrecioPintar();
        const msg2 = $('#cjPrecioMsg');
        if (msg2) { msg2.textContent = 'Volvió a su precio de siempre ✓'; msg2.style.color = '#14743f'; }
      } catch (e) {
        if (msgQ) { msgQ.textContent = 'No se pudo quitar el precio especial. Probá de nuevo.'; msgQ.style.color = '#B3261E'; }
        t.disabled = false;
      }
      return;
    }
    if (acc === 'chat') {
      // (CHAT-FOTO) El conserje lee el hilo del cliente: el pedido de cambio
      // de una foto vive en el chat, y sin leerlo el cambio no se puede hacer.
      const box = $('#cjChat');
      if (!box) return;
      // Si el chat ya se cargó, el botón alterna mostrar/ocultar sin
      // volver a pedirlo: el hilo vive en el box hasta el próximo render.
      if (box.dataset && box.dataset.cjChat === '1') {
        const oculto = box.style.display === 'none';
        box.style.display = oculto ? '' : 'none';
        t.textContent = oculto ? '💬 Ocultar el chat' : '💬 Ver el chat con Posty';
        return;
      }
      if (box) box.innerHTML = '<div class="d">⏳ Cargando el chat…</div>';
      try {
        const j = await adminApi('support/' + Number(uid) + '/journey', 'GET');
        if (!j || !j.ok) throw new Error('sin journey');
        const msgs = (j.chat || []).map((m) => {
          let t = String(m.text || '');
          const fm = t.match(/\[foto:([^\]]+)\]/);
          const img = fm ? '<img src="' + esc((fm[1] || '').trim()) + '" alt="" data-cj-img style="width:100%;border-radius:12px;display:block;margin-top:6px;cursor:zoom-in" onerror="this.style.display=\'none\'">' : '';
          t = t.replace(/\[foto:[^\]]+\]/g, '').trim();
          return '<div style="padding:8px 10px;border-radius:12px;margin-bottom:6px;background:' + (m.role === 'user' ? '#E8F4FB' : '#fff') + ';border:1px solid var(--line);font-size:13.5px;line-height:1.5"><b style="font-size:12px;color:var(--mut)">' + (m.role === 'user' ? 'Cliente' : 'Posty') + '</b><div>' + esc(t) + '</div>' + img + '</div>';
        }).join('');
        const fotos = (j.fotos_recientes || []).map((f) => '<img src="' + esc(f.file_path || '') + '" alt="" data-cj-img style="width:72px;height:72px;object-fit:cover;border-radius:10px;cursor:zoom-in" onerror="this.style.display=\'none\'">').join('');
        if (box) {
          box.innerHTML = '<div style="font-weight:800;font-size:14px;margin-bottom:8px">Chat con Posty (últimos ' + (j.chat || []).length + ' mensajes)</div>'
          + (fotos ? '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">' + fotos + '</div><div style="font-size:12.5px;color:var(--mut);margin-bottom:10px">Fotos recientes del cliente, las que el chat menciona.</div>' : '')
          + (msgs || '<div class="d">Sin mensajes todavía.</div>');
          if (box.dataset) box.dataset.cjChat = '1';
        }
        t.textContent = '💬 Ocultar el chat';
      } catch (e) { if (box) box.innerHTML = '<div class="d">No se pudo cargar el chat. Probá de nuevo.</div>'; }
      return;
    }
    if (acc === 'pedidos-voz') { await conserjePedidosVozCargar(); return; }
    if (acc === 'eventos') { await conserjeEventosCargar(); return; }
    if (acc === 'pedido-ver') {
      const pidVoz = t.getAttribute('data-id');
      conserjeEstado.pedidoAbierto = String(conserjeEstado.pedidoAbierto || '') === String(pidVoz) ? 0 : pidVoz;
      conserjePedidosVozPintar();
      return;
    }
    if (acc === 'pedido-decidir') { await conserjePedidoDecidir(t); return; }
    if (acc === 'pedidos-subir') { await conserjePedidosSubirCargar(); return; }
    if (acc === 'pedido-subir-ver') {
      const pidSub = t.getAttribute('data-id');
      conserjeEstado.pedidoSubirAbierto = String(conserjeEstado.pedidoSubirAbierto || '') === String(pidSub) ? 0 : pidSub;
      conserjePedidosSubirPintar();
      return;
    }
    if (acc === 'pedido-subir-decidir') { await conserjePedidoSubirDecidir(t); return; }
    if (acc === 'foco-saltear') {
      // (LOTE CONSERJE-FLUJO-UNICO) Saltear: el posteo en foco queda
      // pendiente y la cola muestra el que sigue (la tira «SIGUE»).
      conserjeEstado.focoUid = uid;
      conserjeRender();
      return;
    }
    if (acc === 'decidir' || acc === 'armar') {
      const enDetalle = !!conserjeEstado.vistaId;
      const decision = acc === 'armar' ? 'pedir' : t.getAttribute('data-decision');
      let nota = '';
      if (t.getAttribute('data-nota') === '1') {
        // (v906) En la lista, cada tarjeta lleva su propio textarea
        // (.cj-arreglo-nota): se busca dentro de la tarjeta del botón. En
        // el detalle el textarea no vive dentro de una .card y el fallback
        // por id lo cubre.
        const cardEl = t.closest ? t.closest('.card') : null;
        const ta = (cardEl && cardEl.querySelector && cardEl.querySelector('.cj-arreglo-nota')) || $('#cjArregloNota');
        nota = ta ? ta.value : '';
      }
      t.disabled = true;
      try {
        const body = { user_id: Number(uid), fecha_posteo: t.getAttribute('data-fecha'), decision, nota };
        if (acc === 'decidir') body.post_id = Number(t.getAttribute('data-post'));
        const r = acc === 'armar'
          ? await adminApi('support/conserje/revision/armar', 'POST', body)
          : await adminApi('support/conserje/revision/decidir', 'POST', body);
        if (!r || !r.ok) throw new Error((r && r.error) || 'error');
        await conserjeCargar();
        conserjeEstado.notaGuardada = null;
        if (enDetalle) {
          // Avanzar SOLO al siguiente cliente pendiente (un toque por
          // decisión, sin volver a la lista a buscar el siguiente). Si no
          // queda ninguno, la lista muestra "la noche está cerrada".
          const sig = conserjeSiguientePendiente(conserjeEstado.datos, uid);
          if (sig) { conserjeEstado.vistaId = String(sig.user_id); conserjeRender(); }
          else { conserjeEstado.vistaId = null; conserjeRender(); }
          window.scrollTo(0, 0);
        } else {
          // (LOTE CONSERJE-FLUJO-UNICO) Desde la home manda el foco:
          // al decidir, la cola avanza sola al siguiente posteo
          // pendiente, sin salir de la home ni abrir el detalle.
          const sigF = conserjeSiguienteFoco(conserjeEstado.datos, uid);
          conserjeEstado.focoUid = sigF ? String(sigF.user_id) : null;
          conserjeRender();
        }
      } catch (e) {
        t.disabled = false;
        if (card) {
          const warn = document.createElement('div');
          warn.className = 'card';
          warn.style.cssText = 'padding:12px;margin-top:12px;background:#FFF6D6;border:1px solid #FEC14D;font-size:13.5px';
          warn.textContent = 'No se pudo guardar la decisión. Probá de nuevo.';
          card.prepend(warn);
        }
      }
      return;
    }
  });
  // (v849) Deep link ?user=<uid>: abrir el detalle de ese cliente.
  // Se fija ANTES de cargar para que conserjeCargar no lo resetee.
  const cjDeepUser = conserjeUserFromHash(typeof location !== 'undefined' ? location.hash : '');
  if (cjDeepUser) conserjeEstado.vistaId = String(cjDeepUser);
  await conserjeCargar();
  // Si el detalle se abrió, ir directo al chat con Posty (el botón
  // «Ver el chat con Posty»): la push avisa de un cambio y el dueño
  // quiere verlo en un toque. Fail-soft: si no hay botón, no pasa nada.
  if (cjDeepUser) {
    try {
      const b = card.querySelector('[data-cj="chat"]');
      if (b) b.click();
    } catch (e) {}
  }
}
