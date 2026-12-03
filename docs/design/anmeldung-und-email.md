# Anmeldung und E-Mail für die eigene Domain: Schrittliste (Entwurf)

## Anmeldung (Google, Apple)

Die ausführlichen Anleitungen gibt es schon; hier nur die Reihenfolge zum Abhaken.

1. Erst die **Testumgebung**, dann die echte Domain. Jede Adresse braucht ihre eigene Weiterleitungs-Adresse.
2. Datenschutz, AGB und Impressum müssen unter der Adresse erreichbar sein (Google prüft das).
3. Google: [google-anmeldung-anleitung.md](google-anmeldung-anleitung.md), Abschnitte 1 bis 8, am Ende die Kurz-Checkliste (Abschnitt 10).
4. Apple (nur wenn eingeschaltet): [apple-anmeldung-anleitung.md](apple-anmeldung-anleitung.md); das Entwicklerprogramm hat Vorlauf (Abschnitt 1), das Geheimnis läuft ab (Abschnitt 6): Erinnerung eintragen.
5. Werte nur auf dem Server eintragen, danach neu starten und mit einem echten Konto anmelden.

## E-Mail-Versand

**Stand im Code** (`src/server/providers/email.ts`): Versand über den Dienst Resend. Ohne `RESEND_API_KEY` wird nichts verschickt, nur protokolliert; Absender aus `EMAIL_FROM`. Betroffen sind Mitteilungen per E-Mail und die Rechnungen an Hallen (mit Anhang). Die Anmeldung braucht keine E-Mail.

### Optionen

| Option | Dafür | Dagegen | Aufwand im Code |
|---|---|---|---|
| A: Resend (eingebaut) | sofort nutzbar, Anhänge gehen schon | weiterer Dienstleister mit Zugriff auf Empfängeradressen und Inhalte; Vertrag zur Auftragsverarbeitung, Serverstandort und Preis **vor der Entscheidung auf der Anbieterseite prüfen** | keiner |
| B: anderer Versanddienst mit Programmierschnittstelle (Anbieter in der EU möglich) | freie Wahl von Standort und Vertrag | Anbieter muss erst ausgewählt und geprüft werden | ein neuer Adapter neben dem vorhandenen, mit Tests |
| C: Postfach beim Domain-Anbieter per SMTP | kein zusätzlicher Dienstleister | Versandgrenzen, Zustellbarkeit und Fehlerbehandlung liegen bei uns; SMTP braucht eine neue Abhängigkeit oder eigenen Code | größer |
| D: vorerst keine E-Mail | nichts zu tun, keine Weitergabe | Mitteilungen nur in der App und per Push; Rechnungen von Hand | keiner |

Rechtliche Bewertung (Auftragsverarbeitung, Drittland, Angaben in der Datenschutzerklärung) gehört zur Kanzlei, nicht in dieses Blatt.

### Wenn ein Versanddienst gewählt ist

1. Beim Dienst die Absender-Domain anlegen; er nennt die nötigen DNS-Einträge (SPF, DKIM).
2. DNS beim Domain-Anbieter **nur ergänzen**. Bestehende `MX`-, `SPF`- und `DKIM`-Einträge der Postfächer nicht ändern oder löschen (Runbook, Abschnitt 2); es darf nur **einen** SPF-Eintrag je Name geben, oft ist eine eigene Unter-Domain für den Versand der sichere Weg.
3. Schlüssel nur auf dem Server eintragen (`RESEND_API_KEY` bei Option A, `EMAIL_FROM`), neu starten.
4. Testmail an ein eigenes Postfach auslösen, Spam-Ordner und Absender prüfen.
5. Bei Apple-Anmeldung: Absender für „E-Mail verbergen“ bei Apple eintragen (Apple-Anleitung, Abschnitt 5a).
6. Auf der **Testumgebung** nie einen Versanddienst eintragen.
