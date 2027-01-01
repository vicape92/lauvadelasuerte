/**
 * Generador de tarjetas descargables y compartibles de estadísticas para
 * `/deseos-espana-2027/` (Canvas 2D sin dependencias externas ni estilos inline).
 */

export const STATS_CARD_FORMATS = Object.freeze({
  story: {
    id: "story",
    label: "Story 9:16",
    hint: "Instagram y WhatsApp",
    width: 1080,
    height: 1920,
  },
  post: {
    id: "post",
    label: "Post 4:5",
    hint: "Feed, X y LinkedIn",
    width: 1080,
    height: 1350,
  },
});

export const STATS_CARD_VIEWS = Object.freeze({
  resumen: {
    id: "resumen",
    label: "Top 5 + Titular",
    hint: "Ranking principal y palabras clave",
  },
  radiografia: {
    id: "radiografia",
    label: "Radiografía emocional",
    hint: "Claves del año y emociones",
  },
});

export const STATS_CARD_THEMES = Object.freeze({
  noche: {
    id: "noche",
    label: "Noche morada",
    dark: true,
    bgStops: ["#210c4a", "#4c1d95", "#6d28d9"],
    glowA: "rgba(255, 210, 128, 0.30)",
    glowB: "rgba(232, 121, 249, 0.26)",
    cardFill: "rgba(22, 10, 48, 0.68)",
    cardStroke: "rgba(255, 232, 178, 0.34)",
    innerStroke: "rgba(255, 255, 255, 0.12)",
    eyebrow: "#ffe4a8",
    title: "#ffffff",
    muted: "rgba(241, 232, 255, 0.80)",
    barTrack: "rgba(255, 255, 255, 0.16)",
    barPrimary: ["#fde68a", "#f59e0b"],
    barSecondary: ["#c4b5fd", "#a78bfa"],
    pillFill: "rgba(255, 255, 255, 0.14)",
    pillStroke: "rgba(255, 255, 255, 0.24)",
    pillText: "#ffffff",
    tileFill: "rgba(255, 255, 255, 0.10)",
    tileStroke: "rgba(255, 255, 255, 0.20)",
    divider: "rgba(255, 255, 255, 0.16)",
    liveDot: "#86efac",
    footer: "rgba(245, 236, 255, 0.90)",
    footerMuted: "rgba(233, 218, 255, 0.72)",
  },
  champan: {
    id: "champan",
    label: "Brindis dorado",
    dark: false,
    bgStops: ["#f8efff", "#fff9f0", "#f4e5ff"],
    glowA: "rgba(251, 191, 36, 0.26)",
    glowB: "rgba(167, 139, 250, 0.24)",
    cardFill: "rgba(255, 255, 255, 0.88)",
    cardStroke: "rgba(217, 174, 96, 0.45)",
    innerStroke: "rgba(100, 42, 209, 0.10)",
    eyebrow: "#7c3aed",
    title: "#231638",
    muted: "#5b4a75",
    barTrack: "#ece2ff",
    barPrimary: ["#642ad1", "#a855f7"],
    barSecondary: ["#d97706", "#f59e0b"],
    pillFill: "#f4ecff",
    pillStroke: "#dfd0fa",
    pillText: "#4c1d95",
    tileFill: "#faf6ff",
    tileStroke: "#e4d7fb",
    divider: "#e9defa",
    liveDot: "#16a34a",
    footer: "#39225e",
    footerMuted: "#685585",
  },
  medianoche: {
    id: "medianoche",
    label: "Campanadas",
    dark: true,
    bgStops: ["#0b1026", "#172047", "#2e1a5e"],
    glowA: "rgba(56, 189, 248, 0.22)",
    glowB: "rgba(168, 85, 247, 0.26)",
    cardFill: "rgba(14, 21, 52, 0.78)",
    cardStroke: "rgba(148, 197, 255, 0.30)",
    innerStroke: "rgba(255, 255, 255, 0.10)",
    eyebrow: "#93c5fd",
    title: "#f8fafc",
    muted: "rgba(219, 234, 254, 0.80)",
    barTrack: "rgba(255, 255, 255, 0.14)",
    barPrimary: ["#67e8f9", "#818cf8"],
    barSecondary: ["#fde68a", "#fbbf24"],
    pillFill: "rgba(148, 197, 255, 0.14)",
    pillStroke: "rgba(148, 197, 255, 0.28)",
    pillText: "#f0f9ff",
    tileFill: "rgba(255, 255, 255, 0.08)",
    tileStroke: "rgba(148, 197, 255, 0.22)",
    divider: "rgba(148, 197, 255, 0.18)",
    liveDot: "#6ee7b7",
    footer: "rgba(241, 245, 249, 0.92)",
    footerMuted: "rgba(203, 213, 225, 0.74)",
  },
});

