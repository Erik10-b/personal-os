import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventRow } from "@/lib/types";

/**
 * Prüft das Tagesfenster von /heute (lib/services/dashboard.ts) auf einem UTC-Server:
 * Welche Grenzen gehen an Supabase und Outlook, und welche Outlook-Termine gelten als "heute"?
 */

type Call = { table: string; method: string; args: unknown[] };
const calls: Call[] = [];
const outlook = { events: [] as EventRow[], args: [] as Date[][] };

function chain(table: string) {
  const builder: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(builder, {
    get(_t, prop: string) {
      if (prop === "then") {
        return (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
      }
      return (...args: unknown[]) => {
        calls.push({ table, method: prop, args });
        return proxy;
      };
    },
  });
  return proxy;
}

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: (table: string) => chain(table) }) }));
vi.mock("@/lib/services/outlook", () => ({
  getOutlookEvents: async (from: Date, to: Date) => {
    outlook.args.push([from, to]);
    return outlook.events;
  },
}));

const { getDashboardData } = await import("@/lib/services/dashboard");

function outlookEvent(startsAt: string, title = startsAt): EventRow {
  return {
    id: `outlook:x:${startsAt}`,
    user_id: "",
    area: "allgemein",
    title,
    starts_at: startsAt,
    ends_at: null,
    note: null,
    category: "Outlook",
    color: null,
    created_at: startsAt,
    updated_at: startsAt,
  };
}

const arg = (table: string, method: string) => calls.find((c) => c.table === table && c.method === method)?.args;

beforeEach(() => {
  calls.length = 0;
  outlook.args.length = 0;
  outlook.events = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("getDashboardData – Tagesgrenzen Europe/Berlin", () => {
  const cases = [
    { name: "Winter 23:30", now: "2026-01-15T22:30:00Z", today: "2026-01-15", start: "2026-01-14T23:00:00.000Z", end: "2026-01-15T23:00:00.000Z", month: "2026-01-01" },
    { name: "Winter 00:30", now: "2026-01-15T23:30:00Z", today: "2026-01-16", start: "2026-01-15T23:00:00.000Z", end: "2026-01-16T23:00:00.000Z", month: "2026-01-01" },
    { name: "Sommer 23:30", now: "2026-07-15T21:30:00Z", today: "2026-07-15", start: "2026-07-14T22:00:00.000Z", end: "2026-07-15T22:00:00.000Z", month: "2026-07-01" },
    { name: "Sommer 00:30", now: "2026-07-15T22:30:00Z", today: "2026-07-16", start: "2026-07-15T22:00:00.000Z", end: "2026-07-16T22:00:00.000Z", month: "2026-07-01" },
    { name: "Monatswechsel 00:30", now: "2026-07-31T22:30:00Z", today: "2026-08-01", start: "2026-07-31T22:00:00.000Z", end: "2026-08-01T22:00:00.000Z", month: "2026-08-01" },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      vi.setSystemTime(new Date(c.now));
      const data = await getDashboardData();

      expect(data.todayStr).toBe(c.today);
      expect(arg("events", "lt")).toEqual(["starts_at", c.end]);
      expect(String(arg("events", "or")?.[0])).toContain(c.start);
      expect(arg("todos", "lte")).toEqual(["due_date", c.today]);
      expect(arg("transactions", "gte")).toEqual(["occurred_on", c.month]);
      expect(outlook.args[0].map((d) => d.toISOString())).toEqual([c.start, c.end]);
      expect(data.habitDays[2]).toBe(c.today);
    });
  }

  it("Outlook-Termine kurz nach Mitternacht gehören zum neuen Tag", async () => {
    vi.setSystemTime(new Date("2026-01-15T23:30:00Z")); // 00:30 Berlin am 16.01.
    outlook.events = [
      outlookEvent("2026-01-15T22:45:00.000Z", "gestern 23:45"),
      outlookEvent("2026-01-15T23:15:00.000Z", "heute 00:15"),
      outlookEvent("2026-01-16T22:30:00.000Z", "heute 23:30"),
      outlookEvent("2026-01-16T23:00:00.000Z", "morgen 00:00"),
    ];
    const data = await getDashboardData();
    expect(data.todayEvents.map((e) => e.title)).toEqual(["heute 00:15", "heute 23:30"]);
  });
});
