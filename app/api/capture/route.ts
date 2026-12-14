import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { syncOutlookEvent } from "@/lib/outlook/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseCapturePayload, type CaptureItem } from "@/lib/capture/parsePayload";

/**
 * POST /api/capture
 * Schnellerfassung von außen (Hermes-Agent über Telegram-Sprachnachrichten).
 * Legt genau EINEN Eintrag an: todo, event oder note. Kein Lesen, kein Löschen.
 *
 * Header:  Authorization: Bearer <CAPTURE_TOKEN>
 * Body:    { "type": "todo", "title": "...", "area": "arbeit", "urgency": "this_week", ...,
 *            "idempotency_key": "tg:123:456:1" }   ← optional, max. 200 Zeichen
 *
 * Duplikatschutz: Mit idempotency_key wird der Schlüssel ZUERST in capture_keys reserviert
 * (Primärschlüssel → die Datenbank entscheidet race-sicher, wer zuerst kam). Wer zu spät kommt,
 * bekommt den vorhandenen Datensatz als { ok: true, duplicate: true, id } zurück, ohne zweiten Insert.
 */

type AdminClient = ReturnType<typeof createAdminClient>;

/** Wie lange ein paralleler Request auf den ersten wartet, bevor er 409 meldet. */
const WAIT_FOR_FIRST_MS = 3000;
const POLL_MS = 200;
/** Ein reservierter Schlüssel ohne Datensatz gilt nach dieser Zeit als verwaist (Absturz mittendrin). */
const STALE_CLAIM_MS = 60_000;

function tokenMatches(header: string | null, expected: string): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const given = createHash("sha256").update(header.slice(7)).digest();
  const wanted = createHash("sha256").update(expected).digest();
  return timingSafeEqual(given, wanted);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function insertItem(supabase: AdminClient, userId: string, item: CaptureItem) {
  if (item.type === "todo") {
    return supabase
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
  }
  if (item.type === "event") {
    return supabase
      .from("events")
      .insert({
        user_id: userId,
        area: item.area,
        title: item.title,
        starts_at: item.starts_at,
        ends_at: item.ends_at,
        note: item.note,
        category: item.category,
        reminder_minutes: item.reminder_minutes,
      })
      .select("id")
      .single();
  }
  return supabase
    .from("notes")
    .insert({ user_id: userId, title: item.title, content: item.content })
    .select("id")
    .single();
}

type Claim =
  | { kind: "claimed" }
  | { kind: "duplicate"; type: string; id: string }
  | { kind: "busy" }
  | { kind: "error" };

/** Reserviert den Schlüssel. Bei Konflikt: auf den ersten Request warten und dessen Datensatz liefern. */
async function claimKey(supabase: AdminClient, userId: string, key: string, type: string): Promise<Claim> {
  const insert = () => supabase.from("capture_keys").insert({ key, user_id: userId, type });

  let { error } = await insert();
  if (!error) return { kind: "claimed" };
  if (error.code !== "23505") {
    console.error("[capture] Schlüssel reservieren fehlgeschlagen", error);
    return { kind: "error" };
  }

  const deadline = Date.now() + WAIT_FOR_FIRST_MS;
  let triedStale = false;
  for (;;) {
    const { data, error: readError } = await supabase
      .from("capture_keys")
      .select("type, record_id, created_at")
      .eq("key", key)
      .eq("user_id", userId)
      .maybeSingle();
    if (readError) {
      console.error("[capture] Schlüssel lesen fehlgeschlagen", readError);
      return { kind: "error" };
    }
    if (data?.record_id) return { kind: "duplicate", type: data.type, id: data.record_id };

    // Verwaister Schlüssel (erster Request ist mittendrin abgestürzt) → einmal freigeben und neu reservieren.
    const stale = !data || Date.now() - new Date(data.created_at).getTime() > STALE_CLAIM_MS;
    if (stale && !triedStale) {
      triedStale = true;
      if (data) {
        await supabase
          .from("capture_keys")
          .delete()
          .eq("key", key)
          .is("record_id", null)
          .lt("created_at", new Date(Date.now() - STALE_CLAIM_MS).toISOString());
      }
      ({ error } = await insert());
      if (!error) return { kind: "claimed" };
      if (error.code !== "23505") return { kind: "error" };
      continue;
    }

    if (Date.now() >= deadline) return { kind: "busy" };
    await sleep(POLL_MS);
  }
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
  const { item, idempotencyKey } = parsed;

  if (idempotencyKey) {
    const claim = await claimKey(supabase, userId, idempotencyKey, item.type);
    if (claim.kind === "duplicate") {
      const outlook = claim.type === "event" ? await syncOutlookEvent(userId,claim.id) : undefined;
      return Response.json({ ok: true, duplicate: true, type: claim.type, id: claim.id, ...(outlook ? {outlook_sync:outlook} : {}) });
    }
    if (claim.kind === "busy") {
      return Response.json({ ok: false, error: "gleicher Eintrag wird gerade gespeichert" }, { status: 409 });
    }
    if (claim.kind === "error") {
      return Response.json({ ok: false, error: "speichern fehlgeschlagen" }, { status: 500 });
    }
  }

  const result = await insertItem(supabase, userId, item);

  if (result.error || !result.data) {
    console.error("[capture] speichern fehlgeschlagen", result.error);
    // Reservierung freigeben, damit ein Neuversuch mit demselben Schlüssel speichern kann.
    if (idempotencyKey) await supabase.from("capture_keys").delete().eq("key", idempotencyKey).is("record_id", null);
    return Response.json({ ok: false, error: "speichern fehlgeschlagen" }, { status: 500 });
  }

  if (idempotencyKey) {
    const { error } = await supabase
      .from("capture_keys")
      .update({ record_id: result.data.id })
      .eq("key", idempotencyKey);
    // Datensatz ist gespeichert → trotzdem ok melden. Risiko: verwaister Schlüssel, siehe STALE_CLAIM_MS.
    if (error) console.error("[capture] Schlüssel abschließen fehlgeschlagen", error);
  }

  revalidatePath("/heute");
  if (item.type === "todo") revalidatePath(item.area === "arbeit" ? "/arbeit" : "/erik/todos");
  if (item.type === "event") {
    revalidatePath("/termine");
    if (item.area === "fussball") revalidatePath("/fussball");
  }
  if (item.type === "note") revalidatePath("/arbeit");

  const outlook = item.type === "event" ? await syncOutlookEvent(userId,result.data.id) : undefined;
  return Response.json({ ok: true, type: item.type, id: result.data.id, ...(outlook ? {outlook_sync:outlook} : {}) });
}
