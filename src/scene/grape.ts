import { finishes } from "../materials/finishes";
import { linear, radial } from "./defs";
import { burst } from "./fx";
import { svg, box, mulberry32, reducedMotion, vars, TAU } from "./svg";

/** Radio de la uva = 100 unidades; el lienzo deja sitio al rabito y al balanceo. */
const VIEW = [-124, -145, 248, 290] as const;
type RGB = readonly [number, number, number];

interface Skin {
  /** Color en la zona de sombra y en la de luz. */
  readonly lo: RGB;
  readonly hi: RGB;
  /** Luz que atraviesa la pulpa y borde translúcido. */
  readonly glow: string;
  readonly rim: string;
  /** Aguas del material: color, opacidad, ángulo y periodo. */
  readonly bands?: readonly [colors: string[], opacity: number, angle: number, period: number];
  readonly speck: string;
}

const SKINS: readonly Skin[] = [
  { lo: [64, 112, 16], hi: [190, 244, 74], glow: "#e9ff52", rim: "#eeff9a", speck: "#f4ffc0" },
  { lo: [86, 138, 228], hi: [206, 248, 255], glow: "#e4fbff", rim: "#dcffff", bands: [["#ffffff", "#5f97ee"], 0.16, 68, 0.9], speck: "#ffffff" },
  { lo: [176, 88, 10], hi: [255, 220, 112], glow: "#fff08a", rim: "#fff0a4", bands: [["#fff6bd", "#a95a08"], 0.3, 66, 0.56], speck: "#fffbe0" },
  { lo: [22, 8, 66], hi: [58, 22, 120], glow: "#9a32ff", rim: "#ffffff", speck: "#c9f6ff" },
  { lo: [226, 170, 214], hi: [255, 247, 224], glow: "#fffdf0", rim: "#fff0fb", bands: [["#ffd0e2", "#fff6cf", "#cdf3ee", "#dccdff"], 0.9, 62, 0.62], speck: "#ffffff" },
  { lo: [140, 4, 30], hi: [255, 38, 74], glow: "#ff5f7e", rim: "#ff9cb0", bands: [["#ff6a86", "#8f0526"], 0.16, 66, 0.66], speck: "#ffc2cd" },
];
const NEON = 3;

/** Silueta orgánica: la misma deformación de esfera que tenía la malla original. */
const SILHOUETTE = (() => {
  const lean = -0.11;
  const pts = Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * TAU;
    const x0 = Math.cos(a);
    const y0 = Math.sin(a);
    const r = 1 + 0.032 * y0 + 0.012 * Math.sin(4 * x0 + y0);
    const x = x0 * r;
    const y = -(1.1 * y0 - 0.072 * Math.pow(Math.max(0, y0), 18));
    return [
      100 * (x * Math.cos(lean) - y * Math.sin(lean)),
      100 * (x * Math.sin(lean) + y * Math.cos(lean)),
    ];
  });
  const at = (i: number) => pts[(i + 64) % 64];
  let d = `M${at(0).map((n) => n.toFixed(1))}`;
  // Catmull-Rom → Bézier
  for (let i = 0; i < 64; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c = [
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1],
    ];
    d += "C" + c.map((n) => n.toFixed(1)).join(" ");
  }
  return d + "Z";
})();

const body = (fill: string, opacity = 1) =>
  svg("path", { d: SILHOUETTE, fill, "fill-opacity": opacity });

/**
 * Esfera iluminada: el degradado se muestrea de la ecuación de luz difusa
 * (luz arriba-izquierda) y cada capa reproduce un término del sombreado.
 */
