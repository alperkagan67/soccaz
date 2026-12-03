import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Tippflächen mindestens 44 px: .btn und .field bringen die Höhe aus globals.css mit; eine Klasse wie !min-h-9 (36 px) hebelt sie ohne den neuen Look aus.
// Die Liste unten sind die noch offenen Stellen (Admin bzw. gerade in anderen Zweigen bearbeitet). Sie darf nur kürzer werden.
const OFFEN = [
  "src/app/admin/",
  "src/app/matchmaking/page.tsx",
  "src/app/mitspieler/PostForm.tsx",
  "src/app/teams/[slug]/TeamManage.tsx",
  "src/components/ImageUpload.tsx",
  "src/components/InstallHint.tsx",
  "src/components/Pager.tsx",
];
const dateien = (ordner: string): string[] =>
  readdirSync(ordner, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(join(ordner, e.name)) : e.name.endsWith(".tsx") ? [join(ordner, e.name).replaceAll("\\", "/")] : []));

describe("Mindesthöhe von Knöpfen und Feldern", () => {
  it("globals.css gibt .btn und .field 44 px", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const klasse of [".btn {", ".field {"]) expect(css.slice(css.indexOf(klasse), css.indexOf("}", css.indexOf(klasse))), klasse).toContain("min-height: 44px");
  });
  it("keine neue Stelle verkleinert einen Knopf oder ein Feld unter 44 px", () => {
    const funde = [...dateien("src/app"), ...dateien("src/components")].filter((d) =>
      readFileSync(d, "utf8").split("\n").some((z) => /\b(btn|field)\b/.test(z) && /(^|[\s"'`!])min-h-(6|7|8|9|10)\b/.test(z)),
    );
    expect(funde.filter((d) => !OFFEN.some((o) => d.startsWith(o)))).toEqual([]);
  });
});
