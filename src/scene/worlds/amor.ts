import { heart, mat, ring, star, type Motif } from "../art";
import { burst, shockwave } from "../fx";
import { drifters, motes, plane } from "../stage";
import { box, replay, TAU } from "../svg";
import { dot, extrude, put, scatter } from "./flat";
import type { World } from "./types";

const HEARTS: readonly (() => Motif)[] = [
  () => heart(mat("ruby"), "#7d0726"),
  () => heart(mat("rose"), "#b8446c"),
  () => heart(mat("rosegold"), "#a85f52"),
  () => star(17, 4, mat("rosegold"), "#a85f52"),
];
const DUST = ["#ffffff", "#ffeef4", "#ffe5c8"];
const mini = (i: number) => HEARTS[[0, 1, 2, 1, 0][i % 5]]().draw(true);

export const amor: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 40, DUST, [1, 3], "drift", -300, 21),
    );
    ctx.haze.append(motes(rand, 24, DUST, [1.4, 4.2], "twinkle", 0, 5));
    drifters(ctx, {
      count: ctx.count(30, 14),
      art: mini,
      view: 52,
      size: [13, 32],
      seconds: [13, 25],
      turn: 420,
      rise: true,
      axis: [0.12, 1, 0.06],
    });
    const halo = box("pulse", {}, box("beat", {}, plane(ring(152, 1.7, "#fff1ec", 0.85), 320, 320, -58, "tilt-ring")));
    anchor.append(halo);
    const spinners: HTMLElement[] = [];
    const total = ctx.count(11, 7);
    for (let i = 0; i < total; i++) {
      const solid = ctx.solid(HEARTS[i % 4](), 0.95 + rand() * 0.6);
      solid.classList.add("hit");
      const kick = box("kick", {}, box("beat", {}, box("rock", { time: 6 + rand() * 4 + "s" }, solid)));
      spinners.push(kick);
      anchor.append(
        ctx.orbit(
          { r: 152 + (i % 3) * 34, angle: (i / total) * TAU, seconds: 50, dir: i % 2 ? 1 : -1, z: -80 + rand() * 90 },
          kick,
        ),
      );
    }
    const love = (x: number, y: number, count: number, reach: number) => {
      burst(fx, x, y, {
        count: ctx.count(count, 12),
        speed: [30, reach],
        gravity: -70,
        life: [1100, 1900],
        size: [13, 32],
        art: (i) => put(mini(i), 0, 0, 2),
      });
      shockwave(fx, x, y, "#ff5c8a", reach * 0.95);
      replay(halo, "is-pulse", 900);
    };
    return {
      interact(x, y, hit) {
        love(x, y, 24, 150);
        const target = spinners.find((s) => hit && s.contains(hit));
        (target ? [target] : spinners).forEach((s) => replay(s, "is-spin", 1500));
      },
      celebrate() {
        love(0, 0, 54, 330);
        spinners.forEach((s) => replay(s, "is-spin", 1500));
      },
    };
  },
  card: (rand) => [
    ring(152, 1.7, "#fff1ec", 0.85),
    ...scatter(rand, 50, (i) => dot(DUST[i % 3]), [0.8, 2.6]),
    ...scatter(rand, 20, mini, [0.25, 0.55]),
    ...Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * TAU + 0.3;
      const r = 158 + (i % 3) * 16;
      return put(extrude(HEARTS[i % 4]()), Math.cos(a) * r, Math.sin(a) * r * 0.74, 0.95 + rand() * 0.5, rand() * 44 - 22);
    }),
  ],
};
