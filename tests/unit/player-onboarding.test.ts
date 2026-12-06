import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BIRTH_DATE_INVALID,
  BIRTH_DATE_MISSING,
  GAST_PROFIL_FEHLER,
  GAST_PROFIL_FELD,
  PLAYER_ONBOARDING_STEPS,
  birthDateError,
  parsePlayerOnboarding,
  playerWerteAusFormData,
  validateGastProfil,
  validatePlayerAll,
  validatePlayerStep,
} from "@/lib/player-onboarding";
import { ADULT_AGE, isOldEnough, istVolljaehrig } from "@/lib/age";

// 013 v3 AC-26, Spieler-Onboarding: die EINE Prüfung für Oberfläche und Server. Feste Uhr (TODAY) macht die Datumsgrenzen reproduzierbar.
const TODAY = new Date("2026-11-23T12:00:00Z");
const ok = { name: "Alex", city: "Essen", position: "Angriff", birthDate: "1995-05-05", gastProfil: "mitglieder", terms: "on", next: "/app" };

describe("birthDateError (Fehleingabe soll kein Konto löschen)", () => {
  it.each([
    ["1995-05-05"],
    ["2000-02-29"], // Schaltjahr
    ["2026-11-23"], // heute
    ["1900-01-01"],
    ["2010-11-23"], // ein echtes Alter unter 16 ist KEIN Feldfehler (das entscheidet die Altersprüfung)
  ])("%s ist ein gültiges Datum", (v) => {
    expect(birthDateError(v, TODAY)).toBeUndefined();
  });

  it.each([
    ["2026-11-24", "morgen (keine Toleranz: sonst würde das Konto gelöscht)"],
    ["2026-11-25", "übermorgen"],
    ["2099-01-01", "Zukunft"],
    ["1899-12-31", "vor 1900"],
    ["2001-02-29", "kein Schaltjahr"],
    ["2020-02-31", "31. Februar"],
    ["2020-13-01", "Monat 13"],
    ["05.05.1995", "deutsches Format"],
    ["1995-5-5", "ohne führende Nullen"],
    ["June 5 2000", "Text"],
    ["1995-05-05T00:00:00Z", "mit Uhrzeit"],
  ])("%s wird abgewiesen (%s)", (v) => {
    expect(birthDateError(v, TODAY)).toBe(BIRTH_DATE_INVALID);
  });

  it("leer oder nur Leerzeichen: 'bitte angeben'", () => {
    expect(birthDateError("", TODAY)).toBe(BIRTH_DATE_MISSING);
    expect(birthDateError("   ", TODAY)).toBe(BIRTH_DATE_MISSING);
  });

  it("die Altersprüfung bleibt getrennt: genau 16 Jahre ist alt genug, einen Tag davor nicht", () => {
    expect(isOldEnough(new Date("2010-11-23T00:00:00Z"), TODAY)).toBe(true);
    expect(isOldEnough(new Date("2010-11-24T00:00:00Z"), TODAY)).toBe(false);
  });
});

describe("Prüfung je Schritt und gesamt", () => {
  it("ein vollständiger Satz ist in jedem Schritt und gesamt in Ordnung", () => {
    expect(validatePlayerAll(ok, TODAY)).toEqual({});
    for (const s of PLAYER_ONBOARDING_STEPS) expect(validatePlayerStep(s.id, ok, TODAY), s.id).toEqual({});
  });

  it("Schritt 'spieler': Name 2 bis 40 (getrimmt), Stadt nur aus der Liste; Fehler nur für diesen Schritt", () => {
    const bad = { ...ok, name: " a ", city: "Atlantis", position: "", birthDate: "", terms: "" };
    expect(Object.keys(validatePlayerStep("spieler", bad, TODAY)).sort()).toEqual(["city", "name"]);
    expect(validatePlayerStep("spieler", { ...ok, name: "ab" }, TODAY)).toEqual({});
    expect(validatePlayerStep("spieler", { ...ok, name: "x".repeat(41) }, TODAY).name).toBeTruthy();
    expect(validatePlayerStep("spieler", { ...ok, name: "x".repeat(40) }, TODAY)).toEqual({});
  });

  it("Schritt 'start': Position nur aus den fünf, Profil für Gäste nur ab 18 Pflicht (unter 18 nie ein Fehler)", () => {
    for (const p of ["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"]) expect(validatePlayerStep("start", { ...ok, position: p }, TODAY)).toEqual({});
    expect(Object.keys(validatePlayerStep("start", { ...ok, position: "Libero" }, TODAY))).toEqual(["position"]);
    expect(Object.keys(validatePlayerStep("start", { ...ok, gastProfil: "" }, TODAY))).toEqual(["gastProfil"]); // Pflichtwahl für alle
    expect(Object.keys(validatePlayerStep("start", { ...ok, birthDate: "2010-01-01", gastProfil: "gast" }, TODAY))).toEqual(["gastProfil"]); // unter 18: Gäste-Freigabe ungültig
  });

  it("Schritt 'alter': nur das Geburtsdatum, mit den strengen Grenzen", () => {
    expect(Object.keys(validatePlayerStep("alter", { ...ok, birthDate: "2099-01-01" }, TODAY))).toEqual(["birthDate"]);
    expect(validatePlayerStep("alter", { ...ok, birthDate: "2099-01-01" }, TODAY).birthDate).toBe(BIRTH_DATE_INVALID);
  });

  it("Schritt 'abschluss': ohne Zustimmung Feldfehler (der bestehende Text); die Zusammenfassung gibt es nicht mehr", () => {
    expect(validatePlayerStep("abschluss", { ...ok, terms: "" }, TODAY).terms).toBe("Bitte akzeptiere Datenschutz und Hausordnung.");
    expect(validatePlayerStep("abschluss", { ...ok, terms: "ja" }, TODAY).terms).toBeTruthy(); // nur "on" gilt
    expect(PLAYER_ONBOARDING_STEPS.map((s) => s.id)).not.toContain("zusammenfassung");
  });

  it("alle Fehler zusammen: je Feld einer, auch bei komplett leerer Eingabe (ohne zu werfen)", () => {
    const e = validatePlayerAll({}, TODAY);
    expect(Object.keys(e).sort()).toEqual(["birthDate", "city", "name", "position", "terms"]);
  });
});

