"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createTodo } from "@/lib/actions/todos";
import { isInboxNote, stripInboxPrefix } from "@/lib/inbox";
import { TodoArea, TodoUrgency } from "@/lib/types";

/**
 * Aktionen für die Inbox-Karte auf /heute.
 * Laufen mit der normalen User-Session (RLS), kein Service-Role-Key.
 */

const AREAS: TodoArea[] = ["erik", "arbeit"];
const URGENCIES: TodoUrgency[] = ["today", "this_week", "this_month", "someday"];

function revalidateInbox() {
  revalidatePath("/heute");
  revalidatePath("/arbeit");
  revalidatePath("/erik/todos");
}

async function loadInboxNote(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("notes").select("id, title, content").eq("id", id).single();
  if (error || !data) throw new Error("Notiz nicht gefunden");
  if (!isInboxNote(data.title)) throw new Error("Keine Inbox-Notiz");
  return { supabase, note: data as { id: string; title: string; content: string | null } };
}

/** "→ To-do": To-do anlegen, Notiz löschen (leer) bzw. Präfix entfernen (mit Inhalt). */
export async function inboxToTodo(formData: FormData) {
  const id = String(formData.get("id"));
  const areaInput = String(formData.get("area") ?? "") as TodoArea;
  const urgencyInput = String(formData.get("urgency") ?? "") as TodoUrgency;
  const area = AREAS.includes(areaInput) ? areaInput : "erik";
  const urgency = URGENCIES.includes(urgencyInput) ? urgencyInput : "this_week";

  const { supabase, note } = await loadInboxNote(id);
  const title = stripInboxPrefix(note.title) || "Ohne Titel";

  const todoData = new FormData();
  todoData.set("area", area);
  todoData.set("title", title);
  todoData.set("urgency", urgency);
  await createTodo(todoData);

  const { error } = (note.content ?? "").trim()
    ? await supabase.from("notes").update({ title }).eq("id", id)
    : await supabase.from("notes").delete().eq("id", id);
  if (error) throw error;
  revalidateInbox();
}

/** "Behalten": nur den Präfix entfernen → normale Notiz unter Arbeit. */
export async function keepInboxNote(formData: FormData) {
  const id = String(formData.get("id"));
  const { supabase, note } = await loadInboxNote(id);
  const { error } = await supabase
    .from("notes")
    .update({ title: stripInboxPrefix(note.title) || "Ohne Titel" })
    .eq("id", id);
  if (error) throw error;
  revalidateInbox();
}

/** "Löschen": Notiz entfernen (Bestätigung passiert in der Oberfläche). */
export async function deleteInboxNote(formData: FormData) {
  const id = String(formData.get("id"));
  const { supabase } = await loadInboxNote(id);
  const { error } = await supabase.from("notes").delete().eq("id", id);
  if (error) throw error;
  revalidateInbox();
}
