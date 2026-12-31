import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canShareCardWithLinkProbe,
  canUseNativeShare,
  createCardWithLinkSharePayload,
  createNativeSharePayload,
  invokeCardWithLinkShare,
  invokeNativeShare,
  isCreatorFormDirty,
  isMobileShareContext,
  SHARE_TEXT,
  SHARE_TITLE,
} from "../src/ui/creatorForm.ts";

import {
  getCardStatusText,
  storyCardWishKey,
} from "../src/ui/storyCard.ts";

const defaults = { material: 0, theme: 1 };

test("isCreatorFormDirty detecta cualquier cambio respecto al estado inicial", () => {
  const cleanState = {
    message: "",
    to: "",
    from: "",
    material: 0,
    theme: 1,
    participate: false,
  };
  assert.equal(isCreatorFormDirty(cleanState, defaults), false);
  assert.equal(
    isCreatorFormDirty({ ...cleanState, message: "Feliz 2027" }, defaults),
    true,
  );
  assert.equal(
    isCreatorFormDirty({ ...cleanState, to: "Ana" }, defaults),
    true,
  );
  assert.equal(
    isCreatorFormDirty({ ...cleanState, from: "Víctor" }, defaults),
    true,
  );
  assert.equal(
    isCreatorFormDirty({ ...cleanState, material: 2 }, defaults),
    true,
  );
  assert.equal(
    isCreatorFormDirty({ ...cleanState, theme: 4 }, defaults),
    true,
  );
  assert.equal(
    isCreatorFormDirty({ ...cleanState, participate: true }, defaults),
    true,
  );
});

test("invokeNativeShare solo invoca navigator.share cuando se dispara explícitamente y clasifica resultados", async () => {
  assert.equal(canUseNativeShare(undefined), false);
  assert.equal(canUseNativeShare({}), false);
  assert.equal(await invokeNativeShare("https://lauvadelasuerte.es/#abc", {}), "unavailable");
  assert.equal(
    await invokeNativeShare("", { async share() {} }),
    "unavailable",
  );

  const calls = [];
  const navOk = {
    async share(data) {
      calls.push(data);
    },
  };
  assert.equal(canUseNativeShare(navOk), true);
  assert.equal(
    await invokeNativeShare("https://lauvadelasuerte.es/#abc", navOk),
    "shared",
  );
  assert.deepEqual(calls, [
    createNativeSharePayload("https://lauvadelasuerte.es/#abc"),
  ]);
  assert.deepEqual(calls[0], {
    title: SHARE_TITLE,
    text: SHARE_TEXT,
    url: "https://lauvadelasuerte.es/#abc",
  });

  const navCancel = {
    async share() {
      const err = new Error("User canceled");
      err.name = "AbortError";
      throw err;
    },
  };
  assert.equal(
    await invokeNativeShare("https://lauvadelasuerte.es/#abc", navCancel),
    "cancelled",
  );

  const navError = {
    async share() {
      throw new Error("NotAllowedError");
    },
  };
  assert.equal(
    await invokeNativeShare("https://lauvadelasuerte.es/#abc", navError),
    "error",
  );
});

test("index.html y browser.ts exponen vaciado del formulario y evitan abrir Web Share automáticamente", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  const creatorMatch = html.match(/<form id="creator"[\s\S]*?<\/form>/);
  assert.ok(creatorMatch, 'Debe existir <form id="creator">');
  assert.match(creatorMatch[0], /type="reset"[\s\S]*?id="clear-form"/);
  assert.match(creatorMatch[0], /type="submit" class="primary"/);

  const shareMatch = html.match(/<dialog id="share"[\s\S]*?<\/dialog>/);
  assert.ok(shareMatch, 'Debe existir <dialog id="share">');
  assert.match(shareMatch[0], /aria-labelledby="share-title"/);
  assert.match(shareMatch[0], /id="native-share"[\s\S]*?hidden/);
  assert.match(shareMatch[0], /id="create-another"/);
  const receiptIdx = shareMatch[0].indexOf('id="receipt"');
  assert.ok(receiptIdx > 0, 'Debe existir #receipt en #share');
  for (const token of [
    'id="sendSocial"',
    'id="link"',
    'id="copy"',
    'id="native-share"',
    'class="share-actions"',
    'class="donate donate-subtle"',
  ]) {
    const idx = shareMatch[0].indexOf(token);
    assert.ok(
      idx > 0 && idx < receiptIdx,
      `${token} debe aparecer antes que #receipt en el diálogo #share`,
    );
  }
  assert.match(shareMatch[0], /<label[^>]*for="withdraw-code"/);
  assert.doesNotMatch(html, /\bon\w+=/i);

  const browserTs = readFileSync(resolve("src/ui/browser.ts"), "utf8");
  const onsubmitMatch = browserTs.match(
    /creator\.onsubmit\s*=\s*async[\s\S]*?share\.showModal\(\);\s*\};/,
  );
  assert.ok(onsubmitMatch, "creator.onsubmit debe terminar abriendo el diálogo #share");
  assert.doesNotMatch(
    onsubmitMatch[0],
    /navigator\.share|invokeNativeShare/,
    "creator.onsubmit no debe disparar Web Share automáticamente",
  );
  assert.match(
    browserTs,
    /nativeShareBtn\.onclick\s*=\s*async[\s\S]*?invokeNativeShare/,
    "Web Share debe dispararse únicamente al pulsar #native-share",
  );
});

