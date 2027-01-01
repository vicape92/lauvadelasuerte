import { buildSecurityHeaders, checkFetchMetadata } from "./security.js";

export const SSR_PLACEHOLDER = "<!--DESEOS_METRICS_SSR-->";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatInt(n) {
  return new Intl.NumberFormat("es-ES").format(Number.isFinite(n) ? n : 0);
}

function formatPct(n) {
  const num = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  }).format(num);
}

function formatShortDate(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate ?? "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatTimestampMadrid(isoTs) {
  if (typeof isoTs !== "string") return "";
  const dt = new Date(isoTs);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  }).format(dt);
}

function clampPct(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
}

/**
 * Transforma filas crudas de `public.deseos_metricas` en el contrato público
 * seguro que consumen tanto `GET /api/deseos-metricas` como el SSR.
 */
export function buildPublicMetricsBundle(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { latest: null, history: [] };
  }

  const sorted = [...rows]
    .filter((r) => r && typeof r.snapshot_date === "string" && r.payload && typeof r.payload === "object")
    .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));

  if (sorted.length === 0) {
    return { latest: null, history: [] };
  }

  const latestRow = sorted[sorted.length - 1];
  const latestPayload = latestRow.payload;

  const latest = {
    ...latestPayload,
    snapshotDate: latestRow.snapshot_date,
    generatedAt: latestRow.generated_at ?? latestPayload.generatedAt,
    status: latestRow.status ?? latestPayload.status,
    totalProcessed: latestRow.total_processed ?? latestPayload.totalProcessed ?? 0,
    validWishes: latestRow.valid_wishes ?? latestPayload.validWishes ?? 0,
    sampled: Boolean(latestRow.sampled ?? latestPayload.sampled),
    decisionModel: latestRow.decision_model,
    editorialModel: latestRow.editorial_model,
  };

  const history = sorted.map((row) => {
    const p = row.payload ?? {};
    const topCat = Array.isArray(p.top10) && p.top10.length > 0 ? p.top10[0] : null;
    const topEmo = Array.isArray(p.emotions) && p.emotions.length > 0 ? p.emotions[0] : null;
    return {
      date: row.snapshot_date,
      status: row.status ?? p.status ?? "collecting",
      validWishes: row.valid_wishes ?? p.validWishes ?? 0,
      topCategory: topCat
        ? { id: topCat.id, label: topCat.label, primaryPct: topCat.primaryPct }
        : null,
      topEmotion: topEmo
        ? { id: topEmo.id, label: topEmo.label, pct: topEmo.pct }
        : null,
      concretePct: p.intentRates?.concretePct ?? null,
    };
  });

  return { latest, history };
}

/**
 * Renderiza el HTML semántico SSR de los 6 bloques de métricas (100 % libre de
 * scripts y estilos inline, compatible con `style-src 'self'` y Trusted Types).
 */
