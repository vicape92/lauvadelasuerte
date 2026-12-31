import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { loadSite } from "../server/static.js";

function extractJsonLd(html) {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  assert.ok(matches.length >= 1, "Debe incluir al menos un bloque JSON-LD");
  return matches.map((m) => JSON.parse(m[1]));
}

function assertNoInlineScriptsOrHandlers(html, label) {
  assert.doesNotMatch(html, /\bon[a-z]+\s*=/i, `${label} no debe tener manejadores inline`);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const [, attrs, body] of scripts) {
    if (/type\s*=\s*"application\/ld\+json"/i.test(attrs)) continue;
    assert.match(attrs, /\bsrc=/i, `${label} no debe tener <script> inline ejecutable`);
    assert.equal(body.trim(), "", `${label} no debe mezclar src con cuerpo inline`);
  }
}

test("index.html cumple metadatos SEO, jerarquía H1 en main, JSON-LD, favicons 1:1 y landing home", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  assertNoInlineScriptsOrHandlers(html, "index.html");

  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
  assert.ok(title.length >= 40 && title.length <= 65, `Title fuera de rango óptimo: ${title.length}`);
  const desc = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1] ?? "";
  assert.ok(desc.length >= 120 && desc.length <= 165, `Description fuera de rango óptimo: ${desc.length}`);

  assert.match(html, /<link\s+rel="canonical"\s+href="https:\/\/lauvadelasuerte\.es\/"\s*\/?>/i);
  assert.match(html, /property="og:site_name"\s+content="La Uva de la Suerte"/i);
  assert.match(html, /property="og:locale"\s+content="es_ES"/i);
  assert.match(html, /property="og:image:width"\s+content="1200"/i);
  assert.match(html, /property="og:image:height"\s+content="630"/i);
  assert.match(html, /<link\s+rel="manifest"\s+href="\/site\.webmanifest"/i);
  assert.match(html, /<link\s+rel="apple-touch-icon"\s+href="\/apple-touch-icon\.png"/i);

  // Un único <h1> dentro de <main> (en el hero de la landing); #creator-title, #intro y #wish en <h2>.
  const mainHtml = html.match(/<main>([\s\S]*?)<\/main>/)?.[1] ?? "";
  assert.equal((mainHtml.match(/<h1\b/gi) ?? []).length, 1, "Debe haber un único <h1> dentro de <main>");
  assert.match(mainHtml, /<section id="landing-hero"[\s\S]*?<h1 id="landing-title"/);
  assert.match(mainHtml, /<h2 id="creator-title"[^>]*>Crea tu uva/);
  assert.match(mainHtml, /<h2 id="intro" hidden><\/h2>/);
  assert.match(mainHtml, /<h2 id="wish"><\/h2>/);
  assert.doesNotMatch(html, /<dialog\s+id="welcome"/);

  const [ld] = extractJsonLd(html);
  const types = ld["@graph"].map((n) => n["@type"]);
  assert.ok(types.includes("WebSite"));
  assert.ok(types.includes("WebApplication"));

  // Favicon SVG 1:1 y recursos generados.
  const svg = readFileSync(resolve("public/favicon.svg"), "utf8");
  assert.match(svg, /viewBox="0 0 48 48"/);
  for (const asset of [
    "public/icon-48.png",
    "public/icon-192.png",
    "public/icon-512.png",
    "public/apple-touch-icon.png",
    "public/favicon.ico",
    "public/og-image.jpg",
    "public/site.webmanifest",
  ]) {
    assert.ok(existsSync(resolve(asset)), `Falta ${asset}`);
  }
  const manifest = JSON.parse(readFileSync(resolve("public/site.webmanifest"), "utf8"));
  assert.equal(manifest.lang, "es-ES");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
});

