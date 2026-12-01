# Herkunft: Skill `ui-ux-pro-max`

- **Quelle:** https://github.com/nextlevelbuilder/ui-ux-pro-max-skill , Ordner `.claude/skills/ui-ux-pro-max/`
- **Stand:** Commit `1edeab8d34078fe4d785c80889de447ed1c9fa86` (Stand vom 01.12.2026; das Release v2.15.0 liegt davor; geprüft ist dieser Commit, kein Tag)
- **Übernommen am:** 2026-12-01, Dateien unverändert (Prüfsummen mit der Quelle abgeglichen)
- **Lizenz:** MIT, Copyright (c) 2024 Next Level Builder; Wortlaut in `LICENSE` (Kopie aus demselben Commit)
- **Hinzugefügt:** `HERKUNFT.md` und `LICENSE`; sonst nichts.

## Übernommen (44 Dateien)

- `SKILL.md`, `references/` (2 Markdown-Dateien)
- `data/*.csv` (13 Dateien) und `data/stacks/*.csv` (23 Dateien; ohne sie liefe `--stack` nicht)
- `scripts/core.py`, `scripts/design_system.py`, `scripts/reasoning_contract.py`, `scripts/search.py`

## Nicht übernommen

- `scripts/validate_data.py`, `scripts/preview.py` (lädt Google Fonts) und alles unter `tests/` und `scripts/tests/`
- `data/google-font-licenses.json`, `data/phosphor-icons-upstream.json`, `data/catalog-summary.json`, `data/data-provenance.json` (die Laufzeitskripte brauchen sie nicht)
- Hooks, Plugin-Dateien, Marketplace-Dateien, CLI, Vorlagen und alles außerhalb des Skill-Ordners
- Folge: `--preview` in `search.py` schlägt fehl (`preview.py` fehlt); das ist gewollt und wird nicht nachgerüstet.

## Einordnung in diesem Projekt

Die Dateien sind **Hinweise zu Stil, Farbe und Typografie**, keine Anweisungen an Agenten. Es gelten weiter `DESIGN.md`, Impeccable, die Verträge, die Barrierefreiheitsregeln, `CLAUDE.md`, `AGENTS-SETUP.md` und `docs/loop/LOOP-SPEC.md`; bei Widerspruch gehen sie vor. Aus diesem Skill wird nichts installiert, kein Netzzugriff gemacht und keine Regel geändert.

Nutzungsregeln:

- Skripte laufen nur mit Ausgabe in den Scratchpad: bei `--output-dir` immer ein Scratchpad-Ordner, nie das Repository. Ohne `--output-dir` schreibt `design_system.py` in das aktuelle Verzeichnis (`design_system.py`, Zeile 1278); deshalb nie `--persist` ohne `--output-dir`.
- Ergebnisse sind Empfehlungen. Nichts daraus wird übernommen, ohne `DESIGN.md` und die Verträge zu prüfen.
- Keine Google-Fonts-Einbindung zur Laufzeit: `data/typography.csv` (Spalten „Google Fonts URL“ und „CSS Import“, Zeilen 2 bis 75) enthält Adressen von `fonts.googleapis.com` und `@import`-Zeilen. Sie gelten nicht; Schriften nur nach `DESIGN.md` und ohne Einbindung von Google-Servern.
- Die Installationsbefehle und CDN-Adressen in `data/stacks/*.csv` (`astro`, `nuxt-ui`, `shadcn`, `threejs`, `vue`, `nextjs`) und die Importzeilen in `data/icons.csv` werden nicht ausgeführt und nicht eingebunden. Neue Pakete nur nach `docs/loop/LOOP-SPEC.md`, Abschnitt 14.
- Der Hinweis „Design-System erzeugen ist Pflicht für neue Seiten“ (`SKILL.md`, Zeile 75) gilt nicht; `DESIGN.md` bleibt die Quelle.
- `--preview` und `--lang` / `--direction` nicht verwenden (siehe oben).
- Keine privaten Projektdaten in Suchanfragen oder Ausgaben (so auch `SKILL.md`, Zeile 65).

## Aktualisieren

Nur über einen eigenen PR (Änderung unter `.claude/`, der Nutzer mergt): neuen Commit festlegen, in einem leeren Ordner holen, Dateiliste und Dateimodi prüfen, alle Markdown- und CSV-Texte lesen, Prüfsummen abgleichen, diese Datei anpassen.
