const REVOLUT_URL_RE =
  /^https:\/\/(?:www\.)?revolut\.me\/([a-z0-9][a-z0-9._-]{1,62})(?:\/([a-z]{3}\d{1,6}(?:\.\d{1,2})?))?\/?$/i;

const PLACEHOLDER_HANDLES = new Set(["tu_usuario", "usuario", "your_username"]);

/**
 * Valida y normaliza una URL pública de Revolut.me.
 * Devuelve la URL canónica (https://revolut.me/<usuario>[/<moneda><importe>]) o "" si es inválida.
 */
export function normalizeRevolutUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return "";

  const match = REVOLUT_URL_RE.exec(trimmed);
  if (!match) return "";

  const [, handle, amount] = match;
  if (handle.includes("..") || handle.endsWith(".")) return "";

  const lowerHandle = handle.toLowerCase();
  if (
    PLACEHOLDER_HANDLES.has(lowerHandle) ||
    lowerHandle.includes("tu_usuario")
  ) {
    return "";
  }

  return amount
    ? `https://revolut.me/${handle}/${amount.toLowerCase()}`
    : `https://revolut.me/${handle}`;
}
