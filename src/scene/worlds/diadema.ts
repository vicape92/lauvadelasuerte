import { mat, medal, spring, star, tiara } from "../art";
import { burst } from "../fx";
import { at, drifters, motes, plane } from "../stage";
import { box, replay } from "../svg";
import { dot, extrude, put, scatter } from "./flat";
import type { World } from "./types";

const GLITTER = ["#fff9d6", "#ffd466", "#ff9ee3", "#ffffff"];
const LETTERS = Array.from("FELIZ 2027").flatMap((letter, i) => {
  const angle = (i - 4.5) * 0.172;
  return letter === " "
    ? []
    : [{ letter, i, x: Math.sin(angle) * 142, y: 4 - Math.cos(angle) * 143, deg: (angle * 180) / Math.PI }];
});
const bigStar = () => star(25, 5);

export const diadema: World = {
  create(ctx) {
    const { anchor, fx, rand } = ctx;
    ctx.haze.append(motes(rand, 46, GLITTER, [0.8, 2.6], "twinkle", -200, 4.8));
    drifters(ctx, {
      count: ctx.count(28, 12),
      art: () => star(22, 4).draw(true),
      view: 48,
      size: [9, 21],
      seconds: [18, 32],
      turn: 1000,
    });
    const band = ctx.solid(tiara());
    band.classList.add("hit");
    const crown = box("crown-sway", {}, at(0, 0, -6, band));
    const letters = LETTERS.map(({ letter, i, x, y, deg }) => {
      const node = box("letter", { i }, box("letter-idle", { i }, plane(medal(letter), 30, 60, 0, "hit")));
      crown.append(at(x, y, 4, box("fixed", { deg: deg + "deg" }, node)));
      return node;
    });
    const stars = [-1, 1].map((side) => {
      const head = box("star-head", {}, box("star-spin", { time: side > 0 ? "2.9s" : "3.4s" }, ctx.solid(bigStar())));
      head.classList.add("hit");
      const node = box("spring", { side }, plane(spring(), 24, 80), head);
      crown.append(at(side * 110, -52, -8, box("fixed", { deg: side * 24 + "deg" }, node)));
      return node;
    });
    const jump = box("jump", {}, crown);
    anchor.append(jump);

    const boing = (x: number, count: number, reach: number) => {
      replay(jump, "is-jump", 1300);
      letters.forEach((l) => replay(l, "is-wave", 1500));
      stars.forEach((s) => replay(s, "is-boing", 1900));
      burst(fx, x * 0.4, -115, {
        count: ctx.count(count, 16),
        speed: [30, reach],
        gravity: 170,
        life: [900, 1900],
        size: [7, 17],
        art: (i) => star(46, 4, GLITTER[i % 4], "").draw(true),
      });
    };
    return {
      interact: (x) => boing(Math.max(-250, Math.min(250, x)), 36, 190),
      celebrate: () => boing(0, 72, 340),
    };
  },
  card: (rand) => [
    ...scatter(rand, 50, (i) => dot(GLITTER[i % 4]), [0.7, 2.2]),
    ...scatter(rand, 18, () => extrude(star(10, 4, mat("gold"))), [0.5, 1]),
    ...[-1, 1].map((side) => put(spring(), side * 110, -52, 1, side * 24)),
    extrude(tiara()),
    ...LETTERS.map((l) => put(medal(l.letter), l.x, l.y, 1, l.deg)),
    ...[-1, 1].map((side) => put(extrude(bigStar()), side * 129, -93, 1, side * 24)),
  ],
};
