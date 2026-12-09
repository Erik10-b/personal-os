"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { EventArea, EventRow } from "@/lib/types";
import { EventList } from "./EventList";
import { EventForm } from "./EventForm";
import { CalendarView } from "./CalendarView";
import { TimeGridView } from "./TimeGridView";
import { DayTimeline } from "./DayTimeline";
import { addDaysToKey, todayKey } from "@/lib/dateUtils";
import { dayTitle, weekDays, weekTitle } from "@/lib/calendar/layout";

type Mode = "month" | "week" | "day" | "list";

const MODES: { mode: Mode; label: string }[] = [
  { mode: "month", label: "Monat" },
  { mode: "week", label: "Woche" },
  { mode: "day", label: "Tag" },
  { mode: "list", label: "Liste" },
];

/** ?view=monat|woche|tag|liste */
const VIEW_PARAM: Record<string, Mode> = { monat: "month", woche: "week", tag: "day", liste: "list" };
const STORAGE_KEY = "personal-os.termine.ansicht";
const MOBILE_QUERY = "(max-width: 767px)";

/** Fensterbreite unter 768 px? Auf dem Server immer false (Desktop-Raster), im Browser live. */
function subscribeMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isMobileNow = () => window.matchMedia(MOBILE_QUERY).matches;
const isMobileOnServer = () => false;

function isMode(value: unknown): value is Mode {
  return MODES.some((m) => m.mode === value);
}

export function EventsPageClient({
  area,
  title,
  description,
  events,
  initialView,
}: {
  area: EventArea;
  title: string;
  description: string;
  events: EventRow[];
  /** Wert des Query-Parameters view, falls gesetzt */
  initialView?: string;
}) {
  const fromParam = initialView ? VIEW_PARAM[initialView] : undefined;
  const [editing, setEditing] = useState<EventRow | null | "new">(null);
  const [mode, setMode] = useState<Mode>(fromParam ?? "week");
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [selectedTime, setSelectedTime] = useState<string | undefined>(undefined);
  const [anchor, setAnchor] = useState(() => todayKey());

  // Ohne ?view: letzte Wahl aus localStorage, sonst Woche (Desktop) bzw. Tag (Mobil).
  // Erst nach dem Laden, weil Server-Rendering weder localStorage noch Fensterbreite kennt.
  useEffect(() => {
    if (fromParam) return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    const next: Mode = isMode(stored) ? stored : window.matchMedia(MOBILE_QUERY).matches ? "day" : "week";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Übernahme von Browser-Zustand nach dem Laden
    setMode(next);
  }, [fromParam]);

  function chooseMode(next: Mode) {
    setMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // privater Modus o. Ä.: Wahl gilt dann nur bis zum Neuladen
    }
  }

  // Outlook-Termine sind schreibgeschützt (nicht in Supabase) → kein Formular öffnen.
  const openEvent = (event: EventRow) => {
    if (event.id.startsWith("outlook:")) return;
    setEditing(event);
  };

  const createAt = (dateKey: string, time?: string) => {
    setSelectedDate(dateKey);
    setSelectedTime(time);
    setEditing("new");
  };

  const isMobile = useSyncExternalStore(subscribeMobile, isMobileNow, isMobileOnServer);
  // Mobil ersetzt die Timeline das Stundenraster der Tagesansicht.
  const showTimeline = mode === "day" && isMobile;

  const step = mode === "week" ? 7 : 1;
  const gridDays = useMemo(() => (mode === "week" ? weekDays(anchor) : [anchor]), [mode, anchor]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <button
          className="btn primary"
          onClick={() => {
            setSelectedTime(undefined);
            setEditing("new");
          }}
        >
          + Neuer Termin
        </button>
      </div>

      <div className="cal-mode-pill" style={{ marginBottom: "var(--space-5)" }}>
        {MODES.map(({ mode: m, label }) => (
          <button key={m} className={`cal-mode-btn ${mode === m ? "active" : ""}`} onClick={() => chooseMode(m)} type="button">
            {label}
          </button>
        ))}
      </div>

      {mode === "month" && (
        <CalendarView
          events={events}
          onSelectDay={(dateKey) => {
            setSelectedDate(dateKey);
            setSelectedTime(undefined);
          }}
          onSelectEvent={openEvent}
        />
      )}
      {showTimeline && (
        <DayTimeline events={events} dateKey={anchor} onSelectDay={setAnchor} onSelectEvent={openEvent} />
      )}
      {(mode === "week" || (mode === "day" && !showTimeline)) && (
        <TimeGridView
          key={mode}
          days={gridDays}
          events={events}
          title={mode === "week" ? weekTitle(gridDays) : dayTitle(anchor)}
          unit={mode === "week" ? "Woche" : "Tag"}
          onPrev={() => setAnchor(addDaysToKey(anchor, -step))}
          onNext={() => setAnchor(addDaysToKey(anchor, step))}
          onToday={() => setAnchor(todayKey())}
          onSelectEvent={openEvent}
          onCreateAt={createAt}
        />
      )}
      {mode === "list" && <EventList events={events} onSelect={openEvent} />}

      {editing && (
        <EventForm
          area={area}
          event={editing === "new" ? undefined : editing}
          defaultDate={editing === "new" ? selectedDate : undefined}
          defaultTime={editing === "new" ? selectedTime : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
