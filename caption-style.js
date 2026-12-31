// caption-style.js — Caption Style Lock: tono de escritura del cliente desde su IG real.
//
// analyzeCaptionStyle(db, userId): baja los últimos captions del IG conectado,
// los analiza con gpt-4o (texto) y guarda un perfil JSON en ig_caption_style.
// getCaptionStyle(db, userId): lee el perfil guardado (null si no existe).
// captionStyleBlock(profile): bloque "ESCRIBÍ COMO EL CLIENTE: ..." para el prompt.
// CAPTION_CHECKLIST: checklist anti-genérico (se inyecta SIEMPRE, con o sin perfil).
// captionPromptExtras(db, userId): checklist + bloque de estilo (si hay perfil).
// isArgentineClient(db, userId): true si el timezone del cliente es argentino.
//
// Contrato: NUNCA lanza. analyzeCaptionStyle devuelve {ok:true, profile, analyzed_at}
// o {ok:false, error}. getCaptionStyle devuelve profile|null. captionStyleBlock y
// captionPromptExtras devuelven string ('' ante cualquier falla).

const { getCreds } = require('./insights');

let costs = null;
try { costs = require('./costs'); } catch (_) { costs = null; }

const CAPTION_MODEL = 'gpt-4o-mini'; // costo (2026-10-02): analiza TEXTO, no necesita visión
const MIN_CAPTIONS = 6;   // mínimo de captions con texto para perfilar
const MAX_CAPTIONS = 9;   // tope que se analiza

const ANALYZE_SYSTEM = [
  'Sos un editor de contenidos. Te paso hasta 9 captions reales de Instagram de un negocio.',
  'Analizá CÓMO escriben (no qué venden) y devolvé SOLO JSON con estas claves:',
  '- tone: cómo suena (ej: "informal rioplatense", "formal y sobrio", "canchero con humor")',
  '- emoji_style: "frecuente" (3+ por caption), "moderado" (1-2), "escaso" (alguno suelto) o "nada"',
  '- avg_length: largo típico en palabras (entero)',
  '- cta_style: cómo cierran (ej: "invita a escribir por DM", "pide comentar una palabra", "sin CTA")',
  '- hashtag_style: cómo usan hashtags (ej: "3-5 de nicho al final", "10+ mezclados", "no usa")',
  '- opening_style: cómo abren (ej: "pregunta directa", "afirmación corta", "emoji + frase")',
  '- persona: "1ra persona" (yo/nosotros), "2da persona" (vos/tú) o "mixto"',
  'Todo en español rioplatense, conciso. Si no hay patrón claro en un campo, poné "variado".',
].join('\n');

function getOpenAiKey(db, userId) {
  try {
    const s = db.prepare('SELECT openai_key FROM settings WHERE user_id = ?').get(userId) || {};
    return s.openai_key || process.env.OPENAI_API_KEY || '';
  } catch (_) {
    return process.env.OPENAI_API_KEY || '';
  }
}

