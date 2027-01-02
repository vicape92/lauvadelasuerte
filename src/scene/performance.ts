export type PerformanceTier = "lite" | "balanced" | "high";

export interface PerformanceProfile {
  readonly tier: PerformanceTier;
  /** Multiplicador del número de piezas animadas (cada una es una capa). */
  readonly particleScale: number;
  /** Láminas apiladas que dan volumen a cada sólido extruido. */
  readonly slices: number;
}

export interface DeviceSignals {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  coarsePointer?: boolean;
  saveData?: boolean;
  maxViewportDim?: number;
}

export function selectPerformanceProfile(
  signals: DeviceSignals,
): PerformanceProfile {
  const cores = signals.hardwareConcurrency ?? 4;
  const mem = signals.deviceMemory ?? 4;
  const coarse = Boolean(signals.coarsePointer);
  const smallScreen = (signals.maxViewportDim ?? 1280) <= 920;

  if (
    signals.saveData ||
    mem <= 3 ||
    cores <= 2 ||
    (cores <= 4 && (coarse || smallScreen))
  ) {
    return Object.freeze({ tier: "lite", particleScale: 0.48, slices: 3 });
  }
  if (coarse || smallScreen || mem <= 6 || cores <= 6) {
    return Object.freeze({ tier: "balanced", particleScale: 0.72, slices: 5 });
  }
  return Object.freeze({ tier: "high", particleScale: 1, slices: 7 });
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
    maxViewportDim: Math.max(window.innerWidth || 0, window.innerHeight || 0),
  };
}

/** Escala un recuento respetando un mínimo visual. */
export function scaledCount(base: number, scale: number, min = 4): number {
  return Math.max(min, Math.round(base * scale));
}

/**
 * Sonda breve de fluidez. Devuelve undefined mientras mide y después si el
 * dispositivo sostiene la escena; los picos aislados (cambio de pestaña) no cuentan.
 */
export function createFrameProbe(frames = 70, budgetMs = 28) {
  let seen = 0;
  let total = 0;
  return (deltaMs: number): "smooth" | "slow" | undefined => {
    if (deltaMs > 0 && deltaMs <= 120) {
      seen++;
      total += deltaMs;
    }
    if (seen < frames) return undefined;
    return total / seen > budgetMs ? "slow" : "smooth";
  };
}
