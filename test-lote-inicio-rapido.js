'use strict';
/* Suite del LOTE INICIO-RAPIDO v1541.
   Cubre: (A) estática y sellos · (B) ig-media.fetchLiveGridData:
   veredicto Graph en UNA llamada, identidad fail-closed, paginación
   solo si el conteo lo exige, parcial -> null · (C) el endpoint
   /api/home/live-grid del release: veredicto Graph-only sin esperar
   la lectura completa (sin scrape en el camino crítico) -> respaldo
   por snapshot v1539 -> complete:false · (D) lectura completa
   paralelizada con el MISMO payload final que la serie de la base +
   localización selectiva por shortcode · (E) cliente: invalidación
   dirigida de caché, pintura inmediata (sin hfGridPending) y filtro
   tardío puro que baja la tile muerta.
   Uso: node test-lote-inicio-rapido.js [releaseDir] [baseDir]      */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const REL = process.argv[2] || path.join(__dirname, 'release');
const BASE = process.argv[3] || path.join(__dirname, 'base');
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name) { if (cond) { pass++; } else { fail++; failures.push(name); console.log('  MAL: ' + name); } }
function section(t) { console.log('\n== ' + t); }
function readTree(dir, rel) { return fs.readFileSync(path.join(dir, rel), 'utf8'); }
function slice(src, from, to) {
  const a = src.indexOf(from); if (a < 0) throw new Error('slice: no aparece ' + from);
  const b = src.indexOf(to, a); if (b < 0) throw new Error('slice: no aparece ' + to);
  return src.slice(a, b);
}

/* ---------------- A. Estática y sellos ---------------- */
section('A. estática, sellos y conteos');
for (const [dir, tag] of [[REL, 'release']]) {
  for (const f of ['server.js', 'public/app.js', 'ig-media.js']) {
    try { execFileSync('node', ['--check', path.join(dir, f)]); ok(true, `${tag}: node --check ${f}`); }
    catch (e) { ok(false, `${tag}: node --check ${f}`); }
  }
}
const srv = readTree(REL, 'server.js');
const app = readTree(REL, 'public/app.js');
const igm = readTree(REL, 'ig-media.js');
const idx = readTree(REL, 'public/index.html');
const idxEn = readTree(REL, 'public/en/index.html');
const srvB = readTree(BASE, 'server.js');
const appB = readTree(BASE, 'public/app.js');
ok(srv.includes("const BUILD_ID = '20261105-v1541';"), 'BUILD_ID v1541');
ok(app.includes("const PZ_BUILD = '20261105-v1541';"), 'PZ_BUILD v1541 (paridad)');
ok((idx.match(/app\.js\?v=1101/g) || []).length === 2, 'index ES app.js?v=1101 x2');
ok(idx.includes('styles.css?v=20261490') && idxEn.includes('styles.css?v=20261490'), 'styles?v= intacto en ambos index');
ok(!app.includes('hfGridPending'), 'app.js sin hfGridPending (pintura inmediata)');
ok(app.includes("api.get('/api/posts?with_published=1')"), 'inicioView: fetch único with_published');
ok(app.includes("{ cacheInvalidate: ['/api/posts'] }"), 'week/ensure con invalidación dirigida');
ok(app.includes('function pzCacheInvalidate'), 'pzCacheInvalidate definida');
ok(srv.includes("verdict_source: 'graph'"), 'endpoint: verdict_source graph');
ok(srv.includes('homeLiveGridGraphPayload'), 'endpoint: homeLiveGridGraphPayload');
ok(srv.includes("req.query.with_published"), 'server: with_published');
ok(igm.includes('async function fetchLiveGridData'), 'ig-media: fetchLiveGridData');
ok(app.includes('async function hfLiveGridLatePaint()'), 'hfLiveGridLatePaint sigue DEFINIDA (M78)');
ok(app.includes('function hfLiveRevalidateFeed'), 'hfLiveRevalidateFeed definida');
// La base NO tiene nada de esto (la suite distingue lote de base):
ok(!srvB.includes("verdict_source: 'graph'") && !appB.includes('hfGridPending') === false, 'base sin veredicto graph');
ok(appB.includes('hfGridPending'), 'base SÍ tenía hfGridPending (contraste)');

