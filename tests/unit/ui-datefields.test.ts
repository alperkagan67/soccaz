import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateField } from "@/components/ui/DateField";
import { DateTimeField } from "@/components/ui/DateTimeField";
import { TimeField } from "@/components/ui/TimeField";

// Backlog 347 Phase 2: Termin-Felder einheitlich (Label, Hinweis, Pflichtwort, Fehler am Feld, 15-Minuten-Raster); natives Feld bleibt.
const dt = (p: Partial<Parameters<typeof DateTimeField>[0]> = {}) => renderToStaticMarkup(createElement(DateTimeField, { name: "startsAt", label: "Anstoß", ...p }));
const d = (p: Partial<Parameters<typeof DateField>[0]> = {}) => renderToStaticMarkup(createElement(DateField, { name: "day", label: "Tag", ...p }));
const t = (p: Partial<Parameters<typeof TimeField>[0]> = {}) => renderToStaticMarkup(createElement(TimeField, { name: "from", label: "Von", ...p }));

describe("DateTimeField", () => {
  it("natives datetime-local mit Raster 900 (15 Minuten) als Standard, Hinweis Zeitzone, Label am Feld", () => {
    const m = dt();
    expect(m).toContain('type="datetime-local"');
    expect(m).toContain('step="900"');
    expect(m).toContain("Uhrzeit in deutscher Zeit");
    expect(m).toMatch(/<label[^>]*for="field-startsAt"/);
  });
  it("ein eigenes Raster und die Grenzen in Worten", () => {
    const m = dt({ step: 60, min: "2030-01-05T10:00", required: true });
    expect(m).toContain('step="60"');
    expect(m).toContain("Frühestens");
    expect(m).toContain("Pflichtfeld");
    expect(m).toContain('aria-required="true"');
  });
});

describe("DateField", () => {
  it("natives date, Hinweis Tag, Monat und Jahr, früheste Grenze in Worten (Wochentag und Monat ausgeschrieben)", () => {
    const m = d({ min: "2030-01-05" });
    expect(m).toContain('type="date"');
    expect(m).toContain("Tag, Monat und Jahr");
    expect(m).toContain("Frühestens");
    expect(m).toContain("Januar 2030");
    expect(m).toContain('min="2030-01-05"');
  });
  it("Pflichtfeld: Pflichtwort, required und aria-required; Fehler am Feld mit aria-invalid und role=alert", () => {
    const m = d({ required: true, error: "Bitte wähle einen Tag." });
    expect(m).toContain("Pflichtfeld");
    expect(m).toContain('aria-invalid="true"');
    expect(m).toContain('role="alert"');
    expect(m).toContain("Bitte wähle einen Tag.");
    expect(m).toMatch(/aria-describedby="[^"]*field-day-hint[^"]*field-day-error|aria-describedby="[^"]*field-day-error[^"]*field-day-hint/);
  });
  it("ohne Grenzen nur das Format als Hinweis", () => {
    const m = d();
    expect(m).not.toContain("Frühestens");
    expect(m).not.toContain("Spätestens");
  });
});

describe("TimeField", () => {
  it("natives time mit Raster 900, Hinweis nennt Zeitzone und Raster", () => {
    const m = t();
    expect(m).toContain('type="time"');
    expect(m).toContain('step="900"');
    expect(m).toContain("Uhrzeit in deutscher Zeit, in 15-Minuten-Schritten");
  });
  it("Startwert, Pflicht und Fehler", () => {
    const m = t({ value: "19:15", required: true, error: "Bitte gib eine Uhrzeit an." });
    expect(m).toContain('value="19:15"');
    expect(m).toContain("Pflichtfeld");
    expect(m).toContain("Bitte gib eine Uhrzeit an.");
  });
});

describe("alle drei: gleiche Bedienung", () => {
  it("jedes Feld trägt die Klassen für 44 px Höhe, Fokus und volle Breite (FIELD_CONTROL)", () => {
    for (const m of [dt(), d(), t()]) expect(m).toMatch(/class="field ui-focus w-full min-w-0 max-w-full text-base"/);
  });
});
