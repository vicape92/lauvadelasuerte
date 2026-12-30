import { validateWish } from "../src/domain/wish.ts";
import {
  buildSecurityHeaders,
  checkFetchMetadata,
  createSecurityContext,
} from "./security.js";

const UUID_V4_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const CONTENT_TYPE_RE = /^text\/plain(?:\s*;\s*charset=utf-8)?$/i;
const MAX_BODY_BYTES = 1600;

let fallbackSecurity;
function getSecurity(env) {
  if (env?.SECURITY) return env.SECURITY;
  fallbackSecurity ??= createSecurityContext();
  return fallbackSecurity;
}

function checkMany(pairs) {
  let maxRetry = 0;
  for (const [limiter, key] of pairs) {
    const res = limiter.check(key);
    if (!res.allowed) maxRetry = Math.max(maxRetry, res.retryAfter);
  }
  return maxRetry > 0 ? { allowed: false, retryAfter: maxRetry } : { allowed: true, retryAfter: 0 };
}

function consumeMany(pairs) {
  const pre = checkMany(pairs);
  if (!pre.allowed) return pre;
  for (const [limiter, key] of pairs) {
    const res = limiter.consume(key);
    if (!res.allowed) return res;
  }
  return { allowed: true, retryAfter: 0 };
}

export async function onRequest({ request, env, ipKey = "local" }) {
  const url = new URL(request.url);
  const isHttps = url.protocol === "https:";
  const security = getSecurity(env);

  const respond = (status, { headers = {}, body = null } = {}) =>
    new Response(body, {
      status,
      headers: {
        ...buildSecurityHeaders({ isHttps, isApi: true }),
        ...headers,
      },
    });

  if (url.pathname === "/api/challenge") {
    if (request.method !== "GET") return respond(405, { headers: { Allow: "GET" } });
    if (env.RANKING_ENABLED !== "true") return respond(503);
    if (!checkFetchMetadata(request.headers)) return respond(403);
    if (request.headers.get("X-Challenge-Request") !== "1") return respond(403);
    const reqOrigin = request.headers.get("Origin");
    if (reqOrigin !== null && reqOrigin !== url.origin) return respond(403);

    const limit = consumeMany([
      [security.limiters.challengeGlobal, "global"],
      [security.limiters.challengeIp, ipKey],
    ]);
    if (!limit.allowed) {
      return respond(429, { headers: { "Retry-After": String(limit.retryAfter) } });
    }

    const extra = security.adaptiveExtraDifficulty(ipKey);
    const issued = security.challenges.issue(ipKey, extra);
    return respond(200, {
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(issued),
    });
  }

  if (url.pathname !== "/api/deseos") return respond(404);
  if (!["POST", "DELETE"].includes(request.method)) {
    return respond(405, { headers: { Allow: "POST, DELETE" } });
  }
  if (request.headers.get("Origin") !== url.origin) return respond(403);
  if (!checkFetchMetadata(request.headers)) return respond(403);
  if ((request.headers.get("X-Hp") ?? "") !== "") return respond(403);

  const code = request.headers.get("X-Withdrawal-Code") ?? "";
  if (!UUID_V4_RE.test(code)) return respond(400);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const key = Array.from(new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")).join("");

  // La retirada sigue operativa aunque se cierre la recogida.
  if (request.method === "DELETE") {
    const limit = consumeMany([
      [security.limiters.deleteGlobal, "global"],
      [security.limiters.deleteIp, ipKey],
    ]);
    if (!limit.allowed) {
      return respond(429, { headers: { "Retry-After": String(limit.retryAfter) } });
    }
    try {
      await env.DESEOS.delete(key);
      return respond(204);
    } catch {
      return respond(503);
    }
  }

  if (env.RANKING_ENABLED !== "true") return respond(503);
  if (request.headers.get("X-Consent") !== "ranking-es-v1") return respond(403);
  if (!CONTENT_TYPE_RE.test((request.headers.get("Content-Type") ?? "").trim()))
    return respond(415);

  const contentLength = request.headers.get("Content-Length");
  if (contentLength !== null) {
    if (!/^\d{1,10}$/.test(contentLength.trim())) return respond(400);
    if (Number(contentLength) > MAX_BODY_BYTES) return respond(413);
  }
  if (!request.body) return respond(400);

  const writeLimits = [
    [security.limiters.postGlobal, "global"],
    [security.limiters.postDaily, ipKey],
    [security.limiters.postShort, ipKey],
  ];
  const preLimit = checkMany(writeLimits);
  if (!preLimit.allowed) {
    return respond(429, { headers: { "Retry-After": String(preLimit.retryAfter) } });
  }

  const powChallenge = request.headers.get("X-Pow-Challenge") ?? "";
  const powNonce = request.headers.get("X-Pow-Nonce") ?? "";
  const powResult = security.challenges.verify(powChallenge, powNonce, ipKey);
  if (!powResult.ok) {
    const failLimit = security.limiters.challengeIp.consume(ipKey);
    if (!failLimit.allowed) {
      return respond(429, { headers: { "Retry-After": String(failLimit.retryAfter) } });
    }
    return respond(403);
  }

  let message;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    for await (const chunk of request.body) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BODY_BYTES) return respond(413);
      text += decoder.decode(chunk, { stream: true });
    }
    message = validateWish({
      material: 0, from: "", to: "", message: text + decoder.decode(),
    }).message;
  } catch {
    return respond(400);
  }

  const fingerprint = security.wishFingerprint(ipKey, message);
  if (security.dedupe.isDuplicate(fingerprint)) return respond(409);

  const consumed = consumeMany(writeLimits);
  if (!consumed.allowed) {
    return respond(429, { headers: { "Retry-After": String(consumed.retryAfter) } });
  }

  try {
    const saved = await env.DESEOS.put(key, message);
    if (saved) security.dedupe.record(fingerprint);
    return respond(saved ? 204 : 409);
  } catch {
    return respond(503);
  }
}
