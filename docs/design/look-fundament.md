# Look-Fundament (Paket 1): Standard-Gerüst im dunklen Rasengrün

Status: **Vorschau hinter dem Schalter `look_start_enabled` (Standard AUS).** Voraussetzung für die Seitengruppen (Start, Meine Spiele, Suche, Lobby …). Ohne Termine; Reihenfolge und Aufwand: `docs/design/umbau-look-plan.md`.

## Was es ist

Eine Hülle (`Look`), die eine Seite im Standard-Gerüst (Kopf, untere Navigation, Fußzeile bleiben) in den dunklen Rasengrün-Look setzt, ohne die gemeinsamen Dateien zu ändern.

| Baustein | Aufgabe | Datei |
|---|---|---|
| `Look` (Server) | Schalter AUS: Kinder unverändert; AN: Look-Hülle | `src/components/look/Look.tsx` |
| `LookSeite` (Client) | Marker `data-look`, Ende-Zeichen, Rückfall am `body` | `src/components/look/LookSeite.tsx` |
| `look.css` | Haut (Variablen am `body`), Hintergrund, Fokus, Schrift-Klasse | `src/components/look/look.css` |
| Schalter | `look_start_enabled`, Standard AUS | `src/server/look-schalter.ts` |
| Vorschau | Seite für Admins bei eingeschaltetem Schalter, sonst 404 | `src/app/app/look-vorschau/page.tsx` |
| Schrift | Barlow Condensed, selbst gehostet (aus der Musterseite) | `src/app/app/turniere/neu/anzeige-font.ts` |

## Warum ohne Änderung von Header, BottomNav und Footer

`globals.css` definiert alle Farben als CSS-Variablen; `bg-bg`, `text-muted`, `border-line` und die Klassen `btn` und `card` lesen sie (`@theme inline`). Die Haut überschreibt dieselben Variablen am `body` mit den dunklen Werten, solange ein Look-Abschnitt im Dokument steht. Kopf, Navigation, Fußzeile, Konto-Menü, Knöpfe und Karten übernehmen sie von selbst, auch bei heller Systemeinstellung. Hell bleibt überall sonst unverändert.

## Grenzen und Belege

| Grenze | Beleg |
|---|---|
| Schalter AUS = bisher | `tests/unit/look-schalter.test.ts`: das Markup ist Zeichen für Zeichen das der Kinder; Standard ist AUS; nur `true` schaltet ein |
| Gemeinsame Dateien unverändert | `tests/unit/look-fundament.test.ts`: kein Bezug zum Look in `globals.css`, `layout.tsx`, `Header`, `BottomNav`, `Footer` |
| Werte der Haut = dunkle Werte der App | derselbe Test (jede Variable gleich, alle Überschreibungen der hellen Einstellung abgedeckt) |
| Kontrast (AC-27) | derselbe Test: Tinte ab 7:1, gedämpft ab 4,5:1, Schrift auf Orange ab 4,5:1, Rand und Fokus ab 3:1, Status ab 4,5:1 |
| Nur der Look-Bereich betroffen | derselbe Test: jeder Selektor steht unter `.look`, `.lk-` oder dem Marker; keine Animation, keine fremde URL |
| Dunkel auch bei hellem System, Tastatur, axe, Handy und Desktop | `tests/e2e/look-fundament.spec.ts` |
| Vorschau nur Admin und Schalter AN | derselbe E2E-Test (Spieler und Schalter AUS: 404); Registry in `tests/e2e/gast-sicht-routen.ts` |

## Risiken und offene Punkte

- Seiten mit fest eingestellten Farben (nicht über Variablen) bleiben in ihrer Farbe: bei den Seitengruppen einzeln zu prüfen (Suche nach `#`-Farben in den Seiten der Gruppe).
- Der Hintergrund liegt auf einer festen Ebene (`position: fixed`); Leistung am Handy wird mit der ersten Seitengruppe am Produktionsbau gemessen.
- Browser ohne `:has()` (vor 2023) nutzen den Rückfall am `body`; die Hülle ist dort nur so lange wirksam, wie die Seite steht.
- Barlow liegt noch im Ordner der Musterseite (`src/app/app/turniere/neu/`); ein späteres Verschieben in `src/components/look/` ist reine Aufräumarbeit.

## Dunkler Lade-Fallback (Folge-PR)

Solange eine Seite per Streaming nachkommt, steht in `layout.tsx` der helle Fallback „Lädt…“; zwischen Look-Seiten blitzte der Grund bei heller Systemeinstellung kurz hell auf (gemessen im Weg Start → Anmelden → Willkommen → `/app`). Bei Schalter AN rendert `LadenStil` (eigene Suspense-Grenze im Layout) ein Stil-Element, das nur den Fallback (`data-laedt`) dunkel färbt (`src/server/look-laden.ts`: fehlersicher, 10 s Cache). Bei AUS wird nichts gerendert; die Look-Seite setzt ihre Haut weiter über ihren eigenen Marker. Beleg: `tests/unit/look-laden.test.ts`. Nebenwirkung: vor noch hellen Seiten ist der Fallback bei AN kurz dunkel (fällt mit den weiteren Paketen weg).

**Bekannte Lücke (Backlog „Look-Marker-Lücke“):** Dieser Fallback schließt den ersten Frame eines Hartstarts. Beim Wechsel zwischen Look-Seiten (z. B. Redirect `/app` → `/willkommen`) bleiben im Dev-Lauf kurze helle Bildaufbauten: die alte Look-Seite ist schon beendet und versteckt, die neue noch nicht gerendert, der body-Marker fehlt in der Lücke. Gemessen im e2e (`look-neuling.spec.ts`, Anmerkung `flackern-weg-start-app`). Verworfen: blockierendes Lesen des Schalters im Layout, 400-ms-Nachlauf des Markers (beide ändern die Messfolge nicht). Optionen: (B) Marker bleibt, bis ein Nicht-Look-Abschnitt ihn beendet; (C) Messung im Produktionsbau wiederholen, vor dem Bau von B.
