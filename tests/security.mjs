import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildSecurityHeaders,
  createChallengeManager,
  createRateLimiter,
  createSecurityContext,
  extractClientIp,
  normalizeIp,
  parseTrustedProxies,
} from "../server/security.js";
import { onRequest } from "../server/deseos.js";
import { storage } from "../server/storage.js";
import { loadSite } from "../server/static.js";
import { sha256Bytes, solveChallenge } from "../src/adapters/pow.ts";

const origin = "https://lauvadelasuerte.es";

async function issueAndSolve(env, ipKey = "ip-1") {
  const res = await onRequest({
    request: new Request(origin + "/api/challenge", {
      method: "GET",
      headers: {
        "X-Challenge-Request": "1",
        "Sec-Fetch-Site": "same-origin",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Dest": "empty",
      },
    }),
    env,
    ipKey,
  });
  if (res.status !== 200) return { status: res.status, headers: res.headers };
  const data = await res.json();
  const nonce = await solveChallenge(data.challenge, data.difficulty);
  return { status: 200, ...data, nonce };
}

test("Extracción de IP evita spoofing de X-Forwarded-For y agrupa IPv6 por /64", () => {
  // Proxy de confianza (loopback): toma la IP desde la derecha ignorando encabezados falsos del cliente.
  assert.equal(
    extractClientIp({
      remoteAddress: "::ffff:127.0.0.1",
      forwardedFor: "1.1.1.1, 203.0.113.42",
    }),
    "203.0.113.42",
  );
  // Conexión directa no confiable: ignora por completo X-Forwarded-For falsificado.
  assert.equal(
    extractClientIp({
      remoteAddress: "198.51.100.9",
      forwardedFor: "10.0.0.1",
    }),
    "198.51.100.9",
  );
  // IPv6 colapsa a /64 para impedir evasión rotando los últimos 64 bits.
  assert.equal(
    extractClientIp({
      remoteAddress: "127.0.0.1",
      forwardedFor: "2001:db8:abcd:12::dead:beef",
    }),
    "2001:0db8:abcd:0012::/64",
  );
  assert.equal(
    extractClientIp({
      remoteAddress: "127.0.0.1",
      forwardedFor: "2001:db8:abcd:12:ffff:ffff:ffff:ffff",
    }),
    "2001:0db8:abcd:0012::/64",
  );
  assert.equal(normalizeIp("not-an-ip"), null);
});

test("Rate limiter aplica ventana deslizante, Retry-After y límite acotado de memoria", () => {
  let clock = 1_700_000_000_000;
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    maxBuckets: 2,
    now: () => clock,
  });

  assert.equal(limiter.consume("a").allowed, true);
  assert.equal(limiter.consume("a").allowed, true);
  assert.equal(limiter.consume("a").allowed, true);
  const blocked = limiter.consume("a");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter >= 1);

  // Al llenar maxBuckets expulsa el más antiguo sin crecer indefinidamente.
  assert.equal(limiter.consume("b").allowed, true);
  assert.equal(limiter.consume("c").allowed, true);
  assert.equal(limiter.size, 2);

  // Tras pasar dos ventanas, se recupera la cuota.
  clock += 120_000;
  assert.equal(limiter.consume("c").allowed, true);
});

test("SHA-256 del cliente coincide exactamente con node:crypto en todas las longitudes", () => {
  const samples = [
    "",
    "a",
    "abc",
    "x".repeat(55),
    "x".repeat(56),
    "x".repeat(63),
    "x".repeat(64),
    "x".repeat(128),
    "Feliz 2027 🍇✨",
  ];
  for (const s of samples) {
    const expected = createHash("sha256").update(s, "utf8").digest("hex");
    const actual = Buffer.from(sha256Bytes(new TextEncoder().encode(s))).toString("hex");
    assert.equal(actual, expected);
  }
});

