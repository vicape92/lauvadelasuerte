import { mulberry32, svg, TAU } from "./svg";

/**
 * Dibujos vectoriales centrados en el origen: 100 unidades = 1 radio de uva.
 * Los comparten la escena en vivo y la tarjeta de Stories.
 */
export interface Motif {
  readonly w: number;
  readonly h: number;
  /** Grosor de extrusión en unidades de dibujo. */
  readonly depth: number;
  /** front=false devuelve la lámina lisa que forma el canto. */
  draw(front: boolean): SVGElement;
}

const g = (...children: SVGElement[]) => svg("g", {}, ...children);
export const mat = (name: string) => `url(#m-${name})`;
const f = (n: number) => n.toFixed(2);

/** Silueta rellena con canto, bisel y brillo opcional. */
function plate(
  d: string,
  size: number,
  depth: number,
  fill: string,
  side: string,
  sheen?: string,
): Motif {
  return {
    w: size,
    h: size,
    depth,
    draw(front) {
      if (!front) return svg("path", { d, fill: side });
      const layers = [
        svg("path", { d, fill }),
        svg("path", {
          d,
          fill: "none",
          stroke: "url(#bevel)",
          "stroke-width": size * 0.045,
          "stroke-linejoin": "round",
        }),
      ];
      if (sheen) layers.push(svg("path", { d: sheen, fill: "url(#sheen)" }));
      return g(...layers);
    },
  };
}

const HEART =
  "M0 20C10 11 24 1 22-11C20-21 8-23 0-12C-8-23-20-21-22-11C-24 1-10 11 0 20Z";
const HEART_SHEEN = "M-4-12C-9-19-17-17-18-10C-18.5-5-15-2-12 0C-13-6-10-10-4-12Z";
export const heart = (fill: string, side: string) =>
  plate(HEART, 48, 10, fill, side, HEART_SHEEN);

function starPath(outer: number, inner: number, points: number) {
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i * Math.PI) / points - Math.PI / 2;
    d += (i ? "L" : "M") + f(Math.cos(a) * r) + " " + f(Math.sin(a) * r);
  }
  return d + "Z";
}
export const star = (
  outer: number,
  points: 4 | 5,
  fill = mat("gold"),
  side = "#9a5f12",
) =>
  plate(
    starPath(outer, outer * (points === 5 ? 0.45 : 0.3), points),
    outer * 2,
    outer * 0.28,
    fill,
    side,
  );

export function gear(teeth: number, hub: number, outer: number): Motif {
  const step = TAU / teeth;
  const root = outer * 0.86;
  const p = (r: number, a: number) => f(Math.cos(a) * r) + " " + f(Math.sin(a) * r);
  let d = "";
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    d +=
      (i ? "L" : "M") + p(root, a) + "L" + p(root, a + step * 0.2) +
      "L" + p(outer, a + step * 0.32) + "L" + p(outer, a + step * 0.62) +
      "L" + p(root, a + step * 0.74);
  }
  d += `ZM${hub} 0A${hub} ${hub} 0 1 0 ${-hub} 0A${hub} ${hub} 0 1 0 ${hub} 0Z`;
  const r0 = hub + (root - hub) * 0.26;
  const r1 = root * 0.82;
  for (let s = 0; s < 5; s++) {
    const a0 = (s * TAU) / 5 + 0.14;
    const a1 = ((s + 1) * TAU) / 5 - 0.14;
    d +=
      `M${p(r1, a0)}A${f(r1)} ${f(r1)} 0 0 1 ${p(r1, a1)}` +
      `L${p(r0, a1)}A${f(r0)} ${f(r0)} 0 0 0 ${p(r0, a0)}Z`;
  }
  const size = outer * 2;
  return {
    w: size,
    h: size,
    depth: 10,
    draw: (front) =>
      front
        ? svg("path", {
            d,
            fill: mat("brass"),
            "fill-rule": "evenodd",
            stroke: "#ffe3a0",
            "stroke-opacity": 0.55,
            "stroke-width": 1.1,
          })
        : svg("path", { d, fill: "#6e430c", "fill-rule": "evenodd" }),
  };
}

