import { flatSky } from "./atmosphere";
import { createDefs } from "./defs";
import { grapeArt } from "./grape";
import { mulberry32, svg, SVG_NS } from "./svg";
import { safeTheme, THEMES } from "./themes";
import { WORLDS } from "./worlds";

const W = 1080;
const H = 1920;

/** Fondo y uva de la tarjeta de Stories en un único SVG autocontenido. */
export function cardScene(
  theme: number | undefined,
  material: number,
  message: string,
  center: { x: number; y: number },
): SVGElement {
  const id = safeTheme(theme);
  const { dark, ambience } = THEMES[id];
  const grapeScale = dark ? 1.72 : 1.98;
  return svg(
    "svg",
    { xmlns: SVG_NS, width: W, height: H, viewBox: `0 0 ${W} ${H}` },
    createDefs(),
    ...flatSky(id, ambience, W, H, center.x, center.y),
    svg(
      "g",
      { transform: `translate(${center.x} ${center.y}) scale(2.33)` },
      ...WORLDS[id].card(mulberry32(2027 + id)),
    ),
    svg("ellipse", {
      cx: center.x,
      cy: center.y + 236,
      rx: 190,
      ry: 30,
      fill: dark ? "#060414" : "#542c80",
      "fill-opacity": 0.13,
    }),
    svg(
      "g",
      { transform: `translate(${center.x} ${center.y + 14}) scale(${grapeScale})` },
      grapeArt(material, message),
    ),
  );
}

/** Rasteriza un SVG sin recursos externos (no contamina el canvas). */
export async function rasterize(node: SVGElement): Promise<HTMLImageElement> {
  const source = new XMLSerializer().serializeToString(node);
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
