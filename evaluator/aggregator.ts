import {
  CATEGORY_MAP,
  CONCEPT_MAP,
  EMOTION_MAP,
  NATURE_MAP,
  RECIPIENT_MAP,
  WISH_CATEGORIES,
  WISH_EMOTIONS,
  WISH_NATURES,
  WISH_RECIPIENTS,
} from "./taxonomy.ts";

export interface ClassifiedWish {
  readonly valid: boolean;
  readonly prefiltered?: boolean;
  readonly primaryCategory?: string;
  readonly secondaryCategories?: readonly string[];
  readonly primaryConcept?: string;
  readonly secondaryConcepts?: readonly string[];
  readonly emotion?: string;
  readonly recipient?: string;
  readonly nature?: string;
  readonly concrete?: boolean;
  readonly gratitude?: boolean;
  readonly resilience?: boolean;
  readonly humor?: boolean;
  readonly refined?: boolean;
  readonly categoryConfidence?: number;
  readonly conceptConfidence?: number;
}

export interface RankedCategoryMetric {
  readonly id: string;
  readonly label: string;
  readonly primaryCount: number;
  readonly primaryPct: number;
  readonly totalPresenceCount: number;
  readonly totalPresencePct: number;
}

export interface ConceptMetric {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly count: number;
  readonly pct: number;
  readonly tier: 1 | 2 | 3 | 4;
}

export interface DistributionItem {
  readonly id: string;
  readonly label: string;
  readonly count: number;
  readonly pct: number;
}

export interface EditorialSummary {
  readonly headline: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly source: "gemini-helium" | "deterministic-fallback";
  readonly generatedAt?: string;
}

export interface RawAggregateCounts {
  readonly totalProcessed: number;
  readonly validWishes: number;
  readonly discardedWishes: number;
  readonly refinedWishes: number;
  readonly catConfidenceSum: number;
  readonly conceptConfidenceSum: number;
  readonly concreteCount: number;
  readonly gratitudeCount: number;
  readonly resilienceCount: number;
  readonly humorCount: number;
  readonly primaryCategoryCounts: Readonly<Record<string, number>>;
  readonly presenceCategoryCounts: Readonly<Record<string, number>>;
  readonly conceptCounts: Readonly<Record<string, number>>;
  readonly emotionCounts: Readonly<Record<string, number>>;
  readonly recipientCounts: Readonly<Record<string, number>>;
  readonly natureCounts: Readonly<Record<string, number>>;
}

export interface FinalizeMetricsOptions {
  readonly snapshotDate: string;
  readonly generatedAt?: string;
  readonly minWishesPublic?: number;
  readonly minBucketCount?: number;
  readonly sampled?: boolean;
}

export interface MetricsPayload {
  readonly schemaVersion: 1;
  readonly evaluatorVersion?: number;
  readonly snapshotDate: string;
  readonly generatedAt: string;
  readonly status: "published" | "collecting";
  readonly minWishesPublic: number;
  readonly minBucketCount: number;
  readonly totalProcessed: number;
  readonly validWishes: number;
  readonly discardedWishes: number;
  readonly refinedWishes: number;
  readonly sampled: boolean;
  readonly avgCategoryConfidence: number;
  readonly avgConceptConfidence: number;
  readonly top10: readonly RankedCategoryMetric[];
  readonly concepts: readonly ConceptMetric[];
  readonly emotions: readonly DistributionItem[];
  readonly recipients: readonly DistributionItem[];
  readonly natures: readonly DistributionItem[];
  readonly intentRates: {
    readonly concretePct: number;
    readonly genericPct: number;
    readonly gratitudePct: number;
    readonly resiliencePct: number;
    readonly humorPct: number;
  };
  readonly editorial: EditorialSummary | null;
}

export interface SnapshotRecord {
  readonly snapshot_date: string;
  readonly generated_at: string;
  readonly status: "published" | "collecting";
  readonly total_processed: number;
  readonly valid_wishes: number;
  readonly sampled: boolean;
  readonly decision_model: string;
  readonly editorial_model: string;
  readonly payload: MetricsPayload;
}

