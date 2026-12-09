import type { EventRow } from "@/lib/types";
import { normalizeTitle } from "./routines";

/**
 * Farben nach Terminart für Outlook-Termine (Woche, Tag und Monat einheitlich).
 * Eigene Supabase-Termine behalten ihre Farbe nach Kategorie (pillClassFor in CalendarView).
 * Reine Funktionen, damit sie leicht testbar sind.
 */

export type EventKind = "focus" | "sport" | "break" | "partner" | "system" | "appointment";

/** Reihenfolge = Legende. */
export const EVENT_KINDS: { kind: EventKind; label: string }[] = [
  { kind: "focus", label: "Fokus" },
  { kind: "sport", label: "Sport" },
  { kind: "break", label: "Pause" },
  { kind: "partner", label: "Partner" },
  { kind: "system", label: "System" },
  { kind: "appointment", label: "Termin" },
];

/** Wortanfang: davor kein Buchstabe/keine Ziffer (\b kennt kein ä/ö/ü/ß). */
const START = String.raw`(?<![\p{L}\p{N}])`;
/** Wortende, für kurze Wörter, die sonst in anderen stecken ("date" in "Daten"). */
const END = String.raw`(?![\p{L}\p{N}])`;

function words(list: string[], wholeWord = false): RegExp {
  return new RegExp(`${START}(?:${list.join("|")})${wholeWord ? END : ""}`, "u");
}

/** Erste passende Regel gewinnt. Schlüsselwörter passen am Wortanfang ("Fußballtraining" → sport). */
const RULES: { kind: EventKind; patterns: RegExp[] }[] = [
  { kind: "focus", patterns: [words(["deep work", "lerntag"]), /^work\s*\d/u] },
  { kind: "system", patterns: [words(["tagesabschluss", "system sunday", "shutdown"])] },
  { kind: "partner", patterns: [words(["date"], true), words(["übernachten"])] },
  {
    kind: "sport",
    patterns: [words(["gym", "sauna", "schwimmen", "padel", "training", "fußball", "fussball", "spiel"])],
  },
  { kind: "break", patterns: [words(["pause", "quark", "mittagessen", "essen", "meal prep", "einkaufen"])] },
];

/** Terminart aus dem Titel (normalisiert wie in routines.ts: Emojis, Groß-/Kleinschreibung, "–"/"-"). */
export function eventKind(title: string): EventKind {
  const text = normalizeTitle(title);
  for (const rule of RULES) {
    if (rule.patterns.some((pattern) => pattern.test(text))) return rule.kind;
  }
  return "appointment";
}

export function isOutlookEvent(event: Pick<EventRow, "id">): boolean {
  return event.id.startsWith("outlook:");
}

/** CSS-Klasse für Outlook-Termine (z. B. "tg-kind-sport"), sonst null → bisherige Farbe. */
export function kindClassFor(event: Pick<EventRow, "id" | "title">, prefix: "tg" | "cal" | "tl"): string | null {
  return isOutlookEvent(event) ? `${prefix}-kind-${eventKind(event.title)}` : null;
}
