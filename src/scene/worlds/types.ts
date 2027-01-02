import type { WorldContext } from "../stage";

export interface LiveWorld {
  /** Toque en (x, y), en centésimas de radio desde el centro de la uva. */
  interact(x: number, y: number, hit?: Element): void;
  /** La uva se ha abierto. */
  celebrate(): void;
  dispose?(): void;
}

export interface World {
  create(ctx: WorldContext): LiveWorld;
  /** Composición plana equivalente para la tarjeta de Stories. */
  card(rand: () => number): SVGElement[];
}
