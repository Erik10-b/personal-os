import { createClient } from "@/lib/supabase/server";
import { EventArea, EventRow } from "@/lib/types";

/** Termine eines Bereichs, ohne Angabe alle. */
export async function getEvents(area?: EventArea): Promise<EventRow[]> {
  const supabase = await createClient();
  let query = supabase.from("events").select("*");
  if (area) query = query.eq("area", area);
  const { data, error } = await query.order("starts_at", { ascending: true });

  if (error) throw error;
  return data ?? [];
}
