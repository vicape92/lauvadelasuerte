import { table, darkTheme } from "../ui/table";
import type { Wish } from "../domain/wish";
type Capture = (draw: (canvas: HTMLCanvasElement) => void) => void;
export async function makeCard(w: Wish, capture?: Capture) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext("2d")!;
  const bg = c.createLinearGradient(0, 0, 500, 1920);
  bg.addColorStop(0, "#dfceff");
  bg.addColorStop(0.52, "#fff9fa");
  bg.addColorStop(1, "#eedbff");
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1920);
  if (w.background) table(c, w.background, 1080, 1920, 540, 485, 670, true);
  const dark = darkTheme(w.background);
  c.textAlign = "center";
  c.fillStyle = dark ? "#ffe09b" : w.background ? "#895007" : "#753edd";
  c.font = "bold 46px sans-serif";
  if (w.background !== 4) c.fillText("✦   2027   ✦", 540, 140);
  capture?.((image) => {
    const size = dark ? 482 : w.background ? 580 : 680;
    const scale = size / image.height;
    c.drawImage(
      image,
      540 - (image.width * scale) / 2,
      475 - size / 2,
      image.width * scale,
      image.height * scale,
    );
  });
  if (!capture) {
    c.font = "280px sans-serif";
    c.fillText("🍇", 540, 590);
  }
  c.font = '700 44px "Manrope Variable", sans-serif';
  if (w.to) c.fillText("Para " + w.to, 540, 885, 930);
  function wrap(size: number) {
    c.font = "750 " + size + 'px "Manrope Variable", sans-serif';
    const rows: string[] = [];
    let line = "";
    for (const word of w.message.split(" ")) {
      if (line && c.measureText(line + " " + word).width > 900) {
        rows.push(line);
        line = "";
      }
      if (line) line += " ";
      for (const ch of word) {
        if (c.measureText(line + ch).width > 900) {
          rows.push(line);
          line = "";
        }
        line += ch;
      }
    }
    return [...rows, line];
  }
  let size = 84,
    lines = wrap(size);
  while (lines.length * size * 1.24 > 610) lines = wrap((size -= 2));
  c.fillStyle = dark ? "#fffaf1" : "#32194c";
  lines.forEach((s, i) =>
    c.fillText(s, 540, 1260 + (i - (lines.length - 1) / 2) * size * 1.24, 920),
  );
  c.font = '700 43px "Manrope Variable", sans-serif';
  if (w.from) c.fillText("De " + w.from, 540, 1660, 930);
  c.fillStyle = dark ? "#e6d9fc" : "#795997";
  c.font = '36px "Manrope Variable", sans-serif';
  c.fillText(location.hostname, 540, 1825, 930);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob
        ? resolve(new File([blob], "uva-2027.png", { type: "image/png" }))
        : reject(Error("PNG")),
    ),
  );
}
export async function shareCard(file: File) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
