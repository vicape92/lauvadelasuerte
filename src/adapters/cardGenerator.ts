import { cardScene, rasterize } from "../scene/card";
import { darkTheme } from "../scene/themes";
import type { Wish } from "../domain/wish";

function roundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export async function makeCard(w: Wish) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext("2d")!;
  const bgId = w.background ?? 0;
  const dark = darkTheme(bgId);

  // 1. Scene and grape: one self-contained SVG, rasterized at card resolution
  c.drawImage(
    await rasterize(
      cardScene(bgId, w.material, w.message, { x: 540, y: 515 }),
    ),
    0,
    0,
    canvas.width,
    canvas.height,
  );

  // 2. Subtle top safe-zone badge (skip for Diadema which already crowns the grape with 3D "FELIZ 2027")
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  if (bgId !== 4) {
    c.save();
    c.font = '800 40px "Manrope Variable", sans-serif';
    c.fillStyle = dark
      ? "#ffe4a8"
      : bgId === 7
        ? "#9e143e"
        : bgId
          ? "#7e480a"
          : "#622ed0";
    c.shadowColor = dark ? "rgba(8, 6, 24, 0.55)" : "rgba(255, 255, 255, 0.7)";
    c.shadowBlur = 14;
    c.fillText("✦   LA UVA DE LA SUERTE · 2027   ✦", 540, 148);
    c.restore();
  }

  // 3. High-contrast frosted glass message card in the Story safe zone (y=885..1690)
  const cardX = 76;
  const cardY = 885;
  const cardW = 928;
  const cardH = 795;

  c.save();
  roundedRect(c, cardX, cardY, cardW, cardH, 54);
  c.fillStyle = dark ? "rgba(18, 14, 40, 0.72)" : "rgba(255, 253, 255, 0.84)";
  c.shadowColor = dark
    ? "rgba(4, 2, 16, 0.45)"
    : bgId === 7
      ? "rgba(158, 20, 62, 0.16)"
      : "rgba(92, 52, 146, 0.14)";
  c.shadowBlur = 46;
  c.shadowOffsetY = 18;
  c.fill();
  c.shadowColor = "transparent";
  c.lineWidth = 2.5;
  c.strokeStyle = dark
    ? "rgba(255, 232, 178, 0.34)"
    : "rgba(255, 255, 255, 0.92)";
  c.stroke();
  c.restore();

  // Inner accent hairline for luxury finish
  c.save();
  roundedRect(c, cardX + 14, cardY + 14, cardW - 28, cardH - 28, 42);
  c.lineWidth = 1.25;
  c.strokeStyle = dark
    ? "rgba(255, 255, 255, 0.1)"
    : bgId === 7
      ? "rgba(196, 26, 78, 0.12)"
      : "rgba(116, 66, 214, 0.1)";
  c.stroke();
  c.restore();

  // 4. Accessible high-contrast typography inside the glass card
  const accentText = dark
    ? "#ffe09c"
    : bgId === 7
      ? "#a81442"
      : bgId
        ? "#864b07"
        : "#642ad1";
  const bodyText = dark ? "#fffbf2" : "#241538";
  const maxTextW = 804;

  c.fillStyle = accentText;
  c.font = '800 42px "Manrope Variable", sans-serif';
  c.fillText(w.to ? "Para " + w.to : "Feliz 2027", 540, cardY + 96, maxTextW);

  function wrap(size: number) {
    c.font = `750 ${size}px "Manrope Variable", sans-serif`;
    const rows: string[] = [];
    let line = "";
    for (const word of w.message.split(" ")) {
      if (line && c.measureText(line + " " + word).width > maxTextW) {
        rows.push(line);
        line = "";
      }
      if (line) line += " ";
      for (const ch of word) {
        if (c.measureText(line + ch).width > maxTextW) {
          rows.push(line);
          line = "";
        }
        line += ch;
      }
    }
    return [...rows, line];
  }

  let size = 76;
  let lines = wrap(size);
  const maxMsgH = w.from ? 495 : 550;
  while (lines.length * size * 1.26 > maxMsgH && size > 32) {
    lines = wrap((size -= 2));
  }

  const msgCenterY = w.from ? cardY + 392 : cardY + 422;
  c.fillStyle = bodyText;
  lines.forEach((s, i) =>
    c.fillText(
      s,
      540,
      msgCenterY + (i - (lines.length - 1) / 2) * size * 1.26,
      maxTextW,
    ),
  );

  if (w.from) {
    c.fillStyle = accentText;
    c.font = '800 40px "Manrope Variable", sans-serif';
    c.fillText("De " + w.from, 540, cardY + cardH - 64, maxTextW);
  }

  // 5. Subtle footer credit safely above Instagram Story bottom reply bar
  c.fillStyle = dark ? "rgba(242, 232, 255, 0.88)" : "rgba(67, 42, 102, 0.82)";
  c.font = '700 32px "Manrope Variable", sans-serif';
  c.fillText(
    "Crea la tuya gratis en " + (location.hostname || "lauvadelasuerte.es"),
    540,
    1790,
    920,
  );

  return new Promise<File>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(
              new File([blob], "uva-2027-story.png", { type: "image/png" }),
            )
          : reject(Error("PNG")),
      "image/png",
    ),
  );
}

export function canShareImageFile(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare || !navigator.share) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array(1)], "uva.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Forces a direct PNG download into the browser / phone Downloads folder
 * without opening the OS share sheet.
 */
export function downloadCard(file: File): "downloaded" {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "downloaded";
}

/**
 * Opens the native mobile share sheet with ONLY `{ files: [file] }` (no extra text/url)
 * so iOS Safari displays "Guardar imagen" (direct to Photos/Gallery) and Android surfaces
 * Instagram Stories & Gallery apps. Falls back to direct download if unsupported.
 */
export async function saveToGalleryOrShare(
  file: File,
): Promise<"shared" | "downloaded" | "aborted"> {
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "aborted";
    }
  }
  return downloadCard(file);
}

export async function shareCard(
  file: File,
  mode: "download" | "gallery" = "download",
): Promise<"shared" | "downloaded" | "aborted"> {
  if (mode === "gallery") return saveToGalleryOrShare(file);
  return downloadCard(file);
}
