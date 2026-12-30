import { loadSite } from "./static.js";
import { createServer } from "node:http";
import { onRequest } from "./deseos.js";
import { storage } from "./storage.js";

const origin = new URL(process.env.SITE_ORIGIN || "https://lauvadelasuerte.es").origin;
if (!/^https?:/.test(origin)) throw Error("SITE_ORIGIN requiere HTTP o HTTPS");
const DESEOS = await storage(process.env.WISH_DIR || "/var/lib/lauva");
const env = { DESEOS, RANKING_ENABLED: process.env.RANKING_ENABLED };
const site = process.env.STATIC_DIR
  ? await loadSite(process.env.STATIC_DIR, env.RANKING_ENABLED, process.env.BUYMEACOFFEE_URL, origin)
  : undefined;
async function cleanup() {
  await DESEOS.purge();
  setTimeout(cleanup, 3600000).unref();
}
// Si falla la purga, detener el servicio para que el supervisor avise y reinicie.
await cleanup();

createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/healthz") return res.writeHead(204).end();
  if (req.url !== "/api/deseos") return site ? site(req, res) : res.writeHead(404).end();
  if (!["POST", "DELETE"].includes(req.method)) return res.writeHead(405).end();
  try {
    const request = new Request(origin + req.url, {
      method: req.method,
      headers: req.headers,
      body: req.method === "POST" ? req : undefined,
      duplex: "half",
    });
    const result = await onRequest({ request, env });
    res.writeHead(result.status).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(Number(process.env.PORT ?? 8787), process.env.HOST || "127.0.0.1");