function bodyArt(kind: number, prefix = "grape"): SVGElement {
  const skin = SKINS[kind];
  const id = (name: string) => `${prefix}-${kind}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;
  const diffuse = Array.from({ length: 9 }, (_, i) => {
    const offset = i / 8;
    const s = 0.9 - offset * 1.9;
    const light = 0.5 + 0.5 * (0.921 * s + 0.387 * Math.sqrt(Math.max(0, 1 - s * s)));
    const rgb = skin.lo.map((lo, c) => Math.round(lo + (skin.hi[c] - lo) * light));
    return [offset, `rgb(${rgb})`] as const;
  });
  const defs = svg(
    "defs",
    {},
    radial(id("base"), [0.2, 0.14, 0.98], diffuse),
    radial(id("glow"), [0.575, 0.63, 0.4], [
      [0, skin.glow, 0.92],
      [0.3, skin.glow, 0.5],
      [0.65, skin.glow, 0.15],
      [1, skin.glow, 0],
    ]),
    radial(id("limb"), [0.5, 0.5, 0.5], [
      [0.72, "#1b0630", 0],
      [0.93, "#1b0630", 0.13],
      [1, "#1b0630", 0.04],
    ]),
    radial(id("rim"), [0.5, 0.5, 0.505], [
      [0.8, skin.rim, 0],
      [0.9, skin.rim, 0.14],
      [0.96, skin.rim, 0.44],
      [1, skin.rim, 0.95],
    ]),
  );
  const node = svg("g", {}, defs);
  if (kind === NEON) {
    defs.append(
      linear(id("neon"), [0.18, 0.3, 0.82, 0.62], [
        [0, "#22ffff"],
        [0.3, "#3fa4ff"],
        [0.66, "#c22cf5"],
        [1, "#ff12dc"],
      ]),
      radial(id("core"), [0.5, 0.5, 0.5], [
        [0, "#1a0745", 0.9],
        [0.5, "#1f0a52", 0.76],
        [0.76, "#250c5e", 0.5],
        [0.92, "#2b0f68", 0.2],
        [1, "#2b0f68", 0],
      ]),
    );
    node.append(body(url("neon")), body(url("core")));
  } else {
    node.append(body(url("base")));
    if (skin.bands) {
      const [colors, opacity, angle, period] = skin.bands;
      const loop = [...colors, colors[0]];
      const a = (angle * Math.PI) / 180;
      const bands = linear(
        id("bands"),
        [0, 0, Math.cos(a) * period, Math.sin(a) * period],
        loop.map((c, i) => [i / (loop.length - 1), c] as const),
      );
      bands.setAttribute("spreadMethod", "repeat");
      defs.append(bands);
      node.append(body(url("bands"), opacity));
    }
  }
  node.append(body(url("glow")), body(url("limb")), body(url("rim"), kind === NEON ? 0.34 : 0.8));
  return node;
}

/** Reflejos de estudio: fijos respecto a la cámara, no giran con la uva. */
function glossArt(prefix = "grape"): SVGElement {
  const key = prefix + "-key";
  const strip = prefix + "-strip";
  const arc = (width: number, opacity: number, r: number) =>
    svg("path", {
      d: `M${(r * 0.99).toFixed(1)} ${(-r * 0.2).toFixed(1)}A${r} ${(r * 1.09).toFixed(1)} 0 0 1 ${(r * 0.3).toFixed(1)} ${(r * 1.03).toFixed(1)}`,
      fill: "none",
      stroke: `url(#${strip})`,
      "stroke-width": width,
      "stroke-opacity": opacity,
      "stroke-linecap": "round",
    });
  return svg(
    "g",
    {},
    svg(
      "defs",
      {},
      radial(key, [0.5, 0.5, 0.5], [
        [0, "#ffffff", 0.98],
        [0.34, "#ffffff", 0.84],
        [0.6, "#ffffff", 0.3],
        [1, "#ffffff", 0],
      ]),
      linear(strip, [0.5, 0, 0.3, 1], [
        [0, "#ffffff", 0],
        [0.42, "#ffffff", 0.9],
        [0.7, "#ffffff", 0.7],
        [1, "#ffffff", 0],
      ]),
    ),
    arc(13, 0.2, 90),
    arc(7.5, 0.5, 90),
    arc(3, 0.8, 90.5),
    svg("ellipse", {
      cx: -43,
      cy: -62,
      rx: 36,
      ry: 17,
      fill: `url(#${key})`,
      transform: "rotate(-33 -43 -62)",
    }),
    svg("circle", { cx: -19, cy: -81, r: 4.6, fill: `url(#${key})` }),
  );
}

/**
 * Pecas repartidas por la superficie en latitud/longitud. El CSS las proyecta
 * con sin()/cos() sobre --spin y --tilt: rotación esférica real sin JavaScript.
 */
