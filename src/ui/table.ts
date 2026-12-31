type Paint = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
export const darkTheme = (id = 0) => [2, 4, 5, 6].includes(id);

const palettes = [
  [],
  ["#f5dfc5", "#fff8ec", "#ecd6bd"],
  ["#12102a", "#252553", "#100e22"],
  ["#ffcfce", "#fff6df", "#ffd9ed"],
  ["#300c36", "#622453", "#260d34"],
  ["#080e30", "#242457", "#100d29"],
  ["#05293c", "#145069", "#061f38"],
  ["#ffd3e2", "#fff1f6", "#ffbfd6"],
];

function ornaments(c: Paint, theme: number, random: () => number, gold: CanvasGradient) {
  const colors = ["#ff578a", "#36c9bf", "#ffba36", "#8850ed"];
  c.lineCap = "round";
  if (theme === 3) {
    for (let i = 0; i < 145; i++) {
      c.save();
      c.translate((i % 2 ? 1 : -1) * (98 + random() * 155), random() * 260 - 130);
      c.rotate(random() * tau);
      c.fillStyle = colors[i % 4];
      c.fillRect(-2, -5, 4, 10);
      c.restore();
    }
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      const ribbon = new Path2D("M151 -110 C86 -59 175 -56 147 -86 S98 17 141 0 S116 -45 115 18 S177 62 154 42 S105 93 141 113");
      c.strokeStyle = side < 0 ? "#dd2865" : "#643ae3";
      c.lineWidth = 6;
      c.stroke(ribbon);
      c.translate(-1, -2);
      c.strokeStyle = "#ffffff99";
      c.lineWidth = 1.5;
      c.stroke(ribbon);
      c.restore();
    }
  } else if (theme === 4) {
    c.strokeStyle = gold;
    c.lineWidth = 7;
    c.stroke(new Path2D("M-103 40 C-165 -183 165 -183 103 40"));
    c.fillStyle = gold;
    c.textAlign = "center";
    c.font = "900 29px sans-serif";
    const title = "FELIZ 2027";
    for (let i = 0; i < title.length; i++) {
      c.save();
      c.rotate((i - 4.5) * 0.159);
      c.fillText(title[i], 0, -117);
      c.restore();
    }
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.fill(new Path2D("M111 -99 L116 -84 L132 -84 L119 -74 L124 -59 L111 -68 L98 -59 L103 -74 L90 -84 L106 -84Z"));
      c.restore();
    }
  } else if (theme === 5) {
    for (const [x, y, size, color] of [
      [-125, -64, 65, "#ff94bb"], [132, -42, 75, "#7deaff"],
      [-139, 66, 49, "#ffde7f"], [119, 82, 40, "#dcacff"],
    ] as const) {
      c.save();
      c.translate(x, y);
      c.strokeStyle = color;
      c.shadowColor = color;
      c.shadowBlur = 5;
      for (let i = 0; i < 40; i++) {
        c.rotate(tau / 40);
        const r = size * (0.45 + random() * 0.55);
        c.lineWidth = 1 + random();
        c.beginPath();
        c.moveTo(0, r * 0.28);
        c.lineTo(0, r * 0.82);
        c.moveTo(0, r);
        c.lineTo(0, r + 1);
        c.stroke();
      }
      c.restore();
    }
  } else if (theme === 6) {
    const branch = new Path2D("M0 0 V-24 M-6 -19 L0 -13 L6 -19 M-4 -23 L0 -19 L4 -23");
    c.strokeStyle = "#d5fbff";
    c.lineWidth = 1.7;
    for (let i = 0; i < 32; i++) {
      c.save();
      c.translate((i % 2 ? 1 : -1) * (119 + random() * 190), random() * 236 - 118);
      const size = 0.25 + random() * 0.85;
      c.scale(size, size);
      c.rotate(i);
      for (let n = 0; n < 6; n++) {
        c.rotate(tau / 6);
        c.stroke(branch);
      }
      c.restore();
    }
  } else if (theme === 7) {
    const heart = new Path2D(
      "M0 8.2 C4.2 4.6 9.8 0.2 9.2 -4.4 C8.6 -8.6 3.2 -9.6 0 -5 C-3.2 -9.6 -8.6 -8.6 -9.2 -4.4 C-9.8 0.2 -4.2 4.6 0 8.2Z",
    );
    const heartColors = ["#e6194b", "#ff5c8a", "#ff8fb1", "#c91242", "#f4a79d"];
    for (let i = 0; i < 38; i++) {
      const a = (i / 38) * tau + (random() - 0.5) * 0.35;
      const r = 118 + random() * 175;
      c.save();
      c.translate(Math.cos(a) * r, Math.sin(a) * r * 0.84);
      c.rotate((random() - 0.5) * 0.7);
      const s = 0.55 + random() * 1.45;
      c.scale(s, s);
      c.globalAlpha = 0.58 + random() * 0.4;
      c.fillStyle = heartColors[i % heartColors.length];
      c.fill(heart);
      c.restore();
    }
  }
}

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
  const dark = darkTheme(theme);
  c.save();
  const bg = c.createLinearGradient(0, 0, w * 0.45, h);
  const tones = palettes[theme];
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
  if (theme >= 3) {
    ornaments(c, theme, random, gold);
  } else if (dark) {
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
      : Math.min(rect.height, rect.width * (darkTheme(theme) ? 1.04 : 0.88));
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
    document.body.dataset.dark = String(darkTheme(id));
    document.body.dataset.theme = String(id);
    draw();
  };
}
