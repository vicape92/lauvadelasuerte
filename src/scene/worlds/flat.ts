import type { Motif } from "../art";
import { svg } from "../svg";

/** Coloca un dibujo en la tarjeta. */
export const put = (art: SVGElement, x: number, y: number, scale = 1, rotate = 0) =>
  svg(
    "g",
    { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotate.toFixed(1)}) scale(${scale.toFixed(3)})` },
    art,
  );

/** Extrusión oblicua: las láminas se desplazan en diagonal en lugar de en Z. */
export function extrude(motif: Motif): SVGElement {
  const node = svg("g");
  const n = 6;
  for (let i = 0; i < n; i++) {
    const k = (1 - i / (n - 1)) * motif.depth * 0.42;
    const slice = motif.draw(i === n - 1);
    node.append(svg("g", { transform: `translate(${k.toFixed(2)} ${(k * 0.8).toFixed(2)})` }, slice));
  }
  return node;
}

/** Reparte piezas alrededor de la uva sin invadir el panel del mensaje. */
export function scatter(
  rand: () => number,
  count: number,
  make: (i: number) => SVGElement,
  size: readonly [number, number],
): SVGElement[] {
  return Array.from({ length: count }, (_, i) => {
    const x = (rand() - 0.5) * 460;
    let y = -215 + rand() * 370;
    // Deja libre la franja del título de la tarjeta.
    if (y < -140 && y > -176) y -= 38;
    return put(make(i), x, y, size[0] + rand() * (size[1] - size[0]), rand() * 360);
  });
}

export const dot = (fill: string, r = 1) => svg("circle", { r, fill });
