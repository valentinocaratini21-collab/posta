/* chunk-creator.js — Lazy chunk de Posty.
 * Se carga bajo demanda vía loadChunk('creator') desde app.js (NO va con <script> en index.html:
 * cargarlo ahí anularía el ahorro del primer pantallazo).
 * Es un <script> clásico: comparte el scope global con app.js; las funciones declaradas
 * acá quedan disponibles como globales una vez cargado el chunk.
 * REGLA: no agregar top-level let/const/var con nombres que ya existan en app.js u otro chunk
 * (duplicar un let/const entre scripts clásicos es SyntaxError).
 * Versión del archivo: ?v=PLACEHOLDER — la reemplaza el coordinador al armar el zip.
 */


/* ---------- CREAR ---------- */
let CREATOR_OPEN = false; // el creador manual vive dentro de Mi semana, plegado hasta que se abre
let CREATOR = { step: 1, topic: '', caption: '', hashtags: '', tpl: 'gradiente', pal: 0, palTouched: false, title: '', subtitle: '', handle: '', imagePath: '', photo: '', options: null, detected: null, recommendedIndex: 0, recommendedReason: '', feedback: '', productPhoto: '', selected: [], cardPhoto: {}, carouselMode: false, carouselPhotos: [], isCarousel: false };

function creatorChips() {
  const p = (typeof PROFILE !== 'undefined' && PROFILE) || {};
  const en = (typeof ME !== 'undefined' && ME && ME.lang === 'en');
  const biz = p.business_name || (en ? 'your business' : 'tu negocio');
  if (en) {
    const ME_MAP = {
      ropa: ["This week's new arrivals", "Today's featured piece", 'Sale: up to 40% off'],
      gastronomia: ['2x1 pizza promo', 'New dish on the menu', "Today's menu"],
      cafeteria: ['New house latte', 'Snack promo', 'Specialty coffee'],
      belleza: ['New treatment', "This month's promo", 'Before and after'],
      barberia: ["This week's cut", 'Cut + beard promo', 'Book your appointment'],
      fitness: ['New class this week', 'First month promo', 'Starter routine'],
      salud: ['New service', 'Appointments available', 'Health tip'],
      mascotas: ['News for your pet', 'Food promo', 'Care tip'],
      servicios: ['New service', 'Promo this month', 'Get your quote'],
      educacion: ['New course', 'Enrollment open', 'Free class'],
      tecnologia: ['New product', "This week's deal", 'Tech tip'],
      hogar: ['News for your home', 'Decor promo', 'Before and after'],
      inmobiliaria: ['New property', "This week's opportunity", 'Check out this apartment'],
      eventos: ['Next event', 'Tickets available', 'How the last one went'],
      viajes: ['New destination', 'Package promo', 'Weekend getaway'],
      arte: ['New piece', 'My creative process', 'Commission your piece'],
      otro: [`What's new at ${biz}`, "This week's promo", 'Behind the scenes'],
    };
    return ME_MAP[p.category] || ME_MAP.otro;
  }
  const M = {
    ropa: ['Nuevo ingreso de la semana', 'Prenda destacada de hoy', 'Sale: hasta 40% off'],
    gastronomia: ['Promo 2x1 en pizzas', 'Plato nuevo de la carta', 'Menú del día'],
    cafeteria: ['Latte nuevo de la casa', 'Promo merienda', 'Café de especialidad'],
    belleza: ['Tratamiento nuevo', 'Promo del mes', 'Antes y después'],
    barberia: ['Corte de la semana', 'Promo corte + barba', 'Reservá tu turno'],
    fitness: ['Clase nueva esta semana', 'Promo primer mes', 'Rutina para arrancar'],
    salud: ['Nuevo servicio', 'Turnos disponibles', 'Tip de salud'],
    mascotas: ['Novedad para tu mascota', 'Promo en alimento', 'Tip para cuidarla'],
    servicios: ['Servicio nuevo', 'Promo este mes', 'Pedí tu presupuesto'],
    educacion: ['Curso nuevo', 'Inscripciones abiertas', 'Clase gratuita'],
    tecnologia: ['Producto nuevo', 'Oferta de la semana', 'Tip tecnológico'],
    hogar: ['Novedad para tu casa', 'Promo en deco', 'Antes y después'],
    inmobiliaria: ['Nueva propiedad', 'Oportunidad de la semana', 'Conocé este depto'],
    eventos: ['Próximo evento', 'Entradas disponibles', 'Así fue el último'],
    viajes: ['Nuevo destino', 'Promo en paquetes', 'Escapada del finde'],
    arte: ['Obra nueva', 'Mi proceso creativo', 'Encargá tu pieza'],
    otro: [`Lo nuevo de ${biz}`, 'Promo de la semana', 'Detrás de escena'],
  };
  return M[p.category] || M.otro;
}

