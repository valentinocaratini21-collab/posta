// test-lote-juli-v1535.js — APERTURA-MOMENTO (Juli, 2026-12-06)
// Ids reales 866/869/870/871 (cuentas 153/155/157/156): en dos días, 5 de
// los 7 captions nuevos de cuentas DISTINTAS abrieron con la fórmula
// «momento» («Ese momento en el que…», «Hay momentos chiquitos…», «El
// momento lindo es este:…») y 3 cerraron con «reservá tu momento». Huella
// de plantilla entre negocios que no se conocen. Fix: captionPasses
// rechaza la apertura (primera línea) ese/el/hay + momento(s) +
// caption-style ítem 39. La palabra en el cuerpo/CTA no se toca (868 pasa).
const { captionPasses } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const cap871 = 'Ese momento en el que te mirás al espejo y el pelo ya te cambió el día ✨\nColor con luz, ondas con movimiento y ese brillo de recién hecho, en la silla de Gustavo.\n¿Querés el tuyo? Escribinos por WhatsApp y reservá tu momento 📲';
const cap869 = 'Hay momentos chiquitos que te cambian el día 🌸\nRecién hechas, algo lindo entre las manos y cinco minutos para vos. Porque las manos te acompañan en todo lo que hacés, y que estén lindas es parte del ritual.\nReservá tu momento por mensaje 📲';
const cap870 = 'El momento lindo es este: ya te fuiste, y las uñas van con vos a todos lados 💙\nEse azul metalizado se hizo para tus manos, con tus anillos y en tu mundo.\n¿Querés las tuyas así? Pedí tu turno por WhatsApp 📲';
const cap868 = 'Esa sonrisa no se actúa 😄\nEs el momento exacto en que te mirás al espejo y el corte quedó como lo imaginabas. Para eso trabajamos, todos los días.\n¿Querés salir así de esta silla? Escribinos y reservá tu turno ✂️';
check('871 real rechazado por APERTURA-MOMENTO', /APERTURA-MOMENTO/i.test(captionPasses(cap871, { business: 'PELUQUERÍA', dna: null }).reason || ''));
check('869 real rechazado por APERTURA-MOMENTO', /APERTURA-MOMENTO/i.test(captionPasses(cap869, { business: 'Caro | Cosmetóloga & Manicurista', dna: null }).reason || ''));
check('870 real rechazado por APERTURA-MOMENTO', /APERTURA-MOMENTO/i.test(captionPasses(cap870, { business: 'Uñas', dna: null }).reason || ''));
check('868 real pasa («momento» en el cuerpo, no en la apertura)', captionPasses(cap868, { business: 'Peluquería Hernán', dna: null }).ok === true);
check('reescritura del 871 con dato concreto pasa', captionPasses('Color con luz y ondas que se mueven ✨\nAsí sale el color de la silla de Gustavo: con brillo de recién hecho y el movimiento que buscabas.\n¿Querés el tuyo? Escribinos por WhatsApp y reservá tu turno 📲', { business: 'PELUQUERÍA', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style ítem 39 (APERTURA-MOMENTO + ids 866/869/870/871)', /APERTURA-MOMENTO/.test(checklist) && /866\/869\/870\/871/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
