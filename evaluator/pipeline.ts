import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import {
  RunnableBranch,
  RunnableLambda,
  RunnableSequence,
  type RunnableConfig,
} from "@langchain/core/runnables";
import {
  createMetricsAccumulator,
  EVALUATOR_VERSION,
  finalizeAggregateCounts,
  type ClassifiedWish,
  type EditorialSummary,
  type MetricsPayload,
  type RawAggregateCounts,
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
  getLatest?(): Promise<SnapshotRecord | null>;
}

export interface ClaimedWishRow {
  readonly withdrawal_hash: string;
  readonly consent: string;
  readonly ciphertext: string;
  readonly attempts: number;
}

export interface AggregateStats extends RawAggregateCounts {
  readonly classifiedToday: number;
  readonly pendingCount: number;
  readonly processingCount: number;
  readonly failedCount: number;
}

export interface ClassificationStore {
  claimPending(options?: {
    limit?: number;
    leaseSeconds?: number;
    evaluatorVersion?: number;
    maxAttempts?: number;
  }): Promise<ClaimedWishRow[]>;
  markClassified(
    withdrawalHash: string,
    classified: ClassifiedWish,
    options?: { evaluatorVersion?: number; nowIso?: string },
  ): Promise<void>;
  markRetry(
    withdrawalHash: string,
    options?: {
      nextAttemptAt?: string;
      errorCode?: string;
      failed?: boolean;
      nowIso?: string;
    },
  ): Promise<void>;
  computeAggregates(options?: {
    evaluatorVersion?: number;
    timeZone?: string;
  }): Promise<AggregateStats>;
}

export interface QueueBatchResult {
  readonly claimed: number;
  readonly succeeded: number;
  readonly prefiltered: number;
  readonly retried: number;
  readonly failed: number;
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
 * Guardián Zero Data Retention para `@langchain/core`:
 * Al registrar un handler no-op con `name = "langchain_tracer"`, `CallbackManager`
 * omite la auto-instanciación de `LangChainTracer` incluso si `LANGSMITH_TRACING=true`
 * está activo en el entorno para trazar el agente editorial Helium.
 * Así garantizamos por diseño que ningún texto descifrado de deseo sale nunca hacia LangSmith.
 */
export class ZdrNoopTracer extends BaseCallbackHandler {
  name = "langchain_tracer";

  getRunTreeWithTracingConfig(): undefined {
    return undefined;
  }

