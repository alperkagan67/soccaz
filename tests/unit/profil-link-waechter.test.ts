import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Erstnutzer C (2026-12-06): jede Liste reicht die Freigabe der Person an personRef (gastSichtbar, profilOffen); kein Aufruf darf sie vergessen.
function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("Link-Wächter: personRef", () => {
  it("jeder personRef-Aufruf in src hat sechs Argumente (mit gastSichtbar und profilOffen)", () => {
    const fehler: string[] = [];
    for (const f of dateien("src")) {
      if (f.endsWith(path.join("lib", "lobby-namen.ts"))) continue;
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/personRef\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
        const args = m[1].split(",").length;
        if (args < 6) fehler.push(`${f}: personRef(${m[1]})`);
      }
    }
    expect(fehler).toEqual([]);
  });
  it("rohe Links auf /spieler/<id> stehen nur dort, wo die Freigabe geprüft wird", () => {
    const erlaubt = ["TopScorers.tsx", "TeamLook.tsx", "LobbyRoster.tsx", "LobbyBoard.tsx", "page.tsx", "UserMenu.tsx", "MeineSpieleLook.tsx", "TurnierDashboard.tsx", "TurnierDashboardLook.tsx"];
    for (const f of dateien("src")) {
      if (!/href=\{`\/spieler\/\$\{(m|p|s)\.(userId|id)\}`\}/.test(readFileSync(f, "utf8"))) continue;
      expect(erlaubt.some((n) => f.endsWith(n)), f).toBe(true);
    }
  });
});
