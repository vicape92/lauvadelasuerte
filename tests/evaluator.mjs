import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  WISH_CATEGORIES,
  WISH_CONCEPTS,
  CATEGORY_MAP,
  buildPrimaryQuestions,
  buildRefinementQuestions,
} from "../evaluator/taxonomy.ts";
import {
  createMetricsAccumulator,
  finalizeAggregateCounts,
  buildDeterministicEditorialFallback,
} from "../evaluator/aggregator.ts";
import {
  prefilterWish,
  createWishEvaluationChain,
  createEditorialChain,
  processQueueBatch,
  syncLiveMetricsSnapshot,
  runEditorialRefresh,
  runEvaluation,
  ZdrNoopTracer,
} from "../evaluator/pipeline.ts";
import {
  computeNextRun,
  getLocalDateTimeParts,
  isWithinEvaluationWindow,
} from "../evaluator/scheduler.ts";
import { metricsStorage } from "../server/metricsStorage.js";
import { classificationStorage } from "../server/classificationStorage.js";
import { storage } from "../server/storage.js";
import {
  createMetricsService,
  injectAnalyticsSsr,
  injectLandingMetricsSsr,
  LANDING_SSR_END,
  LANDING_SSR_START,
  SSR_PLACEHOLDER,
} from "../server/metricsApi.js";
import { createSecurityContext } from "../server/security.js";
import { loadSite } from "../server/static.js";

test("Taxonomía cerrada cumple 12 macro-categorías, <= 80 conceptos y 10 preguntas deterministas", () => {
  assert.equal(WISH_CATEGORIES.length, 12);
  assert.ok(WISH_CONCEPTS.length >= 50 && WISH_CONCEPTS.length <= 80);

  const catIds = new Set(WISH_CATEGORIES.map((c) => c.id));
  assert.equal(catIds.size, WISH_CATEGORIES.length);

  const conceptIds = new Set(WISH_CONCEPTS.map((c) => c.id));
  assert.equal(conceptIds.size, WISH_CONCEPTS.length);
  for (const concept of WISH_CONCEPTS) {
    assert.ok(CATEGORY_MAP.has(concept.category), `Categoría inválida en ${concept.id}`);
  }

  const questions = buildPrimaryQuestions();
  assert.equal(Object.keys(questions).length, 10);
  assert.equal(questions.es_valido.type, "noul");
  assert.equal(questions.tipo_deseo.type, "choice");
  assert.equal(questions.concepto_deseo.type, "choice");
  assert.equal(questions.es_concreto.type, "noul");
  assert.equal(questions.expresa_gratitud.type, "noul");
  assert.equal(questions.expresa_superacion.type, "noul");
  assert.equal(questions.tiene_humor.type, "noul");

  const refine = buildRefinementQuestions(["salud", "familia"], ["buena_salud", "union_familiar"]);
  assert.deepEqual(Object.keys(refine).sort(), ["concepto_deseo", "tipo_deseo"]);
});

test("Pre-filtro determinista descarta solo basura pura y acepta mensajes expresivos en español", () => {
  assert.equal(prefilterWish(""), false);
  assert.equal(prefilterWish("   "), false);
  assert.equal(prefilterWish("https://spam.example/promo"), false);
  assert.equal(prefilterWish("aaaaaaaaaa"), false);
  assert.equal(prefilterWish("Feliz añoooooooo!"), true);
  assert.equal(prefilterWish("Suerte!!!!!!!!"), true);
  assert.equal(prefilterWish("Paz"), true);
  assert.equal(prefilterWish("Mucha salud y paz para 2027"), true);
});

