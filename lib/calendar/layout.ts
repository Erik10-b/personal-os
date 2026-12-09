import { addDaysToKey, APP_TIME_ZONE, startOfDayUtc, todayKey } from "@/lib/dateUtils";
import type { EventRow } from "@/lib/types";

/**
 * Reine Layout-Berechnung für die Wochen- und Tagesansicht (components/events/TimeGridView.tsx).
 * Alles in Europe/Berlin, unabhängig von der Zeitzone des Browsers oder Servers.
 * Das Raster zeigt Wanduhrzeit: An Umstellungstagen (29.03. / 25.10.) steht 10:00 trotzdem bei 10:00.
 */

export const GRID_START_HOUR = 6;
export const GRID_END_HOUR = 24;
export const HOUR_PX = 48;
export const MIN_BLOCK_PX = 20;
export const DEFAULT_DURATION_MIN = 30;
export const GRID_HEIGHT_PX = (GRID_END_HOUR - GRID_START_HOUR) * HOUR_PX;

const GRID_START_MIN = GRID_START_HOUR * 60;
const GRID_END_MIN = GRID_END_HOUR * 60;
const MS_PER_MIN = 60_000;
/** Mindestdauer in Minuten, die ein Block optisch belegt (für die Überlappungsprüfung). */
const MIN_BLOCK_MIN = (MIN_BLOCK_PX / HOUR_PX) * 60;

export interface TimedBlock {
  event: EventRow;
  /** Wanduhr-Minuten ab 00:00 des Tages (Berlin), auf das Raster begrenzt */
  startMin: number;
  endMin: number;
  top: number;
  height: number;
  /** Spalte innerhalb einer Überlappungsgruppe und Anzahl Spalten der Gruppe */
  col: number;
  cols: number;
  /** Termin hat vor bzw. nach diesem Tag schon/noch Teile (über Mitternacht) */
  continuesBefore: boolean;
  continuesAfter: boolean;
  /** Echte Anfangs-/Endzeit des Termins als HH:MM (Berlin) */
  startLabel: string;
  endLabel: string;
}

export interface AllDayItem {
  event: EventRow;
  /** Index der ersten/letzten sichtbaren Tagesspalte (inklusive) */
  startIndex: number;
  endIndex: number;
  row: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface GridLayout {
  timed: TimedBlock[][]; // pro Tag
  allDay: AllDayItem[];
  allDayRows: number;
}

// ---------------------------------------------------------------- Zeit-Helfer

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});

