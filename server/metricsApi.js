import { buildSecurityHeaders, checkFetchMetadata } from "./security.js";

export const SSR_PLACEHOLDER = "<!--DESEOS_METRICS_SSR-->";
export const LANDING_SSR_START = "<!--LANDING_METRICS_SSR_START-->";
export const LANDING_SSR_END = "<!--LANDING_METRICS_SSR_END-->";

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
 * limpio que consumen `GET /api/deseos-metricas` y el SSR (sin métricas internas).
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
  const p = latestRow.payload;

  const latest = {
    snapshotDate: latestRow.snapshot_date,
    generatedAt: latestRow.generated_at ?? p.generatedAt,
    status: latestRow.status ?? p.status,
    minWishesPublic: p.minWishesPublic ?? 20,
    validWishes: latestRow.valid_wishes ?? p.validWishes ?? 0,
    sampled: Boolean(latestRow.sampled ?? p.sampled),
    top10: Array.isArray(p.top10) ? p.top10 : [],
    concepts: Array.isArray(p.concepts) ? p.concepts : [],
    emotions: Array.isArray(p.emotions) ? p.emotions : [],
    recipients: Array.isArray(p.recipients) ? p.recipients : [],
    natures: Array.isArray(p.natures) ? p.natures : [],
    intentRates: p.intentRates ?? {
      concretePct: 0,
      genericPct: 0,
      gratitudePct: 0,
      resiliencePct: 0,
      humorPct: 0,
    },
    editorial: p.editorial ?? null,
  };

  const history = sorted.map((row) => {
    const rp = row.payload ?? {};
    const topCat = Array.isArray(rp.top10) && rp.top10.length > 0 ? rp.top10[0] : null;
    const topEmo = Array.isArray(rp.emotions) && rp.emotions.length > 0 ? rp.emotions[0] : null;
    return {
      date: row.snapshot_date,
      status: row.status ?? rp.status ?? "collecting",
      validWishes: row.valid_wishes ?? rp.validWishes ?? 0,
      topCategory: topCat
        ? { id: topCat.id, label: topCat.label, primaryPct: topCat.primaryPct }
        : null,
      topEmotion: topEmo
        ? { id: topEmo.id, label: topEmo.label, pct: topEmo.pct }
        : null,
      concretePct: rp.intentRates?.concretePct ?? null,
    };
  });

  return { latest, history };
}

const MEDAL_CLASSES = ["podium-gold", "podium-silver", "podium-bronze"];

/**
 * Renderiza el HTML editorial SSR para `/deseos-espana-2027/` (100 % libre de
 * scripts inline, estilos inline y jerga técnica).
 */
