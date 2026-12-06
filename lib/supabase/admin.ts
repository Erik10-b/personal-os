import { createClient } from "@supabase/supabase-js";

/**
 * Supabase-Client mit Service-Role-Key. Umgeht RLS!
 * Nur in Route Handlern auf dem Server verwenden, nie aus "use client"-Dateien importieren.
 * Der Key darf nie ein NEXT_PUBLIC_-Präfix bekommen.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
