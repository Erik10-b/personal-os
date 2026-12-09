"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { EventRow } from "@/lib/types";
import { pillClassFor } from "./CalendarView";
import { KindLegend } from "./KindLegend";
import { kindClassFor } from "@/lib/calendar/colors";
import {
  GRID_END_HOUR,
  GRID_HEIGHT_PX,
  GRID_START_HOUR,
  HOUR_PX,
  dayHeading,
  layoutGrid,
  nowLinePx,
  pxToTime,
  todayKey,
  weekdayIndex,
} from "@/lib/calendar/layout";

/** Beim Öffnen auf diese Stunde scrollen. */
const SCROLL_TO_HOUR = 7;
/** Ab dieser Blockhöhe passt die Uhrzeit unter den Titel. */
const SHOW_TIME_MIN_PX = 34;
const ALLDAY_ROW_PX = 24;

const HOURS = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);

/**
 * Wochen- und Tagesansicht (eine Spalte pro Eintrag in `days`), Stundenraster 06–24 Uhr.
 * Layout-Berechnung: lib/calendar/layout.ts. Alle Zeiten in Europe/Berlin.
 */
export function TimeGridView({
  days,
  events,
  title,
  unit,
  onPrev,
  onNext,
  onToday,
  onSelectEvent,
  onCreateAt,
}: {
  days: string[];
  events: EventRow[];
  title: string;
  /** "Woche" oder "Tag", für die Beschriftung der Pfeile */
  unit: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSelectEvent: (event: EventRow) => void;
  onCreateAt: (dateKey: string, time: string) => void;
}) {
  const layout = useMemo(() => layoutGrid(events, days), [events, days]);
  const scrollRef = useRef<HTMLDivElement>(null);

  // "Jetzt" erst nach dem Laden setzen (vermeidet Abweichungen zum Server-Rendering), dann jede Minute.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    // etwas Luft, damit die Beschriftung "07:00" nicht abgeschnitten wird
    if (scrollRef.current) scrollRef.current.scrollTop = (SCROLL_TO_HOUR - GRID_START_HOUR) * HOUR_PX - 10;
  }, []);

  const today = now ? todayKey(now) : null;
  const nowPx = now ? nowLinePx(now) : null;
  const columns = `repeat(${days.length}, minmax(0, 1fr))`;
  const isWeek = days.length > 1;

  function createFromClick(day: string, e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    onCreateAt(day, pxToTime(e.clientY - rect.top));
  }

  function select(event: EventRow, e: MouseEvent) {
    e.stopPropagation();
    onSelectEvent(event); // Outlook-Termine ignoriert der Aufrufer (schreibgeschützt)
  }

  return (
    <>
      <div className="cal-toolbar">
        <div className="cal-nav">
          <button className="cal-nav-btn" onClick={onPrev} aria-label={`Vorherige ${unit}`}>
            <span className="mobile-nav-label">Zurück</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <span className="cal-month-label tg-title">{title}</span>
          <button className="cal-nav-btn" onClick={onNext} aria-label={`Nächste ${unit}`}>
            <span className="mobile-nav-label">Weiter</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>
        </div>
        <button className="cal-today-btn" onClick={onToday}>
          Heute
        </button>
      </div>

      <KindLegend prefix="tg" />

      <div className={`tg-card ${isWeek ? "tg-week" : "tg-day"}`}>
        <div className="tg-inner">
          <div className="tg-head">
            <div className="tg-gutter-head" />
            <div className="tg-head-days" style={{ gridTemplateColumns: columns }}>
              {days.map((day) => {
                const { weekday, day: num } = dayHeading(day);
                return (
                  <div
                    key={day}
                    className={["tg-head-day", day === today ? "today" : "", weekdayIndex(day) >= 5 ? "weekend" : ""].filter(Boolean).join(" ")}
                  >
                    <span className="tg-head-weekday">{weekday}</span>
                    <span className="tg-head-num">{num}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {layout.allDayRows > 0 && (
            <div className="tg-allday">
              <div className="tg-gutter-label">ganztägig</div>
              <div className="tg-allday-track" style={{ height: layout.allDayRows * ALLDAY_ROW_PX }}>
                {layout.allDay.map((item) => {
                  const readonly = item.event.id.startsWith("outlook:");
                  return (
                    <button
                      key={`${item.event.id}-${item.startIndex}`}
                      type="button"
                      className={[
                        "tg-allday-item",
                        kindClassFor(item.event, "tg") ?? pillClassFor(item.event),
                        readonly ? "readonly" : "",
                        item.continuesBefore ? "cont-before" : "",
                        item.continuesAfter ? "cont-after" : "",
                      ].filter(Boolean).join(" ")}
                      style={{
                        left: `calc(${(item.startIndex / days.length) * 100}% + 2px)`,
                        width: `calc(${((item.endIndex - item.startIndex + 1) / days.length) * 100}% - 4px)`,
                        top: item.row * ALLDAY_ROW_PX,
                      }}
                      title={item.event.title}
                      onClick={(e) => select(item.event, e)}
                    >
                      {item.event.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="tg-scroll" ref={scrollRef}>
            <div className="tg-body" style={{ height: GRID_HEIGHT_PX }}>
              <div className="tg-gutter">
                {HOURS.map((hour) => (
                  <span key={hour} className="tg-hour" style={{ top: (hour - GRID_START_HOUR) * HOUR_PX }}>
                    {String(hour).padStart(2, "0")}:00
                  </span>
                ))}
              </div>
              <div className="tg-columns" style={{ gridTemplateColumns: columns }}>
                {days.map((day, i) => (
                  <div
                    key={day}
                    className={["tg-col", day === today ? "today" : ""].filter(Boolean).join(" ")}
                    onClick={(e) => createFromClick(day, e)}
                  >
                    {layout.timed[i].map((block) => {
                      const readonly = block.event.id.startsWith("outlook:");
                      const time = `${block.startLabel}–${block.endLabel}`;
                      return (
                        <button
                          key={`${block.event.id}-${day}`}
                          type="button"
                          className={[
                            "tg-event",
                            kindClassFor(block.event, "tg") ?? pillClassFor(block.event),
                            readonly ? "readonly" : "",
                            block.height < SHOW_TIME_MIN_PX ? "compact" : "",
                          ].filter(Boolean).join(" ")}
                          style={{
                            top: block.top,
                            height: block.height,
                            left: `calc(${(block.col / block.cols) * 100}% + 1px)`,
                            width: `calc(${100 / block.cols}% - 2px)`,
                          }}
                          title={`${time} ${block.event.title}${block.event.note ? ` · ${block.event.note}` : ""}`}
                          onClick={(e) => select(block.event, e)}
                        >
                          <span className="tg-event-title">{block.event.title}</span>
                          {block.height >= SHOW_TIME_MIN_PX && <span className="tg-event-time">{time}</span>}
                        </button>
                      );
                    })}
                    {day === today && nowPx !== null && (
                      <div className="tg-now" style={{ top: nowPx }} aria-label="Jetzt" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
