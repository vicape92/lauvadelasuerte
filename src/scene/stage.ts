import { CRYSTAL, type Motif } from "./art";
import { scaledCount, type PerformanceProfile } from "./performance";
import { box, mulberry32, svg, vars, TAU, type Attrs } from "./svg";

/**
 * Piezas de la escena 3D. Los navegadores no aplican perspectiva a los nodos
 * internos de un SVG, así que cada lámina es un <svg> propio dentro de un
 * contexto CSS `preserve-3d`: profundidad, giro y paralaje son reales.
 */

/** Lámina plana centrada; w/h en centésimas de radio. */
export function plane(art: SVGElement, w: number, h: number, z = 0, cls = "") {
  return vars(
    svg("svg", { class: ("plane " + cls).trim(), viewBox: `${-w / 2} ${-h / 2} ${w} ${h}` }, art),
    { w, h, z },
  );
}

/** Punto de anclaje en el espacio. */
export const at = (x: number, y: number, z: number, ...children: Element[]) =>
  box("at", { x, y, z }, ...children);

export interface Orbit {
  /** Radio horizontal; el vertical se achata con `squash`. */
  r: number;
  angle: number;
  seconds: number;
  dir: 1 | -1;
  z: number;
}

export interface WorldLayers {
  readonly root: HTMLElement;
  /** Objetos ligados a la uva (unidades relativas a su radio). */
  readonly anchor: HTMLElement;
  /** Partículas que llenan la ventana completa. */
  readonly field: HTMLElement;
  /** Motas que titilan (opacidad animada), fuera del contexto 3D. */
  readonly haze: HTMLElement;
  /** Destellos de un solo uso, exentos de la pausa. */
  readonly fx: HTMLElement;
}

export interface WorldContext extends WorldLayers {
  readonly rand: () => number;
  count(base: number, min?: number): number;
  solid(motif: Motif, scale?: number): HTMLElement;
  orbit(o: Orbit, ...children: Element[]): HTMLElement;
}

export function createContext(
  layers: WorldLayers,
  profile: PerformanceProfile,
  seed: number,
): WorldContext {
  return {
    ...layers,
    rand: mulberry32(seed),
    count: (base, min) => scaledCount(base, profile.particleScale, min),
    /** Extrusión: láminas de canto apiladas en Z y la cara pulida delante. */
    solid(motif, scale = 1) {
      const el = box("solid");
      const n = profile.slices;
      for (let i = 0; i < n; i++) {
        const z = ((i / (n - 1)) - 0.5) * motif.depth * scale;
        const art = motif.draw(i === n - 1);
        el.append(
          vars(plane(art, motif.w, motif.h, z), {
            w: motif.w * scale,
            h: motif.h * scale,
          }),
        );
      }
      // Reverso pulido para que el sólido aguante un giro completo.
      el.append(
        vars(
          plane(motif.draw(true), motif.w, motif.h, (-motif.depth * scale) / 2 - 0.3, "back"),
          { w: motif.w * scale, h: motif.h * scale },
        ),
      );
      return el;
    },
    orbit({ r, angle, seconds, dir, z }, ...children) {
      // Brazo que gira y pieza que contragira: órbita elíptica solo con transform.
      const delay = -((angle / TAU) * seconds);
      const values: Attrs = {
        r,
        z,
        time: seconds + "s",
        delay: (dir > 0 ? delay : -seconds - delay).toFixed(2) + "s",
        a0: ((angle * 180) / Math.PI).toFixed(1) + "deg",
        dir: dir > 0 ? "normal" : "reverse",
      };
      return box("orbit", values, box("arm", {}, box("level", {}, ...children)));
    },
  };
}

