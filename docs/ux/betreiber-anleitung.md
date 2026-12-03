# Betreiber-Anleitung für Admin 1 (Entwurf)

Status: **Entwurf, nur Doku.** Stand 03.12.2026. Dieselbe Quelle erzeugt die Mappe, Dokument 05 (PDF, außerhalb des Repos). Angaben nur aus gemergtem Code und den Entwürfen; **KOMMT MIT CODE-PR** kennzeichnet Punkte, die erst mit einem noch nicht gemergten PR gelten (derzeit keine). Keine Rechts- oder Steuerberatung.

Aufbau: Schritt für Schritt, für Laien, ohne Fachbegriffe. Die Seitennamen sind die Namen im Admin-Bereich (Menüpunkte „Nutzer“, „Hallen“, „Protokoll“, „Einstellungen“).

## Zum Anfang: so kommst Du in den Admin-Bereich

Diese Anleitung ist für Dich als Betreiber („Admin 1“). Du brauchst keine Vorkenntnisse. Alles geschieht auf der Webseite, mit Deinem eigenen Konto.

1. Melde Dich auf der Seite mit Deinem Konto an (Google oder Apple, wie sonst auch).
2. Öffne oben rechts das Konto-Menü (Dein Name oder Dein Buchstabe) und wähle „Admin“. Der Eintrag erscheint nur, wenn Du Rechte dafür hast.
3. Oben im Admin-Bereich siehst Du eine Leiste mit Menüpunkten: Übersicht, Spiele, Nutzer, Teams, Hallen, Protokoll, Einstellungen und weitere. „Einstellungen“ und „Beweise“ sieht nur Admin 1.

**Gut zu wissen:**
- Admin 1 ist der Betreiber mit allen Rechten. „Admin 2“ hat weniger Rechte (zum Beispiel keine Einstellungen).
- Mache keine Änderung, wenn Du Dir nicht sicher bist. Jede Änderung wird mit Deinem Namen und der Uhrzeit protokolliert.

## 1. Neues Aussehen (dunkle Oberfläche) ein- und ausschalten

