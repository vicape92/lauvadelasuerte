import { RunnableBranch, RunnableLambda, RunnableSequence } from "@langchain/core/runnables";
import {
  createMetricsAccumulator,
  type ClassifiedWish,
  type EditorialSummary,
  type MetricsPayload,
  type SnapshotRecord,
} from "./aggregator.ts";
import type {
  ChoiceDecisionAnswer,
  DecisionAnswerMap,
  DecisionsClient,
  EditorialClient,
  NoulDecisionAnswer,
} from "./geminiClient.ts";
import {
  buildPrimaryQuestions,
  buildRefinementQuestions,
  CATEGORY_MAP,
  CONCEPT_MAP,
  EMOTION_MAP,
  NATURE_MAP,
  RECIPIENT_MAP,
} from "./taxonomy.ts";

export interface EvaluationConfig {
  readonly snapshotDate: string;
  readonly minWishesPublic?: number;
  readonly minBucketCount?: number;
  readonly validThreshold?: number;
  readonly confidenceThreshold?: number;
  readonly secondaryCategoryThreshold?: number;
  readonly secondaryConceptThreshold?: number;
  readonly batchSize?: number;
  readonly maxConcurrency?: number;
  readonly maxWishes?: number;
}

export interface MetricsStore {
  upsert(record: SnapshotRecord): Promise<void>;
  getByDate?(date: string): Promise<SnapshotRecord | null>;
}

interface PipelineState {
  text?: string;
  prefiltered?: boolean;
  valid: boolean;
  primaryCategory?: string;
  secondaryCategories: string[];
  primaryConcept?: string;
  secondaryConcepts: string[];
  emotion?: string;
  recipient?: string;
  nature?: string;
  concrete?: boolean;
  gratitude?: boolean;
  resilience?: boolean;
  humor?: boolean;
  refined: boolean;
  categoryConfidence: number;
  conceptConfidence: number;
  candidateCategories: string[];
  candidateConcepts: string[];
}

const URL_ONLY_RE = /^(?:https?:\/\/|www\.)\S+$/i;
const ONLY_REPEATED_CHAR_RE = /^([^\s])\1{4,}$/u;
const ALPHANUM_RE = /[\p{L}\p{N}]/gu;

/**
 * Pre-filtro determinista en RAM: descarta únicamente cadenas vacías, spam de URLs
 * o cadenas compuestas por un solo carácter repetido, preservando mensajes expresivos
 * como «Feliz añoooooooo!» o «Suerte!!!!!!!!».
 */
export function prefilterWish(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed.length < 2) return false;
  if (URL_ONLY_RE.test(trimmed)) return false;
  if (ONLY_REPEATED_CHAR_RE.test(trimmed)) return false;
  const alphaNum = trimmed.match(ALPHANUM_RE);
  if (!alphaNum || alphaNum.length < 2) return false;
  return true;
}

function asNoul(answers: DecisionAnswerMap, key: string): NoulDecisionAnswer | undefined {
  const ans = answers[key];
  return ans && ans.type === "noul" ? ans : undefined;
}

function asChoice(answers: DecisionAnswerMap, key: string): ChoiceDecisionAnswer | undefined {
  const ans = answers[key];
  return ans && ans.type === "choice" ? ans : undefined;
}

function topRankedKeys(
  probabilities: Readonly<Record<string, number>>,
  validSet: { has(k: string): boolean },
  limit: number,
  minProb = 0,
): string[] {
  return Object.entries(probabilities)
    .filter(([k, p]) => validSet.has(k) && p >= minProb)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([k]) => k);
}

/**
 * Construye el pipeline determinista por deseo sobre `@langchain/core` Runnables:
 *   prefilter -> primaryDecision (Gemini Decision 2, 10 preguntas)
 *   -> RunnableBranch (si baja confianza: desempate focalizado en Gemini Decision 2)
 *   -> scrubPlaintext (elimina el texto descifrado de la salida en RAM)
 */
