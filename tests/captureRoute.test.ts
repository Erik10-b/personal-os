import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./helpers/fakeSupabase";

const db = { current: new FakeDb() };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.current.client() }));

const { POST } = await import("@/app/api/capture/route");

const TOKEN = "test-token";
const USER = "11111111-1111-4111-8111-111111111111";

function post(body: unknown, token: string | null = TOKEN) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return POST(new Request("http://localhost/api/capture", { method: "POST", headers, body: JSON.stringify(body) }));
}

beforeEach(() => {
  db.current = new FakeDb();
  process.env.CAPTURE_TOKEN = TOKEN;
  process.env.CAPTURE_USER_ID = USER;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role";
});

describe("POST /api/capture – Grundfälle", () => {
  it("legt ein To-do an", async () => {
    const res = await post({ type: "todo", title: "Kapitel 3 an Dirk schicken", area: "arbeit", priority: "high", due_date: "2026-12-10" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ ok: true, type: "todo" });
    expect(db.current.tables.todos).toHaveLength(1);
    expect(db.current.tables.todos[0]).toMatchObject({ user_id: USER, area: "arbeit", priority: "high", due_date: "2026-12-10" });
  });

  it("legt einen Termin (relative Zeit, von Hermes in ISO mit Offset aufgelöst) an", async () => {
    const res = await post({ type: "event", title: "Treffen mit Benjamin", starts_at: "2026-12-09T14:00:00+01:00" });
    expect(res.status).toBe(200);
    expect(db.current.tables.events[0]).toMatchObject({ starts_at: "2026-12-09T14:00:00+01:00", area: "allgemein" });
  });

  it("lehnt einen Termin ohne Zeitzone ab", async () => {
    const res = await post({ type: "event", title: "Treffen", starts_at: "2026-12-09T14:00:00" });
    expect(res.status).toBe(400);
    expect(db.current.tables.events).toHaveLength(0);
  });

  it("legt eine Inbox-Notiz an", async () => {
    const res = await post({ type: "note", title: "Inbox: Kalibrierung vor Labortag checken", content: "Vor jedem Labortag kurz prüfen." });
    expect(res.status).toBe(200);
    expect(db.current.tables.notes[0]).toMatchObject({ title: "Inbox: Kalibrierung vor Labortag checken" });
  });

  it("401 ohne Token", async () => {
    const res = await post({ type: "note", title: "Inbox: x" }, null);
    expect(res.status).toBe(401);
  });

  it("ohne idempotency_key bleibt das alte Verhalten (zwei Requests = zwei Einträge)", async () => {
    await post({ type: "note", title: "Inbox: x" });
    await post({ type: "note", title: "Inbox: x" });
    expect(db.current.tables.notes).toHaveLength(2);
    expect(db.current.tables.capture_keys).toHaveLength(0);
  });

  it("idempotency_key über 200 Zeichen → 400", async () => {
    const res = await post({ type: "note", title: "Inbox: x", idempotency_key: "k".repeat(201) });
    expect(res.status).toBe(400);
    expect(db.current.tables.notes).toHaveLength(0);
  });
});

describe("POST /api/capture – Duplikatschutz", () => {
  const todo = { type: "todo", title: "Zahnpasta kaufen", idempotency_key: "tg:42:1001:1" };

  it("doppelte Nachricht → derselbe Datensatz, duplicate: true, kein zweiter Insert", async () => {
    const first = await (await post(todo)).json();
    const second = await (await post(todo)).json();
    expect(first).toMatchObject({ ok: true, type: "todo" });
    expect(first.duplicate).toBeUndefined();
    expect(second).toEqual({ ok: true, duplicate: true, type: "todo", id: first.id });
    expect(db.current.tables.todos).toHaveLength(1);
    expect(db.current.insertCalls.todos).toBe(1);
    expect(db.current.tables.capture_keys[0]).toMatchObject({ key: "tg:42:1001:1", user_id: USER, type: "todo", record_id: first.id });
  });

  it("parallele identische Requests → genau ein Insert, alle bekommen dieselbe id", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => post(todo)));
    const bodies = await Promise.all(results.map((r) => r.json()));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(new Set(bodies.map((b) => b.id)).size).toBe(1);
    expect(bodies.filter((b) => b.duplicate === true)).toHaveLength(4);
    expect(db.current.insertCalls.todos).toBe(1);
    expect(db.current.tables.todos).toHaveLength(1);
  });

  it("verschiedene Schlüssel derselben Nachricht (…:1, …:2) → zwei Einträge", async () => {
    await post({ type: "todo", title: "Zahnpasta kaufen", idempotency_key: "tg:42:1001:1" });
    await post({ type: "todo", title: "Mama anrufen", idempotency_key: "tg:42:1001:2" });
    expect(db.current.tables.todos).toHaveLength(2);
  });

  it("Speichern schlägt fehl → Schlüssel wird freigegeben, Neuversuch speichert genau einmal", async () => {
    db.current.failInserts.todos = 1;
    const failed = await post(todo);
    expect(failed.status).toBe(500);
    expect(db.current.tables.capture_keys).toHaveLength(0);

    const retry = await (await post(todo)).json();
    expect(retry).toMatchObject({ ok: true, type: "todo" });
    expect(retry.duplicate).toBeUndefined();
    expect(db.current.tables.todos).toHaveLength(1);
  });

  it("verwaister Schlüssel (> 60 s ohne Datensatz) wird übernommen", async () => {
    db.current.tables.capture_keys.push({
      key: todo.idempotency_key,
      user_id: USER,
      type: "todo",
      record_id: null,
      created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
    });
    const res = await (await post(todo)).json();
    expect(res).toMatchObject({ ok: true, type: "todo" });
    expect(db.current.tables.todos).toHaveLength(1);
    expect(db.current.tables.capture_keys).toHaveLength(1);
    expect(db.current.tables.capture_keys[0].record_id).toBe(res.id);
  });

  it("frischer Schlüssel ohne Datensatz (erster Request hängt) → 409 nach Wartezeit, kein Insert", async () => {
    db.current.tables.capture_keys.push({
      key: todo.idempotency_key,
      user_id: USER,
      type: "todo",
      record_id: null,
      created_at: new Date().toISOString(),
    });
    const res = await post(todo);
    expect(res.status).toBe(409);
    expect(db.current.tables.todos).toHaveLength(0);
  }, 10_000);
});
