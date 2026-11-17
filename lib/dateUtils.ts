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

/** Calendar boundaries are always Berlin-based, also when Vercel runs in UTC. */
export const APP_TIME_ZONE = "Europe/Berlin";

const pad2 = (value: number) => String(value).padStart(2, "0");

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
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** The current calendar date in Germany, regardless of the server's timezone. */
export function todayKey(now: Date = new Date()): string {
  const { year, month, day } = zonedParts(now);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Shift a YYYY-MM-DD calendar day without local-time DST arithmetic. */
export function addDaysToKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** UTC instant corresponding to 00:00 in Berlin on a given calendar day. */
export function startOfDayUtc(dateKey: string): Date {
  const guess = new Date(`${dateKey}T00:00:00Z`);
  const local = zonedParts(guess);
  const offset =
    Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) -
    guess.getTime();
  return new Date(guess.getTime() - offset);
}

/** Time-of-day displayed for German users, independent of server settings. */
export function formatTimeInAppZone(iso: string): string {
  return new Date(iso).toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}
