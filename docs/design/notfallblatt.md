# Notfallblatt (eine Seite zum Ausdrucken, Entwurf)

Dieses Blatt ersetzt nichts: massgeblich sind [notaus.md](notaus.md), [notaus-wiederherstellen.md](notaus-wiederherstellen.md) und der [Einseiter](go-live-runbook.md). Erst **schauen**, dann handeln. Alle Befehle im Ordner der Anwendung auf dem Server; auf der Testumgebung statt `docker compose` immer `sh scripts/staging-compose.sh`.

## Erst schauen (ändert nichts)

| Frage | Befehl | Gut |
|---|---|---|
| Laufen die Dienste? | `docker compose ps` | `app` „healthy“, `db` und `caddy` laufen |
| Was sagt die Anwendung? | `docker compose logs --tail 100 app` | keine wiederholten Fehler |
| Was sagt der Webserver (Zertifikat)? | `docker compose logs --tail 50 caddy` | keine Zertifikatsfehler |
| Ist noch Platz? | `df -h .` | deutlich unter 90 % belegt |
| Gibt es eine frische Sicherung? | `ls -lt backups \| head -3` | von letzter Nacht, nicht auffällig klein |

## Dann handeln

| Beobachtung | Erster Schritt | Danach lesen |
|---|---|---|
| Seite direkt nach einem Update kaputt | zurück auf den gemerkten Stand (nur ohne neue Datenbank-Änderungen) | notaus.md, Abschnitt 3 |
| Update brachte Datenbank-Änderungen und die Seite ist kaputt | **nicht** zurücksetzen; niemand zum Klären da: `docker compose stop app` (Seite aus, Daten bleiben) | notaus.md, Abschnitt 3 |
| Daten falsch oder beschädigt | nichts weiter ändern; Sicherung **kopieren** (ausserhalb von `backups`) | notaus-wiederherstellen.md |
| Zahlungen verhalten sich falsch | Kartenzahlung in den Einstellungen ausschalten (Notabschaltung, nur Admin 1) | Betreiber-Anleitung |
| Platz voll | nichts blind löschen; erst nachsehen, was wächst: `du -sh backups` | Runbook, Abschnitte 7 und 12.3 |
| Seite nicht erreichbar, Dienste laufen | Zustandsabfrage `/api/health` von aussen, dann Domain und Ports 80/443 prüfen | Runbook, Abschnitte 2 und 12.2 |
| Zugang eines Helfers soll sofort weg | Zugänge sperren | notaus.md, Abschnitte 1 und 2 |

## Nie

- Nie in die laufende Datenbank zurückspielen.
- Nie `docker compose run` für eine Sofortsicherung (startet eine zweite Schleife); immer `docker compose exec backup sh /backup-loop.sh once`.
- Nie Sicherungen oder Datenbank-Volumes löschen, um Platz zu machen.

## Entwurf zum Rückweg

`scripts/entwurf/rueckweg.sh.entwurf` bildet notaus.md Abschnitt 3 nach (Trockenlauf als Standard, bricht bei neuen Datenbank-Änderungen ab). **Der Trockenlauf prüft die Abbruchbedingungen nicht** (gemerkter Stand, lokale Änderungen, neue Datenbank-Änderungen); das tut erst der echte Lauf. Vor dem Rückweg eine zusätzliche Sicherung ziehen (`docker compose exec -T backup sh /backup-loop.sh once`), aber **nicht** den Vorbereitungsblock aus notaus.md wiederholen: er überschriebe den gemerkten guten Stand. Er ist nicht auf einem Server erprobt; bis dahin gilt das Papier.
