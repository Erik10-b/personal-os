import Link from "next/link";
import { HealthReturnRefresh, HealthSyncButton } from "./HealthSyncButton";

type Props = { daily: { steps: number | null; observed_at: string } | null; available: boolean };

export function HomeStepsCard({ daily, available }: Props) {
  const hasSteps = daily?.steps != null;
  const updated = hasSteps ? new Date(daily.observed_at).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }) : null;
  return <article className="neka-metric mint health-home-card" aria-label="Schritte heute">
    <HealthReturnRefresh />
    <Link href="/erik/health" className="neka-metric-head">Schritte <span aria-hidden="true">↗</span></Link>
    <strong>{hasSteps ? daily.steps!.toLocaleString("de-DE") : "—"}</strong>
    <span className="neka-unit">heute</span>
    <p className="health-home-status">{!available ? "Health gerade nicht erreichbar" : updated ? `Datenstand ${updated} Uhr` : "Heute noch nicht übertragen"}</p>
    <HealthSyncButton compact />
    <div className="neka-metric-foot"><span>Auf dem iPhone starten</span><Link href="/erik/health">Details ↗</Link></div>
  </article>;
}