function pct(count: number, total: number): number {
  if (total <= 0 || count <= 0) return 0;
  return Math.round((count / total) * 1000) / 10;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function mapToRecord(map: Map<string, number>): Record<string, number> {
  return Object.fromEntries(map.entries());
}

export const EVALUATOR_VERSION = 3;

/**
 * Materializa un `MetricsPayload` público aplicando k-anonymity (`minWishesPublic`,
 * `minBucketCount`), porcentajes, ordenación determinista y tiers de conceptos a partir
 * de contadores brutos (procedentes tanto de SQL `compute_deseos_aggregates` como del
 * acumulador en memoria).
 */
export function finalizeAggregateCounts(
  counts: RawAggregateCounts,
  {
    snapshotDate,
    generatedAt = new Date().toISOString(),
    minWishesPublic = 20,
    minBucketCount = 3,
    sampled = false,
  }: FinalizeMetricsOptions,
): MetricsPayload {
  const {
    totalProcessed,
    validWishes,
    discardedWishes,
    refinedWishes,
    catConfidenceSum,
    conceptConfidenceSum,
    concreteCount,
    gratitudeCount,
    resilienceCount,
    humorCount,
    primaryCategoryCounts,
    presenceCategoryCounts,
    conceptCounts,
    emotionCounts,
    recipientCounts,
    natureCounts,
  } = counts;

  const published = validWishes >= minWishesPublic;
  const status: "published" | "collecting" = published ? "published" : "collecting";

  if (!published) {
    return {
      schemaVersion: 1,
      evaluatorVersion: EVALUATOR_VERSION,
      snapshotDate,
      generatedAt,
      status,
      minWishesPublic,
      minBucketCount,
      totalProcessed,
      validWishes,
      discardedWishes,
      refinedWishes,
      sampled,
      avgCategoryConfidence: validWishes > 0 ? round3(catConfidenceSum / validWishes) : 0,
      avgConceptConfidence: validWishes > 0 ? round3(conceptConfidenceSum / validWishes) : 0,
      top10: [],
      concepts: [],
      emotions: [],
      recipients: [],
      natures: [],
      intentRates: {
        concretePct: 0,
        genericPct: 0,
        gratitudePct: 0,
        resiliencePct: 0,
        humorPct: 0,
      },
      editorial: null,
    };
  }

  const top10: RankedCategoryMetric[] = WISH_CATEGORIES.map((cat) => {
    const primaryCount = primaryCategoryCounts[cat.id] ?? 0;
    const totalPresenceCount = presenceCategoryCounts[cat.id] ?? 0;
    return {
      id: cat.id,
      label: cat.label,
      primaryCount,
      primaryPct: pct(primaryCount, validWishes),
      totalPresenceCount,
      totalPresencePct: pct(totalPresenceCount, validWishes),
    };
  })
    .filter((row) => row.totalPresenceCount >= minBucketCount)
    .sort(
      (a, b) =>
        b.primaryCount - a.primaryCount ||
        b.totalPresenceCount - a.totalPresenceCount ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 10);

  const rawConcepts = Object.entries(conceptCounts)
    .filter(([id, count]) => CONCEPT_MAP.has(id) && count >= minBucketCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 24);

  const maxConceptCount = rawConcepts[0]?.[1] ?? 1;
  const concepts: ConceptMetric[] = rawConcepts.map(([id, count]) => {
    const def = CONCEPT_MAP.get(id)!;
    const ratio = count / maxConceptCount;
    const tier: 1 | 2 | 3 | 4 =
      ratio >= 0.72 ? 1 : ratio >= 0.45 ? 2 : ratio >= 0.25 ? 3 : 4;
    return {
      id: def.id,
      label: def.label,
      category: def.category,
      count,
      pct: pct(count, validWishes),
      tier,
    };
  });

  const buildDist = (
    defs: readonly { id: string; label: string }[],
    distCounts: Readonly<Record<string, number>>,
  ): DistributionItem[] =>
    defs
      .map((def) => {
        const count = distCounts[def.id] ?? 0;
        return { id: def.id, label: def.label, count, pct: pct(count, validWishes) };
      })
      .filter((item) => item.count >= minBucketCount)
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

  const concretePct = pct(concreteCount, validWishes);

  return {
    schemaVersion: 1,
    evaluatorVersion: EVALUATOR_VERSION,
    snapshotDate,
    generatedAt,
    status,
    minWishesPublic,
    minBucketCount,
    totalProcessed,
    validWishes,
    discardedWishes,
    refinedWishes,
    sampled,
    avgCategoryConfidence: round3(catConfidenceSum / validWishes),
    avgConceptConfidence: round3(conceptConfidenceSum / validWishes),
    top10,
    concepts,
    emotions: buildDist(WISH_EMOTIONS, emotionCounts),
    recipients: buildDist(WISH_RECIPIENTS, recipientCounts),
    natures: buildDist(WISH_NATURES, natureCounts),
    intentRates: {
      concretePct,
      genericPct: Math.round((100 - concretePct) * 10) / 10,
      gratitudePct: pct(gratitudeCount, validWishes),
      resiliencePct: pct(resilienceCount, validWishes),
      humorPct: pct(humorCount, validWishes),
    },
    editorial: null,
  };
}

/**
 * Acumulador en memoria constante O(1): mantiene únicamente contadores numéricos
 * agregados para el catálogo cerrado y nunca almacena texto de deseos.
 */
export function createMetricsAccumulator() {
  let totalProcessed = 0;
  let validWishes = 0;
  let discardedWishes = 0;
  let refinedWishes = 0;
  let catConfidenceSum = 0;
  let conceptConfidenceSum = 0;

  let concreteCount = 0;
  let gratitudeCount = 0;
  let resilienceCount = 0;
  let humorCount = 0;

  const primaryCategoryCounts = new Map<string, number>();
  const presenceCategoryCounts = new Map<string, number>();
  const conceptCounts = new Map<string, number>();
  const emotionCounts = new Map<string, number>();
  const recipientCounts = new Map<string, number>();
  const natureCounts = new Map<string, number>();

  return {
    record(item: ClassifiedWish): void {
      totalProcessed++;
      if (!item.valid) {
        discardedWishes++;
        return;
      }

      validWishes++;
      if (item.refined) refinedWishes++;
      if (typeof item.categoryConfidence === "number" && Number.isFinite(item.categoryConfidence)) {
        catConfidenceSum += item.categoryConfidence;
      }
      if (typeof item.conceptConfidence === "number" && Number.isFinite(item.conceptConfidence)) {
        conceptConfidenceSum += item.conceptConfidence;
      }

      const seenCategories = new Set<string>();
      if (item.primaryCategory && CATEGORY_MAP.has(item.primaryCategory)) {
        increment(primaryCategoryCounts, item.primaryCategory);
        seenCategories.add(item.primaryCategory);
      }
      for (const sec of item.secondaryCategories ?? []) {
        if (CATEGORY_MAP.has(sec)) seenCategories.add(sec);
      }
      for (const catId of seenCategories) {
        increment(presenceCategoryCounts, catId);
      }

      const seenConcepts = new Set<string>();
      if (item.primaryConcept && CONCEPT_MAP.has(item.primaryConcept)) {
        seenConcepts.add(item.primaryConcept);
      }
      for (const sec of item.secondaryConcepts ?? []) {
        if (CONCEPT_MAP.has(sec)) seenConcepts.add(sec);
      }
      for (const conceptId of seenConcepts) {
        increment(conceptCounts, conceptId);
      }

      if (item.emotion && EMOTION_MAP.has(item.emotion)) {
        increment(emotionCounts, item.emotion);
      }
      if (item.recipient && RECIPIENT_MAP.has(item.recipient)) {
        increment(recipientCounts, item.recipient);
      }
      if (item.nature && NATURE_MAP.has(item.nature)) {
        increment(natureCounts, item.nature);
      }

      if (item.concrete) concreteCount++;
      if (item.gratitude) gratitudeCount++;
      if (item.resilience) resilienceCount++;
      if (item.humor) humorCount++;
    },

    getCounts() {
      return { totalProcessed, validWishes, discardedWishes, refinedWishes };
    },

    getRawCounts(): RawAggregateCounts {
      return {
        totalProcessed,
        validWishes,
        discardedWishes,
        refinedWishes,
        catConfidenceSum,
        conceptConfidenceSum,
        concreteCount,
        gratitudeCount,
        resilienceCount,
        humorCount,
        primaryCategoryCounts: mapToRecord(primaryCategoryCounts),
        presenceCategoryCounts: mapToRecord(presenceCategoryCounts),
        conceptCounts: mapToRecord(conceptCounts),
        emotionCounts: mapToRecord(emotionCounts),
        recipientCounts: mapToRecord(recipientCounts),
        natureCounts: mapToRecord(natureCounts),
      };
    },

    finalize(options: FinalizeMetricsOptions): MetricsPayload {
      return finalizeAggregateCounts(this.getRawCounts(), options);
    },
  };
}

/**
 * Fallback editorial en tono humano si Gemini Helium no está disponible.
 * Se construye exclusivamente a partir de las tendencias agregadas.
 */
export function buildDeterministicEditorialFallback(
  metrics: MetricsPayload,
  generatedAt = new Date().toISOString(),
): EditorialSummary {
  const leader = metrics.top10[0];
  const second = metrics.top10[1];
  const topEmotion = metrics.emotions[0];
  const topConcept = metrics.concepts[0];
  const topRecipient = metrics.recipients[0];

  const headline =
    leader && second
      ? `Así empezamos 2027 en España: con la mirada puesta en ${leader.label.toLowerCase()} y ${second.label.toLowerCase()}`
      : leader
        ? `Así empezamos 2027 en España: poniendo por delante ${leader.label.toLowerCase()}`
        : "Así empezamos 2027 en España: con ganas de cuidar lo que de verdad importa";

  const summaryParts: string[] = [];
  if (leader && topEmotion) {
    summaryParts.push(
      `Cuando nos toca pedir un deseo para los nuestros, en España volvemos siempre a lo esencial: ${leader.label.toLowerCase()} marca el compás de un año que arranca con un tono claro de ${topEmotion.label.toLowerCase()}.`,
    );
  } else {
    summaryParts.push(
      "Cuando nos toca pedir un deseo para los nuestros, en España volvemos a lo esencial y a las ganas de compartir lo bueno con quienes más queremos.",
    );
  }

  summaryParts.push(
    metrics.intentRates.concretePct >= 50
      ? "Más allá de las frases de siempre, este año pesan los planes reales y las ganas de dar pasos concretos."
      : "Por encima de grandes listas de propósitos, mandan el cariño cotidiano, la cercanía y el deseo de estar bien juntos.",
  );

  const highlights: string[] = [];
  if (topConcept) {
    highlights.push(
      `«${topConcept.label}» es la idea que más se repite cuando pensamos en lo que queremos para 2027.`,
    );
  }
  if (topRecipient) {
    const cleanRecipient = topRecipient.label.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase();
    highlights.push(
      `El foco está puesto en las personas cercanas (${cleanRecipient}), cuidando los vínculos por encima de lo material.`,
    );
  }
  if (metrics.intentRates.gratitudePct >= metrics.intentRates.humorPct) {
    highlights.push(
      "La gratitud y las ganas de dejar atrás lo difícil se sienten con fuerza entre quienes comparten su uva.",
    );
  } else {
    highlights.push(
      "El buen humor, los brindis y las ganas de disfrutar sin complicaciones ponen la nota más luminosa al estreno del año.",
    );
  }

  return {
    headline,
    summary: summaryParts.join(" "),
    highlights: highlights.slice(0, 3),
    source: "deterministic-fallback",
    generatedAt,
  };
}
