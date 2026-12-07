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

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const SERVER = dateien("src/server").map((rel) => ({ rel, text: readFileSync(path.join(root, rel), "utf8") }));

describe("Meldungen und Mitteilungen des Servers", () => {
  it("kein „Team-Admin“ in Zeichenketten von src/server", () => {
    const treffer = SERVER.filter((q) => /Team-Admin/.test(ohneKommentare(q.text))).map((q) => q.rel);
    expect(treffer).toEqual([]);
  });

  it("die Rollenänderung heißt „Captain“ (Mitteilung) und die Rechtsprüfung nennt „Captains“", () => {
    const quelle = readFileSync(path.join(root, "src/server/team-admin.ts"), "utf8");
    expect(quelle).toContain("Du bist jetzt Captain");
    expect(quelle).toContain("Du bist kein Captain mehr");
    expect(quelle).toContain("Ein Captain hat dich aus dem Team entfernt");
    expect(readFileSync(path.join(root, "src/server/requests.ts"), "utf8")).toContain("Nur Captains können Spielsuchen erstellen.");
  });
  // T5-Folge (Backlog 430er Reihe, docs/ux/umbau-t5-turnier-texte.md): Meldungen des Turniers sagen "komplett" und "Spieleranmeldung", nicht "Kader" und "vollzählig"
  it("Turnier-Meldungen: kein „Kader“, „vollzählig“ oder „Turnier-Lobby“ in Zeichenketten von tournaments.ts und tournament-venue.ts", () => {
    for (const rel of ["src/server/tournaments.ts", "src/server/tournament-venue.ts"]) {
      const text = ohneKommentare(readFileSync(path.join(root, rel), "utf8"));
      expect(text, rel).not.toMatch(/Kader|[Vv]ollzählig|Turnier-Lobby/);
    }
  });
  it("die neuen Meldungen stehen im Wortlaut der T5-Entscheide", () => {
    const q = readFileSync(path.join(root, "src/server/tournaments.ts"), "utf8");
    for (const t of ["Du bist in diesem Turnier schon angemeldet.", "Das Team ist voll (höchstens 6 Spieler).", "kann das Team komplett melden", "Komplett geht mit", "Spieleranmeldung wieder offen", "Alle Teams sind komplett, der Spielplan steht.", "weil das Team beim Schließen der Anmeldung nicht komplett war."]) expect(q, t).toContain(t);
  });
});
