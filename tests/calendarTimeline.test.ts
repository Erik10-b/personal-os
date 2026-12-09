import { describe, expect, it } from "vitest";
import { buildDayTimeline, cardHeight, durationText, splitIcon, type TimelineRow } from "@/lib/calendar/timeline";
import type { EventRow } from "@/lib/types";

// Läuft mit beliebiger Rechner-Zeitzone (auch TZ=UTC): alles wird in Europe/Berlin gerechnet.

let n = 0;
function ev(starts_at: string, ends_at: string | null = null, extra: Partial<EventRow> = {}): EventRow {
  n++;
  return {
    id: extra.id ?? `e${n}`,
    user_id: "u",
    area: "allgemein",
    title: extra.title ?? `Termin ${n}`,
    starts_at,
    ends_at,
    note: null,
    category: extra.category ?? null,
    color: null,
    created_at: starts_at,
    updated_at: starts_at,
  };
}

const DAY = "2026-12-09";
const at = (time: string, day = DAY) => `${day}T${time}:00+01:00`;
const LATER = new Date("2026-12-11T12:00:00+01:00"); // anderer Tag, alles an DAY ist vorbei
const MORNING_BEFORE = new Date(at("06:00", "2026-12-08")); // Vortag, nichts ist vorbei

const summary = (rows: TimelineRow[]) =>
  rows.map((r) => (r.type === "event" ? `E:${r.item.event.title}` : r.type === "gap" ? `G:${r.text}` : `N:${r.label}`));

describe("durationText / cardHeight / splitIcon", () => {
  it("formatiert Dauern", () => {
    expect(durationText(45)).toBe("45m");
    expect(durationText(60)).toBe("1h");
    expect(durationText(75)).toBe("1h 15m");
    expect(durationText(195)).toBe("3h 15m");
  });

  it("Kartenhöhe wächst moderat zwischen 56 und 220 px", () => {
    expect(cardHeight(15)).toBe(56);
    expect(cardHeight(30)).toBe(56);
    expect(cardHeight(120)).toBe(92);
    expect(cardHeight(240)).toBe(140);
    expect(cardHeight(600)).toBe(220);
  });

  it("trennt ein führendes Emoji als Icon ab", () => {
    expect(splitIcon("🧠 Deep Work 1")).toEqual({ icon: "🧠", title: "Deep Work 1" });
    expect(splitIcon("🧠Work 3")).toEqual({ icon: "🧠", title: "Work 3" });
    expect(splitIcon("Bafög")).toEqual({ icon: null, title: "Bafög" });
    expect(splitIcon("🎉")).toEqual({ icon: null, title: "🎉" });
  });
});

