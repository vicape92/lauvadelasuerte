import { capsule } from "./application/capsule";
import { mount } from "./ui/browser";
import {
  storyCardWishKey,
  type CardPreviewBridge,
} from "./ui/storyCard";
import type { BackdropController } from "./scene/backdropTypes";
import type { Wish } from "./domain/wish";
import * as sound from "./audio";
import * as codec from "./adapters/urlCodec";
import {
  canShareImageFile,
  makeCard,
  shareCard,
} from "./adapters/cardGenerator";

type SceneController = ReturnType<typeof import("./scene").scene>;

let model: SceneController | undefined;
let backdrop: BackdropController | undefined;

// Cache the generated 3D Story PNG per wish so iOS/Android Web Share
// fires synchronously on tap (preserving user activation) and repeated saves are instant.
let cachedKey = "";
let cachedFile: File | undefined;
let cachedUrl: string | undefined;
let pendingKey = "";
let pendingCard: Promise<File> | undefined;

function clearCardCache() {
  cachedKey = "";
  cachedFile = undefined;
  pendingKey = "";
  pendingCard = undefined;
  if (cachedUrl) {
    URL.revokeObjectURL(cachedUrl);
    cachedUrl = undefined;
  }
}

async function getOrCreateCardFile(wish: Wish): Promise<File> {
  const key = storyCardWishKey(wish);
  if (cachedFile && cachedKey === key) return cachedFile;
  if (pendingCard && pendingKey === key) return pendingCard;
  pendingKey = key;
  model?.set(wish.material, wish.message);
  const task = makeCard(wish, model?.capture, backdrop?.captureCard).then(
    (file) => {
      if (pendingKey === key) {
        if (cachedUrl) URL.revokeObjectURL(cachedUrl);
        cachedKey = key;
        cachedFile = file;
        cachedUrl = URL.createObjectURL(file);
        pendingCard = undefined;
      }
      return file;
    },
    (err) => {
      if (pendingKey === key) pendingCard = undefined;
      throw err;
    },
  );
  pendingCard = task;
  return task;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string" ? resolve(reader.result) : reject(Error("DATA_URL"));
    reader.onerror = () => reject(reader.error ?? Error("DATA_URL"));
    reader.readAsDataURL(file);
  });
}

const cardPreview: CardPreviewBridge = {
  supportsGalleryShare: canShareImageFile(),
  getCachedFile(wish) {
    return cachedFile && cachedKey === storyCardWishKey(wish)
      ? cachedFile
      : undefined;
  },
  prepareFile(wish) {
    return getOrCreateCardFile(wish);
  },
  async prepare(wish) {
    await getOrCreateCardFile(wish);
    return cachedUrl ?? "";
  },
  async prepareDataUrl(wish) {
    const file = await getOrCreateCardFile(wish);
    return fileToDataUrl(file);
  },
  clear: clearCardCache,
};

const app = capsule({
  codec,
  links: {
    absolute: (fragment) => location.origin + "/uva/" + fragment,
  },
  effects: {
    open() {
      sound.pop();
      model?.explode();
      backdrop?.celebrate();
    },
  },
  cards: {
    async share(wish, mode) {
      const key = storyCardWishKey(wish);
      // Use already-cached file immediately without awaiting if pre-generated
      const file =
        cachedFile && cachedKey === key
          ? cachedFile
          : await getOrCreateCardFile(wish);
      await shareCard(file, mode ?? "download");
    },
  },
});

const ui = mount(app, cardPreview);

// Carga diferida del motor 3D (Three.js) tras el primer pintado para mejorar LCP e INP.
requestAnimationFrame(() => {
  void (async () => {
    let loadedModel: SceneController | undefined;
    let loadedBackdrop: BackdropController | undefined;
    try {
      const [sceneMod, backdropMod] = await Promise.all([
        import("./scene"),
        import("./scene/backdrop"),
      ]);
      try {
        loadedModel = sceneMod.scene(document.querySelector<HTMLCanvasElement>("#view")!);
      } catch (error) {
        console.warn(error);
      }
      try {
        const backdropCanvas = document.querySelector<HTMLCanvasElement>("#backdrop");
        const fruitEl = document.getElementById("fruit");
        if (backdropCanvas && fruitEl) {
          loadedBackdrop = backdropMod.createBackdrop(backdropCanvas, fruitEl, {
            onInteractSound: sound.interact,
            onContextLost: () => ui.activate2DFallback(),
          });
        }
      } catch (error) {
        console.warn(error);
      }
    } catch (error) {
      console.warn(error);
    }
    model = loadedModel;
    backdrop = loadedBackdrop;
    ui.attach3D(loadedModel, loadedBackdrop);
  })();
});

