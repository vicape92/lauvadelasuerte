import { deflateSync, inflateSync } from "fflate";
import { validateWish, type Wish } from "../domain/wish.ts";
function parse(a: unknown): Wish {
  if (
    !Array.isArray(a) ||
    !((a[0] === 1 && a.length === 5) || (a[0] === 2 && a.length === 6))
  )
    throw Error("Formato");
  return validateWish({
    material: a[1],
    from: a[2],
    to: a[3],
    message: a[4],
    background: a[5],
  });
}
export function encode(w: Wish) {
  const a = [1, w.material, w.from, w.to, w.message];
  if (w.background !== undefined) {
    a[0] = 2;
    a.push(w.background);
  }
  parse(a);
  const data = deflateSync(new TextEncoder().encode(JSON.stringify(a)));
  return (
    "#u=" +
    btoa(String.fromCharCode(...data))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "")
  );
}
export function decode(hash: string): Wish {
  if (!/^#u=[\w-]{1,2048}$/.test(hash)) throw Error("Enlace");
  const data = Uint8Array.from(
    atob(hash.slice(3).replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  const raw = inflateSync(data, { out: new Uint8Array(1536) });
  if (raw.length >= 1536) throw Error("Límite");
  return parse(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)),
  );
}
