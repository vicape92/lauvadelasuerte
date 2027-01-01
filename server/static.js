import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { buildSecurityHeaders } from "./security.js";
import { normalizeRevolutUrl } from "../src/domain/revolut.ts";
import { parseCounterBase } from "../src/domain/counter.ts";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const COMPRESSIBLE_EXTS = new Set([
  ".html",
  ".css",
  ".js",
  ".txt",
  ".xml",
  ".webmanifest",
  ".json",
  ".svg",
]);

const LONG_CACHE_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".svg",
  ".ico",
  ".webmanifest",
]);

const ORIGIN_REWRITE_EXTS = new Set([".html", ".xml", ".txt"]);

const CROSS_ORIGIN_ASSETS = new Set([
  "/og-image.png",
  "/og-image.jpg",
  "/favicon.svg",
  "/favicon.ico",
  "/icon-48.png",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/site.webmanifest",
]);

function cacheControlFor(url, ext) {
  if (url.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  if (LONG_CACHE_EXTS.has(ext)) return "public, max-age=86400";
  if (ext === ".html") return "public, max-age=60, stale-while-revalidate=300";
  return "public, max-age=300";
}

function matchesIfNoneMatch(headerValue, etag) {
  if (!headerValue) return false;
  const raw = String(headerValue).trim();
  if (raw === "*") return true;
  for (const part of raw.split(",")) {
    const token = part.trim().replace(/^W\//, "");
    if (token === etag) return true;
  }
  return false;
}

function buildEntry(data, { url, ext, type, isHttps }) {
  const isHtml = ext === ".html";
  const crossOriginAsset = CROSS_ORIGIN_ASSETS.has(url);
  const compressible = COMPRESSIBLE_EXTS.has(ext) && data.length >= 256;
  const etag = '"' + createHash("sha256").update(data).digest("base64url").slice(0, 16) + '"';
  const base = {
    "Content-Type": type,
    "Cache-Control": cacheControlFor(url, ext),
    ETag: etag,
    ...buildSecurityHeaders({ isHttps, isHtml, crossOriginAsset }),
  };
  if (compressible) {
    base["Vary"] = "Accept-Encoding";
  }
  const headers = { ...base, "Content-Length": data.length };
  const br = compressible
    ? brotliCompressSync(data, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 6 },
      })
    : undefined;
  const gzip = compressible ? gzipSync(data, { level: 6 }) : undefined;
  const brHeaders = br
    ? { ...base, "Content-Encoding": "br", "Content-Length": br.length }
    : undefined;
  const gzipHeaders = gzip
    ? { ...base, "Content-Encoding": "gzip", "Content-Length": gzip.length }
    : undefined;
  return { data, br, gzip, etag, headers, brHeaders, gzipHeaders, notModifiedHeaders: base };
}

function buildRecipientVariant(indexHtml, origin) {
  const replaceMeta = (html, attr, key, value) =>
    html.replace(
      new RegExp(
        `(<meta\\s+${attr}="${key}"\\s+content=")([^"]*)("\\s*\\/?>)`,
        "i",
      ),
      `$1${value}$3`,
    );

  let html = indexHtml;
  html = replaceMeta(html, "property", "og:url", `${origin}/uva/`);
  html = replaceMeta(
    html,
    "property",
    "og:title",
    "Te han enviado una Uva de la Suerte 🍇",
  );
  html = replaceMeta(
    html,
    "property",
    "og:description",
    "Abre tu mensaje para 2027",
  );
  html = replaceMeta(
    html,
    "name",
    "twitter:title",
    "Te han enviado una Uva de la Suerte 🍇",
  );
  html = replaceMeta(
    html,
    "name",
    "twitter:description",
    "Abre tu mensaje para 2027",
  );
  if (!/<meta\s+name="robots"/i.test(html)) {
    html = html.replace(
      "</head>",
      '    <meta name="robots" content="noindex, follow" />\n  </head>',
    );
  }
  return html;
}

