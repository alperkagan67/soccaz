import { describe, expect, it } from "vitest";
import { ABSICHT_LAUFZEIT_S, ABSICHT_PFAD, absichtGueltig, absichtWert, tokenAusText } from "@/lib/einladung-absicht";

// Absichts-Cookie für den Einladungslink: Parser, Signatur, Ablauf, Manipulation. Reine Funktionen, Zeit und Schlüssel von außen.
const TOKEN = "t".repeat(11) + "u".repeat(11); // 22 Zeichen base64url wie createInvite (zur Laufzeit gebildet, kein Schlüssel-Literal)
const ANDERER = "a".repeat(11) + "b".repeat(11);
const KEY = "k".repeat(40); // Test-Schlüssel, zur Laufzeit gebildet
const JETZT = 1_800_000_000_000;

describe("tokenAusText", () => {
  it("nacktes Token, Link mit Domain, relativer Pfad, mit Abschluss-Schrägstrich, Frage und Anker", () => {
    expect(tokenAusText(TOKEN)).toBe(TOKEN);
    expect(tokenAusText(`  ${TOKEN}\n`)).toBe(TOKEN);
    expect(tokenAusText(`https://socaz.example/einladung/${TOKEN}`)).toBe(TOKEN);
    expect(tokenAusText(`http://localhost:3100/einladung/${TOKEN}/`)).toBe(TOKEN);
    expect(tokenAusText(`https://x.example/einladung/${TOKEN}?utm=1#a`)).toBe(TOKEN);
    expect(tokenAusText(`/einladung/${TOKEN}`)).toBe(TOKEN);
  });
  it("böse Eingaben ergeben null (kein Eval, kein fremdes Schema, keine Pfadtricks)", () => {
    for (const böse of [
      "", "   ", undefined, null, 42, {}, [],
      "javascript:alert(1)", `javascript:/einladung/${TOKEN}`, `data:text/html,/einladung/${TOKEN}`, `file:///einladung/${TOKEN}`,
      `//evil.example/einladung/${TOKEN}`, `https://x.example/einladung/${TOKEN}/../x`, `https://x.example/andere/${TOKEN}`, `https://x.example/einladung/${TOKEN}extra`,
      `https://x.example/einladung/kurz`, "kurz", TOKEN + "A", TOKEN.slice(1),
      `${TOKEN} ${TOKEN}`, `${TOKEN}\u0000`, `https://x.example/einladung/${TOKEN}\n/x`, "a".repeat(5000), `https://x.example/einladung/${"A".repeat(2000)}`,
      "https://", "http://[", "%2Feinladung%2F" + TOKEN, `https://x.example/einladung/${TOKEN.replace("t", "%74")}`,
    ]) expect(tokenAusText(böse as unknown), String(böse)).toBeNull();
  });
});

describe("Absichts-Cookie", () => {
  it("Pfad \"/\": die Server-Aktion des Willkommens (POST /willkommen) rendert die Weiterleitung auf die Einladung und braucht das Cookie dort (Befund Erstnutzer 4c)", () => {
    expect(ABSICHT_PFAD).toBe("/");
  });
  it("passender Wert ist für genau diesen Token gültig", () => {
    const wert = absichtWert(TOKEN, JETZT, KEY)!;
    expect(wert.split(".")).toHaveLength(3);
    expect(wert.startsWith(`${TOKEN}.`)).toBe(true);
    expect(absichtGueltig(wert, TOKEN, JETZT, KEY)).toBe(true);
    expect(absichtGueltig(wert, TOKEN, JETZT + 60_000, KEY)).toBe(true);
  });
  it("anderer Token, anderer Schlüssel, fehlender Wert: nicht gültig (an den Token gebunden)", () => {
    const wert = absichtWert(TOKEN, JETZT, KEY)!;
    expect(absichtGueltig(wert, ANDERER, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(wert, TOKEN, JETZT, KEY + "x")).toBe(false);
    expect(absichtGueltig(undefined, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig("", TOKEN, JETZT, KEY)).toBe(false);
  });
  it("Ablauf: nach 30 Minuten ungültig, kurz davor noch gültig", () => {
    const wert = absichtWert(TOKEN, JETZT, KEY)!;
    expect(ABSICHT_LAUFZEIT_S).toBe(1800);
    expect(absichtGueltig(wert, TOKEN, JETZT + ABSICHT_LAUFZEIT_S * 1000 - 1, KEY)).toBe(true);
    expect(absichtGueltig(wert, TOKEN, JETZT + ABSICHT_LAUFZEIT_S * 1000 + 1, KEY)).toBe(false);
  });
  it("Manipulation: Ablauf verlängert, Signatur getauscht, Teile fehlen oder überzählig: nicht gültig", () => {
    const [t, ablauf, sig] = absichtWert(TOKEN, JETZT, KEY)!.split(".");
    expect(absichtGueltig(`${t}.${Number(ablauf) + 3_600_000}.${sig}`, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(`${t}.${ablauf}.${sig.slice(0, -1)}A`, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(`${t}.${ablauf}`, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(`${t}.${ablauf}.${sig}.x`, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(`${t}.abc.${sig}`, TOKEN, JETZT, KEY)).toBe(false);
    expect(absichtGueltig(`${t}.${ablauf}.`, TOKEN, JETZT, KEY)).toBe(false);
  });
  it("ein sehr weit in der Zukunft signierter Wert gilt nicht (Obergrenze der Laufzeit)", () => {
    // mit demselben Schlüssel selbst gebildet: Ablauf nach einem Tag
    const lang = absichtWert(TOKEN, JETZT + 86_400_000, KEY)!;
    expect(absichtGueltig(lang, TOKEN, JETZT, KEY)).toBe(false);
  });
  it("fail closed: ohne oder mit zu kurzem Schlüssel entsteht kein Wert und nichts gilt", () => {
    expect(absichtWert(TOKEN, JETZT, undefined)).toBeNull();
    expect(absichtWert(TOKEN, JETZT, "")).toBeNull();
    expect(absichtWert(TOKEN, JETZT, "kurz")).toBeNull();
    const wert = absichtWert(TOKEN, JETZT, KEY)!;
    expect(absichtGueltig(wert, TOKEN, JETZT, undefined)).toBe(false);
    expect(absichtGueltig(wert, TOKEN, JETZT, "kurz")).toBe(false);
  });
  it("ungültiger Token wird nie signiert", () => {
    expect(absichtWert("kurz", JETZT, KEY)).toBeNull();
    expect(absichtWert(`${TOKEN}.x`, JETZT, KEY)).toBeNull();
  });
});
