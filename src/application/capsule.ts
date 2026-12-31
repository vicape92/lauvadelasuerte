import { validateWish, type Wish } from "../domain/wish.ts";
import type { CapsuleActions, CapsulePorts } from "./ports.ts";

type Session =
  | { mode: "creator"; wish?: Wish }
  | { mode: "closed" | "revealed"; wish: Wish };

export function capsule(ports: CapsulePorts): CapsuleActions {
  let state: Session = { mode: "creator" };
  let revision = 0;
  return {
    async create(draft) {
      const current = revision;
      const wish = validateWish(draft);
      const url = ports.links.absolute(await ports.codec.encode(wish));
      if (revision === current && state.mode === "creator") {
        state = { mode: "creator", wish };
      }
      return url;
    },
    async receive(hash) {
      const current = ++revision;
      state = { mode: "creator" };
      if (!hash) return { mode: "creator", invalid: false };
      try {
        const wish = validateWish(await ports.codec.decode(hash));
        if (revision !== current) return { mode: "creator", invalid: false };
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
    async saveCard(mode) {
      if (state.mode === "closed")
        throw Error("Abre la uva antes de compartir la tarjeta");
      if (!state.wish)
        throw Error("Crea o abre una uva antes de compartir la tarjeta");
      if (mode === undefined) await ports.cards.share(state.wish);
      else await ports.cards.share(state.wish, mode);
    },
  };
}