/** Wanduhr-Minuten (0–1439) eines Zeitpunkts in Berlin. */
export function wallMinutes(instant: Date): number {
  const parts = partsFormatter.formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return get("hour") * 60 + get("minute");
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const label = (instant: Date) => {
  const m = wallMinutes(instant);
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
};

export function minutesToPx(min: number): number {
  return ((min - GRID_START_MIN) / 60) * HOUR_PX;
}

/** Klick-Position (px im Raster) → Uhrzeit HH:MM, auf 30 Minuten abgerundet. */
export function pxToTime(px: number): string {
  const raw = GRID_START_MIN + (Math.max(0, px) / HOUR_PX) * 60;
  const min = Math.min(GRID_END_MIN - 30, Math.floor(raw / 30) * 30);
  return `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;
}

/** Position der "Jetzt"-Linie in px, oder null wenn außerhalb des Rasters. */
export function nowLinePx(now: Date): number | null {
  const min = wallMinutes(now);
  if (min < GRID_START_MIN || min >= GRID_END_MIN) return null;
  return minutesToPx(min);
}

// ---------------------------------------------------------------- Tage

/** Wochentag eines Tages-Keys, Montag = 0. */
export function weekdayIndex(dateKey: string): number {
  return (new Date(`${dateKey}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** Montag–Sonntag der Woche, in der dateKey liegt. */
export function weekDays(dateKey: string): string[] {
  const monday = addDaysToKey(dateKey, -weekdayIndex(dateKey));
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(monday, i));
}

const keyDate = (dateKey: string) => new Date(`${dateKey}T12:00:00Z`);
const fmt = (dateKey: string, options: Intl.DateTimeFormatOptions) =>
  keyDate(dateKey).toLocaleDateString("de-DE", { ...options, timeZone: "UTC" });

/** "7.–13. Dezember 2026", "30. November – 6. Dezember 2026", "28. Dezember 2026 – 3. Januar 2027" */
export function weekTitle(days: string[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  const [y1, m1] = first.split("-");
  const [y2, m2] = last.split("-");
  const d1 = Number(first.slice(8));
  if (y1 !== y2) return `${fmt(first, { day: "numeric", month: "long", year: "numeric" })} – ${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`;
  if (m1 !== m2) return `${fmt(first, { day: "numeric", month: "long" })} – ${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`;
  return `${d1}.–${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`;
}

/** "Mittwoch, 9. Dezember 2026" */
export function dayTitle(dateKey: string): string {
  return fmt(dateKey, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** Spaltenkopf: { weekday: "Mi", day: 9 } */
export function dayHeading(dateKey: string): { weekday: string; day: number } {
  return { weekday: fmt(dateKey, { weekday: "short" }).replace(".", ""), day: Number(dateKey.slice(8)) };
}

export { todayKey };

// ---------------------------------------------------------------- Einordnung

function eventEnd(event: EventRow): Date {
  const start = new Date(event.starts_at);
  const end = event.ends_at ? new Date(event.ends_at) : null;
  if (!end || end.getTime() <= start.getTime()) return new Date(start.getTime() + DEFAULT_DURATION_MIN * MS_PER_MIN);
  return end;
}

export function isFullDay(event: EventRow): boolean {
  return (event.category ?? "").toLowerCase().includes("ganztägig");
}

/** Ganztägig oder ≥ 24 h → Zeile über dem Raster. Kürzere Termine über Mitternacht bleiben im Raster. */
export function isAllDayRow(event: EventRow): boolean {
  if (isFullDay(event)) return true;
  return eventEnd(event).getTime() - new Date(event.starts_at).getTime() >= 24 * 60 * MS_PER_MIN;
}

/** Erster und letzter Kalendertag (Berlin, inklusive) eines Termins für die Ganztagszeile. */
function allDaySpan(event: EventRow): [string, string] {
  const first = todayKey(new Date(event.starts_at));
  if (isFullDay(event)) {
    // outlook.ts: ends_at = Mitternacht des LETZTEN Tags (inklusive) oder null bei eintägig
    return [first, event.ends_at ? todayKey(new Date(event.ends_at)) : first];
  }
  return [first, todayKey(new Date(eventEnd(event).getTime() - 1))];
}

// ---------------------------------------------------------------- Layout

/** Standard-Spaltenalgorithmus: Gruppen sich überlappender Blöcke, darin erste freie Spalte. */
function assignColumns(blocks: TimedBlock[]): void {
  blocks.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const visualEnd = (b: TimedBlock) => Math.max(b.endMin, b.startMin + MIN_BLOCK_MIN);

  let group: TimedBlock[] = [];
  let columnsEnd: number[] = [];
  let groupEnd = -Infinity;

  const closeGroup = () => {
    for (const b of group) b.cols = columnsEnd.length;
    group = [];
    columnsEnd = [];
  };

  for (const block of blocks) {
    if (block.startMin >= groupEnd) {
      closeGroup();
      groupEnd = -Infinity;
    }
    let col = columnsEnd.findIndex((end) => end <= block.startMin);
    if (col === -1) {
      col = columnsEnd.length;
      columnsEnd.push(0);
    }
    columnsEnd[col] = visualEnd(block);
    block.col = col;
    group.push(block);
    groupEnd = Math.max(groupEnd, visualEnd(block));
  }
  closeGroup();
}

export function layoutGrid(events: EventRow[], days: string[]): GridLayout {
  const timed: TimedBlock[][] = days.map(() => []);
  const allDayRaw: Omit<AllDayItem, "row">[] = [];
  const firstDay = days[0];
  const lastDay = days[days.length - 1];

  for (const event of events) {
    if (isAllDayRow(event)) {
      const [from, to] = allDaySpan(event);
      if (to < firstDay || from > lastDay) continue;
      allDayRaw.push({
        event,
        startIndex: Math.max(0, days.indexOf(from < firstDay ? firstDay : from)),
        endIndex: days.indexOf(to > lastDay ? lastDay : to),
        continuesBefore: from < firstDay,
        continuesAfter: to > lastDay,
      });
      continue;
    }

    const start = new Date(event.starts_at);
    const end = eventEnd(event);
    days.forEach((day, i) => {
      const dayStart = startOfDayUtc(day).getTime();
      const dayEnd = startOfDayUtc(addDaysToKey(day, 1)).getTime();
      const segStart = Math.max(start.getTime(), dayStart);
      const segEnd = Math.min(end.getTime(), dayEnd);
      if (segEnd <= segStart) return;

      let startMin = segStart === dayStart ? 0 : wallMinutes(new Date(segStart));
      let endMin = segEnd === dayEnd ? GRID_END_MIN : wallMinutes(new Date(segEnd));
      if (endMin <= startMin) endMin = startMin + 1; // z. B. doppelte Stunde am 25.10.

      // Auf das Raster 06:00–24:00 begrenzen; frühe Termine oben anheften statt verstecken.
      startMin = Math.min(Math.max(startMin, GRID_START_MIN), GRID_END_MIN - 1);
      endMin = Math.max(endMin, startMin + 1);

      let top = minutesToPx(startMin);
      let height = Math.max(minutesToPx(endMin) - top, MIN_BLOCK_PX);
      if (top + height > GRID_HEIGHT_PX) {
        // Kurz vor Mitternacht: Mindesthöhe behalten, Block nach oben schieben statt abschneiden
        height = Math.max(GRID_HEIGHT_PX - top, MIN_BLOCK_PX);
        top = GRID_HEIGHT_PX - height;
      }
      timed[i].push({
        event,
        startMin,
        endMin,
        top,
        height,
        col: 0,
        cols: 1,
        continuesBefore: start.getTime() < dayStart,
        continuesAfter: end.getTime() > dayEnd,
        startLabel: label(start),
        endLabel: label(end),
      });
    });
  }

  timed.forEach(assignColumns);

  // Ganztagszeile: Bahnen vergeben (längere zuerst, damit sie oben liegen)
  allDayRaw.sort((a, b) => a.startIndex - b.startIndex || b.endIndex - a.endIndex);
  const rowsEnd: number[] = [];
  const allDay: AllDayItem[] = allDayRaw.map((item) => {
    let row = rowsEnd.findIndex((end) => end < item.startIndex);
    if (row === -1) {
      row = rowsEnd.length;
      rowsEnd.push(0);
    }
    rowsEnd[row] = item.endIndex;
    return { ...item, row };
  });

  return { timed, allDay, allDayRows: rowsEnd.length };
}
