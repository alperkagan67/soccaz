import { describe, expect, it } from "vitest";
import { einladungsPfad, TOKEN_MUSTER } from "@/lib/einladungslink";
import { randomBytes } from "node:crypto";

// Eingefügter Einladungslink → nur /einladung/<Token> (nie ein Ziel nach außen). Das Token hat das Muster der Erzeugung in src/server/teams.ts (16 Byte, base64url).
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv"; // 22 Zeichen
const HERKUNFT = "https://soccaz.example";
const ERLAUBT = [HERKUNFT, "http://localhost:3100"];
const pfad = (e: string) => einladungsPfad(e, ERLAUBT);

describe("Einladungslink: gültige Eingaben", () => {
  it("das Muster passt auf echt erzeugte Tokens (16 Byte, base64url)", () => {
    for (let i = 0; i < 200; i++) expect(TOKEN_MUSTER.test(randomBytes(16).toString("base64url"))).toBe(true);
  });
  it("vollständige Adresse der eigenen Herkunft", () => {
    expect(pfad(`${HERKUNFT}/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
    expect(pfad(`http://localhost:3100/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
  });
  it("nur der Pfad, mit und ohne letzten Schrägstrich", () => {
    expect(pfad(`/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
    expect(pfad(`/einladung/${TOKEN}/`)).toBe(`/einladung/${TOKEN}`);
  });
  it("Leerzeichen und Zeilenumbruch außen (vom Einfügen aus WhatsApp) werden abgeschnitten, Groß- und Kleinschreibung des Protokolls ist egal", () => {
    expect(pfad(`  ${HERKUNFT}/einladung/${TOKEN}\n`)).toBe(`/einladung/${TOKEN}`);
    expect(pfad(`HTTPS://SOCCAZ.EXAMPLE/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
  });
  it("das Ergebnis ist immer der aus dem Token gebaute Pfad, nie die Eingabe", () => {
    const e = `${HERKUNFT}/einladung/${TOKEN}/`;
    expect(pfad(e)).not.toBe(e);
    expect(pfad(e)?.startsWith("/einladung/")).toBe(true);
  });
});

describe("Einladungslink: böse und falsche Eingaben ergeben null", () => {
  const boese: [string, string][] = [
    ["leer", ""],
    ["nur Leerraum", "   \n "],
    ["protokollrelativ (Open Redirect)", `//evil.example/einladung/${TOKEN}`],
    ["protokollrelativ mit Schrägstrichen", `///evil.example/einladung/${TOKEN}`],
    ["javascript:", `javascript:alert(1)//einladung/${TOKEN}`],
    ["javascript: mit Pfad der eigenen Herkunft", `javascript://soccaz.example/einladung/${TOKEN}%0Aalert(1)`],
    ["data:", `data:text/html,<script>alert(1)</script>`],
    ["ftp:", `ftp://soccaz.example/einladung/${TOKEN}`],
    ["fremder Host", `https://evil.example/einladung/${TOKEN}`],
    ["fremder Host mit eigener Herkunft als Unterpfad", `https://evil.example/https://soccaz.example/einladung/${TOKEN}`],
    ["eigener Host als Benutzername", `https://soccaz.example@evil.example/einladung/${TOKEN}`],
    ["Zugangsdaten in der Adresse", `https://user:pass@soccaz.example/einladung/${TOKEN}`],
    ["Unterdomäne der eigenen Herkunft", `https://evil.soccaz.example/einladung/${TOKEN}`],
    ["Hostname mit angehängter Domäne", `https://soccaz.example.evil.example/einladung/${TOKEN}`],
    ["anderer Port", `https://soccaz.example:8443/einladung/${TOKEN}`],
    ["anderes Protokoll derselben Herkunft (http statt https)", `http://soccaz.example/einladung/${TOKEN}`],
    ["Rückwärtsschrägstrich", `/\\evil.example/einladung/${TOKEN}`],
    ["Rückwärtsschrägstrich im Pfad", `/einladung\\${TOKEN}`],
    ["Rückwärtsschrägstrich nach dem Host", `${HERKUNFT}\\einladung/${TOKEN}`],
    ["Leerzeichen mitten im Text", `${HERKUNFT}/einladung/${TOKEN} x`],
    ["Tabulator mitten im Text", `${HERKUNFT}/einladung/\t${TOKEN}`],
    ["Zeilenumbruch mitten im Text", `${HERKUNFT}/einladung/${TOKEN}\n/evil`],
    ["Nullzeichen", `${HERKUNFT}/einladung/${TOKEN}\u0000`],
    ["Pfad-Trick ..", `${HERKUNFT}/einladung/../einladung/${TOKEN}`],
    ["Pfad-Trick .. am Anfang", `${HERKUNFT}/x/../einladung/${TOKEN}`],
    ["Pfad-Trick ./", `${HERKUNFT}/./einladung/${TOKEN}`],
    ["Pfad-Trick .. nur als Pfad", `/einladung/../${TOKEN}`],
    ["Prozentcodierung im Token", `/einladung/%41bCdEfGhIjKlMnOpQrStUv`],
    ["Prozentcodierter Schrägstrich", `/einladung%2F${TOKEN}`],
    ["Abfrage angehängt", `${HERKUNFT}/einladung/${TOKEN}?next=https://evil.example`],
    ["Anker angehängt", `${HERKUNFT}/einladung/${TOKEN}#x`],
    ["falscher Pfad", `${HERKUNFT}/turniere/${TOKEN}`],
    ["Pfad ohne Token", `${HERKUNFT}/einladung/`],
    ["Pfad ohne Token und Schrägstrich", `${HERKUNFT}/einladung`],
    ["Token zu kurz", `${HERKUNFT}/einladung/${TOKEN.slice(0, 21)}`],
    ["Token zu lang", `${HERKUNFT}/einladung/${TOKEN}X`],
    ["Token mit fremdem Zeichen", `${HERKUNFT}/einladung/${TOKEN.slice(0, 21)}!`],
    ["Token mit Punkt", `${HERKUNFT}/einladung/${TOKEN.slice(0, 21)}.`],
    ["unterer Pfad nach dem Token", `${HERKUNFT}/einladung/${TOKEN}/mehr`],
    ["nur das Token (kein Pfad)", TOKEN],
    ["Pfad ohne führenden Schrägstrich", `einladung/${TOKEN}`],
    ["viel zu lang", `${HERKUNFT}/einladung/${TOKEN}${"a".repeat(400)}`],
    ["Text ohne Adresse", "Hier ist der Link, den mein Captain geschickt hat"],
  ];
  for (const [name, eingabe] of boese) it(name, () => expect(pfad(eingabe)).toBeNull());
  it("ohne erlaubte Herkunft nimmt eine vollständige Adresse nichts an (nur der reine Pfad)", () => {
    expect(einladungsPfad(`${HERKUNFT}/einladung/${TOKEN}`, [])).toBeNull();
    expect(einladungsPfad(`${HERKUNFT}/einladung/${TOKEN}`, [undefined, null, "kein-url"])).toBeNull();
    expect(einladungsPfad(`/einladung/${TOKEN}`, [])).toBe(`/einladung/${TOKEN}`);
  });
});
