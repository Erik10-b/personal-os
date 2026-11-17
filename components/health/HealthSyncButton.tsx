"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { healthShortcutUrl } from "@/lib/healthDisplay";

/** Refresh stored values on return; opening Shortcuts is not proof of a successful import. */
export function HealthReturnRefresh() {
  const router = useRouter();
  const lastRefresh = useRef(0);
  useEffect(() => {
    function refresh() {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh.current < 1500) return;
      lastRefresh.current = Date.now();
      router.refresh();
    }
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}

export function HealthSyncButton({ compact = false }: { compact?: boolean }) {
  return <a href={healthShortcutUrl} className={compact ? "health-sync-compact" : "btn primary"} title="Startet Personal OS - Health auf deinem iPhone">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 18 17"/></svg>
    Health synchronisieren
  </a>;
}
