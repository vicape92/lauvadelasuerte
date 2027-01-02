import { crystal, snowflake } from "../art";
import { burst, shockwave } from "../fx";
import { drifters, motes, octahedron } from "../stage";
import { box, replay, TAU } from "../svg";
import { dot, put, scatter } from "./flat";
import type { World } from "./types";

const ICE = ["#f4feff", "#a8ecfb", "#5cbbd6", "#cff7ff"];
const SNOW = ["#ffffff", "#dff8ff", "#bfeeff"];

export const nieve: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 46, SNOW, [0.8, 2], "fall", -340, 34),
      motes(rand, 32, SNOW, [1.3, 3.2], "fall", -120, 23),
      motes(rand, 16, SNOW, [2, 5], "fall", 60, 15),
    );
    drifters(ctx, {
      count: ctx.count(34, 16),
      art: snowflake,
      view: 44,
      size: [16, 42],
      seconds: [13, 27],
      turn: 420,
    });
    const spinners: HTMLElement[] = [];
    const total = ctx.count(8, 5);
    for (let i = 0; i < total; i++) {
      const kick = box("kick", {}, box("tumble", { time: 9 + rand() * 6 + "s" }, octahedron(ICE, 0.85 + (i % 3) * 0.24)));
      spinners.push(kick);
      anchor.append(
        ctx.orbit({ r: 160 + (i % 2) * 48, angle: (i / total) * TAU + 0.35, seconds: 52, dir: 1, z: -55 + (i % 3) * 28 }, kick),
      );
    }
    const swirl = (x: number, y: number, count: number, reach: number) => {
      // Agitar la bola: la nevada sube en remolino y vuelve a posarse.
      replay(field, "is-gust", 2600);
      spinners.forEach((s) => replay(s, "is-spin", 1500));
      shockwave(fx, x, y, "#bef8ff", reach);
      burst(fx, x, y, {
        count: ctx.count(count, 14),
        speed: [40, reach],
        gravity: 60,
        life: [1300, 2600],
        size: [12, 32],
        art: () => put(snowflake(), 0, 0, 2.3),
      });
    };
    return {
      interact: (x, y) => swirl(x, y, 30, 200),
      celebrate: () => swirl(0, 0, 60, 380),
    };
  },
  card: (rand) => [
    ...scatter(rand, 90, (i) => dot(SNOW[i % 3]), [0.6, 2.2]),
    ...scatter(rand, 30, snowflake, [0.35, 1]),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * TAU + 0.35;
      return put(crystal(ICE), Math.cos(a) * 178, Math.sin(a) * 150, 0.9 + (i % 3) * 0.24, rand() * 50 - 25);
    }),
  ],
};
