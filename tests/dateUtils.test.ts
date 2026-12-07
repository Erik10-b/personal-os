import { describe, expect, it } from "vitest";
import { addDaysToKey, formatTimeInAppZone, startOfDayUtc, todayKey } from "@/lib/dateUtils";

// Läuft absichtlich auch mit TZ=UTC (wie auf Vercel): `TZ=UTC npm test`.

describe("dateUtils – Erwartungen aus Audit TASK-004", () => {
  it("todayKey", () => {
    expect(todayKey(new Date("2026-11-14T23:30:00Z"))).toBe("2026-11-15");
    expect(todayKey(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(todayKey(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });

  it("addDaysToKey", () => {
    expect(addDaysToKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("startOfDayUtc", () => {
    expect(startOfDayUtc("2026-11-15").toISOString()).toBe("2026-11-14T23:00:00.000Z");
    expect(startOfDayUtc("2026-07-01").toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(startOfDayUtc("2026-03-29").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(startOfDayUtc("2026-10-25").toISOString()).toBe("2026-10-24T22:00:00.000Z");
  });

  it("formatTimeInAppZone", () => {
    expect(formatTimeInAppZone("2026-11-15T08:00:00Z")).toBe("09:00");
  });
});

describe("dateUtils – 23:30 und 00:30 Berlin, Winter und Sommer", () => {
  const cases = [
    { name: "Winter 23:30", utc: "2026-01-15T22:30:00Z", day: "2026-01-15", time: "23:30" },
    { name: "Winter 00:30", utc: "2026-01-15T23:30:00Z", day: "2026-01-16", time: "00:30" },
    { name: "Sommer 23:30", utc: "2026-07-15T21:30:00Z", day: "2026-07-15", time: "23:30" },
    { name: "Sommer 00:30", utc: "2026-07-15T22:30:00Z", day: "2026-07-16", time: "00:30" },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const instant = new Date(c.utc);
      expect(todayKey(instant)).toBe(c.day);
      expect(formatTimeInAppZone(c.utc)).toBe(c.time);
      // Der Zeitpunkt liegt im Tagesfenster [00:00, 24:00) Berlin seines Tages
      const start = startOfDayUtc(c.day).getTime();
      const end = startOfDayUtc(addDaysToKey(c.day, 1)).getTime();
      expect(instant.getTime()).toBeGreaterThanOrEqual(start);
      expect(instant.getTime()).toBeLessThan(end);
    });
  }

  it("Tage mit Zeitumstellung sind 23 bzw. 25 Stunden lang", () => {
    const hours = (day: string) => (startOfDayUtc(addDaysToKey(day, 1)).getTime() - startOfDayUtc(day).getTime()) / 3_600_000;
    expect(hours("2026-03-29")).toBe(23);
    expect(hours("2026-10-25")).toBe(25);
    expect(hours("2026-12-07")).toBe(24);
  });
});
