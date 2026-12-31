import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CREATOR_HASH, resolveRoute } from "../src/ui/welcome.ts";

test("La raíz siempre resuelve a la landing page y nunca interrumpe con modal ni bloquea uvas recibidas", () => {
  assert.deepEqual(resolveRoute(""), { kind: "landing" });
  assert.deepEqual(resolveRoute("#"), { kind: "landing" });
  assert.deepEqual(resolveRoute("#como-funciona"), {
    kind: "landing",
    anchor: "como-funciona",
  });
  assert.deepEqual(resolveRoute("#experimento"), {
    kind: "landing",
    anchor: "experimento",
  });

  assert.deepEqual(resolveRoute(CREATOR_HASH), { kind: "creator" });
  assert.deepEqual(resolveRoute("#idea=Feliz%202027"), {
    kind: "idea",
    raw: "Feliz%202027",
  });
  assert.deepEqual(resolveRoute("#u=3.abc123"), {
    kind: "wish",
    hash: "#u=3.abc123",
  });
  assert.deepEqual(resolveRoute("#u=legacy"), {
    kind: "wish",
    hash: "#u=legacy",
  });
});

test("index.html sustituye el modal #welcome por una landing page clara con CTA 'Crea tu uva' y explicación del proyecto", () => {
  const html = readFileSync(resolve("index.html"), "utf8");

  assert.doesNotMatch(
    html,
    /<dialog\s+id="welcome"/,
    "No debe existir el modal inicial #welcome",
  );
  assert.match(html, /<section id="landing-hero"[\s\S]*?<h1 id="landing-title"/);
  assert.match(
    html,
    /id="start-create"[\s\S]*?data-open-creator[\s\S]*?Crea tu uva/,
    "El hero debe incluir el botón principal 'Crea tu uva'",
  );
  assert.ok(
    (html.match(/data-open-creator/g) ?? []).length >= 3,
    "La landing debe exponer accesos claros al creador (cabecera, hero y cierre)",
  );
  assert.match(html, /id="como-funciona"/);
  assert.match(html, /id="origen"/);
  assert.match(html, /id="experimento"/);
  assert.match(html, /id="autor"/);
  assert.match(html, /Víctor Castro/);
  assert.match(html, /Vigo/);
  assert.match(html, /sin ánimo de lucro/i);
  assert.match(html, /5 de enero de 2027/);
  assert.match(html, /Zero Data Retention/);
  assert.match(html, /<footer id="site-footer"/);
  assert.doesNotMatch(html, /\bon\w+=/i);
});
