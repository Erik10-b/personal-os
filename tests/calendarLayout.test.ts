import { describe, expect, it } from "vitest";
import {
  GRID_HEIGHT_PX,
  HOUR_PX,
  MIN_BLOCK_PX,
  dayTitle,
  layoutGrid,
  nowLinePx,
  pxToTime,
  weekDays,
  weekTitle,
} from "@/lib/calendar/layout";
import type { EventRow } from "@/lib/types";

// Läuft mit beliebiger Rechner-Zeitzone (auch TZ=UTC): alles wird in Europe/Berlin gerechnet.

let n = 0;
function ev(starts_at: string, ends_at: string | null = null, extra: Partial<EventRow> = {}): EventRow {
  n++;
  return {
    id: `e${n}`,
    user_id: "u",
    area: "allgemein",
    title: extra.title ?? `Termin ${n}`,
    starts_at,
    ends_at,
    note: null,
    category: null,
    color: null,
    created_at: starts_at,
    updated_at: starts_at,
    ...extra,
  };
}

const px = (hour: number, minute = 0) => (hour - 6 + minute / 60) * HOUR_PX;

describe("weekDays / Titel", () => {
  it("Mo–So der Woche", () => {
    expect(weekDays("2026-12-09")).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(weekDays("2026-12-13")[0]).toBe("2026-12-07");
    expect(weekDays("2026-12-07")[0]).toBe("2026-12-07");
  });

  it("Titel", () => {
    expect(weekTitle(weekDays("2026-12-09"))).toBe("7.–13. Dezember 2026");
    expect(weekTitle(weekDays("2026-12-01"))).toBe("30. November – 6. Dezember 2026");
    expect(weekTitle(weekDays("2026-12-31"))).toBe("28. Dezember 2026 – 3. Januar 2027");
    expect(dayTitle("2026-12-09")).toBe("Mittwoch, 9. Dezember 2026");
  });
});

describe("layoutGrid – Blöcke", () => {
  const day = ["2026-12-09"];

  it("keine Überlappung → volle Breite, richtige Position", () => {
    const { timed } = layoutGrid(
      [ev("2026-12-09T09:00:00+01:00", "2026-12-09T10:30:00+01:00"), ev("2026-12-09T11:00:00+01:00", "2026-12-09T12:00:00+01:00")],
      day
    );
    expect(timed[0].map((b) => [b.top, b.height, b.col, b.cols])).toEqual([
      [px(9), 1.5 * HOUR_PX, 0, 1],
      [px(11), HOUR_PX, 0, 1],
    ]);
    expect(timed[0][0].startLabel).toBe("09:00");
    expect(timed[0][0].endLabel).toBe("10:30");
  });

  it("ohne ends_at → 30 Minuten, aber mindestens 20 px", () => {
    const { timed } = layoutGrid([ev("2026-12-09T14:00:00+01:00")], day);
    expect(timed[0][0].height).toBe(HOUR_PX / 2);
    expect(timed[0][0].endLabel).toBe("14:30");
    const short = layoutGrid([ev("2026-12-09T14:00:00+01:00", "2026-12-09T14:05:00+01:00")], day);
    expect(short.timed[0][0].height).toBe(MIN_BLOCK_PX);
  });

  it("3 parallele Termine → 3 Spalten", () => {
    const { timed } = layoutGrid(
      [
        ev("2026-12-09T10:00:00+01:00", "2026-12-09T12:00:00+01:00"),
        ev("2026-12-09T10:30:00+01:00", "2026-12-09T11:00:00+01:00"),
        ev("2026-12-09T10:45:00+01:00", "2026-12-09T11:30:00+01:00"),
        ev("2026-12-09T13:00:00+01:00", "2026-12-09T14:00:00+01:00"),
      ],
      day
    );
    expect(timed[0].map((b) => [b.col, b.cols])).toEqual([[0, 3], [1, 3], [2, 3], [0, 1]]);
  });

  it("frei werdende Spalte wird wiederverwendet", () => {
    const { timed } = layoutGrid(
      [
        ev("2026-12-09T09:00:00+01:00", "2026-12-09T12:00:00+01:00"),
        ev("2026-12-09T09:00:00+01:00", "2026-12-09T10:00:00+01:00"),
        ev("2026-12-09T10:00:00+01:00", "2026-12-09T11:00:00+01:00"),
      ],
      day
    );
    expect(timed[0].map((b) => [b.col, b.cols])).toEqual([[0, 2], [1, 2], [1, 2]]);
  });

  it("Termin über Mitternacht → zwei Teile, frühe Teile oben angeheftet", () => {
    const days = ["2026-12-09", "2026-12-10"];
    const { timed, allDay } = layoutGrid([ev("2026-12-09T22:00:00+01:00", "2026-12-10T01:00:00+01:00")], days);
    expect(allDay).toHaveLength(0);
    expect(timed[0][0]).toMatchObject({ top: px(22), height: 2 * HOUR_PX, continuesBefore: false, continuesAfter: true });
    expect(timed[1][0]).toMatchObject({ top: 0, height: MIN_BLOCK_PX, continuesBefore: true, continuesAfter: false });
  });

  it("Termin 23:50 bleibt sichtbar im Raster", () => {
    const { timed } = layoutGrid([ev("2026-12-09T23:50:00+01:00", "2026-12-09T23:59:00+01:00")], day);
    expect(timed[0][0].top + timed[0][0].height).toBe(GRID_HEIGHT_PX);
    expect(timed[0][0].height).toBe(MIN_BLOCK_PX);
  });
});

