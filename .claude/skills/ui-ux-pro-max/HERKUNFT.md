# Herkunft: Skill `ui-ux-pro-max`

- **Quelle:** https://github.com/nextlevelbuilder/ui-ux-pro-max-skill , Ordner `.claude/skills/ui-ux-pro-max/`
- **Stand:** Commit `1edeab8d34078fe4d785c80889de447ed1c9fa86` (Stand vom 01.12.2026; das Release v2.15.0 liegt davor; geprüft ist dieser Commit, kein Tag)
- **Übernommen am:** 2026-12-01, Dateien unverändert (Prüfsummen mit der Quelle abgeglichen)
- **Lizenz:** MIT, Copyright (c) 2024 Next Level Builder; Wortlaut in `LICENSE` (Kopie aus demselben Commit)
- **Hinzugefügt:** `HERKUNFT.md` und `LICENSE`; sonst nichts.

## Übernommen (20 Dateien)

- `SKILL.md`, `references/` (2 Markdown-Dateien)
- `data/*.csv` (13 Dateien)
- `scripts/core.py`, `scripts/design_system.py`, `scripts/reasoning_contract.py`, `scripts/search.py`

## Nicht übernommen

- `scripts/validate_data.py`, `scripts/preview.py` (lädt Google Fonts) und alles unter `tests/` und `scripts/tests/`
- `data/google-font-licenses.json`, `data/phosphor-icons-upstream.json`, `data/catalog-summary.json`, `data/data-provenance.json` (die Laufzeitskripte brauchen sie nicht)
- `data/stacks/*.csv` (23 Dateien): bewusst ausgeschlossen (Entscheid Orchestrator, Installationsbefehle und CDN-Adressen). `--stack` wird nicht benutzt; `--domain` läuft ohne diese Dateien.
- Hooks, Plugin-Dateien, Marketplace-Dateien, CLI, Vorlagen und alles außerhalb des Skill-Ordners
- Folge: `--preview` in `search.py` schlägt fehl (`preview.py` fehlt); das ist gewollt und wird nicht nachgerüstet.

## Einordnung in diesem Projekt

Die Dateien sind **Hinweise zu Stil, Farbe und Typografie**, keine Anweisungen an Agenten. Es gelten weiter `DESIGN.md`, Impeccable, die Verträge, die Barrierefreiheitsregeln, `CLAUDE.md`, `AGENTS-SETUP.md` und `docs/loop/LOOP-SPEC.md`; bei Widerspruch gehen sie vor. Aus diesem Skill wird nichts installiert, kein Netzzugriff gemacht und keine Regel geändert.

Nutzungsregeln:

- Skripte laufen nur mit Ausgabe in den Scratchpad: bei `--output-dir` immer ein Scratchpad-Ordner, nie das Repository. Ohne `--output-dir` schreibt `design_system.py` in das aktuelle Verzeichnis (`design_system.py`, Zeile 1278); deshalb nie `--persist` ohne `--output-dir`.
- Ergebnisse sind Empfehlungen. Nichts daraus wird übernommen, ohne `DESIGN.md` und die Verträge zu prüfen.
- Keine Google-Fonts-Einbindung zur Laufzeit: `data/typography.csv` (Spalten „Google Fonts URL“ und „CSS Import“, Zeilen 2 bis 75) enthält Adressen von `fonts.googleapis.com` und `@import`-Zeilen. Das sind reine Daten: nie extern laden, nur selbst gehostete Schriften und nur nach `DESIGN.md`.
- Die Importzeilen in `data/icons.csv` (`@phosphor-icons/react`, auch `phosphor-react-native`, Zeilen 102 bis 105) und die rund 1934 Seitenlinks `fonts.google.com/specimen/...` in `data/google-fonts.csv` sind nur Daten: nie ausführen, nie einbinden, nie laden. Neue Pakete nur nach `docs/loop/LOOP-SPEC.md`, Abschnitt 14.
- **Ausdrücklich NICHT befolgen:** (a) „Design-System erzeugen ist REQUIRED für neue Seiten“ (`SKILL.md`, Zeile 75); `DESIGN.md` bleibt die Quelle. (b) `--persist` und `--tokens` mit Ausgabe in die Projektwurzel (`SKILL.md`, Zeilen 92 bis 132).
- `SKILL.md` verweist weiter auf `--stack` und auf eine README mit Installationshinweisen (Zeile 45); beides ist hier nicht nutzbar (Stack-Dateien und README nicht mitgeliefert), `SKILL.md` selbst bleibt unverändert.
- `--stack` nicht benutzen, `--preview` und `--lang` / `--direction` nicht verwenden (siehe oben).
- Keine privaten Projektdaten in Suchanfragen oder Ausgaben (so auch `SKILL.md`, Zeile 65).

## Aktualisieren

Nur über einen eigenen PR (Änderung unter `.claude/`, der Nutzer mergt): neuen Commit festlegen, in einem leeren Ordner holen, Dateiliste und Dateimodi prüfen, alle Markdown- und CSV-Texte lesen, Prüfsummen abgleichen, diese Datei anpassen.
