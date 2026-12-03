# Spiel suchen im neuen Look (Paket L7a)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleiben `/suche` („Offene Spiele anderer Teams“) und `/suche/[id]` Zeichen für Zeichen die bisherigen Seiten.

- **Umsetzung:** wie die Listen (L4c) und L7b: je Seite eine Weiche `lookAn()`, bedingtes Attribut `data-suche` am Seitenrahmen, auf `/suche` Kopf-Tausch (`ListenKopf` mit Live-Anzeige). Gestaltung im Block L7a von `look.css`.
- **Unverändert:** der Auswahlblock „Was möchtest du spielen?“ (`search-modes`, Test-IDs `search-mode-*`), das Filterformular (`#offen`), `MyGames`, `Challenges`, `BoardSection`, alle Aktionen, der Einstiegs-Helfer (`suche-einstieg.ts`: „Spiel suchen“ bei Assistent AN, sonst „Spiel anbieten“).
- **Gestaltung:** Spalte höchstens 42 rem, Karten mit 16 px Radius, Kleintexte >= 14 px, Textlinks 44 px; genau EINE gefüllte Fläche je Bildschirm: der Knopf „Spiel suchen“ (bzw. „Anmelden“ im Detail), alle übrigen Primärknöpfe sind Umriss, der Mittelknopf der unteren Navigation ist dann ebenfalls Umriss.
- **Abgrenzung:** `/matchmaking` leitet (Schritt 2, w4) bei Assistent AN weiter; ohne Weiterleitung bleibt die Seite im bisherigen Aufbau. Der Assistent `/app/suche/neu` ist w4-Gebiet.
- **Belege:** Wächter `look-suche.test.ts`, e2e-Block „Spiel suchen im Look“.
