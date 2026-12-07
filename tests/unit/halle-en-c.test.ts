import { readFileSync } from "node:fs";
import { Fragment, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SchrittProps } from "@/components/ui/Assistent";
import type { Werte } from "@/lib/assistent";
import { alsSperrzeit, VORSCHLAG_HINWEIS, WERKTAGE_HINWEIS, WERKTAGE_TASTE, WOCHENTAGE, werktageUebernommen } from "@/lib/halle-kalender";
import { HALLE_ONB_DE, HALLE_ONB_EN } from "@/lib/i18n-halle-onboarding";
import { MESSAGES, translator } from "@/lib/i18n";
import { festerText } from "./fester-text";

// Backlog 688-C: Hallen-Anmeldung (/halle/anfragen) und Öffnungs-/Sperrzeiten (/halle/kalender) in Deutsch und Englisch; Deutsch bleibt Zeichen für Zeichen.
const stand = vi.hoisted(() => ({ locale: "de" as "de" | "en", an: false, aufAnfrage: false, admin: false, erneut: false }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/halle/kalender", redirect: () => {}, notFound: () => {} }));
vi.mock("@/server/locale", async () => { const { translator: tr } = await import("@/lib/i18n"); return { getLocale: async () => stand.locale, getT: async () => ({ locale: stand.locale, t: tr(stand.locale) }) }; });
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => stand.an }));
vi.mock("@/server/venue-session", () => ({ requireVenueManager: async () => ({ id: "b1" }) }));
vi.mock("@/server/venue-calendar-actions", () => ({ addClosureAction: async () => ({}), removeClosureAction: async () => ({}), saveOpeningHoursAction: async () => ({}) }));
vi.mock("@/server/venue-calendar", () => ({
  meineHallenKalender: async () => [{ id: "h1", name: "Halle Eins", aufAnfrage: stand.aufAnfrage }],
  venueCalendar: async () => ({ hours: stand.aufAnfrage ? [] : [{ weekday: 1, opensMin: 17 * 60, closesMin: 21 * 60 + 30 }], closures: [{ id: "c1", startsAt: new Date("2026-12-21T20:04:00Z"), endsAt: new Date("2026-12-22T08:00:00Z") }] }),
}));

vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1", role: stand.admin ? "admin" : "user" }) }));
vi.mock("@/server/commission", () => ({ defaultCommissionPercent: async () => 10 }));
vi.mock("@/server/venue-request-actions", () => ({ requestVenueAction: async () => ({}), resubmitVenueAction: async () => ({}) }));
vi.mock("@/server/venue-resubmit-data", () => ({ rejectedVenueForm: async () => (stand.erneut ? { id: "v1", name: "Halle Nord", values: {} } : null) }));

const { buildHalleSteps } = await import("@/app/halle/anfragen/HalleOnboarding");
const KalenderPage = (await import("@/app/halle/kalender/page")).default;
const { default: AnfragenSeite, generateMetadata: anfragenMeta } = await import("@/app/halle/anfragen/page");

describe("Schlüssel", () => {
  it("Parität: gleiche Schlüssel, alle befüllt, alle in MESSAGES", () => {
    expect(Object.keys(HALLE_ONB_EN).sort()).toEqual(Object.keys(HALLE_ONB_DE).sort());
    for (const k of Object.keys(HALLE_ONB_DE) as (keyof typeof HALLE_ONB_DE)[]) {
      expect(HALLE_ONB_EN[k].length).toBeGreaterThan(0);
      expect(MESSAGES.de[k]).toBe(HALLE_ONB_DE[k]);
      expect(MESSAGES.en[k]).toBe(HALLE_ONB_EN[k]);
    }
  });
  it("Platzhalter gleich in beiden Sprachen", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(HALLE_ONB_DE) as (keyof typeof HALLE_ONB_DE)[]) expect(ph(HALLE_ONB_EN[k]), k).toBe(ph(HALLE_ONB_DE[k]));
  });
  it("Deutsch gleicht den bisherigen Konstanten und Funktionen Zeichen für Zeichen", () => {
    const de = translator("de");
    expect(de("halle.kal.vorschlag")).toBe(VORSCHLAG_HINWEIS);
    expect(de("halle.kal.werktage.taste")).toBe(WERKTAGE_TASTE);
    expect(de("halle.kal.werktage.hinweis")).toBe(WERKTAGE_HINWEIS);
    expect(de("halle.kal.werktage.uebernommen", { von: "17:00", bis: "21:30", danach: "X" })).toBe(werktageUebernommen("17:00", "21:30", "X"));
    WOCHENTAGE.forEach((tag, i) => {
      expect(de(`halle.kal.tag.${i + 1}` as keyof typeof HALLE_ONB_DE)).toBe(tag);
      expect(de(`halle.onb.tagKurz.${i + 1}` as keyof typeof HALLE_ONB_DE)).toBe(tag.slice(0, 2));
    });
  });
});