const FONT_STACK = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function fmtInt(n) {
  return new Intl.NumberFormat("es-ES").format(Number.isFinite(n) ? Math.trunc(n) : 0);
}

function fmtPct(n) {
  const num = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n * 10) / 10)) : 0;
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  }).format(num);
}

function fmtTsMadrid(iso) {
  if (typeof iso !== "string" || !iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  }).format(dt);
}

function sanitizeShortDate(isoDate) {
  return typeof isoDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : "2027";
}

export function buildStatsCardFilename({
  format = "story",
  view = "resumen",
  snapshotDate = "",
} = {}) {
  const safeFormat = STATS_CARD_FORMATS[format] ? format : "story";
  const safeView = STATS_CARD_VIEWS[view] ? view : "resumen";
  const safeDate = sanitizeShortDate(snapshotDate);
  return `deseos-espana-2027-${safeView}-${safeFormat}-${safeDate}.png`;
}

/**
 * Proyección pura de los datos necesarios para dibujar la tarjeta social.
 * Garantiza valores seguros y acotados incluso ante snapshots parciales.
 */
export function selectStatsCardData(bundle, { format = "story", view = "resumen", theme = "noche" } = {}) {
  const latest = bundle?.latest ?? null;
  if (!latest || latest.status !== "published") return null;

  const formatSpec = STATS_CARD_FORMATS[format] ?? STATS_CARD_FORMATS.story;
  const viewSpec = STATS_CARD_VIEWS[view] ?? STATS_CARD_VIEWS.resumen;
  const themeSpec = STATS_CARD_THEMES[theme] ?? STATS_CARD_THEMES.noche;

  const top5 = (Array.isArray(latest.top10) ? latest.top10 : [])
    .slice(0, 5)
    .filter((item) => item && typeof item.label === "string" && item.label.trim())
    .map((item) => ({
      id: String(item.id ?? ""),
      label: item.label.trim(),
      primaryPct: Number.isFinite(item.primaryPct) ? item.primaryPct : 0,
      totalPresencePct: Number.isFinite(item.totalPresencePct) ? item.totalPresencePct : 0,
    }));

  const concepts = (Array.isArray(latest.concepts) ? latest.concepts : [])
    .slice(0, 6)
    .filter((item) => item && typeof item.label === "string" && item.label.trim())
    .map((item) => ({
      id: String(item.id ?? ""),
      label: item.label.trim(),
      pct: Number.isFinite(item.pct) ? item.pct : 0,
    }));

  const emotions = (Array.isArray(latest.emotions) ? latest.emotions : [])
    .slice(0, 4)
    .filter((item) => item && typeof item.label === "string" && item.label.trim())
    .map((item) => ({
      id: String(item.id ?? ""),
      label: item.label.trim(),
      pct: Number.isFinite(item.pct) ? item.pct : 0,
    }));

  const rawHeadline = typeof latest.editorial?.headline === "string" ? latest.editorial.headline.trim() : "";
  const headline =
    rawHeadline ||
    (top5[0]
      ? `Así empezamos 2027 en España: poniendo por delante ${top5[0].label.toLowerCase()}.`
      : "Así empezamos 2027 en España: cuidando lo que de verdad importa.");

  const intent = latest.intentRates ?? {};
  const spotlights = [
    {
      pct: Number.isFinite(intent.concretePct) ? intent.concretePct : 0,
      label: "Propósito concreto",
      sub: `vs. ${fmtPct(intent.genericPct ?? 0)} % clásica`,
    },
    {
      pct: Number.isFinite(intent.gratitudePct) ? intent.gratitudePct : 0,
      label: "Dan las gracias",
      sub: "Agradecimiento cercano",
    },
    {
      pct: Number.isFinite(intent.resiliencePct) ? intent.resiliencePct : 0,
      label: "Miran adelante",
      sub: "Superación y fuerza",
    },
    {
      pct: Number.isFinite(intent.humorPct) ? intent.humorPct : 0,
      label: "Con humor y chispa",
      sub: "Brindis y tono festivo",
    },
  ];

  return {
    format: formatSpec,
    view: viewSpec,
    theme: themeSpec,
    snapshotDate: sanitizeShortDate(latest.snapshotDate),
    updatedLabel: fmtTsMadrid(latest.generatedAt),
    editorialUpdatedLabel: fmtTsMadrid(latest.editorial?.generatedAt || latest.generatedAt),
    validWishes: Number.isFinite(latest.validWishes) ? Math.max(0, Math.trunc(latest.validWishes)) : 0,
    headline,
    top5,
    concepts,
    emotions,
    spotlights,
    filename: buildStatsCardFilename({
      format: formatSpec.id,
      view: viewSpec.id,
      snapshotDate: latest.snapshotDate,
    }),
  };
}

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) {
    let last = lines[maxLines - 1];
    while (last.length > 4 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text ?? "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1).trimEnd();
  }
  return `${out}…`;
}