describe("parsePlayerOnboarding", () => {
  it("liefert das geprüfte Objekt: Name getrimmt, next nur intern", () => {
    const r = parsePlayerOnboarding({ ...ok, name: "  Alex  ", next: "/lobby/abc?x=1" }, TODAY);
    expect(r).toEqual({ ok: true, input: { name: "Alex", city: "Essen", position: "Angriff", birthDate: "1995-05-05", next: "/lobby/abc?x=1", profilSicht: "mitglieder", inRanglisten: true } });
  });

  it("next: fremde und unsaubere Ziele fallen auf /app", () => {
    for (const bad of ["//evil.example", "https://evil.example", "/" + String.fromCharCode(92) + "evil", "/a" + String.fromCharCode(9) + "b", "", undefined]) {
      const r = parsePlayerOnboarding({ ...ok, ...(bad === undefined ? {} : { next: bad }) }, TODAY);
      expect(r.ok && r.input.next, String(bad)).toBe("/app");
    }
  });

  it("fehlerhafte Eingabe ergibt Feldfehler statt eines Objekts, auch Zukunftsdatum", () => {
    const r = parsePlayerOnboarding({ ...ok, birthDate: "2099-01-01" }, TODAY);
    expect(r).toEqual({ ok: false, errors: { birthDate: BIRTH_DATE_INVALID } });
  });
});

describe("Schritte und FormData", () => {
  it("Feldnamen: genau die des bisherigen Formulars, je Feld einmal; nichtSpeichern = Geburtsdatum, Zustimmung, next", () => {
    const names = PLAYER_ONBOARDING_STEPS.flatMap((s) => [...s.felder]);
    expect([...names].sort()).toEqual(["birthDate", "city", "gastProfil", "name", "next", "position", "terms"]); // gastProfil gehört in den Schritt „Dein Start“ (Paket 4c)
    expect(new Set(names).size).toBe(names.length);
    expect(PLAYER_ONBOARDING_STEPS.flatMap((s) => [...(s.nichtSpeichern ?? [])]).sort()).toEqual(["birthDate", "einladungToken", "next", "nextBasis", "terms"]); // Oberfläche-Hilfswerte (Weg nach dem Willkommen) und Zustimmung nie im Entwurf
    expect(PLAYER_ONBOARDING_STEPS.map((s) => s.id)).toEqual(["spieler", "alter", "start", "abschluss"]); // Alter VOR dem Spiel (unter 18 entfällt die Profilfrage)
  });

  it("playerWerteAusFormData nimmt nur bekannte Felder als Text; Dateien und fehlende Felder werden leer, fremde fallen weg", () => {
    const fd = new FormData();
    fd.set("name", "Alex");
    fd.set("city", "Essen");
    fd.set("isOwner", "true");
    fd.set("position", new Blob(["x"]), "x.txt");
    const w = playerWerteAusFormData(fd);
    expect(w).toEqual({ name: "Alex", city: "Essen", position: "", birthDate: "", gastProfil: "", terms: "", next: "" });
  });
});

