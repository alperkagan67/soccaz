# Benachrichtigungen und Lobby-Nebenseiten im neuen Look (Paket L8)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleiben die Seiten Zeichen für Zeichen die bisherigen.

- **Benachrichtigungen** (`/app/benachrichtigungen`): Kopf wie die Listen (`ListenKopf`, der Link „Einstellungen“ rechts), Einträge als Karten (ganze Karte tippbar, ungelesen mit Akzentrand), Attribut `data-liste` nur im Look. `MarkReadOnView` und die Daten unverändert.
- **Lobby-Nebenseiten** (`/lobby/offen/[entryId]`, `/lobby/[id]/uebersicht`): nur das bedingte Attribut `data-lobbyseite` (dieselbe Gestaltung wie die Lobby: Kleintexte >= 14 px, Textlinks 44 px). Aktionen (Warteschlange verlassen, Beitritt), Einladungslink, Gast-/Captain-Sicht und Weiterleitung unverändert.
- **Belege:** Wächter `look-mitteilungen.test.ts`, e2e-Block „Mitteilungen und Lobby-Nebenseiten im Look“.
