import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../server/deseos.js";

const origin = "https://example.org";
async function send(body, bucket, source = origin, headers = {}, enabled = "true", method = "POST") {
  const request = new Request(origin + "/api/deseos", {
    method, body, headers: {
      Origin: source, "X-Consent": "ranking-es-v1",
      "X-Withdrawal-Code": crypto.randomUUID(), ...headers,
    },
  });
  return (await onRequest({ request, env: { DESEOS: bucket, RANKING_ENABLED: enabled } })).status;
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

test("Sin consentimiento o sin activar el ranking no hay escritura", async () => {
  const bucket = { put: () => assert.fail() };
  assert.equal(await send("Hola", bucket, origin, { "X-Consent": "" }), 403);
  assert.equal(await send("Hola", bucket, origin, {}, "false"), 503);
  assert.equal(await send("Hola", bucket, origin, { "X-Withdrawal-Code": "" }), 400);
});

test("El código permite retirar solo su aportación incluso tras el cierre", async () => {
  const bucket = new Map();
  bucket.put = bucket.set;
  const headers = { "X-Withdrawal-Code": crypto.randomUUID() };
  assert.equal(await send("Uno", bucket, origin, headers), 204);
  assert.equal(await send("Dos", bucket), 204);
  assert.equal(await send(undefined, bucket, origin, headers, "false", "DELETE"), 204);
  assert.deepEqual([...bucket.values()], ["Dos\n"]);
});

import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storage } from "../server/storage.js";

test("VPS guarda una frase por archivo, evita sobrescrituras y purga a los 30 días", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "uva-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = join(root, "ranking-es-v1");
  const bucket = await storage(root);
  const headers = { "X-Withdrawal-Code": crypto.randomUUID() };
  assert.equal(await send("A\nB", bucket, origin, headers), 204);
  assert.equal(await send("Otro", bucket, origin, headers), 409);
  const day = 86400000;
  await bucket.purge(Date.now() + 29 * day);
  const [name] = await readdir(folder);
  assert.equal(await readFile(join(folder, name), "utf8"), "A B\n");
  await bucket.purge(Date.now() + 30 * day + 1000);
  assert.deepEqual(await readdir(folder), []);
});
