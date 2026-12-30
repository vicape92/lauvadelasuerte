import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  computeTotalGrapes,
  formatGrapeCount,
  grapeCountLabel,
  parseCounterBase,
} from "../src/domain/counter.ts";
import { counterStorage } from "../server/storage.js";
import { createCounterHandler } from "../server/counter.js";
import { createSecurityContext } from "../server/security.js";
import { loadSite } from "../server/static.js";

const origin = "https://lauvadelasuerte.es";

test("Dominio de contador valida el valor base, suma con seguridad y formatea en español", () => {
  assert.equal(parseCounterBase(undefined), 0);
  assert.equal(parseCounterBase(""), 0);
  assert.equal(parseCounterBase("0"), 0);
  assert.equal(parseCounterBase("  1250 "), 1250);
  assert.equal(parseCounterBase(420), 420);
  assert.equal(parseCounterBase("-5"), 0);
  assert.equal(parseCounterBase("12.5"), 0);
  assert.equal(parseCounterBase("1e5"), 0);
  assert.equal(parseCounterBase('100" onclick="alert(1)'), 0);
  assert.equal(parseCounterBase("1000000000"), 0);

  assert.equal(computeTotalGrapes("1250", 37), 1287);
  assert.equal(computeTotalGrapes("bad", 12), 12);
  assert.equal(computeTotalGrapes("500", -4), 500);

  assert.equal(grapeCountLabel(0), "uvas creadas");
  assert.equal(grapeCountLabel(1), "uva creada");
  assert.equal(grapeCountLabel(2), "uvas creadas");
  assert.match(formatGrapeCount(12500), /^12[.,\s\u00a0]?500$/);
});

test("counterStorage consulta uvas_stats y ejecuta increment_uvas_count en Supabase", async () => {
  let realTotal = 14;
  const calls = [];
  const store = counterStorage(
    {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "sb_secret_test",
    },
    async (url, options) => {
      calls.push({ path: url.pathname, search: url.search, method: options.method });
      assert.equal(options.headers.apikey, "sb_secret_test");
      if (url.pathname === "/rest/v1/uvas_stats" && options.method === "GET") {
        return Response.json([{ total: realTotal }]);
      }
      if (url.pathname === "/rest/v1/rpc/increment_uvas_count" && options.method === "POST") {
        realTotal += 1;
        return Response.json(realTotal);
      }
      return new Response(null, { status: 404 });
    },
  );

  assert.equal(await store.get(), 14);
  assert.equal(await store.increment(), 15);
  assert.equal(await store.get(), 15);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].search, "?id=eq.1&select=total");
});

test("/api/uvas suma la base del .env al contador de Supabase, cachea lecturas y protege escrituras", async () => {
  let clock = 1_700_000_000_000;
  let dbReal = 10;
  let getCalls = 0;
  let failReads = false;

  const counter = {
    async get() {
      getCalls += 1;
      if (failReads) throw Error("Supabase down");
      return dbReal;
    },
    async increment() {
      dbReal += 1;
      return dbReal;
    },
  };

  const security = createSecurityContext(
    {
      RATE_LIMIT_COUNTER_POST_10M: "2",
      RATE_LIMIT_COUNTER_POST_24H: "5",
      RATE_LIMIT_COUNTER_POST_GLOBAL_1M: "10",
    },
    { now: () => clock },
  );
  const env = {
    COUNTER: counter,
    SECURITY: security,
    GRAPE_COUNTER_BASE: "500",
  };
  const handler = createCounterHandler({
    cacheTtlMs: 15_000,
    now: () => clock,
  });

  // GET devuelve base + real (500 + 10 = 510).
  const g1 = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "GET",
      headers: {
        "Sec-Fetch-Site": "same-origin",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Dest": "empty",
      },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(g1.status, 200);
  assert.deepEqual(await g1.json(), { count: 510 });
  assert.equal(getCalls, 1);

  // Segunda lectura dentro del TTL usa caché (sin consultar Supabase de nuevo).
  const g2 = await handler({
    request: new Request(origin + "/api/uvas", { method: "GET" }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(g2.status, 200);
  assert.deepEqual(await g2.json(), { count: 510 });
  assert.equal(getCalls, 1);

  // POST sin cabecera X-Grape-Created o cross-site se rechaza con 403.
  const badHeader = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: { Origin: origin },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(badHeader.status, 403);

  const crossOrigin = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "X-Grape-Created": "1",
      },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(crossOrigin.status, 403);

  // Honeypot relleno -> 403.
  const hp = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Grape-Created": "1",
        "X-Hp": "https://bot.example",
      },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(hp.status, 403);

  // POST válido incrementa en Supabase y actualiza la caché inmediatamente (500 + 11 = 511).
  const p1 = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Grape-Created": "1",
        "Sec-Fetch-Site": "same-origin",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Dest": "empty",
      },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(p1.status, 200);
  assert.deepEqual(await p1.json(), { count: 511 });

  // Segundo POST válido -> 512.
  const p2 = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: { Origin: origin, "X-Grape-Created": "1" },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(p2.status, 200);
  assert.deepEqual(await p2.json(), { count: 512 });

  // Tercer POST desde la misma IP supera RATE_LIMIT_COUNTER_POST_10M=2 -> 429.
  const p3 = await handler({
    request: new Request(origin + "/api/uvas", {
      method: "POST",
      headers: { Origin: origin, "X-Grape-Created": "1" },
    }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(p3.status, 429);
  assert.ok(Number(p3.headers.get("Retry-After")) >= 1);

  // Tras expirar caché, si Supabase falla temporalmente sirve el último valor conocido.
  clock += 20_000;
  failReads = true;
  const gStale = await handler({
    request: new Request(origin + "/api/uvas", { method: "GET" }),
    env,
    ipKey: "ip-1",
  });
  assert.equal(gStale.status, 200);
  assert.deepEqual(await gStale.json(), { count: 512 });
});

test("loadSite inyecta data-counter-base validado y la migración endurece uvas_stats con RLS", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "uva-counter-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), '<html lang="es"><body>ok</body></html>');

  const fetchIndex = async (baseValue) => {
    const handler = await loadSite(dir, "false", "", origin, baseValue);
    let body = Buffer.alloc(0);
    handler(
      { method: "GET", url: "/" },
      {
        writeHead() {
          return this;
        },
        end(chunk) {
          if (chunk) body = Buffer.from(chunk);
        },
      },
    );
    return body.toString("utf8");
  };

  assert.ok((await fetchIndex("1500")).includes('data-counter-base="1500"'));
  assert.ok((await fetchIndex('100" onclick="x')).includes('data-counter-base="0"'));

  const sql = readFileSync(
    resolve("supabase/migrations/20261230140000_uvas_stats.sql"),
    "utf8",
  );
  assert.match(sql, /create table public\.uvas_stats/i);
  assert.match(sql, /force row level security/i);
  assert.match(sql, /revoke all on public\.uvas_stats from public, anon, authenticated, service_role/i);
  assert.match(sql, /create or replace function public\.increment_uvas_count\(\)/i);
  assert.match(sql, /grant execute on function public\.increment_uvas_count\(\) to service_role/i);
});
