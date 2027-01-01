import { storage } from "../server/storage.js";
import { metricsStorage } from "../server/metricsStorage.js";
import { classificationStorage } from "../server/classificationStorage.js";
import { EVALUATOR_VERSION } from "./aggregator.ts";
import { createGoogleAIClients } from "./geminiClient.ts";
import {
  createWishEvaluationChain,
  processQueueBatch,
  runEditorialRefresh,
  syncLiveMetricsSnapshot,
} from "./pipeline.ts";
import {
  assertIsoDate,
  computeNextRun,
  getLocalDateTimeParts,
  isWithinEvaluationWindow,
} from "./scheduler.ts";

function parseIntEnv(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

function parseFloatEnv(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function loadConfig(env = process.env) {
  return {
    endDate: assertIsoDate(env.EVAL_END_DATE || "2027-01-05"),
    timeZone: env.EVAL_TIMEZONE || "Europe/Madrid",
    intervalHours: parseIntEnv(env.EVAL_INTERVAL_HOURS, 3, 1, 24),
    hour: parseIntEnv(env.EVAL_HOUR, 4, 0, 23),
    minute: parseIntEnv(env.EVAL_MINUTE, 0, 0, 59),
    runOnStartupIfMissing: (env.EVAL_RUN_ON_STARTUP_IF_MISSING ?? "true") !== "false",
    minWishesPublic: parseIntEnv(env.EVAL_MIN_WISHES_PUBLIC, 20, 1, 100000),
    minBucketCount: parseIntEnv(env.EVAL_MIN_BUCKET_COUNT, 3, 1, 10000),
    validThreshold: parseFloatEnv(env.EVAL_VALID_THRESHOLD, 0.25, 0.01, 0.99),
    confidenceThreshold: parseFloatEnv(env.EVAL_CONFIDENCE_THRESHOLD, 0.55, 0.1, 0.99),
    batchSize: parseIntEnv(env.EVAL_BATCH_SIZE, 20, 1, 100),
    maxConcurrency: parseIntEnv(env.EVAL_MAX_CONCURRENCY, 6, 1, 32),
    queuePollMs: parseIntEnv(env.EVAL_QUEUE_POLL_MS, 2000, 500, 60000),
    queueIdleMs: parseIntEnv(env.EVAL_QUEUE_IDLE_MS, 10000, 1000, 120000),
    metricsThrottleMs: parseIntEnv(env.EVAL_METRICS_THROTTLE_MS, 5000, 1000, 300000),
    reconcileMs: parseIntEnv(env.EVAL_RECONCILE_MS, 60000, 5000, 600000),
    leaseSeconds: parseIntEnv(env.EVAL_QUEUE_LEASE_SECONDS, 120, 15, 900),
    maxAttempts: parseIntEnv(env.EVAL_QUEUE_MAX_ATTEMPTS, 5, 1, 20),
    maxDailyDecisions: parseIntEnv(env.EVAL_MAX_DAILY_DECISIONS, 20000, 1, 5000000),
  };
}

function heapMb(): number {
  return Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const once = args.has("--once") || process.env.EVAL_ONCE === "true";
  const queueOnce = args.has("--queue-once");
  const editorialOnce = args.has("--editorial-once");
  const force = args.has("--force") || process.env.EVAL_FORCE === "true";

  const cfg = loadConfig(process.env);
  const deseosDb = storage(process.env);
  const metricsDb = metricsStorage(process.env);
  const classificationDb = classificationStorage(process.env);
  const { decisionsClient, editorialClient } = createGoogleAIClients();
  const wishChain = createWishEvaluationChain({
    decisionsClient,
    validThreshold: cfg.validThreshold,
    confidenceThreshold: cfg.confidenceThreshold,
  });

  let stopping = false;
  let editorialTimer: ReturnType<typeof setTimeout> | undefined;
  let queueTimer: ReturnType<typeof setTimeout> | undefined;
  let inflightQueue: Promise<void> | null = null;
  let metricsWriteChain: Promise<void> = Promise.resolve();

  let currentBudgetDay = getLocalDateTimeParts(new Date(), cfg.timeZone).dateStr;
  let dailyClassified = 0;
  let budgetInitialized = false;
  let budgetWarnedDay = "";

  let metricsDirty = false;
  let lastMetricsSyncMs = 0;
  let lastReconcileMs = 0;
  let lastSyncedTotal = -1;
  let lastSyncedValid = -1;

  // Serializa las escrituras en `deseos_metricas` para impedir carreras entre
  // la actualización live de métricas y la regeneración editorial cada 3 h.
  function withMetricsWriteLock<T>(task: () => Promise<T>): Promise<T> {
    const next = metricsWriteChain.then(task, task);
    metricsWriteChain = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  function currentLocalDate(): string {
    const dateStr = getLocalDateTimeParts(new Date(), cfg.timeZone).dateStr;
    if (dateStr !== currentBudgetDay) {
      currentBudgetDay = dateStr;
      dailyClassified = 0;
      budgetInitialized = false;
      budgetWarnedDay = "";
    }
    return dateStr;
  }

  async function ensureDailyBudgetLoaded(): Promise<void> {
    if (budgetInitialized) return;
    const agg = await classificationDb.computeAggregates({
      evaluatorVersion: EVALUATOR_VERSION,
      timeZone: cfg.timeZone,
    });
    dailyClassified = agg.classifiedToday;
    lastReconcileMs = Date.now();
    budgetInitialized = true;
  }

  async function syncMetrics(snapshotDate: string, reason: string): Promise<void> {
    await withMetricsWriteLock(async () => {
      const started = Date.now();
      const { record, aggregates, editorialGenerated } = await syncLiveMetricsSnapshot({
        classificationStore: classificationDb,
        editorialClient,
        metricsStore: metricsDb,
        decisionModel: decisionsClient.model,
        config: {
          snapshotDate,
          timeZone: cfg.timeZone,
          minWishesPublic: cfg.minWishesPublic,
          minBucketCount: cfg.minBucketCount,
          evaluatorVersion: EVALUATOR_VERSION,
        },
      });
      lastMetricsSyncMs = Date.now();
      lastReconcileMs = lastMetricsSyncMs;
      metricsDirty = false;
      lastSyncedTotal = aggregates.totalProcessed;
      lastSyncedValid = aggregates.validWishes;
      dailyClassified = Math.max(dailyClassified, aggregates.classifiedToday);
      budgetInitialized = true;

      const elapsedMs = Date.now() - started;
      console.log(
        `[evaluador] Métricas live actualizadas (${reason}) ${record.snapshot_date}: status=${record.status}, procesados=${record.total_processed}, válidos=${record.valid_wishes}, pendientes=${aggregates.pendingCount}, editorialGenerado=${editorialGenerated}, duración=${elapsedMs}ms, heap=${heapMb()}MB`,
      );
    });
  }

  async function executeEditorialForDate(snapshotDate: string, reason: string): Promise<void> {
    if (stopping) return;
    await withMetricsWriteLock(async () => {
      const started = Date.now();
      if (!force && reason === "startup") {
        const existing = await metricsDb.getByDate(snapshotDate);
        if (existing) {
          const version = existing.payload?.evaluatorVersion ?? 1;
          const editorialTs = existing.payload?.editorial?.generatedAt ?? existing.generated_at ?? "";
          const generatedMs = Date.parse(editorialTs);
          const ageMs = Number.isFinite(generatedMs) ? Date.now() - generatedMs : Infinity;
          const staleMs = cfg.intervalHours * 3600000;
          if (
            version >= EVALUATOR_VERSION &&
            ageMs < staleMs &&
            (existing.status !== "published" || Boolean(existing.payload?.editorial?.headline))
          ) {
            lastSyncedTotal = existing.total_processed;
            lastSyncedValid = existing.valid_wishes;
            console.log(
              `[evaluador] Editorial ${snapshotDate} reciente (v${version}, hace ${Math.round(ageMs / 60000)} min, ${existing.valid_wishes} válidos); se omite regeneración inicial.`,
            );
            return;
          }
        }
      }

      console.log(
        `[evaluador] Ejecutando ciclo editorial Helium (${reason}) para ${snapshotDate} [v${EVALUATOR_VERSION}, 0 llamadas a Decision 2]`,
      );

      const { record, aggregates } = await runEditorialRefresh({
        classificationStore: classificationDb,
        editorialClient,
        metricsStore: metricsDb,
        decisionModel: decisionsClient.model,
        config: {
          snapshotDate,
          timeZone: cfg.timeZone,
          minWishesPublic: cfg.minWishesPublic,
          minBucketCount: cfg.minBucketCount,
          evaluatorVersion: EVALUATOR_VERSION,
        },
      });

      lastMetricsSyncMs = Date.now();
      lastReconcileMs = lastMetricsSyncMs;
      metricsDirty = false;
      lastSyncedTotal = aggregates.totalProcessed;
      lastSyncedValid = aggregates.validWishes;
      dailyClassified = Math.max(dailyClassified, aggregates.classifiedToday);
      budgetInitialized = true;

      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `[evaluador] Editorial ${record.snapshot_date} guardado: status=${record.status}, válidos=${record.valid_wishes}, fuente=${record.payload.editorial?.source ?? "none"}, duración=${elapsedSec}s, heap=${heapMb()}MB`,
      );
    });
  }

  async function drainQueueOnce(maxBatches = 500): Promise<number> {
    let totalSucceeded = 0;
    for (let i = 0; i < maxBatches; i++) {
      if (stopping) break;
      const today = currentLocalDate();
      if (!force && !isWithinEvaluationWindow(today, cfg.endDate)) break;
      await ensureDailyBudgetLoaded();
      const remaining = cfg.maxDailyDecisions - dailyClassified;
      if (remaining <= 0) {
        if (budgetWarnedDay !== today) {
          budgetWarnedDay = today;
          console.warn(
            `[evaluador] Tope diario de decisiones alcanzado (${cfg.maxDailyDecisions}); los deseos nuevos quedan en cola hasta el siguiente día.`,
          );
        }
        break;
      }

      const res = await processQueueBatch({
        classificationStore: classificationDb,
        decryptRow: deseosDb.decryptRow,
        decisionsClient,
        wishChain,
        config: {
          batchSize: Math.min(cfg.batchSize, remaining),
          maxConcurrency: cfg.maxConcurrency,
          leaseSeconds: cfg.leaseSeconds,
          maxAttempts: cfg.maxAttempts,
          evaluatorVersion: EVALUATOR_VERSION,
        },
      });

      if (res.claimed === 0) break;
      const apiConsumed = Math.max(0, res.succeeded - res.prefiltered);
      dailyClassified += apiConsumed;
      totalSucceeded += res.succeeded;
      if (res.succeeded > 0) metricsDirty = true;

      console.log(
        `[evaluador] Lote cola procesado: reclamados=${res.claimed}, clasificados=${res.succeeded}, prefiltrados=${res.prefiltered}, reintento=${res.retried}, fallidos=${res.failed}, heap=${heapMb()}MB`,
      );
    }
    return totalSucceeded;
  }

  const today = currentLocalDate();

  if (once || queueOnce || editorialOnce) {
    if (!force && !isWithinEvaluationWindow(today, cfg.endDate)) {
      console.log(
        `[evaluador] Fecha actual (${today}) posterior al límite (${cfg.endDate}). Usa --force para ejecutar manualmente.`,
      );
      return;
    }
    if (editorialOnce) {
      await executeEditorialForDate(today, "manual-editorial");
      return;
    }
    if (queueOnce) {
      await drainQueueOnce();
      await syncMetrics(today, "manual-queue");
      return;
    }
    await drainQueueOnce();
    await executeEditorialForDate(today, "manual");
    return;
  }

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      if (editorialTimer) clearTimeout(editorialTimer);
      if (queueTimer) clearTimeout(queueTimer);
      console.log(`[evaluador] Señal ${signal} recibida; esperando cierre limpio del lote actual.`);
      Promise.allSettled([inflightQueue, metricsWriteChain]).finally(() => {
        process.exit(0);
      });
    });
  }

  // Arranque inicial: drena cola pendiente y asegura snapshot/editorial vigente.
  if (isWithinEvaluationWindow(today, cfg.endDate)) {
    try {
      const drained = await drainQueueOnce(50);
      if (cfg.runOnStartupIfMissing) {
        await executeEditorialForDate(today, "startup");
      }
      if (drained > 0 || metricsDirty) {
        await syncMetrics(today, "startup-drain");
      }
    } catch (error) {
      console.error(
        "[evaluador] Error en arranque inicial (el worker continuará en bucle):",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  // Bucle 1: Worker continuo de la cola de Gemini Decision 2 + sincronización live de métricas.
  let currentPollDelayMs = cfg.queuePollMs;

  function scheduleQueueTick(delayMs: number) {
    if (stopping) return;
    queueTimer = setTimeout(() => {
      if (stopping) return;
      inflightQueue = runQueueTick().finally(() => {
        inflightQueue = null;
        if (!stopping) scheduleQueueTick(currentPollDelayMs);
      });
    }, delayMs);
  }

  async function runQueueTick(): Promise<void> {
    const localDate = currentLocalDate();
    if (!isWithinEvaluationWindow(localDate, cfg.endDate)) {
      currentPollDelayMs = cfg.queueIdleMs;
      return;
    }

    try {
      await ensureDailyBudgetLoaded();
      const remaining = cfg.maxDailyDecisions - dailyClassified;

      let processedAny = false;
      if (remaining > 0) {
        const res = await processQueueBatch({
          classificationStore: classificationDb,
          decryptRow: deseosDb.decryptRow,
          decisionsClient,
          wishChain,
          config: {
            batchSize: Math.min(cfg.batchSize, remaining),
            maxConcurrency: cfg.maxConcurrency,
            leaseSeconds: cfg.leaseSeconds,
            maxAttempts: cfg.maxAttempts,
            evaluatorVersion: EVALUATOR_VERSION,
          },
        });

        if (res.claimed > 0) {
          processedAny = true;
          dailyClassified += Math.max(0, res.succeeded - res.prefiltered);
          if (res.succeeded > 0) metricsDirty = true;
          console.log(
            `[evaluador] Cola: reclamados=${res.claimed}, ok=${res.succeeded}, prefiltrados=${res.prefiltered}, reintento=${res.retried}, fallidos=${res.failed}`,
          );
        }
      } else if (budgetWarnedDay !== localDate) {
        budgetWarnedDay = localDate;
        console.warn(
          `[evaluador] Tope diario de decisiones alcanzado (${cfg.maxDailyDecisions}); en espera hasta mañana.`,
        );
      }

      const nowMs = Date.now();
      if (metricsDirty && nowMs - lastMetricsSyncMs >= cfg.metricsThrottleMs) {
        await syncMetrics(localDate, "live-queue");
      } else if (!metricsDirty && nowMs - lastReconcileMs >= cfg.reconcileMs) {
        // Reconcilia retiradas RGPD (DELETE /api/deseos -> ON DELETE CASCADE) sin llamar a IA.
        const agg = await classificationDb.computeAggregates({
          evaluatorVersion: EVALUATOR_VERSION,
          timeZone: cfg.timeZone,
        });
        lastReconcileMs = Date.now();
        dailyClassified = Math.max(dailyClassified, agg.classifiedToday);
        if (
          lastSyncedTotal !== -1 &&
          (agg.totalProcessed !== lastSyncedTotal || agg.validWishes !== lastSyncedValid)
        ) {
          await syncMetrics(localDate, "reconcile");
        } else if (lastSyncedTotal === -1 && agg.totalProcessed > 0) {
          await syncMetrics(localDate, "reconcile-init");
        }
      }

      currentPollDelayMs = processedAny
        ? cfg.queuePollMs
        : Math.min(cfg.queueIdleMs, Math.round(currentPollDelayMs * 1.5));
    } catch (error) {
      console.error(
        "[evaluador] Error en tick de cola:",
        error instanceof Error ? error.message : String(error),
      );
      currentPollDelayMs = cfg.queueIdleMs;
    }
  }

  // Bucle 2: Scheduler editorial cada 3 horas (exclusivamente Gemini Helium sobre datos ya clasificados).
  function scheduleNextEditorial() {
    if (stopping) return;
    const next = computeNextRun({
      now: new Date(),
      timeZone: cfg.timeZone,
      intervalHours: cfg.intervalHours,
      targetHour: cfg.hour,
      targetMinute: cfg.minute,
      endDate: cfg.endDate,
    });

    if (!next) {
      console.log(
        `[evaluador] Ventana completada (límite ${cfg.endDate} inclusive). El worker permanece inactivo sin consumir API.`,
      );
      return;
    }

    const MAX_TIMEOUT = 2_000_000_000;
    const waitMs = Math.min(next.delayMs, MAX_TIMEOUT);
    console.log(
      `[evaluador] Próximo ciclo editorial Helium programado para ${next.runDate} a las ${String(next.runHour).padStart(2, "0")}:${String(next.runMinute).padStart(2, "0")} ${cfg.timeZone} (en ${Math.round(next.delayMs / 60000)} min).`,
    );

    editorialTimer = setTimeout(async () => {
      if (stopping) return;
      if (next.delayMs > MAX_TIMEOUT) {
        scheduleNextEditorial();
        return;
      }
      try {
        await executeEditorialForDate(next.runDate, "scheduled-editorial");
      } catch (error) {
        console.error(
          `[evaluador] Error en ciclo editorial (${next.runDate}):`,
          error instanceof Error ? error.message : String(error),
        );
      }
      scheduleNextEditorial();
    }, waitMs);
  }

  scheduleQueueTick(cfg.queuePollMs);
  scheduleNextEditorial();
}

if (import.meta.main) {
  await main();
}