const SPECKS = (() => {
  const rand = mulberry32(2027);
  return Array.from({ length: 30 }, (_, i) => ({
    lat: Math.asin(1.7 * ((i + 0.5) / 30) - 0.85),
    lon: (i * 2.39996 + rand() * 0.5) % TAU,
    r: 1.3 + rand() * rand() * 4.6,
  }));
})();

function specksArt(kind: number, prefix = "grape"): SVGElement {
  const fill = `${prefix}-speck`;
  const node = svg(
    "g",
    {},
    svg(
      "defs",
      {},
      radial(fill, [0.5, 0.5, 0.5], [
        [0, SKINS[kind].speck, 0.78],
        [0.4, SKINS[kind].speck, 0.4],
        [1, SKINS[kind].speck, 0],
      ]),
    ),
  );
  for (const { lat, lon, r } of SPECKS) {
    const facing = Math.cos(lat) * Math.cos(lon);
    const x = 96 * Math.cos(lat) * Math.sin(lon);
    const y = -104 * Math.sin(lat);
    node.append(
      vars(
        svg("ellipse", {
          class: "g-speck",
          rx: r,
          ry: r,
          fill: `url(#${fill})`,
          opacity: Math.max(0, Math.min(1, facing * 1.5)).toFixed(2),
          transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${Math.max(0.1, Math.cos(lon)).toFixed(2)} 1)`,
        }),
        { cl: Math.cos(lat).toFixed(3), sl: Math.sin(lat).toFixed(3), lon: lon.toFixed(3) + "rad" },
      ),
    );
  }
  return node;
}

/** Rabito: segmentos encadenados cuya inclinación depende de cos(--spin). */
function stemArt(prefix = "grape"): SVGElement {
  const fill = `${prefix}-stem`;
  const leans = [-9, -4, 8, 17, 25, 31, 35];
  const step = 5.4;
  let node: SVGElement | undefined;
  for (let i = leans.length - 1; i >= 0; i--) {
    const own = leans[i] - (leans[i - 1] ?? 0);
    const width = 7.6 + i * 0.35;
    const seg = vars(
      svg(
        "g",
        { class: "g-stem", transform: `skewX(${-own})` },
        svg("rect", {
          x: -width / 2,
          y: -step - 0.7,
          width,
          height: step + 1.4,
          fill: `url(#${fill})`,
        }),
      ),
      { lean: -own + "deg" },
    );
    if (node) seg.append(svg("g", { transform: `translate(0 ${-step})` }, node));
    else
      seg.append(
        svg("ellipse", { cy: -step - 0.6, rx: width / 2, ry: 2.5, fill: "#b88449" }),
      );
    node = seg;
  }
  return svg(
    "g",
    { transform: "translate(-9 -96) rotate(-5)" },
    svg(
      "defs",
      {},
      linear(fill, [0, 0, 1, 0], [
        [0, "#6b4620"],
        [0.3, "#b78449"],
        [0.55, "#865a2a"],
        [1, "#3d230d"],
      ]),
    ),
    node!,
  );
}

