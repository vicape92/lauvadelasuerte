import { validateWish } from "../src/domain/wish.ts";

const respond = (status) => new Response(null, { status });

export async function onRequest({ request, env }) {
  if (!["POST", "DELETE"].includes(request.method)) return respond(405);
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return respond(403);
  const code = request.headers.get("X-Withdrawal-Code") ?? "";
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(code))
    return respond(400);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const key = "ranking-es-v1/" + Array.from(new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")).join("") + ".txt";

  // La retirada sigue operativa aunque se cierre la recogida.
  if (request.method === "DELETE") {
    try {
      await env.DESEOS.delete(key);
      return respond(204);
    } catch {
      return respond(503);
    }
  }
  if (env.RANKING_ENABLED !== "true") return respond(503);
  if (request.headers.get("X-Consent") !== "ranking-es-v1") return respond(403);
  if (!/^text\/plain(?:;|$)/i.test(request.headers.get("Content-Type") ?? ""))
    return respond(415);
  if (!request.body) return respond(400);

  let message;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    for await (const chunk of request.body) {
      bytes += chunk.byteLength;
      if (bytes > 1600) return respond(413);
      text += decoder.decode(chunk, { stream: true });
    }
    message = validateWish({
      material: 0, from: "", to: "", message: text + decoder.decode(),
    }).message;
  } catch {
    return respond(400);
  }

  try {
    // Un archivo por línea evita sobrescrituras entre peticiones simultáneas.
    const saved = await env.DESEOS.put(key, message + "\n");
    return respond(saved ? 204 : 409);
  } catch {
    return respond(503);
  }
}
