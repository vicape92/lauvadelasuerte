import { loadSite } from "./static.js";
import { createServer } from "node:http";
import { onRequest } from "./deseos.js";
import { onCounterRequest } from "./counter.js";
import { counterStorage, storage } from "./storage.js";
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
const SECURITY = createSecurityContext(process.env);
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

async function cleanup() {
  await DESEOS.purge();
  setTimeout(cleanup, 3600000).unref();
}
// Si falla la purga, detener el servicio para que el supervisor avise y reinicie.
await cleanup();

setInterval(() => SECURITY.pruneAll(), 300000).unref();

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
  if (pathname === "/api/deseos" || pathname === "/api/challenge" || pathname === "/api/uvas") {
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
  return site ? site(req, res) : res.writeHead(404, baseHeaders).end();
});

server.headersTimeout = 5000;
server.requestTimeout = 10000;
server.keepAliveTimeout = 5000;
server.maxHeadersCount = 40;
server.maxRequestsPerSocket = 100;

server.listen(port, host);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  });
}