> **Stand:** Der Schalter ist gebaut (#598); er ist Admin 1 vorbehalten. Schalte den neuen Look erst ein, wenn das technische Team es freigegeben hat.

Die Seite hat ein neues, dunkles Aussehen. Es ist zunächst ausgeschaltet. Du schaltest es für alle Besucher gemeinsam ein oder aus.

1. Öffne im Admin-Bereich „Einstellungen“.
2. Suche den Abschnitt „Neues Aussehen“. Dort steht, ob die neue Oberfläche EIN oder AUS ist.
3. Wähle „Neues Aussehen einschalten“.
4. Es erscheint eine Rückfrage: „Alle Besucher sehen ab dem nächsten Seitenaufruf die neue dunkle Oberfläche.“ Bestätige mit „Für alle einschalten“.
5. Warte bis zu 10 Sekunden: Ein dunkler Ladebildschirm kann kurz erscheinen. Danach sehen alle Besucher das neue Aussehen, sobald sie eine Seite neu öffnen.

**Zurück / rückgängig:** Zurück geht es jederzeit mit demselben Schalter: „Neues Aussehen ausschalten“ und „Für alle ausschalten“. Das wirkt ab dem nächsten Seitenaufruf; der dunkle Ladebildschirm kann noch bis zu 10 Sekunden erscheinen. Es gehen keine Daten verloren.

**Gut zu wissen:**
- Schalte es erst ein, wenn das technische Team Dir die Freigabe meldet (Checkliste „Look einschalten“). Danach prüft es mit Dir den Handy-Bildschirm.
- Jede Änderung steht mit Person und Zeit im Protokoll (Eintrag „look.on“ oder „look.off“).

## 2. Nutzer sperren und entsperren

Wenn sich jemand nicht an die Hausordnung hält, kannst Du das Konto sperren. Die Person kann sich dann nicht mehr anmelden.

1. Öffne im Admin-Bereich „Nutzer“.
2. Suche die Person (Name oder E-Mail) und finde ihre Zeile.
3. Wähle den Knopf „Sperren“.
4. Es erscheint ein Fenster „Grund für die Sperre (wird protokolliert)“. Schreibe einen kurzen, sachlichen Grund (mindestens 3 Zeichen) und bestätige.
5. Die Zeile zeigt jetzt „Entsperren“ statt „Sperren“.

**Zurück / rückgängig:** Zum Entsperren öffnest Du dieselbe Zeile und wählst „Entsperren“. Die Seite verlangt dafür wie beim Sperren einen Grund (3 bis 200 Zeichen); er wird protokolliert (gebaut mit #618).

**Gut zu wissen:**
- Du kannst Dich nicht selbst sperren, und Admins lassen sich nicht sperren (zuerst die Rolle ändern).
- Die Sperre setzt nur das Konto auf „gesperrt“. Offene Zahlungen, Reservierungen oder Teilnahmen der Person werden **nicht** von selbst abgewickelt: Prüfe sie von Hand (Spiele, Finanzen). Die Hausordnung wird dazu angepasst (Entwurf liegt bei der Kanzlei).
- Schreibe in den Grund keine Gesundheits- oder sehr private Angaben.

## 3. Mitarbeiter einer Halle einladen und entfernen

Jeder Mitarbeiter einer Halle bekommt einen eigenen Zugang. Zugänge werden nie geteilt. Den ersten Zugang einer Halle vergibst Du; weitere Mitarbeiter lädt die Halle selbst ein.

1. **Ersten Zugang vergeben:** Öffne im Admin-Bereich „Hallen“ und suche die Halle.
2. Gib im Feld „Mitarbeiter einladen“ die Google-E-Mail-Adresse der Person ein und schreibe einen Grund (3 bis 200 Zeichen, wird protokolliert). Wähle „Mitarbeiter einladen“.
3. Es wird **keine E-Mail verschickt.** Sag der Person Bescheid: Sie meldet sich mit genau dieser Google-Adresse an, dann ist der Zugang aktiv. Die Einladung gilt 14 Tage.
4. **Weitere Mitarbeiter** lädt die Halle selbst ein: im Hallenbereich auf der Seite „Mitarbeiter“, mit einer Adresse und dem Knopf „Einladen“. Eine Halle kann bis zu 10 Zugänge und Einladungen haben.

**Zurück / rückgängig:** **Entfernen:** Bei der Halle zeigt jede Zeile „Zugang entziehen“ (oder „Einladung zurückziehen“, solange die Person noch nicht angemeldet ist). Schreibe einen Grund (wird protokolliert). Das wirkt sofort; offene Anfragen der Halle bleiben. Die Halle kann Mitarbeiter auch selbst entfernen; die letzte Person mit Zugang kann sich nicht selbst entfernen (dann wendet sie sich an Dich).

**Gut zu wissen:**
- Eine Person kann pro Stunde höchstens 10 Einladungen verschicken. Gibt jemand eine Adresse ein, die nicht eingeladen werden kann (zum Beispiel ein Admin-Konto), sieht er nur „Diese Adresse kann nicht eingeladen werden“.
- Die E-Mail-Adresse einer offenen Einladung sehen alle Personen der Halle mit Zugang, bis die Einladung angenommen oder entfernt ist. Die Kanzlei prüft das (Frage K10).
- Ein Admin-Konto kann keine Halle betreiben.

## 4. Profile für Gäste: Das entscheiden die Spieler selbst

Spieler können ihr Profil auch für Besucher ohne Anmeldung („Gäste“) sichtbar machen. Du musst dafür nichts einstellen.

1. Jeder Spieler wählt selbst: bei der Anmeldung im Willkommen (Schritt „Dein Start“, nur ab 18) und später jederzeit in seinen Einstellungen unter „Profil“ („Auch für Gäste sichtbar?“). Es ist nichts vorausgewählt; ohne Wahl sehen Gäste das Profil nicht.
2. Wer „ja“ wählt, bestätigt mit einem Häkchen, dass er mindestens 18 Jahre alt ist. Das Häkchen wird nicht gespeichert.
3. Gäste sehen dann nur: Profilbild, Name, Stadt, Position, Statistik, Abzeichen und Teams. Kommende Spiele, Spielverlauf, Hallen, Orte und Uhrzeiten sehen nur angemeldete Mitglieder. Unter 18 bleibt das Profil privat. Dieser Umfang gilt seit #597.

**Gut zu wissen:**
- **Suchmaschinen (zum Beispiel Google)** finden Profile erst, wenn eine Einstellung eingeschaltet ist. Sie ist **ausgeschaltet** und bleibt es, bis die Kanzlei die offenen Fragen beantwortet hat. Schalte sie nicht selbst ein; das technische Team macht es nur nach Deiner Freigabe.
- Du siehst als Admin auch private Profile und die E-Mail-Adressen der Nutzer. Gib sie nie weiter.

## 5. Teams, Privatspiele und Einspringer

Zum Spielen gehört ein Team. Ein Captain meldet sein Team erst an, wenn es vollständig ist.

1. **Turnier-Anmeldung** (schon gebaut): Ein Team kann sich erst ab 4 Mitgliedern anmelden. Sonst erscheint statt eines Fehlers eine Karte mit zwei Wegen.
2. **Einladungslink** (schon gebaut): Wer „Anmelden und beitreten“ wählt, ist nach Anmeldung und Willkommen automatisch im Team, ohne zweiten Klick.
3. **Einspringer** (schon gebaut): Wer für ein Team einspringt, wird automatisch dauerhaft Mitglied dieses Teams. Der Captain kann ihn wieder entfernen. Grenzen: ein Team hat höchstens 20 Mitglieder; ein Konto höchstens 3 automatische Beitritte in 24 Stunden und höchstens 5 Einspringer-Mitgliedschaften gleichzeitig; ein fixiertes, abgerechnetes oder bestätigtes Spiel läuft über die Warteliste.
4. **Privatspiele** (schon gebaut): Sie laufen nur zwischen zwei Teams. Der Captain legt es für sein vollständiges Team an; der Link geht an den Captain des Gegners.

**Gut zu wissen:**
- Wenn sich ein Spieler beschwert, er sei ohne sein Zutun in einem Team: Prüfe die Mitglieder des Teams unter „Teams“ und lass den Captain ihn entfernen.

## 6. Wo sieht man, wer was geändert hat? (Protokoll)

Alle wichtigen Änderungen stehen im Änderungsprotokoll: wer, wann, was.

1. Öffne im Admin-Bereich „Protokoll“.
2. Suche eine Person, eine Aktion oder eine Kennung im Feld „Suche“, oder wähle bei „Objekt“ zum Beispiel „user“ (Nutzer).
3. Im Feld „Aktion beginnt mit“ kannst Du den Anfang einer Aktion eintragen, zum Beispiel „user.ban“ (Sperre), „venue.access“ (Hallenzugang) oder „look.“ (Aussehen: look.on und look.off).
4. Wähle „Filtern“. Mit den Seitenknöpfen blätterst Du weiter.

**Gut zu wissen:**
- Das Protokoll wird nicht von selbst gelöscht und enthält keine Passwörter. Bei Sperren steht der Grund im Protokoll; bei Hallenzugängen stehen nur Kennungen, nie die E-Mail-Adressen.

## 7. Ein Spieler fragt, wie er sein Konto löscht (Einstellungen)

Jeder Spieler hat unter „Einstellungen“ (Konto-Menü) mehrere Seiten: „Profil“ (Name, Stadt, Position, Profilbild und Sichtbarkeit), „Benachrichtigungen“, „Zahlungskarte“ (nur wenn das Kartenmodell eingeschaltet ist), „Meine Daten“ (alle Daten herunterladen) und „Konto löschen“. Du kannst einem Spieler den Weg so erklären.

1. Der Spieler öffnet das Konto-Menü, wählt „Einstellungen“ und dort „Konto löschen“.
2. Die Seite zeigt **vorher**, was passiert und was noch im Weg steht. Unter „Vorher noch zu erledigen“ stehen die Hindernisse mit einem Link zum nächsten Schritt: zum Beispiel ein offenes Spiel oder ein Turnier („Zu deinen Spielen und Turnieren“), ein Restbetrag oder eine laufende Zahlung („Zum Kontakt“, der Support klärt es), eine Admin-Rolle, oder dass er der einzige Admin eines Teams mit Mitgliedern ist („Bitte mache zuerst jemanden zum Admin“, Link „Zum Team“).
3. Unter „Deine Teams“ steht je Team, was geschieht: „wird aufgelöst, weil du das einzige Mitglied bist“, „du verlässt das Team, es bleibt bestehen“ oder „mache zuerst jemanden zum Admin“.
4. Ist die Vorschau gerade nicht verfügbar, steht dort ein Hinweis; das Löschen geht trotzdem, vorher wird alles geprüft.

**Gut zu wissen:**
- Die Liste ist nur eine Vorschau: maßgeblich bleibt die Prüfung beim Löschen selbst. Hat das Konto eine Admin-Rolle, muss sie zuerst entfernt werden; Rollen vergibst Du als Admin 1 unter „Nutzer“.

## Offene Punkte
- Keine Funktion der Anleitung wartet auf einen Code-PR. Gebaut: Look-Schalter (#598), Einspringer (#585), Privatspiele (#594), Gäste-Umfang (#597), Entsperren mit Grund (#618). Der neue Look wird erst nach Freigabe und nach Klärung der Kanzlei-Frage K21 eingeschaltet.
- Rechts- und Steuerfragen beantwortet diese Anleitung nicht; sie stehen als Fragen in `docs/loop/KANZLEI-FRAGEN.md`.
