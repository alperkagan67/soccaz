import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Begriffsverzeichnis, Abschnitt 7 (Entscheide des Orchestrators): In der Oberfläche heißt es überall "Captain", nicht "Team-Admin".
// Quelltext-Wächter über den sichtbaren Text (Kommentare zählen nicht). Ausnahmen: Admin-Bereich und Rechtstexte (Datenschutz, AGB, Impressum).
// Server-Meldungen prüft begriffe-server.test.ts; die Wörter der Hallenwahl (streichen statt bannen) prüft der vorletzte Block.
const root = path.resolve(import.meta.dirname, "../..");
const AUSNAHMEN = [
  /^src\/app\/admin\//,
  /^src\/app\/datenschutz\//,
  /^src\/app\/agb\//,
  /^src\/app\/impressum\//,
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

// Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
const ALLE_QUELLEN = ["src/app", "src/components", "src/lib", "src/server"].flatMap(dateien).map((rel) => ({ rel, text: readFileSync(path.join(root, rel), "utf8") }));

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

describe("Turnier-Seiten: Wörter (Umbau T5, docs/ux/umbau-t5-turnier-texte.md)", () => {
  const verboten = [/Turnier-Lobby/, /Turnier-Kader/, /[Vv]ollzählig/, /Kader füllen/, /Kader offen/, /Anmeldung offen/, /bereiten Teams/]; // auch groß geschrieben (Karten-Chip „Vollzählig“, Fund A7-Prüfer)
  const treffer = ["src/app", "src/components", "src/lib"]
    .flatMap(dateien)
    .filter((rel) => !AUSNAHMEN.some((a) => a.test(rel)))
    .flatMap((rel) => {
      const q = ohneKommentare(readFileSync(path.join(root, rel), "utf8"));
      return verboten.filter((re) => re.test(q)).map((re) => `${rel}: ${re.source}`);
    });
  it("kein sichtbarer Text mit Turnier-Lobby, Turnier-Kader, vollzählig, Kader füllen oder Anmeldung offen (richtig: Angemeldete Teams, Team komplett, Anmeldung läuft)", () => {
    expect(treffer).toEqual([]);
  });
  it("die neuen Wörter stehen auf der Turnierseite", () => {
    const q = readFileSync(path.join(root, "src/app/turniere/[id]/page.tsx"), "utf8");
    for (const w of ["Angemeldete Teams (", "mitspielen", "Anmeldung läuft", "Team ist komplett", "✓ Team komplett", "Team noch nicht komplett"]) expect(q, w).toContain(w);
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
    const quelle = lesen("src/lib/hilfe-texte.ts"); // Deutsch und Englisch
    expect(quelle).toContain("3. Hallenwahl:");
    expect(quelle).toContain("streicht jedes Team eine Halle");
    expect(quelle).toContain("venue selection"); // englisch (Entscheid t2q: nicht „venue vote“)
    expect(quelle).not.toMatch(/Hallen-Veto|bannt|Counter-Strike|FACEIT|venue vote/);
  });

  it("Hallenwahl: „Halle streichen“ statt „Bannen“ und „Hallenwahl“ statt „Hallen-Veto“ im sichtbaren Text (Lobby, Wörterbuch, Meldungen)", () => {
    const treffer = ALLE_QUELLEN.filter((q) => /Hallen-Veto|Halle bannen|\bbannt\b|\bBanne\b|\bBannen\b|Bann \{|gebannt/.test(ohneKommentare(q.text))).map((q) => q.rel);
    expect(treffer).toEqual([]);
    const panel = lesen("src/app/lobby/[id]/VetoPanel.tsx");
    expect(panel).toContain('label="Halle streichen"');
    expect(panel).toContain("Gestrichen ({h.banOrder}.)");
    expect(panel).toContain('"Hallenwahl"');
  });

  it("Hallenwahl ist weiblich: „die“, „der“, „eine“ (nie „das Hallenwahl“, auch nicht vor einem Auszeichnungs-Tag)", () => {
    const falsch = /\b(das|ein|dem|des|dieses|diesem|jedes|kein|einem)\s+(<[^>]*>\s*)*Hallenwahl/i;
    const treffer = ALLE_QUELLEN.filter((q) => falsch.test(ohneKommentare(q.text))).map((q) => q.rel);
    expect(treffer).toEqual([]);
  });

  it("Lobby-Kopf: Kurzsatz einmal, einklappbar („Was ist das?“)", () => {
    const quelle = lesen("src/app/lobby/[id]/page.tsx");
    expect(quelle).toContain('data-testid="lobby-erklaerung"');
    expect(quelle).toContain("Was ist das?");
    expect(quelle).toContain("Die Lobby ist die Seite eures Spiels: Hier klärt ihr Uhrzeit und Halle und meldet euch bereit.");
    expect(quelle.split("Die Lobby ist die Seite eures Spiels").length - 1).toBe(1);
  });

  it("Rechtstexte bleiben unverändert: Datenschutz nennt weiter „Team-Admins“ (Anwaltsprüfung, Begriffsverzeichnis 5a)", () => {
    expect(readFileSync(path.join(root, "src/app/datenschutz/page.tsx"), "utf8")).toMatch(/Team-Admin/);
  });
});