/** Octaedro real: ocho caras triangulares orientadas en el espacio. */
export function octahedron(tones: readonly string[], scale = 1) {
  const a = CRYSTAL.a * scale;
  const b = CRYSTAL.b * scale;
  const inset = a / Math.SQRT2;
  const edge = a * Math.SQRT2;
  const slant = Math.hypot(b, inset);
  const lean = (Math.atan2(inset, b) * 180) / Math.PI;
  const el = box("octa");
  for (let i = 0; i < 8; i++) {
    const up = i < 4;
    const face = vars(
      svg(
        "svg",
        { class: up ? "face" : "face down", viewBox: "0 0 100 100", preserveAspectRatio: "none" },
        svg("path", {
          d: up ? "M50 0L100 100H0Z" : "M50 100L100 0H0Z",
          fill: tones[i % tones.length],
          "fill-opacity": 0.84,
          stroke: "#ffffff",
          "stroke-opacity": 0.6,
          "stroke-width": 2,
        }),
      ),
      {
        w: edge.toFixed(2),
        h: slant.toFixed(2),
        yaw: 45 + (i % 4) * 90 + "deg",
        inset: inset.toFixed(2),
        lean: (up ? lean : -lean).toFixed(2) + "deg",
      },
    );
    el.append(face);
  }
  return el;
}

/** Plano con muchas motas estáticas: cientos de puntos por el coste de una capa. */
export function motes(
  rand: () => number,
  count: number,
  colors: readonly string[],
  size: readonly [number, number],
  motion: "drift" | "twinkle" | "fall" | "rise",
  depth: number,
  seconds: number,
) {
  const loop = motion === "fall" || motion === "rise";
  const node = svg("svg", { class: "motes " + motion });
  for (let i = 0; i < count; i++) {
    const cx = (rand() * 100).toFixed(2) + "%";
    const y = rand() * (loop ? 50 : 100);
    const r = (size[0] + rand() * (size[1] - size[0])).toFixed(2);
    const fill = colors[i % colors.length];
    const opacity = (0.45 + rand() * 0.55).toFixed(2);
    for (const cy of loop ? [y, y + 50] : [y])
      node.append(
        svg("circle", { cx, cy: cy.toFixed(2) + "%", r, fill, "fill-opacity": opacity }),
      );
  }
  return vars(node, { z: depth, time: seconds + "s", delay: (-rand() * seconds).toFixed(1) + "s" });
}

export interface DrifterOptions {
  count: number;
  art(i: number): SVGElement;
  /** Tamaño en centésimas de radio (lienzo de dibujo de `view` unidades). */
  size: readonly [number, number];
  view: number;
  seconds: readonly [number, number];
  /** Grados por ciclo de caída. */
  turn: number;
  rise?: boolean;
  /** Eje preferente de giro; por defecto aleatorio en los tres ejes. */
  axis?: readonly [number, number, number];
}

/** Piezas que caen o ascienden girando en 3D por toda la ventana. */
export function drifters(ctx: WorldContext, o: DrifterOptions) {
  const { rand } = ctx;
  for (let i = 0; i < o.count; i++) {
    const y = rand() * 100;
    const seconds = o.seconds[0] + rand() * (o.seconds[1] - o.seconds[0]);
    const progress = (y + 14) / 128;
    const [ax, ay, az] = o.axis ?? [rand() * 2 - 1, rand() * 2 - 1, rand() - 0.5];
    ctx.field.append(
      vars(
        svg(
          "svg",
          {
            class: "drifter" + (i % 2 ? " extra" : ""),
            viewBox: `${-o.view / 2} ${-o.view / 2} ${o.view} ${o.view}`,
          },
          o.art(i),
        ),
        {
          left: (((i + rand()) / o.count) * 106 - 3).toFixed(1) + "%",
          y: y.toFixed(1),
          z: Math.round(-260 + rand() * 340),
          size: (o.size[0] + rand() * (o.size[1] - o.size[0])).toFixed(1),
          sway: Math.round((rand() - 0.5) * 120) + "px",
          ax: ax.toFixed(2),
          ay: ay.toFixed(2),
          az: az.toFixed(2),
          a0: Math.round(rand() * 360) + "deg",
          turn: Math.round(o.turn * (0.7 + rand() * 0.6)) * (rand() > 0.5 ? 1 : -1) + "deg",
          time: seconds.toFixed(1) + "s",
          delay: (-seconds * (o.rise ? 1 - progress : progress)).toFixed(2) + "s",
          flow: o.rise ? "reverse" : "normal",
        },
      ),
    );
  }
}
