import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APPLE_ABWEISUNG, APPLE_KEINE_EMAIL } from "@/lib/apple-login";

// Wächter für die Verdrahtung der Apple-Anmeldung (Auth.js lässt sich unter Vitest nicht starten, darum Quelltext-Prüfung der Schutzstellen)
const src = (p: string) => readFileSync(p, "utf8");

describe("src/auth.ts: Apple nur hinter dem Schalter, Zuordnung nur über den sub", () => {
  const auth = src("src/auth.ts");
  it("Provider nur bei appleAn; Cookies nur über appleCookies; signIn lehnt Apple ohne Schalter ab", () => {
    expect(auth).toContain("const appleAn = appleLoginEnabled(process.env);");
    expect(auth).toMatch(/\.\.\.\(appleAn\s*\?\s*\[\s*Apple\(/);
    expect(auth).toContain("appleCookies(process.env,");
    expect(auth).toMatch(/provider === "apple"\) \{\s*if \(!appleAn\) return false;/);
  });
  it("Konto-Zuordnung nur über anmeldenMitApple (kein upsertUser per E-Mail für Apple); Abweisung führt auf /anmelden mit Hinweis", () => {
    const block = auth.slice(auth.indexOf('provider === "apple") {'), auth.indexOf('provider === "google"'));
    expect(block).toContain("anmeldenMitApple(");
    expect(block).not.toContain("upsertUser");
    expect(block).toContain("/anmelden?fehler=apple_email");
    expect(block).toContain("/anmelden?fehler=apple_keine_email");
  });
  it("jwt setzt bei Apple die kanonische Konto-E-Mail über apple_id", () => {
    expect(auth).toMatch(/account\?\.provider === "apple" && account\.providerAccountId[\s\S]*eq\(users\.appleId, account\.providerAccountId\)[\s\S]*token\.email = a\.email/);
  });
  it("email_verified wird an den Dienst weitergegeben; jwt ist fail closed (kein Konto: Fehler statt roher Apple-E-Mail)", () => {
    expect(auth).toContain("emailVerified: p.email_verified");
    expect(auth).toContain("if (!a) throw new Error(");
    expect(auth.indexOf("if (!a) throw new Error(")).toBeLessThan(auth.indexOf("token.email = a.email;"));
  });
  it("keine automatische Zusammenführung: der Apple-Zweig setzt nie google_id und legt nichts über die E-Mail an", () => {
    expect(auth.slice(auth.indexOf('provider === "apple") {'), auth.indexOf('provider === "google"'))).not.toMatch(/googleId|\.update\(users\)/);
  });
});

describe("Anmeldeseite und Texte", () => {
  const seite = src("src/app/anmelden/page.tsx");
  it("Apple-Knopf nur bei appleLoginEnabled; ohne Schalter kein Wort Apple in der Seite", () => {
    expect(seite).toContain("const hasApple = appleLoginEnabled(process.env);");
    expect(seite).toMatch(/\{hasApple && \(\s*<form/);
    // Der Zweig für den neuen Look (hinter look_start_enabled) reicht dieselbe Entscheidung nur durch; er wird eigens geprüft (nächster Test)
    const ohneLook = seite.replace(/\n  \/\/ Neuer Look[\s\S]*?\n  \}\n\n  return \(/, "\n  return (");
    expect(ohneLook.length).toBeLessThan(seite.length);
    const ohneApple = ohneLook.replace(/\{hasApple && \([\s\S]*?\n      \)\}\n/, "").replace(/\{fehler === "apple_[a-z_]+" && \([\s\S]*?\n      \)\}\n/g, "");
    expect(ohneApple.match(/apple/gi)?.length ?? 0, "verbleibende Treffer außerhalb der geschützten Blöcke: nur Bezeichner").toBeLessThanOrEqual(6);
  });
  it("Look-Variante: Apple nur über dieselbe Entscheidung (hasApple), die Aktion bleibt in page.tsx, die Oberfläche zeigt den Knopf nur mit hatApple", () => {
    expect(seite).toContain("hatApple={hasApple}");
    expect(seite).toContain('anmelden.bind(null, "apple")');
    const look = src("src/app/anmelden/AnmeldenLook.tsx");
    expect(look).toMatch(/\{hatApple && \(\s*<form action=\{appleAktion\}>/);
    expect(look).not.toMatch(/signIn|"use server"/); // keine Auth-Logik in der Oberfläche
  });
  it("i18n-Hinweistexte stimmen mit den Konstanten überein (Abweisung ohne E-Mail-Adresse)", () => {
    const i18n = src("src/lib/i18n.ts");
    expect(i18n).toContain(`"signin.appleEmail": "${APPLE_ABWEISUNG}"`);
    expect(i18n).toContain(`"signin.appleKeineEmail": "${APPLE_KEINE_EMAIL}"`);
  });
});

describe("Willkommen: Platzhalter-Name wird nicht vorbelegt", () => {
  it("defaultName leer, wenn der Name der Platzhalter ist", () => {
    expect(src("src/app/willkommen/page.tsx")).toContain('defaultName={user.appleId !== null && user.name === APPLE_NAME_PLATZHALTER ? "" : user.name}');
  });
});
