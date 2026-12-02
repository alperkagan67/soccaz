import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Anwaltspaket 4d: Entwürfe zur Verschlüsselung der Sicherungen und zur Löschregel der zweiten Kopie. Die Entwürfe sind NICHT ausführbar benannt (.entwurf), enthalten keine Geheimnisse,
// keine gefährlichen Löschwege und laufen standardmäßig als Trockenlauf. Das Konzept nennt Versionen und Prüfsummen nicht als eigene Behauptung.
const DIR = "scripts/entwurf";
const dateien = readdirSync(DIR);
const text = (f: string) => readFileSync(`${DIR}/${f}`, "utf8");

describe("Entwürfe unter scripts/entwurf", () => {
  it("jede Datei endet auf .entwurf (nicht ausführbar benannt, von keinem Skript-Wächter erfasst)", () => {
    expect(dateien.length).toBeGreaterThanOrEqual(2);
    for (const f of dateien) expect(f, f).toMatch(/\.sh\.entwurf$/);
  });

  it("keine Schlüssel, Passwörter oder Zugangsdaten; nur Platzhalter", () => {
    for (const f of dateien) {
      const t = text(f);
      expect(t, f).not.toMatch(/AGE-SECRET-KEY-/);
      expect(t, f).not.toMatch(/age1[0-9a-z]{50,}/);
      expect(t, f).not.toMatch(/(PASSWORD|PASSWORT|PASSPHRASE|SECRET|TOKEN)\s*=\s*["']?[^\s"'<$]/i);
      expect(t, f).not.toMatch(/[a-z0-9-]+\.your-storagebox\.de|@[a-z0-9.-]+\.(de|com)\b/i);
    }
    expect(text("backup-verschluesseln.sh.entwurf")).toContain("<EMPFAENGER_SCHLUESSEL>");
    expect(text("kopie-aufraeumen.sh.entwurf")).toContain("<FRIST_TAGE>");
  });

  it("keine gefährlichen Löschwege: kein --delete, kein sync, kein rekursives Löschen, kein Platzhalter-Löschen", () => {
    for (const f of dateien) {
      const code = text(f).split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
      expect(code, f).not.toMatch(/--delete|rclone\s+sync|\brsync\b|find\b[^\n]*-delete/);
      // rm in jeder Schreibweise: nie rekursiv (-r, -R, -fr, -rf, --recursive), nie mit Platzhalter oder mehreren Zielen
      for (const zeile of code.split("\n").filter((l) => /\brm\b/.test(l))) {
        expect(zeile, f).not.toMatch(/\brm\b[^\n;|&]*\s(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)\b/);
        expect(zeile, f).not.toMatch(/\brm\b[^\n;|&]*[*?\[]/);
      }
    }
  });

  it("beide mit bash und pipefail (nicht sh), ein Fehler von find wird nicht verschluckt (find nicht direkt in einer Pipe in while)", () => {
    for (const f of dateien) {
      expect(text(f), f).toMatch(/^set -euo pipefail$/m);
      expect(text(f), f).toMatch(/mit bash, nicht mit sh/);
    }
    const a = text("kopie-aufraeumen.sh.entwurf");
    expect(a).toMatch(/liste="\$\(find /);
    expect(a).not.toMatch(/find [^\n]*\| sort \| while/);
    expect(a).toMatch(/\[ -d "\$KOPIE_DIR" \]/);
  });

  it("Trockenlauf ist der Standard; Aufräumen ist auf das Muster socaz-*.sql.gz.age im Ordner selbst begrenzt und nimmt keine Frist unter 7 Tagen", () => {
    for (const f of dateien) expect(text(f), f).toMatch(/DRY_RUN="\$\{DRY_RUN:-1\}"/);
    const a = text("kopie-aufraeumen.sh.entwurf");
    expect(a).toContain("-maxdepth 1");
    expect(a).toContain("-name 'socaz-*.sql.gz.age'");
    expect(a).toMatch(/-ge 7/);
  });

  it("verschlüsseln: age vorab prüfen (auch im Trockenlauf), Quelle nicht leer und gzip-lesbar, vor dem Verschlüsseln", () => {
    const v = text("backup-verschluesseln.sh.entwurf");
    expect(v).toMatch(/command -v age /);
    expect(v.indexOf("command -v age")).toBeLessThan(v.indexOf("for datei in"));
    expect(v).toMatch(/\[ -s "\$datei" \]/);
    expect(v).toMatch(/gzip -t "\$datei"/);
    const quelleGeprueft = Math.max(v.indexOf('[ -s "$datei" ]'), v.indexOf('gzip -t "$datei"'));
    expect(quelleGeprueft).toBeLessThan(v.indexOf("Trockenlauf: wuerde")); // die Prüfung gilt auch im Trockenlauf
    expect(quelleGeprueft).toBeLessThan(v.indexOf("age -r"));
  });

  it("verschlüsseln: nichts überschreiben, erst Zwischendatei, Klartext wird nicht entfernt", () => {
    const v = text("backup-verschluesseln.sh.entwurf");
    expect(v).toMatch(/\.part/);
    expect(v).toMatch(/\[ -e "\$ziel" \]/);
    expect(v).not.toMatch(/rm\s+(-f\s+)?"\$datei"/);
  });
});

describe("Konzept docs/design/backup-verschluesselung.md", () => {
  const doc = readFileSync("docs/design/backup-verschluesselung.md", "utf8");
  it("Versionen und Daten nur als Angabe laut Release-Seite, vom Betreiber zu prüfen; keine Prüfsumme", () => {
    expect(doc).toMatch(/laut Release-Seite, vom Betreiber zu prüfen/);
    expect(doc).not.toMatch(/\b[0-9a-f]{64}\b/);
    expect(doc).toContain("Nennt der Betreiber");
  });
  it("Rechtsfragen gehen an die Kanzlei (K9), keine Frist als Rechtsaussage; Ist-Stand und Vorschlag getrennt", () => {
    expect(doc).toContain("K9");
    expect(doc).toMatch(/Offener Vorschlag/);
    expect(doc).toMatch(/Ist-Stand lokal/);
    expect(readFileSync("docs/loop/KANZLEI-FRAGEN.md", "utf8")).toMatch(/\| K9 \|/);
  });
  it("nennt die Voraussetzung: der rsync-Aufruf im Runbook kopiert heute Klartext, die zweite Kopie bekommt erst nach dessen Änderung nur verschlüsselte Dateien; Fristbeginn und offene Zwischendateien", () => {
    expect(doc).toMatch(/kopiert aktuell die \*\*Klartext-Dateien\*\*/);
    expect(doc).toMatch(/Prüfpunkte/);
    expect(doc).toMatch(/nur `\*\.sql\.gz\.age` bekommt/);
    expect(doc).toMatch(/Beginn der Frist/);
    expect(doc).toMatch(/\.socaz-\*/);
    expect(doc).toMatch(/^Stand: 2026-12-02 /m);
  });

  it("berührt weder das Backup-Skript noch Compose oder Runbook (Verweis nur lesend)", () => {
    expect(doc).toContain("ändert weder `scripts/backup-loop.sh`");
  });
});
