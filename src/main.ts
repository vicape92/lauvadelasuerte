import { capsule } from "./application/capsule";
import { mount } from "./ui/browser";
import {
  storyCardWishKey,
  type CardPreviewBridge,
} from "./ui/storyCard";
import { createBackdrop } from "./scene/backdrop";
import { installDefs } from "./scene/defs";
import { createGrape } from "./scene/grape";
import "./scene/scene.css";
import type { Wish } from "./domain/wish";
import * as sound from "./audio";
import * as codec from "./adapters/urlCodec";
import {
  canShareImageFile,
  makeCard,
  shareCard,
} from "./adapters/cardGenerator";

const byId = (id: string) => document.getElementById(id)!;
installDefs();
const model = createGrape(byId("view"));
const backdrop = createBackdrop(byId("backdrop"), byId("fruit"), sound.interact);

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
  const task = makeCard(wish).then(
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
      model.explode();
      backdrop.celebrate();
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

mount(app, model, backdrop, cardPreview);
