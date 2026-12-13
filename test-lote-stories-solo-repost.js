// Suite STORIES-SOLO-REPOST — orden del dueño 2026-12-11, reincidida 2026-12-13:
// la única story automática es el repost del posteo del día.
const S = require('./stories');
let ok = 0, mal = 0;
const t = (name, cond) => { if (cond) { ok++; } else { mal++; console.log('MAL:', name); } };

t('STORY_TYPES es solo repost', JSON.stringify(S.STORY_TYPES) === JSON.stringify(['repost']));

const ctxFull = { lang: 'es', business: 'La Vita', pollA: 'Bidón', pollB: 'Botella',
  question: '¿Qué te gustaría ver por acá?', promoTitle: 'Promo', eventDate: '2026-12-20',
  postHeadline: 'La de Taormina' };
const ctxEn = { ...ctxFull, lang: 'en', question: 'What would you like to see here?' };

for (const [label, ctx] of [['ES', ctxFull], ['EN', ctxEn]]) {
  t(`question ${label} no produce contenido`, S.buildStoryContent('question', ctx) === null);
  t(`poll ${label} no produce contenido`, S.buildStoryContent('poll', ctx) === null);
  t(`countdown ${label} no produce contenido`, S.buildStoryContent('countdown', ctx) === null);
  const r = S.buildStoryContent('repost', ctx);
  t(`repost ${label} sigue vivo`, !!r && r.headline === 'La de Taormina');
}
t('tipo desconocido no produce contenido', S.buildStoryContent('otra', ctxFull) === null);
t('repost sin titular no sale', S.buildStoryContent('repost', { lang: 'es' }) === null);

// generateStory con tipo pregunta: explota antes de tocar la DB (sin contenido)
let threw = false;
try { S.generateStory({ db: null, uid: 161, type: 'question', ctx: ctxFull, brand: {}, mediaDir: '/tmp', scheduleAt: '2026-12-14 13:00:00', origin: 'auto' }); }
catch (e) { threw = /tipo de story inválido/.test(e.message); }
t('generateStory(question) no genera ni programa', threw);

// dailyStories: la rotación del código fuente ya no empuja poll/question/countdown
const src = require('fs').readFileSync(__dirname + '/stories.js', 'utf8');
const daily = src.slice(src.indexOf('async function dailyStories'));
t('dailyStories no empuja poll', !/types\.push\('poll'\)/.test(daily));
t('dailyStories no empuja question', !/types\.push\('question'\)/.test(daily));
t('dailyStories no empuja countdown', !/types\.push\('countdown'\)/.test(daily));
t('dailyStories empuja solo repost', /types\.push\('repost'\)/.test(daily));

console.log(`suite stories-solo-repost: ${ok} ok · ${mal} MAL`);
process.exit(mal ? 1 : 0);