export function snowflake(): SVGElement {
  const arm = "M0 0V-18M-5-15L0-10L5-15M-4-9L0-5L4-9";
  const node = svg("g", {
    fill: "none",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  for (const [stroke, width, opacity] of [
    ["#4fb6d4", 3.4, 0.5],
    ["#e9fdff", 1.9, 1],
  ] as const) {
    for (let i = 0; i < 6; i++)
      node.append(
        svg("path", {
          d: arm,
          stroke,
          "stroke-width": width,
          "stroke-opacity": opacity,
          transform: `rotate(${i * 60})`,
        }),
      );
  }
  return node;
}

/** Cristal facetado plano (partículas y tarjeta); en vivo hay un octaedro real. */
export const CRYSTAL = { a: 12.2, b: 26 };
export function crystal(tones: readonly string[]): SVGElement {
  const { a, b } = CRYSTAL;
  const m = -a * 0.28;
  return g(
    ...[
      `M${-a} 0L0 ${-b}L${m} 3Z`,
      `M${a} 0L0 ${-b}L${m} 3Z`,
      `M${-a} 0L0 ${b}L${m} 3Z`,
      `M${a} 0L0 ${b}L${m} 3Z`,
    ].map((d, i) =>
      svg("path", {
        d,
        fill: tones[i],
        stroke: "#ffffff",
        "stroke-opacity": 0.5,
        "stroke-width": 0.5,
      }),
    ),
  );
}

/** Banda cerrada tipo bisel metálico (anillos del reloj, halos). */
export const ring = (r: number, width: number, stroke: string, opacity = 1) =>
  svg("circle", {
    r,
    fill: "none",
    stroke,
    "stroke-width": width,
    "stroke-opacity": opacity,
  });

export function bezel(): Motif {
  return {
    w: 290,
    h: 290,
    depth: 9,
    draw: (front) =>
      front
        ? g(
            ring(138, 7.4, mat("gold")),
            ring(140.6, 0.9, "#fffbe0", 0.75),
            ring(131, 2.8, mat("brass")),
          )
        : ring(138, 7.4, "#8a5612"),
  };
}

export function dial(): SVGElement {
  const node = g(ring(99, 1.6, mat("brass")));
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    node.append(
      svg("rect", {
        x: hour ? -1.5 : -0.8,
        y: hour ? -129 : -128,
        width: hour ? 3 : 1.6,
        height: hour ? 10 : 4.4,
        rx: 0.7,
        fill: "#ffd677",
        transform: `rotate(${i * 6})`,
      }),
    );
  }
  return node;
}

export const HOURS = "XII I II III IV V VI VII VIII IX X XI".split(" ");

/** Letra dorada en relieve: sombra, contorno y cara. */
export function glyph(text: string, size: number): SVGElement {
  const line = (attrs: Record<string, string | number>) => {
    const t = svg("text", {
      "text-anchor": "middle",
      y: size * 0.355,
      "font-family": '"Manrope Variable", "Arial Black", sans-serif',
      "font-weight": 800,
      "font-size": size,
      ...attrs,
    });
    t.textContent = text;
    return t;
  };
  return g(
    line({
      fill: "#6a3a07",
      stroke: "#6a3a07",
      "stroke-width": size * 0.14,
      "stroke-linejoin": "round",
      transform: `translate(0 ${size * 0.05})`,
    }),
    line({ fill: "#ffe7a3" }),
  );
}

export function hand(length: number, width: number): SVGElement {
  const w = width / 2;
  const tip = length - 10;
  return g(
    svg("path", {
      d: `M${-w} 8V${-tip + 6}L${-w * 2.4} ${-tip}L0 ${-length - 6}L${w * 2.4} ${-tip}L${w} ${-tip + 6}V8Z`,
      fill: mat("gold"),
      stroke: "#8a5612",
      "stroke-width": 0.6,
    }),
    svg("circle", { r: width * 1.5, fill: mat("gold") }),
  );
}

const BOWL =
  "M-25.5-112C-27-62-36-22-7-3Q-3.4 0-3.2 8H3.2Q3.4 0 7-3C36-22 27-62 25.5-112Z";
const FOOT = "M-3.2 92Q-5 104-32 108Q-38 110-36 112Q0 120 36 112Q38 110 32 108Q5 104 3.2 92Z";

/** Copa de cava: el cristal, el líquido con su menisco y las burbujas van por separado. */
export function fluteLiquid(): SVGElement {
  return g(
    svg("path", {
      d: "M-27.5-72C-28.5-44-27-20-6-5Q0-2 6-5C27-20 28.5-44 27.5-72Z",
      fill: mat("cava"),
    }),
    svg("ellipse", { cy: -72, rx: 27.5, ry: 4.6, fill: "#fff0b8" }),
    svg("ellipse", {
      cy: -72,
      rx: 27.5,
      ry: 4.6,
      fill: "none",
      stroke: "#d6942e",
      "stroke-width": 0.8,
    }),
  );
}
export function fluteGlass(): SVGElement {
  return g(
    svg("path", { d: FOOT, fill: "url(#glass)", stroke: "#b98134", "stroke-opacity": 0.5, "stroke-width": 0.8 }),
    svg("rect", { x: -3.2, y: -2, width: 6.4, height: 98, fill: "url(#glass)" }),
    svg("path", {
      d: BOWL,
      fill: "url(#glass)",
      stroke: "#bd853f",
      "stroke-opacity": 0.55,
      "stroke-width": 0.9,
    }),
    svg("ellipse", { cy: -112, rx: 25.5, ry: 4.2, fill: "#ffffff", "fill-opacity": 0.3, stroke: mat("gold"), "stroke-width": 1.7 }),
    svg("path", {
      d: "M-19-102Q-26-34-12-14M0 14V88",
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.9,
      "stroke-width": 3.2,
      "stroke-linecap": "round",
    }),
    svg("path", {
      d: "M20-98Q26-42 17-22",
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.75,
      "stroke-width": 1.4,
      "stroke-linecap": "round",
    }),
  );
}

export function balloon(name: string, r: number): SVGElement {
  return g(
    svg("path", {
      d: `M0 ${r * 1.1}q${r * 0.3} ${r * 0.5} 0 ${r}t0 ${r}`,
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.7,
      "stroke-width": 0.9,
    }),
    svg("path", {
      d: `M0 ${r * 1.06}l${-r * 0.14} ${r * 0.16}h${r * 0.28}Z`,
      fill: `url(#b-${name})`,
    }),
    svg("ellipse", { rx: r, ry: r * 1.1, fill: `url(#b-${name})` }),
    svg("ellipse", {
      cx: -r * 0.36,
      cy: -r * 0.5,
      rx: r * 0.2,
      ry: r * 0.3,
      fill: "#ffffff",
      "fill-opacity": 0.72,
      transform: `rotate(28 ${-r * 0.36} ${-r * 0.5})`,
    }),
  );
}

/**
 * Serpentina helicoidal. Girar una hélice sobre su eje equivale a desplazarla
 * un paso en vertical, así que el giro 3D continuo es una simple traslación.
 */
export const HELIX_PITCH = 50;
export function helix(
  color: string,
  shade: string,
  radius: number,
  turns: number,
  dir: 1 | -1,
): SVGElement {
  const r = radius * dir;
  const half = HELIX_PITCH / 2;
  let back = "";
  let front = "";
  for (let i = 0; i < turns; i++) {
    const y = i * HELIX_PITCH;
    front += `M${-r} ${y}C${-r} ${y + 10} ${r} ${y + half - 10} ${r} ${y + half}`;
    back += `M${r} ${y + half}C${r} ${y + half + 10} ${-r} ${y + HELIX_PITCH - 10} ${-r} ${y + HELIX_PITCH}`;
  }
  const stroke = (d: string, paint: string, width: number, opacity = 1) =>
    svg("path", {
      d,
      fill: "none",
      stroke: paint,
      "stroke-width": width,
      "stroke-opacity": opacity,
      "stroke-linecap": "round",
    });
  const light = stroke(front, "#ffffff", 1.8, 0.62);
  light.setAttribute("transform", "translate(0 -2.2)");
  return g(stroke(back, shade, 6.5), stroke(front, color, 8.6), light);
}

const ARCH = (() => {
  const a = Math.PI * 0.12;
  const x = Math.cos(a) * 118;
  const y = 14 - Math.sin(a) * 124;
  return `M${f(-x)} ${f(y)}A118 124 0 0 1 ${f(x)} ${f(y)}`;
})();
export function tiara(): Motif {
  const band = (stroke: string, width: number, opacity = 1) =>
    svg("path", {
      d: ARCH,
      fill: "none",
      stroke,
      "stroke-width": width,
      "stroke-opacity": opacity,
      "stroke-linecap": "round",
    });
  return {
    w: 260,
    h: 260,
    depth: 12,
    draw(front) {
      if (!front) return band("#85500f", 10);
      const node = g(band(mat("gold"), 10), band("#fffbe0", 1.4, 0.75));
      for (let i = 1; i < 12; i++) {
        const a = Math.PI * (0.12 + (i / 12) * 0.76);
        node.append(
          svg("circle", {
            cx: f(Math.cos(a) * 118),
            cy: f(14 - Math.sin(a) * 124),
            r: 2.9,
            fill: i % 2 ? "#fff3c0" : "#ffd3fb",
            stroke: "#8a5612",
            "stroke-width": 0.6,
          }),
        );
      }
      return node;
    },
  };
}

export function medal(letter: string): SVGElement {
  return g(
    svg("rect", { x: -1.3, y: 6, width: 2.6, height: 20, fill: "#d9a13a" }),
    svg("ellipse", {
      rx: 10.2,
      ry: 11.6,
      fill: mat("plum"),
      stroke: mat("gold"),
      "stroke-width": 2,
    }),
    glyph(letter, 15),
  );
}

export function spring(): SVGElement {
  let d = "M0 0";
  for (let i = 0; i < 7; i++) d += `q${i % 2 ? -9 : 9}-2.6 0-5.2`;
  return svg("path", {
    d,
    fill: "none",
    stroke: "#e2ad4b",
    "stroke-width": 2.4,
    "stroke-linecap": "round",
  });
}

/** Explosión esférica: direcciones de Fibonacci en 3D proyectadas al plano. */
export function firework(seed: number, rays = 46): SVGElement {
  const rand = mulberry32(seed);
  let trails = "";
  let tips = "";
  let alt = "";
  for (let i = 0; i < rays; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / rays);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 62 + rand() * 38;
    const x = Math.sin(phi) * Math.cos(theta) * r;
    const y = Math.cos(phi) * r;
    const seg = (a: number, b: number) =>
      `M${f(x * a)} ${f(y * a)}L${f(x * b)} ${f(y * b)}`;
    trails += seg(0.34, 0.84);
    if (i % 5) tips += seg(0.84, 1);
    else alt += seg(0.8, 1.06);
  }
  const line = (d: string, stroke: string, width: number, opacity: number) =>
    svg("path", {
      d,
      fill: "none",
      stroke,
      "stroke-width": width,
      "stroke-opacity": opacity,
      "stroke-linecap": "round",
    });
  return g(
    svg("circle", { r: 46, fill: "url(#glint)", "fill-opacity": 0.3 }),
    line(trails, "currentColor", 1.3, 0.55),
    line(tips, "currentColor", 2.8, 1),
    line(alt, "#ffffff", 2.6, 0.95),
  );
}
