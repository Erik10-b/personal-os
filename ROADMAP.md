# Personal OS – Roadmap

**Grundprinzip:** Personal OS ist das Gedächtnis (einzige Datenquelle). Hermes ist das Gehirn (Interpretation, Automatisierung, keine eigene Datenhaltung). Telegram ist die Schnittstelle.

> **Feature-Freeze bis zur Masterarbeitsabgabe (Mitte Feb 2027).** Bis dahin nur Phase 1: Fehler beheben und stabilisieren. Neue Ideen → unten unter „Ideen für später“.

---

## Phase 1 – Alltag entlasten · *jetzt bis Abgabe*

**Umfang (fertig gebaut, Setup läuft):**
- [x] `POST /api/capture` (todo / event / note, nur Anlegen)
- [x] Outlook-Kalender per ICS, nur lesend (privater Outlook.com-Kalender)
- [ ] Hermes auf Oracle + Telegram-Bot live (`../hermes/SETUP.md`)
- [ ] Abendübersicht 20:00 per Telegram
- [x] Inbox-Ansicht auf /heute (Sammelbecken aus der Erfassung-zu-Kalender-Methode)

**Ausnahme:** Wochen-/Tagesansicht im Kalender (bewusst entschieden 09.12.2026), inkl. Kalenderfarben nach Terminart (09.12.2026); Mobile Tagesansicht als Timeline (09.12.2026)

**Stabilisierung (erlaubt trotz Freeze):**

| Punkt | Stand |
|---|---|
| Zugriffsschutz: nur Eriks Telegram-ID | ✅ per `TELEGRAM_ALLOWED_USERS` (beim Setup prüfen) + Capture-Token |
| Erfolgsbestätigung erst nach Speichern | ✅ Skill bestätigt nur bei `ok: true` |
| Automatische Tests | ✅ `npm test` (Vitest: Route, Duplikate, Zeitzonen) + `hermes/tests` (capture.py mit Mock-Server) |
| Duplikatschutz | ✅ Code fertig: `idempotency_key` + Tabelle `capture_keys` (race-sicher). Skill: `tg:<chat>:<msg>:<n>`, sonst sha256 aus Typ/Titel/Datum/Erfassungstag. Migration 0016_capture_keys ausgeführt (07.12.2026) |
| Nichts geht verloren bei Ausfall | ✅ `capture.py`: 3 Neuversuche (2/4/8 s, gleicher Schlüssel), danach Warteschlange `pending.jsonl`; Abendübersicht versucht erneut und meldet Ergebnis mit Originalinhalt |
| Log-Datei schlank + bereinigt | ✅ Log nur `at, id, type, title, due_date/starts_at`; Log + Warteschlange: Einträge > 7 Tage werden bei jedem Aufruf entfernt |
| Zeitzone Europe/Berlin auf Vercel | ✅ für /heute, Termine, Outlook-Fenster, Capture (TASK-004, 006, Teile von 005). 🟡 Rest von TASK-005 (Habits, Gewicht, Ernährung, Finanzen, Training) offen |

## Phase 2 – Finanzen · *nach der Abgabe*
- Ausgaben per Sprachnachricht („32 € bei Netto“)
- Geld wird laut Life Engine Audit die nächste Fokus-Engine
- *Vorschläge, noch nicht beschlossen:* automatische Kategorisierung, Budgetverwaltung

## Phase 3 – Ernährung & Tagesstruktur
- Ernährung per Sprachnachricht, Kalorien/Makros
- Morgenübersicht
- Wochenreview (unterstützt den System Sunday)

## Phase 4 – Proaktiver Assistent
- Eng begrenzter **Lesezugriff** (nur offene Aufgaben + Termine, keine Finanzen)
- Hinweise auf Fristen, vernachlässigte Aufgaben, Hilfe beim Priorisieren
- Ersetzt die lokale Log-Datei von Hermes durch einen Lese-Endpunkt

---

## Ideen für später
*(hier eintragen statt umsetzen)*

- Windows-Widgets für Personal OS (z. B. nächste Termine und offene Aufgaben im Widget-Bereich) (10.12.2026)