export function renderAnalyticsSectionHtml(bundle) {
  const latest = bundle?.latest ?? null;
  const history = Array.isArray(bundle?.history) ? bundle.history : [];

  if (!latest || latest.status !== "published") {
    const validWishes = latest?.validWishes ?? 0;
    const minNeeded = latest?.minWishesPublic ?? 20;
    const updated = latest?.generatedAt ? formatTimestampMadrid(latest.generatedAt) : null;
    const pctDone = clampPct((validWishes / Math.max(1, minNeeded)) * 100);

    return [
      `<article class="metrics-collecting" aria-live="polite">`,
      `  <div class="metrics-collecting-head">`,
      `    <span class="eyebrow">✦ Recopilación en marcha</span>`,
      `    <h2>Esperando el umbral mínimo de anonimato</h2>`,
      `  </div>`,
      `  <p>Para garantizar que ningún deseo pueda asociarse a una persona concreta, el análisis diario se publica automáticamente a partir de <strong>${formatInt(minNeeded)} deseos válidos</strong> y solo muestra categorías o conceptos con al menos <strong>k ≥ ${formatInt(latest?.minBucketCount ?? 5)}</strong> apariciones.</p>`,
      `  <div class="collecting-progress">`,
      `    <div class="metric-row-head"><span>Progreso hacia la primera publicación diaria</span><strong>${formatInt(validWishes)} / ${formatInt(minNeeded)} deseos válidos</strong></div>`,
      `    <progress class="metric-bar" max="100" value="${pctDone}" aria-label="Progreso hacia el mínimo de anonimato"></progress>`,
      `  </div>`,
      updated
        ? `  <p class="metrics-meta-note">Última comprobación automática: <time datetime="${escapeHtml(latest.generatedAt)}">${escapeHtml(updated)} (hora de Madrid)</time>.</p>`
        : `  <p class="metrics-meta-note">El evaluador automático se ejecuta cada día a las 04:00 (hora de Madrid) hasta el 5 de enero de 2027 inclusive.</p>`,
      `</article>`,
    ].join("\n");
  }

  const updatedLabel = formatTimestampMadrid(latest.generatedAt);
  const editorial = latest.editorial;

  const editorialBlock = editorial
    ? [
        `<article class="panel metrics-editorial" aria-labelledby="resumen-diario">`,
        `  <span class="eyebrow">✦ Informe diario · ${escapeHtml(formatShortDate(latest.snapshotDate))}</span>`,
        `  <h2 id="resumen-diario">${escapeHtml(editorial.headline)}</h2>`,
        `  <p class="metrics-editorial-lead">${escapeHtml(editorial.summary)}</p>`,
        Array.isArray(editorial.highlights) && editorial.highlights.length > 0
          ? `  <ul class="editorial-highlights">${editorial.highlights
              .map((h) => `<li>${escapeHtml(h)}</li>`)
              .join("")}</ul>`
          : "",
        `</article>`,
      ].join("\n")
    : "";

  const top10Items = (latest.top10 ?? [])
    .map((cat, idx) => {
      const primaryPct = clampPct(cat.primaryPct);
      const presencePct = clampPct(cat.totalPresencePct);
      return [
        `<li class="ranking-item">`,
        `  <div class="ranking-item-head">`,
        `    <span class="ranking-rank" aria-hidden="true">#${idx + 1}</span>`,
        `    <span class="ranking-label">${escapeHtml(cat.label)}</span>`,
        `    <span class="ranking-pcts"><strong>${formatPct(primaryPct)} %</strong> principal · ${formatPct(presencePct)} % presencia total</span>`,
        `  </div>`,
        `  <div class="ranking-bars">`,
        `    <progress class="metric-bar metric-bar-primary" max="100" value="${primaryPct}" aria-label="${escapeHtml(cat.label)}: ${formatPct(primaryPct)} por ciento como deseo principal"></progress>`,
        `    <progress class="metric-bar metric-bar-secondary" max="100" value="${presencePct}" aria-label="${escapeHtml(cat.label)}: ${formatPct(presencePct)} por ciento de presencia total"></progress>`,
        `  </div>`,
        `</li>`,
      ].join("\n");
    })
    .join("\n");

  const top10Block = [
    `<section class="panel" aria-labelledby="top10-titulo">`,
    `  <h2 id="top10-titulo">Top 10 de los deseos de España para 2027</h2>`,
    `  <p class="metrics-sub">Cada deseo se clasifica de forma determinista con una categoría principal (barra morada) y hasta dos temáticas secundarias (barra suave de presencia total).</p>`,
    `  <ol class="ranking-list">${top10Items}</ol>`,
    `</section>`,
  ].join("\n");

  const conceptsHtml = (latest.concepts ?? [])
    .map((c) => {
      const tier = [1, 2, 3, 4].includes(c.tier) ? c.tier : 4;
      return `<li class="concept-pill concept-tier-${tier}"><span>${escapeHtml(c.label)}</span> <small>${formatPct(c.pct)} %</small></li>`;
    })
    .join("\n");

  const conceptsBlock =
    conceptsHtml.length > 0
      ? [
          `<section class="panel" aria-labelledby="conceptos-titulo">`,
          `  <h2 id="conceptos-titulo">Palabras y conceptos más repetidos</h2>`,
          `  <p class="metrics-sub">Catálogo cerrado de conceptos normalizados sin nombres propios ni citas literales (solo se muestran conceptos con k ≥ ${formatInt(latest.minBucketCount ?? 5)}).</p>`,
          `  <ul class="concept-cloud">${conceptsHtml}</ul>`,
          `</section>`,
        ].join("\n")
      : "";

  const renderDistList = (items, title) => {
    if (!Array.isArray(items) || items.length === 0) return "";
    const rows = items
      .map((item) => {
        const val = clampPct(item.pct);
        return [
          `<li class="dist-item">`,
          `  <div class="metric-row-head"><span>${escapeHtml(item.label)}</span><strong>${formatPct(val)} %</strong></div>`,
          `  <progress class="metric-bar" max="100" value="${val}" aria-label="${escapeHtml(item.label)}: ${formatPct(val)} por ciento"></progress>`,
          `</li>`,
        ].join("\n");
      })
      .join("\n");
    return `<div class="radiografia-card"><h3>${escapeHtml(title)}</h3><ul class="dist-list">${rows}</ul></div>`;
  };

  const intent = latest.intentRates ?? {};
  const radiografiaBlock = [
    `<section class="panel" aria-labelledby="radiografia-titulo">`,
    `  <h2 id="radiografia-titulo">Radiografía emocional y de intención</h2>`,
    `  <div class="radiografia-grid">`,
    renderDistList(latest.emotions, "Emoción predominante"),
    renderDistList(latest.recipients, "Destinatario implícito"),
    renderDistList(latest.natures, "Enfoque del deseo"),
    `  </div>`,
    `  <div class="stat-row intent-kpis" aria-label="Indicadores de intención">`,
    `    <div class="stat-box"><span class="stat-value">${formatPct(intent.concretePct)} %</span><span class="stat-label">Deseos concretos (vs. ${formatPct(intent.genericPct)} % clásicos)</span></div>`,
    `    <div class="stat-box"><span class="stat-value">${formatPct(intent.gratitudePct)} %</span><span class="stat-label">Expresan gratitud explícita</span></div>`,
    `    <div class="stat-box"><span class="stat-value">${formatPct(intent.resiliencePct)} %</span><span class="stat-label">Hablan de superación y resiliencia</span></div>`,
    `    <div class="stat-box"><span class="stat-value">${formatPct(intent.humorPct)} %</span><span class="stat-label">Incluyen humor o tono festivo</span></div>`,
    `  </div>`,
    `</section>`,
  ].join("\n");

  const publishedHistory = history.filter((h) => h.status === "published");
  const historyRows = publishedHistory
    .map(
      (h) => [
        `<tr>`,
        `  <th scope="row">${escapeHtml(formatShortDate(h.date))}</th>`,
        `  <td>${formatInt(h.validWishes)}</td>`,
        `  <td>${h.topCategory ? `${escapeHtml(h.topCategory.label)} (${formatPct(h.topCategory.primaryPct)} %)` : "—"}</td>`,
        `  <td>${h.topEmotion ? `${escapeHtml(h.topEmotion.label)} (${formatPct(h.topEmotion.pct)} %)` : "—"}</td>`,
        `  <td>${typeof h.concretePct === "number" ? `${formatPct(h.concretePct)} %` : "—"}</td>`,
        `</tr>`,
      ].join("\n"),
    )
    .join("\n");

  const evolutionBlock =
    publishedHistory.length > 0
      ? [
          `<section class="panel" aria-labelledby="evolucion-titulo">`,
          `  <h2 id="evolucion-titulo">Evolución día a día hasta el 5 de enero</h2>`,
          `  <div tabindex="0" role="region" aria-labelledby="evolucion-caption" class="table-wrapper">`,
          `    <table class="evolution-table">`,
          `      <caption id="evolucion-caption">Instantáneas diarias del experimento colectivo 2027</caption>`,
          `      <thead>`,
          `        <tr>`,
          `          <th scope="col">Día</th>`,
          `          <th scope="col">Deseos válidos</th>`,
          `          <th scope="col">Temática líder</th>`,
          `          <th scope="col">Emoción dominante</th>`,
          `          <th scope="col">Deseos concretos</th>`,
          `        </tr>`,
          `      </thead>`,
          `      <tbody>${historyRows}</tbody>`,
          `    </table>`,
          `  </div>`,
          `</section>`,
        ].join("\n")
      : "";

  const confidencePct = Math.round((latest.avgCategoryConfidence ?? 0) * 100);
  const transparencyBlock = [
    `<aside class="panel transparency-seal" aria-labelledby="transparencia-titulo">`,
    `  <h3 id="transparencia-titulo">Sello de transparencia del análisis</h3>`,
    `  <dl class="seal-grid">`,
    `    <div><dt>Última actualización</dt><dd><time datetime="${escapeHtml(latest.generatedAt)}">${escapeHtml(updatedLabel)} (Madrid)</time></dd></div>`,
    `    <div><dt>Deseos válidos analizados</dt><dd>${formatInt(latest.validWishes)} <small>(${formatInt(latest.totalProcessed)} procesados en RAM)</small></dd></div>`,
    `    <div><dt>Confianza media del modelo</dt><dd>${confidencePct} % <small>(${escapeHtml(latest.decisionModel || "gemini-decision-2")})</small></dd></div>`,
    `    <div><dt>Cobertura</dt><dd>${latest.sampled ? "Muestra aleatoria uniforme acotada" : "100 % de los deseos vigentes"}</dd></div>`,
    `  </dl>`,
    `</aside>`,
  ].join("\n");

  return [
    editorialBlock,
    top10Block,
    conceptsBlock,
    radiografiaBlock,
    evolutionBlock,
    transparencyBlock,
  ]
    .filter(Boolean)
    .join("\n");
}

