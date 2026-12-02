import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateParts } from "@/components/ui/DateParts";

// Geburtsdatum in drei Feldern (Backlog 347): Markup, zugängliche Namen (ein Locator auf "Geburtsdatum" trifft genau EIN Feld), Autofill, Zifferntastatur.
const html = (props: Partial<Parameters<typeof DateParts>[0]> = {}) => renderToStaticMarkup(createElement(DateParts, { value: "", onChangeAction: () => undefined, ...props }));

describe("DateParts: Markup", () => {
  it("ein fieldset mit legend Geburtsdatum und drei Zifferfeldern mit Autofill bday-day, bday-month, bday-year", () => {
    const m = html();
    expect(m).toMatch(/<fieldset[^>]*data-field="birthDate"/);
    expect(m).toMatch(/<legend[^>]*>[\s\S]*Geburtsdatum[\s\S]*Pflichtfeld/);
    expect(m.match(/inputmode="numeric"/gi)).toHaveLength(3); // HTML-Attribute sind nicht groß-/kleinschreibungsabhängig (React schreibt inputMode)
    for (const a of ["bday-day", "bday-month", "bday-year"]) expect(m.toLowerCase()).toContain(`autocomplete="${a}"`);
  });

  it("genau EIN Eingabefeld trägt 'Geburtsdatum' im zugänglichen Namen (aria-label am Tag-Feld); Monat und Jahr heißen nur Monat und Jahr", () => {
    const m = html();
    const namen = [...m.matchAll(/aria-label="([^"]+)"/g)].map((x) => x[1]);
    expect(namen).toEqual(["Geburtsdatum, Tag"]);
    const labels = [...m.matchAll(/<label[^>]*>([^<]+)<\/label>/g)].map((x) => x[1]);
    expect(labels).toEqual(["Tag", "Monat", "Jahr"]);
    expect(labels.filter((l) => /Geburtsdatum/.test(l))).toHaveLength(0);
  });

  it("ohne Fehler keine Fehlerzeile und kein aria-invalid; der Format-Hinweis steht am Feld", () => {
    const m = html({ hint: "Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990." });
    expect(m).not.toContain('role="alert"');
    expect(m).not.toContain('aria-invalid="true"');
    expect(m).toContain("Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990.");
  });

  it("mit Fehler: Klartext in role=alert und aria-invalid am ersten fehlerhaften Feld (Fokusziel des Assistenten)", () => {
    const m = html({ value: "", error: "Bitte gib dein Geburtsdatum an." });
    expect(m).toContain('role="alert"');
    expect(m).toContain("Bitte gib dein Geburtsdatum an.");
    expect(m.match(/aria-invalid="true"/g)).toHaveLength(1);
    expect(m).toMatch(/<input[^>]*aria-label="Geburtsdatum, Tag"[^>]*aria-invalid="true"|<input[^>]*aria-invalid="true"[^>]*aria-label="Geburtsdatum, Tag"/);
  });

  it("Pflichtfeld steht mit Leerzeichen und Abstand neben der Beschriftung; Felder zeigen einen Fehler als kräftigen Rand (aria-invalid) und scrollen über die untere Navigation", () => {
    const m = html();
    const start = m.indexOf("<legend");
    const legende = m.slice(m.indexOf(">", start) + 1, m.indexOf("</legend>"));
    expect(legende.split("<")[0] + [...legende.matchAll(/>([^<]+)</g)].map((x) => x[1]).join("")).toBe("Geburtsdatum Pflichtfeld");
    expect(legende).toContain("ml-1");
    expect(m).toContain("aria-invalid:!border-2");
    expect(html({ error: "x" })).toContain("scroll-mb-24");
  });

  it("gültiges Datum aus dem Anfangswert: Datum in Worten ohne Alter, kein Unter-16-Hinweis", () => {
    const m = html({ value: "1995-05-05" });
    expect(m).toContain("Geboren am 5. Mai 1995");
    expect(m).not.toMatch(/Jahre alt/);
    expect(m).not.toContain('data-testid="unter-16-hinweis"');
  });

  it("zu junges Datum: Unter-16-Hinweis vor dem Absenden", () => {
    const jung = `${new Date().getUTCFullYear() - 5}-05-05`;
    const m = html({ value: jung });
    expect(m).toContain('data-testid="unter-16-hinweis"');
    expect(m).toContain("Socaz ist ab 16");
  });
});
