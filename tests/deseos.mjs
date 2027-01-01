import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../server/deseos.js";
import { createSecurityContext } from "../server/security.js";
import { solveChallenge } from "../src/adapters/pow.ts";

const origin = "https://example.org";
async function send(body, bucket, source = origin, headers = {}, enabled = "true", method = "POST") {
  const security = createSecurityContext({ POW_DIFFICULTY: "8" });
  const env = { DESEOS: bucket, SECURITY: security, RANKING_ENABLED: enabled };
  const ipKey = "test-ip";
  let powHeaders = {};
  if (method === "POST" && enabled === "true") {
    const chRes = await onRequest({
      request: new Request(origin + "/api/challenge", {
        method: "GET",
        headers: {
          "X-Challenge-Request": "1",
          "Sec-Fetch-Site": "same-origin",
          "Sec-Fetch-Mode": "cors",
          "Sec-Fetch-Dest": "empty",
        },
      }),
      env,
      ipKey,
    });
    const { challenge, difficulty } = await chRes.json();
    const nonce = await solveChallenge(challenge, difficulty);
    powHeaders = { "X-Pow-Challenge": challenge, "X-Pow-Nonce": nonce };
  }
  const request = new Request(origin + "/api/deseos", {
    method, body, headers: {
      Origin: source, "X-Consent": "ranking-es-v1",
      "X-Withdrawal-Code": crypto.randomUUID(),
      ...powHeaders,
      ...headers,
    },
  });
  return (await onRequest({ request, env, ipKey })).status;
}

test("Cada deseo se guarda por separado", async () => {
  const lines = new Map();
  const bucket = { put: (key, value) => lines.set(key, value) };
  const max = "🍇".repeat(400);
  assert.deepEqual(await Promise.all([
    send(" Hola\r\n mundo\u2028feliz ", bucket), send(max, bucket),
  ]), [204, 204]);
  assert.equal(lines.size, 2);
  assert.deepEqual([...lines.values()].sort(), ["Hola mundo feliz", max]);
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
  assert.deepEqual([...bucket.values()], ["Dos"]);
});

import { mkdtemp, mkdir, writeFile, utimes, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storage, consent } from "../server/storage.js";
import { importFiles } from "../server/import.js";

function fixture() {
  const rows = new Map();
  const env = {
    SUPABASE_URL: "https://example.org",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    WISH_KEY: "af".repeat(32),
  };
  const db = storage(env, async (url, options) => {
    assert.equal(url.pathname, "/rest/v1/deseos");
    assert.equal(options.headers.apikey, env.SUPABASE_SECRET_KEY);
    const hash = url.searchParams.get("withdrawal_hash");
    const time = url.searchParams.get("created_at");
    if (options.method === "POST") {
      const row = JSON.parse(options.body);
      if (rows.has(row.withdrawal_hash))
        return Response.json({ code: "23505" }, { status: 409 });
      rows.set(row.withdrawal_hash, row);
    } else if (options.method === "GET") {
      return Response.json([...rows.values()].filter(r =>
        !hash || r.withdrawal_hash > hash.slice(3)));
    } else if (hash) {
      rows.delete(hash.slice(3));
    } else {
      assert.ok(time.startsWith("lte."));
      for (const [id, row] of rows)
        if (row.created_at <= time.slice(4)) rows.delete(id);
    }
    return new Response(null, { status: 204 });
  });
  return { db, rows };
}

test("Cifra en el VPS, autentica cada registro y permite la retirada", async () => {
  const { db, rows } = fixture();
  const headers = { "X-Withdrawal-Code": crypto.randomUUID() };
  assert.equal(await send("Año feliz 🍇", db, origin, headers), 204);
  assert.equal(await send("Otro", db, origin, headers), 409);
  const [row] = rows.values();
  assert.match(row.withdrawal_hash, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(row).includes("feliz"));
  assert.equal(db.decryptRow(row), "Año feliz 🍇");
  assert.deepEqual(await Array.fromAsync(db.messages()), ["Año feliz 🍇"]);
  row.ciphertext = (row.ciphertext[0] === "A" ? "B" : "A") + row.ciphertext.slice(1);
  assert.throws(() => db.decryptRow(row));
  await assert.rejects(Array.fromAsync(db.messages()));
  assert.equal(await send(undefined, db, origin, headers, "false", "DELETE"), 204);
  assert.equal(rows.size, 0);
});

test("Importa sin duplicar, conserva la caducidad y omite archivos vencidos", async t => {
  const { db, rows } = fixture();
  const root = await mkdtemp(join(tmpdir(), "uva-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, consent));
  const day = 86400000;
  for (const [id, age] of [["a", 28], ["b", 31]]) {
    const path = join(root, consent, id.repeat(64) + ".txt");
    await writeFile(path, "Hola\n");
    const date = new Date(Date.now() - age * day);
    await utimes(path, date, date);
  }
  assert.deepEqual(await importFiles(root, db), { imported: 1, expired: 1, duplicates: 0 });
  assert.equal((await importFiles(root, db)).duplicates, 1);
  assert.ok(rows.has("a".repeat(64)));
  await db.purge(Date.now() + day);
  assert.equal(rows.size, 1);
  await db.purge(Date.now() + 2 * day);
  assert.equal(rows.size, 0);
});