export function renderAnalyticsSectionHtml(bundle) {
  const latest = bundle?.latest ?? null;
  const history = Array.isArray(bundle?.history) ? bundle.history : [];

  if (!latest || latest.status !== "published") {
    const validWishes = latest?.validWishes ?? 0;
    const minNeeded = latest?.minWishesPublic ?? 20;
    const pctDone = clampPct((validWishes / Math.max(1, minNeeded)) * 100);

    return [
      `<article class="metrics-collecting" aria-live="polite">`,
      `  <span class="eyebrow">✦ Recopilación en marcha</span>`,
      `  <h2>Primeros deseos llegando de toda España</h2>`,
      `  <p>Para proteger el anonimato de cada participante, el retrato colectivo se desbloquea automáticamente al superar los <strong>${formatInt(minNeeded)} deseos compartidos</strong>: las métricas evolucionan en directo y la lectura editorial se renueva cada 3 horas hasta el 5 de enero.</p>`,
      `  <div class="collecting-progress">`,
      `    <div class="metric-row-head"><span>Camino a la primera publicación</span><strong>${formatInt(validWishes)} / ${formatInt(minNeeded)} deseos</strong></div>`,
      `    <progress class="metric-bar" max="100" value="${pctDone}" aria-label="Progreso hacia la primera publicación"></progress>`,
      `  </div>`,
      `  <div class="cta-row"><a class="btn-primary" href="/#crear">Aportar mi deseo ahora</a></div>`,
      `</article>`,
    ].join("\n");
  }

  const updatedLabel = formatTimestampMadrid(latest.generatedAt);
  const editorial = latest.editorial;
  const editorialUpdatedLabel = formatTimestampMadrid(editorial?.generatedAt ?? latest.generatedAt);

  const editorialBlock = editorial
    ? [
        `<article class="metrics-editorial-hero" aria-labelledby="resumen-diario">`,
        `  <div class="editorial-hero-top">`,
        `    <span class="editorial-sample-chip">✦ Crónica editorial · Cada 3 h${editorialUpdatedLabel ? ` (${escapeHtml(editorialUpdatedLabel)})` : ""}</span>`,
        `    <span class="live-badge"><span class="live-dot" aria-hidden="true"></span> En tiempo real · ${formatInt(latest.validWishes)} deseos analizados</span>`,
        `  </div>`,
        `  <h2 id="resumen-diario">${escapeHtml(editorial.headline)}</h2>`,
        `  <p class="editorial-hero-lead">${escapeHtml(editorial.summary)}</p>`,
        Array.isArray(editorial.highlights) && editorial.highlights.length > 0
          ? `  <ul class="editorial-highlight-grid">${editorial.highlights
              .map((h) => `<li>${escapeHtml(h)}</li>`)
              .join("")}</ul>`
          : "",
        `  <div class="editorial-hero-actions">`,
        `    <a class="hero-share-jump" href="#compartir-estadisticas">Crear tarjeta para redes ↓</a>`,
        `  </div>`,
        `</article>`,
      ].join("\n")
    : "";

  const top10 = Array.isArray(latest.top10) ? latest.top10 : [];
  const podium = top10.slice(0, 3);
  const restRanking = top10.slice(3);

  const podiumHtml = podium
    .map((cat, idx) => {
      const p1 = clampPct(cat.primaryPct);
      const p2 = clampPct(cat.totalPresencePct);
      return [
        `<article class="podium-card ${MEDAL_CLASSES[idx] ?? ""}">`,
        `  <div class="podium-head">`,
        `    <span class="podium-rank">0${idx + 1}</span>`,
        `    <span class="podium-pct">${formatPct(p1)} %</span>`,
        `  </div>`,
        `  <h3 class="podium-title">${escapeHtml(cat.label)}</h3>`,
        `  <progress class="metric-bar metric-bar-primary" max="100" value="${p1}" aria-label="${escapeHtml(cat.label)}: ${formatPct(p1)} por ciento como deseo principal"></progress>`,
        `  <p class="podium-sub">Presente en el <strong>${formatPct(p2)} %</strong> de los deseos</p>`,
        `</article>`,
      ].join("\n");
    })
    .join("\n");

  const restHtml = restRanking
    .map((cat, idx) => {
      const rank = idx + 4;
      const p1 = clampPct(cat.primaryPct);
      const p2 = clampPct(cat.totalPresencePct);
      return [
        `<li class="ranking-item">`,
        `  <div class="ranking-item-head">`,
        `    <span class="ranking-rank" aria-hidden="true">#${rank}</span>`,
        `    <span class="ranking-label">${escapeHtml(cat.label)}</span>`,
        `    <span class="ranking-pcts"><strong>${formatPct(p1)} %</strong> principal · presente en ${formatPct(p2)} %</span>`,
        `  </div>`,
        `  <div class="ranking-bars">`,
        `    <progress class="metric-bar metric-bar-primary" max="100" value="${p1}" aria-label="${escapeHtml(cat.label)}: ${formatPct(p1)} por ciento como deseo principal"></progress>`,
        `    <progress class="metric-bar metric-bar-secondary" max="100" value="${p2}" aria-label="${escapeHtml(cat.label)}: presente en el ${formatPct(p2)} por ciento de los deseos"></progress>`,
        `  </div>`,
        `</li>`,
      ].join("\n");
    })
    .join("\n");

  const top10Block =
    top10.length > 0
      ? [
          `<section class="panel panel-showcase" aria-labelledby="top10-titulo">`,
          `  <div class="section-head">`,
          `    <span class="eyebrow">✦ Ranking en tiempo real · España 2027</span>`,
          `    <h2 id="top10-titulo">Lo que más nos deseamos este año</h2>`,
          `    <p class="metrics-sub">Cada mensaje refleja un deseo principal y a menudo combina varias ilusiones a la vez.</p>`,
          `  </div>`,
          `  <div class="podium-grid" aria-label="Los 3 deseos más repetidos">${podiumHtml}</div>`,
          restHtml ? `  <ol class="ranking-list" start="4">${restHtml}</ol>` : "",
          `</section>`,
        ].join("\n")
      : "";

  const conceptsHtml = (latest.concepts ?? [])
    .map((c) => {
      const tier = [1, 2, 3, 4].includes(c.tier) ? c.tier : 4;
      return `<li class="concept-pill concept-tier-${tier}"><span>${escapeHtml(c.label)}</span> <small>${formatPct(c.pct)} %</small></li>`;
    })
    .join("\n");

  const conceptsBlock =
    conceptsHtml.length > 0
      ? [
          `<section class="panel panel-cloud" aria-labelledby="conceptos-titulo">`,
          `  <div class="section-head">`,
          `    <span class="eyebrow">✦ Mapa de ideas · En tiempo real</span>`,
          `    <h2 id="conceptos-titulo">Las palabras que definen 2027</h2>`,
          `    <p class="metrics-sub">Los temas y deseos concretos que más se repiten en los mensajes enviados por toda España.</p>`,
          `  </div>`,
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
    `  <div class="section-head">`,
    `    <span class="eyebrow">✦ Radiografía emocional · En tiempo real</span>`,
    `    <h2 id="radiografia-titulo">Cómo nos expresamos al empezar el año</h2>`,
    `  </div>`,
    `  <div class="spotlight-grid" aria-label="Claves del año">`,
    `    <div class="spotlight-card"><span class="spotlight-num">${formatPct(intent.concretePct)} %</span><span class="spotlight-title">Con propósito concreto</span><span class="spotlight-desc">Frente al ${formatPct(intent.genericPct)} % que elige una felicitación clásica</span></div>`,
    `    <div class="spotlight-card"><span class="spotlight-num">${formatPct(intent.gratitudePct)} %</span><span class="spotlight-title">Dan las gracias</span><span class="spotlight-desc">Mensajes de agradecimiento a quien recibe la uva</span></div>`,
    `    <div class="spotlight-card"><span class="spotlight-num">${formatPct(intent.resiliencePct)} %</span><span class="spotlight-title">Miran adelante</span><span class="spotlight-desc">Deseos de superación, fuerza y nuevos comienzos</span></div>`,
    `    <div class="spotlight-card"><span class="spotlight-num">${formatPct(intent.humorPct)} %</span><span class="spotlight-title">Con humor y chispa</span><span class="spotlight-desc">Brindis, bromas cariñosas y tono festivo</span></div>`,
    `  </div>`,
    `  <div class="radiografia-grid">`,
    renderDistList(latest.emotions, "Qué sentimos"),
    renderDistList(latest.recipients, "A quién le escribimos"),
    renderDistList(latest.natures, "Corazón vs. metas"),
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
          `  <div class="section-head">`,
          `    <span class="eyebrow">✦ Día a día</span>`,
          `    <h2 id="evolucion-titulo">Cómo evoluciona el pulso hasta el 5 de enero</h2>`,
          `  </div>`,
          `  <div tabindex="0" role="region" aria-labelledby="evolucion-caption" class="table-wrapper">`,
          `    <table class="evolution-table">`,
          `      <caption id="evolucion-caption">Evolución diaria de los deseos compartidos en España para 2027</caption>`,
          `      <thead>`,
          `        <tr>`,
          `          <th scope="col">Día</th>`,
          `          <th scope="col">Deseos</th>`,
          `          <th scope="col">Deseo líder</th>`,
          `          <th scope="col">Emoción dominante</th>`,
          `          <th scope="col">Propósitos concretos</th>`,
          `        </tr>`,
          `      </thead>`,
          `      <tbody>${historyRows}</tbody>`,
          `    </table>`,
          `  </div>`,
          `</section>`,
        ].join("\n")
      : "";

  const shareStudioBlock = [
    `<section id="compartir-estadisticas" class="panel panel-share-studio" data-stats-card-studio aria-labelledby="compartir-stats-titulo">`,
    `  <div class="section-head">`,
    `    <span class="eyebrow">✦ Tarjeta para redes sociales · PNG en alta resolución</span>`,
    `    <h2 id="compartir-stats-titulo">Comparte las estadísticas de España 2027</h2>`,
    `    <p class="metrics-sub">Genera al instante una imagen lista para Instagram Stories, WhatsApp o X con los datos reales del estudio, sin nombres ni citas individuales.</p>`,
    `  </div>`,
    `  <p class="stats-card-loader">Preparando el generador interactivo de tarjetas…</p>`,
    `</section>`,
  ].join("\n");

  const liveFooterNote = [
    `<p class="live-footnote">`,
    `  Estudio vivo y 100 % anónimo con <strong>${formatInt(latest.validWishes)} deseos</strong> · Métricas en tiempo real (último dato: <time datetime="${escapeHtml(latest.generatedAt)}">${escapeHtml(updatedLabel)} hora de Madrid</time>) · Crónica editorial renovada cada 3 horas hasta el 5 de enero.`,
    `</p>`,
  ].join("\n");

  return [
    editorialBlock,
    top10Block,
    conceptsBlock,
    radiografiaBlock,
    shareStudioBlock,
    evolutionBlock,
    liveFooterNote,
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

const LANDING_RANK_CLASSES = ["pulse-rank-1", "pulse-rank-2", "pulse-rank-3"];

/**
 * Renderiza el adelanto editorial SSR para la landing page (`/`):
 * muestra únicamente la frase del evaluador, los 3 deseos principales,
 * el contexto del estudio automático y un enlace al análisis completo.
 */
export function renderLandingMetricsHtml(bundle) {
  const latest = bundle?.latest ?? null;

  if (!latest || latest.status !== "published") {
    const hasProgress = Boolean(latest);
    const validWishes = latest?.validWishes ?? 0;
    const minNeeded = latest?.minWishesPublic ?? 20;
    const pctDone = clampPct((validWishes / Math.max(1, minNeeded)) * 100);

    return [
      `<div class="pulse-top">`,
      `  <span class="pulse-live-badge pulse-live-badge-soft"><span class="pulse-live-dot" aria-hidden="true"></span>Estudio colectivo en directo</span>`,
      `  <span class="pulse-sample-chip">100 % anónimo y voluntario</span>`,
      `</div>`,
      `<div class="section-head pulse-head">`,
      `  <h2 id="pulse-title">Lo que España está deseando para 2027</h2>`,
      `  <p class="section-lead">Analizamos en tiempo real y sin nombres cada deseo voluntario compartido con la uva, y renovamos la lectura editorial cada 3 horas.</p>`,
      `</div>`,
      `<div class="pulse-collecting-card">`,
      `  <p class="pulse-collecting-copy">Para proteger el anonimato, la lectura del evaluador y los 3 deseos principales se muestran automáticamente al superar los <strong>${formatInt(minNeeded)} deseos compartidos</strong>.</p>`,
      hasProgress
        ? [
            `  <div class="pulse-collecting-progress">`,
            `    <div class="pulse-progress-head"><span>Camino a la primera publicación</span><strong>${formatInt(validWishes)} / ${formatInt(minNeeded)} deseos</strong></div>`,
            `    <progress class="pulse-bar" max="100" value="${pctDone}" aria-label="Progreso hacia la primera publicación"></progress>`,
            `  </div>`,
          ].join("\n")
        : "",
      `</div>`,
      `<div class="pulse-footer">`,
      `  <p class="pulse-teaser-copy"><strong>Consulta el estudio completo.</strong> Descubre cómo funciona el análisis automático, el Top 10 y la radiografía emocional de España para 2027.</p>`,
      `  <a class="pulse-cta" href="/deseos-espana-2027/">Ver análisis completo <span aria-hidden="true">→</span></a>`,
      `</div>`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  const editorialTs = latest.editorial?.generatedAt || latest.generatedAt;
  const editorialUpdatedLabel = formatTimestampMadrid(editorialTs);
  const top3 = Array.isArray(latest.top10) ? latest.top10.slice(0, 3) : [];
  const headline =
    latest.editorial?.headline?.trim() ||
    (top3[0]
      ? `Así empezamos 2027 en España: poniendo por delante ${top3[0].label.toLowerCase()}.`
      : "Así empezamos 2027 en España: con ganas de cuidar lo que de verdad importa.");

  const podiumHtml = top3
    .map((cat, idx) => {
      const p1 = clampPct(cat.primaryPct);
      const p2 = clampPct(cat.totalPresencePct);
      return [
        `<li class="pulse-podium-slot">`,
        `  <article class="pulse-wish-card ${LANDING_RANK_CLASSES[idx] ?? ""}">`,
        `    <div class="pulse-wish-head">`,
        `      <span class="pulse-rank">0${idx + 1}</span>`,
        `      <span class="pulse-pct">${formatPct(p1)} %</span>`,
        `    </div>`,
        `    <h3 class="pulse-wish-title">${escapeHtml(cat.label)}</h3>`,
        `    <progress class="pulse-bar" max="100" value="${p1}" aria-label="${escapeHtml(cat.label)}: ${formatPct(p1)} por ciento como deseo principal"></progress>`,
        `    <p class="pulse-wish-sub">Presente en el <strong>${formatPct(p2)} %</strong> de los deseos</p>`,
        `  </article>`,
        `</li>`,
      ].join("\n");
    })
    .join("\n");

  const updatedMeta = editorialUpdatedLabel
    ? `    <time datetime="${escapeHtml(editorialTs)}">Actualizado ${escapeHtml(editorialUpdatedLabel)}</time>`
    : "";

  return [
    `<div class="pulse-top">`,
    `  <span class="pulse-live-badge"><span class="pulse-live-dot" aria-hidden="true"></span>En directo · Métricas en tiempo real</span>`,
    `  <span class="pulse-sample-chip"><strong>${formatInt(latest.validWishes)}</strong> deseos analizados</span>`,
    `</div>`,
    `<div class="section-head pulse-head">`,
    `  <h2 id="pulse-title">Lo que España está deseando para 2027</h2>`,
    `  <p class="section-lead">Los datos evolucionan en directo con cada deseo voluntario y la lectura editorial se renueva cada 3 horas.</p>`,
    `</div>`,
    `<figure class="pulse-quote-card">`,
    `  <figcaption class="pulse-quote-meta">`,
    `    <span>✦ Lectura del evaluador · Cada 3 h</span>`,
    updatedMeta,
    `  </figcaption>`,
    `  <blockquote class="pulse-quote-text">${escapeHtml(headline)}</blockquote>`,
    `</figure>`,
    top3.length > 0
      ? [
          `<div class="pulse-podium-block">`,
          `  <div class="pulse-subhead">`,
          `    <p class="pulse-subhead-label">Los 3 deseos principales ahora mismo</p>`,
          `    <span class="pulse-subhead-chip">Adelanto · Top 3 de 10</span>`,
          `  </div>`,
          `  <ol class="pulse-podium" role="list">${podiumHtml}</ol>`,
          `</div>`,
        ].join("\n")
      : "",
    `<div class="pulse-footer">`,
    `  <p class="pulse-teaser-copy"><strong>Esto es solo un adelanto.</strong> En la página del análisis tienes el Top 10 completo, las palabras más repetidas, la radiografía emocional y su evolución diaria.</p>`,
    `  <a class="pulse-cta" href="/deseos-espana-2027/">Ver análisis completo <span aria-hidden="true">→</span></a>`,
    `</div>`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function injectLandingMetricsSsr(html, bundle) {
  if (typeof html !== "string") return html;
  const startIdx = html.indexOf(LANDING_SSR_START);
  const endIdx = html.indexOf(LANDING_SSR_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return html;
  return (
    html.slice(0, startIdx) +
    renderLandingMetricsHtml(bundle) +
    html.slice(endIdx + LANDING_SSR_END.length)
  );
}

/**
 * Crea el gestor cacheado en RAM de métricas para `GET /api/deseos-metricas`
 * y para la inyección SSR ligera de `/deseos-espana-2027/`.
 */
export function createMetricsService({
  metricsDb,
  cacheTtlMs = 15_000,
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
        "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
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