test("Landings SEO, privacidad.html, 404.html, sitemap.xml y robots.txt son válidos y sin inline JS", () => {
  const indexablePages = [
    { file: "public/frases-ano-nuevo-2027/index.html", canonical: "https://lauvadelasuerte.es/frases-ano-nuevo-2027/" },
    { file: "public/deseos-espana-2027/index.html", canonical: "https://lauvadelasuerte.es/deseos-espana-2027/" },
    { file: "public/tarjetas-feliz-ano-nuevo-2027/index.html", canonical: "https://lauvadelasuerte.es/tarjetas-feliz-ano-nuevo-2027/" },
    { file: "public/privacidad.html", canonical: "https://lauvadelasuerte.es/privacidad.html" },
  ];

  for (const page of indexablePages) {
    const html = readFileSync(resolve(page.file), "utf8");
    assertNoInlineScriptsOrHandlers(html, page.file);
    assert.equal((html.match(/<h1\b/gi) ?? []).length, 1, `${page.file} debe tener exactamente un <h1>`);
    assert.ok(html.includes(`<link rel="canonical" href="${page.canonical}"`), `${page.file} necesita canonical`);
    assert.match(html, /<meta\s+name="description"\s+content="[^"]{60,170}"/i, `${page.file} necesita meta description`);
    extractJsonLd(html);
  }

  // Las 100 frases deben ser únicas, enlazar a /#idea=... y coincidir con el SEO estructurado.
  const frasesHtml = readFileSync(resolve("public/frases-ano-nuevo-2027/index.html"), "utf8");
  assert.equal((frasesHtml.match(/href="\/#idea=/g) ?? []).length, 100);
  const copyMatches = [...frasesHtml.matchAll(/data-copy-phrase="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(copyMatches.length, 100, "Debe haber 100 botones de copia");
  assert.equal(new Set(copyMatches.map((s) => s.trim().toLowerCase())).size, 100, "Las 100 frases deben ser únicas");
  assert.match(frasesHtml, /<title>100 frases originales de Año Nuevo 2027/);
  const [frasesLd] = extractJsonLd(frasesHtml);
  const frasesPage = frasesLd["@graph"].find((n) => n["@type"] === "CollectionPage");
  assert.equal(frasesPage?.mainEntity?.["@type"], "ItemList");
  assert.equal(frasesPage?.mainEntity?.numberOfItems, 100);

  // 404.html debe llevar noindex, follow y no tener scripts inline.
  const notFoundHtml = readFileSync(resolve("public/404.html"), "utf8");
  assertNoInlineScriptsOrHandlers(notFoundHtml, "public/404.html");
  assert.match(notFoundHtml, /<meta\s+name="robots"\s+content="noindex, follow"/i);

  // robots.txt y sitemap.xml coherentes.
  const robots = readFileSync(resolve("public/robots.txt"), "utf8");
  assert.match(robots, /^Sitemap:\s*https:\/\/lauvadelasuerte\.es\/sitemap\.xml$/m);

  const sitemap = readFileSync(resolve("public/sitemap.xml"), "utf8");
  for (const url of [
    "https://lauvadelasuerte.es/",
    "https://lauvadelasuerte.es/frases-ano-nuevo-2027/",
    "https://lauvadelasuerte.es/deseos-espana-2027/",
    "https://lauvadelasuerte.es/tarjetas-feliz-ano-nuevo-2027/",
    "https://lauvadelasuerte.es/privacidad.html",
  ]) {
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `sitemap.xml debe incluir ${url}`);
  }
  assert.ok(!sitemap.includes("/uva/"), "sitemap.xml no debe incluir /uva/ (noindex)");
  assert.ok(!sitemap.includes("404.html"), "sitemap.xml no debe incluir 404.html");
});

test("static.js sirve redirecciones 301 canónicas, ruta /uva/ con OG receptor, MIME SEO, 404.html y compresión br/gzip", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "uva-seo-static-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const origin = "https://ejemplo.test";
  await mkdir(join(dir, "frases-ano-nuevo-2027"), { recursive: true });
  await writeFile(
    join(dir, "index.html"),
    `<!doctype html><html lang="es"><head>
      <link rel="canonical" href="https://lauvadelasuerte.es/" />
      <meta property="og:url" content="https://lauvadelasuerte.es/" />
      <meta property="og:title" content="La Uva de la Suerte · Felicitaciones de Año Nuevo 2027 en 3D" />
      <meta property="og:description" content="Crea gratis tu uva 3D." />
      <meta name="twitter:title" content="La Uva de la Suerte · Felicitaciones de Año Nuevo 2027 en 3D" />
      <meta name="twitter:description" content="Crea gratis tu uva 3D." />
    </head><body>${"contenido ".repeat(40)}</body></html>`,
  );
  await writeFile(
    join(dir, "frases-ano-nuevo-2027/index.html"),
    '<html lang="es"><head><link rel="canonical" href="https://lauvadelasuerte.es/frases-ano-nuevo-2027/" /></head><body>frases</body></html>',
  );
  await writeFile(
    join(dir, "sitemap.xml"),
    '<?xml version="1.0"?><urlset><url><loc>https://lauvadelasuerte.es/</loc></url></urlset>',
  );
  await writeFile(
    join(dir, "robots.txt"),
    "User-agent: *\nSitemap: https://lauvadelasuerte.es/sitemap.xml\n",
  );
  await writeFile(join(dir, "site.webmanifest"), '{"name":"La Uva"}');
  await writeFile(join(dir, "og-image.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  await writeFile(join(dir, "404.html"), '<html lang="es"><body>No encontrada</body></html>');

  const handler = await loadSite(dir, "false", "", origin, 0);
  const capture = (req) => {
    let status = 0;
    let headers = {};
    let body = Buffer.alloc(0);
    handler(req, {
      writeHead(s, h) {
        status = s;
        headers = h ?? {};
        return this;
      },
      end(chunk) {
        if (chunk) body = Buffer.from(chunk);
      },
    });
    return { status, headers, body };
  };

  // 301 canónicas
  const rIndex = capture({ method: "GET", url: "/index.html" });
  assert.equal(rIndex.status, 301);
  assert.equal(rIndex.headers.Location, "/");

  const rDirNoSlash = capture({ method: "GET", url: "/frases-ano-nuevo-2027" });
  assert.equal(rDirNoSlash.status, 301);
  assert.equal(rDirNoSlash.headers.Location, "/frases-ano-nuevo-2027/");

  const rDirIndex = capture({ method: "GET", url: "/frases-ano-nuevo-2027/index.html" });
  assert.equal(rDirIndex.status, 301);
  assert.equal(rDirIndex.headers.Location, "/frases-ano-nuevo-2027/");

  const rUvaNoSlash = capture({ method: "GET", url: "/uva" });
  assert.equal(rUvaNoSlash.status, 301);
  assert.equal(rUvaNoSlash.headers.Location, "/uva/");

  // /uva/ sirve OG de destinatario + noindex + canonical a /
  const rUva = capture({ method: "GET", url: "/uva/" });
  assert.equal(rUva.status, 200);
  const uvaText = rUva.body.toString("utf8");
  assert.match(uvaText, /property="og:title"\s+content="Te han enviado una Uva de la Suerte 🍇"/);
  assert.match(uvaText, /property="og:description"\s+content="Abre tu mensaje para 2027"/);
  assert.match(uvaText, /name="robots"\s+content="noindex, follow"/);
  assert.ok(uvaText.includes(`href="${origin}/"`));

  // MIME types, reescritura de origen y caché
  const rSitemap = capture({ method: "GET", url: "/sitemap.xml" });
  assert.equal(rSitemap.status, 200);
  assert.equal(rSitemap.headers["Content-Type"], "application/xml; charset=utf-8");
  assert.ok(rSitemap.body.toString("utf8").includes(`<loc>${origin}/</loc>`));

  const rRobots = capture({ method: "GET", url: "/robots.txt" });
  assert.equal(rRobots.status, 200);
  assert.ok(rRobots.body.toString("utf8").includes(`Sitemap: ${origin}/sitemap.xml`));

  const rManifest = capture({ method: "GET", url: "/site.webmanifest" });
  assert.equal(rManifest.status, 200);
  assert.equal(rManifest.headers["Content-Type"], "application/manifest+json; charset=utf-8");

  const rOgJpg = capture({ method: "GET", url: "/og-image.jpg" });
  assert.equal(rOgJpg.status, 200);
  assert.equal(rOgJpg.headers["Content-Type"], "image/jpeg");
  assert.equal(rOgJpg.headers["Cross-Origin-Resource-Policy"], "cross-origin");
  assert.equal(rOgJpg.headers["Cache-Control"], "public, max-age=86400");

  // Compresión br y gzip
  const rBr = capture({ method: "GET", url: "/", headers: { "accept-encoding": "gzip, br" } });
  assert.equal(rBr.status, 200);
  assert.equal(rBr.headers["Content-Encoding"], "br");
  assert.equal(rBr.headers["Vary"], "Accept-Encoding");
  assert.ok(brotliDecompressSync(rBr.body).toString("utf8").includes(origin));

  const rGzip = capture({ method: "GET", url: "/", headers: { "accept-encoding": "gzip" } });
  assert.equal(rGzip.status, 200);
  assert.equal(rGzip.headers["Content-Encoding"], "gzip");
  assert.ok(gunzipSync(rGzip.body).toString("utf8").includes(origin));

  // 404.html personalizado con status 404
  const r404 = capture({ method: "GET", url: "/no-existe-esta-pagina" });
  assert.equal(r404.status, 404);
  assert.equal(r404.headers["Content-Type"], "text/html; charset=utf-8");
  assert.ok(r404.body.toString("utf8").includes("No encontrada"));
});
