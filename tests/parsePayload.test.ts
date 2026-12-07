import { describe, expect, it } from "vitest";
import { parseCapturePayload } from "@/lib/capture/parsePayload";

describe("parseCapturePayload – idempotency_key", () => {
  it("ohne Schlüssel → null", () => {
    const r = parseCapturePayload({ type: "note", title: "Inbox: x" });
    expect(r).toMatchObject({ ok: true, idempotencyKey: null });
  });

  it("Schlüssel wird getrimmt übernommen", () => {
    const r = parseCapturePayload({ type: "note", title: "Inbox: x", idempotency_key: "  tg:1:2:1 " });
    expect(r).toMatchObject({ ok: true, idempotencyKey: "tg:1:2:1" });
  });

  it("genau 200 Zeichen ok, 201 nicht", () => {
    expect(parseCapturePayload({ type: "note", title: "x", idempotency_key: "a".repeat(200) }).ok).toBe(true);
    expect(parseCapturePayload({ type: "note", title: "x", idempotency_key: "a".repeat(201) }).ok).toBe(false);
  });

  it("kein String → Fehler", () => {
    expect(parseCapturePayload({ type: "note", title: "x", idempotency_key: 123 }).ok).toBe(false);
  });

  it("Schlüssel ändert nichts am Eintrag selbst", () => {
    const r = parseCapturePayload({ type: "todo", title: "A", idempotency_key: "k" });
    expect(r.ok && r.item).toEqual({ type: "todo", area: "erik", title: "A", due_date: null, urgency: "this_week", priority: "medium", key: false });
  });
});