function drawBackdrop(ctx, w, h, theme) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.72, h);
  grad.addColorStop(0, theme.bgStops[0]);
  grad.addColorStop(0.52, theme.bgStops[1]);
  grad.addColorStop(1, theme.bgStops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Halos luminosos suaves estilo estudio
  const haloA = ctx.createRadialGradient(w * 0.88, h * 0.10, 10, w * 0.88, h * 0.10, w * 0.56);
  haloA.addColorStop(0, theme.glowA);
  haloA.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = haloA;
  ctx.fillRect(0, 0, w, h);

  const haloB = ctx.createRadialGradient(w * 0.10, h * 0.88, 10, w * 0.10, h * 0.88, w * 0.62);
  haloB.addColorStop(0, theme.glowB);
  haloB.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = haloB;
  ctx.fillRect(0, 0, w, h);

  // Destellos decorativos sutiles deterministas
  const stars = [
    [0.11, 0.08, 3.2, 0.55],
    [0.86, 0.07, 2.8, 0.5],
    [0.92, 0.24, 2.2, 0.4],
    [0.07, 0.36, 2.5, 0.35],
    [0.93, 0.78, 3.0, 0.45],
    [0.12, 0.93, 2.6, 0.4],
  ];
  ctx.save();
  for (const [rx, ry, rad, alpha] of stars) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = theme.eyebrow;
    ctx.beginPath();
    ctx.arc(w * rx, h * ry, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawProgressBar(ctx, x, y, w, h, pct, theme, secondary = false) {
  const safePct = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  roundedRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = theme.barTrack;
  ctx.fill();

  const fillW = Math.max(safePct > 0 ? h : 0, (w * safePct) / 100);
  if (fillW > 0) {
    const colors = secondary ? theme.barSecondary : theme.barPrimary;
    const barGrad = ctx.createLinearGradient(x, y, x + fillW, y);
    barGrad.addColorStop(0, colors[0]);
    barGrad.addColorStop(1, colors[1]);
    roundedRect(ctx, x, y, fillW, h, h / 2);
    ctx.fillStyle = barGrad;
    ctx.fill();
  }
}

function drawRankPill(ctx, x, y, idx, theme) {
  const colors = [
    { bg: "#d97706", fg: "#ffffff" },
    { bg: "#6d28d9", fg: "#ffffff" },
    { bg: "#b45309", fg: "#ffffff" },
  ];
  const palette = colors[idx] ?? {
    bg: theme.dark ? "rgba(255,255,255,0.16)" : "#ede3ff",
    fg: theme.dark ? "#ffffff" : "#5b21b6",
  };
  const label = idx < 3 ? `0${idx + 1}` : `#${idx + 1}`;
  const pw = 66;
  const ph = 38;
  roundedRect(ctx, x, y, pw, ph, 19);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.fillStyle = palette.fg;
  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + pw / 2, y + ph / 2 + 1);
  return pw;
}

function drawConceptPills(ctx, concepts, centerX, startY, maxWidth, theme, compact) {
  const fontSize = compact ? 23 : 26;
  const padX = compact ? 20 : 24;
  const pillH = compact ? 46 : 52;
  const gapX = 14;
  const gapY = 14;
  const maxRows = 2;

  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const items = concepts.slice(0, compact ? 5 : 6).map((c) => {
    const text = `${c.label} · ${fmtPct(c.pct)} %`;
    const width = Math.min(maxWidth, Math.ceil(ctx.measureText(text).width) + padX * 2);
    return { text, width };
  });

  const rows = [];
  let row = [];
  let rowW = 0;
  for (const item of items) {
    const needed = row.length ? rowW + gapX + item.width : item.width;
    if (row.length && needed > maxWidth) {
      rows.push({ items: row, width: rowW });
      if (rows.length >= maxRows) {
        row = [];
        break;
      }
      row = [item];
      rowW = item.width;
    } else {
      row.push(item);
      rowW = needed;
    }
  }
  if (row.length && rows.length < maxRows) rows.push({ items: row, width: rowW });

  rows.forEach((r, rowIdx) => {
    let cursorX = centerX - r.width / 2;
    const y = startY + rowIdx * (pillH + gapY);
    for (const item of r.items) {
      roundedRect(ctx, cursorX, y, item.width, pillH, pillH / 2);
      ctx.fillStyle = theme.pillFill;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.pillStroke;
      ctx.stroke();

      ctx.fillStyle = theme.pillText;
      ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(truncateText(ctx, item.text, item.width - padX), cursorX + item.width / 2, y + pillH / 2 + 1);
      cursorX += item.width + gapX;
    }
  });
}

/**
 * Dibuja la tarjeta de estadísticas en un `<canvas>` de alta resolución.
 */
export function renderStatsCardToCanvas(canvas, bundle, options = {}) {
  const data = selectStatsCardData(bundle, options);
  if (!data) return null;

  const { format, view, theme } = data;
  const W = format.width;
  const H = format.height;
  const isPost = format.id === "post";

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawBackdrop(ctx, W, H, theme);

  // 1. Cabecera de marca en zona segura superior
  const brandY = isPost ? 72 : 168;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.eyebrow;
  ctx.font = `800 ${isPost ? 28 : 32}px ${FONT_STACK}`;
  ctx.fillText("✦   LA UVA DE LA SUERTE · ESPAÑA 2027   ✦", W / 2, brandY);

  // Pastilla de muestra en tiempo real
  const chipText = `En tiempo real · ${fmtInt(data.validWishes)} deseos reales y anónimos`;
  ctx.font = `700 ${isPost ? 22 : 25}px ${FONT_STACK}`;
  const chipTextW = ctx.measureText(chipText).width;
  const chipW = Math.min(W - 120, chipTextW + 78);
  const chipH = isPost ? 46 : 52;
  const chipX = (W - chipW) / 2;
  const chipY = isPost ? 96 : 196;

  roundedRect(ctx, chipX, chipY, chipW, chipH, chipH / 2);
  ctx.fillStyle = theme.pillFill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.pillStroke;
  ctx.stroke();

  ctx.fillStyle = theme.liveDot;
  ctx.beginPath();
  ctx.arc(chipX + 28, chipY + chipH / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.pillText;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(truncateText(ctx, chipText, chipW - 58), chipX + 46, chipY + chipH / 2 + 1);

  // 2. Tarjeta principal glassmorphism
  const cardX = isPost ? 54 : 62;
  const cardY = isPost ? 168 : 284;
  const cardW = W - cardX * 2;
  const cardH = isPost ? 1048 : 1412;
  const cardR = isPost ? 44 : 52;

  ctx.save();
  roundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = theme.cardFill;
  ctx.shadowColor = theme.dark ? "rgba(6, 2, 20, 0.45)" : "rgba(76, 29, 149, 0.14)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.cardStroke;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, cardX + 14, cardY + 14, cardW - 28, cardH - 28, cardR - 12);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = theme.innerStroke;
  ctx.stroke();
  ctx.restore();

  const innerX = cardX + (isPost ? 48 : 54);
  const innerW = cardW - (isPost ? 96 : 108);

  if (view.id === "resumen") {
    // --- VISTA 1: TOP 5 + TITULAR ---
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = theme.eyebrow;
    ctx.font = `800 ${isPost ? 21 : 24}px ${FONT_STACK}`;
    ctx.fillText("LO QUE MÁS NOS DESEAMOS EN ESPAÑA", innerX, cardY + (isPost ? 68 : 82));

    // Titular editorial con ajuste dinámico de tamaño
    let headSize = isPost ? 42 : 52;
    let headLines = [];
    const maxHeadLines = isPost ? 3 : 4;
    while (headSize >= 30) {
      ctx.font = `800 ${headSize}px ${FONT_STACK}`;
      headLines = wrapLines(ctx, data.headline, innerW, maxHeadLines);
      if (headLines.length <= (isPost ? 3 : 3) || headSize <= 34) break;
      headSize -= 3;
    }

    const headStartY = cardY + (isPost ? 124 : 150);
    const headLineH = headSize * 1.18;
    ctx.fillStyle = theme.title;
    headLines.forEach((line, i) => {
      ctx.fillText(line, innerX, headStartY + i * headLineH);
    });

    const dividerY = headStartY + headLines.length * headLineH + (isPost ? 12 : 24);
    ctx.fillStyle = theme.divider;
    ctx.fillRect(innerX, dividerY, innerW, 2);

    // Ranking Top 5
    const listTopY = dividerY + (isPost ? 34 : 44);
    const rowH = isPost ? 104 : 134;
    const barH = isPost ? 14 : 18;

    data.top5.forEach((cat, idx) => {
      const ry = listTopY + idx * rowH;
      const pillW = drawRankPill(ctx, innerX, ry, idx, theme);

      const pctLabel = `${fmtPct(cat.primaryPct)} %`;
      ctx.font = `800 ${isPost ? 30 : 35}px ${FONT_STACK}`;
      const pctW = ctx.measureText(pctLabel).width;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.title;
      ctx.fillText(pctLabel, innerX + innerW, ry + 19);

      ctx.textAlign = "left";
      ctx.font = `700 ${isPost ? 26 : 30}px ${FONT_STACK}`;
      ctx.fillStyle = theme.title;
      const labelMaxW = innerW - pillW - pctW - 36;
      ctx.fillText(truncateText(ctx, cat.label, labelMaxW), innerX + pillW + 18, ry + 19);

      drawProgressBar(ctx, innerX, ry + (isPost ? 48 : 54), innerW, barH, cat.primaryPct, theme, false);

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.font = `600 ${isPost ? 19 : 21}px ${FONT_STACK}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(
        `Presente en el ${fmtPct(cat.totalPresencePct)} % de los deseos`,
        innerX,
        ry + (isPost ? 86 : 100),
      );
    });

    // Conceptos destacados al pie de la tarjeta
    if (data.concepts.length > 0) {
      const conceptsTitleY = cardY + cardH - (isPost ? 168 : 206);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = theme.eyebrow;
      ctx.font = `800 ${isPost ? 20 : 22}px ${FONT_STACK}`;
      ctx.fillText("✦  PALABRAS QUE DEFINEN 2027  ✦", W / 2, conceptsTitleY);
      drawConceptPills(ctx, data.concepts, W / 2, conceptsTitleY + 24, innerW, theme, isPost);
    }
  } else {
    // --- VISTA 2: RADIOGRAFÍA EMOCIONAL ---
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = theme.eyebrow;
    ctx.font = `800 ${isPost ? 21 : 24}px ${FONT_STACK}`;
    ctx.fillText("RADIOGRAFÍA EMOCIONAL · ESPAÑA 2027", innerX, cardY + (isPost ? 68 : 82));

    ctx.fillStyle = theme.title;
    ctx.font = `800 ${isPost ? 40 : 48}px ${FONT_STACK}`;
    const radTitleLines = wrapLines(ctx, "Cómo nos expresamos al empezar el año", innerW, 2);
    const radStartY = cardY + (isPost ? 122 : 148);
    radTitleLines.forEach((line, i) => {
      ctx.fillText(line, innerX, radStartY + i * (isPost ? 48 : 58));
    });

    // Grid 2x2 de claves del año
    const gridTopY = radStartY + radTitleLines.length * (isPost ? 48 : 58) + (isPost ? 16 : 28);
    const tileGap = isPost ? 18 : 24;
    const tileW = (innerW - tileGap) / 2;
    const tileH = isPost ? 152 : 196;

    data.spotlights.forEach((spot, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = innerX + col * (tileW + tileGap);
      const ty = gridTopY + row * (tileH + tileGap);

      roundedRect(ctx, tx, ty, tileW, tileH, 26);
      ctx.fillStyle = theme.tileFill;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.tileStroke;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = theme.eyebrow;
      ctx.font = `900 ${isPost ? 44 : 56}px ${FONT_STACK}`;
      ctx.fillText(`${fmtPct(spot.pct)} %`, tx + 26, ty + (isPost ? 62 : 78));

      ctx.fillStyle = theme.title;
      ctx.font = `800 ${isPost ? 22 : 26}px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, spot.label, tileW - 44), tx + 26, ty + (isPost ? 102 : 126));

      ctx.fillStyle = theme.muted;
      ctx.font = `600 ${isPost ? 18 : 21}px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, spot.sub, tileW - 44), tx + 26, ty + (isPost ? 132 : 162));
    });

    // Emociones dominantes
    const emoTopY = gridTopY + tileH * 2 + tileGap + (isPost ? 46 : 64);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = theme.eyebrow;
    ctx.font = `800 ${isPost ? 20 : 23}px ${FONT_STACK}`;
    ctx.fillText("QUÉ SENTIMOS AL PEDIR UN DESEO", innerX, emoTopY);

    const emoList = data.emotions.slice(0, isPost ? 3 : 4);
    const emoRowH = isPost ? 72 : 84;
    emoList.forEach((emo, idx) => {
      const ey = emoTopY + (isPost ? 36 : 44) + idx * emoRowH;
      ctx.textAlign = "left";
      ctx.fillStyle = theme.title;
      ctx.font = `700 ${isPost ? 24 : 27}px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, emo.label, innerW - 140), innerX, ey);

      ctx.textAlign = "right";
      ctx.font = `800 ${isPost ? 24 : 28}px ${FONT_STACK}`;
      ctx.fillText(`${fmtPct(emo.pct)} %`, innerX + innerW, ey);

      drawProgressBar(ctx, innerX, ey + 14, innerW, isPost ? 14 : 16, emo.pct, theme, true);
    });

    // Mini podio Top 3 al pie
    const podTop = data.top5.slice(0, 3);
    if (podTop.length > 0) {
      const podY = cardY + cardH - (isPost ? 168 : 204);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = theme.eyebrow;
      ctx.font = `800 ${isPost ? 20 : 22}px ${FONT_STACK}`;
      ctx.fillText("TOP 3 DESEOS AHORA MISMO", innerX, podY);

      const podGap = 14;
      const podW = (innerW - podGap * (podTop.length - 1)) / podTop.length;
      const podH = isPost ? 106 : 126;
      podTop.forEach((cat, idx) => {
        const px = innerX + idx * (podW + podGap);
        const py = podY + 20;
        roundedRect(ctx, px, py, podW, podH, 22);
        ctx.fillStyle = theme.tileFill;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = theme.tileStroke;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = theme.eyebrow;
        ctx.font = `800 ${isPost ? 20 : 22}px ${FONT_STACK}`;
        ctx.fillText(`0${idx + 1} · ${fmtPct(cat.primaryPct)} %`, px + 18, py + (isPost ? 38 : 44));

        ctx.fillStyle = theme.title;
        ctx.font = `700 ${isPost ? 20 : 23}px ${FONT_STACK}`;
        const catLines = wrapLines(ctx, cat.label, podW - 34, 2);
        catLines.forEach((line, li) => {
          ctx.fillText(line, px + 18, py + (isPost ? 68 : 78) + li * (isPost ? 24 : 28));
        });
      });
    }
  }

  // 3. Pie de marca en zona segura inferior
  const footerBaseY = isPost ? 1268 : 1764;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.footer;
  ctx.font = `800 ${isPost ? 27 : 31}px ${FONT_STACK}`;
  ctx.fillText("lauvadelasuerte.es/deseos-espana-2027", W / 2, footerBaseY);

  ctx.fillStyle = theme.footerMuted;
  ctx.font = `600 ${isPost ? 20 : 23}px ${FONT_STACK}`;
  const metaTail = data.updatedLabel ? ` · Datos al ${data.updatedLabel}` : "";
  ctx.fillText(`Estudio colectivo 100 % anónimo${metaTail}`, W / 2, footerBaseY + (isPost ? 34 : 42));

  return data;
}