describe("Server-Aktion (Quelltext): keine eigene Feldprüfung", () => {
  it("completeOnboardingAction ruft nur parsePlayerOnboarding; kein Schema, keine Object.fromEntries-Rohdaten", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "../../src/server/actions.ts"), "utf8");
    const body = /export async function completeOnboardingAction[\s\S]*?\n}\n/.exec(src)?.[0] ?? "";
    expect(body).toContain("parsePlayerOnboarding(playerWerteAusFormData(formData))");
    expect(body).not.toMatch(/onboardingSchema|Object\.fromEntries|zodToState/);
    expect(body.indexOf("requireLoggedIn")).toBeLessThan(body.indexOf("parsePlayerOnboarding"));
    expect(body).toContain("isOldEnough(birth)"); // die Altersprüfung bleibt
    // gleichzeitige Absendungen: Einrichten UND Löschen nur, solange onboarded_at leer ist (deterministischer Beleg; der Wettlauf-Test in der Integration deckt es nur wahrscheinlich auf)
    expect(body.split("isNull(users.onboardedAt)").length - 1).toBe(2);
    expect(body).toContain("db.delete(users).where(and(eq(users.id, user.id), isNull(users.onboardedAt)))");
    expect(body).toContain(".where(and(eq(users.id, user.id), isNull(users.onboardedAt))) // nur einmal");
  });
});

// Profil für Gäste sichtbar (Variante B): Wahl im Willkommen nur ab 18, ausdrücklich, nichts vorausgewählt; darunter keine Wahl; das Alter wird nie gespeichert.
describe("istVolljaehrig (reine Funktion, dieselbe in Oberfläche und Server)", () => {
  it("genau 18 am Geburtstag ja, einen Tag davor nein; ungültig, leer, Zukunft: nein (fail closed)", () => {
    expect(ADULT_AGE).toBe(18);
    expect(istVolljaehrig("2008-11-23", TODAY)).toBe(true);
    expect(istVolljaehrig("2008-11-24", TODAY)).toBe(false);
    for (const v of ["", "   ", undefined, null, "05.05.1995", "2026-12-01", "2001-02-29", "2099-01-01"]) expect(istVolljaehrig(v, TODAY), String(v)).toBe(false);
  });
});

describe("Sichtbarkeits-Wahl (validateGastProfil, GAST_PROFIL_FELD)", () => {
  it("Pflichtwahl für alle: ohne Wahl und mit fremdem Wert Fehler nur an gastProfil; privat, mitglieder und (ab 18) gast sind in Ordnung", () => {
    for (const v of ["", "vielleicht", "JA", "on", "ja", "nein"]) expect(validateGastProfil({ ...ok, gastProfil: v }, TODAY), v).toEqual({ gastProfil: GAST_PROFIL_FEHLER });
    for (const v of ["privat", "mitglieder", "gast"]) expect(validateGastProfil({ ...ok, gastProfil: v }, TODAY), v).toEqual({});
    expect(Object.keys(validatePlayerAll({ ...ok, gastProfil: "" }, TODAY))).toEqual(["gastProfil"]);
  });
  it("unter 18 (aber mindestens 16): auch hier Pflichtwahl, aber 'gast' ist ungültig", () => {
    const jung = { ...ok, birthDate: "2009-05-05" }; // 17
    expect(istVolljaehrig(jung.birthDate, TODAY)).toBe(false);
    for (const v of ["", "gast"]) expect(validatePlayerAll({ ...jung, gastProfil: v }, TODAY), v).toEqual({ gastProfil: GAST_PROFIL_FEHLER });
    for (const v of ["privat", "mitglieder"]) {
      expect(validatePlayerAll({ ...jung, gastProfil: v }, TODAY), v).toEqual({});
      const r = parsePlayerOnboarding({ ...jung, gastProfil: v }, TODAY);
      expect(r.ok && r.input.profilSicht, v).toBe(v);
      expect(r.ok && r.input.inRanglisten, "unter 18: nicht in den Ranglisten").toBe(false);
    }
  });
  it("ab 18: die Wahl wird übernommen, in den Ranglisten an; ein Fehler im Geburtsdatum meldet nur das Datum", () => {
    for (const v of ["privat", "mitglieder", "gast"] as const) {
      const r = parsePlayerOnboarding({ ...ok, gastProfil: v }, TODAY);
      expect(r.ok && r.input.profilSicht, v).toBe(v);
      expect(r.ok && r.input.inRanglisten, v).toBe(true);
    }
    expect(Object.keys(validatePlayerAll({ ...ok, birthDate: "2099-01-01", gastProfil: "" }, TODAY))).toEqual(["birthDate"]);
  });
  it("das Eingabeobjekt trägt nur Wahl und Ranglisten-Flag, kein Alter", () => {
    const r = parsePlayerOnboarding(ok, TODAY);
    expect(r.ok && Object.keys(r.input).sort()).toEqual(["birthDate", "city", "inRanglisten", "name", "next", "position", "profilSicht"]);
    expect(GAST_PROFIL_FELD).toBe("gastProfil");
  });
});
