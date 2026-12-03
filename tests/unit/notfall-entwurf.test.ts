import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Statische Textwächter für Rückweg-Entwurf und Notfallblatt (kein Lauf gegen eine Umgebung).
const t = readFileSync("scripts/entwurf/rueckweg.sh.entwurf", "utf8");
const code = t.split("\n").filter((l) => !/^\s*#/.test(l));
const j = code.join("\n");

describe("rueckweg-Entwurf", () => {
  it("Trockenlauf als Standard; alles Ändernde läuft über tu()", () => {
    expect(t).toMatch(/^DRY_RUN="\$\{DRY_RUN:-1\}"$/m);
    const aendernd = code.filter((l) => /\$COMPOSE\s+(up|stop|ps)\b|git switch|docker image tag/.test(l) && !/^\s*echo/.test(l));
    expect(aendernd.length).toBeGreaterThanOrEqual(8);
    for (const l of aendernd) expect(l, l).toMatch(/^\s*tu /);
  });
  it("bricht vor jeder Änderung ab: kein gemerkter Stand, keine Commit-Kennung, lokale Änderungen, neue Datenbank-Änderungen", () => {
    const erster = j.indexOf("tu git switch");
    for (const s of ["kein gemerkter Stand", "keine Commit-Kennung", "lokale Aenderungen", 'git diff --name-only "$stand" HEAD -- drizzle', "exit 3"]) {
      expect(j.indexOf(s), s).toBeGreaterThan(0);
      expect(j.indexOf(s), s).toBeLessThan(erster);
    }
  });
  it("der Trockenlauf sagt, was er NICHT prüft, und nennt die Sicherung vorher (auch im Blatt)", () => {
    expect(j).toContain("TROCKENLAUF: gemerkter Stand, lokale Aenderungen und neue Datenbank-Aenderungen werden hier NICHT geprueft");
    expect(j).toContain("backup-loop.sh once");
    const d = readFileSync("docs/design/notfallblatt.md", "utf8");
    expect(d).toContain("Der Trockenlauf prüft die Abbruchbedingungen nicht");
    expect(d).toContain("backup-loop.sh once");
  });
  it("nichts Zerstörendes: kein reset, clean, down, Volume- oder Datei-Löschen, kein Zurückspielen", () => {
    expect(j).not.toMatch(/\brm\b|git\s+(reset|clean|push|checkout)|\bdown\b|volume\s+rm|system\s+prune|\bpsql\b|pg_restore|--force(?!-recreate)/);
  });
});

describe("Notfallblatt", () => {
  const d = readFileSync("docs/design/notfallblatt.md", "utf8");
  it("verweist auf die maßgeblichen Papiere (alle vorhanden) und nennt keine Termine oder Adressen", () => {
    for (const f of ["notaus.md", "notaus-wiederherstellen.md", "go-live-runbook.md"]) {
      expect(d).toContain(`](${f})`);
      expect(existsSync(`docs/design/${f}`), f).toBe(true);
    }
    expect(d).not.toMatch(/https?:\/\/|\b\d{1,2}\.\d{1,2}\.20\d\d\b/);
  });
});
