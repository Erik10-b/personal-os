import { SubmitButton } from "@/components/ui/SubmitButton";
import { APP_TIME_ZONE } from "@/lib/dateUtils";
import { stripInboxPrefix } from "@/lib/inbox";
import { deleteInboxNote, inboxToTodo, keepInboxNote } from "@/lib/actions/inbox";
import type { NoteRow } from "@/lib/types";

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: APP_TIME_ZONE });
}

/** Inbox-Karte auf /heute: Sammelbecken sichten und abarbeiten (→ To-do, Behalten, Löschen). */
export function InboxCard({ notes }: { notes: NoteRow[] }) {
  if (notes.length === 0) {
    return <p className="neka-empty neka-inbox-empty">📥 Inbox leer ✓</p>;
  }

  return (
    <section className="neka-panel neka-inbox" aria-label="Inbox">
      <div className="neka-section-title">
        <h2>📥 Inbox ({notes.length})</h2>
      </div>
      {notes.map((note) => (
        <div className="neka-inbox-item" key={note.id}>
          <div className="neka-inbox-text">
            <strong>{stripInboxPrefix(note.title) || "Ohne Titel"}</strong>
            {note.content?.trim() ? <span>{note.content}</span> : null}
          </div>
          <small className="neka-inbox-date">{shortDate(note.created_at)}</small>
          <div className="neka-inbox-actions">
            <details className="neka-inbox-more">
              <summary className="btn secondary sm">→ To-do</summary>
              <form action={inboxToTodo} className="neka-inbox-form">
                <input type="hidden" name="id" value={note.id} />
                <select className="select" name="area" defaultValue="erik" aria-label="Bereich">
                  <option value="erik">Erik</option>
                  <option value="arbeit">Arbeit</option>
                </select>
                <select className="select" name="urgency" defaultValue="this_week" aria-label="Dringlichkeit">
                  <option value="today">Heute</option>
                  <option value="this_week">Diese Woche</option>
                  <option value="this_month">Diesen Monat</option>
                  <option value="someday">Irgendwann</option>
                </select>
                <SubmitButton className="btn primary sm">Anlegen</SubmitButton>
              </form>
            </details>
            <form action={keepInboxNote}>
              <input type="hidden" name="id" value={note.id} />
              <SubmitButton className="btn secondary sm">Behalten</SubmitButton>
            </form>
            <details className="neka-inbox-more">
              <summary className="btn ghost sm">Löschen</summary>
              <form action={deleteInboxNote} className="neka-inbox-form">
                <input type="hidden" name="id" value={note.id} />
                <span>Wirklich löschen?</span>
                <SubmitButton className="btn danger sm">Ja, löschen</SubmitButton>
              </form>
            </details>
          </div>
        </div>
      ))}
    </section>
  );
}
