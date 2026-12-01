import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// 012 M6b (1c-ii-b): Der Guthaben-Weg der Lobby ist aus dem Code entfernt. Geprüft werden Bezeichner im Syntaxbaum (Kommentare zählen nicht).
const WEG = ["payShare", "reserveShare", "settlePendingRefunds", "refundOnCancel", "settleMatch", "settleDueMatches", "hasPaidSeat", "cancelUncoveredPrivateGames"];

const dateien = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

function bezeichner(datei: string): Set<string> {
  const namen = new Set<string>();
  const lauf = (n: ts.Node) => {
    if (ts.isIdentifier(n)) namen.add(n.text);
    ts.forEachChild(n, lauf);
  };
  lauf(ts.createSourceFile(datei, readFileSync(datei, "utf8"), ts.ScriptTarget.Latest, true, datei.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return namen;
}

describe("kein Guthaben-Weg mehr in src", () => {
  it("die entfernten Funktionen kommen nirgends mehr vor", () => {
    const funde = dateien("src").flatMap((f) => WEG.filter((w) => bezeichner(f).has(w)).map((w) => `${f}: ${w}`));
    expect(funde).toEqual([]);
  });
  it("der entfernte Job wird auch aus dem Zeitplan der Datenbank genommen (sonst legt pg-boss weiter Aufträge ohne Bearbeiter an)", () => {
    expect(readFileSync("src/server/scheduler.ts", "utf8")).toMatch(/unschedule\(/);
    expect(readFileSync("src/server/jobs.ts", "utf8")).toMatch(/ENTFERNTE_JOBS[^\n]*"settle-matches"/);
  });
});
