"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configured } from "@/lib/outlook/graph";
import { syncOutlookEvent } from "@/lib/outlook/sync";

export async function retryOutlook() {
  const {data:{user}} = await (await createClient()).auth.getUser();
  if (!user || user.id !== process.env.CAPTURE_USER_ID || !configured()) return;
  const {data,error} = await createAdminClient().from("outlook_queue").select("event_id,version,synced_version")
    .eq("user_id",user.id).order("event_id");
  if (error) throw new Error("Outlook-Status konnte nicht geladen werden");
  // Small batch; retry button remains available for further entries.
  for (const row of (data ?? []).filter(r=>r.version !== r.synced_version).slice(0,3)) {
    await syncOutlookEvent(user.id,row.event_id);
  }
  revalidatePath("/termine");
}
