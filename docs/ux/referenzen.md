# Soccaz: Referenzen für geführte Abläufe (Prinzipien)

Bezug: `docs/ux/struktur.md`, Regel R1 (Schritt für Schritt) und R2 (Erstnutzer-Test), `DESIGN.md` (Abschnitt „Schritt für Schritt“). Gesucht sind **Prinzipien**, keine Vorlagen zum Nachbauen. Alles ist in eigenen Worten aufgeschrieben; es liegen keine fremden Texte, Bilder, Logos oder Bildschirmfotos im Repository.

## So wurde angesehen
- Abrufdatum aller Quellen: 2026-12-02. Es wurden nur **lesende Textabrufe öffentlicher Seiten** gemacht: kein Konto, keine Eingaben, keine Formulare, kein Browser-Ablauf.
- Es gab keine Sperre und keine Ablehnung. Die vier Seiten unten wurden gelesen. **Der Inhalt wurde von einem Lese-Subagenten zusammengefasst und nicht gegen die Seiten nachgeprüft.**
- **Nicht angesehen** (bewusst, wegen der Regeln: nur öffentliche Seiten, Abbruch vor Anmeldung, Buchung und Zahlung; für Abläufe mit Browser stand kein Browser-Werkzeug zur Verfügung): Bahn-Verbindungssuche, Eversports, Playtomic, Doctolib, öffentliche Veranstaltungsseiten (Meetup), Material Design und Apple Human Interface Guidelines (Navigation), Hilfeseiten zu Einladungslinks. Aussagen zu Anlagensuche, Einladen und Wiederfinden sind deshalb **offen**.

## Quellen
| Kürzel | Quelle | Adresse |
|---|---|---|
| Q1 | GOV.UK Design System, Muster „Frageseiten“ | https://design-system.service.gov.uk/patterns/question-pages/ |
| Q2 | GOV.UK Design System, Muster „Antworten prüfen“ | https://design-system.service.gov.uk/patterns/check-answers/ |
| Q3 | Nielsen Norman Group, „Wizards“ | https://www.nngroup.com/articles/wizards/ |
| Q4 | Nielsen Norman Group, „Empty State Interface Design“ | https://www.nngroup.com/articles/empty-state-interface-design/ |

## Frage 1: Ein langes Formular in Schritte teilen
Bis wohin gegangen: Text der Seiten bis zum Ende gelesen. Nichts ausgefüllt.

