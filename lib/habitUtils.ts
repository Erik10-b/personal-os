import { addDaysToKey, todayKey } from "@/lib/dateUtils";

export function getLastNDays(n: number): string[] {
  const today = todayKey();
  return Array.from({ length: n }, (_, index) => addDaysToKey(today, index - (n - 1)));
}

/** Alle Tage des aktuellen Kalendermonats, vom 1. bis heute (keine zukünftigen Tage). Für Statistiken/Trends. */
export function getCurrentMonthDays(): string[] {
  const today = todayKey();
  const prefix = today.slice(0, 8);
  const count = Number(today.slice(8, 10));
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, "0")}`);
}

/** Alle Tage des aktuellen Kalendermonats, vom 1. bis zum letzten Tag (inkl. zukünftiger Tage). Für die Matrix-Anzeige. */
export function getCurrentMonthAllDays(): string[] {
  const today = todayKey();
  const [year, month] = today.split("-").map(Number);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = today.slice(0, 8);
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, "0")}`);
}

/** Heutiges Datum als YYYY-MM-DD (lokale Zeit). */
export function getTodayKey(): string {
  return todayKey();
}
