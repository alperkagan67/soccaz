import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { translator, type Locale } from "@/lib/i18n";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

// Startseite und /app in beiden Betriebsarten: TURNIER_ONLY aus = wie bisher, an = nur Turniere. Dazu Zahlungen AUS/AN: bei AUS keine Zahlungsaussage ("Eintritt pro Spieler").
const stand = vi.hoisted(() => ({ locale: "de" as "de" | "en", aus: true, abfragen: 0 }));
vi.mock("@/server/suche-assistent", () => ({ sucheAssistentAn: async () => false })); // Schalter AUS: kein Datenbankzugriff im Unit-Test
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ locale: stand.locale, t: translator(stand.locale) }), getLocale: async () => stand.locale }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => stand.aus }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => null }));
vi.mock("@/server/sponsors", () => ({ activeSponsors: async () => [] }));
vi.mock("@/server/pricing", () => ({ priceFor: async () => ({ priceCents: 8000 }) }));
vi.mock("@/db", () => ({ db: { execute: async () => (stand.abfragen++, { rows: [{ teams: 2, players: 12, games: 0 }] }) } }));
vi.mock("@/components/BoardSection", () => ({ BoardSection: () => null }));
vi.mock("@/components/MyGames", () => ({ MyGames: () => null }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => false })); // der Look hat eigene Tests (look-start.test.ts); hier gilt die bisherige Startseite
vi.mock("@/app/app/turniere/neu/anzeige-font", () => ({ anzeige: { variable: "" } })); // next/font/local gibt es nur im Next-Build

import manifest from "@/app/manifest";
import Home from "@/app/page";
import { GameModes } from "@/components/GameModes";
import { HowItWorks } from "@/components/HowItWorks";
import { seitenMeta } from "@/lib/seiten-meta";

