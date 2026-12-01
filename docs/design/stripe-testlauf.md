# Stripe-Testlauf (nur Testmodus, nur lokal)

Abnahme der Kartenzahlung (Vertrag 012) mit echtem Stripe-Testmodus auf dem eigenen Rechner. Den Lauf führt der Betreiber durch; Agenten tragen keine Schlüssel ein und lesen keine.
In Staging und Produktion ändert dieser Lauf nichts: die Schalter bleiben dort AUS, bis die Rechtsprüfung vorliegt.

## Regeln

- Nur Testschlüssel (`sk_test_`, `pk_test_`) und Testkarten. Ein Live-Schlüssel gehört nie in `.env.local`.
- Schlüssel und Webhook-Geheimnis stehen nur in `.env.local`: nicht in Chat, Log, Screenshot oder Repo.
- `PAYMENTS_FAKE` ist nicht gesetzt. Zur Kontrolle: unter `/admin/einstellungen` muss als Zahlungsanbieter "Stripe" stehen, und in der Lobby erscheint das Stripe-Kartenformular (keine Test-Knöpfe).

## Einmalige Vorbereitung (Betreiber)

1. Im Stripe-Dashboard den **Testmodus** wählen und in `.env.local` eintragen: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
2. Stripe CLI nach der Anleitung von Stripe installieren und mit `stripe login` anmelden.
3. In `.env.local` prüfen: Ist ein Schlüssel für den Mail-Versand oder die Fehlerüberwachung eingetragen, für den Lauf auskommentieren (die Testkonten haben erfundene Adressen).

## Start je Lauf (PowerShell, im Projektordner)

```powershell
npm run db:migrate
node --env-file=.env.local scripts/seed-stripe-test.mjs
```

Zweites Fenster (Webhooks weiterleiten; der Port ist der des Servers):

```powershell
stripe listen --forward-to localhost:3100/api/stripe/webhook
```

Das ausgegebene `whsec_...` als `STRIPE_CARD_WEBHOOK_SECRET` in `.env.local` eintragen. Danach im ersten Fenster den Server starten:

```powershell
$env:TURNIER_ONLY="0"; $env:ENABLE_SCHEDULER="1"; npm run dev -- -p 3100
```

`TURNIER_ONLY="0"`, sonst ist die Lobby gesperrt. `ENABLE_SCHEDULER="1"`, sonst laufen Abbuchungs-, Fenster- und Erstattungsjob nicht (alle 5 Minuten).

## Was der Seed anlegt

Zehn Konten `stripe-1@soccav2.local` bis `stripe-10@soccav2.local` (Anmeldung über den Dev-Login) und bei **jedem Lauf zwei neue Privatspiele** mit 20 Euro Miete, acht eingeteilten Spielern (2,50 Euro je Karte). `stripe-1` ist Veranstalter und Captain beider Teams.
Spiel A: Anstoß in 30 Stunden. Spiel B: Anstoß in 100 Minuten, zusätzlich `stripe-9` und `stripe-10` ohne Team (Warteliste).
Er schaltet in der lokalen Datenbank `payments_enabled` und `card_payments_enabled` ein (wie die anderen Dev-Seeds), löscht nichts und spricht nicht mit Stripe.
Für Admin-Seiten mit `admin@soccav2.local` anmelden (lokal Admin 1).

Weniger als acht Karten je Spiel gehen nicht: je Team müssen vier Spieler bereit sein.

## Testkarten

Quelle: `https://docs.stripe.com/testing`, Stand 01.12.2026; vor dem Lauf dort gegenprüfen. Ablaufdatum beliebig in der Zukunft, Prüfziffer beliebig (3 Stellen).

| Kürzel | Nummer | Verhalten laut Stripe |
|---|---|---|
| OK | 4242 4242 4242 4242 | Zahlung gelingt |
| ABGELEHNT | 4000 0000 0000 0341 | lässt sich speichern, Abbuchungen scheitern |
| 3DS-IMMER | 4000 0027 6000 3184 | verlangt bei jeder Zahlung eine Freigabe |
| 3DS-EINRICHTEN | 4000 0025 0000 3155 | Freigabe beim Speichern, spätere Abbuchung ohne |
| STREIT | 4061 2199 4639 3810 | Zahlung gelingt, danach Zahlungsstreit |
| ERSTATTUNG-SCHEITERT | 4000 0000 0000 5126 | Zahlung gelingt, eine Erstattung scheitert später |

## Prüfliste

Je Fall: Haken setzen oder die Abweichung notieren. Im Fenster von `stripe listen` müssen die Ereignisse mit Status 200 beantwortet werden.

Karte je Spieler: als `stripe-N` anmelden, `/lobby/<Spiel>` öffnen, "Karte hinterlegen und Abbuchung erlauben", danach "Bereit machen". Bestätigen: als `stripe-1` "Ja, mein Team ist komplett: Preis bestätigen und zahlungspflichtig zusagen" (ein Klick gilt für beide Teams).

### Spiel A

