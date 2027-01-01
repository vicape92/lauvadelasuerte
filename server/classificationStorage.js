const HASH_RE = /^[a-f0-9]{64}$/;
const TAXONOMY_ID_RE = /^[a-z0-9_]{1,60}$/;
const SAFE_ERROR_RE = /[^A-Za-z0-9_.:/\- ]+/g;
const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function assertHash(value) {
  if (typeof value !== "string" || !HASH_RE.test(value)) {
    throw Error("withdrawal_hash inválido");
  }
  return value;
}

function assertIsoTs(value) {
  if (typeof value !== "string" || !ISO_TS_RE.test(value) || Number.isNaN(Date.parse(value))) {
    throw Error("Timestamp ISO inválido");
  }
  return value;
}

function sanitizeId(value, maxLen = 40) {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLen) return null;
  return TAXONOMY_ID_RE.test(value) ? value : null;
}

function sanitizeIdArray(values, maxLen = 40, maxItems = 4) {
  if (!Array.isArray(values)) return [];
  const out = [];
  const seen = new Set();
  for (const v of values) {
    const id = sanitizeId(v, maxLen);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function sanitizeConfidence(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
}

function sanitizeErrorCode(value) {
  if (typeof value !== "string" || !value.trim()) return "unknown_error";
  const cleaned = value.replace(SAFE_ERROR_RE, " ").replace(/\s+/g, " ").trim().slice(0, 110);
  return cleaned || "unknown_error";
}

function sanitizeCountMap(raw) {
  /** @type {Record<string, number>} */
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw)) {
    if (TAXONOMY_ID_RE.test(key) && typeof val === "number" && Number.isFinite(val) && val > 0) {
      out[key] = Math.trunc(val);
    }
  }
  return out;
}