function messageArt(text: string): SVGElement {
  const chars = Array.from(text || "Tu mensaje para 2027");
  const step = Math.max(15, Math.ceil(chars.length / 4));
  const rows = Math.ceil(chars.length / step);
  const node = svg("g", {
    fill: "#ffffff",
    "fill-opacity": 0.8,
    "text-anchor": "middle",
    "font-family": "sans-serif",
    "font-weight": 800,
    "font-size": 13,
  });
  for (let i = 0; i < rows; i++) {
    const row = chars.slice(i * step, (i + 1) * step).join("").trim();
    const line = svg("text", { y: 6 + (i - (rows - 1) / 2) * 17 });
    if (row.length * 7.2 > 142) {
      line.setAttribute("textLength", "142");
      line.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    line.textContent = row;
    node.append(line);
  }
  return node;
}

/**
 * Baraja las letras para que el deseo sin abrir no aparezca en el DOM
 * (buscar en página, inspector, lectores) y conserve su silueta borrosa.
 */
export function veil(text: string): string {
  const rand = mulberry32(text.length * 7919 + 27);
  const letters = Array.from("aeosrnidlctumpbgvhqfyjz");
  return Array.from(text, (ch) =>
    /\s/.test(ch) ? ch : letters[Math.floor(rand() * letters.length)],
  ).join("");
}

const layer = (cls: string, ...children: SVGElement[]) =>
  svg("svg", { class: cls, viewBox: VIEW.join(" ") }, ...children);

export interface Grape {
  set(material: number, text: string, secret?: boolean): void;
  drag(x: number, y: number): void;
  charge(power: number): void;
  reset(): void;
  explode(): void;
}

export function createGrape(root: HTMLElement): Grape {
  const skinSlot = box("g-layer");
  const textSlot = box("g-layer g-text");
  const clip = svg("clipPath", { id: "grape-clip" }, svg("path", { d: SILHOUETTE }));
  const charge = box(
    "g-charge",
    {},
    layer("g-layer", stemArt()),
    skinSlot,
    textSlot,
    layer("g-layer", glossArt(), svg("defs", {}, clip)),
    layer("g-layer g-power", body("#ffffff")),
  );
  const fx = box("fx g-fx");
  root.append(box("g-float", {}, box("g-roll", {}, charge)), fx);
  new ResizeObserver(() => {
    const unit = Math.min(root.clientWidth / 248, root.clientHeight / 290) * 100;
    if (unit) vars(root, { u: unit.toFixed(1) + "px" });
  }).observe(root);

  let kind = -1;
  let shown: string | undefined;
  let spin = 0;
  let tilt = 0;
  let settle = 0;

  return {
    set(material, text, secret = false) {
      const next = secret ? veil(text) : text;
      if (next !== shown) {
        shown = next;
        textSlot.replaceChildren(layer("g-layer", messageArt(next)));
      }
      if (material === kind) return;
      kind = material;
      // Identificadores únicos: las dos pieles conviven durante el fundido.
      const art = layer("g-layer g-skin", bodyArt(kind));
      const specks = svg("g", { "clip-path": "url(#grape-clip)" }, specksArt(kind, "grape-" + kind));
      art.append(specks);
      for (const old of [...skinSlot.children].slice(0, -1)) old.remove();
      const previous = skinSlot.lastElementChild;
      skinSlot.append(art);
      if (previous) window.setTimeout(() => previous.remove(), 480);
    },
    drag(x, y) {
      spin += x * 0.016;
      tilt = Math.max(-0.8, Math.min(0.8, tilt + y * 0.011));
      vars(root, { spin: spin.toFixed(3) + "rad", tilt: tilt.toFixed(3) + "rad" });
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        tilt = 0;
        vars(root, { tilt: "0rad" });
      }, 260);
    },
    charge(power) {
      vars(root, { power: reducedMotion() ? 0 : power.toFixed(3) });
      root.classList.toggle("charging", power > 0);
    },
    reset() {
      spin = tilt = 0;
      clearTimeout(settle);
      vars(root, { spin: "0rad", tilt: "0rad", power: 0 });
      root.classList.remove("charging", "popped");
      fx.replaceChildren();
    },
    explode() {
      root.classList.add("popped");
      const colors = [finishes[Math.max(0, kind)][3], "#a976fa", "#ffffff", "#ffba41"];
      burst(fx, 0, 0, {
        count: 84,
        speed: [90, 520],
        gravity: 190,
        life: [1500, 2800],
        size: [7, 20],
        art: (i) => shard(colors[i % 4]),
      });
    },
  };
}

const shard = (fill: string) =>
  svg(
    "g",
    {},
    svg("path", { d: "M0-50L26 0L0 50L-26 0Z", fill }),
    svg("path", { d: "M0-50L26 0L0 8Z", fill: "#ffffff", "fill-opacity": 0.45 }),
    svg("path", { d: "M0 50L26 0L0 8Z", fill: "#000000", "fill-opacity": 0.18 }),
  );

/** Uva plana autocontenida para la tarjeta de Stories. */
export function grapeArt(material: number, text: string): SVGElement {
  const blur = svg(
    "filter",
    { id: "card-blur", x: "-10%", y: "-30%", width: "120%", height: "160%" },
    svg("feGaussianBlur", { stdDeviation: 1.5 }),
  );
  return svg(
    "g",
    {},
    svg("defs", {}, blur),
    stemArt("card"),
    bodyArt(material, "card"),
    specksArt(material, "card"),
    svg("g", { filter: "url(#card-blur)" }, messageArt(text)),
    glossArt("card"),
  );
}
