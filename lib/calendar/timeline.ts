import { addDaysToKey, startOfDayUtc, todayKey } from "@/lib/dateUtils";
import type { EventRow } from "@/lib/types";
import { DEFAULT_DURATION_MIN, isAllDayRow, isFullDay, wallMinutes } from "./layout";

/**
 * Reine Berechnung für die mobile Tagesansicht als Timeline (components/events/DayTimeline.tsx):
 * Sortierung, freie Zeit, vergangen/laufend, Dauer-Text, Kartenhöhe, Jetzt-Marker.
 * Alles in Europe/Berlin. Positionen innerhalb des Tages in Wanduhr-Minuten (wie layout.ts),
 * Dauern in echter Zeit (an Umstellungstagen ist 01:30–03:30 am 29.03. nur 1 h).
 */

export type TimelineStatus = "past" | "running" | "upcoming";

export interface TimelineItem {
  event: EventRow;
  /** Wanduhr-Minuten des sichtbaren Teils an diesem Tag (0–1440) */
  startMin: number;
  endMin: number;
  /** Echte Anfangszeit HH:MM (Berlin), auch wenn der Termin am Vortag begann */
  startLabel: string;
  durationMin: number;
  durationText: string;
  status: TimelineStatus;
  /** Termin begann vor diesem Tag bzw. endet erst danach (über Mitternacht) */
  continuesBefore: boolean;
  continuesAfter: boolean;
  /** Kartenhöhe in px, wächst moderat mit der Dauer (nicht maßstabsgetreu) */
  height: number;
  /** Nur am Tag selbst: Position des Jetzt-Markers in dieser Karte (0–1), sonst null */
  nowProgress: number | null;
  /** Führendes Emoji des Titels (als Icon auf der Linie) und Titel ohne dieses Emoji */
  icon: string | null;
  title: string;
}

export type TimelineRow =
  | { type: "event"; item: TimelineItem }
  | { type: "gap"; minutes: number; text: string }
  | { type: "now"; label: string };

export interface AllDayChip {
  event: EventRow;
  past: boolean;
}

export interface DayTimelineData {
  allDay: AllDayChip[];
  rows: TimelineRow[];
  /** Vergangene / alle Termine des Tages (inkl. ganztägiger) */
  pastCount: number;
  totalCount: number;
  isToday: boolean;
  /** Index der ersten Zeile NACH dem Jetzt-Marker (Linie ab dort gestrichelt), sonst null */
  futureFrom: number | null;
  /** Uhrzeit des Jetzt-Markers (HH:MM, Berlin), nur heute */
  nowLabel: string | null;
}

export const CARD_MIN_PX = 56;
export const CARD_MAX_PX = 220;
export const GAP_MIN_MINUTES = 30;
/** Freie Zeit wird nur in diesem Fenster gezeigt (Wanduhr-Minuten). */
export const FREE_FROM_MIN = 7 * 60;
export const FREE_TO_MIN = 22 * 60;

const MS_PER_MIN = 60_000;
const DAY_MIN = 24 * 60;

const pad2 = (n: number) => String(n).padStart(2, "0");
const hhmm = (min: number) => `${pad2(Math.floor(min / 60) % 24)}:${pad2(min % 60)}`;

/** "1h 15m", "45m", "2h" */
export function durationText(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}m`;
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`;
}

/** Kartenhöhe: 56 px bis 30 Min., dann +0,4 px pro Minute, höchstens 220 px. */
export function cardHeight(minutes: number): number {
  return Math.round(Math.min(CARD_MAX_PX, Math.max(CARD_MIN_PX, 44 + 0.4 * minutes)));
}

/** Führendes Emoji (samt Variation Selector/ZWJ-Folgen) abtrennen: "🧠 Deep Work" → ["🧠", "Deep Work"]. */
const LEADING_EMOJI = /^\s*((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|︎)+)\s*/u;
export function splitIcon(title: string): { icon: string | null; title: string } {
  const match = title.match(LEADING_EMOJI);
  if (!match) return { icon: null, title: title.trim() };
  const rest = title.slice(match[0].length).trim();
  return rest ? { icon: match[1], title: rest } : { icon: null, title: title.trim() };
}

function eventEndMs(event: EventRow): number {
  const start = new Date(event.starts_at).getTime();
  const end = event.ends_at ? new Date(event.ends_at).getTime() : NaN;
  return Number.isFinite(end) && end > start ? end : start + DEFAULT_DURATION_MIN * MS_PER_MIN;
}

/** Letzter Kalendertag (Berlin, inklusive) eines ganztägigen bzw. ≥ 24-h-Termins. */
function allDayLastDay(event: EventRow): string {
  if (isFullDay(event)) {
    // outlook.ts: ends_at = Mitternacht des LETZTEN Tags (inklusive) oder null bei eintägig
    return event.ends_at ? todayKey(new Date(event.ends_at)) : todayKey(new Date(event.starts_at));
  }
  return todayKey(new Date(eventEndMs(event) - 1));
}

