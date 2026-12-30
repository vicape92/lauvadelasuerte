import type { Wish } from "../domain/wish.ts";

export interface CapsuleActions {
  create(draft: Wish): string;
  receive(
    hash: string,
  ): { mode: "creator"; invalid: boolean } | { mode: "closed"; wish: Wish };
  reveal(): Wish | undefined;
  saveCard(): Promise<void>;
}

export interface CapsulePorts {
  codec: { encode(wish: Wish): string; decode(hash: string): Wish };
  links: { absolute(fragment: string): string };
  effects: { open(): void };
  cards: { share(wish: Wish): Promise<void> };
}
