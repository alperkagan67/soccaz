import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Begriffsverzeichnis, Abschnitt 7 (Entscheid des Orchestrators): Meldungen und Mitteilungen des Servers sagen "Captain", nicht "Team-Admin".
// Quelltext-Wächter über src/server (Kommentare zählen nicht; der Rollenname `admin` im Code bleibt). Rechtstexte stehen nicht in src/server.
const root = path.resolve(import.meta.dirname, "../..");

function dateien(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(path.join(root, rel)).isDirectory()) return dateien(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}

const ohneKommentare = (quelle: string): string =>
  quelle
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((zeile) => zeile.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");

describe("Meldungen und Mitteilungen des Servers", () => {
  it("kein „Team-Admin“ in Zeichenketten von src/server", () => {
    const treffer = dateien("src/server").filter((rel) => /Team-Admin/.test(ohneKommentare(readFileSync(path.join(root, rel), "utf8"))));
    expect(treffer).toEqual([]);
  });

  it("die Rollenänderung heißt „Captain“ (Mitteilung) und die Rechtsprüfung nennt „Captains“", () => {
    const quelle = readFileSync(path.join(root, "src/server/team-admin.ts"), "utf8");
    expect(quelle).toContain("Du bist jetzt Captain");
    expect(quelle).toContain("Du bist kein Captain mehr");
    expect(quelle).toContain("Ein Captain hat dich aus dem Team entfernt");
    expect(readFileSync(path.join(root, "src/server/requests.ts"), "utf8")).toContain("Nur Captains können Spielsuchen erstellen.");
  });
});
