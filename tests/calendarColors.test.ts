import { describe, expect, it } from "vitest";
import { eventKind, kindClassFor, type EventKind } from "@/lib/calendar/colors";

const cases: Record<EventKind, string[]> = {
  focus: ["🧠 Deep Work 2", "Work 1", "work3", "Lerntag Regelungstechnik"],
  sport: ["🏋️ Gym", "Sauna", "Padel mit Jan", "Fußball – Training", "Fussballspiel"],
  break: ["🥣 Pause – Mittagessen", "Quark", "Meal Prep", "Einkaufen"],
  partner: ["❤️ Date", "Übernachten bei Lisa"],
  system: ["Tagesabschluss", "🗓️ System Sunday", "Shutdown-Ritual"],
  appointment: ["Bafög", "Jour Fixe groß", "Daten sichern", "Update Roboter", "Workshop ROS"],
};

describe("eventKind", () => {
  for (const [kind, titles] of Object.entries(cases)) {
    for (const title of titles) {
      it(`"${title}" → ${kind}`, () => expect(eventKind(title)).toBe(kind));
    }
  }

  it("ignoriert Groß-/Kleinschreibung, Emojis und Gedankenstriche", () => {
    expect(eventKind("DEEP WORK")).toBe("focus");
    expect(eventKind("🧠Work 2")).toBe("focus");
    expect(eventKind("Pause — Essen")).toBe("break");
  });
});

describe("kindClassFor", () => {
  it("färbt nur Outlook-Termine nach Art", () => {
    expect(kindClassFor({ id: "outlook:abc:2026-12-09", title: "Gym" }, "tg")).toBe("tg-kind-sport");
    expect(kindClassFor({ id: "outlook:abc:2026-12-09", title: "Bafög" }, "cal")).toBe("cal-kind-appointment");
    expect(kindClassFor({ id: "3f2a-uuid", title: "Gym" }, "tg")).toBeNull();
  });
});
