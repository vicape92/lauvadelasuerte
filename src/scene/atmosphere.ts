import { svg, vars } from "./svg";
import type { Ambience } from "./themes";

const blob = (id: number, name: string, w: string, x: number, y: number, seconds: number) =>
  vars(
    svg(
      "svg",
      { class: "blob", viewBox: "0 0 100 100", preserveAspectRatio: "none" },
      svg("ellipse", { cx: 50, cy: 50, rx: 50, ry: 50, fill: `url(#${name}-${id})` }),
    ),
    { w, x, y, time: seconds + "s" },
  );

const RIBBONS: Record<Ambience, readonly string[]> = {
  glow: [],
  silk: [
    "M0 42C22 18 40 62 62 34S90 16 100 30V46C88 34 78 40 62 52S22 40 0 62Z",
    "M0 74C26 52 46 92 70 66S92 54 100 60V74C90 70 82 74 70 84S26 74 0 92Z",
  ],
  aurora: [
    "M0 10C12 34 26-8 44 20S78 2 100 30V72C84 44 70 58 52 56S18 88 0 52Z",
    "M0 34C18 0 34 46 56 20S86 36 100 4V44C90 72 74 46 58 70S22 44 0 84Z",
  ],
};
const ribbonShape = (id: number, d: string) =>
  svg("path", { d, fill: `url(#ribbon-${id})` });

/** Cielo a pantalla completa: degradado, halo tras la uva y luces que derivan. */
export function atmosphere(id: number, ambience: Ambience): SVGElement[] {
  const stretched = { viewBox: "0 0 100 100", preserveAspectRatio: "none" };
  return [
    svg("svg", { class: "sky", ...stretched }, svg("rect", { width: 100, height: 100, fill: `url(#sky-${id})` })),
    ...RIBBONS[ambience].map((d, i) =>
      vars(svg("svg", { class: "ribbon", ...stretched }, ribbonShape(id, d)), {
        time: 15 + i * 6 + "s",
      }),
    ),
    blob(id, "accent", "88vmax", -34, 52, 21),
    blob(id, "accent", "74vmax", 62, -38, 27),
    svg("svg", { class: "halo", viewBox: "0 0 100 100" }, svg("circle", { cx: 50, cy: 50, r: 50, fill: `url(#halo-${id})` })),
  ];
}

/** El mismo cielo en coordenadas de tarjeta (w×h) con el halo en (cx, cy). */
export function flatSky(
  id: number,
  ambience: Ambience,
  w: number,
  h: number,
  cx: number,
  cy: number,
): SVGElement[] {
  return [
    svg("rect", { width: w, height: h, fill: `url(#sky-${id})` }),
    ...RIBBONS[ambience].map((d) =>
      svg("g", { transform: `scale(${w / 100} ${(h * 0.55) / 100})` }, ribbonShape(id, d)),
    ),
    svg("circle", { cx: 0, cy: h, r: w * 0.9, fill: `url(#accent-${id})` }),
    svg("circle", { cx: w, cy: 0, r: w * 0.75, fill: `url(#accent-${id})` }),
    svg("circle", { cx, cy, r: w * 0.78, fill: `url(#halo-${id})` }),
  ];
}
