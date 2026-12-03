import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Statische Textwächter für den Entwurf der Wiederherstellungsprobe (Einseiter 12.4). Die allgemeinen Entwurfs-Regeln prüft backup-entwurf.test.ts mit.
const t = readFileSync("scripts/entwurf/restore-probe.sh.entwurf", "utf8");
const c = t.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

describe("restore-probe-Entwurf", () => {
  it("Trockenlauf als Standard; erst nach allen Prüfungen wird die Probe gestartet", () => {
    expect(t).toMatch(/^DRY_RUN="\$\{DRY_RUN:-1\}"$/m);
    const start = c.indexOf('node scripts/restore-test.mjs "$neueste"');
    expect(start).toBeGreaterThan(0);
    for (const s of ["gzip -t", "dump complete", "MAX_ALTER_STUNDEN", "manifest.json", 'if [ "$DRY_RUN" != "0" ]', "RESTORE_ADMIN_URL ist nicht gesetzt"]) {
      expect(c.indexOf(s), s).toBeGreaterThan(-1);
      expect(c.indexOf(s), s).toBeLessThan(start);
    }
    expect(existsSync("scripts/restore-test.mjs")).toBe(true);
  });
  it("die Datenbank-Adresse kommt nur aus der Umgebung und wird nie ausgegeben oder als Argument übergeben", () => {
    expect(c).not.toMatch(/\$\{?RESTORE_ADMIN_URL(?![:}])/);
    expect(c).not.toMatch(/echo[^\n]*\$\{RESTORE_ADMIN_URL/);
    expect(c).not.toMatch(/postgres(ql)?:\/\//);
  });
  it("ändert an den Sicherungen nichts: kein Löschen, Verschieben, Kopieren oder Schreiben in den Ordner", () => {
    expect(c).not.toMatch(/\b(rm|mv|cp|truncate|tee)\b|>\s*"?\$(ORDNER|neueste|manifest)/);
  });
  it("das Papier nennt den Entwurf und den maßgeblichen Abschnitt", () => {
    const d = readFileSync("docs/design/sicherungs-probe.md", "utf8");
    expect(d).toContain("restore-probe.sh.entwurf");
    expect(d).toContain("Abschnitt 12.4");
  });
});
