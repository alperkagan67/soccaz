import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L4c: Listen (Spieler, Teams, Livescore) im Look. Bei Schalter AUS bleibt jede Seite Zeichen für Zeichen die bisherige (Attribut nur im Look); Suche, Zeileninhalt, Daten und Sperren sind in beiden Fällen dieselben Elemente.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Listen im Look (L4c)", () => {
  const seiten = { spieler: lesen("src/app/spieler/page.tsx"), teams: lesen("src/app/teams/page.tsx"), spiele: lesen("src/app/spiele/page.tsx") };
  const look = lesen("src/components/look/ListenLook.tsx");

  it("je Seite genau EINE Weiche; das Attribut für den Look steht nur bedingt (bei AUS bleibt das DOM wortgleich)", () => {
    for (const [n, s] of Object.entries(seiten)) {
      expect(zaehle(s, "await lookAn()"), n).toBe(1);
      expect(s, n).toContain('{...(imLook ? { "data-liste": "" } : {})}');
    }
  });
  it("bisherige Köpfe und Zeilen stehen wörtlich im AUS-Zweig", () => {
    expect(seiten.spieler).toContain('<h1 className="text-3xl font-bold">Spieler</h1>');
    expect(seiten.spieler).toContain('className="card flex items-center justify-between hover:border-accent/50"');
    expect(seiten.teams).toContain('<h1 className="text-3xl font-bold">Teams</h1>');
    expect(seiten.teams).toContain('"card flex items-center justify-between gap-3 hover:border-accent/50"');
    expect(seiten.spiele).toContain('<h1 className="text-2xl font-bold">Livescore</h1>');
    expect(seiten.spiele).toContain('"card flex items-center justify-between gap-3 hover:border-accent"');
  });
  it("Suche, Pager, Sperre und Zeileninhalt je einmal vorhanden (nicht doppelt gebildet)", () => {
    expect(zaehle(seiten.spieler, 'role="search"')).toBe(1);
    expect(zaehle(seiten.teams, 'role="search"')).toBe(1);
    expect(zaehle(seiten.spieler, "<Pager ")).toBe(1);
    expect(zaehle(seiten.teams, "<Pager ")).toBe(1);
    expect(seiten.spiele).toContain("<KommtBald />");
    expect(zaehle(seiten.spieler, "const inhalt = (")).toBe(1);
    expect(zaehle(seiten.spiele, "<MatchRow ")).toBe(1);
  });
  it("Komposition ist reine Darstellung", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/^"use client"/);
  });
});

// Paket L7c: Rangliste, Mitspieler, Ligen nach demselben Muster
describe("Listen im Look (L7c)", () => {
  const s = { rangliste: lesen("src/app/rangliste/page.tsx"), mitspieler: lesen("src/app/mitspieler/page.tsx"), ligen: lesen("src/app/ligen/page.tsx") };
  it("je Seite genau EINE Weiche, Attribut nur bedingt, bisheriger Kopf wörtlich im AUS-Zweig", () => {
    for (const [n, t] of Object.entries(s)) {
      expect(zaehle(t, "await lookAn()"), n).toBe(1);
      expect(t, n).toContain('{...(imLook ? { "data-liste": "" } : {})}');
    }
    expect(s.rangliste).toContain('<h1 className="text-3xl font-bold">Rangliste</h1>');
    expect(s.mitspieler).toContain('<h1 className="text-3xl font-bold">Mitspieler gesucht</h1>');
    expect(s.ligen).toContain('<h1 className="text-3xl font-bold">Ligen</h1>');
    expect(s.ligen).toContain('"card flex items-center justify-between gap-3 hover:border-accent/50"');
  });
  it("Inhalte, Formulare und Personen-Darstellung je einmal vorhanden und unverändert", () => {
    expect(zaehle(s.mitspieler, "<PostForm ")).toBe(1);
    expect(zaehle(s.mitspieler, "<RequestPlayerButton")).toBe(1);
    expect(zaehle(s.rangliste, "<PersonName")).toBe(2);
    expect(s.rangliste).toContain("personRef(sicht, p.id, p.name, i, p.gastSichtbar)");
    expect(s.mitspieler).toContain("personRef(sicht, p.userId, p.name, i)");
  });
});