test("Pipeline LangChain aplica desempate determinista en Decision 2, elimina texto en RAM y nunca expone deseos a Helium ni a Supabase", async () => {
  const secretToken = "SECRETO_DESEO_PRIVADO_999";
  let primaryCalls = 0;
  let refineCalls = 0;
  let heliumInputSerialized = "";
  let persistedRecord = null;

  const decisionsClient = {
    model: "gemini-decision-2",
    async evaluate(wishText, questions) {
      const qKeys = Object.keys(questions);
      if (qKeys.length === 10) {
        primaryCalls++;
        const isAmbiguous = wishText.includes("ambiguo");
        const isTravel = wishText.includes("viaje");
        return {
          es_valido: { type: "noul", noul: 0.96, confidence: 0.96 },
          tipo_deseo: {
            type: "choice",
            choice: isTravel ? "viajes" : "salud",
            confidence: isAmbiguous ? 0.42 : 0.88,
            probabilities: isTravel
              ? { viajes: 0.82, felicidad: 0.25, salud: 0.05 }
              : isAmbiguous
                ? { salud: 0.42, familia: 0.39, felicidad: 0.19 }
                : { salud: 0.88, familia: 0.24, felicidad: 0.04 },
          },
          concepto_deseo: {
            type: "choice",
            choice: isTravel ? "viajar_mas" : "buena_salud",
            confidence: isAmbiguous ? 0.45 : 0.84,
            probabilities: isTravel
              ? { viajar_mas: 0.78, escapadas_juntos: 0.18 }
              : { buena_salud: 0.84, union_familiar: 0.16, paz_mental: 0.14 },
          },
          emocion: {
            type: "choice",
            choice: "esperanza",
            confidence: 0.85,
            probabilities: { esperanza: 0.85, gratitud: 0.15 },
          },
          destinatario: {
            type: "choice",
            choice: "hacia_ti",
            confidence: 0.8,
            probabilities: { hacia_ti: 0.8, generico: 0.2 },
          },
          naturaleza: {
            type: "choice",
            choice: "emocional",
            confidence: 0.79,
            probabilities: { emocional: 0.79, mixto: 0.21 },
          },
          es_concreto: { type: "noul", noul: isTravel ? 0.9 : 0.2, confidence: 0.9 },
          expresa_gratitud: { type: "noul", noul: 0.75, confidence: 0.75 },
          expresa_superacion: { type: "noul", noul: 0.3, confidence: 0.7 },
          tiene_humor: { type: "noul", noul: 0.1, confidence: 0.9 },
        };
      }
      // Segunda pasada focalizada (desempate determinista)
      refineCalls++;
      return {
        tipo_deseo: {
          type: "choice",
          choice: "familia",
          confidence: 0.77,
          probabilities: { familia: 0.77, salud: 0.23 },
        },
        concepto_deseo: {
          type: "choice",
          choice: "union_familiar",
          confidence: 0.74,
          probabilities: { union_familiar: 0.74, buena_salud: 0.26 },
        },
      };
    },
  };

  const editorialClient = {
    model: "gemini-helium",
    async summarize(metrics) {
      heliumInputSerialized = JSON.stringify(metrics);
      return {
        headline: "La salud lidera el pulso de deseos en España",
        summary: "Resumen editorial basado únicamente en métricas agregadas.",
        highlights: ["Dato agregado 1", "Dato agregado 2", "Dato agregado 3"],
        source: "gemini-helium",
      };
    },
  };

  const metricsStore = {
    async upsert(record) {
      persistedRecord = record;
    },
  };

  // Verificación directa del chain por deseo: no debe quedar texto en el resultado
  const singleChain = createWishEvaluationChain({ decisionsClient });
  const singleOut = await singleChain.invoke(`Deseo ambiguo ${secretToken}`);
  assert.equal("text" in singleOut, false);
  assert.equal(singleOut.refined, true);
  assert.equal(singleOut.primaryCategory, "familia");
  assert.equal(singleOut.primaryConcept, "union_familiar");

  // Ejecución completa en streaming con 22 deseos (2 basura prefiltrados + 20 válidos)
  primaryCalls = 0;
  refineCalls = 0;
  async function* fakeStream() {
    yield "   ";
    yield "https://spam.example";
    for (let i = 0; i < 12; i++) yield `Salud para todos ${secretToken} ${i}`;
    for (let i = 0; i < 6; i++) yield `Un gran viaje en 2027 ${secretToken} ${i}`;
    for (let i = 0; i < 2; i++) yield `Deseo ambiguo ${secretToken} ${i}`;
  }

  const record = await runEvaluation({
    wishStream: fakeStream(),
    decisionsClient,
    editorialClient,
    metricsStore,
    config: {
      snapshotDate: "2027-01-01",
      minWishesPublic: 20,
      minBucketCount: 5,
      batchSize: 5,
      maxConcurrency: 3,
      maxWishes: 100,
    },
  });

  assert.equal(primaryCalls, 20);
  assert.equal(refineCalls, 2);
  assert.equal(record.status, "published");
  assert.equal(record.total_processed, 22);
  assert.equal(record.valid_wishes, 20);
  assert.equal(record.sampled, false);
  assert.equal(record.payload.refinedWishes, 2);
  assert.equal(record.payload.top10[0].id, "salud");
  assert.equal(record.payload.editorial?.source, "gemini-helium");

  // Garantía estricta anti-fugas: el texto del deseo jamás llegó a Helium ni a Supabase
  assert.ok(!heliumInputSerialized.includes(secretToken));
  assert.ok(!JSON.stringify(persistedRecord).includes(secretToken));
});

test("k-anonymity oculta desgloses por debajo de minWishesPublic y suprime buckets < minBucketCount", () => {
  const accSmall = createMetricsAccumulator();
  for (let i = 0; i < 19; i++) {
    accSmall.record({
      valid: true,
      primaryCategory: "salud",
      primaryConcept: "buena_salud",
      emotion: "esperanza",
      recipient: "hacia_ti",
      nature: "emocional",
      categoryConfidence: 0.9,
      conceptConfidence: 0.9,
    });
  }
  const smallPayload = accSmall.finalize({
    snapshotDate: "2027-01-01",
    minWishesPublic: 20,
    minBucketCount: 5,
  });
  assert.equal(smallPayload.status, "collecting");
  assert.deepEqual(smallPayload.top10, []);
  assert.deepEqual(smallPayload.concepts, []);
  assert.equal(smallPayload.editorial, null);

  // Con 20 deseos: 17 salud + 3 humor -> humor (< 5) se suprime por k-anonymity
  accSmall.record({
    valid: true,
    primaryCategory: "humor",
    primaryConcept: "broma_ironia",
    emotion: "humor",
    recipient: "generico",
    nature: "emocional",
    categoryConfidence: 0.8,
    conceptConfidence: 0.8,
  });
  const pub = accSmall.finalize({
    snapshotDate: "2027-01-01",
    minWishesPublic: 20,
    minBucketCount: 5,
  });
  assert.equal(pub.status, "published");
  assert.equal(pub.top10.length, 1);
  assert.equal(pub.top10[0].id, "salud");
  assert.ok(!pub.concepts.some((c) => c.id === "broma_ironia"));

  const fallback = buildDeterministicEditorialFallback(pub);
  assert.equal(fallback.source, "deterministic-fallback");
  assert.ok(fallback.headline.length > 10);
  assert.ok(fallback.highlights.length >= 2);
});

test("Tope maxWishes marca sampled=true sin consumir más deseos del stream", async () => {
  let yielded = 0;
  async function* bigStream() {
    for (let i = 0; i < 50; i++) {
      yielded++;
      yield `Deseo válido número ${i}`;
    }
  }
  const decisionsClient = {
    model: "gemini-decision-2",
    async evaluate() {
      return {
        es_valido: { type: "noul", noul: 0.9, confidence: 0.9 },
        tipo_deseo: { type: "choice", choice: "salud", confidence: 0.9, probabilities: { salud: 0.9 } },
        concepto_deseo: { type: "choice", choice: "buena_salud", confidence: 0.9, probabilities: { buena_salud: 0.9 } },
        emocion: { type: "choice", choice: "esperanza", confidence: 0.9, probabilities: { esperanza: 0.9 } },
        destinatario: { type: "choice", choice: "generico", confidence: 0.9, probabilities: { generico: 0.9 } },
        naturaleza: { type: "choice", choice: "emocional", confidence: 0.9, probabilities: { emocional: 0.9 } },
        es_concreto: { type: "noul", noul: 0.2, confidence: 0.8 },
        expresa_gratitud: { type: "noul", noul: 0.2, confidence: 0.8 },
        expresa_superacion: { type: "noul", noul: 0.2, confidence: 0.8 },
        tiene_humor: { type: "noul", noul: 0.1, confidence: 0.9 },
      };
    },
  };
  const editorialClient = {
    model: "gemini-helium",
    async summarize() {
      return { headline: "Ok", summary: "Ok resumen", highlights: ["Uno", "Dos"], source: "gemini-helium" };
    },
  };

  const record = await runEvaluation({
    wishStream: bigStream(),
    decisionsClient,
    editorialClient,
    metricsStore: { async upsert() {} },
    config: { snapshotDate: "2027-01-02", maxWishes: 10, minWishesPublic: 5, minBucketCount: 2, batchSize: 4 },
  });

  assert.equal(record.sampled, true);
  assert.equal(record.total_processed, 10);
  assert.equal(yielded, 11); // 10 procesados + 1 comprobación de existencia de más registros
});

