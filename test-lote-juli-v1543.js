// test-lote-juli-v1543.js — STORY-LANG (Juli, 2026-12-09)
// La historia diaria de la cuenta EN de la casa (138) PUBLICÓ en español
// («¿Qué te gustaría ver por acá?», id 875, published 2026-12-09) porque
// buildStoryContent (stories.js) era español hardcodeado y ningún
// llamador pasaba el idioma; su gemela ES (874) salió correcta. La puerta
// de captions EN ya rechazaba ese texto («spanish leak») pero la ruta de
// stories no la consulta ni conocía el idioma. Fix: plantillas bilingües
// por ctx.lang + dailyStories inyecta users.lang + scheduler pasa
// ctx.lang + /api/story-generate pasa langOfUser + guarda que descarta
// una pregunta en español para cuentas EN + caption-style EN ítem 41.
const S = require('./stories.js');
const style = require('./caption-style.js');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}
// El caso real: question sin pregunta provista.
const enQ = S.buildStoryContent('question', { lang: 'en' });
check('EN question fallback en inglés (id 875)', enQ && enQ.headline === 'What would you like to see here?' && enQ.sub === 'Reply right here');
const esQ = S.buildStoryContent('question', {});
check('ES question fallback intacto (id 874)', esQ && esQ.headline === '¿Qué te gustaría ver por acá?' && esQ.sub === 'Respondeme por acá');
// Pregunta provista en español para cuenta EN: se descarta, nunca sale.
const enQs = S.buildStoryContent('question', { lang: 'en', question: '¿Qué te gustaría ver por acá?' });
check('EN question en español descartada → fallback EN', enQs && enQs.headline === 'What would you like to see here?');
// Pregunta provista en inglés para cuenta EN: pasa tal cual.
const enQp = S.buildStoryContent('question', { lang: 'en', question: 'What should we post next week?' });
check('EN question provista en inglés pasa', enQp && enQp.headline === 'What should we post next week?');
// Poll bilingüe.
const enP = S.buildStoryContent('poll', { lang: 'en', pollA: 'Coffee', pollB: 'Tea' });
check('EN poll headline en inglés', enP && enP.headline === 'Which one do you pick?' && enP.sub.includes('Coffee'));
const esP = S.buildStoryContent('poll', { pollA: 'Café', pollB: 'Té' });
check('ES poll headline intacto', esP && esP.headline === '¿Vos qué elegís?');
// Countdown bilingüe (fecha de mañana, hora local).
const tmr = new Date(Date.now() + 86400000);
const ymd = `${tmr.getFullYear()}-${String(tmr.getMonth() + 1).padStart(2, '0')}-${String(tmr.getDate()).padStart(2, '0')}`;
const enC = S.buildStoryContent('countdown', { lang: 'en', promoTitle: '20% off this week', eventDate: ymd });
check('EN countdown en inglés', enC && enC.sub === 'ENDS TOMORROW');
const esC = S.buildStoryContent('countdown', { promoTitle: '20% off esta semana', eventDate: ymd });
check('ES countdown intacto', esC && esC.sub === 'TERMINA MAÑANA');
// El detector de español.
check('storyTextLooksSpanish caza el caso real', S.storyTextLooksSpanish('¿Qué te gustaría ver por acá?') === true);
check('storyTextLooksSpanish no caza inglés', S.storyTextLooksSpanish('What would you like to see here?') === false);
// caption-style EN ítem 41 con los ids reales.
const checklist = JSON.stringify(style);
check('caption-style EN ítem 41 (STORY-LANG + ids 874/875)', /STORY-LANG/.test(checklist) && /875/.test(checklist) && /874/.test(checklist));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
