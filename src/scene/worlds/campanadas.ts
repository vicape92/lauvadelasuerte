import { bezel, dial, gear, glyph, hand, HOURS } from "../art";
import { shockwave } from "../fx";
import { at, motes, plane } from "../stage";
import { box, replay, TAU, vars } from "../svg";
import { dot, extrude, put, scatter } from "./flat";
import type { World } from "./types";

const EMBERS = ["#ffe194", "#ffd06a", "#fff4cf"];
const GEARS = [
  { teeth: 18, hub: 16, outer: 62, x: -118, y: -92, z: -115, dir: 1, seconds: 22 },
  { teeth: 14, hub: 12, outer: 48, x: 124, y: 82, z: -105, dir: -1, seconds: 17 },
  { teeth: 22, hub: 22, outer: 78, x: 148, y: -76, z: -155, dir: 1, seconds: 31 },
  { teeth: 12, hub: 10, outer: 40, x: -136, y: 98, z: -125, dir: -1, seconds: 15 },
] as const;
const hourAt = (i: number, r = 112) =>
  [Math.sin((i / 12) * TAU) * r, -Math.cos((i / 12) * TAU) * r] as const;

export const campanadas: World = {
  create(ctx) {
    const { anchor, field, fx, rand } = ctx;
    field.append(
      motes(rand, 44, EMBERS, [0.8, 2.4], "drift", -300, 23),
    );
    ctx.haze.append(motes(rand, 26, EMBERS, [1, 3.4], "twinkle", 10, 4.4));
    const clock = box("swing");
    const strike = box("strike", {}, clock);
    for (const s of GEARS) {
      const solid = ctx.solid(gear(s.teeth, s.hub, s.outer));
      solid.classList.add("hit");
      clock.append(
        at(s.x, s.y, s.z,
          box("wind", { dir: s.dir },
            box("turn", { time: s.seconds + "s", flow: s.dir > 0 ? "normal" : "reverse" }, solid))),
      );
    }
    const face = ctx.solid(bezel());
    face.classList.add("hit");
    clock.append(at(0, 0, -20, face), plane(dial(), 290, 290, -26));
    const numerals = HOURS.map((text, i) => {
      const [x, y] = hourAt(i);
      const node = box("numeral", {}, plane(glyph(text, 14.5), 50, 30));
      clock.append(at(x, y, -12, node));
      return node;
    });
    clock.append(
      box("hand", { step: -2, z: -38 }, plane(hand(70, 4.6), 200, 200)),
      box("hand", { step: 9, from: "-5deg", z: -34 }, plane(hand(101, 3.2), 230, 230)),
      box("hand", { step: 140, z: -30 }, box("turn", { time: "9.7s", flow: "normal" }, plane(hand(114, 1.4), 250, 250))),
    );
    anchor.append(strike);

    let chimes = 0;
    const chime = () => {
      chimes++;
      vars(ctx.root, { chimes });
      replay(strike, "is-strike", 1000);
      replay(numerals[chimes % 12], "is-lit", 1400);
      shockwave(fx, 0, 0, "#ffe49e", 290);
    };
    return {
      interact: chime,
      celebrate() {
        chime();
        shockwave(fx, 0, 0, "#ffe49e", 340, 180);
        shockwave(fx, 0, 0, "#ffd06a", 400, 360);
      },
    };
  },
  card: (rand) => [
    ...scatter(rand, 60, (i) => dot(EMBERS[i % 3]), [0.7, 2.4]),
    ...GEARS.map((s) => put(extrude(gear(s.teeth, s.hub, s.outer)), s.x * 0.95, s.y * 0.95, 0.88, 7)),
    extrude(bezel()),
    dial(),
    put(hand(70, 4.6), 0, 0, 1, -2),
    put(hand(101, 3.2), 0, 0, 1, -5),
    put(hand(114, 1.4), 0, 0, 1, 26),
    ...HOURS.map((text, i) => put(glyph(text, 14.5), ...hourAt(i))),
  ],
};
