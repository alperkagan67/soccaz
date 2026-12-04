import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket 5b-1a: Teamseite im Look. Die Seite bleibt bei Schalter AUS Zeichen für Zeichen die bisherige; bei AN ersetzt nur der Kopf (und das Beitritts-Banner) die bisherige Darstellung.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Teamseite im Look (5b-1a)", () => {
  const seite = lesen("src/app/teams/[slug]/page.tsx");
  const look = lesen("src/app/teams/[slug]/TeamLook.tsx");

  it("die Weiche steht an EINER Stelle je Teil, der bisherige Kopf und das bisherige Banner bleiben wörtlich (Schalter AUS)", () => {
    expect(seite).toContain("const imLook = await lookAn();");
    expect(seite).toContain('data-teamseite={imLook ? "" : undefined}'); // ohne Look kein zusätzliches Attribut und kein zusätzliches Element (Spalte ist dann ein Fragment)
    expect(seite).toContain('<header className="space-y-1">');
    expect(seite).toContain('<div role="status" className="card space-y-2 text-sm" data-testid="team-beigetreten">'); // das bisherige Banner (mit Rückweg) steht wörtlich im Zweig für AUS
    expect(seite.match(/imLook \?/g)?.length).toBeGreaterThanOrEqual(3);
    expect(seite).toContain('<TeamCard data={teamCard} className="mt-3" />'); // die bisherige Karte im bisherigen Kopf
  });
  it("5b-1b: bei Schalter AUS bleiben Statistik, Torjäger, Kader und die leere Ergebnisliste wörtlich die bisherigen", () => {
    for (const t of ['<StatTile label="Spiele" value={stats.matches} />', '<TopScorers scorers={profile.topScorers} viewer={viewer} />', 'className="card divide-y divide-line" data-testid="roster"', '<p className="text-sm text-muted">Noch keine gespielten Spiele.</p>', "{!imLook && members.length > 0 && ("]) expect(seite, t).toContain(t);
  });
  it("5b-1b: Sichtbarkeit unverändert: Torjäger nur in der Sicht member, Kaderzeilen bekommen nur das gefilterte Kartenobjekt, Gäste bekommen nur den bisherigen Hinweis", () => {
    expect(seite).toContain('sichtbar={viewer.kind === "member"}');
    expect(seite.replace(/\s+/g, " ")).toContain("<KaderZeile data={playerCardFor(viewer,");
    expect(look).toContain("const rated = ratedCard(data);");
    expect(look).not.toMatch(/viewer|isPlatformAdmin|getCurrentUser/);
    expect(seite).toContain("Die Namen sehen angemeldete Nutzer.");
  });
  it("die Komposition lädt nichts: keine Server-Importe, nur Darstellung der übergebenen Daten", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
  });
  it("genau EINE Hauptaktion je Rolle: ein einziges lk-btn-haupt im Kopf; Rollen und Aktion kommen aus der Seite", () => {
    expect(look.match(/lk-btn-haupt/g)).toHaveLength(1);
    expect(seite).toContain('rolle === "captain"');
    expect(seite).toContain("einstieg.label"); // Hauptaktion des Captains aus dem Helfer (Schalter AUS: "Spiel anbieten", siehe suche-einstieg.test.ts)
    expect(seite).toContain("Nächstes Spiel ansehen");
    expect(seite).toContain("Spieler ansehen"); // Spieler ohne Spiel (Wortlaut: begriffe.md, Kader nur im Turnier): eine ruhige Aktion, kein leerer Bereich
    expect(seite).toContain("Anmelden, um dieses Team herauszufordern");
  });
  it("die Teamfarbe ist nur ein Randakzent aus der geprüften Palette (colorByKey), nie ein roher Wert", () => {
    expect(look).toContain("colorByKey(effectiveColorKey(team.color, team.slug))");
    expect(look).toContain('"--team-rand"');
    expect(look).not.toMatch(/backgroundColor|background:/);
    expect(lesen("src/components/look/look.css")).toContain(".look .lk-teamrand { border-left: 6px solid var(--team-rand");
  });
  it("Gäste bekommen kein Logo (wie bisher) und keine neuen Daten: Kader und Zahlen kommen aus denselben Abfragen", () => {
    expect(seite).toContain("logoUrl: user ? team.logoUrl ?? null : null");
    expect(seite).toContain("anzahl={roster.count}");
  });
});
