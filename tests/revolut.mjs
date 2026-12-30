import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { normalizeRevolutUrl } from "../src/domain/revolut.ts";
import { loadSite } from "../server/static.js";

test("normalizeRevolutUrl acepta enlaces válidos de Revolut.me y los normaliza", () => {
  assert.equal(
    normalizeRevolutUrl("https://revolut.me/victorcastro"),
    "https://revolut.me/victorcastro",
  );
  assert.equal(
    normalizeRevolutUrl("  https://www.revolut.me/victor.castro_92/  "),
    "https://revolut.me/victor.castro_92",
  );
  assert.equal(
    normalizeRevolutUrl("HTTPS://REVOLUT.ME/victor-92/EUR3/"),
    "https://revolut.me/victor-92/eur3",
  );
  assert.equal(
    normalizeRevolutUrl("https://revolut.me/victor/eur2.50"),
    "https://revolut.me/victor/eur2.50",
  );
});

test("normalizeRevolutUrl rechaza placeholders, esquemas inseguros y URLs manipuladas", () => {
  const invalid = [
    undefined,
    null,
    123,
    "",
    "   ",
    "https://revolut.me/TU_USUARIO",
    "https://revolut.me/tu_usuario",
    "https://revolut.me/usuario",
    "https://revolut.me/your_username",
    "http://revolut.me/victor",
    "javascript:alert(1)",
    "https://revolut.me.evil.com/victor",
    "https://revolut.me@evil.com/victor",
    "https://revolut.me:8443/victor",
    "https://revolut.me/victor?next=https://evil.com",
    "https://revolut.me/victor#frag",
    'https://revolut.me/victor" onclick="x',
    "https://revolut.me/..",
    "https://revolut.me/vic..tor",
    "https://revolut.me/victor.",
    "https://revolut.me/victor/eur3/extra",
    "https://revolut.me/victor/eur3.999",
    "https://www.buymeacoffee.com/victor",
    "https://revolut.me/" + "a".repeat(80),
  ];
  for (const candidate of invalid) {
    assert.equal(normalizeRevolutUrl(candidate), "", String(candidate));
  }
});

test("loadSite inyecta data-revolut canónico cuando es válido y vacío cuando es inválido", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "uva-revolut-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), '<html lang="es"><body>ok</body></html>');

  const fetchIndex = async (revolutValue) => {
    const handler = await loadSite(dir, "false", revolutValue, "https://lauvadelasuerte.es");
    let body = Buffer.alloc(0);
    handler(
      { method: "GET", url: "/" },
      {
        writeHead() {
          return this;
        },
        end(chunk) {
          if (chunk) body = Buffer.from(chunk);
        },
      },
    );
    return body.toString("utf8");
  };

  const validHtml = await fetchIndex("https://www.revolut.me/victor/EUR5/");
  assert.ok(
    validHtml.includes(
      'data-revolut="' + encodeURIComponent("https://revolut.me/victor/eur5") + '"',
    ),
  );

  const placeholderHtml = await fetchIndex("https://revolut.me/TU_USUARIO");
  assert.ok(placeholderHtml.includes('data-revolut=""'));
});

test("index.html y privacidad.html exponen la donación por Revolut sin restos de Buy Me a Coffee", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  assert.doesNotMatch(html, /buymeacoffee|class="coffee"/i);
  assert.match(html, /<symbol id="revolut" viewBox="0 0 24 24">/);
  assert.match(html, /id="donate-header"[\s\S]*?aria-label="Apoyar con Revolut"/);
  assert.equal((html.match(/class="donate(?:\s|")/g) ?? []).length, 3);
  assert.equal((html.match(/href="#revolut"/g) ?? []).length, 4);
  assert.doesNotMatch(html, /\bon\w+=/i);

  const privacy = readFileSync(resolve("public/privacidad.html"), "utf8");
  assert.doesNotMatch(privacy, /buy me a coffee|buymeacoffee/i);
  assert.match(privacy, /Revolut\.me/);
  assert.match(privacy, /https:\/\/www\.revolut\.com\/es-ES\/legal\/privacy\//);
});
