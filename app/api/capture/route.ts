import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseCapturePayload } from "@/lib/capture/parsePayload";

/**
 * POST /api/capture
 * Schnellerfassung von außen (Hermes-Agent über Telegram-Sprachnachrichten).
 * Legt genau EINEN Eintrag an: todo, event oder note. Kein Lesen, kein Löschen.
 *
 * Header:  Authorization: Bearer <CAPTURE_TOKEN>
 * Body:    { "type": "todo", "title": "...", "area": "arbeit", "urgency": "this_week", ... }
 */

function tokenMatches(header: string | null, expected: string): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const given = createHash("sha256").update(header.slice(7)).digest();
  const wanted = createHash("sha256").update(expected).digest();
  return timingSafeEqual(given, wanted);
}

export async function POST(request: Request) {
  const token = process.env.CAPTURE_TOKEN;
  const userId = process.env.CAPTURE_USER_ID;
  if (!token || !userId || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ ok: false, error: "nicht konfiguriert" }, { status: 503 });
  }

  if (!tokenMatches(request.headers.get("authorization"), token)) {
    return Response.json({ ok: false, error: "nicht autorisiert" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "kein gültiges JSON" }, { status: 400 });
  }

  const parsed = parseCapturePayload(body);
  if (!parsed.ok) {
    return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  const supabase = createAdminClient();
  const item = parsed.item;
  let result: { data: { id: string } | null; error: unknown };

  if (item.type === "todo") {
    result = await supabase
      .from("todos")
      .insert({
        user_id: userId,
        area: item.area,
        title: item.title,
        due_date: item.due_date,
        urgency: item.urgency,
        priority: item.priority,
        key: item.key,
      })
      .select("id")
      .single();
  } else if (item.type === "event") {
    result = await supabase
      .from("events")
      .insert({
        user_id: userId,
        area: item.area,
        title: item.title,
        starts_at: item.starts_at,
        ends_at: item.ends_at,
        note: item.note,
        category: item.category,
      })
      .select("id")
      .single();
  } else {
    result = await supabase
      .from("notes")
      .insert({ user_id: userId, title: item.title, content: item.content })
      .select("id")
      .single();
  }

  if (result.error || !result.data) {
    console.error("[capture] speichern fehlgeschlagen", result.error);
    return Response.json({ ok: false, error: "speichern fehlgeschlagen" }, { status: 500 });
  }

  revalidatePath("/heute");
  if (item.type === "todo") revalidatePath(item.area === "arbeit" ? "/arbeit" : "/erik/todos");
  if (item.type === "event") revalidatePath(item.area === "fussball" ? "/fussball" : "/termine");
  if (item.type === "note") revalidatePath("/arbeit");

  return Response.json({ ok: true, type: item.type, id: result.data.id });
}
