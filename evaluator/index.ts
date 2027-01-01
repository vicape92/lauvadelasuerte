import { storage } from "../server/storage.js";
import { metricsStorage } from "../server/metricsStorage.js";
import { EVALUATOR_VERSION } from "./aggregator.ts";
import { createGoogleAIClients } from "./geminiClient.ts";
import { runEvaluation } from "./pipeline.ts";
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
    maxWishes: parseIntEnv(env.EVAL_MAX_WISHES, 50000, 10, 5000000),
  };
}

function heapMb(): number {
  return Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const once = args.has("--once") || process.env.EVAL_ONCE === "true";
  const force = args.has("--force") || process.env.EVAL_FORCE === "true";

  const cfg = loadConfig(process.env);
  const deseosDb = storage(process.env);
  const metricsDb = metricsStorage(process.env);
  const { decisionsClient, editorialClient } = createGoogleAIClients();

  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopping = false;

  async function executeForDate(snapshotDate: string, reason: string): Promise<void> {
    if (running || stopping) return;
    running = true;
    const started = Date.now();
    try {
      if (!force && reason === "startup") {
        const existing = await metricsDb.getByDate(snapshotDate);
        if (existing) {
          const version = existing.payload?.evaluatorVersion ?? 1;
          const generatedMs = Date.parse(existing.generated_at ?? "");
          const ageMs = Number.isFinite(generatedMs) ? Date.now() - generatedMs : Infinity;
          const staleMs = cfg.intervalHours * 3600000;
          if (version >= EVALUATOR_VERSION && ageMs < staleMs) {
            console.log(
              `[evaluador] Snapshot ${snapshotDate} reciente (v${version}, hace ${Math.round(ageMs / 60000)} min, ${existing.valid_wishes} válidos); se omite ejecución inicial.`,
            );
            return;
          }
        }
      }

      console.log(
        `[evaluador] Iniciando evaluación (${reason}) para ${snapshotDate} [v${EVALUATOR_VERSION}, validThreshold=${cfg.validThreshold}, interval=${cfg.intervalHours}h]`,
      );

      const record = await runEvaluation({
        wishStream: deseosDb.messages(),
        decisionsClient,
        editorialClient,
        metricsStore: metricsDb,
        config: {
          snapshotDate,
          minWishesPublic: cfg.minWishesPublic,
          minBucketCount: cfg.minBucketCount,
          validThreshold: cfg.validThreshold,
          confidenceThreshold: cfg.confidenceThreshold,
          batchSize: cfg.batchSize,
          maxConcurrency: cfg.maxConcurrency,
          maxWishes: cfg.maxWishes,
        },
      });

      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `[evaluador] Snapshot ${record.snapshot_date} guardado: status=${record.status}, procesados=${record.total_processed}, válidos=${record.valid_wishes}, muestreado=${record.sampled}, duración=${elapsedSec}s, heap=${heapMb()}MB`,
      );
    } catch (error) {
      // Nunca loguear texto de deseos; solo el motivo resumido del fallo operativo.
      console.error(
        `[evaluador] Error en evaluación (${reason}) para ${snapshotDate}:`,
        error instanceof Error ? error.message : String(error),
      );
      if (once) throw error;
    } finally {
      running = false;
    }
  }

  const today = getLocalDateTimeParts(new Date(), cfg.timeZone).dateStr;

  if (once) {
    if (!force && !isWithinEvaluationWindow(today, cfg.endDate)) {
      console.log(
        `[evaluador] Fecha actual (${today}) posterior al límite (${cfg.endDate}). Usa --force para ejecutar manualmente.`,
      );
      return;
    }
    await executeForDate(today, "manual");
    return;
  }

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      if (timer) clearTimeout(timer);
      console.log(`[evaluador] Señal ${signal} recibida; cerrando worker.`);
      if (!running) process.exit(0);
    });
  }

  if (cfg.runOnStartupIfMissing && isWithinEvaluationWindow(today, cfg.endDate)) {
    await executeForDate(today, "startup");
  }

  function scheduleNext() {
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
      `[evaluador] Próxima evaluación programada para ${next.runDate} a las ${String(next.runHour).padStart(2, "0")}:${String(next.runMinute).padStart(2, "0")} ${cfg.timeZone} (en ${Math.round(next.delayMs / 60000)} min).`,
    );

    timer = setTimeout(async () => {
      if (stopping) return;
      if (next.delayMs > MAX_TIMEOUT) {
        scheduleNext();
        return;
      }
      await executeForDate(next.runDate, "scheduled");
      scheduleNext();
    }, waitMs);
  }

  scheduleNext();
}

if (import.meta.main) {
  await main();
}