  updateFromRunTree(): void {}
}

const ZDR_NOOP_TRACER = new ZdrNoopTracer();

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

function extractSafeErrorCode(error: unknown): string {
  if (error instanceof Error) {
    const match = error.message.match(/HTTP \d{3}/);
    if (match) return match[0];
    if (/timeout|aborted/i.test(error.message)) return "timeout";
    if (/network|fetch/i.test(error.message)) return "network_error";
    if (/cifrado|consentimiento|huella|auth|decrypt/i.test(error.message)) return "decrypt_error";
    return "classification_error";
  }
  return "classification_error";
}

function computeBackoffMs(attempts: number, baseDelayMs = 30_000, maxDelayMs = 900_000): number {
  const exp = Math.max(0, Math.min(8, attempts - 1));
  return Math.min(maxDelayMs, baseDelayMs * Math.pow(2, exp));
}

/**
 * Construye el pipeline determinista por deseo sobre `@langchain/core` Runnables:
 *   prefilter -> primaryDecision (Gemini Decision 2, 10 preguntas)
 *   -> RunnableBranch (si baja confianza: desempate focalizado en Gemini Decision 2)
 *   -> scrubPlaintext (elimina el texto descifrado de la salida en RAM)
 *
 * Protegido con `ZdrNoopTracer` para impedir fugas de texto en claro a LangSmith.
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
  }).withConfig({ runName: "wish_prefilter" });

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
        ? topRankedKeys(catAns.probabilities, CATEGORY_MAP, 3, secondaryCategoryThreshold)
            .filter((id) => id !== primaryCategory)
            .slice(0, 2)
        : [];
      const candidateCategories = catAns
        ? topRankedKeys(catAns.probabilities, CATEGORY_MAP, 3, 0)
        : [];

      const primaryConcept =
        conceptAns && CONCEPT_MAP.has(conceptAns.choice) ? conceptAns.choice : undefined;
      const secondaryConcepts = conceptAns
        ? topRankedKeys(conceptAns.probabilities, CONCEPT_MAP, 3, secondaryConceptThreshold)
            .filter((id) => id !== primaryConcept)
            .slice(0, 2)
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
  ).withConfig({ runName: "gemini_decision_primary" });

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
  ).withConfig({ runName: "gemini_decision_refinement" });

  const passthroughRunnable = RunnableLambda.from((state: PipelineState) => state).withConfig({
    runName: "wish_refinement_passthrough",
  });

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
  const scrubPlaintextRunnable = RunnableLambda.from((state: PipelineState): ClassifiedWish => {
    if (state instanceof Error) throw state;
    return {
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
    };
  }).withConfig({ runName: "scrub_plaintext" });

  return RunnableSequence.from([
    prefilterRunnable,
    primaryDecisionRunnable,
    refinementBranch,
    scrubPlaintextRunnable,
  ]).withConfig({
    runName: "wish_classification_zdr",
    callbacks: [ZDR_NOOP_TRACER],
    tags: ["decision-2", "zdr"],
    metadata: {
      evaluatorVersion: EVALUATOR_VERSION,
      decisionModel: decisionsClient.model,
    },
  });
}

/**
 * Construye el chain editorial sobre `@langchain/core` para Gemini Helium.
 * Como solo recibe `MetricsPayload` agregado y k-anonimizado (cero texto individual),
 * hereda trazabilidad completa en LangSmith cuando `LANGSMITH_TRACING=true`.
 */
export function createEditorialChain({
  editorialClient,
  decisionModel,
}: {
  editorialClient: EditorialClient;
  decisionModel?: string;
}) {
  return RunnableLambda.from(async (metrics: MetricsPayload): Promise<EditorialSummary | null> => {
    if (metrics.status !== "published") return null;
    return editorialClient.summarize(metrics);
  }).withConfig({
    runName: "gemini_helium_editorial",
    tags: ["gemini-helium", "editorial"],
    metadata: {
      evaluatorVersion: EVALUATOR_VERSION,
      editorialModel: editorialClient.model,
      ...(decisionModel ? { decisionModel } : {}),
    },
  });
}

/**
 * Runnable de telemetría 100 % anónima tras cada lote de cola:
 * permite monitorizar rendimiento y tasa de refinamiento en LangSmith sin exponer jamás textos.
 */
const queueBatchTelemetryRunnable = RunnableLambda.from(
  (summary: {
    claimed: number;
    succeeded: number;
    prefiltered: number;
    retried: number;
    failed: number;
    refinedCount: number;
    avgCategoryConfidence: number;
    avgConceptConfidence: number;
  }) => summary,
).withConfig({
  runName: "decision_queue_batch_telemetry",
  tags: ["decision-2", "queue-telemetry"],
  metadata: { evaluatorVersion: EVALUATOR_VERSION },
});

/**
 * Procesa un micro-lote de la cola transaccional en Supabase:
 * 1. Reclama hasta `batchSize` deseos pendientes (`FOR UPDATE SKIP LOCKED`).
 * 2. Descifra cada deseo en RAM; un fallo de descifrado marca solo esa fila.
 * 3. Ejecuta `wishChain.batch(..., { maxConcurrency, returnExceptions: true })` para aislar errores.
 * 4. Libera inmediatamente el texto descifrado y persiste solo IDs cerrados o reintento con backoff.
 */
export async function processQueueBatch({
  classificationStore,
  decryptRow,
  decisionsClient,
  wishChain,
  config = {},
  telemetryConfig,
}: {
  classificationStore: ClassificationStore;
  decryptRow: (row: ClaimedWishRow) => string;
  decisionsClient: DecisionsClient;
  wishChain?: ReturnType<typeof createWishEvaluationChain>;
  config?: {
    batchSize?: number;
    maxConcurrency?: number;
    leaseSeconds?: number;
    maxAttempts?: number;
    validThreshold?: number;
    confidenceThreshold?: number;
    secondaryCategoryThreshold?: number;
    secondaryConceptThreshold?: number;
    evaluatorVersion?: number;
    retryBaseDelayMs?: number;
  };
  telemetryConfig?: RunnableConfig;
}): Promise<QueueBatchResult> {
  const {
    batchSize = 20,
    maxConcurrency = 6,
    leaseSeconds = 120,
    maxAttempts = 5,
    validThreshold = 0.25,
    confidenceThreshold = 0.55,
    secondaryCategoryThreshold = 0.2,
    secondaryConceptThreshold = 0.12,
    evaluatorVersion = EVALUATOR_VERSION,
    retryBaseDelayMs = 30_000,
  } = config;

  const claimed = await classificationStore.claimPending({
    limit: batchSize,
    leaseSeconds,
    evaluatorVersion,
    maxAttempts,
  });

  if (claimed.length === 0) {
    return { claimed: 0, succeeded: 0, prefiltered: 0, retried: 0, failed: 0 };
  }

  const chain =
    wishChain ??
    createWishEvaluationChain({
      decisionsClient,
      validThreshold,
      confidenceThreshold,
      secondaryCategoryThreshold,
      secondaryConceptThreshold,
    });

  const toClassifyRows: ClaimedWishRow[] = [];
  const toClassifyTexts: string[] = [];
  let succeeded = 0;
  let prefiltered = 0;
  let retried = 0;
  let failed = 0;
  let refinedCount = 0;
  let catConfSum = 0;
  let conceptConfSum = 0;
  let validCount = 0;

  for (const row of claimed) {
    try {
      const plaintext = decryptRow(row);
      toClassifyRows.push(row);
      toClassifyTexts.push(plaintext);
    } catch (error) {
      // Un ciphertext corrupto/inválido no es recuperable con reintentos: marcar como failed.
      await classificationStore.markRetry(row.withdrawal_hash, {
        nextAttemptAt: new Date().toISOString(),
        errorCode: extractSafeErrorCode(error),
        failed: true,
      });
      failed++;
    }
  }

  const batchOutcomes: Array<ClassifiedWish | unknown> = new Array(toClassifyTexts.length);
  try {
    if (toClassifyTexts.length > 0) {
      const limit = Math.max(1, Math.min(maxConcurrency, toClassifyTexts.length));
      let cursor = 0;
      const worker = async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= toClassifyTexts.length) return;
          const text = toClassifyTexts[idx];
          toClassifyTexts[idx] = "";
          try {
            batchOutcomes[idx] = await chain.invoke(text);
          } catch (error) {
            batchOutcomes[idx] = error instanceof Error ? error : new Error(String(error));
          }
        }
      };
      await Promise.all(Array.from({ length: limit }, () => worker()));
    }
  } finally {
    // Limpieza inmediata de referencias al texto descifrado en RAM.
    toClassifyTexts.length = 0;
  }

  for (let i = 0; i < toClassifyRows.length; i++) {
    const row = toClassifyRows[i];
    const outcome = batchOutcomes[i];

    if (outcome instanceof Error || !outcome || typeof outcome !== "object" || !("valid" in outcome)) {
      const isExhausted = row.attempts >= maxAttempts;
      const delayMs = computeBackoffMs(row.attempts, retryBaseDelayMs);
      await classificationStore.markRetry(row.withdrawal_hash, {
        nextAttemptAt: new Date(Date.now() + delayMs).toISOString(),
        errorCode: extractSafeErrorCode(outcome),
        failed: isExhausted,
      });
      if (isExhausted) failed++;
      else retried++;
      continue;
    }

    const classified = outcome as ClassifiedWish;
    await classificationStore.markClassified(row.withdrawal_hash, classified, {
      evaluatorVersion,
    });
    succeeded++;
    if (classified.prefiltered) prefiltered++;
    if (classified.valid) {
      validCount++;
      if (classified.refined) refinedCount++;
      if (typeof classified.categoryConfidence === "number") {
        catConfSum += classified.categoryConfidence;
      }
      if (typeof classified.conceptConfidence === "number") {
        conceptConfSum += classified.conceptConfidence;
      }
    }
  }

  if (claimed.length > 0) {
    await queueBatchTelemetryRunnable
      .invoke(
        {
          claimed: claimed.length,
          succeeded,
          prefiltered,
          retried,
          failed,
          refinedCount,
          avgCategoryConfidence: validCount > 0 ? Math.round((catConfSum / validCount) * 1000) / 1000 : 0,
          avgConceptConfidence: validCount > 0 ? Math.round((conceptConfSum / validCount) * 1000) / 1000 : 0,
        },
        telemetryConfig,
      )
      .catch(() => {});
  }

  return { claimed: claimed.length, succeeded, prefiltered, retried, failed };
}

