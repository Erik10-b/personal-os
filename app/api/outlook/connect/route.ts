import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authority, configured, encrypt, exchange, graph, scope } from "@/lib/outlook/graph";

export async function GET(request: Request) {
  const {data:{user}} = await (await createClient()).auth.getUser();
  if (!user || user.id !== process.env.CAPTURE_USER_ID) return new Response("Nicht autorisiert",{status:403});
  if (!configured()) return new Response("Outlook nicht konfiguriert",{status:503});
  const redirectUri = process.env.OUTLOOK_REDIRECT_URI!;
  const destination = new URL("/termine",redirectUri);
  const url = new URL(request.url);
  const cookie = (await import("next/headers")).cookies;
  const jar = await cookie();
  const name = "outlook_oauth";
  if (url.searchParams.has("code") || url.searchParams.has("error")) {
    const saved = jar.get(name)?.value.split(".");
    const response = (status:string) => {
      destination.searchParams.set("outlook",status);
      const result = NextResponse.redirect(destination);
      result.cookies.set(name,"",{path:"/api/outlook/connect",maxAge:0});
      return result;
    };
    if (!saved || saved.length !== 3 || saved[0] !== url.searchParams.get("state") || saved[2] !== user.id ||
        !url.searchParams.get("code")) return response("fehler");
    try {
      const token = await exchange({grant_type:"authorization_code",code:url.searchParams.get("code")!,
        redirect_uri:redirectUri,code_verifier:saved[1]});
      if (!token.refresh) throw new Error("Missing refresh token");
      const calendars = await graph(token.access,"/me/calendars?$select=id,name&$top=100") as
        {value:{id:string;name:string}[]; "@odata.nextLink"?:string};
      const targets = calendars.value.filter(c=>c.name === "Personal OS");
      if (targets.length !== 1 || calendars["@odata.nextLink"]) return response("kalender-fehlt");
      const db = createAdminClient();
      const {data:old,error:readError} = await db.from("outlook_connection")
        .select("calendar_id").eq("user_id",user.id).maybeSingle();
      if (readError || (old && old.calendar_id !== targets[0].id)) throw new Error("Calendar mismatch");
      const {error} = await db.from("outlook_connection").upsert({user_id:user.id,
        calendar_id:targets[0].id,refresh_ciphertext:encrypt(token.refresh)});
      if (error) throw error;
      return response("verbunden");
    } catch { return response("fehler"); }
  }
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const target = new URL(authority + "/authorize");
  target.search = new URLSearchParams({client_id:process.env.OUTLOOK_CLIENT_ID!,response_type:"code",
    redirect_uri:redirectUri,response_mode:"query",scope,state,code_challenge:challenge,
    code_challenge_method:"S256",prompt:"select_account"}).toString();
  const response = NextResponse.redirect(target);
  response.cookies.set(name,[state,verifier,user.id].join("."),{httpOnly:true,secure:true,
    sameSite:"lax",path:"/api/outlook/connect",maxAge:600});
  return response;
}
