import { todayKey } from "@/lib/dateUtils";
import type { EventRow } from "@/lib/types";
import { weekDays } from "./layout";

/**
 * Welche Termine gelten in der Monatsansicht als Routine (standardmäßig ausgeblendet)?
 * Routine, wenn
 *   (a) der Termin aus einer Outlook-Serie stammt (recurring), ODER
 *   (b) sein Titel in derselben Kalenderwoche (Mo–So, Europe/Berlin) mindestens 3× vorkommt.
 * Gilt für Outlook- und eigene Termine. Woche/Tag zeigen weiterhin alles.
 */

export const ROUTINE_MIN_PER_WEEK = 3;

/** Emojis samt Variation Selectors (FE0E/FE0F), Verbindern (ZWJ), Hautton-Modifikatoren, Flaggen und Keycaps. */
const EMOJI_PARTS = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}︎️‍⃣]/gu;

function clean(text: string): string {
  return text
    .toLocaleLowerCase("de-DE")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Titel vergleichbar machen: Emojis ignoriert (so zählen "🧠 Work 3" und "🧠Work 3" gleich),
 * getrimmt, Groß-/Kleinschreibung egal, "–"/"—" wie "-", Leerraum zusammengefasst.
 * Besteht ein Titel nur aus Emojis, bleiben sie erhalten, damit solche Titel unterscheidbar bleiben.
 */
export function normalizeTitle(title: string): string {
  return clean(title.replace(EMOJI_PARTS, " ")) || clean(title);
}

/** Montag (YYYY-MM-DD) der Berliner Kalenderwoche, in der der Termin beginnt. */
function weekKey(event: EventRow): string {
  return weekDays(todayKey(new Date(event.starts_at)))[0];
}

/** IDs aller Termine, die als Routine gelten. */
export function routineEventIds(events: EventRow[]): Set<string> {
  const counts = new Map<string, number>();
  const keyOf = (event: EventRow) => `${weekKey(event)}|${normalizeTitle(event.title)}`;

  for (const event of events) {
    const key = keyOf(event);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const ids = new Set<string>();
  for (const event of events) {
    if (event.recurring || (counts.get(keyOf(event)) ?? 0) >= ROUTINE_MIN_PER_WEEK) ids.add(event.id);
  }
  return ids;
}
