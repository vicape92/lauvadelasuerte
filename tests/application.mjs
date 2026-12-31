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
      async share(w, mode) {
        calls.push(mode ? { wish: w, mode } : w);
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

test("Al crear una uva se puede descargar su tarjeta directamente sin romper el modo receptor", async () => {
  const { app, calls } = fixture();
  await assert.rejects(app.saveCard("download"));

  await app.create({ ...wish, message: " Feliz   año " });
  await app.saveCard("download");
  await app.saveCard("gallery");
  assert.deepEqual(calls, [
    wish,
    { wish, mode: "download" },
    { wish, mode: "gallery" },
  ]);

  // Navegar a una ruta vacía descarta la uva recién creada.
  await app.receive("");
  await assert.rejects(app.saveCard("download"));

  // Si un receptor ya abrió una uva y se re-cifra para reenviar, mantiene la uva revelada.
  calls.length = 0;
  await app.receive("#test");
  app.reveal();
  const reEncoded = { ...wish, message: "Otro deseo distinto" };
  await app.create(reEncoded);
  await app.saveCard("download");
  assert.deepEqual(calls, ["open", reEncoded, { wish, mode: "download" }]);
});