export function injectAnalyticsSsr(html, bundle) {
  if (typeof html !== "string" || !html.includes(SSR_PLACEHOLDER)) return html;
  let rendered = html.replace(SSR_PLACEHOLDER, renderAnalyticsSectionHtml(bundle));
  const snapshotDate = bundle?.latest?.snapshotDate;
  if (snapshotDate && /^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) {
    rendered = rendered.replace(
      /"dateModified":\s*"\d{4}-\d{2}-\d{2}"/,
      `"dateModified": "${snapshotDate}"`,
    );
  }
  return rendered;
}

/**
 * Crea el gestor cacheado en RAM de métricas para `GET /api/deseos-metricas`
 * y para la inyección SSR ligera de `/deseos-espana-2027/`.
 */
export function createMetricsService({
  metricsDb,
  cacheTtlMs = 60_000,
  now = () => Date.now(),
} = {}) {
  let cachedBundle = null;
  let cachedAt = 0;
  let inflight = null;

  async function loadBundle() {
    if (!metricsDb) return { latest: null, history: [] };
    const current = now();
    if (cachedBundle && current - cachedAt < cacheTtlMs) {
      return cachedBundle;
    }
    if (!inflight) {
      inflight = (async () => {
        try {
          const rows = await metricsDb.listHistory(31);
          cachedBundle = buildPublicMetricsBundle(rows);
          cachedAt = now();
          return cachedBundle;
        } catch (error) {
          console.error(
            "[metricas] Error consultando Supabase (se sirve caché/vacío):",
            error instanceof Error ? error.message : String(error),
          );
          return cachedBundle ?? { latest: null, history: [] };
        } finally {
          inflight = null;
        }
      })();
    }
    return inflight;
  }

  async function handleApiRequest({ request, env, ipKey = "local" }) {
    const url = new URL(request.url);
    const isHttps = url.protocol === "https:";
    const respond = (status, { headers = {}, body = null } = {}) =>
      new Response(body, {
        status,
        headers: {
          ...buildSecurityHeaders({ isHttps, isApi: true }),
          ...headers,
        },
      });

    if (request.method !== "GET") {
      return respond(405, { headers: { Allow: "GET" } });
    }
    if (!checkFetchMetadata(request.headers)) {
      return respond(403);
    }
    const reqOrigin = request.headers.get("Origin");
    if (reqOrigin !== null && reqOrigin !== url.origin) {
      return respond(403);
    }

    const limiter = env?.SECURITY?.limiters?.metricsReadIp;
    if (limiter) {
      const limit = limiter.consume(ipKey);
      if (!limit.allowed) {
        return respond(429, { headers: { "Retry-After": String(limit.retryAfter) } });
      }
    }

    const bundle = await loadBundle();
    return respond(200, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
      },
      body: JSON.stringify(bundle),
    });
  }

  return {
    loadBundle,
    handleApiRequest,
    invalidateCache() {
      cachedBundle = null;
      cachedAt = 0;
    },
  };
}
