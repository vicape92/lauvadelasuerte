import type * as T from "three";

export type InteractionKind =
  | "sparkle"
  | "clink"
  | "chime"
  | "confetti"
  | "boing"
  | "firework"
  | "frost"
  | "love";

export interface WorldFrame {
  /** Frame delta in seconds (clamped <= 0.05). */
  dt: number;
  /** Elapsed animated time in seconds (frozen when paused/reduced). */
  t: number;
  /** Smoothly damped normalized pointer coordinates (-1..1). */
  pointerX: number;
  pointerY: number;
  /** Instantaneous pointer velocity in normalized units/s. */
  pointerVX: number;
  pointerVY: number;
  /** Pointer projected onto the z=0 focal plane in anchor-local coordinates. */
  localPointerX: number;
  localPointerY: number;
  /** Grape charge progress (0..1) while user holds to open. */
  charge: number;
  /** Smoothed angular impulse transferred from dragging the grape. */
  dragX: number;
  dragY: number;
  /** Whether continuous ambient motion is paused or reduced. */
  still: boolean;
  /** Current viewport aspect ratio (width / height). */
  aspect: number;
  /** Current focal world-space width/height covered by the viewport at z=0. */
  viewW: number;
  viewH: number;
  /** Anchor-local scale factor representing the grape bounding box size. */
  anchorScale: number;
  /** Whether the wish has been revealed (full-screen celebratory layout). */
  revealed: boolean;
}

export interface WorldPalette {
  top: string;
  mid: string;
  bottom: string;
  halo: string;
  accent: string;
  dark: boolean;
  /** 0: lavender aurora, 1: warm silk caustics, 2: starry night, 3: arctic aurora */
  shaderMode: number;
}

export interface ThemeWorld {
  readonly id: number;
  readonly group: T.Group;
  readonly palette: WorldPalette;
  readonly hint: string;
  readonly sound: InteractionKind;
  /** Interactive 3D meshes eligible for pointer raycasting / hover cursor. */
  readonly interactiveObjects: T.Object3D[];
  update(frame: WorldFrame): void;
  /** Triggered when user clicks/taps a 3D motif or open background area. */
  onInteract(localX: number, localY: number, hitObject?: T.Object3D): void;
  /** Triggered when the grape opens / explodes. */
  onCelebrate(): void;
  /** Triggered when switching onto this theme. */
  onEnter(): void;
  dispose(): void;
}

export interface BackdropController {
  setTheme(id: number): void;
  setGrapeDrag(dx: number, dy: number): void;
  setCharge(power: number): void;
  celebrate(): void;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  getHint(id: number): string;
  captureCard(themeId: number, draw: (canvas: HTMLCanvasElement) => void): void;
  resize(): void;
  dispose(): void;
}

export const THEME_HINTS: readonly string[] = [
  "Arrastra la uva · Toca el fondo para crear destellos",
  "Arrastra la uva · Toca las copas para brindar",
  "Arrastra la uva · Toca el reloj para dar una campanada",
  "Arrastra la uva · Toca el fondo para lanzar confeti",
  "Arrastra la uva · Toca la diadema para hacerla vibrar",
  "Arrastra la uva · Toca el cielo para lanzar fuegos",
  "Arrastra la uva · Toca el fondo para agitar la nieve",
  "Arrastra la uva · Toca el fondo para lanzar corazones",
];
