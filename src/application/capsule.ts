import { validateWish, type Wish } from "../domain/wish.ts";
import type { CapsuleActions, CapsulePorts } from "./ports.ts";

type Session =
  { mode: "creator" } | { mode: "closed" | "revealed"; wish: Wish };

export function capsule(ports: CapsulePorts): CapsuleActions {
  let state: Session = { mode: "creator" };
  return {
    create(draft) {
      const wish = validateWish(draft);
      return ports.links.absolute(ports.codec.encode(wish));
    },
    receive(hash) {
      state = { mode: "creator" };
      if (!hash) return { mode: "creator", invalid: false };
      try {
        const wish = validateWish(ports.codec.decode(hash));
        state = { mode: "closed", wish };
        return { mode: "closed", wish };
      } catch {
        return { mode: "creator", invalid: true };
      }
    },
    reveal() {
      if (state.mode !== "closed") return;
      const { wish } = state;
      state = { mode: "revealed", wish };
      ports.effects.open();
      return wish;
    },
    async saveCard() {
      if (state.mode !== "revealed")
        throw Error("Abre la uva antes de compartir la tarjeta");
      await ports.cards.share(state.wish);
    },
  };
}