function creatorView(embed) {
  const c = CREATOR;
  const head1 = embed ? '' : `<div class="page-head"><div class="ph-ico">${pzIc('sparkle', 26)}</div><div class="ph-txt"><h1>${gzT('Crear posteo', 'Create post')}</h1><p class="sub">${gzT('Paso 1 de 3 — Nosotros pensamos la estrategia. Vos solo aprobás.', 'Step 1 of 3 — We think the strategy. You just approve.')}</p></div></div>`;
  const head2 = embed ? '' : `<div class="page-head"><div class="ph-ico">${pzIc('sparkle', 26)}</div><div class="ph-txt"><h1>${gzT('Crear posteo', 'Create post')}</h1><p class="sub">${gzT('Paso 2 de 3 — El diseño ya está listo. Retocalo si querés.', 'Step 2 of 3 — The design is ready. Touch it up if you want.')}</p></div></div>`;
  const head3 = embed ? '' : `<div class="page-head"><div class="ph-ico">${pzIc('sparkle', 26)}</div><div class="ph-txt"><h1>${gzT('Crear posteo', 'Create post')}</h1><p class="sub">${gzT('Paso 3 de 3 — Programalo y olvidate.', 'Step 3 of 3 — Schedule it and forget it.')}</p></div></div>`;
  const headO = embed ? '' : `<div class="page-head"><div class="ph-ico">${pzIc('palette', 20)}</div><div class="ph-txt"><h1>${gzT('Tus 6 diseños', 'Your 6 designs')}</h1><p class="sub">${gzT('Te recomendamos la marcada con ⭐. Si preferís otra, elegila y programala.', 'We recommend the one marked with ⭐. If you prefer another, pick it and schedule it.')}</p></div></div>`;
  const stepsBar = `<div class="steps-bar">${[1, 2, 3].map(i => `<div class="s ${i <= c.step ? 'on' : ''}"></div>`).join('')}</div>`;
  if (c.step === 1) {
    return `
    ${head1}
    ${stepsBar}
    <div class="card">
      <div class="field"><label>${gzT('¿Alguna idea en mente?', 'Any idea in mind?')} <span style="font-weight:400;color:var(--mut)">(${gzT('opcional', 'optional')})</span></label>
        <textarea id="c_topic" placeholder="${esc(gzT('Ej: ', 'E.g.: ') + creatorChips().map(t => '"' + t + '"').join(', '))}">${esc(c.topic)}</textarea>
        <div class="hint">${gzT('Si no escribís nada, igual te armamos el posteo con nuestra estrategia. Una frase alcanza si querés guiarnos.', 'If you write nothing, we still build your post with our strategy. One line is enough if you want to guide us.')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          ${creatorChips().map(t => `<button class="btn btn-ghost btn-sm" data-chip="${esc(t)}" type="button">${esc(t)}</button>`).join('')}
        </div></div>
      <div class="field"><label>${pzIc('camera', 14)} ${gzT('Foto de tu producto', 'Photo of your product')} <span style="font-weight:400;color:var(--mut)">(${gzT('opcional', 'optional')})</span></label>
        <div id="c_prodPhotoBox"></div>
        <input type="file" id="c_prodPhotoFile" accept="image/*" style="display:none">
        <div class="hint">${gzT('Si la subís, las 6 opciones usan TU foto. Ideal para vender tu producto exacto. Si no, usamos fotos del banco.', 'If you upload it, the 6 options use YOUR photo. Ideal for selling your exact product. If not, we use stock photos.')}</div></div>
      <button class="btn btn-primary" id="btnGen">${pzIc('sparkle', 18)} ${gzT('Armar mi posteo', 'Build my post')}</button>
      <div id="genErr"></div>
      <div id="genOut" style="margin-top:24px;${c.caption ? '' : 'display:none'}">
        <div class="field"><label>Caption</label><textarea id="c_caption" style="min-height:150px">${esc(c.caption)}</textarea></div>
        <div class="field"><label>Hashtags</label><textarea id="c_tags" style="min-height:70px">${esc(c.hashtags)}</textarea></div>
        <button class="btn btn-primary" id="btnToDesign">${gzT('Siguiente: diseñar imagen', 'Next: design the image')} ${pzIc('arrowRight', 16)}</button>
      </div>
    </div>`;
  }
  if (c.step === 2) {
    return `
    ${head2}
    ${stepsBar}
    <div class="designer">
      <div>
        <div class="card" style="padding:22px">
          <h3>${gzT('Plantilla', 'Template')}</h3>
          <div class="tpl-grid">
            ${['gradiente', 'claro', 'noche', 'promo'].map(t => `<div class="tpl ${c.tpl === t ? 'on' : ''}" data-tpl="${t}">${t[0].toUpperCase() + t.slice(1)}</div>`).join('')}
          </div>
          <h3 style="margin-top:18px">${gzT('Paleta', 'Palette')}</h3>
          <div class="pal-row">${getPalettes().map((p, i) => `<div class="pal ${c.pal === i ? 'on' : ''}" data-pal="${i}" title="${p.name}${p.brand ? gzT(' (tus colores)', ' (your colors)') : ''}" style="background:linear-gradient(135deg,${p.c.join(',')});${p.brand ? 'box-shadow:0 0 0 2px var(--yl)' : ''}"></div>`).join('')}</div>
          <div class="field" style="margin-top:18px"><label>${gzT('Título', 'Headline')}</label><input id="d_title" value="${esc(c.title)}" placeholder="${gzT('HASTA 40% OFF', 'UP TO 40% OFF')}"></div>
          <div class="field"><label>${gzT('Subtítulo', 'Subtitle')}</label><input id="d_sub" value="${esc(c.subtitle)}" placeholder="${gzT('Solo esta semana', 'This week only')}"></div>
          <div class="field"><label>${gzT('Usuario de Instagram (sin @)', 'Instagram username (no @)')}</label><input id="d_handle" value="${esc(c.handle || (PROFILE?.ig_username || ''))}" placeholder="${gzT('tunegocio', 'yourbusiness')}"></div>
          <div class="field"><label>${c.carouselMode ? gzT('Fotos del carrusel', 'Carousel photos') : gzT('Foto del producto (opcional)', 'Product photo (optional)')}</label>
            ${c.carouselMode ? `
            <div id="photoLib" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
              ${assetPhotos().map(a => {
                const ord = c.carouselPhotos.indexOf(a.file_path);
                return `<div style="position:relative;cursor:pointer" data-carlib="${esc(a.file_path)}">`
                  + `<img src="${esc(a.file_path)}" style="width:64px;height:80px;object-fit:cover;border-radius:10px;border:2px solid ${ord >= 0 ? 'var(--cel)' : 'var(--line)'}">`
                  + (ord >= 0 ? `<span class="car-ord">${ord + 1}</span>` : '') + `</div>`;
              }).join('')}
            </div>
            <div class="hint">${gzT('Elegí de 2 a 10 fotos para el carrusel — la primera es la portada. Tocá de nuevo para sacar.', 'Pick 2 to 10 photos for the carousel — the first one is the cover. Tap again to remove.')}</div>
            <div style="margin-top:8px"><button class="btn btn-ghost btn-sm" id="btnCarouselOff" type="button">${pzIc('arrowLeft', 14)} ${gzT('Volver a foto única', 'Back to single photo')}</button></div>
            <div id="carErr"></div>` : (c.photo ? `
            <div style="display:flex;gap:10px;align-items:center">
              <img src="${c.photo}" style="width:64px;height:80px;object-fit:cover;border-radius:10px;border:1px solid var(--line)">
              <div style="display:flex;gap:8px">
                <button class="btn btn-ghost btn-sm" id="btnPhotoCh" type="button">${gzT('Cambiar', 'Change')}</button>
                <button class="btn btn-ghost btn-sm" id="btnPhotoRm" type="button">${gzT('Quitar', 'Remove')}</button>
              </div>
            </div>` : `
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-ghost btn-sm" id="btnPhotoAdd" type="button">${pzIc('camera', 18)} ${gzT('Subir foto', 'Upload photo')}</button>
              ${assetPhotos().length ? `<button class="btn btn-ghost btn-sm" id="btnPhotoLib" type="button">${pzIc('image', 18)} ${gzT('Mis fotos', 'My photos')}</button>` : ''}
              ${assetPhotos().length >= 2 ? `<button class="btn btn-ghost btn-sm" id="btnCarousel" type="button">${pzIc('layers', 18)} ${gzT('Carrusel', 'Carousel')}</button>` : ''}
            </div>
            <div id="photoLib" style="display:none;gap:8px;flex-wrap:wrap;margin-top:10px">
              ${assetPhotos().map(a => `<img src="${a.file_path}" data-lib="${a.file_path}" style="width:64px;height:80px;object-fit:cover;border-radius:10px;border:2px solid var(--line);cursor:pointer">`).join('')}
            </div>
            <div class="hint">${gzT('La foto va de fondo y el diseño se mantiene igual.', 'The photo goes in the background and the design stays the same.')}${assetLogo() ? gzT(' Tu logo se agrega solo en la esquina.', ' Your logo is added on its own in the corner.') : ''}</div>`)}
            <input type="file" id="d_photo" accept="image/*" style="display:none">
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button class="btn btn-ghost" id="btnBack1">${pzIc("arrowLeft", 14)} ${gzT('Atrás', 'Back')}</button>
          <button class="btn btn-primary" id="btnSaveDesign" style="flex:1">${c.carouselMode ? gzT('Continuar ', 'Continue ') + pzIc('arrowRight', 14) : gzT('Guardar diseño ', 'Save design ') + pzIc('arrowRight', 14)}</button>
        </div>
      </div>
      <div><div class="preview-box"><canvas id="postCanvas"></canvas></div>
      <p style="color:var(--dim);font-size:11.5px;margin-top:10px;text-align:center">${gzT('Vista previa real — así se va a ver en el feed.', 'Real preview — this is how it will look in the feed.')}</p></div>
    </div>`;
  }
  if (c.step === 'options') {
    const det = c.detected || {};
    const colors = det.colors || [];
    const hexes = det.colorHex || [];
    const opts = c.options || [];
    const libPhotos = (typeof assetPhotos === 'function' ? assetPhotos() : []);
    const colorNames = colors.length > 1
      ? colors.slice(0, -1).join(', ') + gzT(' y ', ' and ') + colors[colors.length - 1]
      : colors.join(', ');
    return `
    ${headO}
    <div class="steps-bar">${[1, 2, 3].map(i => `<div class="s ${i <= 1 ? 'on' : ''}"></div>`).join('')}</div>
    ${colors.length ? `<div class="colors-note">${pzIc('palette', 14)} ${gzT('Tus colores:', 'Your colors:')} ${esc(colorNames)}${hexes.map(h => `<span class="swatch" style="background:${esc(h)}" title="${esc(h)}"></span>`).join('')}</div>` : ''}
    ${det.productPhoto ? `<div class="prodphoto-note">${pzIc('camera', 13)} ${gzT('Usando la foto de tu producto en las 6 opciones', 'Using your product photo in all 6 options')}</div>` : ''}
    ${det.photoQuery && !det.productPhoto ? `<div class="photoq-note">${pzIc('camera', 13)} ${gzT('Fotos de:', 'Photos of:')} <b>${esc(det.photoQuery)}</b>${det.userPhotos ? gzT(' · usando tus fotos primero', ' · using your photos first') : ''}</div>` : ''}
    ${libPhotos.length ? `
    <div class="myphotos-card" style="padding:14px 18px">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <span style="font-weight:700">${pzIc('camera', 13)} ${gzT('Tus fotos', 'Your photos')}</span>
        <div class="mp-row" id="mpRow" style="margin:0">${libPhotos.map(a => `<span style="position:relative;display:inline-block"><img src="${esc(a.file_path)}" class="mp-thumb" alt="${gzT('Tu foto', 'Your photo')}"><button data-mpdel="${a.id}" title="${gzT('Borrar foto', 'Delete photo')}" aria-label="${gzT('Borrar foto', 'Delete photo')}" style="position:absolute;top:-6px;right:-6px;width:24px;height:24px;border-radius:50%;border:1.5px solid #fff;background:#0A1E33;color:#fff;font-size:12.5px;line-height:1;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.3)">×</button></span>`).join('')}</div>
        <button class="btn btn-ghost btn-sm" id="btnUploadPhotos">${pzIc('share', 18)} ${gzT('Subir más', 'Upload more')}</button>
        <input type="file" id="mpFiles" accept="image/*" multiple style="display:none">
      </div>
      <div id="mpMsg"></div>
    </div>` : `
    <div class="myphotos-card">
      <div class="mp-title">${pzIc('camera', 13)} ${gzT('Tus fotos', 'Your photos')}</div>
      <p class="mp-text">${gzT('Para vender tu producto exacto (como tu buzo), subí sus fotos una vez y el creador las usa siempre.', 'To sell your exact product (like your hoodie), upload its photos once and the creator uses them every time.')}</p>
      <div class="mp-row" id="mpRow"><span class="mut">${gzT('Todavía no subiste fotos.', "You haven't uploaded any photos yet.")}</span></div>
      <button class="btn btn-primary" id="btnUploadPhotos">${pzIc('share', 18)} ${gzT('Subir fotos de tus productos', 'Upload photos of your products')}</button>
      <input type="file" id="mpFiles" accept="image/*" multiple style="display:none">
      <div id="mpMsg"></div>
    </div>`}
    <div id="optErr"></div>
    <div class="opt-grid">
      ${opts.map((o, i) => `
      <div class="opt-card" data-card="${i}">
        ${i === c.recommendedIndex ? `<div class="opt-badge">⭐ ${gzT('Recomendada', 'Recommended')}</div>` : ''}
        <label class="opt-sel"><input type="checkbox" class="opt-selbox" data-sel="${i}"><span>${gzT('Elegir', 'Choose')}</span></label>
        <img class="opt-img" data-optimg="${i}" src="${esc(o.image)}" alt="${esc(o.title || (gzT('Diseño ', 'Design ') + (i + 1)))}" loading="lazy" title="${gzT('Tocá para ver en grande', 'Tap to see it bigger')}">
        ${i === c.recommendedIndex && c.recommendedReason ? `<p class="opt-reason">${esc(c.recommendedReason)}</p>` : ''}
        ${o.title ? `<p class="opt-title">${esc(o.title)}</p>` : ''}
        ${o.caption ? `<p class="opt-caption">${esc(o.caption)}</p>` : ''}
        <div class="opt-actions">
          <button class="btn btn-primary btn-sm opt-use" data-use="${i}">${gzT('Usar este diseño', 'Use this design')} ${pzIc('arrowRight', 14)}</button>
          <button class="btn btn-ghost btn-sm opt-myphoto" data-mp="${i}">${pzIc('camera', 18)} ${gzT('Mi foto', 'My photo')}</button>
        </div>
        <button class="opt-customlink" data-custom="${i}">${pzIc('pencil', 18)} ${gzT('Personalizar a mano', 'Customize by hand')}</button>
      </div>`).join('')}
    </div>
    <div id="multiBar" style="display:none">
      <span id="multiCount">${pzIc('checkCircle', 13)} ${gzT('0 elegidos', '0 selected')}</span>
      <button class="btn btn-primary" id="btnMultiSched">${gzT('Programar', 'Schedule')} (0)</button>
    </div>
    <div style="display:flex;justify-content:center;margin:4px 0 26px">
      <button class="btn btn-soft" id="btnRegen">${pzIc('refresh', 18)} ${gzT('Regenerar opciones', 'Regenerate options')}</button>
    </div>
    <div class="feedback-card">
      <p class="feedback-title">${gzT('¿Querés cambiar algo? Decime y lo arreglamos. O lo mejoramos.', 'Want to change something? Tell me and we fix it. Or make it better.')}</p>
      <div class="feedback-row">
        <input id="fb_input" placeholder='${gzT('Ej: "más rojo", "otra foto", "caption más corto"', 'E.g.: "more red", "another photo", "shorter caption"')}'>
        <button class="btn btn-primary btn-sm" id="btnFeedback">${gzT('Arreglar', 'Fix it')}</button>
      </div>
      <div id="feedbackMsg"></div>
    </div>
    <div id="schedModal" class="modal-ov" style="display:none">
      <div class="modal-card">
        <h3>${pzIc('calendar', 16)} ${gzT('Programar diseños', 'Schedule designs')}</h3>
        <p class="mut" style="margin-bottom:12px">${gzT('Elegí día y hora para cada uno.', 'Pick a day and time for each one.')}</p>
        <div id="schedRows"></div>
        <div id="schedMsg"></div>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="btnSchedCancel">${gzT('Cancelar', 'Cancel')}</button>
          <button class="btn btn-primary" id="btnSchedConfirm">${pzIc('checkCircle', 18)} ${gzT('Confirmar', 'Confirm')}</button>
        </div>
      </div>
    </div>
    <div id="optLight" class="modal-ov" style="display:none">
      <div class="modal-card light-card">
        <img id="optLightImg" alt="${gzT('Diseño en grande', 'Design, enlarged')}">
        <p id="optLightCap"></p>
        <button class="btn btn-ghost btn-block" id="btnLightClose">${gzT('Cerrar', 'Close')}</button>
      </div>
    </div>
    <div id="photoPickModal" class="modal-ov" style="display:none">
      <div class="modal-card">
        <h3>${pzIc('camera', 16)} ${gzT('Foto para este diseño', 'Photo for this design')}</h3>
        <button class="btn btn-primary btn-block" id="btnPickUpload" style="margin:12px 0">${pzIc('share', 18)} ${gzT('Subir nueva foto', 'Upload a new photo')}</button>
        <input type="file" id="pickFile" accept="image/*" style="display:none">
        <p class="mut" style="margin:6px 0 8px"><b>${gzT('De tu librería', 'From your library')}</b></p>
        <div class="mp-row" id="pickLib"></div>
        <p class="mut" style="margin:6px 0 8px"><b>${gzT('Del banco de fotos', 'From the stock library')}</b></p>
        <div class="mp-row" id="pickStock"></div>
        <div id="pickMsg"></div>
        <button class="btn btn-ghost btn-block" id="btnPickClose" style="margin-top:14px">${gzT('Cancelar', 'Cancel')}</button>
      </div>
    </div>
    <button class="btn btn-ghost btn-sm" id="btnBackOptions" style="margin-top:16px">${pzIc("arrowLeft", 14)} ${gzT('Volver', 'Back')}</button>`;
  }
  // step 3
  const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  const minDt = now.toISOString().slice(0, 16);
  return `
  ${head3}
  ${stepsBar}
  <div class="card">
    <div style="display:flex;gap:22px;flex-wrap:wrap">
      <img src="${esc(c.imagePath)}" style="width:180px;border-radius:14px;border:1px solid var(--line)">
      <div style="flex:1;min-width:240px">
        <div class="field"><label>Caption</label><textarea id="p_caption" style="min-height:120px">${esc(c.caption)}</textarea></div>
        <div class="field"><label>Hashtags</label><textarea id="p_tags" style="min-height:60px">${esc(c.hashtags)}</textarea></div>
      </div>
    </div>
    <div class="row2" style="margin-top:24px">
      <div class="field"><label>${gzT('Fecha y hora de publicación', 'Publish date and time')}</label><input type="datetime-local" id="p_when" min="${minDt}" value="${minDt}"></div>
      <div class="field"><label>&nbsp;</label><div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" id="btnSchedule">${pzIc('calendar', 18)} ${gzT('Programar', 'Schedule')}</button>
        <button class="btn btn-soft" id="btnNow">${pzIc('bolt', 18)} ${gzT('Publicar ahora', 'Publish now')}</button>
        <button class="btn btn-ghost" id="btnDraft">${pzIc('save', 18)} ${gzT('Borrador', 'Draft')}</button>
      </div></div>
    </div>
    <div id="pubMsg"></div>
    <button class="btn btn-ghost btn-sm" id="btnBack2" style="margin-top:8px">${pzIc("arrowLeft", 14)} ${gzT('Atrás', 'Back')}</button>
  </div>`;
}