export function createWishEvaluationChain({
  decisionsClient,
  validThreshold = 0.25,
  confidenceThreshold = 0.55,
  secondaryCategoryThreshold = 0.2,
  secondaryConceptThreshold = 0.12,
}: {
  decisionsClient: DecisionsClient;
  validThreshold?: number;
  confidenceThreshold?: number;
  secondaryCategoryThreshold?: number;
  secondaryConceptThreshold?: number;
}) {
  const primaryQuestions = buildPrimaryQuestions();

  const prefilterRunnable = RunnableLambda.from((rawText: string): PipelineState => {
    const pass = prefilterWish(rawText);
    return {
      text: pass ? rawText : undefined,
      prefiltered: !pass,
      valid: pass,
      secondaryCategories: [],
      secondaryConcepts: [],
      refined: false,
      categoryConfidence: 0,
      conceptConfidence: 0,
      candidateCategories: [],
      candidateConcepts: [],
    };
  });

  const primaryDecisionRunnable = RunnableLambda.from(
    async (state: PipelineState): Promise<PipelineState> => {
      if (!state.valid || !state.text) return state;

      const answers = await decisionsClient.evaluate(state.text, primaryQuestions);
      const validAns = asNoul(answers, "es_valido");
      const isValid = validAns ? validAns.noul >= validThreshold : true;
      if (!isValid) {
        return { ...state, text: undefined, valid: false };
      }

      const catAns = asChoice(answers, "tipo_deseo");
      const conceptAns = asChoice(answers, "concepto_deseo");
      const emotionAns = asChoice(answers, "emocion");
      const recipientAns = asChoice(answers, "destinatario");
      const natureAns = asChoice(answers, "naturaleza");

      const primaryCategory =
        catAns && CATEGORY_MAP.has(catAns.choice) ? catAns.choice : undefined;
      const secondaryCategories = catAns
        ? topRankedKeys(catAns.probabilities, CATEGORY_MAP, 3, secondaryCategoryThreshold).filter(
            (id) => id !== primaryCategory,
          ).slice(0, 2)
        : [];
      const candidateCategories = catAns
        ? topRankedKeys(catAns.probabilities, CATEGORY_MAP, 3, 0)
        : [];

      const primaryConcept =
        conceptAns && CONCEPT_MAP.has(conceptAns.choice) ? conceptAns.choice : undefined;
      const secondaryConcepts = conceptAns
        ? topRankedKeys(conceptAns.probabilities, CONCEPT_MAP, 3, secondaryConceptThreshold).filter(
            (id) => id !== primaryConcept,
          ).slice(0, 2)
        : [];
      const candidateConcepts = conceptAns
        ? topRankedKeys(conceptAns.probabilities, CONCEPT_MAP, 3, 0)
        : [];

      return {
        ...state,
        valid: true,
        primaryCategory,
        secondaryCategories,
        primaryConcept,
        secondaryConcepts,
        emotion: emotionAns && EMOTION_MAP.has(emotionAns.choice) ? emotionAns.choice : undefined,
        recipient:
          recipientAns && RECIPIENT_MAP.has(recipientAns.choice) ? recipientAns.choice : undefined,
        nature: natureAns && NATURE_MAP.has(natureAns.choice) ? natureAns.choice : undefined,
        concrete: (asNoul(answers, "es_concreto")?.noul ?? 0) >= 0.5,
        gratitude: (asNoul(answers, "expresa_gratitud")?.noul ?? 0) >= 0.5,
        resilience: (asNoul(answers, "expresa_superacion")?.noul ?? 0) >= 0.5,
        humor: (asNoul(answers, "tiene_humor")?.noul ?? 0) >= 0.5,
        categoryConfidence: catAns?.confidence ?? 0,
        conceptConfidence: conceptAns?.confidence ?? 0,
        candidateCategories,
        candidateConcepts,
      };
    },
  );

  const refineDecisionRunnable = RunnableLambda.from(
    async (state: PipelineState): Promise<PipelineState> => {
      if (!state.valid || !state.text) return state;

      const needCat = state.categoryConfidence < confidenceThreshold;
      const needConcept = state.conceptConfidence < confidenceThreshold;
      const questions = buildRefinementQuestions(
        needCat ? state.candidateCategories : [],
        needConcept ? state.candidateConcepts : [],
      );
      if (Object.keys(questions).length === 0) return state;

      const refinedAnswers = await decisionsClient.evaluate(state.text, questions);
      const catAns = asChoice(refinedAnswers, "tipo_deseo");
      const conceptAns = asChoice(refinedAnswers, "concepto_deseo");

      return {
        ...state,
        refined: true,
        primaryCategory:
          catAns && CATEGORY_MAP.has(catAns.choice) ? catAns.choice : state.primaryCategory,
        categoryConfidence: catAns ? catAns.confidence : state.categoryConfidence,
        primaryConcept:
          conceptAns && CONCEPT_MAP.has(conceptAns.choice)
            ? conceptAns.choice
            : state.primaryConcept,
        conceptConfidence: conceptAns ? conceptAns.confidence : state.conceptConfidence,
      };
    },
  );

  const passthroughRunnable = RunnableLambda.from((state: PipelineState) => state);

  const refinementBranch = RunnableBranch.from([
    [
      (state: PipelineState) =>
        state.valid &&
        Boolean(state.text) &&
        (state.categoryConfidence < confidenceThreshold ||
          state.conceptConfidence < confidenceThreshold),
      refineDecisionRunnable,
    ],
    passthroughRunnable,
  ]);

  // Paso explícito de higiene en RAM: descarta la referencia al texto descifrado.
  const scrubPlaintextRunnable = RunnableLambda.from((state: PipelineState): ClassifiedWish => ({
    valid: state.valid,
    prefiltered: state.prefiltered,
    primaryCategory: state.primaryCategory,
    secondaryCategories: state.secondaryCategories,
    primaryConcept: state.primaryConcept,
    secondaryConcepts: state.secondaryConcepts,
    emotion: state.emotion,
    recipient: state.recipient,
    nature: state.nature,
    concrete: state.concrete,
    gratitude: state.gratitude,
    resilience: state.resilience,
    humor: state.humor,
    refined: state.refined,
    categoryConfidence: state.categoryConfidence,
    conceptConfidence: state.conceptConfidence,
  }));

  return RunnableSequence.from([
    prefilterRunnable,
    primaryDecisionRunnable,
    refinementBranch,
    scrubPlaintextRunnable,
  ]);
}

