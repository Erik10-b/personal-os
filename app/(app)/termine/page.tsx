import { getEvents } from "@/lib/services/events";
import { getOutlookEvents } from "@/lib/services/outlook";
import { addDays } from "@/lib/dateUtils";
import { EventsPageClient } from "@/components/events/EventsPageClient";

export default async function TerminePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const now = new Date();
  const [ownEvents, outlookEvents] = await Promise.all([
    getEvents("allgemein"),
    getOutlookEvents(addDays(now, -60), addDays(now, 180)),
  ]);
  const events = [...ownEvents, ...outlookEvents].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  );

  return (
    <EventsPageClient
      area="allgemein"
      title="Termine"
      description="Alle allgemeinen Termine, chronologisch sortiert."
      events={events}
      initialView={view}
    />
  );
}