Karten: `stripe-2` STREIT, `stripe-3` ERSTATTUNG-SCHEITERT, `stripe-4` 3DS-EINRICHTEN, alle anderen OK.

| Nr. | Fall (Vertrag 012) | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 1 | Karte hinterlegen (AC-1, 2) | alle acht Spieler | Ampel grün; im Dashboard Kunde und Zahlungsmittel; Ereignis `setup_intent.succeeded`; `stripe-4` muss die Freigabe bestätigen | [ ] |
| 2 | Abbuchung (AC-4, 5, 10, 19) | bestätigen | sofort acht Zahlungen zu 2,50 Euro (`payment_intent.succeeded`); Spiel gebucht; `/admin/finanzen/spiel/<id>` zeigt Einnahmen und Gebühren; Beleg je Zahler | [ ] |
| 3 | Zahlungsstreit (AC-11) | warten (Minuten) | `charge.dispute.created`; Eintrag unter `/admin/zahlungsstreit`; `stripe-2` markiert, keine automatische Sperre; Mitteilung an Admin 1 | [ ] |
| 4 | Ausnahme-Erstattung | auf `/admin/finanzen/spiel/<id>` bei `stripe-5` "Ausnahme-Erstattung buchen" | "Erstattung angefordert", danach erstattet (`refund.updated`) | [ ] |
| 5 | Erstattung scheitert | dasselbe bei `stripe-3` | nach einigen Minuten `refund.failed`; Alarm auf `/admin/finanzen`; unter "Fehlgeschlagene Erstattungen" sind "Erstattung neu versuchen" und "Abschreiben" möglich | [ ] |

### Spiel B

Seed direkt vorher erneut ausführen: das Nachzahlfenster endet eine Stunde vor Anstoß, also etwa 40 Minuten nach dem Seed. Innerhalb der ersten 15 Minuten bestätigen.
Karten: `stripe-2` 3DS-IMMER, `stripe-3` ABGELEHNT, `stripe-4` ABGELEHNT, alle anderen Eingeteilten OK. `stripe-9` (Warteliste) hinterlegt ebenfalls OK.
Wer in Spiel A schon eine Karte hat, wählt in der Lobby eine andere ("Stattdessen eine andere Karte hinterlegen").

| Nr. | Fall | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 6 | Freigabe verlangt (AC-7) | nach dem Bestätigen als `stripe-2` "Zahlung freigeben" | Freigabefenster von Stripe; danach Platz bezahlt | [ ] |
| 7 | Abgelehnt, nachzahlen (AC-6, 20) | als `stripe-3` die Karte auf OK ändern | vorher "Abbuchung fehlgeschlagen" nur für `stripe-3` und den Captain; nach dem Ändern wird sofort neu abgebucht | [ ] |
| 8 | Nachrücker (AC-8) | `stripe-4` tut nichts, Fensterende abwarten | Platz geht an `stripe-9`, der abgebucht wird; `stripe-4` bekommt eine Mitteilung | [ ] |
| 9 | Absage mit Erstattung (AC-9) | Seed erneut, ein Spieler ABGELEHNT, niemand auf der Warteliste hinterlegt eine Karte, Fensterende abwarten | Spiel wird abgesagt, alle Abgebuchten erhalten die Erstattung | [ ] |

### Weitere Fälle

| Nr. | Fall | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 10 | Notabschaltung | unter `/admin/einstellungen` die Kartenzahlung ausschalten, dann ein neues Spiel B bestätigen | nichts wird abgebucht; nach dem Wiedereinschalten holt der Job nach | [ ] |
| 11 | Datenexport (AC-16) | als `stripe-1` unter Einstellungen die Daten herunterladen | enthält Kartenmarke, letzte vier Ziffern, Mandat, Abbuchungen, keine Zahlungsmittel-Kennung | [ ] |

## Heute nicht abnehmbar

- **Anteil übernehmen bis zur Abbuchung (AC-13, 14):** Die Übernahme selbst geht, aber der übernommene Spieler ohne Karte kann nicht "Bereit" melden, und damit lässt sich das Spiel nicht bestätigen (Backlog 103, offene Produktfrage). Mit den Server-Funktionen nachgestellt am 01.12.2026.
- **Absage von Hand mit Erstattung durch Admin 1 (AC-21):** Die Server-Aktion `adminCancelMatchAction` hat keinen Knopf in der Oberfläche.
- **Turnier auf Karte:** braucht eine Partnerhalle und mindestens 16 Karten; der Seed deckt das nicht ab.
- **Frist 48 Stunden vor Anstoß:** Beide Spiele haben weniger Vorlauf und werden sofort abgebucht.

## Nach dem Lauf

Server und `stripe listen` beenden. In `.env.local` auskommentierte Zeilen wiederherstellen. Die lokalen Schalter bei Bedarf unter `/admin/einstellungen` ausschalten. Ergebnisse mit Datum und Stripe-Fehlermeldungen (ohne Schlüssel) an den Task Manager geben.