function safeNonNegInt(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

function safeNonNegFloat(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Almacén en Supabase para la cola y clasificaciones estructuradas (`public.deseos_clasificaciones`).
 * Garantía de privacidad: jamás acepta ni persiste texto libre de deseos, únicamente
 * IDs validados del catálogo cerrado y códigos de error sanitizados.
 */
export function classificationStorage(env = process.env, request = fetch) {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = env;
  if (
    !/^https:\/\/[a-z0-9.-]+\/?$/.test(SUPABASE_URL ?? "") ||
    !SUPABASE_SECRET_KEY?.startsWith("sb_secret_")
  ) {
    throw Error("Revisa SUPABASE_URL y SUPABASE_SECRET_KEY");
  }

  const tableEndpoint = new URL("/rest/v1/deseos_clasificaciones", SUPABASE_URL);
  const claimRpcEndpoint = new URL("/rest/v1/rpc/claim_pending_deseos", SUPABASE_URL);
  const aggregateRpcEndpoint = new URL("/rest/v1/rpc/compute_deseos_aggregates", SUPABASE_URL);

  async function callSupabase(url, { method = "GET", body, extraHeaders = {}, timeoutMs = 15000 } = {}) {
    const headers = {
      apikey: SUPABASE_SECRET_KEY,
      Accept: "application/json",
      ...extraHeaders,
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await request(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw Error("Supabase classifications HTTP " + response.status);
    }
    if (response.status === 204) return undefined;
    const text = await response.text();
    return text ? JSON.parse(text) : undefined;
  }

  return {
    async claimPending({
      limit = 20,
      leaseSeconds = 120,
      evaluatorVersion = 3,
      maxAttempts = 5,
    } = {}) {
      const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(100, limit)) : 20;
      const safeLease = Number.isInteger(leaseSeconds) ? Math.max(15, Math.min(900, leaseSeconds)) : 120;
      const safeVersion = Number.isInteger(evaluatorVersion) && evaluatorVersion >= 1 ? evaluatorVersion : 3;
      const safeMaxAttempts = Number.isInteger(maxAttempts) ? Math.max(1, Math.min(20, maxAttempts)) : 5;

      const rows = await callSupabase(claimRpcEndpoint, {
        method: "POST",
        body: {
          p_limit: safeLimit,
          p_lease_seconds: safeLease,
          p_evaluator_version: safeVersion,
          p_max_attempts: safeMaxAttempts,
        },
      });
      if (!Array.isArray(rows)) return [];
      return rows.filter(
        (r) =>
          r &&
          typeof r.withdrawal_hash === "string" &&
          HASH_RE.test(r.withdrawal_hash) &&
          typeof r.ciphertext === "string" &&
          typeof r.consent === "string",
      );
    },

    async markClassified(withdrawalHash, classified, { evaluatorVersion = 3, nowIso = new Date().toISOString() } = {}) {
      const hash = assertHash(withdrawalHash);
      const ts = assertIsoTs(nowIso);
      const valid = Boolean(classified?.valid);
      const patch = {
        status: "done",
        evaluator_version: Number.isInteger(evaluatorVersion) && evaluatorVersion >= 1 ? evaluatorVersion : 3,
        lease_expires_at: null,
        classified_at: ts,
        last_error: null,
        valid,
        prefiltered: Boolean(classified?.prefiltered),
        primary_category: valid ? sanitizeId(classified?.primaryCategory, 40) : null,
        secondary_categories: valid ? sanitizeIdArray(classified?.secondaryCategories, 40, 4) : [],
        primary_concept: valid ? sanitizeId(classified?.primaryConcept, 60) : null,
        secondary_concepts: valid ? sanitizeIdArray(classified?.secondaryConcepts, 60, 4) : [],
        emotion: valid ? sanitizeId(classified?.emotion, 40) : null,
        recipient: valid ? sanitizeId(classified?.recipient, 40) : null,
        nature: valid ? sanitizeId(classified?.nature, 40) : null,
        concrete: valid ? Boolean(classified?.concrete) : false,
        gratitude: valid ? Boolean(classified?.gratitude) : false,
        resilience: valid ? Boolean(classified?.resilience) : false,
        humor: valid ? Boolean(classified?.humor) : false,
        refined: valid ? Boolean(classified?.refined) : false,
        category_confidence: valid ? sanitizeConfidence(classified?.categoryConfidence) : null,
        concept_confidence: valid ? sanitizeConfidence(classified?.conceptConfidence) : null,
        updated_at: ts,
      };

      const url = new URL(tableEndpoint);
      url.search = new URLSearchParams({ withdrawal_hash: "eq." + hash });
      await callSupabase(url, {
        method: "PATCH",
        body: patch,
        extraHeaders: { Prefer: "return=minimal" },
      });
    },

    async markRetry(
      withdrawalHash,
      {
        nextAttemptAt = new Date(Date.now() + 30_000).toISOString(),
        errorCode = "retryable_error",
        failed = false,
        nowIso = new Date().toISOString(),
      } = {},
    ) {
      const hash = assertHash(withdrawalHash);
      const ts = assertIsoTs(nowIso);
      const nextTs = assertIsoTs(nextAttemptAt);

      const url = new URL(tableEndpoint);
      url.search = new URLSearchParams({ withdrawal_hash: "eq." + hash });
      await callSupabase(url, {
        method: "PATCH",
        body: {
          status: failed ? "failed" : "pending",
          lease_expires_at: null,
          next_attempt_at: nextTs,
          last_error: sanitizeErrorCode(errorCode),
          updated_at: ts,
        },
        extraHeaders: { Prefer: "return=minimal" },
      });
    },

    async computeAggregates({ evaluatorVersion = 3, timeZone = "Europe/Madrid" } = {}) {
      const safeVersion = Number.isInteger(evaluatorVersion) && evaluatorVersion >= 1 ? evaluatorVersion : 3;
      const safeTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : "Europe/Madrid";

      const raw = await callSupabase(aggregateRpcEndpoint, {
        method: "POST",
        body: {
          p_evaluator_version: safeVersion,
          p_time_zone: safeTz,
        },
      });

      const data = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      return {
        totalProcessed: safeNonNegInt(data.totalProcessed),
        validWishes: safeNonNegInt(data.validWishes),
        discardedWishes: safeNonNegInt(data.discardedWishes),
        refinedWishes: safeNonNegInt(data.refinedWishes),
        catConfidenceSum: safeNonNegFloat(data.catConfidenceSum),
        conceptConfidenceSum: safeNonNegFloat(data.conceptConfidenceSum),
        concreteCount: safeNonNegInt(data.concreteCount),
        gratitudeCount: safeNonNegInt(data.gratitudeCount),
        resilienceCount: safeNonNegInt(data.resilienceCount),
        humorCount: safeNonNegInt(data.humorCount),
        primaryCategoryCounts: sanitizeCountMap(data.primaryCategoryCounts),
        presenceCategoryCounts: sanitizeCountMap(data.presenceCategoryCounts),
        conceptCounts: sanitizeCountMap(data.conceptCounts),
        emotionCounts: sanitizeCountMap(data.emotionCounts),
        recipientCounts: sanitizeCountMap(data.recipientCounts),
        natureCounts: sanitizeCountMap(data.natureCounts),
        classifiedToday: safeNonNegInt(data.classifiedToday),
        pendingCount: safeNonNegInt(data.pendingCount),
        processingCount: safeNonNegInt(data.processingCount),
        failedCount: safeNonNegInt(data.failedCount),
      };
    },
  };
}
