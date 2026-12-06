import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  fortschritt,
  istLetzterSchritt,
  schrittAusVerlauf,
  schrittStatus,
  setzeWert,
  springeZuFehler,
  springeZurueckZu,
  startZustand,
  weiter,
  zurueck,
  type SchrittInfo,
} from "@/lib/assistent";

// Vertrag 013 Version 3, AC-25/26: die Logik des Bausteins Assistent ohne DOM (Verhalten im Browser: tests/e2e/halle-onboarding.spec.ts mit M2d).
const schritte: SchrittInfo[] = [
  { id: "name", felder: ["name", "adresse"] },
  { id: "plaetze", felder: ["plaetze"] },
  { id: "preise", felder: ["preis60", "preis90"] },
  { id: "abschluss", felder: ["bedingungen"] },
];

describe("Assistent: Schrittfolge", () => {
  it("startet im ersten Schritt ohne Fehler und mit den Anfangswerten", () => {
    const z = startZustand({ name: "Halle A" });
    expect(z).toEqual({ schritt: 0, werte: { name: "Halle A" }, fehler: {} });
    expect(fortschritt(z, 4)).toEqual({ n: 1, m: 4 });
    expect(istLetzterSchritt(z, 4)).toBe(false);
  });

  it("weiter ohne Fehler geht einen Schritt vor, nie über den letzten hinaus", () => {
    let z = startZustand();
    for (let i = 0; i < 10; i++) z = weiter(z, 4, {});
    expect(z.schritt).toBe(3);
    expect(istLetzterSchritt(z, 4)).toBe(true);
    expect(fortschritt(z, 4)).toEqual({ n: 4, m: 4 });
  });

  it("weiter mit Fehlern bleibt im Schritt, behält die Eingaben und zeigt die Fehler", () => {
    const z0 = setzeWert(startZustand(), "name", "");
    const z1 = weiter(z0, 4, { name: "Bitte einen Namen angeben." });
    expect(z1.schritt).toBe(0);
    expect(z1.fehler).toEqual({ name: "Bitte einen Namen angeben." });
    expect(z1.werte).toEqual({ name: "" });
  });

  it("zurück braucht keine Prüfung, hält bei 0 an und behält alle Eingaben", () => {
    let z = setzeWert(startZustand(), "name", "Halle A");
    z = weiter(z, 4, {});
    z = setzeWert(z, "plaetze", "3");
    z = zurueck(z);
    expect(z.schritt).toBe(0);
    expect(z.werte).toEqual({ name: "Halle A", plaetze: "3" });
    expect(zurueck(z).schritt).toBe(0);
  });

  it("eine Änderung entfernt nur den Fehler dieses Feldes", () => {
    let z = weiter(startZustand(), 4, { name: "falsch", adresse: "falsch" });
    z = setzeWert(z, "name", "Halle A");
    expect(z.fehler).toEqual({ adresse: "falsch" });
  });

  it("Status je Eintrag der Fortschrittsliste: erledigt, aktuell, offen", () => {
    const z = { ...startZustand(), schritt: 2 };
    expect([0, 1, 2, 3].map((i) => schrittStatus(z, i))).toEqual(["erledigt", "erledigt", "aktuell", "offen"]);
  });
});

describe("Assistent: Serverfehler am Ende", () => {
  it("springt zum ersten Schritt mit einem betroffenen Feld und zeigt dort die Fehler", () => {
    const z = { ...startZustand({ preis60: "999" }), schritt: 3 };
    const z1 = springeZuFehler(z, schritte, { preis90: "zu hoch", preis60: "zu hoch" });
    expect(z1.schritt).toBe(2);
    expect(z1.fehler).toEqual({ preis90: "zu hoch", preis60: "zu hoch" });
    expect(z1.werte).toEqual(z.werte);
  });

  it("nimmt bei mehreren Schritten den frühesten; ohne passendes Feld bleibt der Schritt", () => {
    const z = { ...startZustand(), schritt: 3 };
    expect(springeZuFehler(z, schritte, { adresse: "x", preis60: "y" }).schritt).toBe(0);
    expect(springeZuFehler(z, schritte, { unbekannt: "x" }).schritt).toBe(3);
  });
});

describe("Assistent: kein Browser-Speicher (Nutzerentscheid 04.12.)", () => {
  it("die Logik kennt keinen Entwurf mehr: keine Lese-/Schreibfunktionen, kein Schlüssel, kein nichtSpeichern", () => {
    const quelle = readFileSync(path.resolve(__dirname, "../../src/lib/assistent.ts"), "utf8");
    expect(quelle).not.toMatch(/leseEntwurf|serialisiereEntwurf|entwurfSchluessel|nichtSpeichern|ENTWURF_VERSION/);
  });
  it("der Baustein schreibt und liest nichts im Browser-Speicher", () => {
    const baustein = readFileSync(path.resolve(__dirname, "../../src/components/ui/Assistent.tsx"), "utf8");
    expect(baustein).not.toMatch(/sessionStorage\.|localStorage\.|leseEntwurf|serialisiereEntwurf/);
  });
  it("nach dem Neuladen steht der Assistent am Anfang: Scrollposition wird nicht wiederhergestellt (Eingaben sind weg), Überschrift von Schritt 1 sichtbar", () => {
    const baustein = readFileSync(path.resolve(__dirname, "../../src/components/ui/Assistent.tsx"), "utf8");
    expect(baustein).toContain('window.history.scrollRestoration = "manual";');
    expect(baustein).toContain("window.scrollTo(0, 0);");
    expect(baustein).toContain("window.history.scrollRestoration = alt;"); // beim Verlassen zurückgesetzt
  });
});
describe("Assistent: Ändern und Browser-Zurück (nur zuschaltbar)", () => {
  const dritter = { ...startZustand({ name: "Halle A" }), schritt: 2, fehler: { preis60: "x" } };

  it("springt nur zu einem früheren Schritt und behält die Eingaben", () => {
    expect(springeZurueckZu(dritter, 0)).toMatchObject({ schritt: 0, fehler: {}, werte: { name: "Halle A" } });
    for (const ziel of [2, 3, -1, 0.5, Number.NaN]) expect(springeZurueckZu(dritter, ziel)).toBe(dritter);
  });

  it("liest den Schritt nur aus eigenen Verlaufseinträgen und begrenzt ihn", () => {
    expect(schrittAusVerlauf({ assistent: { id: "a", schritt: 2 } }, "a", 5)).toBe(2);
    expect(schrittAusVerlauf({ assistent: { id: "a", schritt: 99 } }, "a", 5)).toBe(4);
    expect(schrittAusVerlauf({ assistent: { id: "a", schritt: -3 } }, "a", 5)).toBe(0);
    for (const fremd of [null, undefined, {}, { assistent: { id: "b", schritt: 1 } }, { assistent: { id: "a", schritt: "1" } }]) expect(schrittAusVerlauf(fremd, "a", 5)).toBeNull();
  });
});