/* ---------------- B. ig-media.fetchLiveGridData ---------------- */
section('B. fetchLiveGridData (Graph-only, una llamada)');
const igMedia = require(path.join(REL, 'ig-media.js'));
const item = (sc, ts) => ({ permalink: 'https://www.instagram.com/p/' + sc + '/', timestamp: ts });
(async () => {
  // B1: una sola llamada alcanza (identidad + conteo + ventana).
  let calls1 = [];
  const fetch1 = async (url) => { calls1.push(url); return { json: async () => ({ username: 'casa', media_count: 2, media: { data: [item('AAA', '2026-12-01T10:00:00+0000'), item('BBB', '2026-11-20T10:00:00+0000')] } }) }; };
  const d1 = await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch1 });
  ok(d1 && d1.posts_count === 2 && d1.recents.length === 2 && d1.recents[0].shortcode === 'AAA', 'B1 payload {posts_count, recents}');
  ok(calls1.length === 1, 'B1 exactamente UNA llamada Graph');
  ok(decodeURIComponent(calls1[0]).includes('media_count') && decodeURIComponent(calls1[0]).includes('media.limit(50){permalink,timestamp}'), 'B1 la llamada pide username,media_count,media.limit');
  ok(typeof d1.recents[0].taken_at === 'number' && d1.recents[0].taken_at > 0, 'B1 taken_at en segundos');
  // B2: identidad que no coincide -> null (fail-closed).
  const fetch2 = async () => ({ json: async () => ({ username: 'otra', media_count: 0, media: { data: [] } }) });
  ok((await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch2 })) === null, 'B2 identidad distinta -> null');
  // B3: ítem sin miniatura igual mapea (el veredicto no necesita thumb).
  const m = igMedia.mapLiveGridItem({ permalink: 'https://www.instagram.com/reel/XYZ_9-/', timestamp: '2026-12-05T00:00:00+0000' });
  ok(m && m.shortcode === 'XYZ_9-' && typeof m.taken_at === 'number', 'B3 mapLiveGridItem sin thumb');
  ok(igMedia.mapLiveGridItem({ permalink: 'https://example.com/x', timestamp: '2026-12-05T00:00:00+0000' }) === null, 'B3 sin shortcode -> null');
  ok(igMedia.mapLiveGridItem({ permalink: 'https://www.instagram.com/p/AAA/', timestamp: '' }) === null, 'B3 sin fecha -> null');
  // B4: paginación solo cuando el conteo supera la página.
  const page1 = []; for (let i = 0; i < 50; i++) page1.push(item('P' + i, '2026-11-01T00:00:00+0000'));
  let calls4 = 0;
  const fetch4 = async (url) => { calls4++; if (calls4 === 1) return { json: async () => ({ username: 'casa', media_count: 53, media: { data: page1, paging: { next: 'https://graph.instagram.com/next1' } } }) }; return { json: async () => ({ data: [item('P50', '2026-10-01T00:00:00+0000'), item('P51', '2026-10-02T00:00:00+0000'), item('P52', '2026-10-03T00:00:00+0000')] }) }; };
  const d4 = await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch4 });
  ok(d4 && d4.posts_count === 53 && d4.recents.length === 53 && calls4 === 2, 'B4 pagina hasta cubrir media_count (53)');
  // B5: ventana imposible de completar dentro del tope -> null (no veredicto a medias).
  const fetch5 = async () => ({ json: async () => ({ username: 'casa', media_count: 9999, media: { data: page1, paging: { next: 'https://graph.instagram.com/nextN' } } }) });
  ok((await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch5 })) === null, 'B5 parcial tras tope de páginas -> null');
  // B6: error de API -> null; sin credenciales -> null.
  const fetch6 = async () => ({ json: async () => ({ error: { message: 'x' } }) });
  ok((await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch6 })) === null, 'B6 error API -> null');
  ok((await igMedia.fetchLiveGridData({ igUserId: '', accessToken: '', fetchFn: fetch1 })) === null, 'B6 sin credenciales -> null');
  // B7: cuenta vacía -> payload válido con 0.
  const fetch7 = async () => ({ json: async () => ({ username: 'casa', media_count: 0, media: { data: [] } }) });
  const d7 = await igMedia.fetchLiveGridData({ igUserId: '42', accessToken: 'tok', expectedHandle: 'casa', fetchFn: fetch7 });
  ok(d7 && d7.posts_count === 0 && d7.recents.length === 0, 'B7 cuenta vacía');

  /* ---------------- C. Endpoint live-grid ---------------- */
  section('C. endpoint /api/home/live-grid: graph -> snapshot -> false');
  function buildEndpoint(st) {
    const segComplete = slice(srv, 'function homeLiveGridComplete', 'async function homeProfileReadAndStore');
    const segGraph = slice(srv, 'async function homeLiveGridGraphPayload', 'function homeProfileRefreshOnce');
    const segVerdict = slice(srv, 'function homeLiveGridVerdictFrom', "app.get('/api/home/live-grid'");
    const segRoute = slice(srv, "app.get('/api/home/live-grid'", '\n});') + '\n});';
    let handler = null;
    const sandbox = {
      console, setTimeout, Date, Promise,
      HOME_LIVE_GRID_SNAPSHOT_MAX_AGE_MS: 30 * 60 * 1000,
      app: { get: (p, a, h) => { handler = h; } },
      requireAuth: () => {},
      getProfile: () => ({ ig_username: 'casa' }),
      getSettings: () => st.settings,
      igMedia: { fetchLiveGridData: st.fetchLiveGridData },
      homeSnapshotGet: () => st.snapshot,
      homeProfileRefreshOnce: st.refreshOnce,
    };
    vm.createContext(sandbox);
    vm.runInContext(segComplete + '\n' + segGraph + '\n' + segVerdict + '\n' + segRoute, sandbox);
    return handler;
  }
  const mkRes = () => ({ body: null, json(o) { this.body = o; return this; } });
  const req = { session: { userId: 12 } };
  const graphFull = { posts_count: 2, recents: [{ shortcode: 'AAA', taken_at: 1764547200 }, { shortcode: 'BBB', taken_at: 1763596800 }] };
  // C1: Graph completo -> veredicto graph, SIN esperar la lectura
  // completa (el refresh queda colgado a propósito: si el endpoint
  // lo esperara, esta corrida no termina) y sin scrape (el camino
  // graph no toca homeProfileReadAndStore: el refresh es un stub).
  {
    let refreshCalls = 0;
    const h = buildEndpoint({
      settings: { ig_user_id: '42', ig_access_token: 'tok' },
      fetchLiveGridData: async () => graphFull,
      snapshot: null,
      refreshOnce: () => { refreshCalls++; return new Promise(() => {}); },
    });
    const res = mkRes();
    await Promise.race([h(req, res), new Promise((r) => setTimeout(r, 3000))]);
    ok(res.body && res.body.complete === true && res.body.verdict_source === 'graph', 'C1 veredicto graph sin esperar la lectura completa');
    ok(res.body && JSON.stringify(res.body.shortcodes) === '["AAA","BBB"]', 'C1 shortcodes del Graph');
    ok(refreshCalls >= 1, 'C1 la lectura completa se disparó en fondo');
  }
  // C2: Graph caído -> respaldo por snapshot fresco (v1539 intacto).
  {
    const snapPayload = { posts_count: 2, recents: [{ shortcode: 'S1', taken_at: 1764547200, img: '/media/a.jpg' }, { shortcode: 'S2', taken_at: 1763596800, img: '/media/b.jpg' }] };
    const h = buildEndpoint({
      settings: { ig_user_id: '42', ig_access_token: 'tok' },
      fetchLiveGridData: async () => null,
      snapshot: { payload: snapPayload, fetched_at: Date.now() - 60000 },
      refreshOnce: async () => null,
    });
    const res = mkRes(); await h(req, res);
    ok(res.body && res.body.complete === true && res.body.verdict_source === 'snapshot', 'C2 Graph caído -> snapshot');
  }
  // C3: Graph parcial + snapshot vencido -> complete:false.
  {
    const snapPayload = { posts_count: 2, recents: [{ shortcode: 'S1', taken_at: 1764547200, img: '/media/a.jpg' }, { shortcode: 'S2', taken_at: 1763596800, img: '/media/b.jpg' }] };
    const h = buildEndpoint({
      settings: { ig_user_id: '42', ig_access_token: 'tok' },
      fetchLiveGridData: async () => ({ posts_count: 9, recents: graphFull.recents }),
      snapshot: { payload: snapPayload, fetched_at: Date.now() - 3600 * 1000 },
      refreshOnce: async () => null,
    });
    const res = mkRes(); await h(req, res);
    ok(res.body && res.body.complete === false, 'C3 parcial + snapshot vencido -> complete:false');
  }
  // C4: sin credenciales -> Graph ni se intenta; snapshot manda.
  {
    let graphCalls = 0;
    const snapPayload = { posts_count: 1, recents: [{ shortcode: 'S1', taken_at: 1764547200, img: '/media/a.jpg' }] };
    const h = buildEndpoint({
      settings: null,
      fetchLiveGridData: async () => { graphCalls++; return graphFull; },
      snapshot: { payload: snapPayload, fetched_at: Date.now() - 1000 },
      refreshOnce: async () => null,
    });
    const res = mkRes(); await h(req, res);
    ok(graphCalls === 0 && res.body && res.body.verdict_source === 'snapshot', 'C4 sin credenciales: Graph no se llama');
  }
  // C5: cuenta vacía por Graph -> veredicto completo con ventana vacía.
  {
    const h = buildEndpoint({
      settings: { ig_user_id: '42', ig_access_token: 'tok' },
      fetchLiveGridData: async () => ({ posts_count: 0, recents: [] }),
      snapshot: null,
      refreshOnce: async () => null,
    });
    const res = mkRes(); await h(req, res);
    ok(res.body && res.body.complete === true && res.body.verdict_source === 'graph' && res.body.shortcodes.length === 0, 'C5 cuenta vacía por Graph');
  }

  /* ---------------- D. Lectura paralelizada = mismo payload ---------------- */
  section('D. paralelización de homeProfileReadAndStore + localización selectiva');
  function buildRead(srvSrc, st) {
    const segCats = slice(srvSrc, 'const IG_CATEGORY_LABELS', 'async function homeProfileFromRead');
    const segMain = slice(srvSrc, 'async function homeProfileFromRead', 'function homeProfileRefreshOnce');
    const events = st.events;
    const delay = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
    const sandbox = {
      console, setTimeout, Date, Promise, Map, Set, Array, Object, JSON, Number, String, Boolean,
      fs, path, MEDIA_DIR: st.mediaDir,
      getSettings: () => ({ ig_user_id: '42', ig_access_token: 'tok' }),
      homeSnapshotGet: () => st.prevSnap,
      homeSnapshotPut: (uid, h, payload) => { st.stored = payload; },
      feedAudit: {
        fetchAuditData: () => { events.push('launch:audit'); return delay(30, st.audit).then((v) => { events.push('resolve:audit'); return v; }); },
        resolveHomeVerified: () => { events.push('apply:verified'); return { is_verified: true, source: 'page' }; },
        trialProfileFromAudit: (data) => ({ handle: 'casa', name: 'Casa', pic: null, bio: 'bio', link: '', followers: null }),
        localizeTrialPhotos: async (loc) => { st.locCalls.push(loc.photos.slice()); loc.photos = loc.photos.map((u) => '/media/' + Buffer.from(String(u)).toString('hex').slice(0, 8) + '.jpg'); },
        localizeTrialPic: async () => {},
      },
      demo: { fetchIgProfilePageHtml: () => { events.push('launch:page'); return delay(25, '<html/>').then((v) => { events.push('resolve:page'); return v; }); } },
      igMedia: {
        fetchOfficialMedia: () => { events.push('launch:official'); return delay(20, st.official).then((v) => { events.push('resolve:official'); return v; }); },
        mergeOfficialPosts: igMedia.mergeOfficialPosts,
      },
      igProfile: { fetchIgProfileFull: () => { events.push('launch:profile'); return delay(15, st.profileApi).then((v) => { events.push('resolve:profile'); return v; }); } },
      igFollows: { fetchFollowsCount: async () => { events.push('launch:follows'); return 7; } },
      feedReconcile: { isTopLevelReadPost: () => true, reconcilePublishedMirror: () => null },
      igCoverSync: { syncPublishedCovers: async () => null },
    };
    vm.createContext(sandbox);
    vm.runInContext(segCats + '\n' + segMain, sandbox);
    return sandbox;
  }
  const auditData = () => ({ ok: true, profile: { followers: 10, posts_count: 3, following: null, is_verified: false, category: null }, posts: [
    { thumb: 'https://cdn/1.jpg', type: 'GraphImage', taken_at: 1764547200, shortcode: 'SC1', likes: 1, comments: 2, pinned: null },
    { thumb: 'https://cdn/2.jpg', type: 'GraphImage', taken_at: 1763596800, shortcode: 'SC2', likes: 0, comments: 0, pinned: null },
  ] });
  const officialData = [{ type: 'GraphImage', shortcode: 'SC3', taken_at: 1762000000, caption: '', thumb: 'https://cdn/3.jpg', likes: null, comments: null, pinned: null }];
  const profileApiData = { pic: null, name: 'Casa API', bio: '', followers: 11, following: 5, postsCount: 3 };
  const mkState = () => ({ events: [], locCalls: [], stored: null, audit: auditData(), official: officialData, profileApi: profileApiData, prevSnap: null, mediaDir: fs.mkdtempSync(path.join(require('os').tmpdir(), 'ir-media-')) });
  const stRel = mkState(); const sbRel = buildRead(srv, stRel);
  const payloadRel = await sbRel.homeProfileReadAndStore(12, 'casa');
  const stBase = mkState(); const sbBase = buildRead(srvB, stBase);
  const payloadBase = await sbBase.homeProfileReadAndStore(12, 'casa');
  const norm = (p) => { const c = JSON.parse(JSON.stringify(p)); delete c.captured_at; return c; };
  ok(JSON.stringify(norm(payloadRel)) === JSON.stringify(norm(payloadBase)), 'D1 payload final release == payload final base (serie)');
  ok(payloadRel && payloadRel.recents.length === 3 && payloadRel.posts_count === 3 && payloadRel.followers === 11, 'D1 payload completo (merge + perfil API)');
  // Paralelismo real: en el release las 4 fuentes se lanzan antes de
  // que resuelva la primera; en la base, serie (launch tras resolve).
  const firstResolve = stRel.events.findIndex((e) => e.startsWith('resolve:'));
  const launchesBefore = stRel.events.slice(0, firstResolve).filter((e) => e.startsWith('launch:')).length;
  ok(launchesBefore === 4, 'D2 release: 4 lanzamientos antes del primer resolve (paralelo)');
  const firstResolveB = stBase.events.findIndex((e) => e.startsWith('resolve:'));
  const launchesBeforeB = stBase.events.slice(0, firstResolveB).filter((e) => e.startsWith('launch:')).length;
  ok(launchesBeforeB === 1, 'D2 base: 1 lanzamiento antes del primer resolve (serie, contraste)');
  // Localización selectiva: SC1 ya estaba en el snapshot previo con
  // su archivo en disco -> no se re-descarga; SC2 sí se localiza.
  {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ir-media2-'));
    fs.writeFileSync(path.join(dir, 'igthumb-prev.jpg'), 'x');
    const st = mkState(); st.mediaDir = dir;
    st.prevSnap = { payload: { username: 'casa', posts_count: 3, recents: [{ shortcode: 'SC1', img: '/media/igthumb-prev.jpg', taken_at: 1764547200 }] }, fetched_at: Date.now() };
    const sb = buildRead(srv, st);
    const p = await sb.homeProfileReadAndStore(12, 'casa');
    const flat = st.locCalls.flat();
    ok(!flat.includes('https://cdn/1.jpg') && flat.includes('https://cdn/2.jpg'), 'D3 solo se localiza la miniatura nueva (SC2), no la reusada (SC1)');
    const r1 = p.recents.find((r) => r.shortcode === 'SC1');
    ok(r1 && r1.img === '/media/igthumb-prev.jpg', 'D3 el recent reusado conserva su /media previo');
  }

  /* ---------------- E. Cliente ---------------- */
  section('E. cliente: caché dirigida + filtro tardío');
  {
    const segCache = slice(app, 'const PZ_GET_TTL', 'const api = {');
    const sandbox = { console, Date, Object, Array, JSON, String };
    vm.createContext(sandbox);
    vm.runInContext(segCache, sandbox);
    vm.runInContext("PZ_CACHE_USER = 'u1';", sandbox);
    sandbox.pzCachePut('/api/posts', [1], 'u1');
    sandbox.pzCachePut('/api/posts?with_published=1', [2], 'u1');
    sandbox.pzCachePut('/api/quota', { q: 1 }, 'u1');
    sandbox.pzCacheInvalidate(['/api/posts']);
    ok(sandbox.pzCacheGet('/api/posts') === null && sandbox.pzCacheGet('/api/posts?with_published=1') === null, 'E1 invalidate borra /api/posts y su variante');
    ok(sandbox.pzCacheGet('/api/quota') !== null, 'E1 invalidate NO toca /api/quota');
    const segCacheB = slice(appB, 'const PZ_GET_TTL', 'const api = {');
    const sb2 = { console, Date, Object, Array, JSON, String };
    vm.createContext(sb2); vm.runInContext(segCacheB, sb2);
    ok(typeof sb2.pzCacheInvalidate === 'undefined', 'E1 base sin pzCacheInvalidate (contraste)');
  }
  {
    // Filtro tardío puro: la grilla pintó con todo; al aterrizar el
    // veredicto completo, hfLiveFilterTiles baja SOLO la tile muerta.
    const seg = slice(app, 'function hfLiveDropTile', '// (LOTE INICIO-GRILLA-REAL) PINTURA TARDÍA');
    const sandbox = { console, Date, Set, Map, Array, Object, Number, String,
      pcParseDate: (s) => new Date(s), hfIgShortcode: (u) => { const m = /\/(p|reel)\/([A-Za-z0-9_-]+)/.exec(String(u || '')); return m ? m[2] : null; },
      fetch: async () => { throw new Error('sin red en la suite'); }, setTimeout, clearTimeout, AbortController };
    vm.createContext(sandbox);
    vm.runInContext(seg, sandbox);
    const tiles = [
      { kind: 'post', post: { id: 1, status: 'published', pinned: 0, published_at: '2026-12-01T10:00:00Z', ig_permalink: 'https://www.instagram.com/p/DEAD/' } },
      { kind: 'post', post: { id: 2, status: 'published', pinned: 0, published_at: '2026-12-01T11:00:00Z', ig_permalink: 'https://www.instagram.com/p/ALIVE/' } },
      { kind: 'post', post: { id: 3, status: 'scheduled', pinned: 0, scheduled_at: '2026-12-09T19:00:00Z', ig_permalink: '' } },
      { kind: 'ig', shortcode: 'VIEJO', taken_at: 1764547200 },
    ];
    const verdict = { complete: true, live: new Set(['ALIVE', 'VIEJO']), cutoffMs: 0 };
    const r = sandbox.hfLiveFilterTiles(tiles, verdict);
    ok(r.dropped === 1 && r.kept.length === 3 && !r.kept.some((t) => t.post && t.post.id === 1), 'E2 el filtro tardío baja solo la tile muerta');
    const r2 = sandbox.hfLiveFilterTiles(tiles, { complete: false });
    ok(r2.dropped === 0 && r2.kept.length === 4, 'E2 sin veredicto completo no se toca nada (fail-closed)');
  }

  console.log(`\nRESULTADO: ${pass} ok · ${fail} mal`);
  if (failures.length) { console.log('Fallos:'); for (const f of failures) console.log(' - ' + f); }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR DE SUITE:', e); process.exit(2); });
