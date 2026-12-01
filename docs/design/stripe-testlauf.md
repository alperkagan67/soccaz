# Stripe-Testlauf (nur Testmodus, nur lokal)

Abnahme der Kartenzahlung (Vertrag 012) mit echtem Stripe-Testmodus auf dem eigenen Rechner. Den Lauf führt der Betreiber durch; Agenten tragen keine Schlüssel ein und lesen keine.
In Staging und Produktion ändert dieser Lauf nichts: die Schalter bleiben dort AUS, bis die Rechtsprüfung vorliegt.

## Regeln

- Nur Testschlüssel (`sk_test_`, `pk_test_`) und Testkarten. Ein Live-Schlüssel gehört nie in `.env.local`. Das Programm sperrt Live-Schlüssel nicht selbst: vor dem Start nachsehen, dass beide Werte mit `sk_test_` bzw. `pk_test_` beginnen.
- Schlüssel und Webhook-Geheimnis stehen nur in `.env.local`: nicht in Chat, Log, Screenshot oder Repo.
- `PAYMENTS_FAKE` ist nicht gesetzt. Zur Kontrolle: unter `/admin/einstellungen` muss als Zahlungsanbieter "Stripe" stehen, und in der Lobby erscheint das Stripe-Kartenformular (keine Test-Knöpfe).

## Einmalige Vorbereitung (Betreiber)

1. Im Stripe-Dashboard den **Testmodus** wählen und in `.env.local` eintragen: `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
2. Stripe CLI in fester Version installieren (nächster Abschnitt) und mit `stripe login` anmelden.
3. In `.env.local` prüfen: Ist ein Schlüssel für den Mail-Versand oder die Fehlerüberwachung eingetragen, für den Lauf auskommentieren (die Testkonten haben erfundene Adressen).

## Stripe CLI: feste Version

Installiert wird NUR vom Betreiber, nie von einem Agenten.

- Version: **v1.55.11** (veröffentlicht am 11.11.2026; bewusst nicht die neueste, mindestens zwei Wochen alt).
- Quelle: `https://github.com/stripe/stripe-cli/releases/tag/v1.55.11` (Repository von Stripe). Dateien: `stripe_1.55.11_windows_x86_64.zip` und `stripe-windows-checksums.txt`.
- Prüfsumme vor dem Entpacken vergleichen (PowerShell, im Download-Ordner); beide Werte müssen gleich sein:

```powershell
(Get-FileHash .\stripe_1.55.11_windows_x86_64.zip -Algorithm SHA256).Hash.ToLower()
Select-String -Path .\stripe-windows-checksums.txt -Pattern "windows_x86_64.zip"
```

- Zip in einen eigenen Ordner entpacken, zum Beispiel `$HOME\stripe-cli-1.55.11`. **Nicht** nach `$HOME\.stripe\bin`: Dort gilt die CLI als Skript-Installation und aktualisiert sich selbst.
- **Pflichtschritt in JEDEM PowerShell-Fenster, das `stripe` benutzt** (auch im zweiten Fenster für `stripe listen`): den Ordner in `PATH` aufnehmen. Ohne das schlagen `stripe version`, `login` und `listen` fehl.

```powershell
Expand-Archive .\stripe_1.55.11_windows_x86_64.zip -DestinationPath "$HOME\stripe-cli-1.55.11"
$env:Path = "$HOME\stripe-cli-1.55.11;$env:Path"
$env:STRIPE_NO_AUTO_UPDATE = "1"
stripe version
```

  `Expand-Archive` nur beim ersten Mal; die beiden `$env:`-Zeilen in jedem neuen Fenster. `stripe version` muss `1.55.11` melden. `STRIPE_NO_AUTO_UPDATE` schaltet laut Anleitung im Repository die Selbstaktualisierung ab.
- Nicht das Installationsskript (`irm ... | iex`) und nicht `npm install -g` benutzen: Das Skript aktualisiert die CLI selbsttätig, damit wäre die Version nicht fest.
- Anmeldung: `stripe login` (Browser, Code vergleichen). Bei Versionen nach v1.50.0 muss vorher ein Administrator des Kontos den CLI-Zugriff freischalten: im Dashboard unter Settings, Team and security, MCP and CLI access (Konto und Testumgebung auswählen).

Stand der Angaben: 01.12.2026 (Release-Liste und README des Repositorys, `https://docs.stripe.com/cli/login`).

## Start je Lauf (PowerShell, im Projektordner)

