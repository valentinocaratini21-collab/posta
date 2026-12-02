// tiktok.js — Conexión con TikTok (Login Kit) + Content Posting API.
// v1 (2026-10-17): conectar la cuenta y publicar A PEDIDO posteos que ya
// existen en Posty (nunca automático, nunca programado). Sin auditoría de
// Direct Post aprobada por TikTok, todo lo publicado sale SOLO en privado
// (SELF_ONLY) y con cupo bajo de usuarios/día: por eso la privacidad se elige
// desde creator_info (público solo si TikTok lo ofrece para esa cuenta).
// Sin TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET en el entorno, el módulo queda
// inerte: configured() = false y la UI lo muestra como "próximamente".
const TT_API = 'https://open.tiktokapis.com';
const TT_AUTH = 'https://www.tiktok.com/v2/auth/authorize/';
const SCOPES = 'user.info.basic,video.publish,video.upload';

function clientKey() { return process.env.TIKTOK_CLIENT_KEY || ''; }
function clientSecret() { return process.env.TIKTOK_CLIENT_SECRET || ''; }
function configured() { return !!(clientKey() && clientSecret()); }

function buildAuthUrl(redirectUri, state) {
  const q = new URLSearchParams({
    client_key: clientKey(),
    scope: SCOPES,
    response_type: 'code',
    redirect_uri: redirectUri,
    state: state || '',
  });
  return `${TT_AUTH}?${q.toString()}`;
}

// Los errores de la API v2 vienen como {error:{code,message,log_id}}, pero el
// endpoint de OAuth devuelve {error:"<code>", error_description:"..."}.
function ttError(data, fallback) {
  const e = data && data.error;
  let msg = fallback || 'TikTok devolvió un error';
  let code = '';
  if (typeof e === 'string') { code = e; msg = (data && data.error_description) || e; }
  else if (e && e.message) { msg = e.message; code = e.code || ''; }
  const err = new Error(msg);
  err.code = code;
  err.logId = (data && data.log_id) || (e && e.log_id) || '';
  return err;
}

