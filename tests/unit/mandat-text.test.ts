import { describe, expect, it } from "vitest";
import { MANDATE_TEXT } from "@/server/payments/card-setup";

// Backlog 651: sichtbar überall „Socaz“. Nur der Markenname ändert sich, der übrige Wortlaut bleibt wie zuvor.
describe("Mandatstext (Karte hinterlegen)", () => {
  it("nennt die Marke Socaz, nicht Soccaz", () => {
    expect(MANDATE_TEXT.startsWith("Ich erlaube Socaz, ")).toBe(true);
    expect(MANDATE_TEXT).not.toContain("Soccaz");
  });
  it("übriger Wortlaut unverändert (48 Stunden, nichts vor Feststehen abgebucht)", () => {
    expect(MANDATE_TEXT).toBe(
      "Ich erlaube Socaz, meine hinterlegte Karte für meinen Anteil an den Spielen, für die ich mich anmelde, zu belasten. Abgebucht wird erst, wenn der Anteil feststeht (48 Stunden vor Anstoß, bei kürzerem Vorlauf sofort). Bis dahin wird nichts abgebucht.",
    );
  });
});
