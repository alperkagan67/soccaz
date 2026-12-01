import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Gesperrte Seiten (TURNIER_ONLY): die Sperre wird erst zur ANFRAGEZEIT ausgewertet. Beim Build ist die Variable nicht gesetzt; entschiede der Build, rendert er die Seite hinter der Sperre vor,
// zur Laufzeit kommt "Kommt bald", die Wiederaufnahme passt nicht und jeder Aufruf schreibt eine Fehlerzeile ("Expected the resume to render ...") und sendet ein Sentry-Ereignis.
const stand = vi.hoisted(() => ({ anfrage: null as null | Promise<void>, aufrufe: [] as string[], rolle: "player" }));
vi.mock("next/server", () => ({ connection: () => (stand.aufrufe.push("connection"), stand.anfrage ?? Promise.resolve()) }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => (stand.aufrufe.push("nutzer"), { role: stand.rolle }) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/teams", () => ({ DomainError: class extends Error {} }));
import { bereichGesperrt } from "@/server/turnier-only";

const alt = process.env.TURNIER_ONLY;
beforeEach(() => Object.assign(stand, { anfrage: null, aufrufe: [], rolle: "player" }));
afterEach(() => {
  if (alt === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt;
});

describe("bereichGesperrt wartet zuerst auf die Anfrage", () => {
  it.each(["", "1"])("TURNIER_ONLY='%s': ohne Anfrage (wie beim Build) gibt es KEINE Antwort", async (wert) => {
    process.env.TURNIER_ONLY = wert;
    stand.anfrage = new Promise(() => {}); // beim Vorrendern löst connection() nie auf
    let fertig = false;
    void bereichGesperrt().then(() => (fertig = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(fertig).toBe(false);
    expect(stand.aufrufe).toEqual(["connection"]);
  });
  it("erst die Anfrage, dann die Variable: eine nach dem Aufruf gesetzte Variable zählt", async () => {
    delete process.env.TURNIER_ONLY;
    let los!: () => void;
    stand.anfrage = new Promise<void>((r) => (los = r));
    const ergebnis = bereichGesperrt();
    process.env.TURNIER_ONLY = "1"; // zur Laufzeit gesetzt
    los();
    expect(await ergebnis).toBe(true);
  });
  it("Verhalten wie bisher: aus = offen ohne Nutzerabfrage; an = gesperrt, außer für den Plattform-Admin", async () => {
    process.env.TURNIER_ONLY = "0";
    expect(await bereichGesperrt()).toBe(false);
    expect(stand.aufrufe).toEqual(["connection"]);
    process.env.TURNIER_ONLY = "1";
    expect(await bereichGesperrt()).toBe(true);
    stand.rolle = "admin";
    expect(await bereichGesperrt()).toBe(false);
  });
  it("Seiten lesen die Sperre nur über diese Funktionen, nie die Variable selbst im Seitenrumpf", () => {
    for (const f of ["src/components/BereichGate.tsx", "src/app/spiele/page.tsx", "src/app/spiele/[id]/page.tsx"]) {
      const code = readFileSync(f, "utf8");
      expect(code, f).toMatch(/await (bereichGesperrt|spielGesperrt)\(/);
      expect(code, f).not.toMatch(/turnierOnlyOn\(/);
    }
  });
});
