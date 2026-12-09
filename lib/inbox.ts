/**
 * Inbox = Sammelbecken aus der Erfassung-zu-Kalender-Methode.
 * Hermes legt Ideen/Gedanken als Notiz mit dem Titel "Inbox: …" an.
 * Reine Funktionen, ohne Datenbank, damit sie leicht testbar sind.
 */

const INBOX_PREFIX_RE = /^\s*inbox:\s*/i;

/** true, wenn der Titel (getrimmt, Groß-/Kleinschreibung egal) mit "Inbox:" beginnt. */
export function isInboxNote(title: string | null | undefined): boolean {
  return typeof title === "string" && INBOX_PREFIX_RE.test(title);
}

/** "Inbox: Idee X" → "Idee X". Titel ohne Präfix werden nur getrimmt. */
export function stripInboxPrefix(title: string): string {
  return title.replace(INBOX_PREFIX_RE, "").trim();
}