function bindCreator() {
  const c = CREATOR;
  if (c.step === 1) {
    // 📷 Foto del producto (opcional): se sube al momento y viaja como productPhoto.
    const renderProdBox = () => {
      const box = $('#c_prodPhotoBox');
      if (!box) return;
      box.innerHTML = c.productPhoto
        ? `<div style="display:flex;gap:10px;align-items:center">
            <img src="${esc(c.productPhoto)}" style="width:72px;height:90px;object-fit:cover;border-radius:10px;border:1px solid var(--line)" alt="${gzT('Foto de tu producto', 'Photo of your product')}">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-ghost btn-sm" id="btnProdPhCh" type="button">${gzT('Cambiar', 'Change')}</button>
              <button class="btn btn-ghost btn-sm" id="btnProdPhRm" type="button">${gzT('Quitar', 'Remove')}</button>
            </div>
          </div>`
        : `<div style="display:flex;gap:8px;flex-wrap:wrap">
             <button class="btn btn-ghost" id="btnProdPhAdd" type="button">${pzIc('camera', 18)} ${gzT('Agregar foto de tu producto', 'Add a photo of your product')}</button>
             ${assetPhotos().length ? `<button class="btn btn-ghost" id="btnProdPhLib" type="button">${pzIc('image', 18)} ${gzT('Tus fotos', 'Your photos')}</button>` : ''}
           </div>
           <div id="prodPhLib" style="display:none;gap:8px;flex-wrap:wrap;margin-top:10px">
             ${assetPhotos().map(a => `<img src="${esc(a.file_path)}" data-prodpick="${esc(a.file_path)}" style="width:64px;height:80px;object-fit:cover;border-radius:10px;border:2px solid var(--line);cursor:pointer" alt="${gzT('Tu foto', 'Your photo')}">`).join('')}
           </div>
           <div id="prodPhMsg"></div>`;
      const trig = () => $('#c_prodPhotoFile').click();
      const bAdd = $('#btnProdPhAdd'); if (bAdd) bAdd.onclick = trig;
      const bLib = $('#btnProdPhLib'); if (bLib) bLib.onclick = () => { const l = $('#prodPhLib'); if (l) l.style.display = l.style.display === 'none' ? 'flex' : 'none'; };
      $$('#prodPhLib [data-prodpick]').forEach(img => img.onclick = () => { c.productPhoto = img.dataset.prodpick; renderProdBox(); });
      const bCh = $('#btnProdPhCh'); if (bCh) bCh.onclick = trig;
      const bRm = $('#btnProdPhRm'); if (bRm) bRm.onclick = () => { c.productPhoto = ''; renderProdBox(); };
    };
    const prodInput = $('#c_prodPhotoFile');
    if (prodInput) prodInput.onchange = async () => {
      const f = prodInput.files[0]; if (!f) return;
      if (!f.type.startsWith('image/')) { alert(gzT('Elegí un archivo de imagen', 'Choose an image file')); return; }
      const msg = $('#prodPhMsg');
      if (msg) msg.innerHTML = `<div class="hint">⏳ ${gzT('Subiendo foto...', 'Uploading photo...')}</div>`;
      try {
        const r = await fetch('/api/assets?kind=photo', { method: 'POST', headers: { 'Content-Type': f.type || 'image/png' }, body: f });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || gzT('No pude subirlo. Probá de nuevo', "Couldn't upload it. Try again"));
        c.productPhoto = data.path;
        ASSETS = await api.get('/api/assets').catch(() => ASSETS);
      } catch (e) {
        alert(gzT('No se pudo subir la foto: ', "Couldn't upload the photo: ") + e.message);
      }
      renderProdBox();
    };
    renderProdBox();
    $$('[data-chip]').forEach(b => b.onclick = () => { const t = $('#c_topic'); if (t) { t.value = b.dataset.chip; t.focus(); } });
    $('#btnGen').onclick = async () => {
      c.topic = $('#c_topic').value.trim();
      if (!c.topic) {
        // Sin idea del usuario: Posta decide con los datos del negocio
        const p = (typeof PROFILE !== 'undefined' && PROFILE) || {};
        c.topic = [p.business_name, p.category].filter(Boolean).join(' — ') || gzT('Posteo para mi negocio', 'Post for my business');
      }
      const btn = $('#btnGen');
      btn.disabled = true; btn.innerHTML = pzIc('palette', 18) + gzT(' Armándo tus 6 opciones...', ' Building your 6 options...');
      try {
        const out = await api.post('/api/creator/options', { topic: c.topic, productPhoto: c.productPhoto || undefined });
        if (!out || !Array.isArray(out.options) || out.options.length !== 6) throw new Error(gzT('Respuesta incompleta', 'Incomplete response'));
        c.options = out.options;
        c.detected = out.detected || null;
        c.recommendedIndex = out.recommendedIndex || 0;
        c.recommendedReason = out.recommendedReason || '';
        c.feedback = '';
        c.selected = [];
        c.cardPhoto = {};
        c.step = 'options'; render();
      } catch (e) {
        // Fallback al comportamiento viejo (pantalla de texto con caption/hashtags)
        try {
          const out = await api.post('/api/generate', { topic: c.topic });
          c.caption = out.caption; c.hashtags = out.hashtags;
          $('#genErr').innerHTML = '';
          $('#genOut').style.display = 'block';
          $('#c_caption').value = c.caption; $('#c_tags').value = c.hashtags;
        } catch (e2) { $('#genErr').innerHTML = `<div class="err">${esc(e2.message)}</div>`; }
        btn.disabled = false; btn.innerHTML = pzIc('sparkle', 18) + gzT(' Armar mi posteo', ' Build my post');
      }
    };
    const toDesign = $('#btnToDesign');
    if (toDesign) toDesign.onclick = () => {
      c.caption = $('#c_caption').value; c.hashtags = $('#c_tags').value;
      if (!c.title) c.title = c.topic.split(' ').slice(0, 4).join(' ').toUpperCase();
      if (!c.palTouched) c.pal = defaultPal();
      c.step = 2; render();
    };
  }
  if (c.step === 2) {
    const cv = $('#postCanvas');
    const redraw = async () => {
      const pi = await photoImg(c.photo);
      const logo = assetLogo() ? await photoImg(assetLogo().file_path) : null;
      drawPost(cv, { tpl: c.tpl, pal: c.pal, title: $('#d_title').value, subtitle: $('#d_sub').value, handle: $('#d_handle').value, photoImg: pi, logoImg: logo });
    };
    ['d_title', 'd_sub', 'd_handle'].forEach(id => $('#' + id).oninput = () => {
      c.title = $('#d_title').value; c.subtitle = $('#d_sub').value; c.handle = $('#d_handle').value; redraw();
    });
    $$('.tpl').forEach(t => t.onclick = () => { c.tpl = t.dataset.tpl; render(); });
    $$('.pal').forEach(p => p.onclick = () => { c.pal = +p.dataset.pal; c.palTouched = true; render(); });
    const fp = $('#d_photo');
    if (fp) {
      const pick = () => fp.click();
      const bAdd = $('#btnPhotoAdd'); if (bAdd) bAdd.onclick = pick;
      const bCh = $('#btnPhotoCh'); if (bCh) bCh.onclick = pick;
      const bRm = $('#btnPhotoRm'); if (bRm) bRm.onclick = () => { c.photo = ''; render(); };
      const bLib = $('#btnPhotoLib');
      if (bLib) bLib.onclick = () => { const z = $('#photoLib'); z.style.display = z.style.display === 'none' ? 'flex' : 'none'; };
      $$('#photoLib [data-lib]').forEach(im => im.onclick = () => { c.photo = im.dataset.lib; render(); });
      // Modo carrusel: multi-selección de 2 a 10 fotos con numerito de orden
      const bCar = $('#btnCarousel');
      if (bCar) bCar.onclick = () => { c.carouselMode = true; c.carouselPhotos = []; render(); };
      const bCarOff = $('#btnCarouselOff');
      if (bCarOff) bCarOff.onclick = () => { c.carouselMode = false; c.carouselPhotos = []; render(); };
      $$('#photoLib [data-carlib]').forEach(el => el.onclick = () => {
        const p = el.dataset.carlib;
        const i = c.carouselPhotos.indexOf(p);
        if (i >= 0) c.carouselPhotos.splice(i, 1);
        else { if (c.carouselPhotos.length >= 10) return; c.carouselPhotos.push(p); }
        render();
      });
      fp.onchange = () => {
        const f = fp.files[0]; if (!f) return;
        if (!f.type.startsWith('image/')) { alert(gzT('Elegí un archivo de imagen', 'Choose an image file')); return; }
        const r = new FileReader();
        r.onload = () => { c.photo = r.result; render(); };
        r.readAsDataURL(f);
      };
    }
    c.title = $('#d_title').value; c.subtitle = $('#d_sub').value; c.handle = $('#d_handle').value;
    redraw();
    $('#btnBack1').onclick = () => { c.step = 1; render(); };
    $('#btnSaveDesign').onclick = async () => {
      // Modo carrusel: sin diseño canvas, las fotos van directo como slides
      if (c.carouselMode) {
        if (c.carouselPhotos.length < 2) {
          const e = $('#carErr');
          if (e) e.innerHTML = `<div class="err" style="margin-top:8px">${gzT('Elegí al menos 2 fotos para el carrusel.', 'Pick at least 2 photos for the carousel.')}</div>`;
          return;
        }
        c.imagePath = c.carouselPhotos[0]; c.isCarousel = true; c.step = 3; render(); return;
      }
      $('#btnSaveDesign').disabled = true; $('#btnSaveDesign').innerHTML = pzIc('clock', 15) + gzT(' Guardando...', ' Saving...');
      try {
        const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
        const r = await fetch('/api/media', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: blob });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        c.imagePath = data.path; c.fromOptions = false; c.step = 3; render();
      } catch (e) { alert('Error: ' + e.message); $('#btnSaveDesign').disabled = false; $('#btnSaveDesign').innerHTML = gzT('Guardar diseño ', 'Save design ') + pzIc('arrowRight', 14); }
    };
  }
  if (c.step === 'options') {
    $$('.opt-use').forEach(b => b.onclick = () => {
      const o = c.options[+b.dataset.use]; if (!o) return;
      c.imagePath = o.image; c.caption = o.caption || ''; c.hashtags = o.hashtags || '';
      c.fromOptions = true;
      c.step = 3; render();
    });
    $$('.opt-customlink').forEach(b => b.onclick = () => {
      const o = c.options[+b.dataset.custom]; if (!o) return;
      c.title = o.title || ''; c.subtitle = o.subtitle || ''; c.caption = o.caption || '';
      c.hashtags = o.hashtags || ''; c.photo = o.image || '';
      c.tpl = 'gradiente'; c.pal = defaultPal(); c.palTouched = false;
      c.step = 2; render();
    });
    const applyOptions = (out) => {
      c.options = out.options; c.detected = out.detected || null;
      c.recommendedIndex = out.recommendedIndex || 0;
      c.recommendedReason = out.recommendedReason || '';
      c.selected = []; c.cardPhoto = {};
      render();
    };
    // ---- Selección múltiple ----
    function updateMultiBar() {
      const n = c.selected.length;
      const bar = $('#multiBar');
      if (!bar) return;
      bar.style.display = n ? 'flex' : 'none';
      $('#multiCount').innerHTML = pzIc('checkCircle', 13) + (gzT('', '') || '') + ` ${n} ${gzT(n === 1 ? 'elegido' : 'elegidos', n === 1 ? 'selected' : 'selected')}`;
      $('#btnMultiSched').textContent = `${gzT('Programar', 'Schedule')} (${n})`;
    }
    $$('.opt-selbox').forEach(ch => ch.onchange = () => {
      const i = +ch.dataset.sel;
      c.selected = c.selected.filter(x => x !== i);
      if (ch.checked) { c.selected.push(i); c.selected.sort((a, b) => a - b); }
      const card = document.querySelector(`[data-card="${i}"]`);
      if (card) card.classList.toggle('selected', ch.checked);
      updateMultiBar();
    });
    // ---- Detalle en grande (tap en la imagen) ----
    $$('.opt-img').forEach(im => im.onclick = () => {
      const o = c.options[+im.dataset.optimg]; if (!o) return;
      $('#optLightImg').src = o.image;
      $('#optLightCap').textContent = (o.caption || '') + (o.hashtags ? '\n\n' + o.hashtags : '');
      $('#optLight').style.display = 'flex';
    });
    const closeLight = () => { const l = $('#optLight'); if (l) l.style.display = 'none'; };
    $('#btnLightClose').onclick = closeLight;
    $('#optLight').onclick = (e) => { if (e.target.id === 'optLight') closeLight(); };
    // ---- "📷 Mi foto" por tarjeta ----
    let pickIdx = null;
    function openMyPhotoPicker(idx) {
      pickIdx = idx;
      const o = c.options[idx]; if (!o) return;
      const lib = assetPhotos();
      $('#pickLib').innerHTML = lib.length
        ? lib.map(a => `<img src="${esc(a.file_path)}" data-pick="${esc(a.file_path)}" class="mp-thumb" alt="${gzT('Tu foto', 'Your photo')}">`).join('')
        : `<span class="mut">${gzT('Todavía no subiste fotos.', "You haven't uploaded any photos yet.")}</span>`;
      const stock = (o.photoCandidates || []).filter(u => !lib.some(a => a.file_path === u)).slice(0, 6);
      $('#pickStock').innerHTML = stock.length
        ? stock.map(u => `<img src="${esc(u)}" data-pick="${esc(u)}" class="mp-thumb" alt="${gzT('Foto del banco', 'Stock photo')}">`).join('')
        : `<span class="mut">${gzT('Sin alternativas.', 'No alternatives.')}</span>`;
      $('#pickMsg').innerHTML = '';
      $('#photoPickModal').style.display = 'flex';
    }
    async function applyCardPhoto(idx, photoUrl) {
      const o = c.options[idx]; if (!o) return;
      $('#pickMsg').innerHTML = `<div class="hint">⏳ ${gzT('Actualizando diseño...', 'Updating design...')}</div>`;
      try {
        const r = await api.post('/api/creator/rerender', {
          style: o.style, photo: photoUrl, headline: o.title, subline: o.subtitle,
          pill: o.pill, bar: o.bar, cta: o.cta, colors: o.colors,
        });
        if (!r || !r.image) throw new Error(gzT('Sin imagen', 'No image'));
        o.image = r.image;
        c.cardPhoto[idx] = photoUrl;
        if (o.photoCandidates && !o.photoCandidates.includes(photoUrl)) o.photoCandidates.unshift(photoUrl);
        const img = document.querySelector(`img[data-optimg="${idx}"]`);
        if (img) img.src = r.image;
        $('#photoPickModal').style.display = 'none';
      } catch (e) {
        $('#pickMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
      }
    }
    $$('.opt-myphoto').forEach(b => b.onclick = () => openMyPhotoPicker(+b.dataset.mp));
    $('#photoPickModal').onclick = async (e) => {
      const t = e.target;
      if (t.id === 'photoPickModal' || t.id === 'btnPickClose') { $('#photoPickModal').style.display = 'none'; return; }
      if (t.id === 'btnPickUpload') { $('#pickFile').click(); return; }
      const pk = t.dataset && t.dataset.pick;
      if (pk && pickIdx !== null) await applyCardPhoto(pickIdx, pk);
    };
    $('#pickFile').onchange = async () => {
      const f = $('#pickFile').files[0]; if (!f || pickIdx === null) return;
      if (!f.type.startsWith('image/')) { alert(gzT('Elegí un archivo de imagen', 'Choose an image file')); return; }
      $('#pickMsg').innerHTML = `<div class="hint">⏳ ${gzT('Subiendo foto...', 'Uploading photo...')}</div>`;
      try {
        const r = await fetch('/api/assets?kind=photo', { method: 'POST', headers: { 'Content-Type': f.type || 'image/png' }, body: f });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || gzT('No pude subirlo. Probá de nuevo', "Couldn't upload it. Try again"));
        ASSETS = await api.get('/api/assets').catch(() => ASSETS);
        await applyCardPhoto(pickIdx, data.path);
      } catch (e) {
        $('#pickMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
      }
      $('#pickFile').value = '';
    };
    // ---- Subir fotos a la librería (arriba de las opciones) ----
    $('#btnUploadPhotos').onclick = () => $('#mpFiles').click();
    // ---- Borrar foto de la librería: no se usa más en posteos nuevos ----
    $$('#mpRow [data-mpdel]').forEach(b => b.onclick = async (ev) => {
      ev.stopPropagation();
      if (!confirm(gzT('¿Borrar esta foto? No se va a usar más en tus posteos nuevos.', 'Delete this photo? It will no longer be used in your new posts.'))) return;
      try {
        await api.delete('/api/assets/' + b.dataset.mpdel);
        ASSETS = await api.get('/api/assets').catch(() => ASSETS);
        render(); // refresca el creador y la tira de Mis fotos
      } catch (e) { alert(gzT('No se pudo borrar: ', "Couldn't delete it: ") + (e.message || e)); }
    });
    $('#mpFiles').onchange = async () => {
      const files = Array.from($('#mpFiles').files || []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      const msg = $('#mpMsg');
      msg.innerHTML = `<div class="hint">⏳ ${gzT('Subiendo ', 'Uploading ')}${files.length} ${files.length === 1 ? gzT('foto', 'photo') : gzT('fotos', 'photos')}...</div>`;
      let ok = 0;
      for (const f of files) {
        try {
          const r = await fetch('/api/assets?kind=photo', { method: 'POST', headers: { 'Content-Type': f.type || 'image/png' }, body: f });
          const data = await r.json();
          if (r.ok) ok++;
          else if (msg) msg.innerHTML = `<div class="err">${esc(data.error || 'Error')}</div>`;
        } catch (e) { msg.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
      }
      $('#mpFiles').value = '';
      ASSETS = await api.get('/api/assets').catch(() => ASSETS);
      if (ok) {
        msg.innerHTML = `<div class="hint">${pzIc('checkCircle', 14)} ${gzT('¡Listo! Regenerando con tus fotos...', 'Done! Regenerating with your photos...')}</div>`;
        try {
          const out = await api.post('/api/creator/options', { topic: c.topic, productPhoto: c.productPhoto || undefined });
          if (out && Array.isArray(out.options) && out.options.length) { applyOptions(out); return; }
        } catch (e) { /* queda el mensaje de abajo */ }
        msg.innerHTML = `<div class="hint">${pzIc('checkCircle', 13)} ${gzT('¡Listo! Tocá "', 'Done! Tap "')}${pzIc('refresh', 13)} ${gzT('Regenerar opciones" para usarlas.', 'Regenerate options" to use them.')}</div>`;
      }
    };
    // ---- Programar N ----
    async function openSchedModal() {
      if (!c.selected.length) return;
      const tz = (typeof SETTINGS !== 'undefined' && SETTINGS && SETTINGS.timezone) || 'America/Argentina/Buenos_Aires';
      let scheduled = [];
      try { scheduled = await api.get('/api/posts?status=scheduled'); } catch (e) { scheduled = []; }
      const taken = new Set((scheduled || []).map(p => tzDayKey(p.scheduled_at, tz)).filter(Boolean));
      let off = 0;
      const rows = c.selected.map(idx => {
        let iso = slotDate19(0, tz);
        let guard = 0;
        while (guard++ < 90) {
          iso = slotDate19(off, tz); off++;
          const k = tzDayKey(iso, tz);
          if (k && !taken.has(k)) { taken.add(k); break; }
        }
        return { idx, iso };
      });
      $('#schedRows').innerHTML = rows.map(r => {
        const o = c.options[r.idx];
        return `<div class="sched-row" data-row="${r.idx}">
          <img src="${esc(o.image)}" class="sched-thumb" alt="">
          <div class="sched-info"><b>${esc(o.title || gzT('Diseño', 'Design'))}</b><span class="mut">${esc((o.caption || '').slice(0, 60))}…</span></div>
          <input type="datetime-local" data-swhen="${r.idx}" value="${isoToLocalInput(r.iso)}">
          <button class="btn btn-soft btn-sm sched-now" data-now="${r.idx}" title="${gzT('Publicar ahora en Instagram', 'Publish now on Instagram')}">${pzIc('bolt', 18)} ${gzT('Postear ahora', 'Post now')}</button>
        </div>
        <div class="pubnow-mount" data-mount="${r.idx}"></div>`;
      }).join('');
      $('#schedMsg').innerHTML = '';
      // "⚡ Postear ahora" por fila: crea el post y lo publica al instante
      $$('#schedRows [data-now]').forEach(b => b.onclick = async () => {
        const idx = +b.dataset.now;
        const o = c.options[idx]; if (!o) return;
        b.disabled = true;
        const mount = document.querySelector(`#schedRows [data-mount="${idx}"]`);
        const row = document.querySelector(`#schedRows [data-row="${idx}"]`);
        try {
          const r = await api.post('/api/creator/schedule', { items: [{ image: o.image, caption: o.caption || '', hashtags: o.hashtags || '', scheduled_at: new Date().toISOString() }] });
          if (!r.ids || !r.ids.length) throw new Error(gzT('Ya hay un posteo igual creado hoy', 'An identical post was already created today'));
          const res = await publishNowFlow(r.ids[0], mount);
          if (res && res.ok) {
            // ya salió (o está saliendo): sacarlo de la selección para no duplicarlo al confirmar
            c.selected = c.selected.filter(x => x !== idx);
            const ch = document.querySelector(`.opt-selbox[data-sel="${idx}"]`);
            if (ch) ch.checked = false;
            const card = document.querySelector(`[data-card="${idx}"]`);
            if (card) card.classList.remove('selected');
            updateMultiBar();
            const inp = row ? row.querySelector('input[data-swhen]') : null;
            if (inp) inp.disabled = true;
            if (row) row.style.opacity = '.55';
            b.innerHTML = pzIc('checkCircle', 15) + gzT(' Posteado', ' Posted');
          } else {
            b.disabled = false;
          }
        } catch (e) {
          if (mount) mount.innerHTML = `<div class="err">${esc(e.message)}</div>`;
          b.disabled = false;
        }
      });
      $('#schedModal').style.display = 'flex';
    }
    $('#btnMultiSched').onclick = openSchedModal;
    $('#btnSchedCancel').onclick = () => { $('#schedModal').style.display = 'none'; };
    $('#schedModal').onclick = (e) => { if (e.target.id === 'schedModal') $('#schedModal').style.display = 'none'; };
    $('#btnSchedConfirm').onclick = async () => {
      const btn = $('#btnSchedConfirm');
      btn.disabled = true; btn.innerHTML = pzIc('clock', 15) + gzT(' Programando...', ' Scheduling...');
      try {
        const items = c.selected.map(idx => {
          const o = c.options[idx];
          const inp = document.querySelector(`input[data-swhen="${idx}"]`);
          const v = inp && inp.value;
          if (!v) throw new Error(gzT('Elegí fecha y hora para todos los diseños', 'Pick a date and time for every design'));
          return { image: o.image, caption: o.caption || '', hashtags: o.hashtags || '', scheduled_at: new Date(v).toISOString() };
        });
        const r = await api.post('/api/creator/schedule', { items });
        $('#schedMsg').innerHTML = `<div class="okmsg">${pzIc('checkCircle', 15)} ${r.count} ${r.count === 1 ? gzT('posteo programado', 'post scheduled') : gzT('posteos programados', 'posts scheduled')} — <a href="#/app/schedule">${gzT('ver en Schedule', 'see in Schedule')}</a></div>`;
        c.selected = [];
        $$('.opt-selbox').forEach(ch => { ch.checked = false; });
        $$('.opt-card').forEach(cd => cd.classList.remove('selected'));
        updateMultiBar();
        setTimeout(() => { $('#schedModal').style.display = 'none'; location.hash = '#/app/schedule'; }, 1800);
      } catch (e) {
        $('#schedMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`;
        btn.disabled = false; btn.innerHTML = pzIc('checkCircle', 18) + gzT(' Confirmar', ' Confirm');
      }
    };
    $('#btnRegen').onclick = async () => {
      if (!confirm(gzT('¿Genero 6 opciones nuevas? Las actuales se reemplazan.', 'Generate 6 new options? The current ones will be replaced.'))) return;
      const btn = $('#btnRegen');
      btn.disabled = true; btn.innerHTML = pzIc('palette', 18) + gzT(' Generando nuevas opciones...', ' Generating new options...');
      try {
        const out = await api.post('/api/creator/options', { topic: c.topic, productPhoto: c.productPhoto || undefined });
        if (!out || !Array.isArray(out.options) || !out.options.length) throw new Error(gzT('No llegaron opciones, probá de nuevo', 'No options came back, try again'));
        // Motor de imágenes nivel agencia: intenta primero un concept shot por opción
        // con la foto del producto y las de la librería (máx 2). Si alguna falla,
        // esa opción queda con su imagen canvas de siempre — nada se rompe.
        const libRefs = (c.productPhoto ? [c.productPhoto] : [])
          .concat(assetPhotos().slice(0, 2).map(a => a.file_path)).slice(0, 2);
        const csTipo = tipoFromText(c.topic);
        await Promise.all(out.options.map(async (o) => {
          const p = await aiConceptShot({
            idea: c.topic || o.title || '',
            tipo: csTipo,
            headline: pickHeadline({ titulo: o.title }, o.caption),
            refs: libRefs,
          });
          if (p) o.image = p;
        }));
        applyOptions(out);
      } catch (e) {
        const capMsg = (e && e.aiCap) ? (e.message || gzT('Llegamos al tope de IA de hoy. Seguimos mañana', "We hit today's AI cap. We continue tomorrow")) : null;
        $('#optErr').innerHTML = `<div class="${capMsg ? 'okmsg' : 'err'}">${esc(capMsg || e.message)}</div>`;
        btn.disabled = false; btn.innerHTML = pzIc('refresh', 18) + gzT(' Regenerar opciones', ' Regenerate options');
      }
    };
    $('#btnFeedback').onclick = async () => {
      const inp = $('#fb_input');
      const fb = inp.value.trim();
      const msg = $('#feedbackMsg');
      if (!fb) { msg.innerHTML = `<div class="hint" style="margin:10px 0 0">${gzT('Contame qué querés cambiar', 'Tell me what you want to change')} ${pzIc('arrowDown', 16)}</div>`; return; }
      const btn = $('#btnFeedback');
      btn.disabled = true; btn.innerHTML = pzIc('gear', 18) + gzT(' Arreglándolo...', ' Fixing it...');
      try {
        const out = await api.post('/api/creator/options', { topic: c.topic, feedback: fb, productPhoto: c.productPhoto || undefined });
        if (!out || !Array.isArray(out.options) || !out.options.length) throw new Error(gzT('No llegaron opciones, probá de nuevo', 'No options came back, try again'));
        c.feedback = fb; applyOptions(out);
      } catch (e) {
        msg.innerHTML = `<div class="err">${esc(e.message)}</div>`;
        btn.disabled = false; btn.textContent = gzT('Arreglar', 'Fix it');
      }
    };
    $('#btnBackOptions').onclick = () => { c.step = 1; render(); };
  }
  if (c.step === 3) {
    const resetCreator = () => {
      CREATOR_OPEN = false;
      CREATOR = { step: 1, topic: '', caption: '', hashtags: '', tpl: 'gradiente', pal: 0, palTouched: false, title: '', subtitle: '', handle: '', imagePath: '', photo: '', options: null, detected: null, recommendedIndex: 0, recommendedReason: '', feedback: '', productPhoto: '', selected: [], cardPhoto: {}, carouselMode: false, carouselPhotos: [], isCarousel: false };
    };
    const done = (msg, hash) => {
      $('#pubMsg').innerHTML = `<div class="okmsg">${msg}</div>`;
      resetCreator();
      setTimeout(() => location.hash = hash || '#/app/schedule', 1400);
    };
    const carPayload = () => {
      const p = { image_path: c.imagePath, caption: c.caption, hashtags: c.hashtags };
      if (c.isCarousel) { p.media_type = 'carousel'; p.carousel_paths = c.carouselPhotos; }
      return p;
    };
    $('#btnSchedule').onclick = async () => {
      const when = $('#p_when').value;
      if (!when) { $('#pubMsg').innerHTML = `<div class="err">${gzT('Elegí fecha y hora', 'Pick a date and time')}</div>`; return; }
      if (!(await checkQuotaOrModal())) return;
      c.caption = $('#p_caption').value; c.hashtags = $('#p_tags').value;
      try {
        await api.post('/api/posts', { ...carPayload(), scheduled_at: new Date(when).toISOString() });
        done(pzIc('checkCircle', 14) + gzT(' Post programado. Se publica solo a la hora indicada.', ' Post scheduled. It publishes on its own at the chosen time.'));
      } catch (e) { $('#pubMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    $('#btnNow').onclick = async () => {
      const btn = $('#btnNow');
      if (!(await checkQuotaOrModal())) return;
      btn.disabled = true; // bloquea el doble tap
      c.caption = $('#p_caption').value; c.hashtags = $('#p_tags').value;
      try {
        const { id } = await api.post('/api/posts', carPayload());
        $('#pubMsg').innerHTML = '<div class="pubnow-mount"></div>';
        const r = await publishNowFlow(id, $('#pubMsg .pubnow-mount'));
        if (r && r.ok && r.permalink) {
          // publishNowFlow ya mostró "¡Publicado! Ver en IG ↗"
          resetCreator();
          setTimeout(() => location.hash = '#/app/schedule', 8000);
        } else if (r && r.ok) {
          done(gzT('⏳ Se está publicando… lo ves en Mi semana en un minuto.', '⏳ Publishing… you will see it in My week in a minute.'));
        }
        // si falló, publishNowFlow ya mostró el error con botón Reintentar
      } catch (e) {
        if (isPlanLimitErr(e)) { const q = await api.get('/api/quota').catch(() => null); quotaModal(q || { limit: 3, used: 3, left: 0, plan_name: '' }); btn.disabled = false; return; }
        $('#pubMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`; btn.disabled = false;
      }
    };
    $('#btnDraft').onclick = async () => {
      const btn = $('#btnDraft');
      // Guardar borrador no consume cupo: el plan limita las publicaciones, no la creación.
      btn.disabled = true;
      c.caption = $('#p_caption').value; c.hashtags = $('#p_tags').value;
      try {
        await api.post('/api/posts', carPayload());
        done(pzIc('save', 14) + gzT(' Guardado como borrador. Lo revisás en Schedule.', ' Saved as a draft. You can review it in Schedule.'), '#/app/schedule');
      } catch (e) {
        if (isPlanLimitErr(e)) { const q = await api.get('/api/quota').catch(() => null); quotaModal(q || { limit: 3, used: 3, left: 0, plan_name: '' }); btn.disabled = false; return; }
        $('#pubMsg').innerHTML = `<div class="err">${esc(e.message)}</div>`; btn.disabled = false;
      }
    };
    $('#btnBack2').onclick = () => { c.step = c.fromOptions ? 'options' : 2; render(); };
  }
}
