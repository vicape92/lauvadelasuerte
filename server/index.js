import { loadSite } from "./static.js";
import { createServer } from "node:http";
import { onRequest } from "./deseos.js";
import { createCounterHandler } from "./counter.js";
import { counterStorage, storage } from "./storage.js";
import { metricsStorage } from "./metricsStorage.js";
import { createMetricsService, injectAnalyticsSsr, injectLandingMetricsSsr } from "./metricsApi.js";
import { buildSecurityHeaders, createSecurityContext } from "./security.js";

const parsedOrigin = new URL(process.env.SITE_ORIGIN || "https://lauvadelasuerte.es");
const origin = parsedOrigin.origin;
if (!/^https?:/.test(origin)) throw Error("SITE_ORIGIN requiere HTTP o HTTPS");
const isHttps = parsedOrigin.protocol === "https:";
const allowedHost = parsedOrigin.host.toLowerCase();
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST || "127.0.0.1";
const loopbackHosts = new Set([
  `127.0.0.1:${port}`,
  `localhost:${port}`,
  `[::1]:${port}`,
  "127.0.0.1",
  "localhost",
  "[::1]",
]);

const DESEOS = storage();
const COUNTER = counterStorage();
const METRICS_DB = metricsStorage();
const metricsService = createMetricsService({ metricsDb: METRICS_DB });
const SECURITY = createSecurityContext(process.env);
const rawFlushMs = Number(process.env.COUNTER_FLUSH_MS ?? 2000);
const counterFlushMs =
  Number.isInteger(rawFlushMs) && rawFlushMs >= 0 && rawFlushMs <= 30000
    ? rawFlushMs
    : 2000;
const onCounterRequest = createCounterHandler({ flushIntervalMs: counterFlushMs });
const counterBase = process.env.GRAPE_COUNTER_BASE || process.env.VITE_GRAPE_COUNTER_BASE;
const env = {
  DESEOS,
  COUNTER,
  SECURITY,
  RANKING_ENABLED: process.env.RANKING_ENABLED,
  GRAPE_COUNTER_BASE: counterBase,
};
const site = process.env.STATIC_DIR
  ? await loadSite(
      process.env.STATIC_DIR,
      env.RANKING_ENABLED,
      process.env.REVOLUT_URL || process.env.VITE_REVOLUT_URL,
      origin,
      counterBase,
    )
  : undefined;

const baseHeaders = buildSecurityHeaders({ isHttps });
const apiErrorHeaders = buildSecurityHeaders({ isHttps, isApi: true });

// Purga horaria resiliente: un microcorte de Supabase nunca debe tumbar el servicio estático.
async function cleanup() {
  try {
    await DESEOS.purge();
  } catch (error) {
    console.error("[deseos] Error en purga programada (se reintentará en 1 h):", error?.message ?? error);
  } finally {
    setTimeout(cleanup, 3600000).unref();
  }
}
void cleanup();

setInterval(() => SECURITY.pruneAll(), 60000).unref();

