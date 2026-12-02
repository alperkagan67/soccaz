import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Begriffsverzeichnis, Abschnitt 7 (Entscheide des Orchestrators): In der Oberfläche heißt es überall "Captain", nicht "Team-Admin".
// Quelltext-Wächter über den sichtbaren Text (Kommentare zählen nicht). Ausnahmen: Admin-Bereich und Rechtstexte (Datenschutz, AGB, Impressum).
// Server-Meldungen (src/server) folgen in einem eigenen Paket (Rechte-Code); die "Bannen"-Wörter ziehen mit dem Knopf der Hallenwahl um.
const root = path.resolve(import.meta.dirname, "../..");
const AUSNAHMEN = [
  /^src\/app\/admin\//,
  /^src\/app\/datenschutz\//,
  /^src\/app\/agb\//,
  /^src\/app\/impressum\//,
  /^src\/app\/lobby\/\[id\]\/page\.tsx$/, // vorläufig: Lobby-Seite und Hallen-Veto-Panel stehen bei AC-16 (w3); ihre Texte ziehen später um
];

function dateien(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    const stat = statSync(path.join(root, rel));
    if (stat.isDirectory()) return dateien(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}

/** Quelltext ohne Block- und Zeilenkommentare (grob, reicht für den Wächter). */
function ohneKommentare(quelle: string): string {
  return quelle
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((zeile) => zeile.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

describe("Oberfläche sagt Captain, nicht Team-Admin", () => {
  const treffer = ["src/app", "src/components", "src/lib"]
    .flatMap(dateien)
    .filter((rel) => !AUSNAHMEN.some((a) => a.test(rel)))
    .filter((rel) => /Team-Admin/.test(ohneKommentare(readFileSync(path.join(root, rel), "utf8"))));

  it("kein sichtbarer Text mit „Team-Admin“ außer im Admin-Bereich und in den Rechtstexten", () => {
    expect(treffer).toEqual([]);
  });

  it("das Wörterbuch (i18n) enthält kein „Team-Admin“", () => {
    expect(readFileSync(path.join(root, "src/lib/i18n.ts"), "utf8")).not.toMatch(/Team-Admin/);
  });
});

describe("Weitere Wortentscheide der Oberfläche", () => {
  const lesen = (rel: string) => ohneKommentare(readFileSync(path.join(root, rel), "utf8"));

  it("Lobby: der Knopf heißt „In den Wartebereich“, nicht „In den Pool“", () => {
    const quelle = lesen("src/app/lobby/[id]/LobbyClient.tsx");
    expect(quelle).toContain("In den Wartebereich");
    expect(quelle).not.toContain("In den Pool");
  });

  it("Hilfe: „Hallenwahl“ statt „Hallen-Veto“, die Teams streichen Hallen (kein „bannt“, kein Counter-Strike)", () => {
    const quelle = lesen("src/app/hilfe/page.tsx");
    expect(quelle).toContain("3. Hallenwahl:");
    expect(quelle).toContain("streicht jedes Team eine Halle");
    expect(quelle).not.toMatch(/Hallen-Veto|bannt|Counter-Strike|FACEIT/);
  });

  it("Rechtstexte bleiben unverändert: Datenschutz nennt weiter „Team-Admins“ (Anwaltsprüfung, Begriffsverzeichnis 5a)", () => {
    expect(readFileSync(path.join(root, "src/app/datenschutz/page.tsx"), "utf8")).toMatch(/Team-Admin/);
  });
});