// Checklist anti-genérico: se inyecta en TODOS los prompts de caption, siempre.
const CAPTION_CHECKLIST = [
  'CHECKLIST ANTI-GENÉRICO (obligatorio en CADA caption que escribas, sin excepciones):',
  '1. UNA idea por posteo. Específico > genérico: nombrá productos/servicios reales del negocio (los de su ficha y ADN). Nunca "nuestros productos", "lo mejor", "la mejor calidad" sin decir QUÉ.',
  '2. CTA concreto SIEMPRE: una acción real y posible ("escribinos por WhatsApp", "reservá tu turno", "pasá por el local"). Nunca CTA vacío ("¡no te lo pierdas!", "aprovechá", "contactanos") y nunca "te esperamos" a secas: si invitás, decí CUÁNDO y CÓMO.',
  '3. Hashtags: MÁXIMO 5, todos relevantes al rubro y al posteo (esto reemplaza cualquier otro límite de este prompt). Prohibido relleno: #love #instagood #photooftheday y genéricos quemados. Y ROTÁ: nunca el mismo bloque de hashtags en dos posteos seguidos del mismo cliente.',
  '4. Nunca cierres con la misma fórmula dos veces seguidas: variá el CTA final (pedido por DM, pregunta, invitación al local) para que no parezca template.',
  '5. Prohibido abrir con muletillas: nunca arranques con "¡Hola!", "¡Descubrí…" o "¿Sabías que…?" como fórmula automática.',
  '6. El caption tiene que MATCHEAR lo que muestra la imagen: no prometas, describas ni vendas lo que no se ve en la foto/video.',
  '7. Si el negocio es argentino: escribí en rioplatense con voseo ("vos"), siempre.',
  '8. Prohibido el GRITO: nunca uses MAYÚSCULAS para énfasis en el cuerpo del caption ("SUS fotos", "YA ESTÁ ARMADA"); si algo merece énfasis, que lo diga la frase, no el formato. Prohibido asteriscos para énfasis (*así*): en Instagram se ven literales y delatan que lo escribió una IA.',
  '9. Rotá tus propios recursos entre posteos consecutivos del mismo cliente: el emoji no va siempre en el mismo lugar (a veces en el cuerpo, a veces ninguno); el cierre del mecanismo no termina siempre con las mismas palabras (alterná "sin tarjeta" con "sin compromiso", "sin atarte a nada", o cerrá distinto); y nunca repitas la misma idea-concepto dos posteos seguidos (si el anterior cerró con "solo tenés que aprobar", este posteo aprueba implícito y cierra con otra idea). Tampoco repitas el INVENTARIO POSESIVO ("sus X, sus colores" / "sus fotos, sus colores") en posteos seguidos: nombrá UNA sola cosa concreta del negocio o describí la escena sin listar posesivos. Y no repitas el ESQUELETO COMPLETO del párrafo del mecanismo (invitación + "contanos" + "subí tus fotos" + "en minutos tenés 5 posteos" + "retocar por chat"): si el posteo anterior ya explicó cómo funciona, este lo da por sabido o lo cuenta con otra estructura. Pero rotá la FORMA, no el SENTIDO: al variar, no cambies el verbo de la acción por un sinónimo impreciso (los posteos son para mirar/aprobar, nunca "para opinar"; el cliente aprueba, no "da feedback") ni encadenes 3 imperativos seguidos (suena a tutorial, no a persona); y nunca abras un párrafo con un descargo ("va un ejemplo inventado", "para que se entienda"): la muestra se integra a la frase o va al final. Si el sinónimo suena raro, volvé a la palabra simple. Y la rotación se mide sobre las FRASES EXACTAS y la IDEA, no solo sobre el tipo o la posición del recurso: prohibido repetir anclas léxicas ("en esta muestra", "listos para mirar", "¿y el tuyo / la tuya / en tu local?") en posteos seguidos, y prohibido cerrar el mecanismo con la misma idea aunque cambien las palabras (el retoque por chat no cierra dos posteos seguidos: alterná con la fecha, el resultado o el próximo paso). Cambiar de lugar una frase repetida no es rotarla. Los humanos no repiten sus propios recursos; la repetición es la firma más visible de la IA.',
  '10. La primera línea jamás cose un TÍTULO ajeno: el tema de la apertura es un sustantivo corto y concreto del negocio ("la merienda", "el tratamiento capilar"), nunca el título de otro posteo ni una frase con verbo ("Lo que nuestros usuarios dicen…", "Consejos para optimizar…", "Día a día en la vida de…"). Si tu apertura nombra dos veces al negocio o lleva una palabra común con mayúscula en mitad de la frase ("…después de probar Lo que…"), está empalmada: reescribila con un tema-sustantivo antes de entregar.',
  '11. El CUERPO también pasa por la puerta (M79): la prohibición de muletillas del ítem 5 vale para TODAS las oraciones, no solo la primera ("¿Sabías que…?" no abre ninguna oración del caption); nada de superlativos vacíos sin dato ("se merece lo mejor" sin decir qué, cuánto o cuándo) ni frases quemadas ("hace la diferencia" sin contar en qué); y dentro de la MISMA semana ningún posteo abre con el mismo dispositivo que otro: "¿Cuántas veces te pasó…?" vale una sola vez por semana, no en cuatro posteos — variá la fórmula de arranque entre posteos de la misma tanda (escena, dato, afirmación, pregunta distinta).',
  '12. VOSEO SIN EXCEPCIÓN y dispositivo en cualquier posición (CUERPO-57): el voseo es de TODA la pieza — "te imaginas / te quieres / te tienes / te puedes" es tuteo y la puerta (captionPasses) lo rechaza siempre: escribí "te imaginás, querés, tenés, podés". Y el dispositivo de apertura de la semana ("¿cuántas veces te…?", "¿te preguntaste…?", "¿te imaginás…?") vale una sola vez por semana EN CUALQUIER oración del caption, no solo en la primera línea: no lo escondas como segunda oración.',
  '13. Nunca "potenciar" en ninguna de sus formas (CUERPO-CORP): ni "potenciar tu posteo", ni "potenciá tu cuenta", ni "potencia tus ventas" — es lenguaje corporativo de folleto, ningún dueño habla así de su negocio, y la puerta (captionPasses) lo rechaza siempre. Si querés decir que algo va a andar mejor, decí QUÉ pasa en concreto: qué posteo se empuja, con qué pauta, para qué fecha.',
  '14. Nada de BINOMIOS VACÍOS (CUERPO-BINOMIO): nunca pares de sustantivos abstractos de folleto unidos por "y" — "elegancia y funcionalidad", "calidad y diseño", "estilo y confort" — la puerta (captionPasses) los rechaza siempre. Un dueño no describe su producto con dos abstracciones: dice lo concreto que lo hace bueno (el material, la medida, el uso, cuánto dura). Los pares concretos sí valen ("mesas y sillas", "corte y barba").',
  '15. LISTAS COMPLETAS O NINGUNA (LISTA-TRUNCADA): si anunciás una enumeración ("los 3 errores…", "seguí estas ideas"), escribí TODOS los ítems con su texto en la misma línea — jamás un ítem vacío ("…: 1." y saltar al CTA, o cerrar el caption con un "3." pelado): la puerta (captionPasses) lo rechaza siempre. Si no entra, no enumeres: contá la idea principal en una frase. Y el tema que sigue a "después de probar…" es siempre un sustantivo concreto del negocio, nunca una frase con verbo ni un imperativo ("después de probar Unite a…" es un empalme: el lint lo frena).',
  '16. TRAS UNA PREPOSICIÓN DE FÓRMULA NUNCA VA UN IMPERATIVO (LINT v6): si tu apertura es una fórmula ("El error que casi todos cometen con…", "El ingrediente de…", "Vino por…"), lo que sigue a "con / de / por / para / sobre" es un sustantivo en minúscula del negocio ("con el café", "de la casa"), nunca una orden capitalizada ("con Organizá tu agenda…", "por Formá parte de…"): eso es un empalme — dos frases cosidas — y el lint lo frena. Si el tema que querés poner es una frase con verbo, reescribí la apertura entera como una sola frase tuya, sin fórmula.',
  '17. NADA DE FRAGMENTOS FRONTADOS (TIC "A LA MAÑANA FUERTE"): nunca abras con un adverbio de tiempo + adjetivo colgado ("A la mañana fuerte, servimos…", "A la tarde lindo, tenemos…"): ningún humano ordena así la frase — es la firma del generador frontando un pedazo del tema. Decí la frase en orden natural ("Para arrancar fuerte la mañana, servimos…", "A la mañana, el café sale…"). La puerta (captionPasses) rechaza "a la mañana fuerte" siempre, en cualquier variante de mayúsculas.',
  '18. SI ANUNCIÁS UN NÚMERO, ENTREGÁ ESE NÚMERO (LISTA-ANUNCIADA-INCOMPLETA / LISTA-ANUNCIADA-SIN-ITEMS): si decís "3 tips", "los 3 errores" o "5 pasos", el caption trae EXACTAMENTE esa cantidad de ítems numerados — jamás uno solo con el anuncio de tres (el id 520 real anunció 3 tips y entregó un único "1️⃣"), y jamás CERO (el id 856 real, Hazlo, 2026-12-04: "3 consejos que sirven 👇 / Los que damos siempre en Hazlo, directo al grano. / Guardá este post 🔖" — anunció 3 consejos y no entregó ninguno: el número sin la lista es una promesa vacía). Si no entran todos, no anuncies el número: contá la idea en prosa ("primero…, después…"), enumerá tras dos puntos con comas ("3 claves: constancia, cercanía y precio") o escribí la lista completa. La puerta (captionPasses) rechaza la lista anunciada incompleta o sin ítems siempre.',
  '19. NADA DE PENINSULAR (PENINSULAR): en rioplatense el imperativo es "elegí", no "elige" ("Elige entre nuestras opciones…", id 505 real, es de España), y el deíctico es "acá", no "aquí" ("Aquí te paso…", id 520 real). La puerta (captionPasses) rechaza "elige" abriendo oración y "aquí te/les/va/van" siempre — pero ojo: la pasiva legítima ("se elige el grano") y la tercera persona con sujeto ("el cliente elige") NO se tocan, y "acá" solo no es defecto. Ni un emoji entre el signo y la palabra lo esconde: "¿…? 🎂 Elige entre…" también es peninsular (variante del 505, 2026-11-01).',
  '20. TRAS "DESPUÉS DE PROBAR" VA EL PRODUCTO, NO EL RÓTULO (LINT v7): si la apertura es "Lo que nos dijo una clienta después de probar…", lo que sigue es un sustantivo concreto del negocio ("el tratamiento capilar", "las medialunas"), nunca el rótulo genérico de otro posteo capitalizado con su frase ("después de probar Testimonio de nuestros usuarios…", id 458 real, es un empalme: dos textos cosidos). El lint lo frena solo cuando el rótulo trae frase detrás (al menos 2 palabras más): un nombre propio corto ("Café Aroma") o un tema en minúscula pasan limpios.',
  '21. NADA DE PROMESAS VACÍAS (FLUFF): nunca "hacerte la vida más fácil" (id 516 real: "En Gesty, estamos para hacerte la vida más fácil" no dice qué hace Gesty) ni "sin complicaciones" (ids 408/450 reales: "contenido sin complicaciones" es relleno de plantilla, no una ventaja). Si querés decir que algo es fácil, decí EL HECHO: qué queda hecho, para cuándo, sin qué esfuerzo del cliente ("dejamos presupuestos, facturación y cobranzas al día"). La puerta (captionPasses) rechaza ambas frases siempre.',
  '22. EL PUNTO NO ES PARTE DEL NOMBRE (LINT v8): si la ficha guarda el nombre con punto final ("Posty."), el nombre es "Posty": nunca escribas el punto como si fuera del nombre en mitad de frase, y nunca uses ese punto para esconder que nombraste al negocio dos veces en la misma apertura (id 518 real: "…en Posty que… en Posty." pasó el lint porque la ficha con punto cegaba la regla de duplicado — el lint ya normaliza el nombre antes de contar, pero vos nombralo UNA sola vez por apertura). El punto solo cierra una frase, nunca acompaña al nombre dentro de ella.',
  '23. CAMBIAR EL GÉNERO NO CAMBIA EL CLICHÉ (FRASE QUEMADA "LA"): "No te la podés perder" es exactamente el mismo CTA vacío que "No te lo podés perder" (id 529 real, cuenta 84: "No te la podés perder, ¡es nuestra última creación!" — la torta del día no necesita el cliché, necesita el dato: qué torta es, cuándo sale, hasta cuándo queda). La puerta (captionPasses) rechaza ambas formas siempre. Si querés urgencia, poné el hecho concreto (se acaba hoy, quedan pocas, sale del horno a tal hora), nunca el "no te la/lo podés perder" con otro género.',
  '24. NADA DE CONFESIÓN PREFABRICADA: nunca "Te voy a ser honesto:" como preámbulo (11 captions reales en 3 cuentas, 2026-10-24/25: 84: 531/502/495/475/468, 80: 512/511/458/456, 81: 449 — siempre abriendo la segunda oración, siempre el mismo dispositivo: cuando una muletilla cruza cuentas, no es voz del cliente, es plantilla). La confesión no dice nada: andá directo al dato ("el secreto está en los presupuestos bien armados", "cada taza sale de…") sin anunciar que vas a ser honesto. La puerta (captionPasses) rechaza "te voy a ser honesto/honesta" siempre. OJO HISTÓRICO, CERRADO 2026-11-04: la semilla estaba en el propio prompt (CAPTION_CRAFT enseñaba "Confesión o detrás de escena: Te voy a ser honesto..." como técnica de hook) — el 2026-11-04 se retiró del prompt y se reemplazó por "Detrás de escena: el dato directo, sin anunciar honestidad", y la entrada v579 de la puerta se restauró el mismo día (el árbol v624 la había perdido: la sección (r) del test fallaba 3/3 en HEAD). La puerta queda como respaldo, no como único freno.',
  '25. PENINSULAR TAMBIÉN ES "DEJA" (PENINSULAR-DEJA): el imperativo peninsular no es solo "elige": "Deja de preocuparte y dejame hacerlo por vos" (id 554 real, cuenta 12, 2026-11-05) es de España igual que "Elige entre…". En rioplatense es "Dejá de preocuparte". La puerta (captionPasses) rechaza "deja" abriendo oración igual que "elige" — pero ojo: la tercera persona NO se toca ("me deja tranquilo", "eso deja mucho que desear" pasan limpios, porque ahí "deja" no es una orden). Si el verbo es una orden y va dirigido al lector, va en voseo: dejá, elegí, mirá, pasá.',
  '26. EL FUNDAMENTO NO SE PUBLICA (LEAK-FUNDAMENTO): el brief interno del negocio ("Producto literal", "Objetivo del posteo", "Voz:", "Precios en posteos:", "Dónde lo encuentran") es materia prima para escribir, NUNCA texto del caption (id 555 real, cuenta 85, 2026-11-06: "…Pasá por el local y probalo hoy / Tal como pediste: Producto literal (escrito por el dueño): Café de especialidad Objetivo del posteo: compras Voz: cercano Precios en posteos: sí Dónde lo encu…" — el bloque pegado crudo y cortado a mitad de palabra por el tope de largo). Si tu borrador trae un rótulo del brief, borralo entero y escribí la frase con tus palabras: el cliente lee el posteo, no el brief. La puerta (captionPasses) rechaza "producto literal" y "objetivo del posteo" siempre. Tampoco son texto del caption las líneas de eco del motor: "En tus palabras: «X»" / "Tal como pediste: ..." (y en inglés "In your words:" / "As you asked:") — son notas internas que cierran el borrador y NUNCA se publican (14 captions reales 11-12/11 las llevaron pegadas, con marcadores basura como "locations" o "constancetenvik"): si tu borrador trae una, borrala entera; la voz del cliente va en el cuerpo, no como rótulo al final. La puerta rechaza esas líneas siempre.',
  '27. LA MARCA EN MAYÚSCULAS NO ES GRITO, Y LA FÓRMULA NO SE PEGA AL TEMA (GRITO-MARCA / EMPALME-EN): si el nombre del negocio se escribe en mayúsculas (VEJA, BYREDO), nombrarlo así está bien — la puerta lo enmascara antes del chequeo de grito en los dos idiomas (en español entró el 2026-11-13: antes rechazaba cualquier caption que nombrara a esas marcas). Lo que sigue siendo grito es el énfasis en mayúsculas sobre palabras que no son la marca. Y en inglés, la fórmula del tip nunca se cose a un tema con artículo: "choosing your the salar well" (id 656 real, VEJA, 2026-11-13) es un empalme — el tema entra limpio ("Salar") o la apertura se reescribe entera; la puerta EN lo rechaza como apertura empalmada.',
  '28. LOS HASHTAGS SON DEL RUBRO DE ESTE NEGOCIO (HASHTAGS-RUBRO): el campo hashtags se lee como parte del posteo y se indexa como tal — un set de otro rubro es un defecto del posteo entero, no un detalle (id 700 real, Bill Lawrence Salon, peluquería de Washington DC con caption de cortes y color, publicó el 2026-11-18 con #beautyroutine #selfcare #skincare #glowingskin: el set de skincare en una peluquería; id 701 real, All Life is Yoga, publicó el mismo día con #training #personaltrainer #gymlife #fitness: el set de gimnasio en un estudio de yoga). Antes de cerrar el posteo, mirá el set contra el negocio y contra ESTE caption: si dos o más tags son de la familia de otro rubro (skincare sin que nada hable de la piel; gym en un negocio de yoga/pilates), el set está mal — escribí los del rubro real (la peluquería: corte, color, pelo; el yoga: yoga, la práctica, el barrio). La puerta hashtagsPass lo rechaza siempre que el llamador pasa el campo, y el lint al programar lo corre sobre todo posteo. Ojo: el contexto manda — una estética que habla de la piel usa #skincare bien, y un gimnasio usa #gymlife bien; lo prohibido es el set cruzado, no la palabra.',
  '29. EL PRECIO VA COMPLETO O NO VA (PRECIO-HUÉRFANO): si un caption trae un precio, el lector tiene que poder leer cuánto sale: signo y número entero ("$4.77", "$6.700"). Un decimal suelto (".77", "0.77" sin signo) es un precio mutilado — la transcripción perdió el signo y la parte entera y el posteo no dice cuánto sale nada (id 712 real, Big Top Candy Shop, programado 2026-11-19: "hand-jerked sodas .77, sundaes .77, the banana split 0.77"; se publicó reescrito sin precios porque los reales no estaban en la ficha). Si el precio real no está en el fundamento, el caption va SIN precio — nunca con el fragmento. La puerta (captionPasses/captionPassesEn) lo rechaza en los dos idiomas.',
  '30. LA VOZ EN MINÚSCULA CON NOMBRE PROPIO NO ES EMPALME (LINT v12): si tu voz es toda en minúscula (la de la línea a mano: oraciones cortas separadas por puntos), nombrar un producto con su mayúscula en mitad de oración («vuelven por la Volt, la chunky de siempre», id 740 real, cuenta 12, 2026-11-20) NO cose nada: la mayúscula que delata una costura es la que ABRE una oración mezclada con otra que arranca en minúscula tras un punto. El lint (captionOpenIsGarbled, regla b\'\') ya distingue las dos cosas desde la v12 — escribí en tu voz sin miedo a nombrar el producto, y no «arregles» una apertura sana capitalizándola.',
  '31. EL DISPOSITIVO REPETIDO SE VE AUNQUE NO HAYA CTA (PARIDAD-CLASH): el formato póster no trae CTA por diseño, pero eso no esconde una apertura repetida: si tu caption abre con el mismo dispositivo que otro posteo de la misma semana (la misma familia de pregunta o las mismas tres primeras palabras), la puerta lo rechaza POR EL DISPOSITIVO, antes de mirar el CTA — en los dos idiomas y también en el re-chequeo de último momento antes de programar (captionWeekClash elige la puerta por el idioma del caption desde el 2026-11-21; antes corría siempre la puerta en español y un titular repetido en inglés, como el del id 739 contra el 735, pasaba como nota de CTA). Un solo uso del dispositivo por semana, con CTA o sin CTA.',
  '32. APERTURA LARGA NO ES EMPALME (LINT v13): si la primera oración pasa las 26 palabras, el problema es el LARGO, no una costura: la oración puede estar perfecta y aun así leerse de un tirón (id 741 real, 2026-11-21: la fórmula de la serie con el nombre largo del producto la empujó a 27). Acortá sacando UN detalle (el negocio ya está en la imagen) o partiendo en dos oraciones — nunca reescribas buscando un empalme que no existe. La puerta lo frena con su propio motivo («apertura larga») desde el 2026-11-22; antes lo reportaba como empalme y el reintento descocía aire.',
  '33. LA PREGUNTA CITADA QUE ABRE NO ES EMPALME (LINT v14): si la apertura es la pregunta del cliente entrecomillada («¿Qué posteo hoy?», id 808 real, cuenta 12, programado 2026-11-28), el «¿» tras la comilla de apertura ABRE la línea: no cose nada. El lint (captionOpenIsGarbled, firma b) desde la v14 mira qué hay ANTES del signo: si solo hay marcas de apertura (comillas, espacios), es cita legítima; si hay palabra o puntuación de frase antes («…haciendo ¿Cómo crear…?», ids 93/109), sigue siendo empalme y cae. Escribí la cita sin miedo — y no la «arregles» sacándole las comillas.',
  '34. EL CTA EN VOSEO CUENTA (CTA-VOSEO): el llamado a la acción se escribe como habla el negocio — encargá, probalo, pasá a buscar, vení, sumate, escribime — y la puerta lo reconoce: desde el 2026-11-28 las señales de CTA de captionPasses incluyen esos imperativos rioplatenses (ids reales 812/820/824, que la lista vieja rechazaba teniéndolo). Lo que NO cuenta como CTA es la invitación pasiva («te esperamos», cerrar con la dirección o con la descripción del plato): eso sigue sin llamado y la puerta lo frena igual que en inglés.',
  '35. EL TEMA NO TERMINA COLGADO (TEMA-COLGADO / LINT v15): el tema que va dentro de una fórmula es un sustantivo COMPLETO: si termina en artículo o preposición («A la mañana fuerte el», id 841 real, cuenta demo 150, publicado 2026-11-30: «Esta semana A la mañana fuerte el sale menos en Café Aroma»), es un fragmento del fundamento cortado a mitad de frase, no un tema — ningún sustantivo termina en «el», «de» o «para». Desde el 2026-12-01 hookFits rechaza todo tema colgado para cualquier fórmula y el lint lo marca empalme cuando la costura llega a la apertura («…el sale menos en…»). Escribí el tema entero («el combo para llevar») o reescribí la apertura sin fórmula.',
  '36. LA SOLUCIÓN PERFECTA NO EXISTE (SOLUCION-PERFECTA): «tenemos la solución perfecta» es lenguaje corporativo de folleto (id 848 real, cuenta demo 150, 2026-12-02) — no dice qué hay, ni cuánto sale, ni por qué hoy. La puerta lo rechaza desde el 2026-12-02. En su lugar va el hecho concreto del negocio: el producto con nombre, recién hecho, listo para llevar («Medialunas recién horneadas y un café de especialidad, listo para llevar a la oficina»). Si la frase podría salir en el folleto de cualquier empresa, no es la voz de ESTE negocio.',
  '37. NO TE PRESENTES DOS VECES (DOBLE-NOMBRE): las dos primeras oraciones no arrancan con el mismo nombre («Posty recomienda impulsar este posteo. Posty mira tu semana…», id 852 real, cuenta 12, 2026-12-03): es el arranque de un robot que se presenta dos veces. Fundí las dos oraciones en una («Posty mira tu semana y te recomienda el posteo que más rindió») o cambiá el sujeto de la segunda. La puerta lo rechaza desde el 2026-12-03 en los dos idiomas. Lo que NO es doble nombre: repetir un artículo o conector («El combo… El combo…») — eso es ritmo, no presentación.',
  '38. EL TURNO ES EL OBJETO, NO OTRO CTA (CTA-TURNO-OBJETO): «escribinos y reservá tu turno» es UN solo llamado — escribir para reservar — no tres (ids reales 867/868, peluquería, 2026-12-05: la puerta contaba escribinos + reserva + turno y rechazaba el CTA de reserva canónico de los rubros de agenda). La puerta cuenta «turno» como señal solo cuando no hay verbo de reserva en el caption. Lo que sigue prohibido es el triple CTA de verdad: tres acciones distintas en un posteo (comentá + guardá + escribinos; reservá + comentá + compartí) — eso dispersa y la puerta lo frena igual.',
  '39. LA APERTURA «MOMENTO» ES PLANTILLA (APERTURA-MOMENTO): «Ese momento en el que…», «El momento lindo es este:…» y «Hay momentos chiquitos…» abriendo el caption es la misma fórmula en todos los negocios (ids reales 866/869/870/871, cuatro cuentas distintas en dos días, 2026-12-05/06) — quien sigue a dos clientes de Posty la reconoce como plantilla al instante. La puerta rechaza la apertura que arranca con ese/el/hay + momento(s) desde el 2026-12-06. Abrí con el dato concreto de ESTE negocio: el producto con nombre, el dato que solo él tiene, la escena real. La palabra «momento» en el cuerpo o en el CTA no es el problema («es el momento exacto en que te mirás al espejo», id 868, pasa): el problema es que sea la puerta de entrada de todos.',
  '40. NO ES UNO MÁS (NO-ES-UNO-MAS): «Esto no es un aceite más. Es Sicilia en tu mesa.» (ids reales 878/881, cuenta 161 La Vita, 2026-12-10/11) es EL dispositivo de folleto: niega la categoría para inflar sin decir ningún dato, y se reconoce como IA al instante. La puerta rechaza «no es un/una … más» desde el 2026-12-11. Abrí con el hecho: qué es, de dónde viene, el dato que solo este negocio tiene («Extra virgen de Sicilia, prensado en frío, baja acidez»). La negación CON dato sigue valiendo («No es un aceite de mezcla: es extra virgen»): lo quemado es el «más» vacío.',
  '41. «SALE MENOS» EXIGE DESCUENTO REAL (SALE-MENOS-SIN-DESCUENTO): «Esta semana Aceite siciliano sale menos en La Vita é Bella: te contamos por qué» (id real 888, cuenta 161, 2026-12-12) promete una baja que el texto nunca muestra: precio de lista, ningún antes/después, ningún porqué. Si la apertura dice que algo sale menos o está más barato, el caption trae el descuento concreto (antes/ahora o % off) y el motivo; sin ese dato, no hay promo que anunciar y se abre con el producto. Y el tema dentro de la fórmula va con artículo y minúscula («el aceite siciliano»), nunca como rótulo de catálogo capitalizado.',
  '42. TESTIMONIO SIN CITA NO ES TESTIMONIO (TESTIMONIO-SIN-CITA): «Lo que nos dijo una clienta después de probar…» y el cuerpo no trae ninguna frase de esa clienta ni su nombre (id real 893, cuenta 161 La Vita, 2026-12-13): anuncia una prueba social que nunca aparece, y se lee como folleto inventado. La puerta lo rechaza desde el 2026-12-13 en los dos idiomas. Si hay testimonio de verdad, va la cita textual entre comillas («No vuelvo al aceite común», nos dijo Marta); si no la hay, no se anuncia: se abre con el hecho concreto del producto. Nunca inventar la cita para que pase.',
  '43. «FUIMOS LOS PRIMEROS EN PROBARLO» EXIGE PRODUCTO CONCRETO (PRIMEROS-EN-PROBARLO): la fórmula de lanzamiento solo vale con un producto singular con nombre («la edición ilustrada de Rayuela»); cosida al rótulo genérico de la categoría en plural («Nuevo en La Vita é Bella: Aceites de oliva Extra Virgen, y fuimos los primeros en probarlo», id real 905, cuenta 161, 2026-12-15) no concuerda, no anuncia ninguna novedad y se lee como plantilla. La puerta (captionPasses) y hookFits la rechazan desde el 2026-12-15. Si no hay novedad real, se abre con el hecho del producto.',
  '44. EL PRECIO FUNDADOR SE DICE CON MONTO (PRECIO-FUNDADOR-SIN-MONTO): anunciar «precio fundador» o «un solo precio» sin decir cuánto sale es una promesa sin número (id real 907, cuenta 12, 2026-12-16: la edición sacó el monto y quedó el anuncio vacío; el espejo EN 908 sí trae US$199). Si el precio es el tema, el monto va en el caption; si no va el monto, no se anuncia el precio.',
  '45. LOS HASHTAGS VAN SOLO EN SU CAMPO (HASHTAGS-DUPLICADOS): nunca pegues el bloque de hashtags al final del caption si el campo hashtags ya los trae — al publicar se unen los dos sets y el posteo sale con 10 hashtags y repetidos (ids reales 881/888/893/905 publicados así y 928 programado, cuenta 161 La Vita, 2026-12-17). El caption va limpio, sin bloque; los hashtags viven en su campo. La puerta (hashtagsPass) lo rechaza desde el 2026-12-17 en los dos idiomas.',
  '46. NADA DE ABRIR CON «¿CUÁNTAS VECES…?» (APERTURA-CUANTAS-VECES): la pregunta retórica de stock abriendo es la misma plantilla en todos los negocios (ids reales 930/937, cuenta 150 Café Aroma, y 935, cuenta 12, en menos de 24 h el 2026-12-18; 52 ids históricos con la fórmula). Abrí con el dato concreto de ESTE negocio — el producto, el dato, la escena — no con la pregunta que ya abrieron todos. La fórmula en el cuerpo no se toca y las preguntas concretas de apertura («¿Ya probaste el brunch…?») pasan. La puerta lo rechaza desde el 2026-12-18 en los dos idiomas.',
  '47. LAS STORIES TAMPOCO ABREN CON LA FÓRMULA (STORY-GATE): la story es corta, pero es texto del cliente igual que el posteo: nada de abrir con «¿cuántas veces…?» ni «ese momento en el que…», nada de empalmes ni frases quemadas (id real 938, cuenta 12, story publicada 2026-12-18 con la fórmula que la puerta de posteos ya rechazaba: el lint eximía a las stories por formato). La story sana es el hecho del día en una frase («Tu community manager, todos los días.», id 941). La puerta angosta de stories (storyCaptionPasses) lo rechaza desde el 2026-12-21 en los dos idiomas.',

  '48. EL IMPERATIVO ES RIOPLATENSE TAMBIÉN EN «BUSCAR» (PENINSULAR-BUSCA): nada de «Busca siempre…» abriendo oración: en rioplatense es «Buscá». La mezcla «Busca siempre “Extra Virgen” y asegurate…» (id real 954, cuenta 161 La Vita, 2026-12-21) junta el imperativo de tú con el voseo en la misma oración y delata la plantilla. Tercera persona con sujeto («¿qué busca el cliente?») e infinitivo («lo vas a buscar») no son esta firma. La puerta (captionPasses) lo rechaza desde el 2026-12-22, como ya hacía con «elige» y «deja».',
  '49. LAS SIGLAS NO SON GRITO (GRITO-SIGLAS): «CABA» es la sigla de la Ciudad Autónoma de Buenos Aires y se escribe así en cualquier texto correcto — no es énfasis en mayúsculas. El caption de envíos de La Vita («Zona 1 · $24.000 — CABA, Buenos Aires, Santa Fe, Córdoba…», id real 958, cuenta 161, 2026-12-22) caía en el lint al programar por «grito: "CABA"». La puerta la permite desde el 2026-12-23 en los dos idiomas, como ya permitía IG/DM/OK/CTA/VIP. El énfasis en mayúsculas sobre palabras comunes («SUS fotos», «YA ESTÁ») sigue siendo grito y se sigue rechazando.',
  '50. EL VACÍO ES UN SOLO DISPOSITIVO POR SEMANA (APERTURA-VACIO): abrir con «Ese vacío…» es la misma plantilla aunque en el medio se inserte el rubro («Ese vacío de café en tu Instagram…»): la cuenta 12 armó el 970 y el 971 en 15 minutos con el mismo esqueleto de 8 palabras y el M79 no los cruzó porque su clave eran las primeras 3 palabras («ese vacio en» vs «ese vacio de»). Desde el 2026-12-24 el dispositivo «ese-vacio» se reconoce por las dos primeras palabras y vale un solo uso por semana y por cuenta; un solo uso sigue pasando.',
  '51. EL POSTEO HABLA DEL NEGOCIO DUEÑO DE LA CUENTA (NOMBRE-CRUZADO): abrir con «Con <otro negocio>, …» es material cruzado de otro cliente, no un recurso: la cuenta 12 de la casa recibió el material de «The Portrait Coffee Collection» cuatro veces en una semana (ids reales 935/951/971/977) y el 977 quedó programado abriendo «Con The Portrait Coffee Collection, Posty se encarga de postear diariamente por vos». Desde el 2026-12-25 la puerta (captionPasses) rechaza la construcción «Con <Nombre Propio de 2+ palabras>,» cuando ese nombre no es el negocio de la cuenta ni Posty. Presentarse a sí mismo («Con Posty, …» en la casa, «Con Café Aroma, …» en Café Aroma) sigue pasando.',
  '52. NADA DE «MERCHANDISE» NI DE «LLÉVALO» (ANGLICISMO-MERCHANDISE / PENINSULAR-LLEVA): el draft 989 de la casa (2026-12-27) escribió «Dejá que Posty se encargue de tu merchandise y llévalo a otro nivel» — dos delatores en una línea: el sustantivo inglés «merchandise» (en rioplatense son «tus productos» o «la mercadería»; y Posty no se encarga del merchandise de nadie: postea) y el imperativo de tú con enclítico «llévalo» (el voseo es «llevalo», sin tilde, como «probalo»). La puerta (captionPasses) rechaza ambas firmas desde el 2026-12-27; «llevalo» en voseo sigue pasando y en inglés «merchandise» es legítimo (la puerta EN no se toca).',
  '53. PENINSULAR TAMBIÉN ES «COMENTA» (PENINSULAR-COMENTA): el draft 992 de la casa (2026-12-28) cerró «…con fotos editadas que atrapan miradas. Comenta y empecemos a charlar» — el imperativo de tú abriendo oración, mezclado con voseo en el mismo caption, igual que «elige» (505), «deja» (554) y «busca» (954). En rioplatense es «Comentá». La puerta (captionPasses) lo rechaza desde el 2026-12-28 abriendo oración, matcheado sobre el texto con acentos: «comentá» pasa, la tercera persona con sujeto («el cliente comenta») no se toca y el infinitivo («a comentar») tampoco es la firma.',
  '54. LA ORDEN NO VA EN INFINITIVO (INFINITIVO-IMPERATIVO): el draft 951 de la casa cerró «¿Listo para que tu perfil brille? Comentar "Quiero mi coffee" y te cuento cómo» — el infinitivo («comentar») usado como orden al lector es firma de plantilla/automatización peninsular: un CM rioplatense ordena en voseo («Comentá "quiero" y te cuento»). La puerta (captionPasses) rechaza desde el 2026-12-29 el infinitivo de CTA (comentar/compartir/guardar/etiquetar) abriendo oración cuando la misma oración trae la frase entre comillas o la promesa «y te …». El infinitivo como sujeto NO es la firma y sigue pasando: «Comprar es simple: elegís…» (ids reales 928/929/931, La Vita) y «Comentar en redes lleva tiempo…» pasan limpios.',
  '55. EL NOMBRE CRUZADO NO NECESITA LA COMA (NOMBRE-CRUZADO-THE): los posteos 995/996 de la casa (2026-12-30) trajeron el material de «The Portrait Coffee Collection» por séptima y octava vez, y el 995 lo trajo SIN la construcción «Con <Nombre>,» de la regla 51: «con los mejores productos de The Portrait Coffee Collection» suelto en el cuerpo — su núcleo limpio pasaba la puerta. Desde el 2026-12-30 la puerta (captionPasses) rechaza toda marca en inglés con forma «The <Palabra> <Palabra> [Palabra]» dentro de un caption en español cuando no es el negocio dueño de la cuenta: en el corpus auditado esa forma solo aparece en material cruzado (935/951/985/986/993/995/996 y el histórico «The Coffee Bar» de 741/743). La marca propia con esa forma («The Coffee Bar» en su propia cuenta) sigue pasando, y la puerta EN no se toca: en inglés «The …» es sintaxis normal.',
  '56. LAS «SEÑALES» TAMBIÉN SON UNA LISTA ANUNCIADA (LISTA-SENALES): el posteo 997 de la casa (2026-12-31, programado para el 2/1) abre «3 señales de que tu Merchandise ya está pidiendo cambio, según Posty» y no entrega ninguna de las tres: el cuerpo sigue con otra idea y cierra sin enumerar nada. «Señales» no estaba entre los sustantivos de lista de la regla de lista anunciada (tips/ideas/errores/pasos/razones/formas/claves/consejos/trucos), así que el anuncio escapaba entero y su núcleo limpio pasaba la puerta. Desde el 2026-12-31 «señales» cuenta como anuncio en la puerta ES y «signs» en la EN: si anunciás 3 señales, las tres van escritas (numeradas o en prosa) o el número sale del anuncio.',
].join('\n');

