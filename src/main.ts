import { capsule } from "./application/capsule";
import { mount } from "./ui/browser";
import { scene } from "./scene";
import { createBackdrop } from "./scene/backdrop";
import type { BackdropController } from "./scene/backdropTypes";
import * as sound from "./audio";
import * as codec from "./adapters/urlCodec";
import { makeCard, shareCard } from "./adapters/cardGenerator";

let model: ReturnType<typeof scene> | undefined;
let backdrop: BackdropController | undefined;
try {
  model = scene(document.querySelector<HTMLCanvasElement>("#view")!);
} catch (error) {
  console.warn(error);
}
let onBackdropContextLost: (() => void) | undefined;
try {
  const backdropCanvas = document.querySelector<HTMLCanvasElement>("#backdrop");
  const fruitEl = document.getElementById("fruit");
  if (backdropCanvas && fruitEl) {
    backdrop = createBackdrop(backdropCanvas, fruitEl, {
      onInteractSound: sound.interact,
      onContextLost: () => onBackdropContextLost?.(),
    });
  }
} catch (error) {
  console.warn(error);
}
const app = capsule({
  codec,
  links: {
    absolute: (fragment) => location.origin + location.pathname + fragment,
  },
  effects: {
    open() {
      sound.pop();
      model?.explode();
      backdrop?.celebrate();
    },
  },
  cards: {
    async share(wish) {
      await shareCard(
        await makeCard(wish, model?.capture, backdrop?.captureCard),
      );
    },
  },
});
onBackdropContextLost = mount(app, model, backdrop);
