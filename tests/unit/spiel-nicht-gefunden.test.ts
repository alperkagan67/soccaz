import { describe, expect, it } from "vitest";
import { findGameHref, nichtGefundenZiel } from "@/lib/suche-einstieg";

describe("Spiel nicht gefunden: Hauptlink wie die untere Leiste (Backlog 529)", () => {
  it("volles Menü: „Spiel suchen“ mit demselben Ziel wie der Mittelknopf", () => {
    for (const assistentAn of [false, true]) {
      for (const angemeldet of [false, true]) {
        expect(nichtGefundenZiel(false, assistentAn, angemeldet)).toEqual({ href: findGameHref(assistentAn, angemeldet), label: "Spiel suchen" });
      }
    }
    expect(nichtGefundenZiel(false, false, false).href).toBe("/suche");
  });

  it("Turnier-Menü: die Turniere, nie ein gesperrter Bereich", () => {
    for (const assistentAn of [false, true]) {
      for (const angemeldet of [false, true]) expect(nichtGefundenZiel(true, assistentAn, angemeldet)).toEqual({ href: "/turniere", label: "Zu den Turnieren" });
    }
  });
});
