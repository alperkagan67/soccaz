import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guestRosterZeilen } from "@/lib/guest-roster";

// Erstnutzer C (Fund 4): die Gäste-Freigabe gilt auch in der Spielsuche: freigegebene Profile stehen mit Namen, alle anderen nur als Initialen.
describe("Spielsuche: Kader für Gäste", () => {
  const roster = [
    { name: "Paula Privat", gastSichtbar: false },
    { name: "Gerda Gastfrei", gastSichtbar: true },
    { name: "Olga Offen" },
  ];
  it("freigegebene Profile mit Namen, alle anderen nur Initialen", () => {
    expect(guestRosterZeilen(roster)).toEqual([
      { text: "PP", frei: false },
      { text: "Gerda Gastfrei", frei: true },
      { text: "OO", frei: false },
    ]);
  });
  it("die Seite gibt der Gast-Ansicht nur fertige Zeilen, nie die Kaderdaten (keine Kennungen im HTML)", () => {
    const s = readFileSync("src/app/suche/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(s).toContain("<GuestRoster zeilen={guestRosterZeilen(roster)} />");
    expect(s).not.toMatch(/<GuestRoster [^>]*roster=\{roster\}/);
  });
  it("der Satz zu den Namen passt zur Lage: bei Freigaben \"Weitere Namen\", ohne Freigabe \"Namen\", wenn alle frei sind gar keiner", () => {
    const s = readFileSync("src/app/suche/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(s).toContain("zeilen.some((z) => z.frei) ? \"Weitere Namen\" : \"Namen\"");
    expect(s).toContain("siehst du nach der Anmeldung.");
  });
});