describe("layoutGrid – Ganztägig und mehrtägig", () => {
  const week = weekDays("2026-12-09");

  it("ganztägig (Outlook) → Ganztagszeile, nicht im Raster", () => {
    const { timed, allDay, allDayRows } = layoutGrid(
      [ev("2026-12-08T23:00:00.000Z", null, { category: "Outlook · ganztägig", title: "Bafög" })],
      week
    );
    expect(timed.flat()).toHaveLength(0);
    expect(allDay[0]).toMatchObject({ startIndex: 2, endIndex: 2, row: 0, continuesBefore: false, continuesAfter: false });
    expect(allDayRows).toBe(1);
  });

  it("mehrtägig ganztägig, über die Woche hinaus → abgeschnitten mit Fortsetzungs-Markern", () => {
    const { allDay } = layoutGrid(
      [ev("2026-12-11T23:00:00.000Z", "2026-12-15T23:00:00.000Z", { category: "Outlook · ganztägig" })], // 12.–16.12.
      week
    );
    expect(allDay[0]).toMatchObject({ startIndex: 5, endIndex: 6, continuesBefore: false, continuesAfter: true });
  });

  it("mehrtägig mit Uhrzeit (≥ 24 h) → Ganztagszeile; überlappende bekommen eigene Bahnen", () => {
    const { allDay, allDayRows, timed } = layoutGrid(
      [
        ev("2026-12-07T10:00:00+01:00", "2026-12-09T18:00:00+01:00"),
        ev("2026-12-09T08:00:00+01:00", "2026-12-11T08:00:00+01:00"),
        ev("2026-12-12T08:00:00+01:00", "2026-12-13T09:00:00+01:00"),
      ],
      week
    );
    expect(timed.flat()).toHaveLength(0);
    expect(allDay.map((a) => [a.startIndex, a.endIndex, a.row])).toEqual([[0, 2, 0], [2, 4, 1], [5, 6, 0]]);
    expect(allDayRows).toBe(2);
  });

  it("Termine außerhalb der Woche fallen weg", () => {
    const { allDay, timed } = layoutGrid([ev("2026-12-20T10:00:00+01:00"), ev("2026-12-01T23:00:00.000Z", null, { category: "Outlook · ganztägig" })], week);
    expect(allDay).toHaveLength(0);
    expect(timed.flat()).toHaveLength(0);
  });
});

describe("layoutGrid – Zeitumstellung", () => {
  it("29.03.2026 (23-h-Tag): 10:00 steht bei 10:00", () => {
    const { timed } = layoutGrid([ev("2026-03-29T10:00:00+02:00", "2026-03-29T11:00:00+02:00")], ["2026-03-29"]);
    expect(timed[0][0]).toMatchObject({ top: px(10), height: HOUR_PX, startLabel: "10:00" });
  });

  it("29.03.: Termin über die Umstellung (01:30–03:30 Wanduhr) beginnt am Rasteranfang", () => {
    const { timed } = layoutGrid([ev("2026-03-29T01:30:00+01:00", "2026-03-29T03:30:00+02:00")], ["2026-03-29"]);
    expect(timed[0][0]).toMatchObject({ top: 0, startLabel: "01:30", endLabel: "03:30" });
  });

  it("25.10.2026 (25-h-Tag): 10:00 steht bei 10:00, Tag endet um 24:00", () => {
    const { timed } = layoutGrid(
      [ev("2026-10-25T10:00:00+01:00", "2026-10-25T11:00:00+01:00"), ev("2026-10-25T22:00:00+01:00", "2026-10-26T02:00:00+01:00")],
      ["2026-10-25", "2026-10-26"]
    );
    expect(timed[0].map((b) => b.top)).toEqual([px(10), px(22)]);
    expect(timed[0][1]).toMatchObject({ height: 2 * HOUR_PX, continuesAfter: true });
    expect(timed[1][0].continuesBefore).toBe(true);
  });

  it("Sommerzeit-Termine im Juli liegen bei ihrer Berliner Uhrzeit", () => {
    const { timed } = layoutGrid([ev("2026-07-15T07:00:00Z", "2026-07-15T08:00:00Z")], ["2026-07-15"]);
    expect(timed[0][0]).toMatchObject({ top: px(9), startLabel: "09:00" });
  });
});

describe("Hilfsfunktionen", () => {
  it("pxToTime rundet auf 30 Minuten ab", () => {
    expect(pxToTime(0)).toBe("06:00");
    expect(pxToTime(px(14, 40))).toBe("14:30");
    expect(pxToTime(GRID_HEIGHT_PX + 50)).toBe("23:30");
  });

  it("nowLinePx in Berlin-Zeit, außerhalb 06–24 Uhr null", () => {
    expect(nowLinePx(new Date("2026-12-09T09:30:00Z"))).toBe(px(10, 30));
    expect(nowLinePx(new Date("2026-07-15T08:00:00Z"))).toBe(px(10));
    expect(nowLinePx(new Date("2026-12-09T03:00:00Z"))).toBeNull();
  });
});
