import { describe, expect, it } from "vitest";
import { GAST_FEHLER_18, GAST_FEHLER_OEFFENTLICH, entscheideGastProfil, gastWahlAus } from "@/lib/profil-gast";

// Regeln der Wahl "Profil für Gäste sichtbar" (Variante B): reine Funktion. Es wird kein Alter gespeichert; Einschalten nur mit der Selbstauskunft 18+.
const JETZT = new Date("2026-12-02T10:00:00Z");
const basis = { vorherGast: false, vorherEntschieden: false, wahl: null as "ja" | "nein" | null, profilePublic: true, ueber18: false, jetzt: JETZT };

describe("gastWahlAus", () => {
  it("nur ja und nein sind Wahlen; leer und Fremdes = keine Änderung", () => {
    expect(gastWahlAus("ja")).toBe("ja");
    expect(gastWahlAus("nein")).toBe("nein");
    for (const v of ["", "JA", "true", "on", undefined, null]) expect(gastWahlAus(v as never), String(v)).toBeNull();
  });
});

describe("entscheideGastProfil", () => {
  it("Einschalten braucht die Selbstauskunft 18+ und Mitglieder-Sichtbarkeit; ohne beides Fehlertext, nichts ändert sich", () => {
    expect(entscheideGastProfil({ ...basis, wahl: "ja" })).toEqual({ fehler: GAST_FEHLER_18 });
    expect(entscheideGastProfil({ ...basis, wahl: "ja", ueber18: true, profilePublic: false })).toEqual({ fehler: GAST_FEHLER_OEFFENTLICH });
    expect(entscheideGastProfil({ ...basis, wahl: "ja", ueber18: true })).toEqual({ gast: true, entschieden: JETZT });
  });
  it("schon eingeschaltet: keine erneute Auskunft nötig; die erste Wahl setzt den Zeitpunkt nur einmal", () => {
    expect(entscheideGastProfil({ ...basis, vorherGast: true, vorherEntschieden: true, wahl: "ja" })).toEqual({ gast: true, entschieden: null });
    expect(entscheideGastProfil({ ...basis, vorherEntschieden: true, wahl: "nein" })).toEqual({ gast: false, entschieden: null });
  });
  it("'nein' schaltet aus und zählt als erste Wahl; ohne Wahl bleibt der Zustand, ohne Zeitpunkt", () => {
    expect(entscheideGastProfil({ ...basis, wahl: "nein" })).toEqual({ gast: false, entschieden: JETZT });
    expect(entscheideGastProfil({ ...basis, vorherGast: true, vorherEntschieden: true })).toEqual({ gast: true, entschieden: null });
    expect(entscheideGastProfil({ ...basis })).toEqual({ gast: false, entschieden: null });
  });
  it("Mitglieder-Sichtbarkeit aus: Gäste-Sichtbarkeit ist immer aus (auch ohne Wahl), nie ein Fehler beim Ausschalten", () => {
    expect(entscheideGastProfil({ ...basis, vorherGast: true, vorherEntschieden: true, profilePublic: false })).toEqual({ gast: false, entschieden: null });
    expect(entscheideGastProfil({ ...basis, wahl: "nein", profilePublic: false })).toEqual({ gast: false, entschieden: JETZT });
  });
});
