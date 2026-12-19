// LOTE BILLING-PLAN-UNICO v1564 (M381/M388) — suite estática + lógica de selección.
// Fixture de aceptación (M381): GET /api/billing/plans SIN parámetro == ?unico=1
// (AR plan posty $100.000 ARS · US USD 199); los 3 tiers solo con ?tiers=1 explícito.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/server.js', 'utf8');
const app = fs.readFileSync(__dirname + '/public/app.js', 'utf8');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('ok -', name); } else { fail++; console.log('FAIL -', name); } }

// 1. Sellos
ok('BUILD_ID v1564', src.includes("const BUILD_ID = '20261105-v1564';"));
ok('PZ_BUILD v1564 (paridad)', app.includes("const PZ_BUILD = '20261105-v1564';"));
ok('sin restos v1563 en server.js', !src.includes('20261105-v1563'));
ok('sin restos v1563 en app.js', !app.includes('20261105-v1563'));

// 2. La condición del handler: default -> rama único; tiers solo explícito
const handler = src.slice(src.indexOf("app.get('/api/billing/plans'"), src.indexOf("app.get('/api/billing/plans'") + 6000);
ok('handler /api/billing/plans presente', handler.length > 1000);
ok('condición default=único con escape ?tiers=1', handler.includes("if (req.query.unico === '1' || req.query.tiers !== '1') {"));
ok('la rama único usa getPlanUnico(country)', handler.includes('const unico = getPlanUnico(country);'));
ok('la rama único sirve plans: [p] (un solo plan)', handler.includes('plans: [p],'));
ok('el bloque de 3 tiers sigue existiendo tras la rama único (catálogo interno)', handler.indexOf('Object.values(plans)') > handler.indexOf("req.query.tiers !== '1'"));

// 3. Lógica de selección replicada (la misma expresión del handler)
function rama(query) { return (query.unico === '1' || query.tiers !== '1') ? 'unico' : 'tiers'; }
ok('sin parámetros -> unico', rama({}) === 'unico');
ok('?country=AR sin unico -> unico', rama({ country: 'AR' }) === 'unico');
ok('?unico=1 -> unico', rama({ unico: '1' }) === 'unico');
ok('?tiers=1 -> tiers (interno explícito)', rama({ tiers: '1' }) === 'tiers');
ok('?tiers=1&unico=1 -> unico (unico manda)', rama({ tiers: '1', unico: '1' }) === 'unico');
ok('?tiers=0 -> unico', rama({ tiers: '0' }) === 'unico');

// 4. Censo de marcadores ajenos intacto en server.js (no se tocó otra lógica)
for (const m of ['catsMatch', 'first_week', '/aprobar']) ok('marcador presente: ' + m, src.includes(m));

console.log(`\n${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
