import { describe, expect, it } from "vitest";
import { isInboxNote, stripInboxPrefix } from "@/lib/inbox";

describe("isInboxNote", () => {
  it("erkennt den Präfix unabhängig von Groß-/Kleinschreibung und Leerzeichen", () => {
    expect(isInboxNote("Inbox: Idee X")).toBe(true);
    expect(isInboxNote("inbox:x")).toBe(true);
    expect(isInboxNote("INBOX: laut")).toBe(true);
    expect(isInboxNote("  Inbox:  x ")).toBe(true);
    expect(isInboxNote("Inbox:")).toBe(true);
  });

  it("lehnt andere Titel ab", () => {
    expect(isInboxNote("Inboxen")).toBe(false);
    expect(isInboxNote("Inbox Idee")).toBe(false);
    expect(isInboxNote("Meine Inbox: Idee")).toBe(false);
    expect(isInboxNote("")).toBe(false);
    expect(isInboxNote(null)).toBe(false);
    expect(isInboxNote(undefined)).toBe(false);
  });
});

describe("stripInboxPrefix", () => {
  it("entfernt den Präfix und trimmt", () => {
    expect(stripInboxPrefix("Inbox: Idee X")).toBe("Idee X");
    expect(stripInboxPrefix("inbox:x")).toBe("x");
    expect(stripInboxPrefix("  Inbox:  x ")).toBe("x");
    expect(stripInboxPrefix("Inbox:")).toBe("");
  });

  it("lässt Titel ohne Präfix unverändert (nur getrimmt)", () => {
    expect(stripInboxPrefix("Inboxen")).toBe("Inboxen");
    expect(stripInboxPrefix(" Kapitel 3 ")).toBe("Kapitel 3");
    expect(stripInboxPrefix("Idee: Inbox: x")).toBe("Idee: Inbox: x");
  });
});
