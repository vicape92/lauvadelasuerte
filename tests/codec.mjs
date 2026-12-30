import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, decode } from "../src/adapters/urlCodec.ts";
import { deflateSync } from "fflate";
const hash = (a) =>
  "#u=" +
  Buffer.from(deflateSync(Buffer.from(JSON.stringify(a)))).toString(
    "base64url",
  );
test("Enlaces compatibles y Unicode", () => {
  for (let material = 0; material < 5; material++) {
    const wish = {
      material,
      from: "Álex",
      to: "Cris",
      message: "🍇".repeat(400),
    };
    assert.match(encode(wish), /^#u=[\w-]+$/);
    assert.deepEqual(decode(encode(wish)), wish);
  }
});
test("Rechaza enlaces inválidos y expansión excesiva", () => {
  for (const a of [
    [2, 0, "", "", "a"],
    [1, 5, "", "", "a"],
    [1, 0, {}, "", "a"],
    [1, 0, "", "", " "],
    [1, 0, "x".repeat(31), "", "a"],
    [1, 1, "", "", "a".repeat(401)],
    [1, 0, "", "", "a".repeat(100000)],
  ])
    assert.throws(() => decode(hash(a)));
  for (const s of ["#u=", "#u=a", "#u=abc!", "#otro"])
    assert.throws(() => decode(s));
});
test("Normaliza controles y espacios", () =>
  assert.equal(
    decode(hash([1, 0, "", "", " Hola\u202e  mundo "])).message,
    "Hola mundo",
  ));
test("Los siete fondos viajan en el enlace y se validan", () => {
  for (const background of [0, 1, 2, 3, 4, 5, 6]) {
    const w = {
      background,
      material: 2,
      message: "Feliz año",
      from: "",
      to: "",
    };
    assert.deepEqual(decode(encode(w)), w);
  }
  for (const v of [-1, 7, "1", null])
    assert.throws(() => decode(hash([2, 0, "", "", "Hola", v])));
});
