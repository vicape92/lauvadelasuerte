import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CREATOR_HASH, resolveRoute } from "../src/ui/welcome.ts";
import { selectLandingPreview } from "../src/ui/landingMetrics.ts";

test("La raíz siempre resuelve a la landing page y nunca interrumpe con modal ni bloquea uvas recibidas", () => {
  assert.deepEqual(resolveRoute(""), { kind: "landing" });
  assert.deepEqual(resolveRoute("#"), { kind: "landing" });
  assert.deepEqual(resolveRoute("#como-funciona"), {
    kind: "landing",
    anchor: "como-funciona",
  });
  assert.deepEqual(resolveRoute("#pulso-colectivo"), {
    kind: "landing",
    anchor: "pulso-colectivo",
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
  assert.match(html, /id="pulso-colectivo"/);
  assert.match(html, /id="origen"/);
  assert.match(html, /id="experimento"/);
  assert.match(html, /id="autor"/);

  // El adelanto del estudio colectivo debe ir justo debajo de #como-funciona y antes de #origen.
  const idxComo = html.indexOf('id="como-funciona"');
  const idxPulso = html.indexOf('id="pulso-colectivo"');
  const idxOrigen = html.indexOf('id="origen"');
  assert.ok(
    idxComo !== -1 && idxPulso > idxComo && idxOrigen > idxPulso,
    "#pulso-colectivo debe situarse justo debajo de #como-funciona y antes de #origen",
  );
  assert.match(html, /data-landing-metrics-root/);
  assert.match(html, /<!--LANDING_METRICS_SSR_START-->[\s\S]*?<!--LANDING_METRICS_SSR_END-->/);
  assert.match(html, /id="pulso-colectivo"[\s\S]*?href="\/deseos-espana-2027\/"/);

  assert.match(html, /Víctor Castro/);
  assert.match(html, /Vigo/);
  assert.match(html, /sin ánimo de lucro/i);
  assert.match(html, /5 de enero de 2027/);
  assert.match(html, /Zero Data Retention/);
  assert.match(html, /<footer id="site-footer"/);
  assert.doesNotMatch(html, /\bon\w+=/i);
});

test("selectLandingPreview limita el adelanto a la frase del evaluador y los 3 deseos principales", () => {
  const collecting = selectLandingPreview({
    latest: { status: "collecting", validWishes: 12, minWishesPublic: 20 },
  });
  assert.equal(collecting.status, "collecting");
  assert.equal(collecting.hasProgress, true);
  assert.equal(collecting.progressPct, 60);

  const published = selectLandingPreview({
    latest: {
      status: "published",
      validWishes: 148,
      generatedAt: "2027-01-01T12:00:00.000Z",
      editorial: {
        headline: "España arranca 2027 cuidando la salud y a los suyos",
        summary: "Resumen largo que no debe mostrarse en la landing",
      },
      top10: [
        { id: "salud", label: "Salud y bienestar", primaryPct: 38.5, totalPresencePct: 54 },
        { id: "familia", label: "Familia y hogar", primaryPct: 24, totalPresencePct: 41.2 },
        { id: "amor", label: "Amor y pareja", primaryPct: 14.5, totalPresencePct: 28 },
        { id: "viajes", label: "Viajes y aventuras", primaryPct: 10, totalPresencePct: 19 },
        { id: "trabajo", label: "Trabajo y proyectos", primaryPct: 8, totalPresencePct: 15 },
      ],
    },
  });
  assert.equal(published.status, "published");
  assert.equal(published.headline, "España arranca 2027 cuidando la salud y a los suyos");
  assert.equal(published.top3.length, 3);
  assert.deepEqual(
    published.top3.map((w) => w.id),
    ["salud", "familia", "amor"],
  );
  assert.equal("summary" in published, false);
});