describe("Wächter: kein fester deutscher Text", () => {
  const dateien = ["src/app/halle/anfragen/HalleOnboarding.tsx", "src/app/halle/anfragen/page.tsx", "src/app/halle/kalender/page.tsx", "src/app/halle/kalender/KalenderForm.tsx", "src/app/halle/kalender/KalenderLook.tsx", "src/app/halle/kalender/RemoveClosure.tsx"];
  for (const f of dateien) {
    it(f, () => {
      const funde = festerText(readFileSync(f, "utf8")).filter((x) => !/^Literal: (de-DE|en-GB|de|en|text-|data-halle|halle\.(onb|kal)\.[a-zA-Z.0-9]*|[a-z]{2,6}-?[0-9]*)$/.test(x));
      expect(funde).toEqual([]);
    });
  }
  it("Gegenprobe: der Wächter schlägt bei festem Text an", () => {
    expect(festerText("export const A = () => <p>Öffnungszeiten speichern</p>;").length).toBeGreaterThan(0);
  });
});

const props = (werte: Werte, fehler: Record<string, string> = {}): SchrittProps => ({ werte, fehler, setze: () => {}, feld: (name) => ({ name, value: werte[name] ?? "", onChange: () => {} }) });
const voll: Werte = { name: "Halle Nord", city: "Andere (NRW)", address: "Hauptstr. 1", contact: "", courts: "3", surface: "", hasShowers: "on", hasParking: "", "open-1": "on", "von-1": "16:00", "bis-1": "22:00", price60: "40,00", price90: "55,00", terms: "on" };
const schritt = (locale: "de" | "en", i: number, werte: Werte = voll) => renderToStaticMarkup(createElement(Fragment, null, buildHalleSteps(10, locale)[i].render(props(werte))));

