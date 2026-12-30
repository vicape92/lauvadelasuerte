import { capsule } from "./application/capsule";
import { mount } from "./ui/browser";
import { scene } from "./scene";
import * as sound from "./audio";
import * as codec from "./adapters/urlCodec";
import { makeCard, shareCard } from "./adapters/cardGenerator";

let model: ReturnType<typeof scene> | undefined;
try {
  model = scene(document.querySelector<HTMLCanvasElement>("#view")!);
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
    },
  },
  cards: {
    async share(wish) {
      await shareCard(await makeCard(wish, model?.capture));
    },
  },
});
mount(app, model);