test("Anti-bot PoW rechaza retos ausentes, manipulados, caducados, rejugados o de otra IP", async () => {
  let clock = 1_700_000_000_000;
  const mgr = createChallengeManager({
    baseDifficulty: 8,
    ttlSeconds: 60,
    now: () => clock,
  });

  const { challenge, difficulty } = mgr.issue("ip-a");
  const nonce = await solveChallenge(challenge, difficulty);

  // Firma manipulada.
  const tampered = challenge.slice(0, -2) + (challenge.endsWith("AA") ? "BB" : "AA");
  assert.equal(mgr.verify(tampered, nonce, "ip-a").ok, false);
  // IP distinta.
  assert.equal(mgr.verify(challenge, nonce, "ip-b").ok, false);
  // Nonce inválido.
  assert.equal(mgr.verify(challenge, "!!!", "ip-a").ok, false);
  // Válido la primera vez.
  assert.equal(mgr.verify(challenge, nonce, "ip-a").ok, true);
  // Replay rechazado.
  assert.equal(mgr.verify(challenge, nonce, "ip-a").ok, false);

  // Caducado.
  const expChallenge = mgr.issue("ip-a");
  const expNonce = await solveChallenge(expChallenge.challenge, expChallenge.difficulty);
  clock += 61_000;
  assert.equal(mgr.verify(expChallenge.challenge, expNonce, "ip-a").ok, false);
});

test("API aplica rate limit IP, cap global, honeypot, Fetch Metadata, dedupe y escalado PoW", async () => {
  const bucket = new Map();
  bucket.put = (k, v) => {
    if (bucket.has(k)) return false;
    bucket.set(k, v);
    return true;
  };

  const security = createSecurityContext({
    POW_DIFFICULTY: "8",
    RATE_LIMIT_POST_10M: "2",
    RATE_LIMIT_POST_24H: "5",
    RATE_LIMIT_POST_GLOBAL_1M: "3",
    RATE_LIMIT_DELETE_10M: "2",
  });
  const env = { DESEOS: bucket, SECURITY: security, RANKING_ENABLED: "true" };

  // Fetch Metadata cross-site rechazado en /api/challenge y /api/deseos.
  const crossChallenge = await onRequest({
    request: new Request(origin + "/api/challenge", {
      method: "GET",
      headers: { "X-Challenge-Request": "1", "Sec-Fetch-Site": "cross-site" },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(crossChallenge.status, 403);
  assert.match(crossChallenge.headers.get("Vary") ?? "", /Sec-Fetch-Site/);

  // Sin PoW -> 403.
  const noPow = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
      },
      body: "Deseo sin PoW",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(noPow.status, 403);

  // Honeypot relleno -> 403.
  const hpPow = await issueAndSolve(env, "ip-1");
  const hpRes = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": hpPow.challenge,
        "X-Pow-Nonce": hpPow.nonce,
        "X-Hp": "https://spam.example",
      },
      body: "Spam de bot",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(hpRes.status, 403);

  // Primer envío legítimo -> 204.
  const p1 = await issueAndSolve(env, "ip-1");
  assert.equal(p1.difficulty, 8);
  const r1 = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": p1.challenge,
        "X-Pow-Nonce": p1.nonce,
      },
      body: "Salud y paz",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(r1.status, 204);

  // Segundo reto para la misma IP escala dificultad adaptativamente (+2 bits).
  const pDup = await issueAndSolve(env, "ip-1");
  assert.equal(pDup.difficulty, 10);

  // Deseo idéntico desde la misma IP -> 409 (dedupe).
  const rDup = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": pDup.challenge,
        "X-Pow-Nonce": pDup.nonce,
      },
      body: "SALUD Y PAZ",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(rDup.status, 409);

  // Segundo deseo distinto desde ip-1 -> 204.
  const p2 = await issueAndSolve(env, "ip-1");
  const r2 = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": p2.challenge,
        "X-Pow-Nonce": p2.nonce,
      },
      body: "Viajar mucho en 2027",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(r2.status, 204);

  // Tercer deseo desde ip-1 supera RATE_LIMIT_POST_10M=2 -> 429 + Retry-After.
  const p3 = await issueAndSolve(env, "ip-1");
  const r3 = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": p3.challenge,
        "X-Pow-Nonce": p3.nonce,
      },
      body: "Tercer deseo bloqueado",
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(r3.status, 429);
  assert.ok(Number(r3.headers.get("Retry-After")) >= 1);

  // Tope global (3/min): ip-2 logra el 3º global, ip-3 recibe 429.
  const pIp2 = await issueAndSolve(env, "ip-2");
  const rIp2 = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": pIp2.challenge,
        "X-Pow-Nonce": pIp2.nonce,
      },
      body: "Salud y paz",
    }),
    env,
    ipKey: "ip-2",
  });
  assert.equal(rIp2.status, 204);

  const pIp3 = await issueAndSolve(env, "ip-3");
  const rIp3 = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Consent": "ranking-es-v1",
        "X-Withdrawal-Code": crypto.randomUUID(),
        "Content-Type": "text/plain;charset=UTF-8",
        "X-Pow-Challenge": pIp3.challenge,
        "X-Pow-Nonce": pIp3.nonce,
      },
      body: "Otro deseo",
    }),
    env,
    ipKey: "ip-3",
  });
  assert.equal(rIp3.status, 429);

  // Rate limit en DELETE (max 2).
  for (let i = 0; i < 2; i++) {
    const d = await onRequest({
      request: new Request(origin + "/api/deseos", {
        method: "DELETE",
        headers: { Origin: origin, "X-Withdrawal-Code": crypto.randomUUID() },
      }),
      env,
      ipKey: "ip-del",
    });
    assert.equal(d.status, 204);
  }
  const dBlocked = await onRequest({
    request: new Request(origin + "/api/deseos", {
      method: "DELETE",
      headers: { Origin: origin, "X-Withdrawal-Code": crypto.randomUUID() },
    }),
    env,
    ipKey: "ip-del",
  });
  assert.equal(dBlocked.status, 429);
});

