import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L6b: Halle (Übersicht, Mitarbeiter, Anfragen) im Look. Bei Schalter AUS bleibt jede Seite Zeichen für Zeichen die bisherige (Attribut nur im Look); Zusage, Ablehnen, Formulare, Aktionen und Texte sind unberührt (Zahlungs- und Beweisnähe).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const zaehle = (s: string, t: string) => s.split(t).length - 1;

describe("Halle-Seiten im Look (L6b)", () => {
  const seiten = { uebersicht: lesen("src/app/halle/page.tsx"), mitarbeiter: lesen("src/app/halle/mitarbeiter/page.tsx"), anfragen: lesen("src/app/halle/anfragen/page.tsx") };
  const look = lesen("src/app/halle/HalleLook.tsx");

  it("je Seite genau EINE Weiche; das Attribut steht nur bedingt (AUS: DOM wortgleich); bisheriger Kopf wörtlich im AUS-Zweig", () => {
    for (const [n, s] of Object.entries(seiten)) {
      expect(zaehle(s, "await lookAn()"), n).toBe(1);
      expect(s, n).toContain('{...(imLook ? { "data-halle": "" } : {})}');
    }
    expect(seiten.uebersicht).toContain('<h1 className="text-2xl font-bold">{t("halle.anfr.title")}</h1>');
    expect(seiten.mitarbeiter).toContain('<h1 className="text-2xl font-bold">{t("halle.mitarbeiter.title")}</h1>'); // Wortlaut „Mitarbeiter“ steht in i18n-halle.ts
    expect(seiten.anfragen).toContain('<h1 className="text-2xl font-bold">{titel}</h1>');
  });
  it("Inhalte je einmal vorhanden (nicht doppelt gebildet)", () => {
    expect(zaehle(seiten.uebersicht, "<HalleUebersicht ")).toBe(1);
    expect(zaehle(seiten.uebersicht, "<ZusageDialog")).toBe(1);
    expect(zaehle(seiten.uebersicht, "<HallDeclineForm")).toBe(1); // Turnier; die Spielanfrage sitzt seit Backlog 680 in <AnfrageAntwort> (eine Stelle, im Look gleich)
    expect(zaehle(seiten.uebersicht, "<AnfrageAntwort")).toBe(1);
    expect(zaehle(seiten.mitarbeiter, "<EinladenForm ")).toBe(1);
    expect(zaehle(seiten.anfragen, "<HalleOnboarding")).toBe(1);
  });
  it("Komposition ist reine Darstellung", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/^"use client"/);
  });
  it("Zusage, Ablehnen, Formulare und Onboarding ohne Look-Bezug (nicht angefasst)", () => {
    for (const f of ["src/app/halle/Antwort.tsx", "src/app/halle/HallDeclineForm.tsx", "src/app/halle/HalleUebersicht.tsx", "src/app/halle/mitarbeiter/EinladenForm.tsx", "src/app/halle/mitarbeiter/EntfernenKnopf.tsx", "src/app/halle/anfragen/HalleOnboarding.tsx"]) expect(lesen(f), f).not.toMatch(/look|lk-|data-halle/i);
  });
});
