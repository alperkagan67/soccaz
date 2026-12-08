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

// Noch offene Stellen mit genauer Anzahl (gerade in anderen Zweigen oder Bereichen bearbeitet). Zahlen dürfen nur sinken; wer eine Datei bereinigt, senkt oder streicht hier den Eintrag.
const OFFEN: Record<string, number> = {
  "src/app/mitspieler/PostForm.tsx": 2,
  "src/app/teams/[slug]/TeamManage.tsx": 1,
  "src/components/ImageUpload.tsx": 1,
  "src/components/Pager.tsx": 1, // Vorgabe knopfKlasse seit dem Look-Bündel
};
const dateien = (ordner: string): string[] =>
  readdirSync(ordner, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(join(ordner, e.name)) : /\.tsx?$/.test(e.name) ? [join(ordner, e.name).replaceAll("\\", "/")] : []));

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const OBERFLAECHE = [...dateien("src/app"), ...dateien("src/components")].map((d) => [d, readFileSync(d, "utf8")] as const);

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
    const funde = Object.fromEntries(OBERFLAECHE.map(([d, text]) => [d, treffer(text)] as const).filter(([, n]) => n > 0));
    expect(funde).toEqual(OFFEN);
  });
});

// Backlog 730: eigenständige Text-Links (Spieler, Torjäger, Rangliste, Gast-Anmeldung) brauchen 44 px; Links in einem Fließtext-Satz sind ausgenommen (WCAG 2.5.8).
describe("Tippflächen eigenständiger Links (Backlog 730)", () => {
  const stellen: [datei: string, ziel: string, anzahl: number][] = [
    ["src/app/teams/[slug]/page.tsx", "href={`/spieler/${m.userId}`} className=", 1],
    ["src/app/teams/[slug]/page.tsx", "href={`/anmelden?next=", 2],
    ["src/app/teams/[slug]/TopScorers.tsx", "href={`/spieler/${s.id}`}", 1],
    ["src/app/suche/[id]/page.tsx", "href={`/spieler/${m.userId}`}", 1],
    ["src/app/rangliste/page.tsx", "href={`/teams/${t.slug}`}", 2],
  ];
  it.each(stellen)("%s: %s", (datei, ziel, anzahl) => {
    const tags = readFileSync(datei, "utf8").split("<Link ").slice(1).filter((t) => t.startsWith(ziel)).map((t) => /className="([^"]*)"/.exec(t)?.[1] ?? "");
    expect(tags).toHaveLength(anzahl);
    for (const klassen of tags) expect(klassen.split(" ")).toEqual(expect.arrayContaining(["inline-flex", "min-h-11", "items-center"]));
  });
});

// Backlog 751: Sponsor-Name, Liga-Chip und Team-Überschrift der Spielsuche; die „lk-textlink“-Links bringen die 44 px aus look.css mit.
describe("Tippflächen eigenständiger Links (Backlog 751)", () => {
  const klein = (quelle: string, ziel: string) => quelle.split(/<(?:Link|a) /).slice(1).filter((t) => t.startsWith(ziel)).map((t) => /className="([^"]*)"/.exec(t)?.[1] ?? "");
  const gross = (klassen: string) => ["inline-flex", "min-h-11", "items-center"].every((k) => klassen.split(" ").includes(k));
  it.each([
    ["src/app/teams/[slug]/page.tsx", "href={`/api/sponsor/${j.id}`}"],
    ["src/app/teams/[slug]/page.tsx", "href={`/ligen/${l.id}`}"],
    ["src/app/suche/[id]/page.tsx", "href={`/teams/${request.teamSlug}`}"],
  ])("%s: %s", (datei, ziel) => {
    const quelle = readFileSync(datei, "utf8");
    const tags = klein(quelle, ziel);
    expect(tags).toHaveLength(1);
    expect(gross(tags[0])).toBe(true);
    // Gegenprobe: ohne die Mindesthöhe schlägt die Prüfung an
    expect(gross(klein(quelle.replaceAll("min-h-11 ", ""), ziel)[0])).toBe(false);
  });
  it("lk-textlink und lk-textlink-still sind 44 px hoch", () => {
    const css = readFileSync("src/components/look/look.css", "utf8");
    expect(css).toMatch(/^\.lk-textlink \{ display: inline-flex; min-height: 2\.75rem;/m);
    expect(css).toMatch(/\.look \.lk-textlink-still \{ min-height: 2\.75rem;/);
  });
});
