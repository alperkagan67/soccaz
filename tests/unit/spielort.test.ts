import { describe, expect, it } from "vitest";
import { bereinigeOrt, hatSpielort } from "@/lib/spielort";

// Backlog 569: unsichtbare Zeichen und Steuerzeichen machen aus einem leeren Feld keinen Spielort.
describe("hatSpielort", () => {
  it("Halle oder sichtbarer Text zählt", () => {
    expect(hatSpielort({ venueId: "h1", venueText: null })).toBe(true);
    expect(hatSpielort({ venueName: "Halle Süd", venueText: null })).toBe(true);
    expect(hatSpielort({ venueId: null, venueText: " Sporthalle " })).toBe(true);
  });
  it("leer, Leerzeichen, Zero-Width, Bidi, Füllzeichen und Steuerzeichen zählen nicht", () => {
    const unsichtbar = ["​", "‌‍", "⁠", "﻿", "‎", "‏", "‪‮", "⁦⁩", "­", "⠀", "ㅤ", "ᅟᅠ", "ﾠ"];
    for (const leer of [null, undefined, "", "   ", ...unsichtbar, " ​ ﻿ ", "\t\n", "\u0000\u0007", "\u0085", unsichtbar.join("")])
      expect(hatSpielort({ venueId: null, venueText: leer }), JSON.stringify(leer)).toBe(false);
  });
  it("Gegenprobe: ein sichtbares Zeichen zwischen unsichtbaren macht ihn zum Ort; bereinigeOrt entfernt nur Unsichtbares", () => {
    expect(hatSpielort({ venueId: null, venueText: "​A​" })).toBe(true);
    expect(hatSpielort({ venueId: null, venueText: "⠀.ㅤ" })).toBe(true);
    expect(bereinigeOrt("​Halle﻿ Süd⁠‮")).toBe("Halle Süd");
    expect(bereinigeOrt("Halle\nSüd")).toBe("Halle Süd");
  });
});
