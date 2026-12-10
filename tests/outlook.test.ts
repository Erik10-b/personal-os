import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cached = vi.hoisted(() => ({ value: { ics: "", fetchedAt: 0 } }));
vi.mock("next/cache", () => ({ unstable_cache: () => async () => cached.value }));

import { getOutlookEvents } from "@/lib/services/outlook";

const NOW = new Date("2026-12-10T10:00:00Z");
const FROM = new Date("2026-12-09T23:00:00Z");
const TO = new Date("2026-12-10T23:00:00Z");

function ics(title: string): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:test-1",
    "DTSTART:20261210T070000Z",
    "DTEND:20261210T080000Z",
    `SUMMARY:${title}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

const titles = async () => (await getOutlookEvents(FROM, TO)).map((e) => e.title);

describe("Outlook-Zwischenspeicher", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.stubEnv("OUTLOOK_ICS_URL", "https://example.test/kalender.ics");
    vi.stubGlobal("fetch", fetchMock.mockReset());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("nutzt den Zwischenspeicher, solange er höchstens eine Minute alt ist", async () => {
    cached.value = { ics: ics("gespeichert"), fetchedAt: NOW.getTime() - 60_000 };
    expect(await titles()).toEqual(["gespeichert"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("holt bei älterem Stand sofort neu, statt erst noch den alten zu zeigen", async () => {
    cached.value = { ics: ics("alt"), fetchedAt: NOW.getTime() - 61_000 };
    fetchMock.mockResolvedValue(new Response(ics("neu")));
    expect(await titles()).toEqual(["neu"]);
  });

  it("zeigt den alten Stand, wenn Outlook nicht antwortet", async () => {
    cached.value = { ics: ics("alt"), fetchedAt: NOW.getTime() - 3_600_000 };
    fetchMock.mockRejectedValue(new Error("fetch failed"));
    expect(await titles()).toEqual(["alt"]);
  });
});
