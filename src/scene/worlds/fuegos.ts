import { firework } from "../art";
import { motes, plane } from "../stage";
import { box, reducedMotion, svg, vars } from "../svg";
import { dot, put, scatter } from "./flat";
import type { World } from "./types";

const COLORS = ["#ff8fb8", "#7be8ff", "#ffdc7a", "#d5a2ff", "#7bffbe", "#ffaa6b"];
const STARS = ["#eef2ff", "#ffffff", "#cfdcff"];
const SPOTS = [
  [-165, -88], [170, -62], [-148, 84], [158, 92], [12, -152], [-225, 6],
] as const;

const rocket = () =>
  svg(
    "g",
    {},
    svg("path", { d: "M0-26L2.6-16L0 30L-2.6-16Z", fill: "currentColor", "fill-opacity": 0.7 }),
    svg("circle", { cy: -18, r: 4, fill: "url(#glint)" }),
    svg("circle", { cy: -18, r: 1.8, fill: "#ffffff" }),
  );

/** Cohete + explosión; el volumen ya viene proyectado en el dibujo. */
function shell(x: number, y: number, size: number, color: string, seed: number, cls: string) {
  return box(
    "shell " + cls,
    { x, y, color },
    box("rocket", {}, plane(rocket(), 20, 70)),
    box("boom", {}, vars(plane(firework(seed), 220, 220), { w: size * 2.2, h: size * 2.2 })),
    box("boom late", {}, vars(plane(firework(seed + 9, 24), 220, 220), { w: size * 1.2, h: size * 1.2 })),
  );
}

export const fuegos: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 70, STARS, [0.5, 1.5], "drift", -420, 40),
    );
    ctx.haze.append(motes(rand, 40, STARS, [0.8, 2.3], "twinkle", -200, 4.2));
    const slots = ctx.count(5, 3);
    for (let i = 0; i < slots; i++) {
      const [x, y] = SPOTS[i];
      const seconds = 4.6 + i * 0.55;
      const node = shell(x, y, 74 + rand() * 26, COLORS[i], i + 1, "loop");
      vars(node, { time: seconds + "s", delay: (-seconds * ((i * 0.37 + 0.3) % 1)).toFixed(2) + "s" });
      // Cada ciclo estalla en otro punto y con otro color.
      node.querySelector(".rocket")!.addEventListener("animationiteration", () => {
        const side = i % 2 ? 1 : -1;
        vars(node, {
          x: Math.round(side * (120 + Math.random() * 175)),
          y: Math.round(-170 + Math.random() * 265),
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      });
      anchor.append(node);
    }
    let shots = 0;
    const launch = (x: number, y: number, size: number, delay = 0) => {
      if (reducedMotion() || fx.childElementCount > 14) return;
      const node = shell(x, y, size, COLORS[shots++ % COLORS.length], shots + 20, "once");
      vars(node, { delay: delay + "ms" });
      fx.append(node);
      window.setTimeout(() => node.remove(), 2700 + delay);
    };
    return {
      interact: (x, y) => launch(x, y, 115),
      celebrate() {
        [[-160, -95], [165, -85], [0, -135], [-140, 50], [145, 45]].forEach(([x, y], i) =>
          launch(x, y, 130, i * 130),
        );
      },
    };
  },
  card(rand) {
    return [
      ...scatter(rand, 90, (i) => dot(STARS[i % 3]), [0.4, 1.4]),
      ...[[-152, -92, 0.8], [150, -62, 0.9], [-145, 78, 0.66], [146, 92, 0.62], [20, -172, 0.55]].map(
        ([x, y, s], i) => {
          const node = put(firework(i + 1), x, y, s);
          node.setAttribute("color", COLORS[i]);
          return node;
        },
      ),
    ];
  },
};