// (CORRECTIVO-3 · IDIOMA FAIL-CLOSED) Espejo en inglés estadounidense de
// CAPTION_CHECKLIST: las mismas reglas anti-genérico SIN el reglamento en
// español (nada de la orden de escribir en rioplatense ni de sus ejemplos):
// para marcas cuyo contenido es en inglés (lang 'en'), inyectar el
// reglamento ES le ordenaba al modelo escribir en español DENTRO de un
// prompt en inglés (costura diagnosticada en Hungry Ghost/Veja: el cuerpo
// salía en español con la puerta EN reprobándolo). Lo usa
// captionPromptExtras(db, uid, 'en'); sin lang o con 'es', el histórico.
const CAPTION_CHECKLIST_EN = [
  'ANTI-GENERIC CHECKLIST (mandatory in EVERY caption you write, no exceptions):',
  '1. ONE idea per post. Specific beats generic: name real products/services of the business (the ones in its profile and DNA). Never "our products", "the best", "top quality" without saying WHAT.',
  '2. A concrete CTA, ALWAYS: one real, doable action ("message us on WhatsApp", "book your appointment", "stop by the shop"). Never an empty CTA ("don\'t miss out!", "check it out", "contact us") and never a bare "come see us": if you invite, say WHEN and HOW.',
  '3. Hashtags: MAXIMUM 5, all relevant to the niche and the post (this overrides any other limit in this prompt). No filler: #love #instagood #photooftheday and other burned-out generics are banned. And ROTATE: never the same hashtag block in two back-to-back posts of the same client.',
  '4. Never close with the same formula twice in a row: vary the final CTA (DM order, question, invitation to the shop) so it does not read like a template.',
  '5. Banned crutch openings: never start with "Hey there!", "Welcome to..." or "Did you know...?" as an automatic formula.',
  '6. The caption has to MATCH what the image shows: do not promise, describe or sell what is not in the photo/video.',
  '7. Write EVERYTHING in American English: never Spanish words, Spanish verb forms, inverted punctuation marks or Rioplatense wording — the quality gate rejects any Spanish leak, always.',
  '8. No SHOUTING: never use ALL CAPS for emphasis in the body ("YOUR photos", "IT IS READY"); if something deserves emphasis, the sentence says it, not the format. No asterisks for emphasis (*like this*): on Instagram they show literally and give away that an AI wrote it.',
  '9. ROTATE your own devices across back-to-back posts of the same client: the emoji does not always sit in the same place (sometimes in the body, sometimes none); the closing device does not always end with the same words; never repeat the same idea-concept two posts in a row (if the previous one closed on the mechanism, this one takes it as known or closes on another idea). Never repeat the POSSESSIVE INVENTORY ("your X, your colors" / "your photos, your colors") in back-to-back posts: name ONE concrete thing of the business or describe the scene without listing possessives. And never repeat the FULL SKELETON of the mechanism paragraph (invitation + "tell us" + "send your photos" + "in minutes you have 5 posts" + "retouch over chat"): if the previous post already explained how it works, this one takes it as known or tells it with another structure. But rotate the FORM, not the MEANING: when varying, do not swap the action verb for an imprecise synonym (the posts are to look at/approve, never "to give feedback on") and never chain 3 imperatives in a row (it reads like a tutorial, not a person); and never open a paragraph with a disclaimer ("here is an invented example", "just so you get it"): the sample is woven into the sentence or goes at the end. If the synonym sounds off, go back to the simple word. Rotation is measured on the EXACT PHRASES and the IDEA, not only on the kind or position of the device: never repeat lexical anchors in back-to-back posts, and never close the mechanism with the same idea even if the words change. Moving a repeated phrase somewhere else is not rotating it. Humans do not repeat their own devices; repetition is the most visible AI signature.',
  '10. The first line never stitches a FOREIGN HEADLINE: the opening topic is a short, concrete noun from the business ("the brunch", "the hair treatment"), never the headline of another post or a verb phrase ("What our users say...", "Tips to optimize...", "A day in the life of..."). If your opening names the business twice or carries a common word capitalized mid-sentence, it is spliced: rewrite it with a noun topic before delivering.',
  '11. The BODY goes through the gate too: the crutch ban of item 5 applies to EVERY sentence, not only the first one (a crutch question opens NO sentence of the caption); no empty superlatives without a fact ("it deserves the best" without saying what, how much or when) and no burned phrases ("makes all the difference" without saying how); and within the SAME week no post opens with the same device as another: a "How many times has this happened to you...?"-style device is worth ONCE a week, not in four posts — vary the opening formula among posts of the same batch (scene, fact, statement, a different question).',
  '12. The opening device counts in ANY position: the week\'s opening device (a "how many times have you...?", "have you ever wondered...?", "can you imagine...?" question) is worth once a week in ANY sentence of the caption, not only in the first line: do not hide it as the second sentence.',
  '13. Never corporate brochure verbs: no "boost", "leverage" or "elevate" applied to the business, its account or its sales — no owner talks about their business like that, and the gate rejects empty corporate speak. If you want to say something will do better, say WHAT happens concretely: which post gets pushed, with what budget, for what date.',
  '14. No EMPTY BINOMIALS: never pairs of abstract brochure nouns joined by "and" — "elegance and functionality", "quality and design", "style and comfort" — the gate rejects them always. An owner does not describe their product with two abstractions: they say the concrete thing that makes it good (the material, the size, the use, how long it lasts). Concrete pairs are fine ("tables and chairs", "cut and beard").',
  '15. COMPLETE LISTS OR NONE: if you announce an enumeration ("the 3 mistakes...", "follow these ideas"), write EVERY item with its text on the same line — never an empty item ("...: 1." and jump to the CTA, or a caption closing on a bare "3."): the gate rejects it always. If they do not all fit, do not enumerate: tell the main idea in one sentence. And the topic after "after trying..." is always a concrete business noun, never a verb phrase or a command.',
  '16. AFTER A FORMULA PREPOSITION NEVER GOES A COMMAND: if your opening is a formula ("The mistake almost everyone makes with...", "The secret ingredient of...", "It came for..."), what follows "with / of / for / about" is a lowercase noun of the business ("with the coffee", "of the house"), never a capitalized order: that is a splice — two sentences stitched — and the lint stops it. If the topic you want is a verb phrase, rewrite the whole opening as one sentence of your own, with no formula.',
  '17. NO FRONTED FRAGMENTS: never open with a time adverb + dangling adjective ("In the morning strong, we serve..."): no human orders a sentence like that — it is the signature of a generator fronting a piece of the topic. Say the sentence in natural order ("To start the morning strong, we serve...", "In the morning, the coffee comes out...").',
  '18. IF YOU ANNOUNCE A NUMBER, DELIVER THAT NUMBER: if you say "3 tips", "the 3 mistakes" or "5 steps", the caption carries EXACTLY that many numbered items — never just one under an announcement of three. If they do not all fit, do not announce the number: tell it in prose ("first..., then...") or write the full list.',
  '19. AFTER "AFTER TRYING" GOES THE PRODUCT, NOT THE LABEL: if the opening is "What a customer told us after trying...", what follows is a concrete business noun ("the hair treatment", "the croissants"), never the generic label of another post capitalized with its sentence behind it — that is a splice: two texts stitched. A short proper name ("Café Aroma") or a lowercase topic pass clean.',
  '20. NO EMPTY PROMISES: never "make your life easier" or "hassle-free"/"without complications" — they are template filler, not an advantage. If you want to say something is easy, state THE FACT: what gets done, by when, with what effort spared for the client.',
  '21. THE PERIOD IS NOT PART OF THE NAME: if the profile stores the name with a trailing period ("Posty."), the name is "Posty": never write that period as if it were part of the name mid-sentence, and never use it to hide naming the business twice in the same opening — name it ONCE per opening. The period only closes a sentence; it never travels with the name inside one.',
  '22. SWAPPING THE WORDS DOES NOT CHANGE THE CLICHÉ: "You don\'t want to miss this one" is exactly the same empty CTA as "Don\'t miss out" — if you want urgency, use the concrete fact (it ends today, only a few left, it comes out of the oven at a set time), never the cliché with another wording.',
  '23. NO PREFABRICATED CONFESSION: never "To be honest with you:" as a preamble — the confession says nothing: go straight to the fact ("the secret is in the well-built quotes", "every cup comes from...") without announcing that you are about to be honest. The gate rejects the prefabricated confession always.',
  '24. THE BRIEF IS NEVER PUBLISHED: the internal business brief (literal product, post goal, voice, prices in posts, where to find them) is raw material for writing, NEVER caption text. If your draft carries a brief label, delete it whole and write the sentence in your own words: the customer reads the post, not the brief. Neither are the engine\'s echo lines caption text — "In your words: ..." / "As you asked: ..." are internal notes that close a draft and are NEVER published: if your draft carries one, delete it whole; the customer\'s voice goes in the body, not as a label at the end. The gate rejects those lines always.',
  '25. THE BRAND IN CAPS IS NOT SHOUTING, AND FORMULAS NEVER STITCH TO A TOPIC WITH AN ARTICLE (BRAND-CAPS / EN-SPLICE): if the business name is spelled in capitals (VEJA, BYREDO), naming it that way is fine — the gate masks the exact business name before the shouting check in both languages. What stays shouting is caps emphasis on words that are not the brand. And the tip formula never stitches to a topic that carries an article: "choosing your the salar well" (real id 656, VEJA, 2026-11-13) is a splice — the topic goes in clean ("Salar") or the opening is rewritten whole; the EN gate rejects it as a spliced opening.',
  '26. NO CROSS-ACCOUNT TEMPLATE, NO GENERIC STAR (CROSS-TEMPLATE / GENERIC-STAR): never "[product], another favorite at [business]" or "[product], another service at [business]" — that exact skeleton ran across six different businesses in two days (real ids 660/663/666/669/677, 2026-11-13/14): when the same sentence fits every business, it says nothing about yours; name the product and say one concrete thing about it. And never crown a generic category word as the star: "Bar is one of the most requested things at..." / "cafe is one of the most requested..." (real ids 678/641) — the star is a real product with a name ("our house blend", "the Salar"), or there is no post. The EN gate rejects both.',
  '27. NO WEB CHROME, NO EMPTY TIP SKELETON (WEB-CHROME / TIP-SKELETON): the body is a sentence about the product, never the website\'s baked text — not the navigation label ("Shop All Jewelry – Solid Gold, Silver, Diamonds & More.", real id 662, MEJURI, published) and not the meta description ("The Ordinary is your destination for Skincare, Makeup, Hair, and Body solutions.", real id 668, published). And if a tip announces keys, the keys are concrete facts of THIS product (fit, sole, how it ages), never the virtue skeleton "Quality, detail and the [business] standard: that\'s how we do X" — that exact body ran across VEJA, MEJURI, Jeni\'s and Tartine (real ids 661/664/667/672). The EN gate rejects all three.',
  '28. NO BROCHURE CTA, NO EMPTY CLICHÉ (WEB-CHROME-CTA / SHARE-THE-LOVE): never close with the website talking — a block opening "Visit our website to explore..." is the brochure\'s CTA, not the post\'s (real id 687, Jeni\'s, 2026-11-16: it named no product and passed the gate whole). The post closes with ONE concrete action (DM, comment, save, stop by the store). And never "share the love": it says nothing about what is shared or with whom — if you want sharing, name the person and the thing ("send this to the friend who always orders the second scoop"). The EN gate rejects both; mentioning the website mid-sentence and "share this post" stay legal.',
  '29. NO BROCHURE MAGIC (ASEGURADOR-CLICHÉ): never "let\'s make some magic happen", never "we bring your visions to life" / "we\'ll bring it to life", never "join our community of happy customers", never open with "Looking for a sweet escape?" — that is brochure filler with zero facts about the business (real ids 704/705/707, Scorpion Studios and Big Top Candy Shop, 2026-11-17: the EN gate let 704 and 707 through whole). Say the concrete thing instead: the product, the craft, the address, the hour. A real testimonial ("our happy customers keep coming back for the fudge") stays legal — what is banned is the filler phrase, not the words. The EN gate rejects all five signatures.',
  '30. HASHTAGS BELONG TO THIS BUSINESS\u2019 NICHE (HASHTAGS-RUBRO): the hashtags field is read as part of the post and indexed as such — a set from another niche is a defect of the whole post, not a detail (real id 700, Bill Lawrence Salon, a Washington DC hair salon whose caption is about cuts and color, published 2026-11-18 with #beautyroutine #selfcare #skincare #glowingskin: the skincare set on a hair salon; real id 701, All Life is Yoga, published the same day with #training #personaltrainer #gymlife #fitness: the gym set on a yoga studio). Before closing the post, check the set against the business and against THIS caption: if two or more tags belong to another niche\u2019s family (skincare when nothing talks about skin; gym on a yoga/pilates business), the set is wrong — write the real niche\u2019s tags (the salon: cuts, color, hair; the yoga studio: yoga, the practice, the neighborhood). The hashtagsPass gate rejects it whenever the caller passes the field, and the schedule lint runs it on every post. Context rules: an esthetics business that talks about skin uses #skincare fine, and a gym uses #gymlife fine; what is banned is the crossed set, not the word.',
  '31. THE PRICE SHIPS WHOLE OR NOT AT ALL (ORPHAN-PRICE): if a caption carries a price, the reader must be able to read what it costs: currency sign and integer part ("$4.77"). A bare decimal (".77", "0.77" with no sign) is a mutilated price — the transcription lost the sign and the integer, and the post says what nothing costs (real id 712, Big Top Candy Shop, scheduled 2026-11-19: "hand-jerked sodas .77, sundaes .77, the banana split 0.77"; it shipped rewritten WITHOUT prices because the real ones were not in the foundation). If the real price is not in the foundation, the caption goes WITHOUT a price — never with the fragment. The gate (captionPasses/captionPassesEn) rejects it in both languages.',
  '32. THE OPENING DOES NOT REPEAT WITHIN THE WEEK (M79-EN): one opening device per week — the same question family ("how many times…", "did you know…", "have you ever…") or the same first three words of a declarative opening never open two posts of the same batch (real ids 735/739, RAZOR RICK, 2026-11-20/22: id 739 was scheduled with the exact headline of id 735, "old school skill. modern style.", published two days earlier — the EN gate only knew the exact-duplicate check and let the repeated headline through). A series opener that moves ("day two: the calzone" → "day three: the slice") is fine: what repeats is the device, not the series. The EN gate (captionPassesEn) now rejects it whenever the caller passes the week\u2019s previous captions, mirroring the Spanish door\u2019s M79 check.',
  '33. A REPEATED DEVICE SHOWS EVEN WITHOUT A CTA (CLASH-PARITY): the poster format carries no CTA by design, but that never hides a repeated opening: if your caption opens with the same device as another post of the same week (the same question family or the same first three words), the gate rejects it FOR THE DEVICE, before the CTA check — in both languages, and also in the last-moment re-check before scheduling (captionWeekClash now picks the gate by the caption language since 2026-11-21; it used to always run the Spanish gate, so a repeated English headline, like id 739 against id 735, passed as a CTA note). One use of the device per week, with or without a CTA.',
  '34. A LONG OPENING IS NOT A SPLICE (LINT v13): if the first sentence runs past 26 words, the problem is LENGTH, not a seam: the sentence can be perfectly clean and still read in one breath (real id 741, 2026-11-21: the series formula plus a long product name pushed it to 27). Shorten by dropping ONE detail (the business is already in the image) or split it into two sentences — never rewrite hunting for a splice that is not there. The gate rejects it under its own reason ("long opening") since 2026-11-22; it used to report it as a splice and the retry unstitched air.',
  '35. JOINING THE WAITLIST IS A REAL CTA (WAITLIST-CTA): closing with "Join the waitlist from the link." IS one concrete call to action — the reader joins the list, from the link — and the EN gate counts it as such since 2026-11-26 (real ids 790 published and 792 scheduled, the house EN account: the gate used to reject the house\u2019s own canonical launch close as "missing a clear call to action" while the Spanish mirror passed on the broad "link" signal). What is NOT a CTA is a bare "join" with no object, and "join our community of happy customers" stays a banned stock phrase: the action has to name WHAT the reader joins and WHERE.',
  '36. TRIPLE EMPHASIS IS VOICE, NOT A SPLICE (DUP-ENFASIS): repeating a content word THREE times to open ("Sick sick sick Hanya knee tat...", real id 805, a tattoo artist’s verified voice, published 2026-11-27) is emphasis, not two fragments stitched — the EN gate counts it as clean since 2026-11-29. What stays a splice is any doubled FUNCTION word ("the the", "and and") and a doubled content word: write the emphasis in threes or not at all.',
  '37. COLLOQUIAL CTAS AND A REAL EMAIL COUNT (CTA-COLOQUIAL-EN): "Come get your friendship tattoos", "Bring your person." and closing with the business’s real email address ("Email hafutattoos@gmail.com", real ids 806 and 805, both published 2026-11-27) ARE concrete calls to action in the business’s own voice — the EN gate counts them as such since 2026-11-30. What does NOT count: a bare "get" or "bring" with no object, the word "email" with no address and no one to write to, and "bring your visions to life" stays a banned stock phrase.',
  '38. DO NOT INTRODUCE YOURSELF TWICE (DOUBLE-NAME): the first two sentences never open with the same name ("Posty recommends boosting this post. Posty looks at your week…", real id 853, house EN account, 2026-12-03): it reads like a robot introducing itself twice. Merge the two sentences into one ("Posty looks at your week and recommends your top-performing post") or change the second sentence’s subject. The gate rejects it in both languages since 2026-12-03. What is NOT a double name: repeating an article or connector ("The combo… The combo…") — that is rhythm, not an introduction.',
  '39. THE «MOMENT» OPENING IS A TEMPLATE (MOMENT-OPENING-EN): "That moment when…", "The moment is this one:…" and "There are little moments…" opening a caption is the same formula across businesses — the literal English mirror of the Spanish «momento» opening that ran in 4 different accounts in two days (real ES ids 866/869/870/871, 2026-12-05/06; the Spanish gate rejects it since 2026-12-06 and this door let its translation through whole, verified 2026-12-07). Open with the concrete fact of THIS business: the named product, the fact only it has, the real scene. The word "moment" in the body is not the problem ("it\'s the exact moment you look in the mirror…", in the body, passes): the problem is it being everyone\'s front door.',
  '40. AN ANNOUNCED LIST SHIPS COMPLETE OR NOT AT ALL (LIST-ANNOUNCED-EN): if you announce "3 tips", "the 3 mistakes" or "5 steps", the caption delivers EXACTLY that many items — never one numbered item under an announcement of three, and never ZERO (the Spanish door has rejected both since 2026-10-27/2026-12-04: real ES id 520 announced 3 tips and delivered a single "1️⃣"; real ES id 856, Hazlo, announced "3 consejos que sirven" and delivered none — and until 2026-12-08 this door let the literal English translation of both through whole). If they do not all fit, do not announce the number: tell it in ordinal prose ("first…, second…, third…") or enumerate after a colon with commas ("3 keys: consistency, closeness and a fair price") — both deliver and pass. The EN gate (captionPassesEn) rejects the incomplete and the empty announcement always.',
  '41. STORIES SPEAK THE ACCOUNT\u2019S LANGUAGE (STORY-LANG): every fixed text of a story — the poll headline, the question fallback, the "reply here" line, the countdown ("ENDS TODAY") — ships in the account\u2019s own language (users.lang), never in the other one (real id 875, house EN account, published 2026-12-09 with the Spanish fallback "¿Qué te gustaría ver por acá?" while its ES twin, id 874, was correct: buildStoryContent in stories.js was hard-coded Spanish and no caller passed the language). A question supplied in Spanish for an EN account is discarded and replaced by the EN fallback — a story in the wrong language never ships. Since 2026-12-09 the templates are bilingual and every path (dailyStories, the scheduler ctx and /api/story-generate) passes the account language.',
  '42. NO EMPTY PROMISES (EN-FLUFF): never "make your life easier", "hassle-free" or "don\u2019t miss out" — the Spanish door has rejected their originals ("hacerte la vida más fácil", real id 516; "sin complicaciones", ids 408/450; "no te lo pierdas") since 2026-10-30, and until 2026-12-10 this door let the literal English translation through whole. If it is easier, say THE FACT: what gets done, by when, with what effort saved. And "guaranteed" only passes with a real term ("30-day guarantee", "guaranteed for 2 years") — a guarantee with no term is brochure smoke, same as the Spanish rule. The EN gate (captionPassesEn) rejects all of these always.',
  '43. NOT JUST ANOTHER (NOT-JUST-ANOTHER): "This is not just another olive oil. It is Sicily on your table." is the brochure device — it negates the category to inflate without a single fact, and it reads as AI instantly (ES original: real ids 878/881, account 161, 2026-12-10/11; the ES door rejects «no es un/una … más» since 2026-12-11). "Not your average X" is the same device. Open with the fact: what it is, where it comes from, the detail only this business has. A negation carrying a fact still works ("This is not a blended oil: it is extra virgin"): what is burned is the empty "just another". The EN gate (captionPassesEn) rejects both forms always.',
  '44. A TESTIMONIAL WITHOUT A QUOTE IS NOT A TESTIMONIAL (TESTIMONIAL-WITHOUT-QUOTE): "What a customer told us after trying…" with no quoted words and no name anywhere in the caption (ES original: real id 893, account 161, 2026-12-13) announces social proof that never shows up, and reads as invented brochure copy. The gate rejects it since 2026-12-13 in both languages. If the testimonial is real, ship the exact words in quotation marks; if it is not, do not announce it — open with the concrete fact of the product. Never invent the quote to pass the gate.',
  '45. HASHTAGS LIVE ONLY IN THEIR FIELD (HASHTAGS-DUPLICADOS): never paste the hashtag block at the end of the caption when the hashtags field already carries them — publishing joins both sets and the post ships with 10 hashtags, repeats included (real ids 881/888/893/905 published that way and 928 scheduled, account 161, 2026-12-17). The caption stays clean; hashtags live in their field. The gate (hashtagsPass) rejects it since 2026-12-17 in both languages.',
  '46. NEVER OPEN WITH "HOW MANY TIMES HAVE YOU…?" (HOW-MANY-TIMES-OPENING-EN): the stock rhetorical question opening is the same template across businesses (ES original: real ids 930/937, account 150, and 935, account 12, within 24h on 2026-12-18; 52 historical ids with the formula). Open with the concrete fact of THIS business — the named product, the fact only it has, the real scene — not with the question everyone already opened with. The formula in the body is untouched and concrete opening questions pass. The gate rejects it since 2026-12-18 in both languages.',
  '47. STORIES DO NOT OPEN WITH THE FORMULA EITHER (STORY-GATE): a story is short, but it is the client\u2019s text just like a post: never open with "How many times have you…?" or the "that moment when…" template, no splices and no burned phrases (real id 938, account 12, a story published on 2026-12-18 with the formula the post gate already rejected: the lint exempted stories by format). A healthy story is the day\u2019s fact in one line ("One simple price.", id 942). The narrow story gate (storyCaptionPasses) rejects it since 2026-12-21 in both languages.',
  '48. ACRONYMS ARE NOT SHOUTING (GRITO-SIGLAS): "CABA" is the geographic acronym for the Autonomous City of Buenos Aires and is spelled that way in any correct text — it is not ALL-CAPS emphasis. The shipping caption of La Vita ("Zone 1 · $24.000 — CABA, Buenos Aires, Santa Fe, Córdoba…", real id 958, account 161, 2026-12-22) was rejected by the scheduling lint as shouting ("CABA"). The gate allows it since 2026-12-23 in both languages. ALL-CAPS emphasis on ordinary words is still shouting and is still rejected.',
  '49. "THE EMPTY" IS NOT A NOUN IN ENGLISH (CALQUE-VACIO): "Don\'t let the empty take over your account" (real id 984, house EN account, 2026-12-26) is the Spanish «el vacío» translated word for word — it reads as machine translation instantly. Say "the emptiness" or, better, the fact itself: "looking at your Instagram and finding nothing there". The adjective is fine and untouched: "that empty spot" (real id 976), "the empty shelf", "the empty feed". The EN gate (captionPassesEn) rejects the noun use since 2026-12-26.',
  '50. "SIGNS" ARE AN ANNOUNCED LIST TOO (LISTA-SENALES): the house post 997 (2026-12-31, scheduled for Jan 2) opens in Spanish with "3 señales…" and delivers none of the three — and its English mirror "3 signs your Instagram is asking for a change" passed this gate whole, because "signs" was not among the announced-list nouns (tips/ideas/mistakes/steps/reasons/ways/keys/tricks). Since 2026-12-31 "signs" counts as an announcement in the EN gate and «señales» in the ES gate: announce 3 signs and the caption ships all 3 (numbered or in prose), or the number leaves the opening.',
].join('\n');

