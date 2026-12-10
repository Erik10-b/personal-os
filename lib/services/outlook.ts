import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import ical, { type ParameterValue, type VEvent } from "node-ical";
import type { EventRow } from "@/lib/types";

/**
 * Outlook-Termine (nur lesen) aus einem geheimen ICS-Abo (OUTLOOK_ICS_URL).
 * Nichts davon wird in Supabase gespeichert. Die URL darf nie geloggt oder an den Client gegeben werden.
 */

/** So alt dürfen angezeigte Outlook-Termine höchstens sein (außer Outlook antwortet nicht). */
const CACHE_SECONDS = 60;
const FETCH_TIMEOUT_MS = 5000;

// Große, ungenutzte Eigenschaften (v. a. HTML-Beschreibungen) vor dem Cachen entfernen,
// damit der Cache-Eintrag klein bleibt.
const DROP_PROPS = /^(DESCRIPTION|X-ALT-DESC|ATTENDEE|ORGANIZER|ATTACH)[;:]/i;

function stripUnusedProps(ics: string): string {
  const out: string[] = [];
  let dropping = false;
  for (const line of ics.split(/\r?\n/)) {
    const isContinuation = line.startsWith(" ") || line.startsWith("\t");
    if (isContinuation) {
      if (!dropping) out.push(line);
      continue;
    }
    dropping = DROP_PROPS.test(line);
    if (!dropping) out.push(line);
  }
  return out.join("\r\n");
}

async function fetchOutlookIcs(): Promise<string> {
  const url = process.env.OUTLOOK_ICS_URL;
  if (!url) return "";
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`ICS-Abruf fehlgeschlagen (HTTP ${res.status})`);
  return stripUnusedProps(await res.text());
}

/**
 * Bewusst unstable_cache statt fetch(..., { next: { revalidate } }):
 * Der fetch-Cache schreibt bei Einträgen über 2 MB die volle URL in eine Warnung.
 * unstable_cache loggt nur den Funktionsnamen. Die URL wird in fetchOutlookIcs gelesen und
 * nicht als Argument übergeben, damit sie nicht im Cache-Key steht. Das Argument ist nur
 * ein Hash der URL, damit ein URL-Wechsel nicht den alten Feed aus dem Cache liefert.
 */
const loadCachedIcs = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async function loadCachedIcs(_urlHash: string): Promise<{ ics: string; fetchedAt: number }> {
    return { ics: await fetchOutlookIcs(), fetchedAt: Date.now() };
  },
  ["outlook-ics-v2"],
  { revalidate: CACHE_SECONDS }
);

/**
 * unstable_cache liefert nach Ablauf noch einmal den alten Stand und lädt erst im Hintergrund neu.
 * Nach längerer Pause wären das beliebig alte Termine, deshalb wird dann direkt abgerufen.
 * Der alte Stand bleibt nur die Rückfallebene, falls Outlook nicht antwortet.
 */
async function loadOutlookIcs(urlHash: string): Promise<string> {
  const cached = await loadCachedIcs(urlHash);
  if (Date.now() - cached.fetchedAt <= CACHE_SECONDS * 1000) return cached.ics;
  try {
    return await fetchOutlookIcs();
  } catch {
    return cached.ics;
  }
}

function paramText(value: ParameterValue | undefined): string {
  if (!value) return "";
  return (typeof value === "string" ? value : value.val ?? "").trim();
}

/** Zeitzonen-Offset von Europe/Berlin (in ms) zum Zeitpunkt ts. */
function berlinOffsetMs(ts: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Berlin",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(ts);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - ts;
}

/** 00:00 Uhr Europe/Berlin des Kalendertags als UTC-Zeitpunkt. */
function berlinMidnight(year: number, monthIndex: number, day: number): Date {
  const utcMidnight = Date.UTC(year, monthIndex, day);
  // Zeitumstellungen liegen nie um Mitternacht, der Offset um 00:00Z gilt daher auch für 00:00 Berlin.
  return new Date(utcMidnight - berlinOffsetMs(utcMidnight));
}

function isCancelled(event: VEvent): boolean {
  return (event.status ?? "").toUpperCase() === "CANCELLED";
}

function sanitize(message: string, url: string | undefined): string {
  return url ? message.split(url).join("[OUTLOOK_ICS_URL]") : message;
}

export async function getOutlookEvents(from: Date, to: Date): Promise<EventRow[]> {
  const url = process.env.OUTLOOK_ICS_URL;
  if (!url) return [];

  try {
    const urlHash = createHash("sha256").update(url).digest("hex").slice(0, 16);
    const ics = await loadOutlookIcs(urlHash);
    if (!ics) return [];

    const data = ical.sync.parseICS(ics);
    const rows: EventRow[] = [];

    for (const component of Object.values(data)) {
      if (!component || component.type !== "VEVENT") continue;
      const base = component as VEvent;
      if (isCancelled(base)) continue;

      // Enthält EXDATE (ausgelassen) und RECURRENCE-ID-Overrides (verschoben/geändert).
      // Ein einzelner kaputter Termin soll nicht alle anderen mitreißen.
      let instances: ReturnType<typeof ical.expandRecurringEvent>;
      try {
        instances = ical.expandRecurringEvent(base, { from, to, expandOngoing: true });
      } catch (err) {
        console.error("[outlook] Termin übersprungen:", err instanceof Error ? err.message : "unbekannt");
        continue;
      }

      for (const instance of instances) {
        if (isCancelled(instance.event)) continue;

        let startsAt: string;
        let endsAt: string | null;
        let category: string;

        if (instance.isFullDay) {
          // Ganztägige Daten liefert node-ical als lokale Mitternacht des Servers → lokale Getter.
          const s = instance.start;
          startsAt = berlinMidnight(s.getFullYear(), s.getMonth(), s.getDate()).toISOString();
          endsAt = null;
          // DTEND ist exklusiv: letzter Tag = DTEND − 1 Tag. Nur mehrtägige bekommen ends_at,
          // damit CalendarView sie über alle Tage zeigt (CalendarView zählt das Ende inklusive).
          if (instance.end) {
            const e = instance.end;
            const last = new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1);
            const first = new Date(s.getFullYear(), s.getMonth(), s.getDate());
            if (last > first) {
              endsAt = berlinMidnight(last.getFullYear(), last.getMonth(), last.getDate()).toISOString();
            }
          }
          category = "Outlook · ganztägig";
        } else {
          startsAt = instance.start.toISOString();
          endsAt = instance.end ? instance.end.toISOString() : null;
          category = "Outlook";
        }

        const location = paramText(instance.event.location ?? base.location);
        rows.push({
          id: `outlook:${base.uid}:${startsAt}`,
          user_id: "",
          area: "allgemein",
          title: paramText(instance.summary) || "(ohne Titel)",
          starts_at: startsAt,
          ends_at: endsAt,
          note: location || null,
          category,
          color: null,
          created_at: startsAt,
          updated_at: startsAt,
          recurring: instance.isRecurring || Boolean(base.rrule),
        });
      }
    }

    return rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : "unbekannter Fehler";
    console.error("[outlook] Termine konnten nicht geladen werden:", sanitize(message, url));
    return [];
  }
}
