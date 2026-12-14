import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { configured, decrypt, encrypt, eventPayload, exchange, graph, propertyId, type DesiredEvent } from "./graph";

type QueueRow = { event_id: string; version: number; desired: DesiredEvent | null; graph_id: string | null };
export type SyncStatus = "synced" | "pending" | "disabled";

export async function syncOutlookEvent(userId: string, eventId: string): Promise<SyncStatus> {
  if (!configured() || userId !== process.env.CAPTURE_USER_ID) return "disabled";
  const db = createAdminClient();
  const lease = randomUUID();
  let claimed = false;
  try {
    const { data: connection, error: connectionError } = await db.from("outlook_connection")
      .select("calendar_id,refresh_ciphertext").eq("user_id",userId).maybeSingle();
    if (connectionError) throw connectionError;
    if (!connection) return "disabled";
    const { data, error } = await db.rpc("outlook_claim",{p_user:userId,p_event:eventId,p_lease:lease});
    if (error) throw error;
    const job = data?.[0] as QueueRow | undefined;
    if (!job) {
      const {data: row, error: readError} = await db.from("outlook_queue").select("version,synced_version")
        .eq("event_id",eventId).eq("user_id",userId).maybeSingle();
      if (readError) throw readError;
      return !row || row.version === row.synced_version ? "synced" : "pending";
    }
    claimed = true;
    const token = await exchange({grant_type:"refresh_token",refresh_token:decrypt(connection.refresh_ciphertext)});
    if (token.refresh) {
      const {error: saveError} = await db.from("outlook_connection")
        .update({refresh_ciphertext:encrypt(token.refresh)}).eq("user_id",userId)
        .eq("refresh_ciphertext",connection.refresh_ciphertext);
      if (saveError) throw saveError;
    }
    const root = "/me/calendars/" + encodeURIComponent(connection.calendar_id) + "/events";
    // Reconcile by a durable event property, even after an interrupted POST.
    const filter = "singleValueExtendedProperties/Any(ep: ep/id eq '" + propertyId +
      "' and ep/value eq '" + job.event_id + "')";
    const matches = await graph(token.access,root + "?" + new URLSearchParams({$filter:filter,$select:"id",$top:"2"})) as {value:{id:string}[]; "@odata.nextLink"?:string};
    if (matches.value.length > 1 || matches["@odata.nextLink"]) throw new Error("Outlook duplicate conflict");
    let remoteId = matches.value[0]?.id ?? null;
    if (job.desired) {
      const payload = eventPayload(job.desired);
      if (remoteId) await graph(token.access,root + "/" + encodeURIComponent(remoteId),"PATCH",payload);
      else {
        const created = await graph(token.access,root,"POST",{...payload,transactionId:job.event_id,
          singleValueExtendedProperties:[{id:propertyId,value:job.event_id}]}) as {id?:string};
        if (!created.id) throw new Error("Outlook event id missing");
        remoteId = created.id;
      }
    } else if (remoteId) {
      await graph(token.access,root + "/" + encodeURIComponent(remoteId),"DELETE");
      remoteId = null;
    }
    const {error: finishError} = await db.from("outlook_queue")
      .update({graph_id:remoteId,synced_version:job.version,lease:null,lease_until:null,last_error:null})
      .eq("event_id",eventId).eq("user_id",userId).eq("lease",lease);
    if (finishError) throw finishError;
    const {data: latest,error: latestError} = await db.from("outlook_queue").select("version,synced_version")
      .eq("event_id",eventId).eq("user_id",userId).maybeSingle();
    if (latestError) throw latestError;
    return latest && latest.version !== latest.synced_version ? "pending" : "synced";
  } catch {
    // Never log tokens, event content, or Graph error response bodies.
    if (claimed) await db.from("outlook_queue").update({lease:null,lease_until:null,last_error:"Outlook-Synchronisation fehlgeschlagen"})
      .eq("event_id",eventId).eq("user_id",userId).eq("lease",lease);
    return "pending";
  }
}
