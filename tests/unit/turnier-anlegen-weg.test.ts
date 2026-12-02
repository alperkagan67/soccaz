import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { safeInternalPath } from "@/lib/safe-path";

// Konzept docs/ux/turnier-anlegen-weg.md: Knopf nur als Anzeige, Rückkehr über next nur zu internen Pfaden, Format des Geburtsdatums genannt.
const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("Turnier anlegen: Weg", () => {
  it("der Knopf hängt an isOrganizer oder Plattform-Admin (nur Anzeige); der Server in /app/turniere/neu entscheidet weiter selbst", () => {
    const liste = src("src/app/turniere/page.tsx");
    expect(liste).toContain("user.isOrganizer || isPlatformAdmin(user)");
    expect(liste).toContain('data-testid="turnier-anlegen"');
    expect(src("src/app/app/turniere/neu/page.tsx")).toContain('const allowed = user.isOrganizer || user.role === "admin"');
  });
  it("Geburtsdatum nennt sein Format", () => {
    expect(src("src/app/willkommen/PlayerOnboarding.tsx")).toContain("Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990");
  });
  it("das Rücksprungziel next: nur interne Pfade (Willkommen-Seite und Abschluss prüfen mit safeInternalPath)", () => {
    expect(safeInternalPath("/app/turniere/neu")).toBe("/app/turniere/neu");
    for (const boese of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/\t/evil.example"]) expect(safeInternalPath(boese), boese).toBe("/app");
    expect(src("src/app/willkommen/page.tsx")).toContain("safeInternalPath(params.next)");
    expect(src("src/lib/player-onboarding.ts")).toContain("next: safeInternalPath(w.next)");
  });
});