test("Storage bloquea intentos de SQL Injection e inyección de filtros PostgREST", async () => {
  let called = false;
  const db = storage(
    {
      SUPABASE_URL: "https://example.org",
      SUPABASE_SECRET_KEY: "sb_secret_test",
      WISH_KEY: "11".repeat(32),
    },
    async () => {
      called = true;
      return new Response(null, { status: 204 });
    },
  );

  const payloads = [
    "' OR '1'='1",
    "a".repeat(64) + ",or=(withdrawal_hash.neq.0)",
    "eq.1; DROP TABLE public.deseos;--",
    "../deseos",
    "",
  ];
  for (const bad of payloads) {
    assert.throws(() => db.delete(bad));
    assert.throws(() => db.put(bad, "Hola"));
  }
  assert.throws(() => db.put("a".repeat(64), "Hola", "2027-01-01; DROP TABLE deseos"));
  assert.throws(() => db.put("a".repeat(64), ""));
  assert.throws(() => db.put("a".repeat(64), "x".repeat(1601)));
  assert.throws(() => db.purge(Number.NaN));
  assert.equal(called, false);
});

test("Cabeceras de seguridad y static.js aplican CSP estricto sin unsafe-inline y bloquean traversal", async (t) => {
  const htmlHeaders = buildSecurityHeaders({ isHttps: true, isHtml: true });
  assert.ok(!htmlHeaders["Content-Security-Policy"].includes("unsafe-inline"));
  assert.ok(htmlHeaders["Content-Security-Policy"].includes("img-src 'self' data: blob:"));
  assert.ok(htmlHeaders["Content-Security-Policy"].includes("frame-ancestors 'none'"));
  assert.ok(htmlHeaders["Content-Security-Policy"].includes("require-trusted-types-for 'script'"));
  assert.equal(htmlHeaders["X-Frame-Options"], "DENY");
  assert.equal(htmlHeaders["X-Content-Type-Options"], "nosniff");
  assert.equal(htmlHeaders["Cross-Origin-Opener-Policy"], "same-origin-allow-popups");
  assert.equal(htmlHeaders["Cross-Origin-Resource-Policy"], "same-origin");
  assert.match(htmlHeaders["Strict-Transport-Security"], /max-age=31536000/);

  const dir = await mkdtemp(join(tmpdir(), "uva-static-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), '<html lang="es"><body>ok</body></html>');
  await writeFile(join(dir, "og-image.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  // URL de Revolut maliciosa se descarta en lugar de inyectarse.
  const handler = await loadSite(dir, "true", 'javascript:alert(1)" onclick="x', origin);
  const capture = (req) => {
    let status = 0;
    let headers = {};
    let body = Buffer.alloc(0);
    handler(req, {
      writeHead(s, h) {
        status = s;
        headers = h ?? {};
        return this;
      },
      end(chunk) {
        if (chunk) body = Buffer.from(chunk);
      },
    });
    return { status, headers, body: body.toString("utf8") };
  };

  const indexRes = capture({ method: "GET", url: "/" });
  assert.equal(indexRes.status, 200);
  assert.ok(indexRes.body.includes('data-revolut=""'));
  assert.equal(indexRes.headers["X-Frame-Options"], "DENY");
  assert.equal(indexRes.headers["Cross-Origin-Resource-Policy"], "same-origin");

  const ogRes = capture({ method: "GET", url: "/og-image.png" });
  assert.equal(ogRes.status, 200);
  assert.equal(ogRes.headers["Cross-Origin-Resource-Policy"], "cross-origin");

  const traversalRes = capture({ method: "GET", url: "/../server/index.js" });
  assert.equal(traversalRes.status, 400);

  // ETag y 304 Not Modified mantienen las cabeceras de seguridad y ahorran ancho de banda.
  assert.ok(indexRes.headers.ETag);
  const notModified = capture({
    method: "GET",
    url: "/",
    headers: { "if-none-match": `W/${indexRes.headers.ETag}` },
  });
  assert.equal(notModified.status, 304);
  assert.equal(notModified.body, "");
  assert.equal(notModified.headers["X-Frame-Options"], "DENY");
  assert.equal(notModified.headers.ETag, indexRes.headers.ETag);
});

test("TRUSTED_PROXIES admite CIDR de puente Docker y rechaza máscaras demasiado amplias (/0)", () => {
  const trusted = parseTrustedProxies("127.0.0.1, ::1, 172.16.0.0/12, 0.0.0.0/0, ::/0, 10.0.0.0/4");
  // Gateway de Docker bridge (IPv4 e IPv4-mapped IPv6) se confía para leer X-Forwarded-For.
  assert.equal(
    extractClientIp(
      { remoteAddress: "::ffff:172.18.0.1", forwardedFor: "198.51.100.77" },
      { trustedProxies: trusted, trustedProxyHops: 1 },
    ),
    "198.51.100.77",
  );
  // IP pública directa no se confía aunque se haya intentado inyectar 0.0.0.0/0.
  assert.equal(
    extractClientIp(
      { remoteAddress: "203.0.113.5", forwardedFor: "198.51.100.99" },
      { trustedProxies: trusted, trustedProxyHops: 1 },
    ),
    "203.0.113.5",
  );
});

test("Storage aplica bulkhead de concurrencia máxima hacia Supabase", async () => {
  const pending = [];
  const db = storage(
    {
      SUPABASE_URL: "https://example.org",
      SUPABASE_SECRET_KEY: "sb_secret_test",
      WISH_KEY: "22".repeat(32),
      SUPABASE_MAX_CONCURRENT: "2",
    },
    () =>
      new Promise((resolve) => {
        pending.push(() => resolve(new Response(null, { status: 204 })));
      }),
  );

  const p1 = db.put("a".repeat(64), "Uno");
  const p2 = db.put("b".repeat(64), "Dos");
  // Tercera petición concurrente falla rápido sin acumular sockets en RAM.
  await assert.rejects(() => db.put("c".repeat(64), "Tres"), /saturado/i);

  for (const finish of pending) finish();
  assert.equal(await p1, true);
  assert.equal(await p2, true);
});

test("adaptiveExtraDifficulty escala el umbral global proporcionalmente al cupo global", () => {
  const sec = createSecurityContext({
    RATE_LIMIT_POST_GLOBAL_1M: "100",
    RATE_LIMIT_POST_10M: "5",
  });
  // Con 25 envíos globales (<50% del cupo de 100), un usuario nuevo no recibe penalización global.
  for (let i = 0; i < 25; i++) sec.limiters.postGlobal.consume("global");
  assert.equal(sec.adaptiveExtraDifficulty("fresh-ip"), 0);
  // Al superar el 50% (50 envíos/min), se activa el endurecimiento global (+2 bits).
  for (let i = 0; i < 25; i++) sec.limiters.postGlobal.consume("global");
  assert.equal(sec.adaptiveExtraDifficulty("fresh-ip"), 2);
});
