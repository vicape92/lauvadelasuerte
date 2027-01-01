export interface LocalDateTimeParts {
  readonly dateStr: string;
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function assertIsoDate(dateStr: string): string {
  if (!ISO_DATE_RE.test(dateStr)) {
    throw new Error(`Fecha inválida (esperado YYYY-MM-DD): ${dateStr}`);
  }
  return dateStr;
}

/**
 * Extrae fecha y hora locales en la zona horaria indicada (por defecto Europe/Madrid)
 * usando Intl nativo de Node sin dependencias externas.
 */
export function getLocalDateTimeParts(
  date: Date = new Date(),
  timeZone = "Europe/Madrid",
): LocalDateTimeParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const pick = (type: string): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const rawHour = pick("hour");
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = pick("minute");
  const second = pick("second");

  const dateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { dateStr, year, month, day, hour, minute, second };
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  assertIsoDate(dateStr);
  const [y, m, d] = dateStr.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

/**
 * Comprueba si `dateStr` (YYYY-MM-DD) está dentro de la ventana <= `endDate` (inclusive).
 */
export function isWithinEvaluationWindow(dateStr: string, endDate: string): boolean {
  assertIsoDate(dateStr);
  assertIsoDate(endDate);
  return dateStr <= endDate;
}

/**
 * Convierte una fecha+hora local en `timeZone` a timestamp UTC (ms), manejando CET/CEST.
 */
export function zonedDateTimeToUtcMs(
  dateStr: string,
  hour: number,
  minute: number,
  timeZone = "Europe/Madrid",
): number {
  assertIsoDate(dateStr);
  const [y, m, d] = dateStr.split("-").map(Number);
  const targetWallMs = Date.UTC(y, m - 1, d, hour, minute, 0, 0);

  // Refinamiento en dos pasos para absorber desfases de zona horaria y cambios DST.
  let guess = targetWallMs;
  for (let i = 0; i < 3; i++) {
    const actual = getLocalDateTimeParts(new Date(guess), timeZone);
    const actualWallMs = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      0,
    );
    const diff = targetWallMs - actualWallMs;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

export interface NextRunSchedule {
  readonly runDate: string;
  readonly runHour: number;
  readonly runMinute: number;
  readonly runAtMs: number;
  readonly delayMs: number;
}

/**
 * Calcula la próxima ejecución periódica en `timeZone` hasta `endDate` inclusive:
 * - Con `intervalHours` (por defecto 3, en rango 1..12): franjas alineadas a reloj
 *   local (ej. 00:00, 03:00, 06:00, 09:00, 12:00, 15:00, 18:00, 21:00).
 * - Con `intervalHours >= 24`: una ejecución diaria a `targetHour:targetMinute`.
 * Devuelve `null` si ya no quedan ejecuciones dentro de la ventana.
 */
export function computeNextRun({
  now = new Date(),
  timeZone = "Europe/Madrid",
  intervalHours = 3,
  targetHour = 4,
  targetMinute = 0,
  endDate = "2027-01-05",
}: {
  now?: Date;
  timeZone?: string;
  intervalHours?: number;
  targetHour?: number;
  targetMinute?: number;
  endDate?: string;
} = {}): NextRunSchedule | null {
  assertIsoDate(endDate);
  const nowMs = now.getTime();
  const localNow = getLocalDateTimeParts(now, timeZone);

  if (!isWithinEvaluationWindow(localNow.dateStr, endDate)) {
    return null;
  }

  const safeInterval =
    Number.isInteger(intervalHours) && intervalHours >= 1 && intervalHours <= 24
      ? intervalHours
      : 3;

  const dailySlots: Array<{ hour: number; minute: number }> = [];
  if (safeInterval >= 24) {
    dailySlots.push({ hour: targetHour, minute: targetMinute });
  } else {
    for (let h = 0; h < 24; h += safeInterval) {
      dailySlots.push({ hour: h, minute: targetMinute });
    }
  }

  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const candidateDate =
      dayOffset === 0 ? localNow.dateStr : addDaysToIsoDate(localNow.dateStr, dayOffset);
    if (!isWithinEvaluationWindow(candidateDate, endDate)) {
      return null;
    }
    for (const slot of dailySlots) {
      const candidateMs = zonedDateTimeToUtcMs(
        candidateDate,
        slot.hour,
        slot.minute,
        timeZone,
      );
      if (candidateMs > nowMs) {
        return {
          runDate: candidateDate,
          runHour: slot.hour,
          runMinute: slot.minute,
          runAtMs: candidateMs,
          delayMs: Math.max(0, candidateMs - nowMs),
        };
      }
    }
  }

  return null;
}
