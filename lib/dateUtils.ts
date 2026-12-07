/**
 * Tages-Key (YYYY-MM-DD) aus LOKALER Zeit — niemals toISOString() dafür verwenden:
 * das liefert das UTC-Datum und ist in Deutschland zwischen 0 und 2 Uhr der Vortag.
 */
export function localDateKey(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Neues Date um n Tage verschoben (lokale Zeit). */
export function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

// ---------------------------------------------------------------------------
// Zeitzonenfeste Helfer (Audit TASK-004): rechnen immer in Europe/Berlin,
// egal in welcher Zeitzone der Server läuft (Vercel = UTC).

export const APP_TIME_ZONE = "Europe/Berlin";

function zonedParts(instant: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Datum (YYYY-MM-DD) in der App-Zeitzone, unabhängig von der Server-Zeitzone. */
export function todayKey(now: Date = new Date()): string {
  const p = zonedParts(now);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Tages-Key um n Tage verschoben. */
export function addDaysToKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** UTC-Zeitpunkt von 00:00 Uhr App-Zeitzone am Tag dateKey. */
export function startOfDayUtc(dateKey: string): Date {
  const guess = new Date(`${dateKey}T00:00:00Z`);
  const p = zonedParts(guess);
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess.getTime();
  return new Date(guess.getTime() - offset);
}

/** Uhrzeit HH:MM in der App-Zeitzone. */
export function formatTimeInAppZone(iso: string): string {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: APP_TIME_ZONE });
}
