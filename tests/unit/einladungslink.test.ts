import { describe, expect, it } from "vitest";
import { einladungsPfad, TOKEN_MUSTER } from "@/lib/einladungslink";
import { randomBytes } from "node:crypto";

// Eingefügter Einladungslink → nur /einladung/<Token> (nie ein Ziel nach außen). Das Token hat das Muster der Erzeugung in src/server/teams.ts (16 Byte, base64url).
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv"; // 22 Zeichen
const HERKUNFT = "https://soccaz.example";
const ERLAUBT = [HERKUNFT, "http://localhost:3100"];
const pfad = (e: string) => einladungsPfad(e, ERLAUBT);

describe("Einladungslink: Herkunft der aktuellen Seite (Worker-App auf anderem Port als APP_URL)", () => {
  const seite = "http://127.0.0.1:3101"; // window.location.origin; APP_URL zeigt auf 3100
  const p = (e: string) => einladungsPfad(e, [seite, "http://localhost:3100"]);
  it("genau die Herkunft der Seite wird angenommen, auch neben einer APP_URL mit anderem Port", () => {
    expect(p(`${seite}/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
    expect(p(`http://localhost:3100/einladung/${TOKEN}`)).toBe(`/einladung/${TOKEN}`);
  });
  it("nur exakt gleich: anderer Host (localhost statt 127.0.0.1), anderer Port, anderes Schema, fremder Host und IP werden abgelehnt", () => {
    for (const e of [`http://localhost:3101/einladung/${TOKEN}`, `http://127.0.0.1:3102/einladung/${TOKEN}`, `https://127.0.0.1:3101/einladung/${TOKEN}`, `http://127.0.0.1/einladung/${TOKEN}`, `http://10.0.0.5:3101/einladung/${TOKEN}`, `http://evil.example/einladung/${TOKEN}`]) expect(p(e), e).toBeNull();
  });
  it("ein Token mit 21 oder 23 Zeichen ist keins (Seed und Fehlermeldung beachten das Muster)", () => {
    expect(p(`${seite}/einladung/${TOKEN.slice(1)}`)).toBeNull();
    expect(p(`${seite}/einladung/${TOKEN}x`)).toBeNull();
  });
});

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
