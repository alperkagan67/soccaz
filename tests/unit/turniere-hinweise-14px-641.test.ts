import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 641 (Teil): Die Turnierseite hat keine Schrift unter 14 px (text-sm statt text-xs).
// Ganze Seite: keine 12-px-Schrift (text-xs) mehr in der Turnierseite und im Link-Block; Legende, Teamzeilen, Spielplan eingeschlossen.
const seite = readFileSync("src/app/turniere/[id]/page.tsx", "utf8");
const kopie = readFileSync("src/app/turniere/[id]/CopyLink.tsx", "utf8");
const WURZEL = "src/app/turniere/[id]";
const dateien = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(dir, e.name)] : []));
/** Zeilennummern (Beginn) aller <ActionButton ...>-Aufrufe ohne className; der Aufruf wird als Block bis zum schließenden „/>“ gelesen. */
const aufrufeOhneClassName = (quelle: string): number[] =>
  [...quelle.matchAll(/<ActionButton\b[\s\S]*?\/>/g)].filter((m) => !/\bclassName=/.test(m[0])).map((m) => quelle.slice(0, m.index).split("\n").length);
const zeileMit = (quelle: string, muster: string): string => quelle.split("\n").find((z) => z.includes(muster)) ?? "";
const klein = (z: string): boolean => /\btext-xs\b/.test(z);

describe("Hinweise der Turnierseite sind 14 px", () => {
  const faelle: [string, string, string][] = [
    ["Link-Hinweis „Nur wer diesen Link hat“", kopie, "Nur wer diesen Link hat"],
    ["Spielplan-Hinweis", seite, "Zwei Plätze, Beginn"],
    ["Gratis-Hinweis", seite, "ZP.tournamentFreeNote"],
    ["Tiebreak-Regel", seite, 'data-testid="tiebreak-regel"'],
    ["Hinweis nach Absage der Halle", seite, "ZP.hallDeclinedCancelNote"],
    ["Hinweis zum Ersetzen von Teams", seite, "Du kannst Teams entfernen und durch neue ersetzen"],
  ];
  for (const [name, quelle, muster] of faelle) {
    it(name, () => {
      const z = quelle === seite && muster === "Zwei Plätze, Beginn" ? (quelle.split("\n")[quelle.split("\n").findIndex((l) => l.includes(muster)) - 1] ?? "") : zeileMit(quelle, muster);
      expect(z, "Zeile gefunden").not.toBe("");
      expect(klein(z), `${name}: text-xs`).toBe(false);
      expect(z, name).toContain("text-sm");
    });
  }
  it("keine Datei unter src/app/turniere/[id]/ (Seite, Kindkomponenten, Druckansicht) hat text-xs oder eine feste Schrift unter 14 px", () => {
    const feste = /text-\[(?:[0-9]|1[0-3])px\]/;
    const treffer = dateien(WURZEL).flatMap((d) =>
      readFileSync(d, "utf8").split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => klein(z) || feste.test(z)).map(([n]) => `${path.relative(WURZEL, d)}:${n}`),
    );
    expect(treffer).toEqual([]);
  });
  it("jeder ActionButton in einer Datei unter src/app/turniere/[id]/ (auch mehrzeilig) hat eine eigene className (der Standard des Bausteins ist text-xs, 12 px)", () => {
    const ohne = dateien(WURZEL).flatMap((d) => aufrufeOhneClassName(readFileSync(d, "utf8")).map((n) => `${path.relative(WURZEL, d)}:${n}`));
    expect(ohne).toEqual([]);
  });
  it("Gegenprobe: ein ActionButton ohne className wird erkannt, einzeilig wie mehrzeilig; mit className nicht", () => {
    expect(aufrufeOhneClassName('<ActionButton action={a} label="x" />')).toEqual([1]);
    expect(aufrufeOhneClassName('a\n<ActionButton\n  key={1}\n  action={a}\n  label="x"\n/>')).toEqual([2]);
    expect(aufrufeOhneClassName('<ActionButton\n  action={a}\n  className="btn btn-ghost text-sm"\n/>')).toEqual([]);
    expect(aufrufeOhneClassName('<ActionButton action={a} label="x" className="btn" /> <ActionButton action={b} />')).toEqual([1]);
  });
  it("Gegenprobe: text-xs wird erkannt", () => {
    expect(klein('<p className="text-xs text-muted">')).toBe(true);
    expect(klein('<p className="text-sm text-muted">')).toBe(false);
  });
});

describe("Look: Runden-Nav über dem Turnierbaum (Fund F1)", () => {
  const css = readFileSync("src/components/look/look.css", "utf8");
  const regel = css.split("\n").find((z) => z.startsWith(".look .lk-runden-nav .lk-pille")) ?? "";
  it("die Regel für die Runden-Pillen setzt eine Schrift von mindestens 0.875rem (14 px)", () => {
    expect(regel, "Regel gefunden").not.toBe("");
    const m = /font-size:\s*([\d.]+)rem/.exec(regel);
    expect(m, "font-size in rem gesetzt").not.toBeNull();
    expect(Number(m?.[1])).toBeGreaterThanOrEqual(0.875);
  });
  it("Gegenprobe: eine Regel ohne eigene Schrift wird erkannt", () => {
    expect(/font-size:\s*([\d.]+)rem/.exec(".look .lk-runden-nav .lk-pille { min-height: 2.75rem; }")).toBeNull();
  });
});