/**
 * Ejecuta el pipeline completo en streaming RAM-only:
 * 1. Consume el generador de mensajes descifrados en micro-lotes acotados (memoria O(1)).
 * 2. Evalúa cada micro-lote con LangChain + Gemini Decision 2 (análisis 100 % determinista).
 * 3. Acumula solo contadores agregados y libera inmediatamente el texto de cada lote.
 * 4. Redacta el informe editorial con Gemini Helium pasando ÚNICAMENTE cifras agregadas.
 * 5. Persiste la instantánea anonimizada (k-anonymity) en Supabase.
 */
export async function runEvaluation({
  wishStream,
  decisionsClient,
  editorialClient,
  metricsStore,
  config,
}: {
  wishStream: AsyncIterable<string>;
  decisionsClient: DecisionsClient;
  editorialClient: EditorialClient;
  metricsStore: MetricsStore;
  config: EvaluationConfig;
}): Promise<SnapshotRecord> {
  const {
    snapshotDate,
    minWishesPublic = 20,
    minBucketCount = 3,
    validThreshold = 0.25,
    confidenceThreshold = 0.55,
    secondaryCategoryThreshold = 0.2,
    secondaryConceptThreshold = 0.12,
    batchSize = 20,
    maxConcurrency = 6,
    maxWishes = 50000,
  } = config;

  const wishChain = createWishEvaluationChain({
    decisionsClient,
    validThreshold,
    confidenceThreshold,
    secondaryCategoryThreshold,
    secondaryConceptThreshold,
  });

  const accumulator = createMetricsAccumulator();
  let seen = 0;
  let sampled = false;
  let batch: string[] = [];

  async function flushBatch() {
    if (batch.length === 0) return;
    const current = batch;
    batch = [];
    const results = await wishChain.batch(current, { maxConcurrency });
    // Limpieza inmediata de referencias al texto descifrado en el micro-lote.
    current.length = 0;
    for (const item of results) {
      accumulator.record(item);
    }
  }

  for await (const wishText of wishStream) {
    if (seen >= maxWishes) {
      // storage().messages() pagina en orden withdrawal_hash.asc (SHA-256 de UUID v4):
      // detenerse en maxWishes ofrece una muestra uniforme insesgada con memoria O(1).
      sampled = true;
      break;
    }
    seen++;
    batch.push(wishText);
    if (batch.length >= batchSize) {
      await flushBatch();
    }
  }
  await flushBatch();

  const generatedAt = new Date().toISOString();
  const baseMetrics = accumulator.finalize({
    snapshotDate,
    generatedAt,
    minWishesPublic,
    minBucketCount,
    sampled,
  });

  const editorialRunnable = RunnableLambda.from(
    async (metrics: MetricsPayload): Promise<EditorialSummary | null> => {
      if (metrics.status !== "published") return null;
      return editorialClient.summarize(metrics);
    },
  );

  const editorial = await editorialRunnable.invoke(baseMetrics);
  const payload: MetricsPayload = { ...baseMetrics, editorial };

  const record: SnapshotRecord = {
    snapshot_date: snapshotDate,
    generated_at: generatedAt,
    status: payload.status,
    total_processed: payload.totalProcessed,
    valid_wishes: payload.validWishes,
    sampled: payload.sampled,
    decision_model: decisionsClient.model,
    editorial_model: editorialClient.model,
    payload,
  };

  await metricsStore.upsert(record);
  return record;
}
