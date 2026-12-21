// Suite PAGO-1CLICK-WEB v1567 — botón de pago directo en el website.
// Verifica contra base/ (HEAD 857ca6f9 prístino) y release/ (lote):
//  1) El botón «Suscribirme ahora» existe en hero ES (index + app.js landingView),
//     en la tarjeta de plan (planCardsHTML) y en EN (hero + tarjeta estática).
//  2) Todos los enlaces apuntan a la intención existente ?pagar=1, que
//     pzPagarIntencion honra y pzPagarAhora resuelve por país (AR→MP, US→Stripe).
//  3) Paridad BUILD_ID/PZ_BUILD v1567, bump app.js?v=1115, node --check implícito
//     (este script carga los archivos como texto; el check se corre aparte).
//  4) Censo de marcadores ajenos idéntico base→release (ningún frente pisado).
const fs = require('fs');
const path = require('path');
const D = __dirname;
const R = (p) => fs.readFileSync(path.join(D, p), 'utf8');
let ok = 0, bad = 0;
const t = (name, cond) => { if (cond) { ok++; } else { bad++; console.log('MAL:', name); } };

const appB = R('base/public/app.js'), appR = R('release/public/app.js');
const idxB = R('base/public/index.html'), idxR = R('release/public/index.html');
const enB = R('base/public/en/index.html'), enR = R('release/public/en/index.html');
const srvB = R('base/server.js'), srvR = R('release/server.js');

// 1) Botones nuevos presentes solo en release
t('app.js hero ES con botón pagar', appR.includes('lp-pagar-row') && appR.includes('#/app/inicio?pagar=1'));
t('app.js tarjeta con Suscribirme + precio', appR.includes('Suscribirme ahora · ${esc(p.price_label)}/mes'));
t('index ES hero con botón pagar', idxR.includes('lp-pagar-row') && idxR.includes('#/app/inicio?pagar=1'));
t('EN hero con Subscribe now', enR.includes('lp-pagar-row') && enR.includes('/#/app/inicio?pagar=1'));
t('EN tarjeta con Subscribe now $199/mo', enR.includes('Subscribe now · $199/mo'));
t('base sin botón (control)', !appB.includes('lp-pagar-row') && !idxB.includes('lp-pagar-row') && !enB.includes('lp-pagar-row'));

// 2) La maquinaria de pago queda intacta
for (const m of ['function pzPagarIntencion', 'function pzPagarAhora', "q.get('pagar') !== '1'", '/api/billing/stripe/checkout', '/api/billing/subscribe', "plan: 'posty'"]) {
  t('app.js conserva ' + m, appR.includes(m));
}
t('parse hash pagar=1 (misma expresión que pzPagarIntencion)',
  new URLSearchParams(String('#/app/inicio?pagar=1').split('?')[1] || '').get('pagar') === '1');

// 3) Versiones
t('BUILD_ID v1567', srvR.includes("const BUILD_ID = '20261105-v1567';"));
t('PZ_BUILD v1567', appR.includes("PZ_BUILD = '20261105-v1567'"));
t('index app.js?v=1115 x2', (idxR.match(/app\.js\?v=1115/g) || []).length === 2);
t('styles?v= sin cambios ES', idxR.includes('styles.css?v=20261491') && enR.includes('styles.css?v=20261491'));

// 4) Censo de marcadores ajenos idéntico
const census = (s, m) => (s.match(new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
for (const m of ['catsMatch', 'first_week', '/aprobar', 'storyCaptionPasses', 'trial_blocked', 'scheduleLintForPost']) {
  t('server censo ' + m, census(srvB, m) === census(srvR, m));
}
for (const m of ['storyCaptionPasses', 'pzPagarAhoraHTML', 'switchPlansCountry', 'planCardsHTML', 'landingView']) {
  t('app.js censo ' + m, census(appB, m) === census(appR, m));
}
// server.js: el único cambio es BUILD_ID
t('server diff = solo BUILD_ID', srvB.replace('20261105-v1566', 'X') === srvR.replace('20261105-v1567', 'X'));

console.log(`PAGO-1CLICK-WEB: ${ok}/${ok + bad}`);
process.exit(bad ? 1 : 0);
