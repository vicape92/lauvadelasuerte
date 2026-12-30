import { test } from "node:test";
import assert from "node:assert/strict";
import { capsule } from "../src/application/capsule.ts";
const wish = {
  material: 1,
  background: 2,
  message: "Feliz año",
  from: "",
  to: "",
};
function fixture() {
  const calls = [];
  const app = capsule({
    codec: {
      async encode(w) {
        calls.push(w);
        return "#test";
      },
      async decode(hash) {
        if (hash !== "#test") throw Error("hash");
        return wish;
      },
    },
    links: { absolute: (h) => "https://example.org/" + h },
    effects: {
      open() {
        calls.push("open");
      },
    },
    cards: {
      async share(w) {
        calls.push(w);
      },
    },
  });
  return { app, calls };
}
test("Valida y normaliza antes de invocar el codificador", async () => {
  const { app, calls } = fixture();
  for (const message of ["", " ", "a".repeat(401)])
    await assert.rejects(app.create({ ...wish, message }));
  assert.equal(
    await app.create({ ...wish, message: " Feliz   año " }),
    "https://example.org/#test",
  );
  assert.deepEqual(calls, [wish]);
});
test("Solo se puede abrir una vez por visita y compartir después", async () => {
  const { app, calls } = fixture();
  assert.equal(app.reveal(), undefined);
  assert.deepEqual(await app.receive("#test"), { mode: "closed", wish });
  await assert.rejects(app.saveCard());
  assert.deepEqual(app.reveal(), wish);
  assert.equal(app.reveal(), undefined);
  await app.saveCard();
  assert.deepEqual(calls, ["open", wish]);
  assert.equal((await app.receive("#test")).mode, "closed");
  assert.deepEqual(app.reveal(), wish);
});
test("Una ruta nueva descarta los datos anteriores", async () => {
  const { app } = fixture();
  for (const hash of ["", "#roto"]) {
    await app.receive("#test");
    app.reveal();
    assert.deepEqual(await app.receive(hash), { mode: "creator", invalid: !!hash });
    assert.equal(app.reveal(), undefined);
    await assert.rejects(app.saveCard());
  }
});

test("Una apertura pendiente no sustituye una ruta posterior", async () => {
  const { app } = fixture();
  const first = app.receive("#test");
  await app.receive("");
  await first;
  assert.equal(app.reveal(), undefined);
});