async function oauthToken(form) {
  const body = new URLSearchParams({ client_key: clientKey(), client_secret: clientSecret(), ...form });
  const r = await fetch(`${TT_API}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(25000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error || !data.access_token) throw ttError(data, `TikTok OAuth ${r.status}`);
  return data;
}

async function exchangeCode(code, redirectUri) {
  return oauthToken({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
}

async function refreshToken(refreshTok) {
  return oauthToken({ grant_type: 'refresh_token', refresh_token: refreshTok });
}

async function fetchUserInfo(accessToken) {
  const r = await fetch(`${TT_API}/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,username`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(25000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || (data.error && data.error.code !== 'ok')) throw ttError(data, `TikTok user/info ${r.status}`);
  return (data.data && data.data.user) || {};
}

// ---- Almacenamiento (tabla tiktok_accounts en db.js) ----
function getAccount(db, userId) {
  try {
    const a = db.prepare('SELECT * FROM tiktok_accounts WHERE user_id = ?').get(userId);
    if (!a || !a.access_token) return null;
    return a;
  } catch (e) { return null; }
}

function saveAccount(db, userId, tok, username) {
  const expiresAt = Date.now() + (Number(tok.expires_in) || 86400) * 1000;
  db.prepare(`INSERT INTO tiktok_accounts (user_id, tiktok_user_id, username, access_token, refresh_token, expires_at, scope, updated_at)
    VALUES (?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET tiktok_user_id=excluded.tiktok_user_id, username=excluded.username,
      access_token=excluded.access_token, refresh_token=excluded.refresh_token, expires_at=excluded.expires_at,
      scope=excluded.scope, updated_at=datetime('now')`)
    .run(userId, tok.open_id || '', username || '', tok.access_token || '', tok.refresh_token || '', expiresAt, tok.scope || '');
}

function deleteAccount(db, userId) {
  try { db.prepare('DELETE FROM tiktok_accounts WHERE user_id = ?').run(userId); } catch (e) { /* tabla nueva */ }
}

// Token vigente: refresca solo si está por vencer (< 5 min de margen).
async function getValidToken(db, userId) {
  const a = getAccount(db, userId);
  if (!a) return null;
  if (a.expires_at && a.expires_at - Date.now() > 5 * 60 * 1000) return a.access_token;
  if (!a.refresh_token) return a.access_token;
  const tok = await refreshToken(a.refresh_token);
  saveAccount(db, userId, { ...tok, open_id: tok.open_id || a.tiktok_user_id }, a.username);
  return tok.access_token;
}

async function ttPost(accessToken, path, payload) {
  const r = await fetch(TT_API + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || (data.error && data.error.code !== 'ok')) throw ttError(data, `TikTok ${path} ${r.status}`);
  return data.data || {};
}

// Info del creador: de acá salen los privacy_level_options válidos para la
// cuenta. Sin auditoría, TikTok solo ofrece SELF_ONLY — se respeta tal cual.
async function creatorInfo(accessToken) {
  return ttPost(accessToken, '/v2/post/publish/creator_info/query/', {});
}

async function pickPrivacy(accessToken) {
  try {
    const info = await creatorInfo(accessToken);
    const opts = Array.isArray(info.privacy_level_options) ? info.privacy_level_options : [];
    if (opts.includes('PUBLIC_TO_EVERYONE')) return 'PUBLIC_TO_EVERYONE';
    if (opts.includes('SELF_ONLY')) return 'SELF_ONLY';
    if (opts.length) return opts[0];
  } catch (e) { /* cae al default seguro */ }
  return 'SELF_ONLY';
}

// ---- Elecciones del dueño en la pantalla previa (LOTE TIKTOK-PREVIA) ----
// La auditoría de Direct Post exige que privacidad, interacciones y
// disclosure comercial los elija EL USUARIO en la pantalla previa, sin
// defaults del servidor. validateChoices contrasta lo elegido contra el
// creator_info FRESCO: la privacidad tiene que estar entre las opciones
// que TikTok ofrece para esa cuenta, lo que el creador tenga deshabilitado
// en TikTok no se puede habilitar acá, y el contenido de marca (branded)
// nunca puede salir privado. Lanza Error con code 'tt_choices'.
function ttChoicesError(msg) { const e = new Error(msg); e.code = 'tt_choices'; return e; }

function validateChoices(info, choices) {
  if (!info || typeof info !== 'object') throw ttChoicesError('TikTok no devolvió la información del creador.');
  const opts = Array.isArray(info.privacy_level_options) ? info.privacy_level_options : [];
  if (!opts.length) throw ttChoicesError('Tu cuenta de TikTok no puede publicar en este momento.');
  if (!choices || typeof choices !== 'object') throw ttChoicesError('Faltan tus elecciones para publicar en TikTok.');
  const privacy = String(choices.privacy_level || '');
  if (!privacy) throw ttChoicesError('Elegí quién puede ver el video en TikTok.');
  if (!opts.includes(privacy)) throw ttChoicesError('Esa privacidad no está disponible para tu cuenta de TikTok.');
  const out = {
    privacy_level: privacy,
    allow_comment: !!choices.allow_comment,
    allow_duet: !!choices.allow_duet,
    allow_stitch: !!choices.allow_stitch,
    brand_organic: !!choices.brand_organic,
    brand_content: !!choices.brand_content,
  };
  if (out.allow_comment && info.comment_disabled) throw ttChoicesError('Tenés los comentarios deshabilitados en TikTok.');
  if (out.allow_duet && info.duet_disabled) throw ttChoicesError('Tenés los duetos deshabilitados en TikTok.');
  if (out.allow_stitch && info.stitch_disabled) throw ttChoicesError('Tenés los cortes (stitch) deshabilitados en TikTok.');
  if (out.brand_content && privacy === 'SELF_ONLY') throw ttChoicesError('El contenido de marca no puede salir privado en TikTok.');
  return out;
}

// Direct Post de video desde una URL pública de nuestro dominio verificado.
// Con `choices` (pantalla previa): se publica EXACTAMENTE lo que el dueño
// eligió, validado contra creator_info fresco — ningún default del servidor.
// Sin `choices` (camino legado): pickPrivacy como siempre.
async function publishVideo({ accessToken, videoUrl, title, choices }) {
  if (!videoUrl) throw new Error('Falta la URL del video');
  let postInfo;
  if (choices) {
    const info = await creatorInfo(accessToken);
    const c = validateChoices(info, choices);
    postInfo = {
      title: String(title || '').slice(0, 2200),
      privacy_level: c.privacy_level,
      disable_duet: !c.allow_duet,
      disable_comment: !c.allow_comment,
      disable_stitch: !c.allow_stitch,
      brand_content_toggle: c.brand_content,
      brand_organic_toggle: c.brand_organic,
      video_cover_timestamp_ms: 1000,
    };
  } else {
    postInfo = {
      title: String(title || '').slice(0, 2200),
      privacy_level: await pickPrivacy(accessToken),
      disable_duet: false,
      disable_comment: false,
      disable_stitch: false,
      video_cover_timestamp_ms: 1000,
    };
  }
  const data = await ttPost(accessToken, '/v2/post/publish/video/init/', {
    post_info: postInfo,
    source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
  });
  if (!data.publish_id) throw new Error('TikTok no devolvió el id de publicación');
  return { publishId: data.publish_id, privacyLevel: postInfo.privacy_level };
}

// Direct Post de foto(s): endpoint distinto (/content/init/), solo PULL_FROM_URL.
// Con `choices` (pantalla previa): lo elegido manda, validado contra
// creator_info fresco (en fotos solo aplican comentarios y disclosure).
async function publishPhoto({ accessToken, imageUrls, title, description, choices }) {
  const urls = (imageUrls || []).filter(Boolean).slice(0, 35);
  if (!urls.length) throw new Error('No hay imágenes para publicar');
  let postInfo;
  if (choices) {
    const info = await creatorInfo(accessToken);
    const c = validateChoices(info, { ...choices, allow_duet: false, allow_stitch: false });
    postInfo = {
      title: String(title || '').slice(0, 90),
      description: String(description || '').slice(0, 4000),
      privacy_level: c.privacy_level,
      disable_comment: !c.allow_comment,
      brand_content_toggle: c.brand_content,
      brand_organic_toggle: c.brand_organic,
      auto_add_music: true,
    };
  } else {
    postInfo = {
      title: String(title || '').slice(0, 90),
      description: String(description || '').slice(0, 4000),
      privacy_level: await pickPrivacy(accessToken),
      disable_comment: false,
      auto_add_music: true,
    };
  }
  const data = await ttPost(accessToken, '/v2/post/publish/content/init/', {
    post_info: postInfo,
    source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: urls },
    post_mode: 'DIRECT_POST',
    media_type: 'PHOTO',
  });
  if (!data.publish_id) throw new Error('TikTok no devolvió el id de publicación');
  return { publishId: data.publish_id, privacyLevel: postInfo.privacy_level };
}

// Subida a la BANDEJA del dueño (scope video.upload): el video llega a
// su TikTok como borrador/notificación para terminar de publicarlo
// desde la app. No fija privacidad ni depende de la auditoría de
// Direct Post: el dueño decide todo en su TikTok. Solo PULL_FROM_URL.
async function publishVideoInbox({ accessToken, videoUrl }) {
  if (!videoUrl) throw new Error('Falta la URL del video');
  const data = await ttPost(accessToken, '/v2/post/publish/inbox/video/init/', {
    source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
  });
  if (!data.publish_id) throw new Error('TikTok no devolvió el id de publicación');
  return { publishId: data.publish_id };
}

async function publishStatus(accessToken, publishId) {
  const data = await ttPost(accessToken, '/v2/post/publish/status/fetch/', { publish_id: publishId });
  return {
    status: data.status || '',
    failReason: data.fail_reason || '',
    // Sí: el campo de TikTok se escribe "publicaly" (sic) en su API.
    postId: (data.publicaly_available_post_id || [])[0] || '',
  };
}

module.exports = {
  configured, buildAuthUrl, exchangeCode, refreshToken, fetchUserInfo,
  getAccount, saveAccount, deleteAccount, getValidToken,
  creatorInfo, publishVideo, publishVideoInbox, publishPhoto, publishStatus, SCOPES,
  validateChoices,
};
