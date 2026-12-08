import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIX_DEADLINE_HOURS } from "@/lib/deadlines";
import { HILFE_DE, HILFE_EN } from "@/lib/hilfe-texte";

// Abgleich 07.12.: die Hilfe nannte noch 24 Stunden Abmeldefrist; die Sperre gilt seit 06.12. ab FIX_DEADLINE_HOURS (48).
const alles = (t: unknown) => JSON.stringify(t);
const dateien = (ordner: string): string[] =>
  readdirSync(ordner).flatMap((n) => {
    const p = `${ordner}/${n}`;
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
// Ein Satz, der Abmelden/Absagen UND 24 Stunden nennt (Punkt und Anführungszeichen beenden den Satz)
const FALSCH = [
  /(abmeld|abgemeldet|withdraw|sign out of the game)[^."'`]{0,80}\b24 ?(h\b|Stunden|hours)/i,
  /\b24 ?(h\b|Stunden|hours)[^."'`]{0,80}(abmeld|abgemeldet|withdraw)/i,
];
// Die App-AGB sind Rechtstext und werden erst nach Entscheid geändert (offen beim Orchestrator); bis dahin ausgenommen
const AUSNAHMEN = ["src/app/agb/page.tsx"];

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const SRC = dateien("src").map((f) => [f, readFileSync(f, "utf8")] as const);

describe("Abmeldefrist in den Texten", () => {
  it("die Hilfe nennt die Frist aus dem Code, in beiden Sprachen", () => {
    expect(FIX_DEADLINE_HOURS).toBe(48);
    expect(alles(HILFE_DE)).toContain(`Bis ${FIX_DEADLINE_HOURS} Stunden vor Anstoß abmelden`);
    expect(alles(HILFE_EN)).toContain(`up to ${FIX_DEADLINE_HOURS} hours before kick-off`);
  });
  it("die Hilfe schreibt keine eigene Zahl: beide Sätze nutzen die Konstante", () => {
    const quelle = readFileSync("src/lib/hilfe-texte.ts", "utf8");
    expect(quelle.match(/\$\{FIX_DEADLINE_HOURS\}/g)).toHaveLength(2);
  });
  it("nirgends in src steht 24 Stunden im Zusammenhang mit der Abmeldung (außer den App-AGB, siehe Ausnahme)", () => {
    const funde = SRC.filter(([f]) => !AUSNAHMEN.includes(f))
      .flatMap(([f, text]) => text.split("\n").flatMap((z, i) => (FALSCH.some((re) => re.test(z)) && !/^\s*(\/\/|\*|\/\*)/.test(z) ? [`${f}:${i + 1}`] : [])));
    expect(funde).toEqual([]);
  });
  it("Gegenprobe: der Wächter erkennt die alten Sätze", () => {
    for (const alt of ["Bis 24 Stunden vor Anstoß abmelden: Es wird nichts berechnet.", "Withdraw from the game up to 24 hours before kick-off: nothing is charged."]) {
      expect(FALSCH.some((re) => re.test(alt)), alt).toBe(true);
    }
  });
});
