export interface LandingTopWish {
  readonly id: string;
  readonly label: string;
  readonly primaryPct: number;
  readonly totalPresencePct: number;
}

export interface PublicMetricsSnapshot {
  readonly snapshotDate?: string;
  readonly generatedAt?: string;
  readonly status?: string;
  readonly minWishesPublic?: number;
  readonly validWishes?: number;
  readonly top10?: readonly Partial<LandingTopWish>[];
  readonly editorial?: {
    readonly headline?: string;
    readonly summary?: string;
    readonly generatedAt?: string;
  } | null;
}

export interface PublicMetricsBundle {
  readonly latest?: PublicMetricsSnapshot | null;
}

export type LandingPreviewModel =
  | {
      readonly status: "collecting";
      readonly hasProgress: boolean;
      readonly validWishes: number;
      readonly minWishesPublic: number;
      readonly progressPct: number;
    }
  | {
      readonly status: "published";
      readonly validWishes: number;
      readonly generatedAt: string;
      readonly editorialGeneratedAt: string;
      readonly headline: string;
      readonly top3: readonly LandingTopWish[];
    };

function clampPct(n: unknown): number {
  const num = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

function safeInt(n: unknown, fallback = 0): number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0
    ? Math.trunc(n)
    : fallback;
}

/**
 * Extrae únicamente los datos del adelanto de la landing (frase del evaluador
 * y 3 deseos principales), dejando el resto para la página del análisis completo.
 */
export function selectLandingPreview(
  bundle: PublicMetricsBundle | null | undefined,
): LandingPreviewModel {
  const latest = bundle?.latest ?? null;

  if (!latest || latest.status !== "published") {
    const validWishes = safeInt(latest?.validWishes, 0);
    const minWishesPublic = Math.max(1, safeInt(latest?.minWishesPublic, 20));
    return {
      status: "collecting",
      hasProgress: Boolean(latest),
      validWishes,
      minWishesPublic,
      progressPct: clampPct((validWishes / minWishesPublic) * 100),
    };
  }

  const rawTop = Array.isArray(latest.top10) ? latest.top10 : [];
  const top3: LandingTopWish[] = rawTop
    .slice(0, 3)
    .filter(
      (item): item is Partial<LandingTopWish> & { label: string } =>
        Boolean(item && typeof item.label === "string" && item.label.trim()),
    )
    .map((item, idx) => ({
      id: typeof item.id === "string" && item.id ? item.id : `top-${idx + 1}`,
      label: item.label.trim(),
      primaryPct: clampPct(item.primaryPct),
      totalPresencePct: clampPct(item.totalPresencePct),
    }));

  const rawHeadline =
    typeof latest.editorial?.headline === "string"
      ? latest.editorial.headline.trim()
      : "";
  const headline =
    rawHeadline ||
    (top3[0]
      ? `Así empezamos 2027 en España: poniendo por delante ${top3[0].label.toLowerCase()}.`
      : "Así empezamos 2027 en España: con ganas de cuidar lo que de verdad importa.");

  const generatedAt = typeof latest.generatedAt === "string" ? latest.generatedAt : "";
  const editorialGeneratedAt =
    typeof latest.editorial?.generatedAt === "string" && latest.editorial.generatedAt
      ? latest.editorial.generatedAt
      : generatedAt;

  return {
    status: "published",
    validWishes: safeInt(latest.validWishes, 0),
    generatedAt,
    editorialGeneratedAt,
    headline,
    top3,
  };
}

function fmtInt(n: number): string {
  return new Intl.NumberFormat("es-ES").format(Number.isFinite(n) ? n : 0);
}

function fmtPct(n: number): string {
  const num = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  }).format(num);
}

function fmtTsMadrid(iso: string): string {
  if (!iso) return "";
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

function node(
  tag: string,
  attrs: Record<string, string | number | undefined> = {},
  children: readonly (Node | string | null | undefined)[] = [],
): HTMLElement {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) el.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (typeof child === "string") {
      el.appendChild(document.createTextNode(child));
    } else if (child instanceof Node) {
      el.appendChild(child);
    }
  }
  return el;
}

const RANK_CLASSES = ["pulse-rank-1", "pulse-rank-2", "pulse-rank-3"] as const;