test("Planificador Europe/Madrid ejecuta cada 3 horas hasta el 5 de enero de 2027 inclusive y se detiene después", () => {
  // 1 ene 2027 11:30 UTC = 12:30 CET Madrid -> siguiente franja de 3 h hoy a las 15:00 CET (14:00 UTC)
  const slotMidday = computeNextRun({
    now: new Date("2027-01-01T11:30:00Z"),
    timeZone: "Europe/Madrid",
    intervalHours: 3,
    targetMinute: 0,
    endDate: "2027-01-05",
  });
  assert.ok(slotMidday);
  assert.equal(slotMidday.runDate, "2027-01-01");
  assert.equal(slotMidday.runHour, 15);
  assert.equal(new Date(slotMidday.runAtMs).toISOString(), "2027-01-01T14:00:00.000Z");

  // 4 ene 2027 21:30 UTC = 22:30 CET -> salta al 5 ene 2027 00:00 CET (23:00 UTC del día 4)
  const nextDaySlot = computeNextRun({
    now: new Date("2027-01-04T21:30:00Z"),
    timeZone: "Europe/Madrid",
    intervalHours: 3,
    targetMinute: 0,
    endDate: "2027-01-05",
  });
  assert.ok(nextDaySlot);
  assert.equal(nextDaySlot.runDate, "2027-01-05");
  assert.equal(nextDaySlot.runHour, 0);
  assert.equal(new Date(nextDaySlot.runAtMs).toISOString(), "2027-01-04T23:00:00.000Z");

  // 5 ene 2027 19:30 UTC = 20:30 CET -> última franja del 5 de enero a las 21:00 CET (20:00 UTC)
  const finalSlot = computeNextRun({
    now: new Date("2027-01-05T19:30:00Z"),
    timeZone: "Europe/Madrid",
    intervalHours: 3,
    targetMinute: 0,
    endDate: "2027-01-05",
  });
  assert.ok(finalSlot);
  assert.equal(finalSlot.runDate, "2027-01-05");
  assert.equal(finalSlot.runHour, 21);
  assert.equal(new Date(finalSlot.runAtMs).toISOString(), "2027-01-05T20:00:00.000Z");

  // 5 ene 2027 20:30 UTC (21:30 CET, ya pasó la última franja de las 21:00 del día 5) -> null
  const afterFinal = computeNextRun({
    now: new Date("2027-01-05T20:30:00Z"),
    timeZone: "Europe/Madrid",
    intervalHours: 3,
    targetMinute: 0,
    endDate: "2027-01-05",
  });
  assert.equal(afterFinal, null);

  assert.equal(isWithinEvaluationWindow("2027-01-05", "2027-01-05"), true);
  assert.equal(isWithinEvaluationWindow("2027-01-06", "2027-01-05"), false);
  assert.equal(getLocalDateTimeParts(new Date("2027-01-05T22:30:00Z"), "Europe/Madrid").dateStr, "2027-01-05");
  assert.equal(getLocalDateTimeParts(new Date("2027-01-05T23:30:00Z"), "Europe/Madrid").dateStr, "2027-01-06");
});

