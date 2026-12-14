import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const scope = "https://graph.microsoft.com/Calendars.ReadWrite offline_access";
export const authority = "https://login.microsoftonline.com/common/oauth2/v2.0";
export const graphRoot = "https://graph.microsoft.com/v1.0";
export const propertyId = "String {f9ad37ad-9066-42db-9f30-259bf4aa76e8} Name PersonalOSEventId";

export function configured() {
  return Boolean(process.env.OUTLOOK_CLIENT_ID && process.env.OUTLOOK_CLIENT_SECRET &&
    process.env.OUTLOOK_REDIRECT_URI && process.env.OUTLOOK_ENCRYPTION_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CAPTURE_USER_ID);
}

function key() {
  const value = Buffer.from(process.env.OUTLOOK_ENCRYPTION_KEY ?? "", "base64");
  if (value.length !== 32) throw new Error("Outlook encryption key invalid");
  return value;
}
export function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}
export function decrypt(value: string) {
  const buffer = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), buffer.subarray(0, 12));
  cipher.setAuthTag(buffer.subarray(12, 28));
  return Buffer.concat([cipher.update(buffer.subarray(28)), cipher.final()]).toString("utf8");
}

export async function exchange(params: Record<string,string>) {
  const res = await fetch(authority + "/token", {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ client_id: process.env.OUTLOOK_CLIENT_ID!,
      client_secret: process.env.OUTLOOK_CLIENT_SECRET!, scope, ...params }),
  });
  if (!res.ok) throw new Error("Outlook token HTTP " + res.status);
  const data = await res.json() as { access_token?: string; refresh_token?: string };
  if (!data.access_token) throw new Error("Outlook access token missing");
  return { access: data.access_token, refresh: data.refresh_token };
}

export async function graph(token: string, path: string, method = "GET", body?: unknown) {
  const res = await fetch(graphRoot + path, { method, cache: "no-store",
    signal: AbortSignal.timeout(5000), headers: { Authorization: "Bearer " + token,
      "Content-Type": "application/json", Prefer: 'IdType="ImmutableId"' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error("Outlook Graph HTTP " + res.status);
  return res.status === 204 ? null : await res.json();
}

export type DesiredEvent = { title: string; starts_at: string; ends_at: string | null; reminder_minutes: number };
export function eventPayload(event: DesiredEvent) {
  const start = new Date(event.starts_at);
  const givenEnd = event.ends_at ? new Date(event.ends_at) : null;
  const end = givenEnd && givenEnd > start ? givenEnd : new Date(start.getTime() + 60 * 60 * 1000);
  const utc = (d: Date) => ({ dateTime: d.toISOString().slice(0, -1), timeZone: "UTC" });
  return { subject: event.title, start: utc(start), end: utc(end),
    isReminderOn: true, reminderMinutesBeforeStart: event.reminder_minutes,
    showAs: "busy", sensitivity: "private" };
}
