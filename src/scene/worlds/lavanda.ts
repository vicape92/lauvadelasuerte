import { crystal, mat, ring, star } from "../art";
import { burst } from "../fx";
import { motes, octahedron, plane } from "../stage";
import { box, replay, TAU } from "../svg";
import { extrude, put, scatter, dot } from "./flat";
import type { World } from "./types";

const LILAC = ["#f6eeff", "#c9a9ff", "#9c72ea", "#dcc6ff"];
const ROSE = ["#fff3fb", "#ffc2e6", "#dd8cc4", "#ffdcf1"];
const DUST = ["#ffffff", "#f0e2ff", "#ffe2f3"];
const pearl = () => star(19, 4, mat("pearl"), "#a98ad6");

export const lavanda: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 46, DUST, [1, 3], "drift", -320, 19),
    );
    ctx.haze.append(motes(rand, 30, DUST, [1.4, 4.4], "twinkle", -60, 5));
    const halo = box("pulse", {}, plane(ring(156, 1.5, "#ffffff", 0.75), 320, 320, -55, "tilt-ring"));
    anchor.append(halo);
    const spinners: HTMLElement[] = [];
    const total = ctx.count(13, 8);
    for (let i = 0; i < total; i++) {
      const isStar = i % 3 === 0;
      const shape =
        isStar
          ? ctx.solid(pearl(), 0.9 + rand() * 0.6)
          : octahedron(i % 2 ? ROSE : LILAC, 0.75 + rand() * 0.6);
      const kick = box("kick", {}, box(isStar ? "rock" : "tumble", { time: 9 + rand() * 7 + "s" }, shape));
      spinners.push(kick);
      anchor.append(
        ctx.orbit(
          { r: 150 + rand() * 90, angle: (i / total) * TAU, seconds: 46, dir: i % 2 ? 1 : -1, z: -90 + rand() * 110 },
          kick,
        ),
      );
    }
    const sparkle = (x: number, y: number, count: number, reach: number) => {
      burst(fx, x, y, {
        count: ctx.count(count, 12),
        speed: [30, reach],
        gravity: 0,
        life: [800, 1450],
        size: [9, 24],
        art: (i) => put(star(46, 4, DUST[i % 3], "#fff").draw(true), 0, 0),
      });
      replay(halo, "is-pulse", 900);
      spinners.forEach((s) => replay(s, "is-spin", 1500));
    };
    return {
      interact: (x, y) => sparkle(x, y, 26, 150),
      celebrate: () => sparkle(0, 0, 54, 320),
    };
  },
  card: (rand) => [
    ring(156, 1.5, "#ffffff", 0.75),
    ...scatter(rand, 60, (i) => dot(DUST[i % 3]), [0.8, 2.6]),
    ...Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * TAU + 0.2;
      const r = 150 + rand() * 50;
      return put(
        i % 3 ? crystal(i % 2 ? ROSE : LILAC) : extrude(pearl()),
        Math.cos(a) * r,
        Math.sin(a) * r * 0.9,
        0.8 + rand() * 0.6,
        rand() * 50 - 25,
      );
    }),
  ],
};