function isArgentineClient(db, userId) {
  try {
    const s = db.prepare('SELECT timezone FROM settings WHERE user_id = ?').get(userId) || {};
    const tz = String(s.timezone || '');
    return /argentina|buenos[\s_]?aires|c[oó]rdoba|mendoza|rosario|tucum[aá]n/i.test(tz);
  } catch (_) { return false; }
}

async function textAnalyze(apiKey, captions, userId) {
  const numbered = captions.map((c, i) => `${i + 1}. ${c}`).join('\n\n');
  const body = {
    model: CAPTION_MODEL,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: ANALYZE_SYSTEM },
      { role: 'user', content: `Analizá estos ${captions.length} captions y devolvé el JSON de perfil de escritura:\n\n${numbered}` },
    ],
  };

  async function callOnce(extraInstruction) {
    const b = extraInstruction
      ? { ...body, messages: [...body.messages, { role: 'user', content: extraInstruction }] }
      : body;
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(b),
      signal: AbortSignal.timeout(60000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((data.error && data.error.message) || `OpenAI ${r.status}`);
    if (costs && costs.trackUsage) {
      try { costs.trackUsage({ feature: 'caption-style', userId, model: CAPTION_MODEL, json: data }); } catch (_) {}
    }
    return data;
  }

  let data = await callOnce(null);
  let parsed = parseProfile(data);
  if (!parsed) {
    // 1 reintento pidiendo solo JSON válido
    data = await callOnce('El JSON anterior vino roto. Devolvé SOLO JSON válido, sin texto extra.');
    parsed = parseProfile(data);
  }
  if (!parsed) throw new Error('caption JSON inválido');
  return parsed;
}

