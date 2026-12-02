import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Backlog 303 und 304 (Erstnutzer-Tests): Nutzer sehen keine Namen von Umgebungsvariablen. Geprüft werden die Texte in Anführungszeichen und der JSX-Text der beiden Seiten
// (die Variable selbst darf im Code vorkommen, z. B. process.env.AUTH_GOOGLE_ID).
const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const VARIABLE = /[A-Z]{3,}_[A-Z_]{2,}/;
const sichtbar = (code: string) => [...code.matchAll(/"([^"\n]{12,})"/g)].map((m) => m[1]).concat([...code.matchAll(/>([^<>{}\n]{12,})</g)].map((m) => m[1]));

describe("Sichtbare Texte ohne Variablennamen", () => {
  it.each(["src/app/anmelden/page.tsx", "src/app/kontakt/page.tsx"])("%s: kein Name einer Umgebungsvariablen in Anführungszeichen oder JSX-Text", (f) => {
    expect(sichtbar(src(f)).filter((t) => VARIABLE.test(t))).toEqual([]);
  });
  it("Kontaktseite: Satz ohne Einstellungsname", () => {
    expect(src("src/app/kontakt/page.tsx")).toContain("Die Kontaktadresse wird noch eingetragen.");
  });
  it("Anmeldeseite: der Dev-Hinweis erscheint nur außerhalb der Produktion (NODE_ENV), dort bleibt der neutrale Text", () => {
    const code = src("src/app/anmelden/page.tsx");
    expect(code).toMatch(/const isDev = process\.env\.NODE_ENV !== "production"/);
    expect(code).toMatch(/isDev\s*\?\s*"Google-Login ist hier nicht eingerichtet\. Zum Ausprobieren melde dich unten mit dem Dev-Login an\."\s*:\s*t\("signin\.unavailable"\)/);
  });
});