export function renderLandingMetricsDom(
  root: HTMLElement,
  bundle: PublicMetricsBundle | null | undefined,
): void {
  const model = selectLandingPreview(bundle);

  if (model.status === "collecting") {
    const collectingChildren: Node[] = [
      node("p", { class: "pulse-collecting-copy" }, [
        "Para proteger el anonimato, la lectura del evaluador y los 3 deseos principales se muestran automáticamente al superar los ",
        node("strong", {}, [`${fmtInt(model.minWishesPublic)} deseos compartidos`]),
        ".",
      ]),
    ];

    if (model.hasProgress) {
      collectingChildren.push(
        node("div", { class: "pulse-collecting-progress" }, [
          node("div", { class: "pulse-progress-head" }, [
            node("span", {}, ["Camino a la primera publicación"]),
            node("strong", {}, [
              `${fmtInt(model.validWishes)} / ${fmtInt(model.minWishesPublic)} deseos`,
            ]),
          ]),
          node("progress", {
            class: "pulse-bar",
            max: "100",
            value: model.progressPct,
            "aria-label": "Progreso hacia la primera publicación",
          }),
        ]),
      );
    }

    root.replaceChildren(
      node("div", { class: "pulse-top" }, [
        node("span", { class: "pulse-live-badge pulse-live-badge-soft" }, [
          node("span", { class: "pulse-live-dot", "aria-hidden": "true" }),
          "Estudio colectivo en directo",
        ]),
        node("span", { class: "pulse-sample-chip" }, ["100 % anónimo y voluntario"]),
      ]),
      node("div", { class: "section-head pulse-head" }, [
        node("h2", { id: "pulse-title" }, ["Lo que España está deseando para 2027"]),
        node("p", { class: "section-lead" }, [
          "Analizamos en tiempo real y sin nombres cada deseo voluntario compartido con la uva, y renovamos la lectura editorial cada 3 horas.",
        ]),
      ]),
      node("div", { class: "pulse-collecting-card" }, collectingChildren),
      node("div", { class: "pulse-footer" }, [
        node("p", { class: "pulse-teaser-copy" }, [
          node("strong", {}, ["Consulta el estudio completo."]),
          " Descubre cómo funciona el análisis automático, el Top 10 y la radiografía emocional de España para 2027.",
        ]),
        node("a", { class: "pulse-cta", href: "/deseos-espana-2027/" }, [
          "Ver análisis completo ",
          node("span", { "aria-hidden": "true" }, ["→"]),
        ]),
      ]),
    );
    return;
  }

  const editorialUpdatedLabel = fmtTsMadrid(model.editorialGeneratedAt || model.generatedAt);
  const quoteMetaChildren: (Node | string)[] = [
    node("span", {}, ["✦ Lectura del evaluador · Cada 3 h"]),
  ];
  if (editorialUpdatedLabel) {
    quoteMetaChildren.push(
      node("time", { datetime: model.editorialGeneratedAt || model.generatedAt }, [
        `Actualizado ${editorialUpdatedLabel}`,
      ]),
    );
  }

  const sections: Node[] = [
    node("div", { class: "pulse-top" }, [
      node("span", { class: "pulse-live-badge" }, [
        node("span", { class: "pulse-live-dot", "aria-hidden": "true" }),
        "En directo · Métricas en tiempo real",
      ]),
      node("span", { class: "pulse-sample-chip" }, [
        node("strong", {}, [fmtInt(model.validWishes)]),
        " deseos analizados",
      ]),
    ]),
    node("div", { class: "section-head pulse-head" }, [
      node("h2", { id: "pulse-title" }, ["Lo que España está deseando para 2027"]),
      node("p", { class: "section-lead" }, [
        "Los datos evolucionan en directo con cada deseo voluntario y la lectura editorial se renueva cada 3 horas.",
      ]),
    ]),
    node("figure", { class: "pulse-quote-card" }, [
      node("figcaption", { class: "pulse-quote-meta" }, quoteMetaChildren),
      node("blockquote", { class: "pulse-quote-text" }, [model.headline]),
    ]),
  ];

  if (model.top3.length > 0) {
    sections.push(
      node("div", { class: "pulse-podium-block" }, [
        node("div", { class: "pulse-subhead" }, [
          node("p", { class: "pulse-subhead-label" }, [
            "Los 3 deseos principales ahora mismo",
          ]),
          node("span", { class: "pulse-subhead-chip" }, ["Adelanto · Top 3 de 10"]),
        ]),
        node(
          "ol",
          { class: "pulse-podium", role: "list" },
          model.top3.map((cat, idx) =>
            node("li", { class: "pulse-podium-slot" }, [
              node("article", { class: `pulse-wish-card ${RANK_CLASSES[idx] ?? ""}`.trim() }, [
                node("div", { class: "pulse-wish-head" }, [
                  node("span", { class: "pulse-rank" }, [`0${idx + 1}`]),
                  node("span", { class: "pulse-pct" }, [`${fmtPct(cat.primaryPct)} %`]),
                ]),
                node("h3", { class: "pulse-wish-title" }, [cat.label]),
                node("progress", {
                  class: "pulse-bar",
                  max: "100",
                  value: cat.primaryPct,
                  "aria-label": `${cat.label}: ${fmtPct(cat.primaryPct)} por ciento como deseo principal`,
                }),
                node("p", { class: "pulse-wish-sub" }, [
                  "Presente en el ",
                  node("strong", {}, [`${fmtPct(cat.totalPresencePct)} %`]),
                  " de los deseos",
                ]),
              ]),
            ]),
          ),
        ),
      ]),
    );
  }

  sections.push(
    node("div", { class: "pulse-footer" }, [
      node("p", { class: "pulse-teaser-copy" }, [
        node("strong", {}, ["Esto es solo un adelanto."]),
        " En la página del análisis tienes el Top 10 completo, las palabras más repetidas, la radiografía emocional y su evolución diaria.",
      ]),
      node("a", { class: "pulse-cta", href: "/deseos-espana-2027/" }, [
        "Ver análisis completo ",
        node("span", { "aria-hidden": "true" }, ["→"]),
      ]),
    ]),
  );

  root.replaceChildren(...sections);
}

export async function hydrateLandingMetrics(root: HTMLElement): Promise<void> {
  try {
    const res = await fetch("/api/deseos-metricas", {
      method: "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!res.ok) return;
    const bundle = (await res.json()) as PublicMetricsBundle;
    if (bundle && typeof bundle === "object") {
      renderLandingMetricsDom(root, bundle);
    }
  } catch {
    /* Mantener el SSR o estado base si el endpoint no responde en entorno estático. */
  }
}
