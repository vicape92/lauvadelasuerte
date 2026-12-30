import { CanvasTexture, LinearFilter } from "three";
export function createCore() {
  const make = (w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d")!;
  };
  const raw = make(384, 192),
    soft = make(384, 192),
    tiny = make(66, 33);
  const texture = new CanvasTexture(soft.canvas);
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  function update(text: string) {
    raw.clearRect(0, 0, 384, 192);
    raw.font = "800 30px sans-serif";
    raw.fillStyle = "white";
    raw.textAlign = "center";
    const chars = Array.from(text || "Tu mensaje para 2027");
    const step = Math.max(15, Math.ceil(chars.length / 4));
    const rows = Math.ceil(chars.length / step);
    for (let i = 0; i < rows; i++)
      raw.fillText(
        chars.slice(i * step, (i + 1) * step).join(""),
        192,
        105 + (i - (rows - 1) / 2) * 39,
        330,
      );
    soft.clearRect(0, 0, 384, 192);
    if ("filter" in soft) {
      soft.filter = "blur(3.6px)";
      soft.drawImage(raw.canvas, 0, 0);
    } else {
      tiny.clearRect(0, 0, 66, 33);
      tiny.drawImage(raw.canvas, 0, 0, 66, 33);
      const ctx = soft as CanvasRenderingContext2D;
      ctx.drawImage(tiny.canvas, 0, 0, 384, 192);
    }
    texture.needsUpdate = true;
  }
  return { texture, update };
}
