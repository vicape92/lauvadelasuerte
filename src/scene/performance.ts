export type PerformanceTier = "lite" | "balanced" | "high";

export interface PerformanceProfile {
  readonly tier: PerformanceTier;
  /** Maximum WebGL pixel ratio allowed for the full-screen backdrop. */
  readonly maxBackdropDpr: number;
  /** Maximum WebGL pixel ratio allowed for the hero grape canvas. */
  readonly maxGrapeDpr: number;
  /** Whether to enable MSAA antialiasing on the full-screen backdrop. */
  readonly backdropAntialias: boolean;
  /** Multiplier for particle / instanced mesh counts (0.45..1.0). */
  readonly particleScale: number;
  /** Multiplier for procedural geometry tessellation detail (0.55..1.0). */
  readonly detailScale: number;
  /** Target frame interval in ms (e.g. 0 = native 60Hz, 33 = ~30fps cap for extreme lite). */
  readonly minFrameMs: number;
  /** Whether to include the extra dynamic cursor PointLight. */
  readonly cursorLight: boolean;
  /** Whether to include the secondary rim DirectionalLight. */
  readonly rimLight: boolean;
  /** Minimum ms between mouse hover raycasts. */
  readonly hoverRaycastMs: number;
}

export interface DeviceSignals {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  coarsePointer?: boolean;
  saveData?: boolean;
  reducedMotion?: boolean;
  maxViewportDim?: number;
  gpuRenderer?: string;
}

const LOW_END_GPU_RE =
  /swiftshader|llvmpipe|software|mali-g3|mali-g5|mali-4|mali-t|adreno\s*\(tm\)\s*[3456][0123]\d|powervr|immortalis.*mc1|intel.*uhd\s*600|intel.*hd\s*(400|500)/i;

export function selectPerformanceProfile(
  signals: DeviceSignals,
): PerformanceProfile {
  const cores = signals.hardwareConcurrency ?? 4;
  const mem = signals.deviceMemory ?? 4;
  const coarse = Boolean(signals.coarsePointer);
  const saveData = Boolean(signals.saveData);
  const smallScreen = (signals.maxViewportDim ?? 1280) <= 920;
  const weakGpu = Boolean(
    signals.gpuRenderer && LOW_END_GPU_RE.test(signals.gpuRenderer),
  );

  // Classify entry-level smartphones & low-power laptops into "lite"
  const isLite =
    saveData ||
    weakGpu ||
    mem <= 3 ||
    cores <= 4 && (coarse || smallScreen) ||
    cores <= 2;

  if (isLite) {
    return Object.freeze({
      tier: "lite",
      maxBackdropDpr: 1,
      maxGrapeDpr: 1.5,
      backdropAntialias: false,
      particleScale: 0.48,
      detailScale: 0.58,
      minFrameMs: 0,
      cursorLight: false,
      rimLight: false,
      hoverRaycastMs: 140,
    });
  }

  // Mid-range mobile devices or modest desktop laptops -> "balanced"
  const isBalanced = coarse || smallScreen || mem <= 6 || cores <= 6;
  if (isBalanced) {
    return Object.freeze({
      tier: "balanced",
      maxBackdropDpr: 1.35,
      maxGrapeDpr: 1.75,
      backdropAntialias: true,
      particleScale: 0.72,
      detailScale: 0.78,
      minFrameMs: 0,
      cursorLight: false,
      rimLight: true,
      hoverRaycastMs: 95,
    });
  }

  return Object.freeze({
    tier: "high",
    maxBackdropDpr: 1.75,
    maxGrapeDpr: 2,
    backdropAntialias: true,
    particleScale: 1,
    detailScale: 1,
    minFrameMs: 0,
    cursorLight: true,
    rimLight: true,
    hoverRaycastMs: 75,
  });
}

export function detectDeviceSignals(): DeviceSignals {
  if (typeof window === "undefined") return {};
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return {
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
    coarsePointer: window.matchMedia?.("(pointer: coarse)").matches,
    saveData: nav.connection?.saveData,
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)")
      .matches,
    maxViewportDim: Math.max(window.innerWidth || 0, window.innerHeight || 0),
  };
}

/**
 * Runtime FPS governor that smoothly steps down backdrop pixelRatio when
 * sustained frame times exceed budget on busy/throttled low-end phones.
 */
export function createAdaptiveDprGovernor(
  initialDpr: number,
  minDpr = 0.75,
) {
  let currentDpr = Math.max(minDpr, initialDpr);
  let emaFrameMs = 16.6;
  let slowAccumMs = 0;
  let fastAccumMs = 0;

  return {
    get dpr() {
      return currentDpr;
    },
    /**
     * Feed the measured frame delta in ms. Returns a new pixelRatio if a step
     * adjustment should be applied, otherwise undefined.
     */
    sample(deltaMs: number): number | undefined {
      // Ignore single-frame spikes (e.g. tab switch or theme lazy-build)
      if (deltaMs <= 0 || deltaMs > 120) return undefined;
      emaFrameMs = emaFrameMs * 0.9 + deltaMs * 0.1;

      if (emaFrameMs > 28) {
        slowAccumMs += deltaMs;
        fastAccumMs = 0;
        if (slowAccumMs >= 1200 && currentDpr > minDpr + 0.01) {
          slowAccumMs = 0;
          currentDpr = Math.max(minDpr, +(currentDpr - 0.25).toFixed(2));
          return currentDpr;
        }
      } else if (emaFrameMs < 19) {
        fastAccumMs += deltaMs;
        slowAccumMs = 0;
        if (fastAccumMs >= 4500 && currentDpr < initialDpr - 0.01) {
          fastAccumMs = 0;
          currentDpr = Math.min(initialDpr, +(currentDpr + 0.15).toFixed(2));
          return currentDpr;
        }
      } else {
        slowAccumMs = Math.max(0, slowAccumMs - deltaMs * 0.5);
        fastAccumMs = 0;
      }
      return undefined;
    },
  };
}

/** Scale an integer count cleanly while enforcing a safe visual minimum. */
export function scaledCount(base: number, scale: number, min = 4): number {
  return Math.max(min, Math.round(base * scale));
}
