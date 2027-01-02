import { atmosphere } from "./atmosphere";
import {
  createFrameProbe,
  detectDeviceSignals,
  selectPerformanceProfile,
} from "./performance";
import { createContext } from "./stage";
import { box, vars } from "./svg";
import { safeTheme, THEMES, type InteractionKind } from "./themes";
import { WORLDS } from "./worlds";
import type { LiveWorld } from "./worlds/types";
import { shockwave } from "./fx";

export interface BackdropController {
  setTheme(id: number): void;
  setGrapeDrag(dx: number, dy: number): void;
  setCharge(power: number): void;
  celebrate(): void;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
}

interface ActiveWorld {
  readonly id: number;
  readonly el: HTMLElement;
  readonly fx: HTMLElement;
  readonly live: LiveWorld;
}

const UI_SELECTOR =
  "form, dialog, button, a, input, textarea, select, label, .sheet, header, footer, #options, #landing-details";
const CROSSFADE_MS = 700;

const blocked = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest(UI_SELECTOR));
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));

/**
 * Fondo 3D en SVG + CSS. No hay bucle de render: JavaScript solo publica
 * variables (puntero, arrastre, carga) y las transiciones CSS las suavizan.
 */
export function createBackdrop(
  root: HTMLElement,
  fruit: HTMLElement,
  onInteractSound: (kind: InteractionKind) => void,
): BackdropController {
  const profile = selectPerformanceProfile(detectDeviceSignals());
  root.dataset.tier = profile.tier;
  const pointerGlow = box("pointer-glow");
  root.append(pointerGlow);

  let active: ActiveWorld | undefined;
  let paused = false;
  let unit = 150;
  let centerX = 0;
  let centerY = 0;

  // --- Anclaje: el centro de la escena sigue a la uva en cualquier layout ---
  let layoutFrame = 0;
  function layout() {
    layoutFrame = 0;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const rect = fruit.getBoundingClientRect();
    const dark = THEMES[active?.id ?? 0].dark;
    const full = document.body.classList.contains("revealed") || rect.width < 10;
    centerX = full ? w / 2 : rect.left + rect.width / 2;
    centerY = full ? h * 0.52 : rect.top + rect.height * 0.51;
    const size = full
      ? Math.min(w * 0.88, h * 0.72)
      : Math.min(rect.height, rect.width * (dark ? 1.04 : 0.88));
    unit = Math.max(34, size / 3);
    vars(root, {
      cx: centerX.toFixed(1) + "px",
      cy: centerY.toFixed(1) + "px",
      u: unit.toFixed(2) + "px",
    });
  }
  const queueLayout = () => {
    layoutFrame ||= requestAnimationFrame(layout);
  };
  const observer = new ResizeObserver(queueLayout);
  observer.observe(fruit);
  observer.observe(document.body);
  new MutationObserver(queueLayout).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  window.addEventListener("resize", queueLayout, { passive: true });
  window.addEventListener("scroll", queueLayout, { passive: true });

  // --- Cámara: orientación = puntero + impulso del arrastre de la uva ---
  let pointerX = 0;
  let pointerY = 0;
  let pushX = 0;
  let pushY = 0;
  let drag = 0;
  let release = 0;
  let cameraFrame = 0;
  function camera() {
    cameraFrame = 0;
    vars(root, {
      yaw: (pointerX * 13 + pushX).toFixed(2) + "deg",
      pitch: (-pointerY * 10 - pushY).toFixed(2) + "deg",
      gx: (((pointerX + 1) / 2) * window.innerWidth).toFixed(0) + "px",
      gy: (((pointerY + 1) / 2) * window.innerHeight).toFixed(0) + "px",
      look: pointerX.toFixed(3),
      drag: drag.toFixed(1),
    });
  }
  const queueCamera = () => {
    cameraFrame ||= requestAnimationFrame(camera);
  };

  const hitAt = (x: number, y: number) =>
    document
      .elementsFromPoint(x, y)
      .find((el) => active?.el.contains(el) && el.closest(".hit"));

  let hover = false;
  let lastHover = 0;
  function setHover(next: boolean) {
    if (next === hover) return;
    hover = next;
    document.body.classList.toggle("motif-hover", next);
  }
  window.addEventListener(
    "pointermove",
    (e) => {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = (e.clientY / window.innerHeight) * 2 - 1;
      queueCamera();
      if (e.pointerType !== "mouse" || e.timeStamp - lastHover < 90) return;
      lastHover = e.timeStamp;
      setHover(!blocked(e.target) && Boolean(hitAt(e.clientX, e.clientY)));
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", () => {
    pointerX = pointerY = 0;
    queueCamera();
    setHover(false);
  });

  // --- Toques sobre el fondo ---
  let down: { x: number; y: number; at: number } | undefined;
  window.addEventListener(
    "pointerdown",
    (e) => {
      const usable =
        e.isPrimary && (e.pointerType !== "mouse" || e.button === 0) && !blocked(e.target);
      down = usable ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : undefined;
    },
    { passive: true },
  );
  window.addEventListener(
    "pointerup",
    (e) => {
      const from = down;
      down = undefined;
      if (!from || !active || !e.isPrimary) return;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) >= 10) return;
      if (e.timeStamp - from.at >= 420) return;
      const x = ((e.clientX - centerX) / unit) * 100;
      const y = ((e.clientY - centerY) / unit) * 100;
      active.live.interact(x, y, hitAt(e.clientX, e.clientY));
      shockwave(active.fx, x, y, "#ffffff66", 130);
      onInteractSound(THEMES[active.id].sound);
    },
    { passive: true },
  );

  // --- Mundos: solo el activo vive en el DOM ---
  function build(id: number): ActiveWorld {
    const theme = THEMES[id];
    const anchor = box("anchor");
    const field = box("field");
    const fx = box("fx");
    const haze = box("haze");
    const locus = (content: HTMLElement) =>
      box("locus", {}, box("breath", {}, content));
    // Las capas con opacidad animada (haze, fx) no comparten contexto 3D con los
    // sólidos: Chromium recorta esas capas cuando un plano inclinado las cruza.
    const el = box(
      "world",
      {},
      ...atmosphere(id, theme.ambience),
      haze,
      box("space", {}, box("camera", {}, field, locus(anchor))),
      box("space", {}, box("camera", {}, locus(fx))),
    );
    el.dataset.world = String(id);
    const live = WORLDS[id].create(
      createContext({ root: el, anchor, field, haze, fx }, profile, 20270 + id),
    );
    return { id, el, fx, live };
  }

  /** Mide unos segundos tras cada cambio y aligera la escena si no va fluida. */
  let probing = 0;
  function probe() {
    cancelAnimationFrame(probing);
    if (root.dataset.tier === "lite-min" || paused) return;
    const sample = createFrameProbe();
    let last = 0;
    const tick = (now: number) => {
      const verdict = last ? sample(now - last) : undefined;
      last = now;
      if (!verdict) probing = requestAnimationFrame(tick);
      else if (verdict === "slow") root.dataset.tier = "lite-min";
    };
    probing = requestAnimationFrame(tick);
  }

  return {
    setTheme(themeId) {
      const id = safeTheme(themeId);
      if (active?.id === id) return;
      const previous = active;
      active = build(id);
      layout();
      root.insertBefore(active.el, pointerGlow);
      if (previous) {
        previous.live.dispose?.();
        previous.el.classList.add("leaving");
        window.setTimeout(() => previous.el.remove(), CROSSFADE_MS);
      }
      setHover(false);
      window.setTimeout(probe, CROSSFADE_MS + 300);
    },
    setGrapeDrag(dx, dy) {
      drag += dx;
      pushX = clamp(pushX + dx * 0.16, 17);
      pushY = clamp(pushY + dy * 0.12, 12);
      queueCamera();
      clearTimeout(release);
      release = window.setTimeout(() => {
        pushX = pushY = 0;
        queueCamera();
      }, 180);
    },
    setCharge(power) {
      vars(root, { charge: Math.max(0, Math.min(1, power)).toFixed(3) });
    },
    celebrate() {
      layout();
      active?.live.celebrate();
      if (active) shockwave(active.fx, 0, 0, "#ffffff88", 420);
    },
    setPaused(next) {
      paused = next;
      document.body.dataset.motion = next ? "paused" : "running";
    },
    isPaused: () => paused,
  };
}
