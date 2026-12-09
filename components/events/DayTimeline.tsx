"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { EventRow } from "@/lib/types";
import { addDaysToKey, todayKey } from "@/lib/dateUtils";
import { dayHeading, weekDays } from "@/lib/calendar/layout";
import { kindClassFor } from "@/lib/calendar/colors";
import { buildDayTimeline, type TimelineItem } from "@/lib/calendar/timeline";
import { pillClassFor } from "./CalendarView";

/** Ab dieser waagerechten Strecke (px) gilt eine Geste auf der Wochenleiste als Wischen. */
const SWIPE_PX = 50;

function colorClass(event: EventRow): string {
  return kindClassFor(event, "tl") ?? `tl-own-${pillClassFor(event)}`;
}

/** "Mittwoch, 10. Dezember" */
function longDay(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

/**
 * Mobile Tagesansicht als Timeline (unter 768 px statt des Stundenrasters).
 * Berechnung: lib/calendar/timeline.ts. Alle Zeiten in Europe/Berlin.
 */
export function DayTimeline({
  events,
  dateKey,
  onSelectDay,
  onSelectEvent,
}: {
  events: EventRow[];
  dateKey: string;
  onSelectDay: (dateKey: string) => void;
  onSelectEvent: (event: EventRow) => void;
}) {
  // Wird nur im Browser gerendert (Mobil-Erkennung nach dem Laden), daher direkt mit der aktuellen Zeit.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: number | undefined;
    // Auf den Minutenwechsel ausrichten, dann jede Minute.
    const timeout = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
    };
  }, []);

  const data = useMemo(() => buildDayTimeline(events, dateKey, now), [events, dateKey, now]);
  const today = todayKey(now);
  const days = weekDays(dateKey);

  // Wischen auf der Wochenleiste: links = nächste Woche, rechts = vorige Woche.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  function onPointerDown(e: PointerEvent) {
    swipe.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
    // Loslassen am ganzen Fenster auswerten: der Finger darf beim Wischen die Leiste verlassen.
    const end = (up: globalThis.PointerEvent) => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      onPointerUp(up);
    };
    const cancel = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      swipe.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
  }
  function onPointerUp(e: { clientX: number; clientY: number }) {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      swiped.current = true;
      onSelectDay(addDaysToKey(dateKey, dx < 0 ? 7 : -7));
    }
  }

  function renderCard(item: TimelineItem) {
    const readonly = item.event.id.startsWith("outlook:");
    const meta = [
      item.continuesBefore ? `seit Vortag ${item.startLabel}` : item.startLabel,
      item.durationText,
      item.continuesAfter ? "bis Folgetag" : null,
    ].filter(Boolean);
    return (
      <button
        type="button"
        className={["tl-card", colorClass(item.event), `tl-${item.status}`, readonly ? "tl-readonly" : ""].filter(Boolean).join(" ")}
        style={{ minHeight: item.height }}
        title={item.event.title}
        onClick={() => onSelectEvent(item.event)}
      >
        <span className="tl-card-title">{item.title}</span>
        <span className="tl-card-meta">
          {meta.join(" · ")}
          {item.status === "running" && <span className="tl-badge">läuft</span>}
        </span>
      </button>
    );
  }

  return (
    <div className="tl">
      <div className="tl-head">
        <h2 className="tl-title">{data.isToday ? "Heute" : longDay(dateKey)}</h2>
        <div className="tl-head-right">
          {!data.isToday && (
            <button type="button" className="cal-today-btn" onClick={() => onSelectDay(today)}>
              Heute
            </button>
          )}
          <span className="tl-count" aria-label={`${data.pastCount} von ${data.totalCount} Terminen vorbei`}>
            {data.pastCount}/{data.totalCount}
          </span>
        </div>
      </div>

      <div
        className="tl-week"
        role="group"
        aria-label="Woche, wischen für vorige oder nächste Woche"
        onPointerDown={onPointerDown}
      >
        {days.map((day) => {
          const { weekday, day: num } = dayHeading(day);
          return (
            <button
              key={day}
              type="button"
              className={["tl-day", day === dateKey ? "selected" : "", day === today ? "today" : ""].filter(Boolean).join(" ")}
              aria-pressed={day === dateKey}
              aria-label={longDay(day)}
              onClick={() => {
                if (swiped.current) {
                  swiped.current = false;
                  return;
                }
                onSelectDay(day);
              }}
            >
              <span className="tl-day-weekday">{weekday}</span>
              <span className="tl-day-num">{num}</span>
            </button>
          );
        })}
      </div>

      {data.allDay.length > 0 && (
        <div className="tl-allday">
          {data.allDay.map(({ event, past }) => (
            <button
              key={event.id}
              type="button"
              className={["tl-chip", colorClass(event), past ? "tl-past" : "", event.id.startsWith("outlook:") ? "tl-readonly" : ""].filter(Boolean).join(" ")}
              title={event.title}
              onClick={() => onSelectEvent(event)}
            >
              {event.title}
            </button>
          ))}
        </div>
      )}

      {data.rows.length === 0 ? (
        data.allDay.length === 0 && <p className="tl-empty">Keine Termine – freier Tag</p>
      ) : (
        <ol className="tl-list">
          {data.rows.map((row, index) => {
            const future = data.futureFrom !== null && index >= data.futureFrom;
            if (row.type === "now") {
              return (
                <li key="now" className="tl-row tl-now-row tl-future" aria-label={`Jetzt, ${row.label}`}>
                  <span className="tl-axis">
                    <span className="tl-now-label">{row.label}</span>
                  </span>
                  <span className="tl-now-rule" />
                </li>
              );
            }
            if (row.type === "gap") {
              return (
                <li key={`gap-${index}`} className={["tl-row", "tl-gap", future ? "tl-future" : ""].filter(Boolean).join(" ")}>
                  <span className="tl-axis" />
                  <span className="tl-gap-text">⏳ {row.text}</span>
                </li>
              );
            }
            const { item } = row;
            const split = item.nowProgress !== null;
            const style = split ? ({ "--tl-split": `${Math.round(item.nowProgress! * 100)}%` } as CSSProperties) : undefined;
            return (
              <li
                key={`${item.event.id}-${index}`}
                className={["tl-row", future ? "tl-future" : "", split ? "tl-split" : "", colorClass(item.event)].filter(Boolean).join(" ")}
                style={style}
              >
                <span className="tl-axis">
                  <span className={["tl-dot", item.icon ? "has-icon" : "", `tl-${item.status}`].filter(Boolean).join(" ")} aria-hidden="true">
                    {item.icon}
                  </span>
                  {split && <span className="tl-now-label tl-now-inline">{data.nowLabel}</span>}
                </span>
                {renderCard(item)}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
