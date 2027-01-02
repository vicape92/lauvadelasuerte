import { svg } from "./svg";
import { THEMES } from "./themes";

type Stop = readonly [offset: number, color: string, opacity?: number];

const stops = (list: readonly Stop[]) =>
  list.map(([offset, color, opacity = 1]) =>
    svg("stop", { offset, "stop-color": color, "stop-opacity": opacity }),
  );

export const linear = (id: string, axis: readonly number[], list: readonly Stop[]) =>
  svg(
    "linearGradient",
    { id, x1: axis[0], y1: axis[1], x2: axis[2], y2: axis[3] },
    ...stops(list),
  );

export const radial = (
  id: string,
  [cx, cy, r, fx = cx, fy = cy]: readonly number[],
  list: readonly Stop[],
) => svg("radialGradient", { id, cx, cy, r, fx, fy }, ...stops(list));

const spread = (colors: string): Stop[] =>
  colors.split(" ").map((c, i, all) => [i / (all.length - 1), c]);

/** Materiales pulidos: reflejo claro arriba-izquierda y rebote en el borde opuesto. */
const MATERIALS: Record<string, string> = {
  gold: "#fff6c4 #ffd76f #c98a22 #ffe9a0 #b87517 #ffd877",
  brass: "#f6d083 #c98b2c #8a5713 #d9a445 #7b4a0e",
  ruby: "#ff8ba3 #f0254f #d00f3c #a30830 #e83a5d",
  rose: "#ffe0ea #ffa4c0 #f77ba2 #e2628c #ffb3ca",
  rosegold: "#fff3ec #ffcfbd #e79f8b #ffdccd #c97c6c",
  pearl: "#ffffff #f3eaff #cdb5f4 #ffffff #b79ce8",
  ice: "#ffffff #d3faff #86d4ea #eaffff #5fb3cf",
  plum: "#7b3a80 #4a1650 #2b0931",
  cava: "#b9761d #ffd586 #fff2ab #f4bc4c #b9761d",
};

const BALLOONS: Record<string, string> = {
  pink: "#ff578a",
  teal: "#2fbfb4",
  amber: "#ffb52e",
  violet: "#8450ec",
};

export function createDefs(): SVGElement {
  const defs = svg("defs");
  for (const name in MATERIALS) {
    defs.append(
      linear("m-" + name, name === "cava" ? [0, 0, 1, 0] : [0.1, 0, 0.9, 1], spread(MATERIALS[name])),
    );
  }
  for (const name in BALLOONS) {
    const color = BALLOONS[name];
    defs.append(
      radial("b-" + name, [0.42, 0.36, 0.68, 0.33, 0.24], [
        [0, "#ffffff"],
        [0.13, "#ffffff", 0.9],
        [0.3, color, 0.82],
        [0.72, color],
        [1, "#471a5c", 0.85],
      ]),
    );
  }
  defs.append(
    // Bisel: luz en la arista superior y sombra en la inferior.
    linear("bevel", [0, 0, 0.8, 1], [
      [0, "#ffffff", 0.95],
      [0.45, "#ffffff", 0.12],
      [0.6, "#3a0c1c", 0.06],
      [1, "#3a0c1c", 0.42],
    ]),
    linear("sheen", [0, 0, 0, 1], [
      [0, "#ffffff", 0.78],
      [1, "#ffffff", 0],
    ]),
    linear("glass", [0, 0, 1, 0], [
      [0, "#b58043", 0.5],
      [0.14, "#ffffff", 0.92],
      [0.32, "#fff9ea", 0.34],
      [0.7, "#f8eaca", 0.26],
      [0.88, "#ffffff", 0.86],
      [1, "#94632f", 0.42],
    ]),
    radial("glint", [0.5, 0.5, 0.5], [
      [0, "#ffffff"],
      [0.22, "#ffffff", 0.72],
      [1, "#ffffff", 0],
    ]),
  );
  THEMES.forEach((theme, id) => {
    defs.append(
      linear("sky-" + id, [0, 0, 0.45, 1], [
        [0, theme.sky[0]],
        [0.5, theme.sky[1]],
        [1, theme.sky[2]],
      ]),
      radial("halo-" + id, [0.5, 0.5, 0.5], [
        [0, theme.halo, 0.96],
        [0.35, theme.halo, 0.62],
        [0.7, theme.halo, 0.16],
        [1, theme.halo, 0],
      ]),
      radial("accent-" + id, [0.5, 0.5, 0.5], [
        [0, theme.accent, 0.62],
        [0.5, theme.accent, 0.24],
        [1, theme.accent, 0],
      ]),
      linear("ribbon-" + id, [0, 0, 0, 1], [
        [0, theme.accent, 0],
        [0.62, theme.accent, 0.5],
        [1, theme.accent, 0],
      ]),
    );
  });
  return defs;
}

/** Gradientes compartidos por todos los <svg> de la página. */
export function installDefs() {
  if (document.getElementById("scene-defs")) return;
  document.body.prepend(
    svg(
      "svg",
      { id: "scene-defs", width: 0, height: 0, "aria-hidden": "true" },
      createDefs(),
    ),
  );
}