| Prinzip | Quelle | Übertrag auf Soccaz | Passt nicht / schon vorhanden |
|---|---|---|---|
| Eine Frage je Seite, die Frage selbst ist die Überschrift; der Abschnittsname steht klein darüber. | Q1 | R1, Baustein „Assistent“ (struktur.md), Beispiel „Turnier anlegen“ | Deckt sich mit der Ein-Gedanke-Regel in `DESIGN.md` (höchstens drei Eingaben je Bildschirm). |
| Eine Angabe wird in einem Vorgang nur einmal erfragt; bekannte Antworten werden vorausgefüllt. | Q1, Q3 | Nur-Mögliches-Regel; Vorbelegung zwischen Schritten (heute im Baustein noch nicht möglich) | – |
| Jeder Schritt hat einen Weg zurück, und der Zurück-Knopf des Browsers bleibt brauchbar; bei einmaligen Aktionen (absenden, zahlen) erscheint eine verständliche Meldung statt einer stillen Wiederholung. | Q1 | Zurück im Browser geht einen Schritt zurück (DESIGN.md); Doppel-Absenden bei Zahlungspfaden | – |
| „Frage x von y“ nur zeigen, wenn die Gesamtzahl verlässlich ist. | Q1 | Fortschrittsanzeige im Assistenten; bei bedingten Schritten keine falsche Gesamtzahl | – |
| Freiwillige Felder werden als „optional“ benannt. | Q1 | Formulare allgemein | Q1 rät von Sternchen für Pflichtfelder ab; Soccaz hat im Form-Muster eine Pflichtmarke (Cluster K15 in `docs/design/analyse-frontend-verdichtung.md`, Pflichtmarke auch in `docs/design/011-m2-plan.md`, Zeile 268). Nicht übernommen, bis der Erstnutzer-Test etwas anderes zeigt. |
| „Weiter“ steht links, ein Wort für die Handlung statt „Nächster“. | Q1, Q3 | Knopfzeile im Assistenten | Q3 will beschreibende Knopfnamen; Soccaz nennt nur auf der letzten Seite die Wirkung („Turnier anlegen“). Offen, ob auch „Weiter“ je Schritt beschrieben werden soll. |
| Ein Assistent lohnt bei seltenen Vorgängen oder unerfahrenen Nutzern; bei häufig wiederholten Vorgängen eine schnelle Alternative anbieten. | Q3 | Veranstalter legen Turniere oft an: Schnellweg für Wiederholungen prüfen (Komfort-Punkt Backlog 300) | Nicht entschieden, nur ein Hinweis aus Q3. |
| Abbrechen und Zwischenstand behalten, damit man später weitermacht. | Q3 | Entwurf im Browser (`sessionStorage`) bleibt beim Neuladen; Geburtsdatum bewusst nicht (#486) | Server-Entwürfe gibt es nicht; Entscheid offen. |
| Hilfetexte kurz; lange Erklärung steht im Text vor dem Feld, nicht in einer Einblendung über den Feldern. | Q1, Q3 | Hinweiszeilen im Assistenten | – |

## Frage 2: Zusammenfassung vor dem Absenden
| Prinzip | Quelle | Übertrag auf Soccaz | Passt nicht |
|---|---|---|---|
| Vor dem endgültigen Absenden eine Übersicht aller Angaben, jede Zeile mit „Ändern“. | Q2 | Letzter Schritt „Zusammenfassung“ im Assistenten (DESIGN.md); „Ändern“ aus der Zusammenfassung ist im Baustein noch offen | – |
| Nach „Ändern“ geht es zurück zur Übersicht, nicht durch den ganzen Ablauf; ergeben sich neue Fragen, kommen sie vorher. | Q2 | Nur-Mögliches-Regel: abhängige Antworten verwerfen und sagen, dass es passiert ist | – |
| Der Absende-Knopf nennt die Handlung; der Titel der Seite sagt, dass erst die Bestätigung den Vorgang abschließt. | Q2 | „Turnier anlegen“, „Halle anfragen“ (DESIGN.md) | – |
| Nicht angegebene optionale Angaben werden als „nicht angegeben“ gezeigt. | Q2 | Zusammenfassungen, die Felder leer lassen | – |
| Nur Abschnitte zeigen, die nach den bisherigen Antworten gelten; bei sehr großen Vorgängen kann je Abschnitt eine eigene Prüfseite sinnvoll sein (testen). | Q2 | Veranstalter-Ablauf (struktur.md, Veranstalter) | Offen: eigene Prüfseiten sind nur ein Hinweis aus Q2. |
| Wie die Bestätigungsseite selbst aufgebaut sein soll, steht in Q2 nicht. | Q2 | – | **Lücke:** eine Quelle zu Bestätigungsseiten wurde nicht gelesen. |

## Frage 3: Leere Zustände und Sackgassen
| Prinzip | Quelle | Übertrag auf Soccaz | Passt nicht |
|---|---|---|---|
| Ein leerer Bereich ist nie nur leer: Er sagt, ob es wirklich nichts gibt, und erklärt, was hier später stehen wird. | Q4 | `StateMessage` (Titel, ein Grund, ein nächster Schritt); struktur.md, leere Zustände und Sackgassen | – |
| Während des Ladens keine Meldung „nichts da“, die später wieder verschwindet; stattdessen Ladeanzeige. | Q4 | Listen mit Server-Daten (Turnierliste, Mein Bereich) | – |
| Jeder leere Zustand führt zu einer Handlung (Knopf oder Link zum ersten Schritt). | Q4 | Keine Sackgassen (R2); Hallenzusage, Teambeitritt ohne Turnierkader (struktur.md, Funde 1 bis 3) | – |
| Auch eine Suche oder ein Filter ohne Treffer erklärt den Zustand. | Q4 | Spielersuche, Teamsuche, Spielsuche | – |
| Als Lernhilfe nutzbar: mehrere Wege anbieten (echt anlegen oder zum Ausprobieren). | Q4 | Ausprobier-Modus mit Demodaten | **Nicht übernommen:** Beispieldaten könnten in einer Plattform mit Zahlungen verwechselt werden. |

## Offene Fragen aus den nicht angesehenen Quellen
| Frage | Was fehlt | Wie nachholen |
|---|---|---|
| Ort, Anlage, Zeit wählen: Liste, Preis, Verfügbarkeit | Anlagensuche öffentlicher Buchungsseiten (Eversports, Playtomic, Doctolib) bis vor die Zeitwahl | Mit Browser-Werkzeug, nur Suche und Trefferliste, nie einen Termin auswählen |
| Einladen: ein klarer Link, ein nächster Schritt | Öffentliche Veranstaltungsseiten bis vor die Anmeldung; Hilfeseiten zu Einladungslinks | Textabruf der Hilfeseiten; Browser nur bis vor die Anmeldung |
| Nach dem Abschluss wiederfinden | Material Design und Apple Human Interface Guidelines (Navigation) | Textabruf, falls die Seiten ohne Skripte lesbar sind |
| Bestätigungsseite nach dem Absenden | GOV.UK „Bestätigungsseiten“ | Textabruf |

## Gesamtbild
Die vier Quellen bestätigen die Regeln, die `DESIGN.md` schon hat (eine Frage je Bildschirm, Zusammenfassung mit „Ändern“, Knopf mit Wirkung, keine Sackgassen). Neue Hinweise: Schnellweg bei häufiger Wiederholung (Q3), Gesamtzahl der Schritte nur wenn verlässlich (Q1), „optional“ statt Pflichtstern (Q1, nicht übernommen), Ladeanzeige statt „nichts da“ (Q4). Das sind Hinweise, keine Beschlüsse; Soccaz entscheidet im Erstnutzer-Test (R2).
