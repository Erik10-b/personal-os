"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { EventArea } from "@/lib/types";
import { syncOutlookEvent } from "@/lib/outlook/sync";

function reminderMinutes(formData: FormData) {
  const raw = formData.get("reminder_minutes");
  const value = raw === null ? 30 : Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 10080) throw new Error("Ungültige Erinnerung");
  return value;
}

/** Der Kalender zeigt alle Bereiche, Fußball-Termine stehen zusätzlich unter /fussball. */
function revalidateEvents(area: EventArea) {
  revalidatePath("/termine");
  if (area === "fussball") revalidatePath("/fussball");
}

export async function createEvent(formData: FormData) {
  const area = String(formData.get("area")) as EventArea;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");

  const { data, error } = await supabase.from("events").insert({
    user_id: userData.user.id,
    area,
    title: String(formData.get("title")),
    starts_at: String(formData.get("starts_at")),
    ends_at: formData.get("ends_at") ? String(formData.get("ends_at")) : null,
    note: formData.get("note") ? String(formData.get("note")) : null,
    category: formData.get("category") ? String(formData.get("category")) : null,
    reminder_minutes: reminderMinutes(formData),
  }).select("id").single();

  if (error) throw error;
  await syncOutlookEvent(userData.user.id,data.id);
  revalidateEvents(area);
}

export async function updateEvent(formData: FormData) {
  const id = String(formData.get("id"));
  const area = String(formData.get("area")) as EventArea;
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");
  const { data, error } = await supabase
    .from("events")
    .update({
      title: String(formData.get("title")),
      starts_at: String(formData.get("starts_at")),
      ends_at: formData.get("ends_at") ? String(formData.get("ends_at")) : null,
      note: formData.get("note") ? String(formData.get("note")) : null,
      category: formData.get("category") ? String(formData.get("category")) : null,
      reminder_minutes: reminderMinutes(formData),
    })
    .eq("id", id).eq("user_id",userData.user.id).select("id").maybeSingle();

  if (error) throw error;
  if (data) await syncOutlookEvent(userData.user.id,data.id);
  revalidateEvents(area);
}

export async function deleteEvent(formData: FormData) {
  const id = String(formData.get("id"));
  const area = String(formData.get("area")) as EventArea;
  const supabase = await createClient();

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");
  const { data, error } = await supabase.from("events").delete().eq("id", id).eq("user_id",userData.user.id).select("id").maybeSingle();
  if (error) throw error;
  if (data) await syncOutlookEvent(userData.user.id,data.id);
  revalidateEvents(area);
}
