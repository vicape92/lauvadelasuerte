import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

// La aplicación compilada ocupa alrededor de 1 MB. Solo se exponen sus archivos.
export async function loadSite(dir, ranking, coffee, origin) {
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
        '" data-coffee="' + encodeURIComponent(coffee || "") + '"';
      data = Buffer.from(data.toString()
        .replaceAll("https://lauvadelasuerte.es/", origin + "/")
        .replace("<html ", "<html " + config + " "));
    }
    files.set(url, { data, type });
  }
  if (!files.has("/index.html")) throw Error("Falta dist/index.html");
  return (req, res) => {
    const path = req.url.split("?")[0];
    const file = files.get(path === "/" ? "/index.html" : path);
    if (!file) return res.writeHead(404).end();
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    res.writeHead(200, {
      "Content-Type": file.type,
      "Content-Length": file.data.length,
      "Cache-Control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(req.method === "HEAD" ? undefined : file.data);
  };
}
