import { fluteGlass, fluteLiquid, mat, star } from "../art";
import { burst } from "../fx";
import { drifters, motes, plane } from "../stage";
import { box, mulberry32, replay, svg, vars } from "../svg";
import { dot, extrude, put, scatter } from "./flat";
import type { World } from "./types";

const PEARLS = ["#ffffff", "#fff3cf", "#ffe2a1"];
const foil = (size = 20) => star(size, 4, mat("gold"), "#b67a1e");

function bubbles(seed: number, live: boolean): SVGElement {
  const rand = mulberry32(seed);
  const node = svg("g", { fill: "#ffffff" });
  for (let i = 0; i < 16; i++) {
    const y = -12 - rand() * 56;
    const reach = 5 + Math.min(18, (-y - 8) * 0.7);
    node.append(
      vars(
        svg("circle", {
          class: live ? "fizz" : "",
          cx: ((rand() - 0.5) * 2 * reach).toFixed(1),
          cy: y.toFixed(1),
          r: (0.8 + rand() * 1.5).toFixed(2),
          "fill-opacity": 0.88,
        }),
        { rise: (-70 - y).toFixed(1) + "px", sink: (-10 - y).toFixed(1) + "px", time: 1.4 + rand() * 1.9 + "s", delay: -rand() * 3 + "s" },
      ),
    );
  }
  return node;
}

export const brindis: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 30, PEARLS, [1.5, 4], "rise", -240, 30),
      motes(rand, 18, PEARLS, [2, 5.5], "rise", 20, 21),
    );
    drifters(ctx, {
      count: ctx.count(24, 10),
      art: () => foil(22).draw(true),
      view: 48,
      size: [9, 21],
      seconds: [17, 30],
      turn: 900,
    });
    const flutes = [-1, 1].map((side) => {
      const slosh = box("slosh", {}, plane(svg("g", {}, fluteLiquid(), bubbles(41 + side, true)), 80, 240));
      const glass = box("toast", {}, slosh, plane(fluteGlass(), 80, 240, 4, "hit"));
      anchor.append(
        box("flute", { side, lift: side * 8 }, box("bob", { time: 5.4 + side * 0.5 + "s" }, glass)),
      );
      return glass;
    });
    const timers = new Set<number>();
    const toast = (count: number, reach: number) => {
      flutes.forEach((f) => replay(f, "is-toast", 1300));
      // Las chispas saltan justo cuando los bordes se tocan.
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        burst(fx, 0, -92, {
          count: ctx.count(count, 14),
          speed: [30, reach],
          gravity: 90,
          life: [800, 1500],
          size: [7, 19],
          art: (i) => star(46, 4, ["#fffbe0", "#ffd768", "#ffba3a", "#ffffff"][i % 4], "").draw(true),
        });
      }, 290);
      timers.add(timer);
    };
    return {
      interact: () => toast(40, 190),
      celebrate: () => toast(70, 330),
      dispose: () => timers.forEach(clearTimeout),
    };
  },
  card: (rand) => [
    ...scatter(rand, 46, (i) => dot(PEARLS[i % 3]), [0.9, 3]),
    ...scatter(rand, 22, () => extrude(foil(10)), [0.5, 1.1]),
    ...[-1, 1].map((side) =>
      put(svg("g", {}, fluteLiquid(), bubbles(41 + side, false), fluteGlass()), side * 163, 12 + side * 8, 0.95, side * 15),
    ),
  ],
};