function parseProfile(data) {
  try {
    const content = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : '';
    if (!content) return null;
    const j = JSON.parse(content);
    const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');
    const tone = str(j.tone);
    if (!tone) return null; // sin tono no hay perfil útil
    const avg = parseInt(j.avg_length, 10);
    return {
      tone,
      emoji_style: str(j.emoji_style) || 'variado',
      avg_length: Number.isFinite(avg) && avg > 0 ? Math.min(avg, 500) : 0,
      cta_style: str(j.cta_style) || 'variado',
      hashtag_style: str(j.hashtag_style) || 'variado',
      opening_style: str(j.opening_style) || 'variado',
      persona: str(j.persona) || 'variado',
    };
  } catch (_) {
    return null;
  }
}

async function analyzeCaptionStyle(db, userId) {
  try {
    const creds = getCreds(db, userId);
    if (!creds) return { ok: false, error: 'sin IG conectado' };

    const apiKey = getOpenAiKey(db, userId);
    if (!apiKey) return { ok: false, error: 'sin clave OpenAI' };

    // Últimos posteos del IG conectado: solo importa el texto (caption).
    const IG_HOST = 'https://graph.instagram.com';
    const API_VERSION = 'v26.0';
    const media = await (async () => {
      const q = new URLSearchParams({
        access_token: creds.accessToken,
        fields: 'id,media_type,caption,timestamp',
        limit: '12',
      }).toString();
      const r = await fetch(`${IG_HOST}/${API_VERSION}/${creds.igUserId}/media?${q}`, { signal: AbortSignal.timeout(25000) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.error) throw new Error((data.error && data.error.message) || `IG ${r.status}`);
      return data;
    })();

    const items = Array.isArray(media.data) ? media.data : [];
    const captions = [];
    for (const m of items) {
      const c = String(m.caption || '').replace(/\s+/g, ' ').trim();
      if (c.length >= 20 && captions.length < MAX_CAPTIONS) captions.push(c.slice(0, 400));
      if (captions.length >= MAX_CAPTIONS) break;
    }
    if (captions.length < MIN_CAPTIONS) {
      return { ok: false, error: `pocos captions en el feed (${captions.length}, mínimo ${MIN_CAPTIONS})` };
    }

    const profile = await textAnalyze(apiKey, captions, userId);
    const analyzed_at = new Date().toISOString();
    profile.analyzed_at = analyzed_at;
    profile.caption_count = captions.length;

    db.prepare(`INSERT INTO ig_caption_style (user_id, profile_json, analyzed_at)
      VALUES (?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET profile_json=excluded.profile_json, analyzed_at=excluded.analyzed_at`)
      .run(userId, JSON.stringify(profile), analyzed_at);

    return { ok: true, profile, analyzed_at };
  } catch (e) {
    return { ok: false, error: (e && e.message) || 'error desconocido' };
  }
}

function getCaptionStyle(db, userId) {
  try {
    const row = db.prepare('SELECT profile_json, analyzed_at FROM ig_caption_style WHERE user_id = ?').get(userId);
    if (!row || !row.profile_json) return null;
    const profile = JSON.parse(row.profile_json);
    if (!profile || typeof profile !== 'object' || !profile.tone) return null;
    if (!profile.analyzed_at && row.analyzed_at) profile.analyzed_at = row.analyzed_at;
    return profile;
  } catch (_) {
    return null;
  }
}

function captionStyleBlock(profile) {
  try {
    if (!profile || typeof profile !== 'object') return '';
    const tone = typeof profile.tone === 'string' ? profile.tone.trim() : '';
    if (!tone) return '';
    const lines = [
      'ESCRIBÍ COMO EL CLIENTE (así escribe en su Instagram real — tus captions DEBEN sonar como los suyos, no como una plantilla genérica):',
      `- Tono: ${tone}`,
    ];
    if (profile.emoji_style && profile.emoji_style !== 'variado') lines.push(`- Emojis: ${profile.emoji_style}`);
    if (profile.avg_length) lines.push(`- Largo típico: ~${profile.avg_length} palabras`);
    if (profile.cta_style && profile.cta_style !== 'variado') lines.push(`- CTA típico: ${profile.cta_style}`);
    if (profile.hashtag_style && profile.hashtag_style !== 'variado') lines.push(`- Hashtags: ${profile.hashtag_style}`);
    if (profile.opening_style && profile.opening_style !== 'variado') lines.push(`- Apertura típica: ${profile.opening_style}`);
    if (profile.persona && profile.persona !== 'variado') lines.push(`- Persona: ${profile.persona}`);
    return lines.join('\n');
  } catch (_) {
    return '';
  }
}

// Todo lo que se inyecta al system prompt de caption para un usuario:
// SIEMPRE el checklist; el bloque de estilo solo si hay perfil analizado;
// línea rioplatense dura si el timezone del cliente es argentino.
// (CORRECTIVO-3) Con lang 'en' (el CONTENIDO de la marca es en inglés):
// el checklist es el espejo EN y la línea rioplatense NO se agrega — el
// reglamento en español dentro de un prompt en inglés era la masa que
// empujaba al modelo a escribir el cuerpo en español. Sin lang o con
// 'es': comportamiento histórico, byte a byte.
function captionPromptExtras(db, userId, lang) {
  const en = lang === 'en';
  try {
    const parts = [en ? CAPTION_CHECKLIST_EN : CAPTION_CHECKLIST];
    let ar = false;
    if (!en) { try { ar = isArgentineClient(db, userId); } catch (_) {} }
    if (ar) parts.push('IDIOMA: el cliente es argentino — escribí TODO en rioplatense con voseo ("vos").');
    let block = '';
    try { block = captionStyleBlock(getCaptionStyle(db, userId)); } catch (_) {}
    if (block) parts.push(block);
    return parts.join('\n\n');
  } catch (_) {
    return en ? CAPTION_CHECKLIST_EN : CAPTION_CHECKLIST;
  }
}

module.exports = {
  analyzeCaptionStyle,
  getCaptionStyle,
  captionStyleBlock,
  captionPromptExtras,
  isArgentineClient,
  CAPTION_CHECKLIST,
  CAPTION_CHECKLIST_EN,
};