export async function makeStatsCardFile(bundle, options = {}) {
  const canvas = document.createElement("canvas");
  const data = renderStatsCardToCanvas(canvas, bundle, options);
  if (!data) throw new Error("Sin métricas publicadas para generar la tarjeta");

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG"))), "image/png");
  });

  return {
    file: new File([blob], data.filename, { type: "image/png" }),
    dataUrl: canvas.toDataURL("image/png"),
    data,
  };
}

export function canShareStatsCardFile() {
  if (typeof navigator === "undefined" || !navigator.canShare || !navigator.share) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array(1)], "deseos-2027.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function downloadStatsCard(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

export async function shareStatsCard(file, mode = "download") {
  if (mode === "share" && navigator.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({
        files: [file],
        title: "Los 10 deseos de España para 2027",
      });
      return "shared";
    } catch (error) {
      if (error && error.name === "AbortError") return "aborted";
    }
  }
  return downloadStatsCard(file);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (typeof child === "string") node.appendChild(document.createTextNode(child));
    else if (child instanceof Node) node.appendChild(child);
  }
  return node;
}

function buildRadioGroup({ name, legend, items, selected, onChange }) {
  const options = items.map((item) => {
    const input = el("input", {
      type: "radio",
      name,
      value: item.id,
      class: "stats-choice-input",
    });
    if (item.id === selected) input.checked = true;
    input.addEventListener("change", () => {
      if (input.checked) onChange(item.id);
    });

    const parts = [input, el("span", { class: "stats-choice-title" }, [item.label])];
    if (item.hint) parts.push(el("span", { class: "stats-choice-hint" }, [item.hint]));
    return el("label", { class: "stats-choice-card" }, parts);
  });

  return el("fieldset", { class: "stats-choice-group" }, [
    el("legend", { class: "stats-choice-legend" }, [legend]),
    el("div", { class: "stats-choice-grid" }, options),
  ]);
}

