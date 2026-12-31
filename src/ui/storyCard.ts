import type { CardDeliveryMode } from "../application/ports.ts";
import type { Wish } from "../domain/wish.ts";

export interface CardPreviewBridge {
  readonly supportsGalleryShare: boolean;
  getCachedFile(wish: Wish): File | undefined;
  prepareFile(wish: Wish): Promise<File>;
  prepare(wish: Wish): Promise<string>;
  prepareDataUrl(wish: Wish): Promise<string>;
  clear(): void;
}

export type CardStatusKind =
  | "loading"
  | "fallbackGallery"
  | "success"
  | "error";

export function storyCardWishKey(wish: Wish): string {
  return `${wish.material}|${wish.background ?? 0}|${wish.to}|${wish.from}|${wish.message}`;
}

export function getCardStatusText(
  kind: CardStatusKind,
  mode: CardDeliveryMode = "download",
): string {
  if (kind === "loading") {
    return mode === "gallery"
      ? "Preparando tu tarjeta 3D para compartir en Instagram…"
      : "Guardando tu tarjeta 3D en Descargas…";
  }
  if (kind === "fallbackGallery") {
    return "Pulsa «Guardar en Descargas» o mantén pulsada la vista previa para guardarla en tu Galería y subirla a tu Story de Instagram.";
  }
  if (kind === "success") {
    return mode === "gallery"
      ? "Elige Instagram Stories para compartirla o «Guardar imagen» para guardarla en tu Galería."
      : "Imagen guardada en Descargas (uva-2027-story.png). Ya puedes subirla a tu historia de Instagram.";
  }
  return "No se pudo guardar la tarjeta. Vuelve a intentarlo.";
}

export interface StoryCardDeps {
  cardPreview?: CardPreviewBridge;
  saveCard(mode: CardDeliveryMode): Promise<void>;
  notify(message: string): void;
}

export interface StoryCardController {
  showLoading(): void;
  render(wish: Wish, options?: { delayMs?: number; force?: boolean }): void;
  clear(): void;
  focusPrimary(options?: FocusOptions): void;
  getWish(): Wish | undefined;
}

function loadImage(img: HTMLImageElement, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    img.onload = () => {
      const done = () => resolve();
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
    };
    img.onerror = () => reject(Error("IMG_LOAD"));
    img.src = src;
  });
}

export function mountStoryCard(
  container: HTMLElement,
  deps: StoryCardDeps,
): StoryCardController {
  const template = document.querySelector<HTMLTemplateElement>(
    "#story-card-template",
  )!;
  container.replaceChildren(template.content.cloneNode(true));

  const galleryBtn = container.querySelector<HTMLButtonElement>(
    '[data-card-action="gallery"]',
  )!;
  const downloadBtn = container.querySelector<HTMLButtonElement>(
    '[data-card-action="download"]',
  )!;
  const statusEl = container.querySelector<HTMLElement>(".story-status");
  const previewEl = container.querySelector<HTMLElement>(".story-preview");
  const loaderEl = container.querySelector<HTMLElement>(".story-preview-loader");
  const imgEl = container.querySelector<HTMLImageElement>(".story-preview img");

  let activeWish: Wish | undefined;
  let renderedKey = "";
  let previewTimer = 0;
  let renderToken = 0;
  let saving = false;

  function showLoading() {
    renderedKey = "";
    if (!deps.cardPreview || !previewEl || !imgEl) return;
    previewEl.hidden = false;
    if (loaderEl) loaderEl.hidden = false;
    imgEl.hidden = true;
    imgEl.onload = null;
    imgEl.onerror = null;
    imgEl.removeAttribute("src");
  }

  async function renderNow(wish: Wish, token: number) {
    if (!deps.cardPreview || !previewEl || !imgEl) return;
    const key = storyCardWishKey(wish);
    if (renderedKey === key && !imgEl.hidden && imgEl.src) return;
    showLoading();
    try {
      const blobUrl = await deps.cardPreview.prepare(wish);
      if (token !== renderToken || !blobUrl) return;
      try {
        await loadImage(imgEl, blobUrl);
      } catch {
        // Fallback a data: URL si un proxy o navegador bloquea blob: en <img>
        if (token !== renderToken) return;
        const dataUrl = await deps.cardPreview.prepareDataUrl(wish);
        if (token !== renderToken || !dataUrl) return;
        await loadImage(imgEl, dataUrl);
      }
      if (token !== renderToken) return;
      renderedKey = key;
      if (loaderEl) loaderEl.hidden = true;
      imgEl.hidden = false;
    } catch {
      if (token !== renderToken) return;
      previewEl.hidden = true;
    }
  }

  function render(
    wish: Wish,
    options: { delayMs?: number; force?: boolean } = {},
  ) {
    activeWish = wish;
    if (statusEl) statusEl.textContent = "";
    const key = storyCardWishKey(wish);
    if (
      !options.force &&
      renderedKey === key &&
      previewEl &&
      imgEl &&
      !imgEl.hidden &&
      imgEl.src
    ) {
      previewEl.hidden = false;
      return;
    }
    window.clearTimeout(previewTimer);
    const token = ++renderToken;
    showLoading();
    const delayMs = options.delayMs ?? 0;
    if (delayMs > 0) {
      previewTimer = window.setTimeout(() => {
        if (token === renderToken) void renderNow(wish, token);
      }, delayMs);
    } else {
      void renderNow(wish, token);
    }
  }

  function clear() {
    window.clearTimeout(previewTimer);
    renderToken += 1;
    activeWish = undefined;
    renderedKey = "";
    if (statusEl) statusEl.textContent = "";
    if (previewEl) previewEl.hidden = true;
    if (loaderEl) loaderEl.hidden = false;
    if (imgEl) {
      imgEl.hidden = true;
      imgEl.onload = null;
      imgEl.onerror = null;
      imgEl.removeAttribute("src");
    }
  }

  async function handleAction(
    mode: CardDeliveryMode,
    trigger: HTMLButtonElement,
  ) {
    if (saving) return;
    saving = true;
    trigger.setAttribute("aria-busy", "true");
    if (statusEl) statusEl.textContent = getCardStatusText("loading", mode);
    try {
      if (
        mode === "gallery" &&
        deps.cardPreview &&
        !deps.cardPreview.supportsGalleryShare
      ) {
        if (activeWish && renderedKey !== storyCardWishKey(activeWish)) {
          window.clearTimeout(previewTimer);
          const token = ++renderToken;
          await renderNow(activeWish, token);
        }
        previewEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        if (statusEl) {
          statusEl.textContent = getCardStatusText("fallbackGallery", mode);
        }
        return;
      }
      await deps.saveCard(mode);
      if (activeWish && renderedKey !== storyCardWishKey(activeWish)) {
        window.clearTimeout(previewTimer);
        const token = ++renderToken;
        void renderNow(activeWish, token);
      }
      if (statusEl) statusEl.textContent = getCardStatusText("success", mode);
    } catch {
      const msg = getCardStatusText("error", mode);
      if (statusEl) statusEl.textContent = msg;
      deps.notify(msg);
    } finally {
      saving = false;
      trigger.removeAttribute("aria-busy");
    }
  }

  galleryBtn.onclick = () => void handleAction("gallery", galleryBtn);
  downloadBtn.onclick = () => void handleAction("download", downloadBtn);

  return {
    showLoading,
    render,
    clear,
    focusPrimary(options?: FocusOptions) {
      galleryBtn.focus(options);
    },
    getWish() {
      return activeWish;
    },
  };
}