/**
 * Recalcula y publica las métricas live a partir de las clasificaciones ya persistidas
 * en Supabase (0 llamadas a Gemini Decision 2).
 * Preserva el bloque editorial vigente de Gemini Helium; solo invoca a Helium de forma
 * inmediata la primera vez que se cruza `minWishesPublic` y todavía no existe titular.
 */
export async function syncLiveMetricsSnapshot({
  classificationStore,
  editorialClient,
  metricsStore,
  decisionModel,
  config,
  editorialConfig,
}: {
  classificationStore: ClassificationStore;
  editorialClient: EditorialClient;
  metricsStore: MetricsStore;
  decisionModel: string;
  config: {
    snapshotDate: string;
    timeZone?: string;
    minWishesPublic?: number;
    minBucketCount?: number;
    evaluatorVersion?: number;
  };
  editorialConfig?: RunnableConfig;
}): Promise<{
  record: SnapshotRecord;
  aggregates: AggregateStats;
  editorialGenerated: boolean;
}> {
  const {
    snapshotDate,
    timeZone = "Europe/Madrid",
    minWishesPublic = 20,
    minBucketCount = 3,
    evaluatorVersion = EVALUATOR_VERSION,
  } = config;

  const aggregates = await classificationStore.computeAggregates({
    evaluatorVersion,
    timeZone,
  });

  const generatedAt = new Date().toISOString();
  const baseMetrics = finalizeAggregateCounts(aggregates, {
    snapshotDate,
    generatedAt,
    minWishesPublic,
    minBucketCount,
    sampled: false,
  });

  let editorial: EditorialSummary | null = null;
  let editorialGenerated = false;

  if (baseMetrics.status === "published") {
    const existingToday = (await metricsStore.getByDate?.(snapshotDate)) ?? null;
    const preserved =
      existingToday?.payload?.editorial?.headline
        ? existingToday.payload.editorial
        : ((await metricsStore.getLatest?.())?.payload?.editorial ?? null);

    if (preserved && preserved.headline) {
      editorial = preserved;
    } else {
      const editorialChain = createEditorialChain({ editorialClient, decisionModel });
      editorial = await editorialChain.invoke(baseMetrics, editorialConfig);
      editorialGenerated = Boolean(editorial);
    }
  }

  const payload: MetricsPayload = { ...baseMetrics, editorial };
  const record: SnapshotRecord = {
    snapshot_date: snapshotDate,
    generated_at: generatedAt,
    status: payload.status,
    total_processed: payload.totalProcessed,
    valid_wishes: payload.validWishes,
    sampled: payload.sampled,
    decision_model: decisionModel,
    editorial_model: editorialClient.model,
    payload,
  };

  await metricsStore.upsert(record);
  return { record, aggregates, editorialGenerated };
}

