import { box, mulberry32, reducedMotion, svg, TAU } from "./svg";

export interface BurstOptions {
  count: number;
  /** Distancia final mínima y máxima, en centésimas de radio. */
  speed: readonly [number, number];
  /** Caída (positiva) o flotación (negativa) al final de la vida. */
  gravity: number;
  life: readonly [number, number];
  /** Tamaño de cada pieza, en centésimas de radio. */
  size: readonly [number, number];
  /** Dibujo en un lienzo de 100×100 centrado. */
  art(i: number): SVGElement;
}

/** Tope de piezas simultáneas: tocar sin parar no debe ahogar al compositor. */
const MAX_LIVE = 170;

/**
 * Lanza piezas en todas las direcciones del espacio. JavaScript solo fija el
 * destino de cada una; la trayectoria completa es un @keyframes compuesto en GPU.
 */
export function burst(layer: HTMLElement, x: number, y: number, o: BurstOptions) {
  if (reducedMotion()) return;
  const rand = mulberry32((Math.random() * 2 ** 31) | 0);
  const mix = ([a, b]: readonly [number, number]) => a + (b - a) * rand();
  const group = box("fx-burst", { x: x.toFixed(1), y: y.toFixed(1) });
  const count = Math.min(o.count, MAX_LIVE - layer.querySelectorAll(".fx-bit").length);
  for (let i = 0; i < count; i++) {
    const angle = rand() * TAU;
    const reach = mix(o.speed);
    const bit = svg("svg", { class: "fx-bit", viewBox: "-50 -50 100 100" }, o.art(i));
    for (const [key, value] of Object.entries({
      dx: (Math.cos(angle) * reach).toFixed(1),
      dy: (Math.sin(angle) * reach).toFixed(1),
      dz: ((rand() - 0.35) * reach * 0.8).toFixed(1),
      fall: o.gravity,
      size: mix(o.size).toFixed(1),
      ax: (rand() * 2 - 1).toFixed(2),
      ay: (rand() * 2 - 1).toFixed(2),
      turn: (240 + rand() * 700).toFixed(0) + "deg",
      life: mix(o.life).toFixed(0) + "ms",
    }))
      bit.style.setProperty("--" + key, String(value));
    group.append(bit);
  }
  layer.append(group);
  window.setTimeout(() => group.remove(), o.life[1] + 60);
}

/** Onda expansiva alrededor de un punto. */
export function shockwave(
  layer: HTMLElement,
  x: number,
  y: number,
  color: string,
  r = 95,
  delay = 0,
) {
  if (reducedMotion()) return;
  const wave = svg(
    "svg",
    { class: "fx-wave", viewBox: "-100 -100 200 200" },
    svg("circle", { r: 97, fill: "none", stroke: color, "stroke-width": 2.4 }),
    svg("circle", { r: 91, fill: "none", stroke: color, "stroke-width": 7, "stroke-opacity": 0.2 }),
  );
  for (const [k, v] of Object.entries({ x, y, r, delay: delay + "ms" }))
    wave.style.setProperty("--" + k, String(v));
  layer.append(wave);
  window.setTimeout(() => wave.remove(), 1400 + delay);
}