test("El proyecto colectivo del 5 de enero de 2027 y Zero Data Retention figuran en #ranking, #about, privacidad.html y README.md", () => {
  const html = readFileSync(resolve("index.html"), "utf8");
  const rankingMatch = html.match(/<div id="ranking"[\s\S]*?<\/div>\s*<div class="hp-field"/);
  assert.ok(rankingMatch, 'Debe existir el bloque #ranking');
  assert.match(rankingMatch[0], /5 de enero de 2027/);
  assert.match(rankingMatch[0], /Zero Data Retention/);
  assert.match(
    rankingMatch[0],
    /Deseo participar en el experimento de fuerza colectiva[\s\S]*?opcional[\s\S]*?anónimos[\s\S]*?más de 14 años/i,
  );

  const aboutMatch = html.match(/<dialog id="about"[\s\S]*?<\/dialog>/);
  assert.ok(aboutMatch, 'Debe existir <dialog id="about">');
  assert.match(aboutMatch[0], /aria-labelledby="about-title"/);
  assert.match(aboutMatch[0], /5 de enero de 2027/);
  assert.match(aboutMatch[0], /Zero Data Retention/);
  assert.match(aboutMatch[0], /pensamiento colectivo/i);

  const privacy = readFileSync(resolve("public/privacidad.html"), "utf8");
  assert.match(privacy, /5 de enero de 2027/);
  assert.match(privacy, /Zero Data Retention/);
  assert.match(privacy, /pensamiento colectivo/i);

  const readmePath = resolve("README.md");
  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, "utf8");
    assert.match(readme, /5 de enero de 2027/);
    assert.match(readme, /Zero Data Retention/);
  }
});

