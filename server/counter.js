import {
  buildSecurityHeaders,
  checkFetchMetadata,
  createSecurityContext,
} from "./security.js";
import { computeTotalGrapes, parseCounterBase } from "../src/domain/counter.ts";

const DEFAULT_CACHE_TTL_MS = 15_000;
const DEFAULT_MAX_BATCH_SIZE = 500;
const MAX_PENDING_DELTA = 100_000;

let fallbackSecurity;
function getSecurity(env) {
  if (env?.SECURITY) return env.SECURITY;
  fallbackSecurity ??= createSecurityContext();
  return fallbackSecurity;
}

function consumeMany(pairs) {
  let maxRetry = 0;
  for (const [limiter, key] of pairs) {
    const res = limiter.check(key);
    if (!res.allowed) maxRetry = Math.max(maxRetry, res.retryAfter);
  }
  if (maxRetry > 0) return { allowed: false, retryAfter: maxRetry };
  for (const [limiter, key] of pairs) {
    const res = limiter.consume(key);
    if (!res.allowed) return res;
  }
  return { allowed: true, retryAfter: 0 };
}

export function createCounterHandler({
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  flushIntervalMs = 0,
  maxBatchSize = DEFAULT_MAX_BATCH_SIZE,
  now = () => Date.now(),
} = {}) {
  let cachedReal = null;
  let cachedAt = 0;
  let inflightRead = null;
  let pendingDelta = 0;
  let flushingDelta = 0;
  let flushTimer = null;
  let inflightFlush = null;
  let lastCounter = null;

  const batchingEnabled = Number.isFinite(flushIntervalMs) && flushIntervalMs > 0;
  const safeBatchSize = Math.max(1, Math.min(10000, Math.trunc(maxBatchSize || DEFAULT_MAX_BATCH_SIZE)));

  async function readRealCount(counter) {
    const currentNow = now();
    if (cachedReal !== null && currentNow - cachedAt < cacheTtlMs) {
      return cachedReal;
    }
    if (!inflightRead) {
      inflightRead = (async () => {
        try {
          const fresh = await counter.get();
          cachedReal = flushingDelta > 0 && cachedReal !== null ? Math.max(cachedReal, fresh) : fresh;
          cachedAt = now();
          return cachedReal;
        } finally {
          inflightRead = null;
        }
      })();
    }
    try {
      return await inflightRead;
    } catch (error) {
      if (cachedReal !== null) return cachedReal;
      throw error;
    }
  }

  function scheduleFlush() {
    if (!batchingEnabled || flushTimer || pendingDelta <= 0) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flush(lastCounter);
    }, flushIntervalMs);
    flushTimer.unref?.();
  }

  async function flush(counter = lastCounter) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!counter || pendingDelta <= 0) {
      if (inflightFlush) await inflightFlush;
      return;
    }
    if (inflightFlush) {
      await inflightFlush;
      if (pendingDelta <= 0) return;
    }
    inflightFlush = (async () => {
      while (pendingDelta > 0) {
        const delta = Math.min(pendingDelta, safeBatchSize);
        pendingDelta -= delta;
        flushingDelta += delta;
        try {
          let nextReal;
          if (typeof counter.incrementBy === "function") {
            nextReal = await counter.incrementBy(delta);
          } else {
            for (let i = 0; i < delta; i++) {
              nextReal = await counter.increment();
            }
          }
          flushingDelta -= delta;
          cachedReal = cachedReal !== null ? Math.max(cachedReal, nextReal) : nextReal;
          cachedAt = now();
        } catch (error) {
          flushingDelta -= delta;
          pendingDelta = Math.min(MAX_PENDING_DELTA, pendingDelta + delta);
          console.error("[uvas] Error al volcar lote del contador:", error?.message ?? error);
          scheduleFlush();
          break;
        }
      }
    })().finally(() => {
      inflightFlush = null;
    });
    await inflightFlush;
  }

  async function onCounterRequest({ request, env, ipKey = "local" }) {
    const url = new URL(request.url);
    const isHttps = url.protocol === "https:";
    const security = getSecurity(env);
    const base = parseCounterBase(env?.GRAPE_COUNTER_BASE);

    const respond = (status, { headers = {}, body = null } = {}) =>
      new Response(body, {
        status,
        headers: {
          ...buildSecurityHeaders({ isHttps, isApi: true }),
          ...headers,
        },
      });

    if (url.pathname !== "/api/uvas") return respond(404);
    if (!["GET", "POST"].includes(request.method)) {
      return respond(405, { headers: { Allow: "GET, POST" } });
    }
    if (!checkFetchMetadata(request.headers)) return respond(403);

    const reqOrigin = request.headers.get("Origin");
    if (request.method === "GET") {
      if (reqOrigin !== null && reqOrigin !== url.origin) return respond(403);
      const readLimit = security.limiters.counterReadIp.consume(ipKey);
      if (!readLimit.allowed) {
        return respond(429, {
          headers: { "Retry-After": String(readLimit.retryAfter) },
        });
      }
      if (!env?.COUNTER) return respond(503);
      try {
        const real = await readRealCount(env.COUNTER);
        const count = computeTotalGrapes(base, real + flushingDelta + pendingDelta);
        return respond(200, {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "private, max-age=5",
          },
          body: JSON.stringify({ count }),
        });
      } catch {
        return respond(503);
      }
    }

    // POST /api/uvas: incremento anónimo +1 al crear una uva.
    if (reqOrigin !== url.origin) return respond(403);
    if (request.headers.get("X-Grape-Created") !== "1") return respond(403);
    if ((request.headers.get("X-Hp") ?? "") !== "") return respond(403);

    const contentLength = request.headers.get("Content-Length");
    if (contentLength !== null) {
      if (!/^\d{1,10}$/.test(contentLength.trim())) return respond(400);
      if (Number(contentLength) > 0) return respond(413);
    }

    const writeLimit = consumeMany([
      [security.limiters.counterWriteGlobal, "global"],
      [security.limiters.counterWriteDaily, ipKey],
      [security.limiters.counterWriteIp, ipKey],
    ]);
    if (!writeLimit.allowed) {
      return respond(429, {
        headers: { "Retry-After": String(writeLimit.retryAfter) },
      });
    }

    if (!env?.COUNTER) return respond(503);

    if (batchingEnabled) {
      if (pendingDelta + flushingDelta >= MAX_PENDING_DELTA) {
        return respond(503);
      }
      lastCounter = env.COUNTER;
      if (cachedReal === null) {
        await readRealCount(env.COUNTER).catch(() => {});
      }
      pendingDelta += 1;
      if (pendingDelta >= safeBatchSize) {
        void flush(env.COUNTER);
      } else {
        scheduleFlush();
      }
      const count = computeTotalGrapes(base, (cachedReal ?? 0) + flushingDelta + pendingDelta);
      return respond(200, {
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ count }),
      });
    }

    try {
      const nextReal = await env.COUNTER.increment();
      cachedReal = nextReal;
      cachedAt = now();
      const count = computeTotalGrapes(base, nextReal);
      return respond(200, {
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ count }),
      });
    } catch {
      return respond(503);
    }
  }

  onCounterRequest.flush = flush;
  onCounterRequest.pendingCount = () => pendingDelta + flushingDelta;
  return onCounterRequest;
}

export const onCounterRequest = createCounterHandler();