// La aplicación compilada ocupa alrededor de 1 MB. Solo se exponen sus archivos.
export async function loadSite(dir, ranking, revolut, origin, counterBase = 0) {
  const isHttps = origin.startsWith("https://");
  const safeRevolut = normalizeRevolutUrl(revolut);
  const safeCounterBase = parseCounterBase(counterBase);
  const files = new Map();
  let processedIndexHtml;

  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const url = path.slice(dir.length).replaceAll("\\", "/");
    const ext = extname(path).toLowerCase();
    const type = types[ext];
    if (!type) continue;
    let data = await readFile(path);

    if (ORIGIN_REWRITE_EXTS.has(ext)) {
      let text = data
        .toString("utf8")
        .replaceAll("https://lauvadelasuerte.es/", origin + "/");
      if (url === "/index.html") {
        const config =
          'data-ranking="' +
          (ranking === "true") +
          '" data-revolut="' +
          encodeURIComponent(safeRevolut) +
          '" data-counter-base="' +
          safeCounterBase +
          '"';
        text = text.replace("<html ", "<html " + config + " ");
        processedIndexHtml = text;
      }
      data = Buffer.from(text, "utf8");
    }

    files.set(url, buildEntry(data, { url, ext, type, isHttps }));
  }

  if (!files.has("/index.html")) throw Error("Falta dist/index.html");

  // Ruta dedicada para enlaces compartidos de uvas (/uva/#u=...) con OG para quien recibe.
  if (processedIndexHtml && !files.has("/uva/index.html")) {
    const uvaHtml = Buffer.from(buildRecipientVariant(processedIndexHtml, origin), "utf8");
    files.set(
      "/uva/index.html",
      buildEntry(uvaHtml, {
        url: "/uva/index.html",
        ext: ".html",
        type: types[".html"],
        isHttps,
      }),
    );
  }

  const notFoundEntry = files.get("/404.html");
  const baseHeaders = buildSecurityHeaders({ isHttps });

  function sendEntry(req, res, status, entry, extraHeaders) {
    if (status === 200 && matchesIfNoneMatch(req.headers?.["if-none-match"], entry.etag)) {
      res.writeHead(304, extraHeaders ? { ...entry.notModifiedHeaders, ...extraHeaders } : entry.notModifiedHeaders);
      res.end();
      return;
    }
    const ae = String(req.headers?.["accept-encoding"] ?? "").toLowerCase();
    let payload = entry.data;
    let headers = entry.headers;
    if (entry.br && /\bbr\b/.test(ae)) {
      payload = entry.br;
      headers = entry.brHeaders;
    } else if (entry.gzip && /\bgzip\b/.test(ae)) {
      payload = entry.gzip;
      headers = entry.gzipHeaders;
    }
    res.writeHead(status, extraHeaders ? { ...headers, ...extraHeaders } : headers);
    res.end(req.method === "HEAD" ? undefined : payload);
  }

  const handler = (req, res) => {
    const fullUrl = req.url || "/";
    const qIdx = fullUrl.indexOf("?");
    const rawPath = qIdx === -1 ? fullUrl : fullUrl.slice(0, qIdx);
    const query = qIdx === -1 ? "" : fullUrl.slice(qIdx);

    if (rawPath.includes("..") || rawPath.includes("\\") || /[\x00-\x1f\x7f]/.test(rawPath)) {
      return res.writeHead(400, { ...baseHeaders, "Cache-Control": "no-store" }).end();
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      return res.writeHead(405, {
        ...baseHeaders,
        Allow: "GET, HEAD",
        "Cache-Control": "no-store",
      }).end();
    }

    // Redirecciones 301 canónicas: /index.html -> /, /ruta/index.html -> /ruta/, /ruta -> /ruta/
    if (rawPath === "/index.html") {
      return res.writeHead(301, {
        ...baseHeaders,
        Location: "/" + query,
        "Cache-Control": "public, max-age=3600",
      }).end();
    }
    if (rawPath.endsWith("/index.html") && files.has(rawPath)) {
      const canonicalDir = rawPath.slice(0, -"index.html".length);
      return res.writeHead(301, {
        ...baseHeaders,
        Location: canonicalDir + query,
        "Cache-Control": "public, max-age=3600",
      }).end();
    }

    const lookupPath = rawPath.endsWith("/") ? rawPath + "index.html" : rawPath;
    const file = files.get(lookupPath);
    if (!file) {
      if (!rawPath.endsWith("/") && files.has(rawPath + "/index.html")) {
        return res.writeHead(301, {
          ...baseHeaders,
          Location: rawPath + "/" + query,
          "Cache-Control": "public, max-age=3600",
        }).end();
      }
      if (notFoundEntry) {
        return sendEntry(req, res, 404, notFoundEntry, { "Cache-Control": "no-store" });
      }
      return res.writeHead(404, { ...baseHeaders, "Cache-Control": "no-store" }).end();
    }

    return sendEntry(req, res, 200, file);
  };

  const dynamicCaches = new Map();
  handler.serveDynamicHtml = (req, res, lookupPath, cacheKey, transformHtml) => {
    const baseEntry = files.get(lookupPath);
    if (!baseEntry) return handler(req, res);
    const fullKey = `${lookupPath}:${cacheKey}`;
    let cached = dynamicCaches.get(lookupPath);
    if (!cached || cached.key !== fullKey || !cached.entry) {
      const rendered = transformHtml(baseEntry.data.toString("utf8"));
      const data = Buffer.from(rendered, "utf8");
      cached = {
        key: fullKey,
        entry: buildEntry(data, { url: lookupPath, ext: ".html", type: types[".html"], isHttps }),
      };
      dynamicCaches.set(lookupPath, cached);
    }
    return sendEntry(req, res, 200, cached.entry);
  };

  return handler;
}