/**
 * Monta el estudio interactivo de tarjetas de estadísticas en el contenedor indicado.
 */
export function mountStatsCardStudio(root, bundle) {
  if (!(root instanceof HTMLElement)) return null;
  if (!selectStatsCardData(bundle)) {
    root.hidden = true;
    root.replaceChildren();
    return null;
  }

  root.hidden = false;

  const state = {
    format: "story",
    view: "resumen",
    theme: "noche",
  };

  let activeObjectUrl = "";
  let cachedFile = null;
  let cachedKey = "";
  let renderSeq = 0;
  let busy = false;

  const previewImg = el("img", {
    class: "stats-card-img stats-card-img-story",
    alt: "Vista previa de la tarjeta descargable con las estadísticas de deseos de España 2027",
    decoding: "async",
  });
  const previewLoader = el("p", { class: "stats-card-loader" }, ["Generando tarjeta en alta resolución…"]);
  const previewFrame = el("div", { class: "stats-card-preview-frame" }, [previewLoader, previewImg]);

  const supportsShare = canShareStatsCardFile();
  const shareBtn = el(
    "button",
    { type: "button", class: "btn-primary stats-card-btn" },
    [supportsShare ? "Compartir en redes o Galería" : "Compartir / Guardar imagen"],
  );
  const downloadBtn = el(
    "button",
    { type: "button", class: "btn-secondary stats-card-btn" },
    ["Descargar PNG"],
  );
  const statusEl = el("p", { class: "stats-card-status", role: "status", "aria-live": "polite" });

  function revokeUrl() {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = "";
    }
  }

  function currentKey() {
    return `${state.format}|${state.view}|${state.theme}|${bundle?.latest?.generatedAt ?? ""}|${bundle?.latest?.validWishes ?? 0}`;
  }

  async function refreshPreview() {
    const seq = ++renderSeq;
    const key = currentKey();
    previewImg.className =
      state.format === "post"
        ? "stats-card-img stats-card-img-post"
        : "stats-card-img stats-card-img-story";
    previewLoader.hidden = false;
    previewImg.hidden = true;

    try {
      const { file, dataUrl } = await makeStatsCardFile(bundle, state);
      if (seq !== renderSeq) return;
      cachedFile = file;
      cachedKey = key;
      revokeUrl();
      activeObjectUrl = URL.createObjectURL(file);

      await new Promise((resolve) => {
        previewImg.onload = () => resolve();
        previewImg.onerror = () => {
          previewImg.onerror = null;
          previewImg.src = dataUrl;
          resolve();
        };
        previewImg.src = activeObjectUrl;
      });
      if (seq !== renderSeq) return;
      previewLoader.hidden = true;
      previewImg.hidden = false;
    } catch {
      if (seq !== renderSeq) return;
      previewLoader.textContent = "No se pudo generar la vista previa. Prueba a descargar el PNG.";
    }
  }

  async function handleDelivery(mode, trigger) {
    if (busy) return;
    busy = true;
    trigger.setAttribute("aria-busy", "true");
    statusEl.textContent =
      mode === "share"
        ? "Preparando tu tarjeta para compartir…"
        : "Generando imagen PNG en alta resolución…";
    try {
      if (!cachedFile || cachedKey !== currentKey()) {
        const { file } = await makeStatsCardFile(bundle, state);
        cachedFile = file;
        cachedKey = currentKey();
      }
      if (mode === "share" && !supportsShare) {
        downloadStatsCard(cachedFile);
        statusEl.textContent = `Imagen descargada (${cachedFile.name}). Ya puedes subirla a Instagram, WhatsApp o X.`;
        return;
      }
      const outcome = await shareStatsCard(cachedFile, mode);
      if (outcome === "shared") {
        statusEl.textContent = "Tarjeta lista para compartir en tus redes o guardar en la galería.";
      } else if (outcome === "downloaded") {
        statusEl.textContent = `Imagen guardada en Descargas (${cachedFile.name}).`;
      } else {
        statusEl.textContent = "";
      }
    } catch {
      statusEl.textContent = "No se pudo exportar la imagen. Vuelve a intentarlo.";
    } finally {
      busy = false;
      trigger.removeAttribute("aria-busy");
    }
  }

  shareBtn.addEventListener("click", () => void handleDelivery("share", shareBtn));
  downloadBtn.addEventListener("click", () => void handleDelivery("download", downloadBtn));

  const controls = el("div", { class: "stats-card-controls" }, [
    buildRadioGroup({
      name: "stats-card-format",
      legend: "1. Elige formato",
      items: Object.values(STATS_CARD_FORMATS),
      selected: state.format,
      onChange(next) {
        state.format = next;
        statusEl.textContent = "";
        void refreshPreview();
      },
    }),
    buildRadioGroup({
      name: "stats-card-view",
      legend: "2. Qué quieres destacar",
      items: Object.values(STATS_CARD_VIEWS),
      selected: state.view,
      onChange(next) {
        state.view = next;
        statusEl.textContent = "";
        void refreshPreview();
      },
    }),
    buildRadioGroup({
      name: "stats-card-theme",
      legend: "3. Estilo visual",
      items: Object.values(STATS_CARD_THEMES),
      selected: state.theme,
      onChange(next) {
        state.theme = next;
        statusEl.textContent = "";
        void refreshPreview();
      },
    }),
    el("div", { class: "stats-card-actions" }, [shareBtn, downloadBtn]),
    statusEl,
  ]);

  const header = el("div", { class: "section-head" }, [
    el("span", { class: "eyebrow" }, ["✦ Tarjeta para redes sociales · PNG en alta resolución"]),
    el("h2", { id: "compartir-stats-titulo" }, ["Comparte las estadísticas de España 2027"]),
    el("p", { class: "metrics-sub" }, [
      "Genera al instante una imagen lista para Instagram Stories, WhatsApp o X con los datos reales del estudio, sin nombres ni citas individuales.",
    ]),
  ]);

  const layout = el("div", { class: "stats-card-studio-grid" }, [previewFrame, controls]);
  root.replaceChildren(header, layout);
  void refreshPreview();

  return {
    destroy: revokeUrl,
    refresh: refreshPreview,
  };
}

// Auto-hidratación en el navegador cuando editorial.js publica el bundle de métricas
if (typeof window !== "undefined" && typeof document !== "undefined") {
  let activeStudio = null;

  const hydrateFromBundle = (bundle) => {
    const studioRoot = document.querySelector("[data-stats-card-studio]");
    if (!(studioRoot instanceof HTMLElement)) return;
    activeStudio?.destroy?.();
    activeStudio = mountStatsCardStudio(studioRoot, bundle);
  };

  window.addEventListener("uva:metrics-updated", (event) => {
    hydrateFromBundle(event.detail);
  });

  if (window.__UVA_METRICS_BUNDLE__) {
    hydrateFromBundle(window.__UVA_METRICS_BUNDLE__);
  }
}