describe("buildDayTimeline", () => {
  it("sortiert, rechnet Dauer/Höhe und zeigt freie Zeit ab 30 Min.", () => {
    const events = [
      ev(at("13:00"), at("13:20"), { title: "C" }),
      ev(at("08:00"), at("10:00"), { title: "A" }),
      ev(at("10:20"), at("11:35"), { title: "B" }), // 20 Min. nach A → keine Lücke
      ev("2026-12-10T08:00:00+01:00", null, { title: "Morgen" }),
    ];
    const t = buildDayTimeline(events, DAY, MORNING_BEFORE);
    expect(summary(t.rows)).toEqual(["E:A", "E:B", "G:1h 25m frei", "E:C"]);
    const b = t.rows[1].type === "event" ? t.rows[1].item : null;
    expect(b).toMatchObject({ startLabel: "10:20", durationText: "1h 15m", status: "upcoming", height: 74 });
    expect(t.isToday).toBe(false);
    expect(t.futureFrom).toBeNull();
    expect([t.pastCount, t.totalCount]).toEqual([0, 3]);
  });

  it("Überlappung: keine falsche Lücke hinter einem kurzen Termin", () => {
    const events = [
      ev(at("09:00"), at("12:00"), { title: "Lang" }),
      ev(at("10:00"), at("10:30"), { title: "Kurz" }),
      ev(at("12:20"), at("13:00"), { title: "Danach" }),
      ev(at("14:00"), at("15:00"), { title: "Später" }),
    ];
    const t = buildDayTimeline(events, DAY, LATER);
    expect(summary(t.rows)).toEqual(["E:Lang", "E:Kurz", "E:Danach", "G:1h frei", "E:Später"]);
  });

  it("freie Zeit nur zwischen 07:00 und 22:00", () => {
    const events = [
      ev(at("05:00"), at("06:00"), { title: "Früh" }),
      ev(at("08:00"), at("09:00"), { title: "Morgens" }),
      ev(at("21:00"), at("21:40"), { title: "Abends" }),
      ev(at("23:00"), at("23:30"), { title: "Spät" }),
      ev(at("06:10"), at("06:50"), { title: "Auch früh" }),
    ];
    const t = buildDayTimeline(events, DAY, LATER);
    // 06:50 → 08:00 zählt erst ab 07:00 (1h); 21:40 → 23:00 nur bis 22:00 (20 Min.) → keine Lücke
    expect(summary(t.rows)).toEqual(["E:Früh", "E:Auch früh", "G:1h frei", "E:Morgens", "G:12h frei", "E:Abends", "E:Spät"]);
  });

  it("Termin über Mitternacht erscheint an beiden Tagen", () => {
    const night = ev(at("22:00"), "2026-12-10T02:00:00+01:00", { title: "Nacht" });
    const day1 = buildDayTimeline([night], DAY, MORNING_BEFORE);
    const day2 = buildDayTimeline([night], "2026-12-10", MORNING_BEFORE);
    const a = day1.rows[0].type === "event" ? day1.rows[0].item : null;
    const b = day2.rows[0].type === "event" ? day2.rows[0].item : null;
    expect(a).toMatchObject({ startMin: 1320, endMin: 1440, startLabel: "22:00", durationText: "4h", continuesBefore: false, continuesAfter: true });
    expect(b).toMatchObject({ startMin: 0, endMin: 120, startLabel: "22:00", durationText: "4h", continuesBefore: true, continuesAfter: false });
  });

  it("ganztägige Termine landen als Chips, nicht in der Timeline", () => {
    const events = [
      ev("2026-12-09T00:00:00+01:00", null, { title: "Feiertag", category: "Outlook · ganztägig" }),
      ev("2026-12-07T00:00:00+01:00", "2026-12-09T00:00:00+01:00", { title: "Urlaub", category: "Outlook · ganztägig" }),
      ev("2026-12-08T00:00:00+01:00", "2026-12-08T00:00:00+01:00", { title: "Gestern", category: "Outlook · ganztägig" }),
      ev(at("10:00"), "2026-12-11T10:00:00+01:00", { title: "Konferenz" }), // ≥ 24 h
      ev(at("12:00"), at("13:00"), { title: "Mittag" }),
    ];
    const t = buildDayTimeline(events, DAY, new Date(at("12:30")));
    expect(t.allDay.map((c) => c.event.title)).toEqual(["Feiertag", "Urlaub", "Konferenz"]);
    expect(t.allDay.every((c) => !c.past)).toBe(true);
    expect(summary(t.rows)).toEqual(["E:Mittag"]);
    expect([t.pastCount, t.totalCount]).toEqual([0, 4]);

    const nextDay = buildDayTimeline(events, "2026-12-10", new Date("2026-12-12T08:00:00+01:00"));
    expect(nextDay.allDay.map((c) => [c.event.title, c.past])).toEqual([["Konferenz", true]]);
  });

  it("Zeitumstellung: Dauer in echter Zeit, Position in Wanduhrzeit", () => {
    // 29.03.2026: 02:00 → 03:00 (Sommerzeit). 01:30–03:30 Wanduhr = 1 h echte Zeit.
    const spring = buildDayTimeline([ev("2026-03-29T01:30:00+01:00", "2026-03-29T03:30:00+02:00", { title: "Frühling" })], "2026-03-29", LATER);
    expect(spring.rows[0]).toMatchObject({ type: "event", item: { startMin: 90, endMin: 210, durationText: "1h", startLabel: "01:30" } });

    // 25.10.2026: 03:00 → 02:00 (Winterzeit). 02:30 Sommerzeit bis 02:30 Winterzeit = 1 h.
    const autumn = buildDayTimeline([ev("2026-10-25T02:30:00+02:00", "2026-10-25T02:30:00+01:00", { title: "Herbst" })], "2026-10-25", LATER);
    expect(autumn.rows[0]).toMatchObject({ type: "event", item: { startMin: 150, endMin: 151, durationText: "1h" } });

    // Tagesgrenzen stimmen: 23:30 am 28.03. bis 00:30 am 29.03. liegt an beiden Tagen
    const edge = ev("2026-03-28T23:30:00+01:00", "2026-03-29T00:30:00+01:00", { title: "Grenze" });
    expect(buildDayTimeline([edge], "2026-03-28", LATER).rows).toHaveLength(1);
    expect(buildDayTimeline([edge], "2026-03-29", LATER).rows[0]).toMatchObject({ item: { startMin: 0, endMin: 30 } });
  });

  it("heute: Status, X/Y und Jetzt-Marker in der laufenden Karte", () => {
    const events = [
      ev(at("08:00"), at("09:00"), { title: "Vorbei" }),
      ev(at("10:00"), at("12:00"), { title: "Läuft" }),
      ev(at("14:00"), at("15:00"), { title: "Kommt" }),
    ];
    const t = buildDayTimeline(events, DAY, new Date(at("11:00")));
    expect(t.isToday).toBe(true);
    expect(summary(t.rows)).toEqual(["E:Vorbei", "G:1h frei", "E:Läuft", "G:2h frei", "E:Kommt"]);
    const statuses = t.rows.flatMap((r) => (r.type === "event" ? [r.item.status] : []));
    expect(statuses).toEqual(["past", "running", "upcoming"]);
    expect(t.rows[2]).toMatchObject({ item: { nowProgress: 0.5 } });
    expect(t.futureFrom).toBe(3);
    expect([t.pastCount, t.totalCount]).toEqual([1, 3]);
  });

  it("heute: Jetzt-Marker als eigene Zeile in einer Lücke bzw. am Ende", () => {
    const events = [ev(at("08:00"), at("09:00"), { title: "A" }), ev(at("14:00"), at("15:00"), { title: "B" })];
    const inGap = buildDayTimeline(events, DAY, new Date(at("11:42")));
    expect(summary(inGap.rows)).toEqual(["E:A", "G:5h frei", "N:11:42", "E:B"]);
    expect(inGap.futureFrom).toBe(3);

    const late = buildDayTimeline(events, DAY, new Date(at("17:05")));
    expect(summary(late.rows)).toEqual(["E:A", "G:5h frei", "E:B", "N:17:05"]);

    const early = buildDayTimeline(events, DAY, new Date(at("06:30")));
    expect(summary(early.rows)).toEqual(["N:06:30", "E:A", "G:5h frei", "E:B"]);
    expect(early.futureFrom).toBe(1);
  });

  it("leerer Tag", () => {
    const t = buildDayTimeline([ev(at("10:00", "2026-12-10"))], DAY, new Date(at("11:00")));
    expect(t.rows).toEqual([]);
    expect(t.allDay).toEqual([]);
    expect([t.pastCount, t.totalCount]).toEqual([0, 0]);
  });
});
