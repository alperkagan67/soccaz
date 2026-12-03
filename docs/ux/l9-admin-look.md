# L9: Admin im neuen Look (Konzept und Dateiliste)

Status: **gebaut** (Teil 1: #627, Teil 2: #629; die folgende Beschreibung ist der Stand des Konzepts vor dem Bau). Abweichungen beim Bau: Teil 1 ließ Nutzer, Moderation und Protokoll bei der Haut; Teil 2 (Listenumbau mit Weiche, „Mehr“-Menü am Handy, Kennung ohne Kürzung) kam als eigener PR; vorher **Konzept, vor dem Bau** (Auftrag t2q/Task Manager, Pull-Prinzip). Paket L9 aus `docs/ux/umbau-reihenfolge.md`: Desktop zuerst, Handy nur Übersicht. Alles hinter dem Schalter `look_start_enabled` (Standard AUS): bei AUS bleibt `/admin` Zeichen für Zeichen die bisherige Seite. Kein Geld, keine Migration, keine neue Datenquelle.

## Ziel
Admins arbeiten am Desktop in einer ruhigen, dunklen Oberfläche mit Seitenleiste; am Handy ist die Übersicht lesbar (Aufgaben und Kennzahlen). Funktionen, Rechte und Texte der Seiten bleiben unverändert.

## Entscheidungen im Konzept (vom Task Manager/t2q zu bestätigen)
1. **Hülle:** `src/app/admin/layout.tsx` setzt `LookHuelle` außen (Haut + kompakte Fußzeile). Damit nehmen alle Admin-Seiten die dunkle Haut an, ohne Umbau. Es gibt in `src/app/admin` keine festen Farben (`#...`, `bg-white`, …), alles läuft über die Variablen.
2. **Navigation:** Desktop (ab 1024 px) eine **Seitenleiste** links mit allen erlaubten Menüpunkten (Rechte wie bisher: `canUser`), aktiver Punkt markiert; unter 1024 px bleibt die bisherige Leiste. Die Zähler (offene Hallen-Anfragen, Zahlungsstreit) bleiben mit denselben `data-testid`.
3. **Übersicht (`/admin`):** im Look als Kopf, Kennzahl-Kacheln und Aufgabenzeilen (Streitfall, gescheiterte Erstattung, ohne Ergebnis); Weiche am Schalter, bei AUS unverändert. Am Handy einspaltig.
4. **Nutzer, Moderation, Protokoll:** lesbare Zeilen im Look (Weiche); `UserActions` (Sperren/Entsperren mit Grund, `ConfirmDialog`) bleibt unverändert.
5. **Übrige Admin-Seiten** (Spiele, Teams, Ligen, Profi-Tag, Sponsoren, Finanzen, Zahlungsstreit, Buchungen, Hallen, Beweise, Einstellungen): nur die Haut, kein eigener Umbau in L9 (Prüfung bei 1280 px auf Lesbarkeit; Funde als Backlog).
6. **Eigene Stil-Datei** `src/app/admin/admin-look.css` (nur Selektoren unter `[data-look]`/`.lk-admin`); die gemeinsame `look.css` und `globals.css` werden NICHT angefasst (Schutz vor Konflikten mit anderen Writern).

## Dateiliste (vorab, Überschneidung = nacheinander)
Neu:
- `src/app/admin/AdminNav.tsx` (Client: aktive Markierung per Pfad; Seitenleiste ab 1024 px)
- `src/app/admin/AdminUebersichtLook.tsx` (Kopf, Kacheln, Aufgabenzeilen)
- `src/app/admin/admin-look.css`
- `tests/unit/look-admin.test.ts` (AUS-Zweig unverändert, Rechte-Filter der Navigation, keine festen Farben)
- `tests/e2e/look-admin.spec.ts` (Admin 1 und Admin 2, 1280 und 390 px, Kontrast AC-27, axe)
- `docs/ux/l9-admin-look.md` (diese Datei)

Ändern:
- `src/app/admin/layout.tsx` (Hülle, Navigation)
- `src/app/admin/page.tsx` (Weiche für die Übersicht)
- `src/app/admin/nutzer/page.tsx`, `src/app/admin/moderation/page.tsx`, `src/app/admin/protokoll/page.tsx` (Weiche, nur Darstellung)
- `tests/unit/look-seiten.test.ts` (Test „ausgeschlossene Bereiche“: `admin/layout.tsx` entfällt, dafür ein Test für die Hülle im Admin)
- `tests/e2e-shards.json` (eine Zeile für den neuen E2E-Test)

Nicht angefasst: `globals.css`, `look.css`, Wurzel-`layout.tsx`, `Header`, `BottomNav`, `Footer`, `src/app/admin/einstellungen/*` (w3), `UserActions.tsx`, Server-Code.

## Belege und Prüfung
Unit: AUS = bisher (Markup), Navigation zeigt nur erlaubte Punkte. E2E: Admin 1 und 2, 1280 und 390 px, Kontrast, axe, Tastatur (Seitenleiste). Erstnutzer-Ziele G1 und G2 (Erstattung, `/admin/finanzen`) laufen in der Haut: Lesbarkeit prüfen, kein Umbau. Review: Design-Prüfer; `security-reviewer`, weil die Rechte-Filterung der Navigation berührt wird (kein neuer Zugriff).

## Offen
- Ob die Seitenleiste Gruppen mit Überschriften bekommt (Wortwahl nötig) oder eine einfache Liste bleibt (Vorschlag: einfache Liste).
- Handy: nur Übersicht (wie beauftragt); die übrigen Seiten bleiben dort wie bisher bedienbar.