```powershell
npm run db:migrate
node --env-file=.env.local scripts/seed-stripe-test.mjs
```

Zweites Fenster (Webhooks weiterleiten; der Port ist der des Servers):

```powershell
stripe listen --forward-to 127.0.0.1:3100/api/stripe/webhook
```

Das ausgegebene `whsec_...` als `STRIPE_CARD_WEBHOOK_SECRET` in `.env.local` eintragen. Danach im ersten Fenster den Server starten:

```powershell
$env:TURNIER_ONLY="0"; $env:ENABLE_SCHEDULER="1"; npm run dev -- -p 3100 -H 127.0.0.1
```

`-H 127.0.0.1`, damit der Server nur auf diesem Rechner erreichbar ist (der Dev-Login braucht kein Passwort). `TURNIER_ONLY="0"`, sonst ist die Lobby gesperrt. `ENABLE_SCHEDULER="1"`, sonst laufen Abbuchungs-, Fenster- und Erstattungsjob nicht (alle 5 Minuten).

## Was der Seed anlegt

Zehn Konten `stripe-1@soccav2.local` bis `stripe-10@soccav2.local` (Anmeldung über den Dev-Login) und bei **jedem Lauf zwei neue Privatspiele** mit 20 Euro Miete, acht eingeteilten Spielern (2,50 Euro je Karte). `stripe-1` ist Veranstalter und Captain beider Teams.
Spiel A: Anstoß in 30 Stunden. Spiel B: Anstoß in 100 Minuten, zusätzlich `stripe-9` und `stripe-10` ohne Team (Warteliste).
Er schaltet in der lokalen Datenbank `payments_enabled` und `card_payments_enabled` ein (wie die anderen Dev-Seeds), löscht nichts und spricht nicht mit Stripe.
Für Admin-Seiten mit `admin@soccav2.local` anmelden (lokal Admin 1). Einmal VOR Fall 3 anmelden: das Konto entsteht erst dabei, sonst erhält niemand die Admin-Mitteilung.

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

Je Fall: Haken setzen oder die Abweichung notieren. Im Fenster von `stripe listen` müssen die Ereignisse mit Status 200 beantwortet werden. Fälle, die mit dem heutigen Stand nicht bestehen können, stehen weiter unten unter "Heute nicht abnehmbar".

Knöpfe: Als `stripe-N` anmelden und `/lobby/<Spiel>` öffnen. Erste Karte: "Karte hinterlegen und Abbuchung erlauben", dann im Stripe-Formular "Karte speichern". Hat der Spieler schon eine gespeicherte Karte (Spiel B): "Karte für diese Lobby nutzen und Abbuchung erlauben", oder "Andere Karte hinterlegen". Danach "Ich bin bereit – zahlungspflichtig zusagen". Bestätigen: als `stripe-1` "Ja, mein Team ist komplett: Preis bestätigen und zahlungspflichtig zusagen" (ein Klick gilt für beide Teams).
Nach dieser Bestätigung zeigt `/lobby/<Spiel>` die Spielübersicht: Karten lassen sich dann nur noch unter Einstellungen ändern.

### Spiel A

Karten: `stripe-2` STREIT, `stripe-4` 3DS-EINRICHTEN, alle anderen OK.

| Nr. | Fall (Vertrag 012) | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 1 | Karte hinterlegen (AC-1, 2) | alle acht Spieler | Ampel grün; im Dashboard Kunde und Zahlungsmittel; Ereignis `setup_intent.succeeded`; `stripe-4` muss die Freigabe beim Speichern bestätigen | [ ] |
| 2 | Abbuchung (AC-4, 5, 10, 19) | bestätigen | sofort acht Zahlungen zu 2,50 Euro (`payment_intent.succeeded`); Spiel gebucht; `/admin/finanzen/spiel/<id>` zeigt Einnahmen und Gebühren; Beleg je Zahler | [ ] |
| 3 | Zahlungsstreit (AC-11) | warten (Minuten) | `charge.dispute.created`; Eintrag unter `/admin/zahlungsstreit`; `stripe-2` markiert, keine automatische Sperre; Mitteilung an Admin 1 | [ ] |
| 4 | Ausnahme-Erstattung | auf `/admin/finanzen/spiel/<id>` bei `stripe-5` "Ausnahme-Erstattung buchen" | "Erstattung angefordert", danach erstattet (`refund.updated`) | [ ] |

### Spiel B

