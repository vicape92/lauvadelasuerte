import {
  buildSecurityHeaders,
  checkFetchMetadata,
  createSecurityContext,
} from "./security.js";
import { computeTotalGrapes, parseCounterBase } from "../src/domain/counter.ts";

const DEFAULT_CACHE_TTL_MS = 15_000;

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
  now = () => Date.now(),
} = {}) {
  let cachedReal = null;
  let cachedAt = 0;
  let inflightRead = null;

  async function readRealCount(counter) {
    const currentNow = now();
    if (cachedReal !== null && currentNow - cachedAt < cacheTtlMs) {
      return cachedReal;
    }
    if (!inflightRead) {
      inflightRead = (async () => {
        try {
          const fresh = await counter.get();
          cachedReal = fresh;
          cachedAt = now();
          return fresh;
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

  return async function onCounterRequest({ request, env, ipKey = "local" }) {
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
        const count = computeTotalGrapes(base, real);
        return respond(200, {
          headers: { "Content-Type": "application/json; charset=utf-8" },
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
  };
}

export const onCounterRequest = createCounterHandler();
