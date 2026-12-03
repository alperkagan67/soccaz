# Rechte-Inventur: Server-Aktionen und API-Routen

Stand `main` 0c1d3191 (2026-12-03). **Rechte-Inventur durchgeführt; 10 Funde in Bearbeitung.** Die Inventur ist nur gelesen (nichts ausgeführt, nichts geändert) und umfasst alle Dateien mit `"use server"` (28 Dateien, 158 exportierte Funktionen), die Inline-Aktionen in `anmelden/page.tsx` und `Header.tsx` und alle Routen unter `src/app/api` sowie den Export unter `admin/finanzen`. Teil A (Server-Aktionen): w3; Teil B (API-Routen): w4; zusammengeführt von w2.

**Öffentliche Fassung.** Das Repository ist öffentlich. Zu Funden, die noch nicht behoben sind, steht hier nur der Stand; Fundstellen und Einzelheiten werden erst nach dem jeweiligen Fix eingetragen. Der Volltext liegt außerhalb des Repositorys.

## Rollen

| Kürzel | Wer | Woran erkannt |
|---|---|---|
| Gast | ohne Anmeldung | keine Sitzung |
| Angemeldet | Konto, Willkommen noch offen | `requireLoggedIn` |
| Spieler | eingerichtetes Konto | `requireUser` (gesperrte Konten gelten als nicht angemeldet, `session.ts`) |
| Captain | Team-Admin eines Teams | `team_members.role = 'admin'` |
| Veranstalter | freigeschaltet bzw. Veranstalter des Turniers | `users.is_organizer`, `tournaments.organizer_id` |
| Halle | Zugang zu einer Halle | `venue_access` (`hasVenueAccess`) |
| Admin 2 | Plattform-Admin | `role = 'admin'`: Rechte `admin`, `moderation`, `booking`, `dashboard` (`lib/roles.ts`) |
| Admin 1 | Betreiber | zusätzlich `is_owner`: Rechte `finance`, `owner` |

Die Rollen `moderator`, `finance`, `booking` geben keine Rechte mehr.

## Muster
Die Aktion stellt fest, **wer** fragt (`requireUser` / `requirePermission`); ob diese Person **dieses Objekt** ändern darf, prüft die Fachfunktion in `src/server/`. Bei Admin-Funktionen steht die Prüfung meist in der Aktion, und die Fachfunktion verlässt sich darauf (zusätzlich selbst prüfen zum Beispiel `setRole` und `adminCancelMatch`). `assertBereichOffen` / `assertSpielOffen` sperren zusätzlich Bereiche in der Betriebsart nur Turniere. Es gibt kein `middleware`/`proxy`: jede Route schützt sich selbst.

## Ergebnis
- Bei Teamverwaltung, Spielsuche, Termin- und Hallenwahl, Lobby, Ergebnissen, Turnieren, Hallen und Zahlungen wurde **keine Aktion und keine Route ohne Berechtigungsprüfung** gefunden.
- **10 Funde in Bearbeitung** (Schwere niedrig bis mittel, teils nur Hinweise), nachverfolgt im Backlog (447 bis 450, 455 bis 458, 460). Einzelheiten nach den Fixes; der erste Fund ist mit #650 teilweise behoben.

## Grenzen
- Gelesen wurden die Aktionen vollständig, die Fachfunktionen an den Prüfstellen, nicht in jeder Verzweigung. Nicht Teil der Inventur: Datenzugriffe beim Rendern der Seiten.
- Keine Anfrage wurde gegen eine laufende Instanz geschickt; die Befunde sind aus dem Code hergeleitet.
