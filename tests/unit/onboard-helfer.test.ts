import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// 4c-0: die Klickpfad-Helfer des Willkommen (onboard in helpers.ts, onboardLook in helpers-look.ts) gehen den Ablauf nach der Schrittkennung des Assistenten, nicht in fester Reihenfolge.
// So bleiben sie mit dem heutigen Ablauf (Du, Position, Alter, Zusammenfassung, Abschluss) UND mit dem neuen (ohne Zusammenfassung, mit „profil“, mit gemeinsamem „start“) grün.
// Quelltext-Prüfung: die Helfer laufen nur im Browser (e2e); hier wird festgehalten, dass sie nichts lockern (jede Wahl und jeder Pflichtschritt bleibt, unbekannte Schritte scheitern laut).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

function funktion(src: string, name: string): string {
  const von = src.indexOf(`export async function ${name}(`);
  expect(von, `${name} vorhanden`).toBeGreaterThan(-1);
  const bis = src.indexOf("\n}\n", von);
  return src.slice(von, bis + 3);
}

describe("Klickpfad-Helfer des Willkommen sind schrittweise nach Kennung", () => {
  const helfer = [
    ["tests/e2e/helpers.ts", "onboard"],
    ["tests/e2e/helpers-look.ts", "onboardLook"],
  ] as const;
  for (const [datei, name] of helfer) {
    const f = funktion(lesen(datei), name);
    it(`${name}: Schleife über die Schrittkennung, alle bekannten Kennungen, unbekannte scheitern, Abschluss mit Häkchen und „Los geht's“`, () => {
      expect(f).toContain('[data-testid^="assistent-form-"]');
      for (const id of ["abschluss", "spieler", "position", "alter", "profil", "start", "zusammenfassung"]) expect(f, id).toContain(`"${id}"`);
      expect(f).toContain("unbekannter Schritt");
      expect(f).toContain("nach 10 Schritten kein Abschluss"); // eine Endlosschleife scheitert laut
      expect(f).toContain('getByRole("checkbox")');
      expect(f).toContain("Los geht's");
      expect(f).toContain('not.toHaveAttribute("data-schritt"'); // nach jedem Weiter auf den nächsten Schritt warten (klare Meldung bei Pflichtfeld-Fehler)
      expect(f).not.toMatch(/schritt\(\d\)/); // keine festen Schrittnummern mehr
    });
    it(`${name}: Wahlen nur wenn angeboten (Profil für Gäste „Nein“ ab 18, Einstiegsweiche „Erst mal umschauen“ nur ohne Einladungslink), nie eine bereits getroffene Wahl überschreiben`, () => {
      expect(f).toContain("/^Nein/");
      expect(f).toContain("/Erst mal umschauen/"); // der Standardweg bleibt /app (kein Team gründen, keine Einladung)
      expect(f).toContain("checked: true");
    });
  }
  it("onboard (Auswahlfelder): Stadt, Position und Geburtsdatum wie bisher", () => {
    const f = funktion(lesen("tests/e2e/helpers.ts"), "onboard");
    expect(f).toContain('form.getByLabel("Stadt").selectOption("Gelsenkirchen")');
    expect(f).toContain('form.getByLabel("Position").selectOption("Angriff")');
    expect(f).toContain('form.getByLabel("Geburtsdatum").fill(birthDate)');
  });
  it("onboardLook (Combobox, Knopfgruppe): Stadt aus der Liste, Position als Knopf, Geburtsdatum", () => {
    const f = funktion(lesen("tests/e2e/helpers-look.ts"), "onboardLook");
    expect(f).toContain('form.getByRole("combobox", { name: /Stadt/ })');
    expect(f).toContain("getByRole(\"option\", { name: stadt, exact: true })");
    expect(f).toContain('form.getByRole("radio", { name: position, exact: true })');
    expect(f).toContain('form.getByLabel("Geburtsdatum").fill(birthDate)');
  });
});