const server = createServer({ maxHeaderSize: 8192 }, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rawUrl = req.url ?? "";
  if (!rawUrl || rawUrl.length > 2048) {
    return res.writeHead(414, { ...baseHeaders, Connection: "close" }).end();
  }
  if (/[\x00-\x1f\x7f]/.test(rawUrl) || !rawUrl.startsWith("/")) {
    return res.writeHead(400, { ...baseHeaders, Connection: "close" }).end();
  }

  const reqHost = String(req.headers.host ?? "").toLowerCase();
  if (rawUrl === "/healthz") {
    if (!["GET", "HEAD"].includes(req.method)) {
      return res.writeHead(405, { ...baseHeaders, Allow: "GET, HEAD" }).end();
    }
    if (reqHost && reqHost !== allowedHost && !loopbackHosts.has(reqHost)) {
      return res.writeHead(421, baseHeaders).end();
    }
    return res.writeHead(204, baseHeaders).end();
  }

  if (!reqHost || reqHost !== allowedHost) {
    return res.writeHead(421, { ...baseHeaders, Connection: "close" }).end();
  }

  const ipKey = SECURITY.ipKeyFromRequest({
    remoteAddress: req.socket.remoteAddress,
    forwardedFor: req.headers["x-forwarded-for"],
  });

  const pathname = rawUrl.split("?")[0];
  if (
    pathname === "/api/deseos" ||
    pathname === "/api/challenge" ||
    pathname === "/api/uvas" ||
    pathname === "/api/deseos-metricas"
  ) {
    if (rawUrl !== pathname) {
      return res.writeHead(400, { ...apiErrorHeaders, Connection: "close" }).end();
    }
    if (pathname === "/api/deseos" && !["POST", "DELETE"].includes(req.method)) {
      return res.writeHead(405, { ...apiErrorHeaders, Allow: "POST, DELETE" }).end();
    }
    if (pathname === "/api/challenge" && req.method !== "GET") {
      return res.writeHead(405, { ...apiErrorHeaders, Allow: "GET" }).end();
    }
    if (pathname === "/api/uvas" && !["GET", "POST"].includes(req.method)) {
      return res.writeHead(405, { ...apiErrorHeaders, Allow: "GET, POST" }).end();
    }
    if (pathname === "/api/deseos-metricas" && req.method !== "GET") {
      return res.writeHead(405, { ...apiErrorHeaders, Allow: "GET" }).end();
    }
    if (req.method === "POST") {
      const maxBytes = pathname === "/api/uvas" ? 0 : 1600;
      const cl = req.headers["content-length"];
      if (cl !== undefined) {
        if (!/^\d{1,10}$/.test(String(cl).trim())) {
          return res.writeHead(400, { ...apiErrorHeaders, Connection: "close" }).end();
        }
        if (Number(cl) > maxBytes) {
          res.writeHead(413, { ...apiErrorHeaders, Connection: "close" }).end();
          req.destroy();
          return;
        }
      }
    }
    try {
      const request = new Request(origin + pathname, {
        method: req.method,
        headers: req.headers,
        body: req.method === "POST" && pathname === "/api/deseos" ? req : undefined,
        duplex: "half",
      });
      const result =
        pathname === "/api/uvas"
          ? await onCounterRequest({ request, env, ipKey })
          : pathname === "/api/deseos-metricas"
            ? await metricsService.handleApiRequest({ request, env, ipKey })
            : await onRequest({ request, env, ipKey });
      const outHeaders = Object.fromEntries(result.headers.entries());
      if (result.status === 413 || result.status === 400) {
        outHeaders.Connection = "close";
      }
      const body = result.body ? Buffer.from(await result.arrayBuffer()) : undefined;
      if (body && body.length > 0) outHeaders["Content-Length"] = body.length;
      res.writeHead(result.status, outHeaders).end(body);
      if (result.status === 413) req.destroy();
    } catch {
      res.writeHead(400, { ...apiErrorHeaders, Connection: "close" }).end();
      req.destroy();
    }
    return;
  }

  const staticLimit = SECURITY.limiters.staticIp.consume(ipKey);
  if (!staticLimit.allowed) {
    return res.writeHead(429, {
      ...baseHeaders,
      "Retry-After": String(staticLimit.retryAfter),
    }).end();
  }
  if (site && pathname === "/" && ["GET", "HEAD"].includes(req.method)) {
    const bundle = await metricsService.loadBundle();
    const cacheKey = `${bundle.latest?.snapshotDate ?? "none"}:${bundle.latest?.generatedAt ?? "none"}:${bundle.latest?.validWishes ?? 0}`;
    return site.serveDynamicHtml(req, res, "/index.html", cacheKey, (html) =>
      injectLandingMetricsSsr(html, bundle),
    );
  }
  if (site && pathname === "/deseos-espana-2027/" && ["GET", "HEAD"].includes(req.method)) {
    const bundle = await metricsService.loadBundle();
    const cacheKey = `${bundle.latest?.snapshotDate ?? "none"}:${bundle.latest?.generatedAt ?? "none"}:${bundle.history.length}`;
    return site.serveDynamicHtml(req, res, "/deseos-espana-2027/index.html", cacheKey, (html) =>
      injectAnalyticsSsr(html, bundle),
    );
  }
  return site ? site(req, res) : res.writeHead(404, baseHeaders).end();
});

server.keepAliveTimeout = 30000;
server.headersTimeout = 35000;
server.requestTimeout = 15000;
server.maxHeadersCount = 40;
server.maxRequestsPerSocket = 1000;

server.listen(port, host);

let shuttingDown = false;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExit = setTimeout(() => process.exit(1), 5000);
    forceExit.unref();
    server.close(async () => {
      await onCounterRequest.flush(COUNTER).catch(() => {});
      process.exit(0);
    });
  });
}