const alt = process.env.TURNIER_ONLY;
beforeEach(() => Object.assign(stand, { locale: "de", aus: true, abfragen: 0 }));
afterEach(() => {
  if (alt === undefined) delete process.env.TURNIER_ONLY;
  else process.env.TURNIER_ONLY = alt;
});
const betrieb = (an: boolean) => {
  process.env.TURNIER_ONLY = an ? "1" : "0";
};
/** Sichtbarer Text ohne Tags. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");

const ALT_META = { title: "Socaz – Hallenfußball. Gegner finden. Spielen.", description: "Finde Gegner für Hallenfußball in NRW: Team gründen, Spieler einladen, Spiel ausmachen, Anstoß." };
const KARTE_ALT = "Mehrere Teams, K.-o.-System, Eintritt pro Spieler. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.";

describe("Meta-Texte und Manifest je Betriebsart", () => {
  it("aus: Titel und Beschreibung wie bisher, in jeder Sprache", async () => {
    betrieb(false);
    for (const l of ["de", "en"] as Locale[]) expect(seitenMeta(l)).toEqual(ALT_META);
    const m = await manifest();
    expect(m.description).toBe(ALT_META.description);
    expect((m.shortcuts ?? []).map((s) => s.url)).toEqual(["/matchmaking", "/spiele", "/app"]);
  });
  it("an: nur Turniere (de und en), kein 'Gegner'", async () => {
    betrieb(true);
    expect(seitenMeta("de")).toEqual({ title: "Socaz – Hallenfußball. Turniere spielen.", description: "Hallenfußball-Turniere in NRW: Team gründen, Spieler einladen, zum Turnier anmelden." });
    expect(seitenMeta("en").title).toBe("Socaz – Indoor football. Play tournaments.");
    expect(seitenMeta("en").description).toContain("tournaments");
    const m = await manifest();
    expect(m.description).toBe(seitenMeta("de").description);
    expect((m.shortcuts ?? []).map((s) => s.url)).toEqual(["/turniere", "/app"]);
  });
});

describe("Startseite: Hero", () => {
  it("aus: Gegner finden wie bisher", async () => {
    betrieb(false);
    const el = await Home();
    const hero = renderToStaticMarkup((el.props.children as React.ReactElement[])[1]);
    expect(text(hero)).toContain("Gegner finden. Spielen.");
    expect(text(hero)).toContain("fordere andere Teams in NRW heraus");
  });
  it("an: Turnier-Titel und -Text, de und en", async () => {
    betrieb(true);
    for (const [locale, titel, lead] of [["de", "Turniere spielen.", "spielt Turniere in NRW"], ["en", "Play tournaments.", "play tournaments in North Rhine-Westphalia"]] as const) {
      stand.locale = locale;
      const el = await Home();
      const hero = text(renderToStaticMarkup((el.props.children as React.ReactElement[])[1]));
      expect(hero).toContain(titel);
      expect(hero).toContain(lead);
      expect(hero).not.toMatch(/Gegner|heraus|opponent|challenge/i);
    }
  });
});

describe("Karten 'Was möchtest du spielen?'", () => {
  const html = (props: Omit<Parameters<typeof GameModes>[0], "t">) => text(renderToStaticMarkup(GameModes({ t: translator("de"), ...props } as Parameters<typeof GameModes>[0]))); // Backlog 684: t ist Pflicht, Deutsch wortgleich

  it("aus und Zahlungen AN: der bisherige Satz samt Eintritt, alle drei Karten", () => {
    const h = html({ signedIn: false, aus: false });
    expect(h).toContain("Was möchtest du spielen?");
    expect(h).toContain("Teamspiel");
    expect(h).toContain("Privatspiel");
    expect(h).toContain(KARTE_ALT);
  });
  it("Zahlungen AUS: derselbe Satz ohne Eintritt, kein Zahlungswort", () => {
    const h = html({ signedIn: false, aus: true });
    expect(h).toContain("Mehrere Teams, K.-o.-System. Turniere sind privat und laufen über einen Einladungslink des Veranstalters.");
    expect(zahlungsWorte(h)).toEqual([]);
    expect(zahlungsWorte(KARTE_ALT)).not.toEqual([]); // der Wortscan erkennt den alten Satz
  });
  it("an: nur die Turnier-Karte, ohne Eintritt, auch bei Zahlungen AN; de und en", () => {
    for (const aus of [true, false]) {
      const h = html({ signedIn: false, aus, nurTurnier: true, t: translator("de") } as never);
      expect(h).toContain("Mitspielen oder veranstalten");
      expect(h).toContain("K.-o.-System, ein Sieger.");
      expect(h).not.toMatch(/Teamspiel|Privatspiel|Eintritt|Was möchtest du spielen/);
    }
    expect(html({ signedIn: false, aus: true, nurTurnier: true, t: translator("en") } as never)).toContain("Host a tournament");
  });
});

describe("So funktioniert Socaz", () => {
  const html = async (nurTurnier: boolean) => renderToStaticMarkup(await HowItWorks({ nurTurnier }));

  it("aus: vier Schritte und Zähler wie bisher", async () => {
    const h = await html(false);
    expect(h).toContain('data-testid="platform-stats"');
    for (const s of ["Team gründen", "Gegner finden", "Termin wählen, Halle streichen", "Spielen und zählen"]) expect(h).toContain(s);
    expect(stand.abfragen).toBe(1);
  });
  it("an: Weg zum Turnier, ohne Lobby, Halle streichen, Rangliste und ohne Zähler (de und en)", async () => {
    for (const aus of [true, false]) {
      stand.aus = aus;
      const h = await html(true);
      for (const s of ["Team gründen", "Zum Turnier anmelden", "Team komplett melden", "Spielen"]) expect(h).toContain(s);
      expect(h).not.toContain("platform-stats");
      expect(text(h)).not.toMatch(/Lobby|bannen|bannt|streichen|streicht|Rangliste|Gegner|Hallenmiete|Eintritt/);
      if (aus) expect(zahlungsWorte(text(h))).toEqual([]);
    }
    expect(stand.abfragen).toBe(0);
    stand.locale = "en";
    expect(text(await html(true))).not.toMatch(/lobby|ban halls|strike out halls|ranking|opponent/i);
  });
});
