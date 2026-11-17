import { createClient } from "@/lib/supabase/server";
import { healthDay } from "@/lib/healthDisplay";

export async function getTodayHealth() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { daily: null, available: false };
  const { data, error } = await db.from("health_daily")
    .select("steps,observed_at").eq("user_id", user.id).eq("day", healthDay()).maybeSingle();
  return { daily: error ? null : data, available: !error };
}
