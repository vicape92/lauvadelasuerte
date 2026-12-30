import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/deseos.js";

const origin = "https://example.org";
async function send(body, bucket, source = origin) {
  const request = new Request(origin + "/api/deseos", {
    method: "POST", body, headers: { Origin: source },
  });
  return (await onRequest({ request, env: { DESEOS: bucket } })).status;
}

test("Cada deseo ocupa una línea privada independiente", async () => {
  const lines = new Map();
  const bucket = { put: (key, value) => lines.set(key, value) };
  const max = "🍇".repeat(400);
  assert.deepEqual(await Promise.all([
    send(" Hola\r\n mundo\u2028feliz ", bucket), send(max, bucket),
  ]), [204, 204]);
  assert.equal(lines.size, 2);
  assert.deepEqual([...lines.values()].sort(), ["Hola mundo feliz\n", max + "\n"]);
});

test("Rechaza entradas inválidas y señala fallos del almacén", async () => {
  assert.equal(await send("a".repeat(401)), 400);
  assert.equal(await send("🍇".repeat(401)), 413);
  assert.equal(await send("\r\n"), 400);
  assert.equal(await send("Hola", undefined, "https://otro.example"), 403);
  assert.equal(await send("Hola"), 503);
});