test("metricsStorage, /api/deseos-metricas y SSR en static.js validan entradas, escapan HTML, omiten jerga técnica y respetan CSP sin inline", async (t) => {
  const rows = new Map();
  let getCalls = 0;

  const store = metricsStorage(
    {
      SUPABASE_URL: "https://example.org",
      SUPABASE_SECRET_KEY: "sb_secret_test",
    },
    async (url, options) => {
      assert.equal(url.pathname, "/rest/v1/deseos_metricas");
      if (options.method === "POST") {
        const rec = JSON.parse(options.body);
        rows.set(rec.snapshot_date, rec);
        return new Response(null, { status: 204 });
      }
      getCalls++;
      const eqDate = url.searchParams.get("snapshot_date");
      if (eqDate) {
        const found = rows.get(eqDate.slice(3));
        return Response.json(found ? [found] : []);
      }
      return Response.json([...rows.values()]);
    },
  );

  await assert.rejects(() => store.getByDate("2027-01-01; DROP TABLE"));

  const sampleRecord = {
    snapshot_date: "2027-01-02",
    generated_at: "2027-01-02T03:00:00.000Z",
    status: "published",
    total_processed: 55,
    valid_wishes: 50,
    sampled: false,
    decision_model: "gemini-decision-2",
    editorial_model: "gemini-helium",
    payload: {
      schemaVersion: 1,
      evaluatorVersion: 2,
      snapshotDate: "2027-01-02",
      generatedAt: "2027-01-02T03:00:00.000Z",
      status: "published",
      minWishesPublic: 20,
      minBucketCount: 3,
      totalProcessed: 55,
      validWishes: 50,
      discardedWishes: 5,
      refinedWishes: 3,
      sampled: false,
      avgCategoryConfidence: 0.87,
      avgConceptConfidence: 0.81,
      top10: [
        { id: "salud", label: "Salud y bienestar", primaryCount: 25, primaryPct: 50, totalPresenceCount: 32, totalPresencePct: 64 },
      ],
      concepts: [
        { id: "buena_salud", label: "Buena salud", category: "salud", count: 22, pct: 44, tier: 1 },
      ],
      emotions: [{ id: "esperanza", label: "Esperanza y optimismo", count: 30, pct: 60 }],
      recipients: [{ id: "hacia_ti", label: "Hacia ti", count: 28, pct: 56 }],
      natures: [{ id: "emocional", label: "Emocional y relacional", count: 35, pct: 70 }],
      intentRates: { concretePct: 40, genericPct: 60, gratitudePct: 34, resiliencePct: 18, humorPct: 12 },
      editorial: {
        headline: 'Titular <script>alert(1)</script> seguro',
        summary: "Resumen editorial seguro.",
        highlights: ["Hallazgo 1", "Hallazgo 2"],
        source: "gemini-helium",
      },
    },
  };

  await store.upsert(sampleRecord);
  const fetched = await store.getByDate("2027-01-02");
  assert.equal(fetched.valid_wishes, 50);

  const security = createSecurityContext({ RATE_LIMIT_METRICS_GET_1M: "5" });
  const service = createMetricsService({ metricsDb: store, cacheTtlMs: 60_000 });
  const origin = "https://lauvadelasuerte.es";

  // POST rechazado -> 405
  const postRes = await service.handleApiRequest({
    request: new Request(origin + "/api/deseos-metricas", { method: "POST" }),
    env: { SECURITY: security },
    ipKey: "ip-1",
  });
  assert.equal(postRes.status, 405);

  // Cross-site Fetch Metadata rechazado -> 403
  const crossRes = await service.handleApiRequest({
    request: new Request(origin + "/api/deseos-metricas", {
      method: "GET",
      headers: { "Sec-Fetch-Site": "cross-site" },
    }),
    env: { SECURITY: security },
    ipKey: "ip-1",
  });
  assert.equal(crossRes.status, 403);

  // Dos GET consecutivos usan la caché en RAM (solo 1 lectura a Supabase)
  const beforeCalls = getCalls;
  const ok1 = await service.handleApiRequest({
    request: new Request(origin + "/api/deseos-metricas", { method: "GET" }),
    env: { SECURITY: security },
    ipKey: "ip-1",
  });
  assert.equal(ok1.status, 200);
  const data = await ok1.json();
  assert.equal(data.latest.validWishes, 50);
  assert.equal(data.history.length, 1);
  assert.equal("avgCategoryConfidence" in data.latest, false);
  assert.equal("decisionModel" in data.latest, false);

  const ok2 = await service.handleApiRequest({
    request: new Request(origin + "/api/deseos-metricas", { method: "GET" }),
    env: { SECURITY: security },
    ipKey: "ip-1",
  });
  assert.equal(ok2.status, 200);
  assert.equal(getCalls - beforeCalls, 1);

  // Inyección SSR escapa HTML malicioso, no introduce scripts/estilos inline ni jerga técnica
  const template = `<!doctype html><html lang="es"><head><script type="application/ld+json">{"dateModified": "2026-12-30"}</script></head><body><section>${SSR_PLACEHOLDER}</section></body></html>`;
  const ssrHtml = injectAnalyticsSsr(template, data);
  assert.ok(!ssrHtml.includes("<script>alert(1)</script>"));
  assert.ok(ssrHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(ssrHtml.includes('"dateModified": "2027-01-02"'));
  assert.doesNotMatch(ssrHtml, /\sstyle\s*=/i);
  assert.doesNotMatch(ssrHtml, /\bon[a-z]+\s*=/i);
  assert.doesNotMatch(ssrHtml, /\bRAM\b/i);
  assert.doesNotMatch(ssrHtml, /confianza media/i);
  assert.doesNotMatch(ssrHtml, /gemini-decision/i);

  // Integración con static.js serveDynamicHtml
  const dir = await mkdtemp(join(tmpdir(), "uva-ssr-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "deseos-espana-2027"), { recursive: true });
  await writeFile(join(dir, "index.html"), '<html lang="es"><body>home</body></html>');
  await writeFile(join(dir, "deseos-espana-2027/index.html"), template);

  const site = await loadSite(dir, "true", "", origin, 0);
  let status = 0;
  let headers = {};
  let body = "";
  site.serveDynamicHtml(
    { method: "GET", url: "/deseos-espana-2027/", headers: {} },
    {
      writeHead(s, h) {
        status = s;
        headers = h;
        return this;
      },
      end(chunk) {
        body = chunk ? Buffer.from(chunk).toString("utf8") : "";
      },
    },
    "/deseos-espana-2027/index.html",
    "2027-01-02:1",
    (html) => injectAnalyticsSsr(html, data),
  );
  assert.equal(status, 200);
  assert.ok(headers["Content-Security-Policy"].includes("style-src 'self'"));
  assert.ok(body.includes("Salud y bienestar"));
});

test("evaluator/index.ts está disponible en el contexto y la página pública no expone jerga técnica", async () => {
  const { existsSync } = await import("node:fs");
  const { readFile } = await import("node:fs/promises");
  const dockerignoreUrl = new URL("../.dockerignore", import.meta.url);
  if (existsSync(dockerignoreUrl)) {
    const dockerignore = await readFile(dockerignoreUrl, "utf8");
    assert.match(dockerignore, /^!evaluator\/\*\*$/m);
  }
  const pageHtml = await readFile(
    new URL("../public/deseos-espana-2027/index.html", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(pageHtml, /\bRAM\b/i);
  assert.doesNotMatch(pageHtml, /confianza media/i);
  await import("../evaluator/index.ts");
});

test("injectLandingMetricsSsr muestra solo frase del evaluador, Top 3 y enlace al análisis, y static.js cachea ambas rutas", async (t) => {
  const bundle = {
    latest: {
      snapshotDate: "2027-01-02",
      generatedAt: "2027-01-02T11:00:00.000Z",
      status: "published",
      minWishesPublic: 20,
      validWishes: 120,
      sampled: false,
      top10: [
        { id: "salud", label: "Salud y bienestar", primaryPct: 38.5, totalPresencePct: 54 },
        { id: "familia", label: "Familia y hogar", primaryPct: 24, totalPresencePct: 41 },
        { id: "amor", label: "Amor y pareja", primaryPct: 16, totalPresencePct: 29 },
        { id: "viajes", label: "Viajes y aventuras", primaryPct: 11, totalPresencePct: 18 },
        { id: "trabajo", label: "Trabajo y proyectos", primaryPct: 7, totalPresencePct: 12 },
      ],
      concepts: [{ id: "buena_salud", label: "Buena salud oculta", category: "salud", pct: 44, tier: 1 }],
      emotions: [{ id: "esperanza", label: "Emoción detallada oculta", pct: 60 }],
      recipients: [],
      natures: [],
      intentRates: { concretePct: 45, genericPct: 55, gratitudePct: 30, resiliencePct: 20, humorPct: 10 },
      editorial: {
        headline: 'Frase del evaluador <script>alert(1)</script> segura',
        summary: "Resumen largo exclusivo de la página de análisis.",
        highlights: ["Hallazgo exclusivo de la página de análisis"],
        source: "gemini-helium",
      },
    },
    history: [],
  };

  const landingTemplate = `<!doctype html><html lang="es"><body><section id="pulso-colectivo">${LANDING_SSR_START}<p>Fallback</p>${LANDING_SSR_END}</section></body></html>`;
  const rendered = injectLandingMetricsSsr(landingTemplate, bundle);

  assert.ok(rendered.includes("Frase del evaluador &lt;script&gt;alert(1)&lt;/script&gt; segura"));
  assert.ok(!rendered.includes("<script>alert(1)</script>"));
  assert.ok(rendered.includes("Salud y bienestar"));
  assert.ok(rendered.includes("Familia y hogar"));
  assert.ok(rendered.includes("Amor y pareja"));
  // No debe mostrar el resto (#4-#5, resumen largo, highlights, conceptos ni emociones)
  assert.ok(!rendered.includes("Viajes y aventuras"));
  assert.ok(!rendered.includes("Trabajo y proyectos"));
  assert.ok(!rendered.includes("Resumen largo exclusivo"));
  assert.ok(!rendered.includes("Hallazgo exclusivo"));
  assert.ok(!rendered.includes("Buena salud oculta"));
  assert.ok(!rendered.includes("Emoción detallada oculta"));
  assert.ok(rendered.includes('href="/deseos-espana-2027/"'));
  assert.doesNotMatch(rendered, /\sstyle\s*=/i);
  assert.doesNotMatch(rendered, /\bon[a-z]+\s*=/i);

  // Estado collecting muestra progreso y enlace a la página del análisis
  const collectingRendered = injectLandingMetricsSsr(landingTemplate, {
    latest: { status: "collecting", validWishes: 9, minWishesPublic: 20 },
    history: [],
  });
  assert.ok(collectingRendered.includes("9 / 20 deseos"));
  assert.ok(collectingRendered.includes('href="/deseos-espana-2027/"'));

  // static.js mantiene cachés dinámicas independientes para /index.html y /deseos-espana-2027/index.html
  const dir = await mkdtemp(join(tmpdir(), "uva-ssr-multi-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "deseos-espana-2027"), { recursive: true });
  await writeFile(join(dir, "index.html"), landingTemplate);
  await writeFile(
    join(dir, "deseos-espana-2027/index.html"),
    `<!doctype html><html lang="es"><body>${SSR_PLACEHOLDER}</body></html>`,
  );

  const site = await loadSite(dir, "true", "", "https://lauvadelasuerte.es", 0);
  let landingTransforms = 0;
  let analyticsTransforms = 0;

  const serve = (url, lookupPath, cacheKey, fn) => {
    let body = "";
    site.serveDynamicHtml(
      { method: "GET", url, headers: {} },
      {
        writeHead() {
          return this;
        },
        end(chunk) {
          body = chunk ? Buffer.from(chunk).toString("utf8") : "";
        },
      },
      lookupPath,
      cacheKey,
      fn,
    );
    return body;
  };

  const b1 = serve("/", "/index.html", "k1", (html) => {
    landingTransforms++;
    return injectLandingMetricsSsr(html, bundle);
  });
  const b2 = serve("/deseos-espana-2027/", "/deseos-espana-2027/index.html", "k1", (html) => {
    analyticsTransforms++;
    return injectAnalyticsSsr(html, bundle);
  });
  // Segunda ronda alternada: ambas deben servirse desde caché sin re-renderizar
  serve("/", "/index.html", "k1", (html) => {
    landingTransforms++;
    return injectLandingMetricsSsr(html, bundle);
  });
  serve("/deseos-espana-2027/", "/deseos-espana-2027/index.html", "k1", (html) => {
    analyticsTransforms++;
    return injectAnalyticsSsr(html, bundle);
  });

  assert.equal(landingTransforms, 1);
  assert.equal(analyticsTransforms, 1);
  assert.ok(b1.includes("Amor y pareja") && !b1.includes("Viajes y aventuras"));
  assert.ok(b2.includes("Viajes y aventuras"));
});

test("Cola asíncrona (classificationStorage + processQueueBatch) aísla errores parciales, reintenta con backoff y jamás guarda texto en claro", async () => {
  const secretToken = "TEXTO_PRIVADO_COLA_777";
  const deseosRows = new Map();
  const classRows = new Map();

  const env = {
    SUPABASE_URL: "https://example.org",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    WISH_KEY: "ab".repeat(32),
  };

  const deseosDb = storage(env, async (url, options) => {
    assert.equal(url.pathname, "/rest/v1/deseos");
    const row = JSON.parse(options.body);
    deseosRows.set(row.withdrawal_hash, row);
    classRows.set(row.withdrawal_hash, {
      withdrawal_hash: row.withdrawal_hash,
      status: "pending",
      attempts: 0,
    });
    return new Response(null, { status: 204 });
  });

  const classDb = classificationStorage(env, async (url, options) => {
    if (url.pathname === "/rest/v1/rpc/claim_pending_deseos") {
      const { p_limit } = JSON.parse(options.body);
      const claimed = [];
      for (const [hash, st] of classRows.entries()) {
        if (st.status !== "pending") continue;
        st.status = "processing";
        st.attempts += 1;
        const d = deseosRows.get(hash);
        claimed.push({
          withdrawal_hash: hash,
          consent: d.consent,
          ciphertext: d.ciphertext,
          attempts: st.attempts,
        });
        if (claimed.length >= p_limit) break;
      }
      return Response.json(claimed);
    }
    if (url.pathname === "/rest/v1/deseos_clasificaciones" && options.method === "PATCH") {
      const hash = url.searchParams.get("withdrawal_hash").slice(3);
      const patch = JSON.parse(options.body);
      classRows.set(hash, { ...classRows.get(hash), ...patch });
      return new Response(null, { status: 204 });
    }
    throw new Error("Ruta inesperada: " + url.pathname);
  });

  const hValid1 = "1".repeat(64);
  const hValid2 = "2".repeat(64);
  const hSpam = "3".repeat(64);
  const hTransientErr = "4".repeat(64);
  const hTampered = "5".repeat(64);

  await deseosDb.put(hValid1, `Mucha salud para todos ${secretToken}`);
  await deseosDb.put(hValid2, `Viajar mucho en 2027 ${secretToken}`);
  await deseosDb.put(hSpam, "https://spam.example/promo");
  await deseosDb.put(hTransientErr, `ERROR_503_TEMPORAL ${secretToken}`);
  await deseosDb.put(hTampered, `Deseo alterado ${secretToken}`);
  // Corrompe el ciphertext de una sola fila para comprobar aislamiento
  const tamperedRow = deseosRows.get(hTampered);
  tamperedRow.ciphertext =
    (tamperedRow.ciphertext[0] === "A" ? "B" : "A") + tamperedRow.ciphertext.slice(1);

  let decisionCalls = 0;
  const decisionsClient = {
    model: "gemini-decision-2",
    async evaluate(wishText) {
      decisionCalls++;
      if (wishText.includes("ERROR_503_TEMPORAL")) {
        throw new Error(`Gemini Decisions API falló (HTTP 503) con ${secretToken}`);
      }
      return {
        es_valido: { type: "noul", noul: 0.95, confidence: 0.95 },
        tipo_deseo: {
          type: "choice",
          choice: wishText.includes("Viajar") ? "viajes" : "salud",
          confidence: 0.9,
          probabilities: { salud: 0.9, viajes: 0.9 },
        },
        concepto_deseo: {
          type: "choice",
          choice: wishText.includes("Viajar") ? "viajar_mas" : "buena_salud",
          confidence: 0.88,
          probabilities: { buena_salud: 0.88, viajar_mas: 0.88 },
        },
        emocion: { type: "choice", choice: "esperanza", confidence: 0.85, probabilities: { esperanza: 0.85 } },
        destinatario: { type: "choice", choice: "hacia_ti", confidence: 0.8, probabilities: { hacia_ti: 0.8 } },
        naturaleza: { type: "choice", choice: "emocional", confidence: 0.8, probabilities: { emocional: 0.8 } },
        es_concreto: { type: "noul", noul: 0.7, confidence: 0.8 },
        expresa_gratitud: { type: "noul", noul: 0.2, confidence: 0.8 },
        expresa_superacion: { type: "noul", noul: 0.1, confidence: 0.8 },
        tiene_humor: { type: "noul", noul: 0.05, confidence: 0.9 },
      };
    },
  };

  const result = await processQueueBatch({
    classificationStore: classDb,
    decryptRow: deseosDb.decryptRow,
    decisionsClient,
    config: { batchSize: 10, maxConcurrency: 3, maxAttempts: 5 },
  });

  // 3 llamadas a Decision 2 (2 válidos + 1 error 503; el spam se prefiltra y el corrupto no entra)
  assert.equal(decisionCalls, 3);
  assert.deepEqual(result, {
    claimed: 5,
    succeeded: 3,
    prefiltered: 1,
    retried: 1,
    failed: 1,
  });

  assert.equal(classRows.get(hValid1).status, "done");
  assert.equal(classRows.get(hValid1).primary_category, "salud");
  assert.equal(classRows.get(hValid2).status, "done");
  assert.equal(classRows.get(hValid2).primary_category, "viajes");
  assert.equal(classRows.get(hSpam).status, "done");
  assert.equal(classRows.get(hSpam).prefiltered, true);
  assert.equal(classRows.get(hSpam).valid, false);
  assert.equal(classRows.get(hTransientErr).status, "pending");
  assert.equal(classRows.get(hTransientErr).last_error, "HTTP 503");
  assert.equal(classRows.get(hTampered).status, "failed");
  assert.equal(classRows.get(hTampered).last_error, "decrypt_error");

  // Garantía anti-fuga: ningún registro persistido ni last_error contiene el texto secreto
  assert.ok(!JSON.stringify([...classRows.values()]).includes(secretToken));
});

test("Métricas live preservan el editorial sin llamar a Helium y el ciclo cada 3 h solo invoca Helium (0 llamadas a Decision 2)", async () => {
  const snapshots = new Map();
  let editorialCalls = 0;
  let currentCounts = {
    totalProcessed: 25,
    validWishes: 24,
    discardedWishes: 1,
    refinedWishes: 2,
    catConfidenceSum: 21.6,
    conceptConfidenceSum: 20.4,
    concreteCount: 10,
    gratitudeCount: 8,
    resilienceCount: 4,
    humorCount: 2,
    primaryCategoryCounts: { salud: 14, amor: 6, familia: 4 },
    presenceCategoryCounts: { salud: 16, amor: 7, familia: 6 },
    conceptCounts: { buena_salud: 12, amor_pareja: 6, union_familiar: 4 },
    emotionCounts: { esperanza: 14, carino: 10 },
    recipientCounts: { hacia_ti: 15, familia: 9 },
    natureCounts: { emocional: 18, mixto: 6 },
    classifiedToday: 25,
    pendingCount: 0,
    processingCount: 0,
    failedCount: 0,
  };

  const classificationStore = {
    async claimPending() {
      throw new Error("El ciclo live/editorial no debe reclamar ni llamar a Decision 2");
    },
    async markClassified() {},
    async markRetry() {},
    async computeAggregates() {
      return { ...currentCounts };
    },
  };

  const metricsStore = {
    async upsert(rec) {
      snapshots.set(rec.snapshot_date, rec);
    },
    async getByDate(date) {
      return snapshots.get(date) ?? null;
    },
    async getLatest() {
      const values = [...snapshots.values()];
      return values.length ? values[values.length - 1] : null;
    },
  };

  const editorialClient = {
    model: "gemini-helium",
    async summarize(metrics) {
      editorialCalls++;
      return {
        headline: `Veredicto #${editorialCalls} con ${metrics.validWishes} deseos`,
        summary: "Retrato colectivo basado exclusivamente en contadores agregados.",
        highlights: ["Punto 1", "Punto 2", "Punto 3"],
        source: "gemini-helium",
        generatedAt: `2027-01-02T0${editorialCalls}:00:00.000Z`,
      };
    },
  };

  // 1) Primera publicación (sin editorial previo): dispara Helium 1 vez para no salir sin titular
  const first = await syncLiveMetricsSnapshot({
    classificationStore,
    editorialClient,
    metricsStore,
    decisionModel: "gemini-decision-2",
    config: { snapshotDate: "2027-01-02", minWishesPublic: 20, minBucketCount: 3 },
  });
  assert.equal(editorialCalls, 1);
  assert.equal(first.editorialGenerated, true);
  assert.equal(first.record.valid_wishes, 24);
  assert.equal(first.record.payload.editorial?.headline, "Veredicto #1 con 24 deseos");

  // 2) Llegan 6 deseos nuevos clasificados: sync live actualiza métricas SIN llamar a Helium
  currentCounts = {
    ...currentCounts,
    totalProcessed: 31,
    validWishes: 30,
    primaryCategoryCounts: { salud: 18, amor: 7, familia: 5 },
    presenceCategoryCounts: { salud: 20, amor: 9, familia: 7 },
  };
  const liveUpdate = await syncLiveMetricsSnapshot({
    classificationStore,
    editorialClient,
    metricsStore,
    decisionModel: "gemini-decision-2",
    config: { snapshotDate: "2027-01-02", minWishesPublic: 20, minBucketCount: 3 },
  });
  assert.equal(editorialCalls, 1);
  assert.equal(liveUpdate.editorialGenerated, false);
  assert.equal(liveUpdate.record.valid_wishes, 30);
  assert.equal(liveUpdate.record.payload.editorial?.headline, "Veredicto #1 con 24 deseos");

  // 3) Un usuario retira su deseo (ON DELETE CASCADE reduce agregados): reconciliación sin llamar a IA
  currentCounts = {
    ...currentCounts,
    totalProcessed: 30,
    validWishes: 29,
    primaryCategoryCounts: { salud: 17, amor: 7, familia: 5 },
    presenceCategoryCounts: { salud: 19, amor: 9, familia: 7 },
  };
  const afterWithdrawal = await syncLiveMetricsSnapshot({
    classificationStore,
    editorialClient,
    metricsStore,
    decisionModel: "gemini-decision-2",
    config: { snapshotDate: "2027-01-02", minWishesPublic: 20, minBucketCount: 3 },
  });
  assert.equal(editorialCalls, 1);
  assert.equal(afterWithdrawal.record.valid_wishes, 29);

  // 4) Ciclo editorial cada 3 horas: invoca solo a Helium sobre los 29 deseos ya agregados
  const refreshed = await runEditorialRefresh({
    classificationStore,
    editorialClient,
    metricsStore,
    decisionModel: "gemini-decision-2",
    config: { snapshotDate: "2027-01-02", minWishesPublic: 20, minBucketCount: 3 },
  });
  assert.equal(editorialCalls, 2);
  assert.equal(refreshed.record.valid_wishes, 29);
  assert.equal(refreshed.record.payload.editorial?.headline, "Veredicto #2 con 29 deseos");
  assert.equal(refreshed.record.payload.editorial?.generatedAt, "2027-01-02T02:00:00.000Z");

  // Equivalencia exacta entre finalizeAggregateCounts y createMetricsAccumulator
  const direct = finalizeAggregateCounts(currentCounts, {
    snapshotDate: "2027-01-02",
    generatedAt: "2027-01-02T02:00:00.000Z",
    minWishesPublic: 20,
    minBucketCount: 3,
  });
  assert.equal(direct.top10[0].id, "salud");
  assert.equal(direct.validWishes, 29);
});

test("Guardián ZdrNoopTracer bloquea la auto-adjunción de LangChainTracer sobre texto y createEditorialChain traza solo agregados", async () => {
  const { CallbackManager } = await import("@langchain/core/callbacks/manager");

  // 1) Con ZdrNoopTracer presente (name = "langchain_tracer"), CallbackManager no adjunta un segundo LangChainTracer
  const prevTracing = process.env.LANGSMITH_TRACING;
  process.env.LANGSMITH_TRACING = "true";
  try {
    const zdr = new ZdrNoopTracer();
    const cm = CallbackManager._configureSync([zdr]);
    const tracers = cm.handlers.filter((h) => h.name === "langchain_tracer");
    assert.equal(tracers.length, 1);
    assert.equal(tracers[0], zdr);
  } finally {
    if (prevTracing === undefined) delete process.env.LANGSMITH_TRACING;
    else process.env.LANGSMITH_TRACING = prevTracing;
  }

  // 2) createEditorialChain expone runName y recibe únicamente métricas agregadas
  const seenRuns = [];
  const editorialChain = createEditorialChain({
    editorialClient: {
      model: "gemini-helium",
      async summarize() {
        return {
          headline: "Titular agregado seguro",
          summary: "Resumen colectivo sin texto de deseos.",
          highlights: ["Uno", "Dos"],
          source: "gemini-helium",
          generatedAt: "2027-01-02T06:00:00.000Z",
        };
      },
    },
    decisionModel: "gemini-decision-2",
  });

  const payload = finalizeAggregateCounts(
    {
      totalProcessed: 20,
      validWishes: 20,
      discardedWishes: 0,
      refinedWishes: 0,
      catConfidenceSum: 18,
      conceptConfidenceSum: 17,
      concreteCount: 10,
      gratitudeCount: 5,
      resilienceCount: 3,
      humorCount: 2,
      primaryCategoryCounts: { salud: 20 },
      presenceCategoryCounts: { salud: 20 },
      conceptCounts: { buena_salud: 20 },
      emotionCounts: { esperanza: 20 },
      recipientCounts: { hacia_ti: 20 },
      natureCounts: { emocional: 20 },
    },
    { snapshotDate: "2027-01-02", minWishesPublic: 20, minBucketCount: 3 },
  );

  const out = await editorialChain.invoke(payload, {
    callbacks: [
      {
        handleChainStart(_chain, inputs, _runId, _parentRunId, tags, metadata, _runType, runName) {
          seenRuns.push({ runName, tags, metadata, hasValidWishes: inputs?.validWishes === 20 });
        },
      },
    ],
  });

  assert.equal(out?.headline, "Titular agregado seguro");
  assert.ok(seenRuns.some((r) => r.runName === "gemini_helium_editorial" && r.hasValidWishes));
});

test("Tarjeta descargable de estadísticas (statsCard.js) genera Story 9:16 y Post 4:5 en ambas vistas y se inyecta en SSR sin inline", async () => {
  const {
    selectStatsCardData,
    buildStatsCardFilename,
    renderStatsCardToCanvas,
  } = await import("../public/statsCard.js");

  assert.equal(selectStatsCardData({ latest: { status: "collecting", validWishes: 5 } }), null);

  const bundle = {
    latest: {
      snapshotDate: "2027-01-01",
      generatedAt: "2027-01-01T14:30:00.000Z",
      status: "published",
      validWishes: 48,
      top10: [
        { id: "salud", label: "Salud y bienestar", primaryPct: 33.3, totalPresencePct: 50 },
        { id: "felicidad", label: "Felicidad, calma y paz mental", primaryPct: 25, totalPresencePct: 39.6 },
        { id: "amor", label: "Amor y pareja", primaryPct: 16.7, totalPresencePct: 29.2 },
        { id: "familia", label: "Familia y seres queridos", primaryPct: 12.5, totalPresencePct: 25 },
        { id: "viajes", label: "Viajes, aventuras y experiencias", primaryPct: 8.3, totalPresencePct: 14.6 },
        { id: "trabajo", label: "Trabajo, proyectos y éxito", primaryPct: 4.2, totalPresencePct: 8.3 },
      ],
      concepts: [
        { id: "buena_salud", label: "Buena salud", pct: 29.2, tier: 1 },
        { id: "paz_mental", label: "Paz mental", pct: 20.8, tier: 2 },
      ],
      emotions: [
        { id: "esperanza", label: "Esperanza y optimismo", pct: 45.8 },
        { id: "carino", label: "Cariño y ternura", pct: 25 },
      ],
      intentRates: { concretePct: 37.5, genericPct: 62.5, gratitudePct: 29.2, resiliencePct: 18.8, humorPct: 14.6 },
      editorial: {
        headline: "España arranca 2027 cuidando la salud y la paz mental",
        summary: "Resumen editorial",
        highlights: ["Uno", "Dos", "Tres"],
        source: "gemini-helium",
        generatedAt: "2027-01-01T14:00:00.000Z",
      },
    },
    history: [],
  };

  const data = selectStatsCardData(bundle, { format: "story", view: "resumen", theme: "noche" });
  assert.ok(data);
  assert.equal(data.top5.length, 5);
  assert.equal(data.filename, "deseos-espana-2027-resumen-story-2027-01-01.png");
  assert.equal(
    buildStatsCardFilename({ format: "post", view: "radiografia", snapshotDate: "2027-01-02" }),
    "deseos-espana-2027-radiografia-post-2027-01-02.png",
  );

  // Canvas 2D mock para validar trazado en Story 9:16 y Post 4:5 en ambas vistas y temas
  const makeMockCanvas = () => {
    const drawnTexts = [];
    const fakeGrad = { addColorStop() {} };
    const ctx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetY: 0,
      globalAlpha: 1,
      save() {},
      restore() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      arcTo() {},
      arc() {},
      fill() {},
      stroke() {},
      fillRect() {},
      createLinearGradient: () => fakeGrad,
      createRadialGradient: () => fakeGrad,
      measureText: (txt) => ({ width: String(txt).length * 12 }),
      fillText(txt) {
        drawnTexts.push(String(txt));
      },
    };
    return {
      width: 0,
      height: 0,
      drawnTexts,
      getContext: (kind) => (kind === "2d" ? ctx : null),
    };
  };

  for (const format of ["story", "post"]) {
    for (const view of ["resumen", "radiografia"]) {
      for (const theme of ["noche", "champan", "medianoche"]) {
        const canvas = makeMockCanvas();
        const out = renderStatsCardToCanvas(canvas, bundle, { format, view, theme });
        assert.ok(out);
        assert.equal(canvas.width, 1080);
        assert.equal(canvas.height, format === "story" ? 1920 : 1350);
        assert.ok(canvas.drawnTexts.some((t) => t.includes("lauvadelasuerte.es/deseos-espana-2027")));
        if (view === "resumen") {
          assert.ok(canvas.drawnTexts.some((t) => t.includes("Salud y bienestar")));
        } else {
          assert.ok(canvas.drawnTexts.some((t) => t.includes("Esperanza y optimismo")));
        }
      }
    }
  }

  // SSR incluye el estudio de tarjetas y el salto rápido sin estilos ni scripts inline
  const ssr = injectAnalyticsSsr(`<html><body>${SSR_PLACEHOLDER}</body></html>`, bundle);
  assert.ok(ssr.includes('id="compartir-estadisticas"'));
  assert.ok(ssr.includes("data-stats-card-studio"));
  assert.ok(ssr.includes('href="#compartir-estadisticas"'));
  assert.doesNotMatch(ssr, /\sstyle\s*=/i);
  assert.doesNotMatch(ssr, /\bon[a-z]+\s*=/i);
});



