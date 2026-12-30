import type { Wish } from "../domain/wish.ts";

export interface CapsuleActions {
  create(draft: Wish): Promise<string>;
  receive(
    hash: string,
  ): Promise<{ mode: "creator"; invalid: boolean } | { mode: "closed"; wish: Wish }>;
  reveal(): Wish | undefined;
  saveCard(): Promise<void>;
}

export interface CapsulePorts {
  codec: { encode(wish: Wish): Promise<string>; decode(hash: string): Promise<Wish> };
  links: { absolute(fragment: string): string };
  effects: { open(): void };
  cards: { share(wish: Wish): Promise<void> };
}
