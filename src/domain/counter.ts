export const MAX_COUNTER_VALUE = 999_999_999;

/**
 * Parsea un entero no negativo acotado (p. ej. el valor base desde .env).
 * Devuelve 0 ante valores vacíos, negativos o malformados.
 */
export function parseCounterBase(raw: unknown): number {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 0 && raw <= MAX_COUNTER_VALUE
      ? raw
      : 0;
  }
  if (typeof raw !== "string") return 0;
  const trimmed = raw.trim();
  if (!/^\d{1,9}$/.test(trimmed)) return 0;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed <= MAX_COUNTER_VALUE
    ? parsed
    : 0;
}

/**
 * Suma de forma segura el valor base configurado y el contador real almacenado.
 */
export function computeTotalGrapes(base: unknown, realCount: unknown): number {
  const safeBase = parseCounterBase(base);
  const safeReal =
    typeof realCount === "number" &&
    Number.isSafeInteger(realCount) &&
    realCount >= 0
      ? realCount
      : 0;
  return safeBase + safeReal;
}

/**
 * Formatea el contador en español con separador de miles.
 */
export function formatGrapeCount(total: number): string {
  const safe =
    Number.isFinite(total) && total >= 0 ? Math.trunc(total) : 0;
  try {
    return new Intl.NumberFormat("es-ES").format(safe);
  } catch {
    return String(safe);
  }
}

export function grapeCountLabel(total: number): string {
  return total === 1 ? "uva creada" : "uvas creadas";
}
