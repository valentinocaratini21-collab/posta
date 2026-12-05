// test-lote-juli-v1531.js — CTA-TURNO-OBJETO (Juli, 2026-12-05)
// Ids reales 867/868 (cuenta 154, peluquería de Hernán, @herny_peluquerias):
// «¿Te toca renovar el look? Escribinos y reservá tu turno 💈» — UN solo
// CTA de reserva que la puerta rechazaba por «demasiados llamados» porque
// el conteo sumaba escribinos + reserva + turno = 3. «turno» es el OBJETO
// de «reservá», no una acción aparte. Fix: con un verbo de reserva
// presente, «turno» no cuenta como señal independiente en captionPasses +
// caption-style ítem 38. El triple CTA real sigue rechazado.
const { captionPasses } = require('./generator.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
const cap867 = 'La capa llena de recortes no miente: acá se trabaja en serio ✂️\nSentarse en esta silla es confiar. Hernán escucha, mira el pelo y corta con la precisión de 40 años de oficio.\n¿Te toca renovar el look? Escribinos y reservá tu turno 💈';
const cap868 = 'Esa sonrisa no se actúa 😄\nEs el momento exacto en que te mirás al espejo y el corte quedó como lo imaginabas. Para eso trabajamos, todos los días.\n¿Querés salir así de esta silla? Escribinos y reservá tu turno ✂️';
check('867 real pasa (CTA de reserva único)', captionPasses(cap867, { business: 'Peluquería Hernán', dna: null }).ok === true);
check('868 real pasa (CTA de reserva único)', captionPasses(cap868, { business: 'Peluquería Hernán', dna: null }).ok === true);
check('triple real comentá+guardá+escribinos sigue rechazado', /demasiados llamados/i.test(captionPasses('Nuevo corte en el local ✂️\nVení a probarlo esta semana, quedó increíble.\nComentá tu favorito, guardá el post y escribinos por DM 💈', { business: 'Peluquería Hernán', dna: null }).reason || ''));
check('reservá+comentá+compartí sigue rechazado', /demasiados llamados/i.test(captionPasses('Nuevo corte en el local ✂️\nVení a probarlo esta semana, quedó increíble.\nReservá tu turno, comentá y compartí con tu amigo 💈', { business: 'Peluquería Hernán', dna: null }).reason || ''));
check('«pedí tu turno» (sin «reserva») sigue pasando', captionPasses('Diciembre se llena rápido 🎄\nAgendá tu turno para brillar en las fiestas: corte, color y nutrición, a medida.\nPedí tu turno por WhatsApp 📲', { business: 'Peluquería Hernán', dna: null }).ok === true);
const checklist = JSON.stringify(style);
check('caption-style ítem 38 (CTA-TURNO-OBJETO + ids 867/868)', /CTA-TURNO-OBJETO/.test(checklist) && /867\/868/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
