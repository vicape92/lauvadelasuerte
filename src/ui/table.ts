type Paint = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
// The same composition scales to the grape's bounding box on screen and on the card.
export function table(
  c: Paint,
  theme: number,
  w: number,
  h: number,
  x: number,
  y: number,
  d: number,
  card = false,
) {
  const dark = theme === 2;
  c.save();
  const bg = c.createLinearGradient(0, 0, w * 0.45, h);
  const tones = dark
    ? ["#12102a", "#252553", "#100e22"]
    : ["#f5dfc5", "#fff8ec", "#ecd6bd"];
  tones.forEach((v, i) => bg.addColorStop(i / 2, v));
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.translate(x, y - (dark ? d * 0.025 : 0));
  c.scale(d / 300, d / 300);
  const gold = c.createLinearGradient(-160, -145, 157, 148);
  ["#ac6214", "#f4be56", "#fff3b7", "#c38423", "#ffdd81", "#a46718"].forEach(
    (v, i) => gold.addColorStop(i / 5, v),
  );
  function disc(
    x: number,
    y: number,
    r: number,
    fill: string | CanvasGradient,
  ) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fillStyle = fill;
    c.fill();
  }
  const halo = c.createRadialGradient(0, 0, 20, 0, 0, 220);
  halo.addColorStop(0, dark ? "#856bdc8c" : "#fffefa");
  halo.addColorStop(1, "#ffffff00");
  disc(0, 0, 220, halo);
  let seed = 762;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 100; i++) {
    const a = random() * tau,
      r = 142 + random() * 260;
    const px = Math.cos(a) * r,
      py = Math.sin(a) * r;
    if ((Math.abs(py) > 128 && Math.abs(px) < 156) || (card && py > 132))
      continue;
    c.save();
    c.translate(px, py);
    c.rotate(a * 3);
    c.globalAlpha = 0.48 + random() * 0.52;
    const s = 1 + random() * 3.6;
    if (i % 4 === 0) {
      c.fillStyle = gold;
      c.fillRect(-s, -s * 0.4, 2 * s, 0.85 * s);
    } else if (i % 3 === 0) {
      c.fillStyle = dark ? "#ffe9a8" : "#c88422";
      c.scale(s * 0.6, s * 0.6);
      c.fill(
        new Path2D("M0 -4 Q.3 -.3 3 0 Q.3 .3 0 4 Q-.3 .3 -3 0 Q-.3 -.3 0 -4"),
      );
    } else {
      c.scale(1, 0.7);
      disc(0, 0, s, gold);
    }
    c.restore();
  }
  if (dark) {
    c.strokeStyle = gold;
    for (const radius of [131, 135]) {
      c.beginPath();
      c.arc(0, 0, radius, 0, tau);
      c.lineWidth = radius === 135 ? 1.8 : 0.6;
      c.stroke();
    }
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "600 11px sans-serif";
    const hours = [
      "XII",
      "I",
      "II",
      "III",
      "IV",
      "V",
      "VI",
      "VII",
      "VIII",
      "IX",
      "X",
      "XI",
    ];
    for (let i = 0; i < 60; i++) {
      const a = (tau * i) / 60;
      c.save();
      c.rotate(a);
      c.fillStyle = gold;
      c.fillRect(-0.55, -128, 1.1, i % 5 ? 3 : 7);
      c.restore();
      if (i % 5 === 0) {
        c.fillStyle = "#ffe1a0";
        c.fillText(hours[i / 5], Math.sin(a) * 113, -Math.cos(a) * 113);
      }
    }
  } else {
    // Cava flutes, drawn from the rim down to the stem.
    const offset = Math.min(170, (w / d) * 150 - 17);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * offset, side * 18);
      c.rotate(side * -0.32);
      c.scale(0.95, 0.95);
      const glass = c.createLinearGradient(-26, 0, 26, 0);
      const wine = c.createLinearGradient(-24, 0, 24, 0);
      [
        "#b5804388",
        "#ffffff",
        "#fff9ea77",
        "#f8eaca55",
        "#fff",
        "#94632f66",
      ].forEach((v, i) => glass.addColorStop(i / 5, v));
      ["#a86014", "#ffd586", "#fff2ab", "#f4bc4c", "#c17b16"].forEach((v, i) =>
        wine.addColorStop(i / 4, v),
      );
      c.shadowColor = "#774e2938";
      c.shadowBlur = 10;
      c.shadowOffsetY = 5;
      const glassPath = new Path2D(
        "M-21 -94 C-25 -45 -35 5 -6 21 Q-2 23 -2 31 L-2 88 Q-2 95 -24 98 Q-29 102 0 102 Q29 102 24 98 Q2 95 2 88 L2 31 Q2 23 6 21 C35 5 25 -45 21 -94Z",
      );
      c.fillStyle = glass;
      c.fill(glassPath);
      c.shadowColor = "transparent";
      c.strokeStyle = "#bd853f99";
      c.lineWidth = 0.85;
      c.stroke(glassPath);
      c.fillStyle = wine;
      c.fill(
        new Path2D(
          "M-22 -63 Q0 -59 22 -63 C26 -25 24 17 0 20 C-24 17 -26 -25 -22 -63",
        ),
      );
      for (let j = 0; j < 57; j++) {
        const py = random() * 74 - 62;
        disc(
          (random() - 0.5) * (py < 0 ? 37 : 16),
          py,
          random() * 1.35 + 0.3,
          "#ffffffe6",
        );
      }
      c.beginPath();
      c.ellipse(0, -94, 21, 3, 0, 0, tau);
      c.strokeStyle = "#b98134";
      c.stroke();
      c.strokeStyle = "#ffffffed";
      c.lineWidth = 3.5;
      c.stroke(new Path2D("M-15 -89 Q-22 -10 -12 4 M0 29 L0 88"));
      c.lineWidth = 1.3;
      c.stroke(new Path2D("M17 -82 Q21 -32 17 -12 M-22 -63 Q0 -59 22 -63"));
      c.restore();
    }
  }
  c.restore();
}
export function applyTable(canvas: HTMLCanvasElement, fruit: HTMLElement) {
  let theme = 0;
  const draw = () => {
    canvas.hidden = !theme;
    if (!theme) return;
    const w = document.documentElement.clientWidth,
      h = document.body.offsetHeight;
    const rect = fruit.getBoundingClientRect();
    const ratio = Math.min(2, devicePixelRatio);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const c = canvas.getContext("2d")!;
    c.scale(ratio, ratio);
    const revealed = document.body.classList.contains("revealed");
    const d = revealed
      ? Math.min(w * 0.9, h * 0.73)
      : Math.min(rect.height, rect.width * (theme === 2 ? 1.04 : 0.88));
    table(
      c,
      theme,
      w,
      h,
      rect.x + rect.width / 2,
      revealed ? h * 0.53 : rect.y + scrollY + rect.height * 0.515,
      d,
    );
  };
  const observer = new ResizeObserver(draw);
  observer.observe(fruit);
  observer.observe(document.body);
  return (id: number) => {
    theme = id;
    document.body.dataset.theme = String(id);
    draw();
  };
}
