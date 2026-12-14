import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configured } from "@/lib/outlook/graph";
import { retryOutlook } from "@/lib/actions/outlook";

export async function OutlookStatus({status}:{status?:string}) {
  if (!configured()) return null;
  const {data:{user}} = await (await createClient()).auth.getUser();
  if (!user || user.id !== process.env.CAPTURE_USER_ID) return null;
  const db = createAdminClient();
  const [connection,queue] = await Promise.all([
    db.from("outlook_connection").select("user_id").eq("user_id",user.id).maybeSingle(),
    db.from("outlook_queue").select("version,synced_version").eq("user_id",user.id),
  ]);
  if (connection.error || queue.error) return <p role="status">Outlook: Status nicht verfügbar.</p>;
  const pending = (queue.data ?? []).filter(r=>r.version !== r.synced_version).length;
  return <section aria-label="Outlook-Synchronisation" style={{display:"flex",gap:"1rem",alignItems:"center",flexWrap:"wrap",marginBottom:"1rem"}}>
    <span>Outlook: {connection.data ? (pending ? pending + " ausstehend" : "verbunden") : "nicht verbunden"}</span>
    <a className="btn" href="/api/outlook/connect">{connection.data ? "Erneut verbinden" : "Outlook verbinden"}</a>
    {pending > 0 && <form action={retryOutlook}><button className="btn" type="submit">Jetzt synchronisieren</button></form>}
    {status === "kalender-fehlt" && <span role="alert">Bitte genau einen Outlook-Kalender „Personal OS“ anlegen.</span>}
    {status === "fehler" && <span role="alert">Verbindung fehlgeschlagen. Bitte Konfiguration prüfen.</span>}
  </section>;
}
