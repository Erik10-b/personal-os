import { describe, expect, it } from "vitest";
import { normalizeTitle, routineEventIds } from "@/lib/calendar/routines";
import type { EventRow } from "@/lib/types";

let n = 0;
function ev(title: string, starts_at: string, extra: Partial<EventRow> = {}): EventRow {
  n++;
  return {
    id: `e${n}`,
    user_id: "u",
    area: "allgemein",
    title,
    starts_at,
    ends_at: null,
    note: null,
    category: "Outlook",
    color: null,
    created_at: starts_at,
    updated_at: starts_at,
    ...extra,
  };
}

// Woche 7.–13. Dezember 2026
const day = (d: number, time = "12:00") => `2026-12-${String(d).padStart(2, "0")}T${time}:00+01:00`;

describe("normalizeTitle", () => {
  it("Trimmen, Groß-/Kleinschreibung, Gedankenstrich", () => {
    expect(normalizeTitle("  Pause – Essen ")).toBe("pause - essen");
    expect(normalizeTitle("PAUSE - ESSEN")).toBe("pause - essen");
    expect(normalizeTitle("Pause — Essen")).toBe("pause - essen");
  });

  it("Emojis und Variation Selectors werden ignoriert", () => {
    expect(normalizeTitle("🧠 Work 3")).toBe("work 3");
    expect(normalizeTitle("🧠Work 3")).toBe("work 3");
    expect(normalizeTitle("☕️ Pause – Essen")).toBe("pause - essen"); // ☕ mit Variation Selector
    expect(normalizeTitle("☕︎Pause - Essen")).toBe("pause - essen"); // Text-Variante, ohne Leerzeichen
    expect(normalizeTitle("Work 3 👍🏽")).toBe("work 3"); // Hautton
    expect(normalizeTitle("👨‍💻 Coden")).toBe("coden"); // ZWJ-Sequenz
  });

  it("Titel nur aus Emojis bleibt unterscheidbar", () => {
    expect(normalizeTitle("🎉")).not.toBe(normalizeTitle("🍕"));
  });
});

describe("routineEventIds", () => {
  it("Mittagessen 5× → Routine, Jour Fixe 2× → sichtbar, Bafög 1× → sichtbar", () => {
    const lunch = [7, 8, 9, 10, 11].map((d) => ev("☕ Pause – Mittagessen", day(d, "11:30")));
    const jourFixe = [ev("Jour Fixe groß", day(9, "15:30")), ev("Jour Fixe groß", day(10, "15:30"))];
    const bafoeg = ev("Bafög", day(9, "10:00"));
    const ids = routineEventIds([...lunch, ...jourFixe, bafoeg]);
    expect(lunch.every((e) => ids.has(e.id))).toBe(true);
    expect(jourFixe.some((e) => ids.has(e.id))).toBe(false);
    expect(ids.has(bafoeg.id)).toBe(false);
  });

  it("Schreibweisen 'Pause – Essen' / 'Pause - Essen' / 'pause - essen ' zählen zusammen", () => {
    const events = [ev("Pause – Essen", day(8)), ev("Pause - Essen", day(9)), ev(" pause - essen ", day(10))];
    const ids = routineEventIds(events);
    expect(events.every((e) => ids.has(e.id))).toBe(true);
  });

  it("'🧠 Work 3' Mo/Di + '🧠Work 3' Mi (ohne Leerzeichen) → Routine", () => {
    const events = [ev("🧠 Work 3", day(7)), ev("🧠 Work 3", day(8)), ev("🧠Work 3", day(9))];
    const ids = routineEventIds(events);
    expect(events.every((e) => ids.has(e.id))).toBe(true);
  });

  it("2× in dieser Woche + 1× nächste Woche → keine Routine", () => {
    const events = [ev("Gym", day(8)), ev("Gym", day(10)), ev("Gym", "2026-12-15T12:00:00+01:00")];
    expect(routineEventIds(events).size).toBe(0);
  });

  it("Wochengrenze in Berlin-Zeit: So 23:30 gehört zur alten Woche, Mo 00:30 (Berlin) zur neuen", () => {
    const base = [ev("Lesen", day(7)), ev("Lesen", day(9))];
    const sunday = ev("Lesen", "2026-12-13T23:30:00+01:00");
    expect(routineEventIds([...base, sunday]).has(sunday.id)).toBe(true);
    const monday = ev("Lesen", "2026-12-13T23:30:00Z"); // = Mo 14.12. 00:30 Berlin
    expect(routineEventIds([...base, monday]).size).toBe(0);
  });

  it("Outlook-Serie (recurring) → Routine, auch einzeln", () => {
    const shutdown = ev("🌙 Shutdown", day(9, "21:30"), { recurring: true });
    expect(routineEventIds([shutdown]).has(shutdown.id)).toBe(true);
  });

  it("gilt auch für eigene Termine", () => {
    const own = [8, 9, 10].map((d) => ev("Training", day(d, "18:00"), { id: `own-${d}`, category: "Fußball" }));
    const ids = routineEventIds(own);
    expect(own.every((e) => ids.has(e.id))).toBe(true);
  });
});
