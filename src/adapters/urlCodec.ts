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

const prefix = "#u=3.";
const context = new TextEncoder().encode(prefix);

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function unpack(token: string) {
  if (!/^[\w-]{1,3072}$/.test(token)) throw Error("Enlace");
  const bytes = Uint8Array.from(
    atob(token.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
  if (base64url(bytes) !== token) throw Error("Formato");
  return bytes;
}

async function linkKey(bytes: Uint8Array<ArrayBuffer>, usage: KeyUsage) {
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [usage]);
}

export async function encode(input: Wish) {
  const w = validateWish(input);
  const fields = [1, w.material, w.from, w.to, w.message];
  if (w.background !== undefined) {
    fields[0] = 2;
    fields.push(w.background);
  }
  const raw = new TextEncoder().encode(JSON.stringify(fields));
  if (raw.length >= 2048) throw Error("Límite");
  // El enlace completo da acceso. La clave nunca se reutiliza para otra uva.
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context },
    await linkKey(key, "encrypt"),
    new Uint8Array(deflateSync(raw)),
  );
  const packet = new Uint8Array(44 + sealed.byteLength);
  packet.set(key);
  packet.set(iv, 32);
  packet.set(new Uint8Array(sealed), 44);
  return prefix + base64url(packet);
}

export async function decode(hash: string): Promise<Wish> {
  let data: Uint8Array;
  if (hash.startsWith(prefix)) {
    const packet = unpack(hash.slice(prefix.length));
    if (packet.length <= 44 + 16) throw Error("Enlace incompleto");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: packet.subarray(32, 44), additionalData: context },
      await linkKey(packet.subarray(0, 32), "decrypt"),
      packet.subarray(44),
    );
    data = new Uint8Array(plain);
  } else {
    // Solo lectura de las versiones anteriores, sin cifrar.
    if (!hash.startsWith("#u=")) throw Error("Enlace");
    data = unpack(hash.slice(3));
  }
  const raw = inflateSync(data, { out: new Uint8Array(2048) });
  if (raw.length >= 2048) throw Error("Límite");
  return parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)));
}
