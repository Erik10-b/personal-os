import { createClient } from "@/lib/supabase/server";
import { NoteRow } from "@/lib/types";
import { isInboxNote } from "@/lib/inbox";

export async function getNotes(): Promise<NoteRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notes")
    .select("*")
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getNote(id: string): Promise<NoteRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("notes").select("*").eq("id", id).single();
  if (error) return null;
  return data;
}

/** Inbox-Notizen (Titel beginnt mit "Inbox:"), älteste zuerst. */
export async function getInboxNotes(): Promise<NoteRow[]> {
  const supabase = await createClient();
  // ilike grenzt grob ein, isInboxNote prüft exakt (Präfix am Anfang, Leerzeichen getrimmt).
  const { data, error } = await supabase
    .from("notes")
    .select("*")
    .ilike("title", "%inbox:%")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []).filter((note) => isInboxNote(note.title));
}
