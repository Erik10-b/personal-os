import type { EventArea, TodoArea, TodoPriority, TodoUrgency } from "@/lib/types";

/**
 * Prüft die Nutzlast von POST /api/capture (Hermes-Agent, Sprachnotizen).
 * Reine Funktion ohne Seiteneffekte, damit sie leicht testbar ist.
 */

export type CaptureItem =
  | {
      type: "todo";
      area: TodoArea;
      title: string;
      due_date: string | null;
      urgency: TodoUrgency;
      priority: TodoPriority;
      key: boolean;
    }
  | {
      type: "event";
      area: EventArea;
      title: string;
      starts_at: string;
      ends_at: string | null;
      note: string | null;
      category: string | null;
      reminder_minutes: number;
    }
  | {
      type: "note";
      title: string;
      content: string;
    };

export type ParseResult =
  | { ok: true; item: CaptureItem; idempotencyKey: string | null }
  | { ok: false; error: string };

const TODO_AREAS: TodoArea[] = ["erik", "arbeit"];
const EVENT_AREAS: EventArea[] = ["allgemein", "fussball"];
const URGENCIES: TodoUrgency[] = ["today", "this_week", "this_month", "someday"];
const PRIORITIES: TodoPriority[] = ["high", "medium", "low"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// ISO-Zeitpunkt MIT Zeitzone (Z oder ±hh:mm), damit nichts in der Server-Zeitzone landet.
const ISO_WITH_TZ_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return text(value, max) ?? undefined; // undefined = ungültig
}

function pick<T extends string>(value: unknown, allowed: T[], fallback: T): T | undefined {
  if (value === undefined || value === null || value === "") return fallback;
  return allowed.includes(value as T) ? (value as T) : undefined;
}

function isValidDate(key: string): boolean {
  if (!DATE_RE.test(key)) return false;
  const d = new Date(`${key}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

function isValidInstant(value: string): boolean {
  // isValidDate verhindert, dass z. B. 2026-02-30 still zum 2. März wird.
  return ISO_WITH_TZ_RE.test(value) && isValidDate(value.slice(0, 10)) && !Number.isNaN(new Date(value).getTime());
}

export function parseCapturePayload(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "body muss ein Objekt sein" };
  }
  const b = body as Record<string, unknown>;

  // Optionaler Duplikatschutz-Schlüssel (z. B. "tg:<chat>:<msg>:<n>" oder ein sha256-Hash).
  const idempotencyKey = optionalText(b.idempotency_key, 200);
  if (idempotencyKey === undefined) {
    return { ok: false, error: "idempotency_key ungültig (1–200 Zeichen)" };
  }
  const item = parseItem(b);
  return item.ok ? { ...item, idempotencyKey } : item;
}

function parseItem(b: Record<string, unknown>): { ok: true; item: CaptureItem } | { ok: false; error: string } {

  if (b.type === "todo") {
    const title = text(b.title, 200);
    if (!title) return { ok: false, error: "title ungültig (1–200 Zeichen)" };

    const area = pick(b.area, TODO_AREAS, "erik");
    if (!area) return { ok: false, error: "area ungültig (erik | arbeit)" };

    const urgency = pick(b.urgency, URGENCIES, "this_week");
    if (!urgency) return { ok: false, error: "urgency ungültig (today | this_week | this_month | someday)" };

    const priority = pick(b.priority, PRIORITIES, "medium");
    if (!priority) return { ok: false, error: "priority ungültig (high | medium | low)" };

    let due_date: string | null = null;
    if (b.due_date !== undefined && b.due_date !== null && b.due_date !== "") {
      if (typeof b.due_date !== "string" || !isValidDate(b.due_date)) {
        return { ok: false, error: "due_date ungültig (YYYY-MM-DD)" };
      }
      due_date = b.due_date;
    }

    return {
      ok: true,
      item: { type: "todo", area, title, due_date, urgency, priority, key: b.key === true },
    };
  }

  if (b.type === "event") {
    const title = text(b.title, 200);
    if (!title) return { ok: false, error: "title ungültig (1–200 Zeichen)" };

    const area = pick(b.area, EVENT_AREAS, "allgemein");
    if (!area) return { ok: false, error: "area ungültig (allgemein | fussball)" };

    if (typeof b.starts_at !== "string" || !isValidInstant(b.starts_at)) {
      return { ok: false, error: "starts_at ungültig (ISO mit Zeitzone, z. B. 2026-12-09T14:00:00+01:00)" };
    }

    let ends_at: string | null = null;
    if (b.ends_at !== undefined && b.ends_at !== null && b.ends_at !== "") {
      if (typeof b.ends_at !== "string" || !isValidInstant(b.ends_at)) {
        return { ok: false, error: "ends_at ungültig (ISO mit Zeitzone)" };
      }
      if (new Date(b.ends_at).getTime() < new Date(b.starts_at).getTime()) {
        return { ok: false, error: "ends_at liegt vor starts_at" };
      }
      ends_at = b.ends_at;
    }

    const note = optionalText(b.note, 2000);
    if (note === undefined) return { ok: false, error: "note ungültig (max. 2000 Zeichen)" };
    const category = optionalText(b.category, 50);
    if (category === undefined) return { ok: false, error: "category ungültig (max. 50 Zeichen)" };

    const reminder = b.reminder_minutes === undefined ? 30 : b.reminder_minutes;
    if (typeof reminder !== "number" || !Number.isInteger(reminder) || reminder < 0 || reminder > 10080) {
      return { ok: false, error: "reminder_minutes ungültig (0–10080)" };
    }
    return {
      ok: true,
      item: { type: "event", area, title, starts_at: b.starts_at, ends_at, note, category, reminder_minutes: reminder },
    };
  }

  if (b.type === "note") {
    const title = text(b.title, 200);
    if (!title) return { ok: false, error: "title ungültig (1–200 Zeichen)" };
    const content = typeof b.content === "string" ? b.content.trim() : "";
    if (content.length > 10000) return { ok: false, error: "content zu lang (max. 10000 Zeichen)" };
    return { ok: true, item: { type: "note", title, content } };
  }

  return { ok: false, error: "type ungültig (todo | event | note)" };
}
