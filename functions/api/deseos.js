import { validateWish } from "../../src/domain/wish.ts";

const respond = (status) => new Response(null, { status });

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return respond(405);
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return respond(403);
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
    // Un objeto por línea evita sobrescrituras entre peticiones simultáneas.
    await env.DESEOS.put("deseos/" + crypto.randomUUID() + ".txt", message + "\n", {
      httpMetadata: { contentType: "text/plain; charset=utf-8" },
    });
    return respond(204);
  } catch {
    return respond(503);
  }
}
