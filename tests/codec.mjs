import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, decode } from "../src/adapters/urlCodec.ts";
import { deflateSync } from "fflate";
const hash = (a) =>
  "#u=" +
  Buffer.from(deflateSync(Buffer.from(JSON.stringify(a)))).toString(
    "base64url",
  );
test("Enlaces compatibles y Unicode", async () => {
  for (let material = 0; material < 6; material++) {
    const wish = {
      material,
      from: "Álex",
      to: "Cris",
      message: "🍇".repeat(400),
    };
    assert.match(await encode(wish), /^#u=3\.[\w-]+$/);
    assert.deepEqual(await decode(await encode(wish)), wish);
  }
});
test("Rechaza enlaces inválidos y expansión excesiva", async () => {
  for (const a of [
    [2, 0, "", "", "a"],
    [1, 6, "", "", "a"],
    [1, 0, {}, "", "a"],
    [1, 0, "", "", " "],
    [1, 0, "x".repeat(31), "", "a"],
    [1, 1, "", "", "a".repeat(401)],
    [1, 0, "", "", "a".repeat(100000)],
  ])
    await assert.rejects(decode(hash(a)));
  for (const s of ["#u=", "#u=a", "#u=abc!", "#otro"])
    await assert.rejects(decode(s));
});
test("Normaliza controles y espacios", async () =>
  assert.equal(
    (await decode(hash([1, 0, "", "", " Hola\u202e  mundo "]))).message,
    "Hola mundo",
  ));
test("Los ocho fondos viajan en el enlace y se validan", async () => {
  for (const background of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const w = {
      background,
      material: 5,
      message: "Feliz año",
      from: "",
      to: "",
    };
    assert.deepEqual(await decode(await encode(w)), w);
  }
  for (const v of [-1, 8, "1", null])
    await assert.rejects(decode(hash([2, 0, "", "", "Hola", v])));
});

test("Cada enlace usa una clave nueva y rechaza cambios o fragmentos ambiguos", async () => {
  const w = { material: 2, from: "Ana", to: "José", message: "Feliz 2027 # & ?" };
  const fragment = await encode(w);
  const bytes = Buffer.from(fragment.slice(5), "base64url");
  const other = Buffer.from((await encode(w)).slice(5), "base64url");
  assert.notDeepEqual(bytes.subarray(0, 32), other.subarray(0, 32));
  const url = new URL(fragment, "https://example.org/");
  assert.equal(url.search, "");
  assert.deepEqual(await decode(url.hash), w);
  for (const i of [0, 32, 44, bytes.length - 1]) {
    const changed = Buffer.from(bytes);
    changed[i] ^= 1;
    await assert.rejects(decode("#u=3." + changed.toString("base64url")));
  }
  for (const bad of [fragment + "=", fragment + "&x", fragment + "#u=", fragment.slice(0, -4),
    "#u=3." + "a".repeat(3073), fragment.replace("3.", "4.")])
    await assert.rejects(decode(bad));
  assert.deepEqual(await decode(hash([2, 2, "Ana", "José", w.message, 4])), { ...w, background: 4 });
});
