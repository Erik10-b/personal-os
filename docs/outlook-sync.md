# Outlook-Schreibintegration (Entwurf)
Personal OS bleibt führend. Neue eigene Termine (Web oder Hermes), Änderungen und Löschungen werden in einen separaten Outlook-Kalender gespiegelt. Das vorhandene ICS-Abo bleibt unverändert und darf diesen neuen Kalender nicht enthalten. Keine Outlook-Termine anderer Kalender werden geändert. Es werden nur Titel, Zeiten und Erinnerung übertragen (keine Notizen, Teilnehmer oder Einladungen).
 
## Einrichten
1. In Outlook Web einen zusätzlichen eigenen Kalender exakt `Personal OS` nennen. Nur diesen neuen Kalender für die Spiegelung verwenden. Auf dem Handy sichtbar schalten und Outlook-Benachrichtigungen erlauben.
2. In https://entra.microsoft.com unter App registrations eine Web-App registrieren, passend zum Microsoft-Kontotyp (für Privatkonten auch persönliche Microsoft-Konten zulassen). Delegierte Microsoft Graph-Berechtigung `Calendars.ReadWrite`, zusätzlich `offline_access` im OAuth-Flow. Keine Anwendungsberechtigung. Web-Redirect-URI exakt `https://<deine-produktive-domain>/api/outlook/connect`. Client-ID und Secret-Wert in Vercel hinterlegen (niemals im Repo/Chat). 
3. Migration 0017 zuerst in Supabase ausführen. Bestehende Termine werden nicht rückwirkend übertragen. 
4. Vercel-Variablen ergänzen: OUTLOOK_CLIENT_ID, OUTLOOK_CLIENT_SECRET, OUTLOOK_REDIRECT_URI, OUTLOOK_ENCRYPTION_KEY (32 zufällige Bytes als Base64, z.B. `openssl rand -base64 32`). CAPTURE_USER_ID und SUPABASE_SERVICE_ROLE_KEY müssen bereits konfiguriert sein. Keine NEXT_PUBLIC-Präfixe. Verschlüsselungsschlüssel nicht ohne vorherige Token-Migration wechseln.
5. Nach geprüftem Deployment unter /termine auf Outlook verbinden klicken, das gewünschte Microsoft-Konto wählen und zustimmen. Bei Erfolg steht dort verbunden.
6. Einen Testtermin in 45 Minuten mit 30 Minuten Erinnerung anlegen. Genau einmal im Outlook-Kalender und genau einmal im Personal OS erwarten. Dann verschieben, Erinnerung ändern, löschen und erneut auf beiden Geräten prüfen. Testtermin auch per Hermes anlegen.
 
## Vertrag und Einschränkungen
- Standard: 30 Minuten vor Start; ohne Ende oder bei gleichem Ende 60 Minuten Dauer in Outlook. ISO-Zeitpunkte werden in UTC übertragen.
- Hermes kann optional `reminder_minutes` (Ganzzahl 0–10080) bei type:event mitsenden. 0 bedeutet Erinnerung zum Start. Capture bleibt erfolgreich, wenn nur Outlook scheitert; `outlook_sync: "pending"` darf nicht als erfolgreiche Outlook-Übertragung bestätigt werden.
- Outlook-Fehler werden dauerhaft in der Queue gehalten; bei ausstehenden Einträgen unter /termine auf Jetzt synchronisieren klicken. Kein automatischer Zeitplan in dieser ersten Fassung. Es werden maximal drei Einträge je manueller Ausführung versucht. Bei Verbindungsverlust erneut verbinden. 
- Keine Serien- oder Ganztagstermine, kein Rückimport von Änderungen am Spiegelkalender, kein historischer Backfill. Nur im Personal OS bearbeiten.
- Reconnect nur mit demselben Zielkalender. Zum Abschalten die Microsoft-App-Zustimmung widerrufen und die Vercel-Konfiguration entfernen; keine bereits angelegten Termine werden automatisch gelöscht.
- Vor Merge: npm ci, npm run typecheck, npm run lint, npm test, npm run build; Migration in Testprojekt ausführen; OAuth, parallele Änderungen, Graph-Fehler, verlorene POST-Antwort und Push auf echtem Gerät testen. Erst danach produktiv aktivieren.