export function buildDayTimeline(events: EventRow[], dateKey: string, now: Date): DayTimelineData {
  const dayStart = startOfDayUtc(dateKey).getTime();
  const dayEnd = startOfDayUtc(addDaysToKey(dateKey, 1)).getTime();
  const nowMs = now.getTime();
  const isToday = todayKey(now) === dateKey;

  const allDay: AllDayChip[] = [];
  const items: TimelineItem[] = [];

  for (const event of events) {
    const startMs = new Date(event.starts_at).getTime();

    if (isAllDayRow(event)) {
      const first = todayKey(new Date(startMs));
      const last = allDayLastDay(event);
      if (first <= dateKey && dateKey <= last) {
        allDay.push({ event, past: startOfDayUtc(addDaysToKey(last, 1)).getTime() <= nowMs });
      }
      continue;
    }

    const endMs = eventEndMs(event);
    const segStart = Math.max(startMs, dayStart);
    const segEnd = Math.min(endMs, dayEnd);
    if (segEnd <= segStart) continue;

    const startMin = segStart === dayStart ? 0 : wallMinutes(new Date(segStart));
    let endMin = segEnd === dayEnd ? DAY_MIN : wallMinutes(new Date(segEnd));
    if (endMin <= startMin) endMin = startMin + 1; // z. B. doppelte Stunde am 25.10.

    const durationMin = Math.round((endMs - startMs) / MS_PER_MIN);
    const status: TimelineStatus = endMs <= nowMs ? "past" : startMs <= nowMs ? "running" : "upcoming";
    const { icon, title } = splitIcon(event.title);

    items.push({
      event,
      startMin,
      endMin,
      startLabel: hhmm(wallMinutes(new Date(startMs))),
      durationMin,
      durationText: durationText(durationMin),
      status,
      continuesBefore: startMs < dayStart,
      continuesAfter: endMs > dayEnd,
      // Höhe nach dem sichtbaren Teil an diesem Tag
      height: cardHeight((segEnd - segStart) / MS_PER_MIN),
      nowProgress: null,
      icon,
      title,
    });
  }

  // Früheste zuerst; bei gleichem Beginn die längeren zuerst.
  items.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin || a.event.title.localeCompare(b.event.title));

  // Zeilen: Termine plus freie Zeit zwischen ihnen (nur 07:00–22:00, ab 30 Min.).
  // Bei Überlappungen zählt das späteste bisherige Ende, damit keine falsche Lücke entsteht.
  const rows: TimelineRow[] = [];
  let latestEnd = -1;
  for (const item of items) {
    if (latestEnd >= 0) {
      const from = Math.max(latestEnd, FREE_FROM_MIN);
      const to = Math.min(item.startMin, FREE_TO_MIN);
      if (to - from >= GAP_MIN_MINUTES) {
        rows.push({ type: "gap", minutes: to - from, text: `${durationText(to - from)} frei` });
      }
    }
    rows.push({ type: "event", item });
    latestEnd = Math.max(latestEnd, item.endMin);
  }

  // Jetzt-Marker (nur heute): vor der ersten Zeile, die nach "jetzt" beginnt.
  // Läuft der Termin direkt davor noch, sitzt der Marker in dessen Karte.
  let futureFrom: number | null = null;
  if (isToday && rows.length > 0) {
    const nowMin = wallMinutes(now);
    const rowStart = (index: number): number => {
      const row = rows[index];
      if (row.type === "event") return row.item.startMin;
      // Lücke beginnt am Ende der vorherigen Termine
      let end = -1;
      for (let i = 0; i < index; i++) {
        const r = rows[i];
        if (r.type === "event") end = Math.max(end, r.item.endMin);
      }
      return Math.max(end, FREE_FROM_MIN);
    };
    let index = rows.findIndex((_, i) => rowStart(i) > nowMin);
    if (index === -1) index = rows.length;

    const before = rows[index - 1];
    if (before?.type === "event" && before.item.status === "running") {
      const item = before.item;
      const startMs = Math.max(new Date(item.event.starts_at).getTime(), dayStart);
      const endMs = Math.min(eventEndMs(item.event), dayEnd);
      item.nowProgress = Math.min(1, Math.max(0, (nowMs - startMs) / (endMs - startMs)));
      futureFrom = index;
    } else {
      rows.splice(index, 0, { type: "now", label: hhmm(nowMin) });
      futureFrom = index + 1;
    }
  }

  const pastCount = items.filter((i) => i.status === "past").length + allDay.filter((a) => a.past).length;

  const nowLabel = isToday ? hhmm(wallMinutes(now)) : null;
  return { allDay, rows, pastCount, totalCount: items.length + allDay.length, isToday, futureFrom, nowLabel };
}