/**
 * Ciclo editorial cada 3 horas: ejecuta exclusivamente Gemini Helium sobre los
 * agregados ya calculados en `public.deseos_clasificaciones` (0 llamadas a Decision 2).
 */
export async function runEditorialRefresh({
  classificationStore,
  editorialClient,
  metricsStore,
  decisionModel,
  config,
  editorialConfig,
}: {
  classificationStore: ClassificationStore;
  editorialClient: EditorialClient;
  metricsStore: MetricsStore;
  decisionModel: string;
  config: {
    snapshotDate: string;
    timeZone?: string;
    minWishesPublic?: number;
    minBucketCount?: number;
    evaluatorVersion?: number;
  };
  editorialConfig?: RunnableConfig;
}): Promise<{
  record: SnapshotRecord;
  aggregates: AggregateStats;
}> {
  const {
    snapshotDate,
    timeZone = "Europe/Madrid",
    minWishesPublic = 20,
    minBucketCount = 3,
    evaluatorVersion = EVALUATOR_VERSION,
  } = config;

  const aggregates = await classificationStore.computeAggregates({
    evaluatorVersion,
    timeZone,
  });

  const generatedAt = new Date().toISOString();
  const baseMetrics = finalizeAggregateCounts(aggregates, {
    snapshotDate,
    generatedAt,
    minWishesPublic,
    minBucketCount,
    sampled: false,
  });

  const editorialChain = createEditorialChain({ editorialClient, decisionModel });
  const editorial = await editorialChain.invoke(baseMetrics, editorialConfig);
  const payload: MetricsPayload = { ...baseMetrics, editorial };

  const record: SnapshotRecord = {
    snapshot_date: snapshotDate,
    generated_at: generatedAt,
    status: payload.status,
    total_processed: payload.totalProcessed,
    valid_wishes: payload.validWishes,
    sampled: payload.sampled,
    decision_model: decisionModel,
    editorial_model: editorialClient.model,
    payload,
  };

  await metricsStore.upsert(record);
  return { record, aggregates };
}

/**
 * Ejecuta el pipeline completo en streaming RAM-only (modo legado / pruebas de rescate):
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

  const editorialChain = createEditorialChain({
    editorialClient,
    decisionModel: decisionsClient.model,
  });

  const editorial = await editorialChain.invoke(baseMetrics);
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
