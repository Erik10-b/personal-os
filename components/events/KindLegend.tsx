import { EVENT_KINDS } from "@/lib/calendar/colors";

/** Einzeilige Legende der Terminarten (Outlook-Termine), bricht auf Mobil um. */
export function KindLegend({ prefix }: { prefix: "tg" | "cal" }) {
  return (
    <ul className={`${prefix}-kind-legend`} aria-label="Farben nach Terminart">
      {EVENT_KINDS.map(({ kind, label }) => (
        <li key={kind} className={`${prefix}-kind-${kind}`}>
          <span aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