Seed direkt vorher erneut ausführen: das Nachzahlfenster endet eine Stunde vor Anstoß, also etwa 40 Minuten nach dem Seed. Alle Karten innerhalb der ersten 15 Minuten hinterlegen und bestätigen; dauert es länger, lieber den Seed neu ausführen.
Karten: `stripe-3` ABGELEHNT ("Andere Karte hinterlegen"), alle anderen Eingeteilten OK. Die Warteliste (`stripe-9`, `stripe-10`) tut nichts.

| Nr. | Fall | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 5 | Abgelehnt, nachzahlen im Fenster (AC-6) | nach dem Bestätigen als `stripe-3` unter Einstellungen im Abschnitt "Zahlungskarte" "Karte ändern und Abbuchung erlauben", Karte OK, "Karte speichern" | `payment_intent.payment_failed` beim ersten Versuch; nach dem Ändern wird sofort neu abgebucht und das Spiel gebucht (Weg über Einstellungen durch `tests/integration/card-account-change.test.ts` belegt) | [ ] |
| 6 | Absage mit Erstattung (AC-9) | Seed erneut, wieder `stripe-3` ABGELEHNT, nichts ändern, Fensterende abwarten (Job alle 5 Minuten) | Spiel wird abgesagt, alle Abgebuchten erhalten die Erstattung (`refund.updated`) | [ ] |

### Weitere Fälle

| Nr. | Fall | Schritte | Erwartung | Ergebnis |
|---|---|---|---|---|
| 7 | Notabschaltung (gewollt: Pause) | neuer Seed; unter `/admin/einstellungen` die Kartenzahlung ausschalten; in der Lobby "Bereit" versuchen und als `stripe-1` bestätigen; wieder einschalten und den Ablauf beenden | während der Pause werden "Bereit" und Bestätigen abgewiesen (so beschrieben in `docs/BETRIEB.md`, Zahlungen pausiert), nichts wird abgebucht; danach geht es normal weiter | [ ] |
| 8 | Datenexport (AC-16) | als `stripe-1` unter Einstellungen die Daten herunterladen | enthält Kartenmarke, letzte vier Ziffern, Mandat, Abbuchungen, keine Zahlungsmittel-Kennung | [ ] |

## Heute nicht abnehmbar

Stand 01.12.2026, am Code geprüft. Diese Punkte sind Fehler oder Lücken im Programm und werden getrennt behoben:

- **3-D-Secure-Freigabe und die Anzeige "Abbuchung fehlgeschlagen" (AC-7, 20):** Nach der Bestätigung beider Captains leitet die Lobby auf die Übersicht um; dort gibt es weder den Fehlerhinweis noch "Zahlung freigeben" noch ein Kartenformular. Der Link unter Einstellungen ("Offene Freigaben") führt auf dieselbe umgeleitete Seite.
- **Spät gescheiterte Erstattung:** Meldet Stripe nach "erfolgreich" noch `refund.failed`, wird das ignoriert: kein neuer Status, kein Alarm (Testkarte ERSTATTUNG-SCHEITERT).
- **Nachrücker von der Warteliste (AC-8):** Ein Spieler ohne Team kann in der Lobby keine Karte hinterlegen, eine Karte unter Einstellungen macht seinen Platz nicht bereit; statt nachzurücken wird das Spiel abgesagt.
- **Anteil übernehmen bis zur Abbuchung (AC-13, 14):** Die Übernahme selbst geht, aber der übernommene Spieler ohne Karte kann nicht "Bereit" melden, und damit lässt sich das Spiel nicht bestätigen (Backlog 103). Mit den Server-Funktionen nachgestellt am 01.12.2026.
- **Absage von Hand mit Erstattung durch Admin 1 (AC-21):** Die Server-Aktion `adminCancelMatchAction` hat keinen Knopf in der Oberfläche.
- **Turnier auf Karte:** braucht eine Partnerhalle und mindestens 16 Karten; der Seed deckt das nicht ab.
- **Frist 48 Stunden vor Anstoß:** Beide Spiele haben weniger Vorlauf und werden sofort abgebucht.

## Nach dem Lauf

Server und `stripe listen` beenden und beide PowerShell-Fenster schließen (die gesetzten Umgebungsvariablen gelten sonst weiter). In `.env.local` auskommentierte Zeilen wiederherstellen. Die lokalen Schalter bei Bedarf unter `/admin/einstellungen` ausschalten. Ergebnisse mit Datum und Stripe-Fehlermeldungen (ohne Schlüssel) an den Task Manager geben.
