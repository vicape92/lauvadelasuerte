export interface CategoryDef {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface ConceptDef {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly criteria: string;
}

export interface OptionDef {
  readonly id: string;
  readonly label: string;
  readonly criteria: string;
}

/**
 * 12 macro-categorías cerradas para construir el Top 10 de deseos de España 2027.
 */
export const WISH_CATEGORIES: readonly CategoryDef[] = [
  {
    id: "salud",
    label: "Salud y bienestar",
    description:
      "Deseos centrados en salud física, recuperación, vitalidad, cuidarse, deporte o salud para seres queridos.",
  },
  {
    id: "amor",
    label: "Amor y pareja",
    description:
      "Deseos románticos, cuidar la relación actual, encontrar pareja, boda, convivencia o cariño de pareja.",
  },
  {
    id: "familia",
    label: "Familia y seres queridos",
    description:
      "Unión familiar, tiempo con padres, hijos, abuelos, reencuentros familiares, armonía en casa o mascotas.",
  },
  {
    id: "felicidad",
    label: "Felicidad, calma y paz mental",
    description:
      "Paz interior, serenidad, alegría cotidiana, menos estrés, bienestar emocional y disfrutar la vida.",
  },
  {
    id: "trabajo",
    label: "Trabajo, proyectos y éxito",
    description:
      "Empleo, ascenso, emprender, proyectos profesionales, estabilidad laboral, vocación o reconocimiento.",
  },
  {
    id: "dinero",
    label: "Dinero y estabilidad económica",
    description:
      "Prosperidad económica, ahorro, llegar holgado a fin de mes, vivienda, salir de deudas o premios.",
  },
  {
    id: "viajes",
    label: "Viajes, aventuras y experiencias",
    description:
      "Viajar, conocer lugares nuevos, escapadas, conciertos, vivir nuevas experiencias o mudarse de aventura.",
  },
  {
    id: "amistad",
    label: "Amistad y momentos compartidos",
    description:
      "Cuidar amistades, quedar más con amigos, risas compartidas, apoyo entre amigos o nuevas amistades.",
  },
  {
    id: "metas",
    label: "Cumplir sueños y crecimiento personal",
    description:
      "Aprobar exámenes u oposiciones, estudiar, aprender habilidades, superación personal y lograr metas concretas.",
  },
  {
    id: "suerte",
    label: "Suerte, fortuna y buenas noticias",
    description:
      "Buena suerte general, oportunidades inesperadas, año mágico, bendiciones o buenas noticias.",
  },
  {
    id: "humor",
    label: "Humor, fiesta y disfrute",
    description:
      "Bromas, ironía cariñosa, brindis, fiesta, comer bien, aficiones o deseos desenfadados y divertidos.",
  },
  {
    id: "mundo_mejor",
    label: "Un mundo mejor y solidaridad",
    description:
      "Paz mundial, solidaridad, empatía, esperanza colectiva, justicia social o cuidado del planeta.",
  },
] as const;

/**
 * 72 conceptos/deseos específicos cerrados (<= 80) para clasificación determinista sin riesgo de PII.
 */
export const WISH_CONCEPTS: readonly ConceptDef[] = [
  // Salud (7)
  { id: "buena_salud", label: "Buena salud", category: "salud", criteria: "Salud física general y ausencia de enfermedad." },
  { id: "salud_familia", label: "Salud para los nuestros", category: "salud", criteria: "Salud específicamente deseada para la familia o seres queridos." },
  { id: "recuperacion", label: "Recuperación", category: "salud", criteria: "Curación, superar una enfermedad, lesión o bache médico." },
  { id: "energia_vitalidad", label: "Energía y vitalidad", category: "salud", criteria: "Tener fuerzas, energía diaria y buen estado físico." },
  { id: "deporte_habitos", label: "Deporte y hábitos sanos", category: "salud", criteria: "Hacer ejercicio, ponerse en forma o mejorar hábitos." },
  { id: "descanso_sueno", label: "Descanso", category: "salud", criteria: "Dormir bien, descansar más y bajar el ritmo." },
  { id: "autocuidado", label: "Autocuidado", category: "salud", criteria: "Cuidarse más, quererse y priorizar el propio bienestar." },

  // Amor (6)
  { id: "amor_pareja", label: "Amor de pareja", category: "amor", criteria: "Fortalecer el amor en una relación existente y seguir juntos." },
  { id: "encontrar_amor", label: "Encontrar el amor", category: "amor", criteria: "Conocer a alguien especial o iniciar una relación sana." },
  { id: "boda_compromiso", label: "Boda y compromiso", category: "amor", criteria: "Casarse, comprometerse o dar un gran paso en pareja." },
  { id: "complicidad", label: "Complicidad", category: "amor", criteria: "Conexión profunda, besos, abrazos y complicidad afectiva." },
  { id: "convivencia", label: "Convivencia", category: "amor", criteria: "Irse a vivir juntos o disfrutar la vida en común." },
  { id: "amor_propio", label: "Quererse bien", category: "amor", criteria: "Amor sano, respeto afectivo y relaciones que sumen." },

  // Familia (7)
  { id: "union_familiar", label: "Unión familiar", category: "familia", criteria: "Mantener a la familia unida y cercana todo el año." },
  { id: "tiempo_familia", label: "Tiempo en familia", category: "familia", criteria: "Pasar más ratos, comidas y momentos con la familia." },
  { id: "hijos_maternidad", label: "Hijos y nueva vida", category: "familia", criteria: "Tener hijos, embarazo o ver crecer sanos y felices a los hijos." },
  { id: "mayores_abuelos", label: "Cuidar a los mayores", category: "familia", criteria: "Disfrutar y cuidar a padres y abuelos." },
  { id: "reencuentro", label: "Reencuentros", category: "familia", criteria: "Volver a verse, acortar distancias o volver a casa." },
  { id: "armonia_hogar", label: "Armonía en casa", category: "familia", criteria: "Paz, cariño y buen ambiente dentro del hogar." },
  { id: "mascotas", label: "Mascotas", category: "familia", criteria: "Bienestar y alegría junto a animales de compañía." },

  // Felicidad y paz mental (7)
  { id: "paz_mental", label: "Paz mental", category: "felicidad", criteria: "Calma, serenidad psicológica y salud mental." },
  { id: "felicidad_plena", label: "Felicidad", category: "felicidad", criteria: "Ser feliz, disfrutar plenamente y sentirse realizado." },
  { id: "alegria_diaria", label: "Alegría cada día", category: "felicidad", criteria: "Sonrisas, ilusión y pequeñas alegrías cotidianas." },
  { id: "menos_estres", label: "Menos estrés", category: "felicidad", criteria: "Menos preocupaciones, agobios, ansiedad o dramas." },
  { id: "tranquilidad", label: "Tranquilidad", category: "felicidad", criteria: "Un año sereno, estable y sin sobresaltos." },
  { id: "equilibrio", label: "Equilibrio vital", category: "felicidad", criteria: "Balance entre obligaciones, ocio y bienestar emocional." },
  { id: "tiempo_para_ti", label: "Tiempo libre", category: "felicidad", criteria: "Tener más tiempo para disfrutar sin prisas." },

  // Trabajo (7)
  { id: "nuevo_trabajo", label: "Nuevo trabajo", category: "trabajo", criteria: "Encontrar empleo o cambiar a un trabajo mejor." },
  { id: "exito_profesional", label: "Éxito profesional", category: "trabajo", criteria: "Triunfar en el trabajo y lograr buenos resultados laborales." },
  { id: "ascenso", label: "Ascenso y mejora", category: "trabajo", criteria: "Subir de puesto, mejor salario o reconocimiento laboral." },
  { id: "emprender", label: "Emprender", category: "trabajo", criteria: "Lanzar o hacer crecer un negocio o proyecto propio." },
  { id: "estabilidad_laboral", label: "Estabilidad laboral", category: "trabajo", criteria: "Conservar el empleo o conseguir contrato fijo/estable." },
  { id: "conciliacion", label: "Conciliación", category: "trabajo", criteria: "Mejor horario, teletrabajo o equilibrio entre trabajo y vida." },
  { id: "vocacion", label: "Vocación y creatividad", category: "trabajo", criteria: "Trabajar en lo que apasiona o sacar adelante proyectos creativos." },

  // Dinero (6)
  { id: "estabilidad_economica", label: "Estabilidad económica", category: "dinero", criteria: "Tranquilidad financiera y no pasar apuros económicos." },
  { id: "prosperidad", label: "Prosperidad", category: "dinero", criteria: "Abundancia, crecimiento económico y bonanza." },
  { id: "vivienda", label: "Vivienda y hogar", category: "dinero", criteria: "Comprar piso, mudarse, independizarse o pagar hipoteca/alquiler." },
  { id: "ahorro", label: "Ahorro", category: "dinero", criteria: "Ahorrar más o mejorar finanzas personales e inversión." },
  { id: "sin_deudas", label: "Salir de deudas", category: "dinero", criteria: "Dejar atrás deudas o gastos pesados." },
  { id: "loteria", label: "Lotería y premio", category: "dinero", criteria: "Que toque la lotería, un premio o golpe de fortuna económico." },

  // Viajes (6)
  { id: "viajar_mas", label: "Viajar más", category: "viajes", criteria: "Hacer más viajes y conocer nuevos destinos." },
  { id: "escapadas_juntos", label: "Escapadas juntos", category: "viajes", criteria: "Viajar en pareja, con amigos o en familia." },
  { id: "aventura", label: "Aventuras", category: "viajes", criteria: "Explorar, salir de la rutina y vivir emociones nuevas." },
  { id: "vivir_fuera", label: "Cambio de aires", category: "viajes", criteria: "Mudarse de ciudad o vivir una temporada en otro lugar." },
  { id: "experiencias", label: "Nuevas experiencias", category: "viajes", criteria: "Coleccionar recuerdos, vivencias y momentos inolvidables." },
  { id: "cultura_musica", label: "Música y cultura", category: "viajes", criteria: "Conciertos, festivales, cine, libros o planes culturales." },

  // Amistad (6)
  { id: "amistad_verdadera", label: "Amistad verdadera", category: "amistad", criteria: "Conservar y valorar amigos leales y auténticos." },
  { id: "planes_amigos", label: "Planes con amigos", category: "amistad", criteria: "Quedar más, cenas, cafés y reencuentros entre amigos." },
  { id: "risas", label: "Risas compartidas", category: "amistad", criteria: "Reír mucho juntos y mantener el buen humor compartido." },
  { id: "apoyo_mutuo", label: "Apoyo incondicional", category: "amistad", criteria: "Estar ahí en lo bueno y en lo malo, acompañarse." },
  { id: "nuevas_amistades", label: "Gente bonita", category: "amistad", criteria: "Rodearse de buenas personas y hacer nuevas amistades." },
  { id: "gratitud_amistad", label: "Gracias por estar", category: "amistad", criteria: "Agradecer la presencia y cariño de alguien cercano." },

  // Metas y crecimiento (6)
  { id: "oposiciones", label: "Aprobar oposiciones", category: "metas", criteria: "Sacar plaza, aprobar oposiciones o exámenes clave." },
  { id: "estudios", label: "Estudios y títulos", category: "metas", criteria: "Graduarse, terminar carrera, máster o aprobar el curso." },
  { id: "cumplir_suenos", label: "Cumplir sueños", category: "metas", criteria: "Hacer realidad deseos, ilusiones o metas personales." },
  { id: "crecimiento_personal", label: "Crecer como persona", category: "metas", criteria: "Madurar, aprender de la vida y ser mejor versión de uno mismo." },
  { id: "aprender", label: "Aprender algo nuevo", category: "metas", criteria: "Idiomas, habilidades nuevas, carné de conducir o formación." },
  { id: "valentia", label: "Valentía y cambios", category: "metas", criteria: "Atreverse a dar pasos nuevos y superar miedos." },

  // Suerte y fortuna (5)
  { id: "buena_suerte", label: "Buena suerte", category: "suerte", criteria: "Deseo clásico de suerte, fortuna y que todo salga bien." },
  { id: "buenas_noticias", label: "Buenas noticias", category: "suerte", criteria: "Recibir alegrías, sorpresas positivas y novedades buenas." },
  { id: "oportunidades", label: "Oportunidades", category: "suerte", criteria: "Que se abran puertas y lleguen buenas ocasiones." },
  { id: "ano_magico", label: "Año inolvidable", category: "suerte", criteria: "Que 2027 sea un año redondo, mágico y mejor que el anterior." },
  { id: "bendicion", label: "Luz y buenos deseos", category: "suerte", criteria: "Bendiciones, protección y energía positiva para el nuevo año." },

  // Humor y fiesta (5)
  { id: "brindis_fiesta", label: "Brindis y fiesta", category: "humor", criteria: "Celebrar, brindar, bailar y disfrutar la Nochevieja y el año." },
  { id: "broma_ironia", label: "Humor e ironía", category: "humor", criteria: "Broma interna, comentario gracioso o guiño irónico." },
  { id: "gastronomia", label: "Comer y disfrutar", category: "humor", criteria: "Disfrutar comidas, tapas, sobremesas o placeres cotidianos." },
  { id: "equipo_deportivo", label: "Triunfo de mi equipo", category: "humor", criteria: "Deseos deportivos sobre un club o competición." },
  { id: "buen_rollo", label: "Buen rollo", category: "humor", criteria: "Actitud desenfadada, cero dramas y pasarlo bien." },

  // Mundo mejor (4)
  { id: "paz_mundial", label: "Paz en el mundo", category: "mundo_mejor", criteria: "Fin de conflictos, paz global y convivencia." },
  { id: "empatia", label: "Empatía y respeto", category: "mundo_mejor", criteria: "Más bondad, respeto y humanidad en la sociedad." },
  { id: "esperanza_colectiva", label: "Esperanza colectiva", category: "mundo_mejor", criteria: "Futuro mejor para todos y solidaridad social." },
  { id: "superar_ano_duro", label: "Dejar atrás lo malo", category: "mundo_mejor", criteria: "Cerrar una etapa difícil, empezar de cero y resiliencia." },
] as const;

export const WISH_EMOTIONS: readonly OptionDef[] = [
  { id: "gratitud", label: "Gratitud", criteria: "Agradecimiento explícito o reconocimiento por el año vivido o la compañía." },
  { id: "esperanza", label: "Esperanza y optimismo", criteria: "Ilusión, mirada positiva hacia 2027 y buenos augurios." },
  { id: "carino", label: "Cariño y ternura", criteria: "Afecto cercano, amor cálido, protección y dulzura hacia alguien." },
  { id: "humor", label: "Humor y tono festivo", criteria: "Broma, ironía, chispa, tono divertido o celebración." },
  { id: "superacion", label: "Superación y resiliencia", criteria: "Fuerza para remontar un año difícil, sanar o empezar de cero." },
  { id: "ambicion", label: "Ambición y motivación", criteria: "Impulso, determinación, foco en metas, logros y comerse el año." },
] as const;

export const WISH_RECIPIENTS: readonly OptionDef[] = [
  { id: "hacia_ti", label: "Hacia ti (destinatario)", criteria: "Dirigido directamente a una persona en segunda persona (tú/vosotros)." },
  { id: "nosotros_pareja", label: "Nosotros / pareja", criteria: "En primera persona del plural centrado en una pareja o proyecto en común." },
  { id: "familia", label: "Familia", criteria: "Dirigido a la familia o a los seres queridos del hogar." },
  { id: "amigos_grupo", label: "Amigos / grupo", criteria: "Dirigido a amistades, pandilla o compañeros." },
  { id: "mundo_colectivo", label: "Mundo / colectivo", criteria: "Dirigido a la sociedad, España o todo el mundo." },
  { id: "generico", label: "Genérico / universal", criteria: "Felicitación abierta sin destinatario específico identificable." },
] as const;

export const WISH_NATURES: readonly OptionDef[] = [
  { id: "emocional", label: "Emocional y relacional", criteria: "Centrado en sentimientos, vínculos, salud, calma o felicidad interior." },
  { id: "pragmatico", label: "Pragmático y material", criteria: "Centrado en metas prácticas: dinero, trabajo, vivienda, estudios o viajes concretos." },
  { id: "mixto", label: "Equilibrio mixto", criteria: "Combina de forma equilibrada deseos emocionales y objetivos prácticos." },
] as const;

export const CATEGORY_MAP = new Map(WISH_CATEGORIES.map((c) => [c.id, c]));
export const CONCEPT_MAP = new Map(WISH_CONCEPTS.map((c) => [c.id, c]));
export const EMOTION_MAP = new Map(WISH_EMOTIONS.map((e) => [e.id, e]));
export const RECIPIENT_MAP = new Map(WISH_RECIPIENTS.map((r) => [r.id, r]));
export const NATURE_MAP = new Map(WISH_NATURES.map((n) => [n.id, n]));

export type DecisionQuestionSpec =
  | {
      type: "noul";
      instructions: string;
      criteria?: { true_description?: string; false_description?: string };
    }
  | {
      type: "choice";
      instructions: string;
      criteria: Record<string, string>;
    };

function toCriteriaMap(items: readonly { id: string; criteria?: string; description?: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of items) {
    out[item.id] = item.criteria ?? item.description ?? item.id;
  }
  return out;
}

const PRIMARY_QUESTIONS_CACHE: Readonly<Record<string, DecisionQuestionSpec>> = Object.freeze({
  es_valido: {
    type: "noul",
    instructions:
      "¿Este texto fue escrito por una persona con algún sentido comunicativo (deseo, felicitación, cariño, ánimo, broma, reflexión o palabra suelta con intención positiva), en lugar de ser basura técnica, spam comercial o prueba vacía?",
    criteria: {
      true_description:
        "Cualquier mensaje humano con intención comunicativa: deseos breves («salud», «paz», «dinero»), frases cariñosas («te quiero», «eres lo más»), bromas o ironía entre amigos, lenguaje coloquial, emojis acompañando palabras, o deseos en cualquier idioma aunque no mencionen explícitamente 2027 ni Año Nuevo.",
      false_description:
        "Únicamente basura ilegible o teclas al azar («asdf», «jjjj», «12345»), textos vacíos de prueba técnica («test», «prueba», «probando»), enlaces publicitarios/spam comercial o insultos graves y discurso de odio explícito.",
    },
  },
  tipo_deseo: {
    type: "choice",
    instructions:
      "Selecciona la macro-categoría principal que mejor representa el núcleo del deseo expresado.",
    criteria: toCriteriaMap(WISH_CATEGORIES),
  },
  concepto_deseo: {
    type: "choice",
    instructions:
      "Selecciona el concepto o deseo específico más representativo del mensaje entre el catálogo cerrado.",
    criteria: toCriteriaMap(WISH_CONCEPTS),
  },
  emocion: {
    type: "choice",
    instructions: "¿Cuál es la emoción o tono principal que transmite este mensaje?",
    criteria: toCriteriaMap(WISH_EMOTIONS),
  },
  destinatario: {
    type: "choice",
    instructions: "¿Hacia quién se dirige implícitamente este deseo?",
    criteria: toCriteriaMap(WISH_RECIPIENTS),
  },
  naturaleza: {
    type: "choice",
    instructions:
      "Clasifica si el deseo tiene un enfoque principalmente emocional/relacional, pragmático/material o mixto.",
    criteria: toCriteriaMap(WISH_NATURES),
  },
  es_concreto: {
    type: "noul",
    instructions:
      "¿El deseo menciona una meta, evento o situación específica y concreta (p. ej. aprobar una oposición, un viaje concreto, una boda, un piso, recuperarse de algo) en lugar de una fórmula genérica?",
    criteria: {
      true_description: "Contiene un objetivo, plan o situación identificable y específica.",
      false_description: "Es una fórmula general o clásica (ej. «Feliz 2027», «Salud, dinero y amor»).",
    },
  },
  expresa_gratitud: {
    type: "noul",
    instructions:
      "¿El mensaje expresa agradecimiento o gratitud hacia quien recibe la uva o por lo vivido?",
    criteria: {
      true_description: "Incluye agradecimiento explícito o implícito («gracias por estar», «qué suerte tenerte»).",
      false_description: "No expresa gratitud.",
    },
  },
  expresa_superacion: {
    type: "noul",
    instructions:
      "¿El deseo refleja superación de un año difícil, resiliencia, sanar o dejar atrás malos momentos?",
    criteria: {
      true_description: "Alude a superar dificultades, cerrar una etapa dura, recuperar fuerzas o empezar de cero.",
      false_description: "No hace referencia a superar un mal momento.",
    },
  },
  tiene_humor: {
    type: "noul",
    instructions: "¿El mensaje utiliza humor, broma, ironía cariñosa o un tono claramente festivo/desenfadado?",
    criteria: {
      true_description: "Tiene gracia, broma, guiño cómico o tono festivo/gamberro.",
      false_description: "Tono serio, emotivo o convencional sin humor.",
    },
  },
});

/**
 * Devuelve las 10 preguntas deterministas fijas para Gemini Decision 2.
 */
export function buildPrimaryQuestions(): Readonly<Record<string, DecisionQuestionSpec>> {
  return PRIMARY_QUESTIONS_CACHE;
}

/**
 * Construye una segunda pasada focalizada en Gemini Decision 2 cuando alguna
 * decisión clave queda por debajo del umbral de confianza, restringiendo el
 * espacio solo a las 2–3 candidatas con mayor probabilidad.
 */
export function buildRefinementQuestions(
  candidateCategories: readonly string[],
  candidateConcepts: readonly string[],
): Record<string, DecisionQuestionSpec> {
  const questions: Record<string, DecisionQuestionSpec> = {};

  const validCats = candidateCategories
    .map((id) => CATEGORY_MAP.get(id))
    .filter((c): c is CategoryDef => Boolean(c));
  if (validCats.length >= 2) {
    questions.tipo_deseo = {
      type: "choice",
      instructions:
        "Desempate focalizado: entre estas categorías finalistas, elige la que captura mejor la intención central del deseo.",
      criteria: toCriteriaMap(validCats),
    };
  }

  const validConcepts = candidateConcepts
    .map((id) => CONCEPT_MAP.get(id))
    .filter((c): c is ConceptDef => Boolean(c));
  if (validConcepts.length >= 2) {
    questions.concepto_deseo = {
      type: "choice",
      instructions:
        "Desempate focalizado: entre estos conceptos finalistas, elige el deseo concreto que mejor encaja con el mensaje.",
      criteria: toCriteriaMap(validConcepts),
    };
  }

  return questions;
}
