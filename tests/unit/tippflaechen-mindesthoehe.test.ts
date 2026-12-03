import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Tippflächen mindestens 44 px: .btn und .field bringen die Höhe aus globals.css mit; eine Klasse wie !min-h-9 (36 px) hebelt sie ohne den neuen Look aus.
// Gezählt wird jede Mindesthöhe unter 11 (44 px), auch min-h-0, min-h-px und eckige Klammern: mit „!“ überall (auch in Parametern wie knopfKlasse),
// ohne „!“ in Zeilen mit btn oder field.
const KLASSE = /(?<![A-Za-z0-9-])(!?)min-h-(\[[^\]]*\]|px|\d+(?:\.\d+)?)(!?)(?![A-Za-z0-9.\[-])/g;
function zuKlein(wert: string): boolean {
  if (wert === "px") return true;
  if (!wert.startsWith("[")) return Number(wert) < 11;
  const m = /^\[(\d*\.?\d+)(px|rem|em)?\]$/.exec(wert);
  return !m || Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1) < 44; // nicht lesbare Werte (calc, var) gelten als zu klein
}
const treffer = (text: string): number =>
  text.split("\n").reduce((summe, zeile) => summe + [...zeile.matchAll(KLASSE)].filter((m) => zuKlein(m[2]) && (m[1] === "!" || m[3] === "!" || /\b(btn|field)\b/.test(zeile))).length, 0);

// Noch offene Stellen mit genauer Anzahl (Admin bzw. gerade in anderen Zweigen bearbeitet). Zahlen dürfen nur sinken; wer eine Datei bereinigt, senkt oder streicht hier den Eintrag.
const OFFEN: Record<string, number> = {
  "src/app/admin/beweis/page.tsx": 2,
  "src/app/admin/finanzen/page.tsx": 2,
  "src/app/admin/finanzen/rechnungen/page.tsx": 1,
  "src/app/admin/ligen/page.tsx": 1,
  "src/app/admin/moderation/ModerationButtons.tsx": 3,
  "src/app/admin/nutzer/UserActions.tsx": 2,
  "src/app/admin/profitag/page.tsx": 2,
  "src/app/admin/spiele/page.tsx": 3,
  "src/app/admin/teams/TeamActions.tsx": 3,
  "src/app/admin/zahlungsstreit/page.tsx": 2,
  "src/app/matchmaking/page.tsx": 3,
  "src/app/mitspieler/PostForm.tsx": 2,
  "src/app/teams/[slug]/TeamManage.tsx": 1,
  "src/components/ImageUpload.tsx": 1,
  "src/components/InstallHint.tsx": 1,
  "src/components/Pager.tsx": 2,
};
const dateien = (ordner: string): string[] =>
  readdirSync(ordner, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(join(ordner, e.name)) : /\.tsx?$/.test(e.name) ? [join(ordner, e.name).replaceAll("\\", "/")] : []));

describe("Mindesthöhe von Knöpfen und Feldern", () => {
  it("globals.css gibt .btn und .field 44 px", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const klasse of [".btn {", ".field {"]) expect(css.slice(css.indexOf(klasse), css.indexOf("}", css.indexOf(klasse))), klasse).toContain("min-height: 44px");
  });
  it("der Wächter erkennt jede Schreibweise unter 44 px und lässt 44 px und mehr durch", () => {
    for (const k of ["!min-h-9", "!min-h-5", "!min-h-0", "!min-h-10.5", "!min-h-px", "!min-h-[36px]", "!min-h-[2rem]", "min-h-9!", "sm:!min-h-8", "!min-h-[var(--x)]"]) expect(treffer(`<a className="btn ${k}">`), k).toBe(1);
    expect(treffer('<Pager knopfKlasse="!min-h-9" />'), "mit „!“ auch ohne btn in der Zeile").toBe(1);
    expect(treffer('<input className="field min-h-8">')).toBe(1);
    for (const k of ["!min-h-11", "!min-h-12", "min-h-[44px]", "min-h-[2.75rem]", "!min-h-[3rem]", "!min-h-screen"]) expect(treffer(`<a className="btn ${k}">`), k).toBe(0);
    expect(treffer('<div className="min-h-0 flex-1">'), "ohne „!“ und ohne btn/field: Layout, keine Tippfläche").toBe(0);
  });
  it("keine neue Verkleinerung; je offener Datei genau die festgeschriebene Zahl", () => {
    const funde = Object.fromEntries([...dateien("src/app"), ...dateien("src/components")].map((d) => [d, treffer(readFileSync(d, "utf8"))] as const).filter(([, n]) => n > 0));
    expect(funde).toEqual(OFFEN);
  });
});
