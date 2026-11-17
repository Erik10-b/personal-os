"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("Fehler im Personal OS:", error);
  }, [error]);

  return (
    <section className="empty-state" role="alert">
      <h1>Das hat nicht geklappt.</h1>
      <p>Die Seite oder Aktion konnte gerade nicht geladen werden. Bitte versuche es erneut.</p>
      <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn primary" onClick={unstable_retry}>
          Erneut versuchen
        </button>
        <Link href="/heute" className="btn ghost">
          Zur Startseite
        </Link>
      </div>
    </section>
  );
}