test("La tarjeta 3D y su vista previa están unificadas en creador (#share) y receptor (#result)", () => {
  const wishA = {
    material: 2,
    background: 5,
    to: "Ana",
    from: "Víctor",
    message: "Feliz 2027",
  };
  const wishB = { ...wishA, material: 3 };
  assert.notEqual(storyCardWishKey(wishA), storyCardWishKey(wishB));
  assert.equal(
    storyCardWishKey({ ...wishA, background: undefined }),
    storyCardWishKey({ ...wishA, background: 0 }),
  );
  assert.match(getCardStatusText("loading", "download"), /Descargas/);
  assert.match(getCardStatusText("loading", "gallery"), /Instagram/);
  assert.match(getCardStatusText("success", "download"), /uva-2027-story\.png/);
  assert.match(getCardStatusText("fallbackGallery", "gallery"), /vista previa/i);
  assert.match(getCardStatusText("error"), /No se pudo guardar/);

  const html = readFileSync(resolve("index.html"), "utf8");
  const tplMatch = html.match(
    /<template id="story-card-template">[\s\S]*?<\/template>/,
  );
  assert.ok(tplMatch, 'Debe existir <template id="story-card-template">');
  assert.match(tplMatch[0], /data-card-action="gallery"/);
  assert.match(tplMatch[0], /data-card-action="download"/);
  assert.match(tplMatch[0], /class="story-preview"/);
  assert.match(tplMatch[0], /class="loading-spinner"/);

  const shareMatch = html.match(/<dialog id="share"[\s\S]*?<\/dialog>/);
  assert.ok(shareMatch);
  const shareCardIdx = shareMatch[0].indexOf('id="share-card"');
  const receiptIdx = shareMatch[0].indexOf('id="receipt"');
  assert.ok(
    shareCardIdx > 0 && shareCardIdx < receiptIdx,
    "#share-card debe aparecer dentro de #share antes de #receipt",
  );

  const resultMatch = html.match(/<section hidden id="result"[\s\S]*?<\/section>/);
  assert.ok(resultMatch);
  assert.match(resultMatch[0], /id="result-card"/);

  const browserTs = readFileSync(resolve("src/ui/browser.ts"), "utf8");
  assert.match(browserTs, /mountStoryCard\(el\("share-card"\)/);
  assert.match(browserTs, /mountStoryCard\(el\("result-card"\)/);
  assert.match(browserTs, /shareStoryCard\.render\(w/);
});

test("Compartir en redes adjunta la imagen de la tarjeta junto al enlace cuando el navegador lo admite", async () => {
  const url = "https://lauvadelasuerte.es/uva/#u=3.abc";
  const file = new File([new Uint8Array([137, 80, 78, 71])], "uva-2027-story.png", {
    type: "image/png",
  });

  // 1. Navegador que admite files + title + text (móvil iOS/Android -> WhatsApp, X, Instagram)
  const sharedPayloads = [];
  const navWithFiles = {
    canShare(data) {
      return Array.isArray(data?.files) && data.files.length === 1;
    },
    async share(data) {
      sharedPayloads.push(data);
    },
  };
  assert.equal(canShareCardWithLinkProbe(url, navWithFiles), true);
  assert.deepEqual(createCardWithLinkSharePayload(url, file, navWithFiles), {
    files: [file],
    title: SHARE_TITLE,
    text: `${SHARE_TEXT}\n${url}`,
  });
  assert.equal(await invokeCardWithLinkShare(url, file, navWithFiles), "shared");
  assert.equal(await invokeNativeShare(url, navWithFiles, file), "shared");
  assert.equal(sharedPayloads.length, 2);
  assert.deepEqual(sharedPayloads[0].files, [file]);
  assert.ok(sharedPayloads[0].text.includes(url));

  // 2. Navegador que rechaza title junto con files -> degrada a { files, text }
  const navNoTitleWithFiles = {
    canShare(data) {
      return Array.isArray(data?.files) && !("title" in data) && typeof data?.text === "string";
    },
    async share() {},
  };
  assert.deepEqual(createCardWithLinkSharePayload(url, file, navNoTitleWithFiles), {
    files: [file],
    text: `${SHARE_TEXT}\n${url}`,
  });

  // 3. Navegador sin soporte de archivos -> invokeCardWithLinkShare devuelve unavailable y nativeShare cae a solo enlace
  const linkOnlyCalls = [];
  const navLinkOnly = {
    canShare(data) {
      return !data?.files;
    },
    async share(data) {
      linkOnlyCalls.push(data);
    },
  };
  assert.equal(canShareCardWithLinkProbe(url, navLinkOnly), false);
  assert.equal(await invokeCardWithLinkShare(url, file, navLinkOnly), "unavailable");
  assert.equal(await invokeNativeShare(url, navLinkOnly, file), "shared");
  assert.deepEqual(linkOnlyCalls, [{ title: SHARE_TITLE, text: SHARE_TEXT, url }]);

  // 4. Detección móvil vs escritorio
  assert.equal(isMobileShareContext({ userAgentData: { mobile: true } }), true);
  assert.equal(isMobileShareContext({ userAgentData: { mobile: false } }), false);
  assert.equal(
    isMobileShareContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" }),
    true,
  );
  assert.equal(
    isMobileShareContext(
      { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" },
      () => ({ matches: false }),
    ),
    false,
  );
  assert.equal(
    isMobileShareContext(
      { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" },
      (q) => ({ matches: q === "(pointer: coarse)" }),
    ),
    true,
  );

  // 5. Conexión en browser.ts y social.ts
  const browserTs = readFileSync(resolve("src/ui/browser.ts"), "utf8");
  assert.match(browserTs, /setupSocial\(el\("sendSocial"\),\s*link\.value,\s*socialCardFor\(w\)\)/);
  assert.match(browserTs, /setupSocial\(el\("resend"\),\s*url,\s*socialCardFor\(received\)\)/);
  assert.match(browserTs, /invokeNativeShare\(link\.value,\s*navigator,\s*file\)/);

  const socialTs = readFileSync(resolve("src/ui/social.ts"), "utf8");
  assert.match(socialTs, /invokeCardWithLinkShare/);
  assert.match(socialTs, /supportsCardWithLink:\s*true/);
  assert.match(socialTs, /copyImageToClipboard/);
});