describe("Hallen-Anmeldung", () => {
  it("Englisch: Titel, Kurznamen und Beschreibungen aller sechs Schritte", () => {
    const s = buildHalleSteps(10, "en");
    expect(s.map((x) => x.titel)).toEqual(["Your venue", "Courts", "Opening hours", "Prices", "Summary", "Send request"]);
    expect(s.map((x) => x.kurz)).toEqual(["Venue", "Courts", "Hours", "Prices", "Review", "Send"]);
    expect(s[5].beschreibung).toBe("For booked games, Socaz charges a commission of 10.00 % of the venue rent.");
  });
  it("Deutsch wie bisher: Titel, Kurznamen, Provision mit Komma", () => {
    const s = buildHalleSteps(10);
    expect(s.map((x) => x.titel)).toEqual(["Deine Halle", "Plätze", "Öffnungszeiten", "Preise", "Zusammenfassung", "Anfrage senden"]);
    expect(s.map((x) => x.kurz)).toEqual(["Halle", "Plätze", "Zeiten", "Preise", "Prüfen", "Senden"]);
    expect(s[5].beschreibung).toBe("Für gebuchte Spiele berechnet Socaz eine Provision von 10,00 % der Hallenmiete.");
    expect(buildHalleSteps(10, "de")[0].titel).toBe("Deine Halle");
  });
  it("Schritt 1 Englisch: Felder, Stadt Other (NRW), Wert bleibt deutsch", () => {
    const m = schritt("en", 0);
    for (const s of ["Venue name", "City", "Please choose", "Address", "Contact (email or phone)", "Other (NRW)"]) expect(m, s).toContain(s);
    expect(m).toContain('value="Andere (NRW)"');
    expect(m).not.toMatch(/Name der Halle|Bitte wählen|Adresse/);
  });
  it("Schritt 2 und 4 Englisch", () => {
    expect(schritt("en", 1)).toContain("Number of courts");
    expect(schritt("en", 1)).toContain("Showers available");
    expect(schritt("en", 3)).toContain("Venue rent per slot, 60 minutes (euros)");
    expect(schritt("en", 3)).toContain("Between 1.00 and 1,000.00 euros, for example 40.00.");
    expect(schritt("de", 3)).toContain("Zwischen 1,00 und 1.000,00 Euro, zum Beispiel 40,00.");
  });
  it("Schritt 3 Englisch: Wochentage, 'Monday open', Vorschlag, Übernehmen-Taste", () => {
    const m = schritt("en", 2);
    for (const s of ["Monday open", "From", "To", "This is a suggestion (16:00 to 22:00)", "Copy Monday&#x27;s times to Tuesday to Friday"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/geöffnet|Montag|Vorschlag/);
    expect(schritt("de", 2)).toContain("Montag geöffnet");
  });
  it("Schritt 5 Englisch: Zusammenfassung mit €40.00, Stadt, ja/nein, Zeiten", () => {
    const m = schritt("en", 4);
    for (const s of ["Name", "City", "Other (NRW)", "Number of courts", "Showers", "yes", "no", "Mon 16:00 to 22:00", "€40.00", "€55.00", "Venue rent per slot, 60 minutes"]) expect(m, s).toContain(s);
    expect(m).toContain("The contact is not saved in the draft."); // Kontakt leer
    const d = schritt("de", 4);
    for (const s of ["Anzahl Plätze", "ja", "nein", "Mo 16:00 bis 22:00", "40,00", "Der Kontakt wird nicht im Entwurf gespeichert."]) expect(d, s).toContain(s);
  });
  it("Schritt 6: Bedingungen Englisch, Entwurfshinweis aus den vorhandenen Schlüsseln", () => {
    expect(schritt("en", 5)).toContain("I confirm the terms (draft)");
    expect(schritt("en", 5)).toContain("DRAFT, not yet checked legally");
    expect(schritt("de", 5)).toContain("Ich bestätige die Bedingungen (Entwurf)");
    expect(schritt("de", 5)).toContain("ENTWURF, rechtlich noch nicht geprüft");
  });
});

describe("Kalender-Seite", () => {
  const render = async (locale: "de" | "en", opts: { aufAnfrage?: boolean; look?: boolean } = {}) => {
    stand.locale = locale;
    stand.aufAnfrage = opts.aufAnfrage ?? false;
    stand.an = opts.look ?? false;
    return renderToStaticMarkup(await KalenderPage());
  };
  it("Deutsch wie bisher", async () => {
    const m = await render("de");
    for (const s of ["Meine Halle", "Öffnungszeiten und Sperrzeiten", "Öffnungszeiten", "Sperrzeiten", "Montag geöffnet", "Nur in diesen Zeiten kann die Halle gewählt werden.", "Für Buchungen außerhalb von Socaz", "In einer Sperrzeit ist die ganze Halle nicht buchbar.", "Mo., 21.12.2026, 21:04 Uhr bis Di., 22.12.2026, 09:00 Uhr", "Entfernen", "Öffnungszeiten speichern", "Sperrzeit eintragen"]) expect(m, s).toContain(s);
  });
  it("Englisch: alles übersetzt, Sperrzeit mit Monatsname, kein deutsches Wort", async () => {
    const m = await render("en");
    for (const s of ["My venue", "Opening hours and closures", "Closures", "Monday open", "The venue can only be chosen during these times.", "For bookings outside Socaz", "During a closure the whole venue cannot be booked.", "Mon 21 Dec 2026, 21:04 to Tue 22 Dec 2026, 09:00", "Remove", "Save opening hours", "Add closure", "From", "To"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/Öffnungszeiten|Sperrzeit|Montag|Entfernen|Meine Halle|Uhr/);
  });
  it("Englisch: 'Hours on request' ohne Öffnungszeiten, und im neuen Look", async () => {
    expect(await render("en", { aufAnfrage: true })).toContain("Hours on request: As long as no opening hours are entered");
    const look = await render("en", { look: true });
    expect(look).toContain("Opening hours and closures");
    expect(look).not.toMatch(/Öffnungszeiten|Sperrzeiten/);
  });
  it("alsSperrzeit: Deutsch Standard, Englisch ohne 'Uhr'", () => {
    const d = new Date("2026-12-21T20:04:00Z");
    expect(alsSperrzeit(d)).toBe("Mo., 21.12.2026, 21:04 Uhr");
    expect(alsSperrzeit(d, "en")).toBe("Mon 21 Dec 2026, 21:04");
  });
});

describe("Rahmen des Assistenten (Assistent.tsx, locale optional)", () => {
  const HalleOnboarding = async () => (await import("@/app/halle/anfragen/HalleOnboarding")).HalleOnboarding;
  const rahmen = async (locale?: "en") => renderToStaticMarkup(createElement(await HalleOnboarding(), { commissionPercent: 10, abschlussAction: (async () => ({})) as never, ...(locale ? { locale } : {}) }));
  it("Englisch: 'Step 1 of 6', 'Next', Titel; kein deutsches Rahmenwort", async () => {
    const m = await rahmen("en");
    for (const s of ["Step 1 of 6", "Venue registration", "Your venue"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/Schritt 1 von|Weiter|Anmeldung der Halle/);
  });
  it("Ohne locale bleibt alles Deutsch (andere Aufrufer unverändert)", async () => {
    const m = await rahmen();
    for (const s of ["Schritt 1 von 6", "Anmeldung der Halle", "Deine Halle"]) expect(m, s).toContain(s);
  });
  it("Quelltext: Assistent.tsx hat keine feste Sprache mehr, HalleOnboarding reicht locale durch", () => {
    expect(readFileSync("src/components/ui/Assistent.tsx", "utf8")).toContain("translate(locale, key, vars)");
    expect(readFileSync("src/app/halle/anfragen/HalleOnboarding.tsx", "utf8")).toContain("locale={locale}\n      abschlussAction");
  });
});

describe("Anfragen-Seite (/halle/anfragen)", () => {
  const seite = async (locale: "de" | "en", o: { admin?: boolean; erneut?: boolean; look?: boolean } = {}) => {
    Object.assign(stand, { locale, admin: o.admin ?? false, erneut: o.erneut ?? false, an: o.look ?? false });
    return renderToStaticMarkup((await AnfragenSeite({ searchParams: Promise.resolve(o.erneut ? { erneut: "v1" } : {}) } as never)) as never);
  };
  it("Englisch: Titel, Einleitung und der Assistenten-Rahmen 'Step 1 of 6' (locale an HalleOnboarding durchgereicht)", async () => {
    const m = await seite("en");
    for (const s of ["Register a venue", "Do you run a venue and want to offer games and tournaments through Socaz?", "Step 1 of 6", "Venue registration", "Your venue", "Venue name"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/Schritt 1 von|Weiter|Halle anmelden|Du betreibst|Anmeldung der Halle|Name der Halle/);
    expect((await anfragenMeta()).title).toBe("Register a venue");
  });
  it("Deutsch wie bisher", async () => {
    const m = await seite("de");
    for (const s of ["Halle anmelden", "Du betreibst eine Halle und möchtest Spiele und Turniere über Socaz anbieten?", "Schritt 1 von 6", "Anmeldung der Halle", "Deine Halle"]) expect(m, s).toContain(s);
    expect((await anfragenMeta()).title).toBe("Halle anmelden");
  });
  it("Erneut anmelden und Admin-Hinweis in beiden Sprachen", async () => {
    expect(await seite("en", { erneut: true })).toContain("Register venue again: Halle Nord");
    expect(await seite("de", { erneut: true })).toContain("Halle erneut anmelden: Halle Nord");
    const a = await seite("en", { admin: true });
    expect(a).toContain("You cannot register a venue with an admin account. Sign in with a regular account or add the venue under <a");
    expect(a).toContain(">Venues</a>.");
    expect(a).not.toContain("Step 1 of 6");
    expect(await seite("de", { admin: true })).toContain("Mit einem Admin-Konto kannst du keine Halle anmelden.");
  });
  it("neuer Look: Kopf englisch", async () => {
    const m = await seite("en", { look: true });
    expect(m).toContain("Register a venue");
    expect(m).not.toContain("Halle anmelden");
  });
});

// Erstnutzer-Lauf 688-C (Nachbesserung): eigenständige Links und der Haken "Bedingungen" haben mindestens 44 px Trefferfläche.
describe("Trefferfläche mindestens 44 px", () => {
  it("Kalender-Kopf (neuer Look): Rückweg", async () => {
    const { KalenderKopf } = await import("@/app/halle/kalender/KalenderLook");
    expect(renderToStaticMarkup(createElement(KalenderKopf, { locale: "en" }))).toMatch(/class="lk-textlink[^"]*min-h-11[^"]*" data-testid="kalender-rueckweg"/);
  });
  it("Kalender-Seite (alter Look): Rückweg", () => {
    expect(readFileSync("src/app/halle/kalender/page.tsx", "utf8")).toContain('<Link href="/halle" className="underline inline-flex min-h-11 items-center">');
  });
  it("Anmeldung: Haken (Duschen, Parkplatz, Bedingungen) liegen in einem label-Element mit mindestens 44 px (min-h auf dem label selbst)", () => {
    const alle = buildHalleSteps(10, "en").map((st) => renderToStaticMarkup(createElement(Fragment, null, st.render(props(voll))))).join("");
    for (const n of ["hasShowers", "hasParking", "terms"]) {
      expect(alle, n).toMatch(new RegExp('<label[^>]*class="[^"]*min-h-11[^"]*"[^>]*>((?!</label>)[^])*?name="' + n + '"'));
    }
  });
  it("Anmeldung: der Haken ist nicht mehr auf einen Nachfahren-Wrapper angewiesen", () => {
    expect(readFileSync("src/app/halle/anfragen/HalleOnboarding.tsx", "utf8")).not.toContain("[&_label]:min-h-11");
  });
});
