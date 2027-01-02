import { balloon, helix, HELIX_PITCH } from "../art";
import { burst } from "../fx";
import { at, drifters, plane } from "../stage";
import { box, replay, svg } from "../svg";
import { put, scatter } from "./flat";
import type { World } from "./types";

const PAPER = ["#ff578a", "#36c9bf", "#ffba36", "#8850ed", "#ff7db8"];
const STREAMERS = [
  { color: "#ee3a78", shade: "#93133f", x: -152, z: -25, r: 24, h: 235, dir: 1 },
  { color: "#7a51f0", shade: "#3a1b96", x: 152, z: -25, r: 24, h: 235, dir: -1 },
  { color: "#3fd3c8", shade: "#137a72", x: -205, z: -85, r: 19, h: 210, dir: -1 },
  { color: "#ffc247", shade: "#a86c0c", x: 205, z: -85, r: 19, h: 210, dir: 1 },
] as const;
const BALLOONS = [
  { x: -232, y: -128, z: -145, r: 36, color: "pink" },
  { x: 236, y: -116, z: -135, r: 32, color: "teal" },
  { x: -222, y: 104, z: -125, r: 27, color: "amber" },
  { x: 226, y: 98, z: -150, r: 33, color: "violet" },
];

/** Papel metalizado: el brillo diagonal destella al voltear la pieza. */
const confetti = (i: number) => {
  const wide = i % 3 === 0;
  const box = wide
    ? { x: -12, y: -12, width: 24, height: 24, rx: 12 }
    : { x: -9, y: -21, width: 18, height: 42, rx: 2 };
  return svg(
    "g",
    {},
    svg("rect", { ...box, fill: PAPER[i % PAPER.length] }),
    svg("rect", { ...box, fill: "url(#bevel)", "fill-opacity": 0.7 }),
  );
};

export const cotillon: World = {
  create(ctx) {
    const { anchor, fx } = ctx;
    drifters(ctx, {
      count: ctx.count(66, 30),
      art: confetti,
      view: 50,
      size: [11, 22],
      seconds: [8, 17],
      turn: 1500,
    });
    const balloons = BALLOONS.map((b, i) => {
      const node = box("bounce", {}, plane(balloon(b.color, b.r), b.r * 2.6, b.r * 6.4, 0, "hit"));
      anchor.append(at(b.x, b.y, b.z, box("bob", { time: 6 + i * 0.9 + "s" }, node)));
      return node;
    });
    const streamers = STREAMERS.map((s, i) => {
      const turns = Math.ceil(s.h / HELIX_PITCH) + 2;
      const coil = plane(
        svg("g", { transform: `translate(0 ${-s.h / 2 - HELIX_PITCH})` }, helix(s.color, s.shade, s.r, turns, s.dir)),
        s.r * 2 + 14,
        s.h,
        0,
        "coil",
      );
      coil.style.setProperty("--pitch", String(HELIX_PITCH));
      coil.style.setProperty("--time", 3.6 + i * 0.5 + "s");
      const stretch = box("stretch", {}, box("sleeve hit", { w: s.r * 2 + 14, h: s.h }, coil));
      anchor.append(at(s.x, 0, s.z, box("sway", { time: 4.8 + i * 0.7 + "s" }, stretch)));
      return stretch;
    });
    const cannon = (x: number, y: number, count: number, reach: number) => {
      burst(fx, x, y, {
        count: ctx.count(count, 18),
        speed: [50, reach],
        gravity: 190,
        life: [1300, 2500],
        size: [14, 27],
        art: confetti,
      });
      streamers.forEach((s) => replay(s, "is-stretch", 1300));
      balloons.forEach((b) => replay(b, "is-bounce", 1200));
    };
    return {
      interact: (x, y) => cannon(x, y, 46, 260),
      celebrate() {
        cannon(-80, -20, 46, 400);
        cannon(80, -20, 46, 400);
      },
    };
  },
  card: (rand) => [
    ...BALLOONS.map((b) => put(balloon(b.color, b.r), b.x * 0.84, b.y * 1.1, 0.95)),
    ...STREAMERS.slice(0, 2).map((s) =>
      put(helix(s.color, s.shade, s.r, 5, s.dir), s.x * 1.04, -s.h / 2),
    ),
    ...scatter(rand, 90, confetti, [0.14, 0.3]),
  ],
};
