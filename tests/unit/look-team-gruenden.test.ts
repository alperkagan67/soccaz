import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L4a: „Team gründen“ im Look. Bei Schalter AUS bleibt die Seite Zeichen für Zeichen die bisherige; bei AN ändert sich nur der Rahmen (Kopf, Karte); TeamForm, Prüfung und createTeamAction bleiben unberührt (Team-Pflicht, w4).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Team gründen im Look (L4a)", () => {
  const seite = lesen("src/app/app/teams/neu/page.tsx");
  const look = lesen("src/app/app/teams/neu/TeamLook.tsx");

  it("die Weiche steht einmal als früher Rückgabezweig; der bisherige Zweig steht wörtlich darunter", () => {
    expect(seite).toContain("if (await lookAn()) {");
    expect(seite.match(/lookAn\(\)/g)).toHaveLength(1);
    for (const t of [
      '<section className="mx-auto mt-4 max-w-md space-y-4">',
      '<h1 className="text-2xl font-bold">Team gründen</h1>',
      '<p className="text-muted">Danach lädst du deine Spieler per Link ein.</p>',
      "const user = await requireUser(next ? `/app/teams/neu?next=${encodeURIComponent(next)}` : \"/app/teams/neu\");",
      'const next = safeInternalPath(raw, null) ?? undefined;',
    ]) expect(seite, t).toContain(t);
    expect(seite.match(/<TeamForm defaultCity=\{user\.city \?\? "Gelsenkirchen"\} next=\{next\} \/>/g)).toHaveLength(2); // dieselben Eigenschaften in beiden Zweigen
  });
  it("die Komposition ist reine Darstellung: keine Server-, DB- oder Aktions-Importe, keine Client-Komponente, keine zweite Hauptaktion (der Knopf im Formular ist die eine)", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/^"use client"/);
    expect(look).not.toContain("lk-btn-haupt");
  });
  it("TeamForm, Server-Aktion und Team-Logik sind nicht angefasst (kein Look-Bezug)", () => {
    for (const f of ["src/app/app/teams/neu/TeamForm.tsx", "src/server/teams.ts"]) expect(lesen(f), f).not.toMatch(/look|lk-/i);
  });
  it("der Rückweg kommt nur aus dem geprüften next (safeInternalPath), nie roh aus der Adresse", () => {
    expect(seite).toContain("<TeamGruendenKopf zurueck={next} />");
    expect(seite).toContain("safeInternalPath(raw, null)");
  });
});
