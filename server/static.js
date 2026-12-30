import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { buildSecurityHeaders } from "./security.js";
import { normalizeRevolutUrl } from "../src/domain/revolut.ts";
import { parseCounterBase } from "../src/domain/counter.ts";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const CROSS_ORIGIN_ASSETS = new Set(["/og-image.png", "/favicon.svg"]);

// La aplicación compilada ocupa alrededor de 1 MB. Solo se exponen sus archivos.
export async function loadSite(dir, ranking, revolut, origin, counterBase = 0) {
  const isHttps = origin.startsWith("https://");
  const safeRevolut = normalizeRevolutUrl(revolut);
  const safeCounterBase = parseCounterBase(counterBase);
  const files = new Map();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const url = path.slice(dir.length);
    const type = types[extname(path)];
    if (!type) continue;
    let data = await readFile(path);
    if (url === "/index.html") {
      const config = 'data-ranking="' + (ranking === "true") +
        '" data-revolut="' + encodeURIComponent(safeRevolut) +
        '" data-counter-base="' + safeCounterBase + '"';
      data = Buffer.from(data.toString()
        .replaceAll("https://lauvadelasuerte.es/", origin + "/")
        .replace("<html ", "<html " + config + " "));
    }
    const isHtml = url.endsWith(".html");
    const crossOriginAsset = CROSS_ORIGIN_ASSETS.has(url);
    files.set(url, {
      data,
      headers: {
        "Content-Type": type,
        "Content-Length": data.length,
        "Cache-Control": url.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
        ...buildSecurityHeaders({ isHttps, isHtml, crossOriginAsset }),
      },
    });
  }
  if (!files.has("/index.html")) throw Error("Falta dist/index.html");
  const baseHeaders = buildSecurityHeaders({ isHttps });
  return (req, res) => {
    const rawPath = (req.url || "/").split("?")[0];
    if (rawPath.includes("..") || rawPath.includes("\\") || /[\x00-\x1f\x7f]/.test(rawPath)) {
      return res.writeHead(400, { ...baseHeaders, "Cache-Control": "no-store" }).end();
    }
    const file = files.get(rawPath === "/" ? "/index.html" : rawPath);
    if (!file) {
      return res.writeHead(404, { ...baseHeaders, "Cache-Control": "no-store" }).end();
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      return res.writeHead(405, {
        ...baseHeaders,
        Allow: "GET, HEAD",
        "Cache-Control": "no-store",
      }).end();
    }
    res.writeHead(200, file.headers);
    res.end(req.method === "HEAD" ? undefined : file.data);
  };
}
