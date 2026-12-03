import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Statische Textwächter für Sicherungs-Probe, Anmeldung/E-Mail und Lasttest (kein Lauf gegen eine Umgebung).
const lies = (f: string) => readFileSync(f, "utf8");
const PAPIERE = ["sicherungs-probe.md", "anmeldung-und-email.md", "lasttest-plan.md"];

describe("Betriebspapiere", () => {
  it.each(PAPIERE)("%s: Verweise auf Dateien existieren; keine Termine und keine fremden Adressen", (name) => {
    const d = lies(`docs/design/${name}`);
    for (const [, ziel] of d.matchAll(/\]\(([^)#]+\.md)\)/g)) expect(existsSync(`docs/design/${ziel}`), `${name} -> ${ziel}`).toBe(true);
    expect(d).not.toMatch(/https?:\/\/|\b\d{1,2}\.\d{1,2}\.20\d\d\b/);
  });
  it("die Sicherungs-Probe verweist auf den maßgeblichen Abschnitt 12.4 des Einseiters (den es gibt) statt ihn zu wiederholen", () => {
    expect(lies("docs/design/sicherungs-probe.md")).toContain("Abschnitt 12.4");
    expect(lies("docs/design/go-live-runbook.md")).toContain("### 12.4 Wiederherstellungsprobe");
  });
  it("die genannten Skripte gibt es", () => {
    for (const f of ["scripts/restore-test.sh", "scripts/restore-test.mjs", "scripts/entwurf/lasttest.sh.entwurf", "src/server/providers/email.ts"]) expect(existsSync(f), f).toBe(true);
    expect(lies("src/server/providers/email.ts")).toContain("RESEND_API_KEY"); // das Papier beschreibt diesen Stand
  });
});

describe("lasttest-Entwurf", () => {
  const t = lies("scripts/entwurf/lasttest.sh.entwurf");
  const c = t.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  it("Trockenlauf als Standard und vor jedem Netzzugriff; Obergrenzen 20 gleichzeitig und 500 Abrufe", () => {
    expect(t).toMatch(/^DRY_RUN="\$\{DRY_RUN:-1\}"$/m);
    expect(c.indexOf('if [ "$DRY_RUN" != "0" ]')).toBeLessThan(c.indexOf("| xargs"));
    expect(c).toContain('"$PARALLEL" -le 20');
    expect(c).toContain('"$ANZAHL" -le 500');
  });
  it("nur GET, keine Zugangsdaten im Skript, Inhalte werden verworfen; fremde Ziele nur verschlüsselt und bestätigt", () => {
    expect(c).not.toMatch(/--request|\s-X\s|--data|\s-d\s|--user\b|\s-u\s|Authorization|--cookie/);
    expect(c).toContain("--output /dev/null");
    expect(c).toContain("*@*");
    expect(c).toContain('[ "$FREMD_BESTAETIGT" = "ja" ]');
  });
  it("die Obergrenzen sind nicht über Muster umgehbar: curl löst keine auf, PFAD und ZIEL lehnen [ ] { } ab; kein netrc", () => {
    expect(c).toContain("curl --globoff ");
    for (const v of ["PFAD", "ZIEL"]) expect(c, v).toContain(`case "$${v}" in *\\[*|*\\]*|*\\{*|*\\}*) abbruch`);
    expect(c.indexOf('case "$PFAD" in *\\[*')).toBeLessThan(c.indexOf("| xargs"));
    expect(c.indexOf('case "$ZIEL" in *\\[*')).toBeLessThan(c.indexOf("| xargs"));
    expect(c).not.toContain("netrc");
    expect(lies("docs/design/lasttest-plan.md")).not.toContain("netrc");
  });
  it("gelöscht wird nur die eigene Zwischendatei", () => {
    expect(c.match(/\brm\b[^\n']*/g)).toEqual(['rm -f "$ergebnis"']);
  });
});
