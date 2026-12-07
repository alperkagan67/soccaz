import { readFileSync } from "node:fs";
import { Fragment, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DECLINE_LABELS, HALL_DECLINE_FINAL_NOTE, HALL_DECLINE_NEXT } from "@/lib/hall-decline";
import { formatRemaining, replyWindow } from "@/lib/hall-reply-view";
import { HALLE_DE, HALLE_EN } from "@/lib/i18n-halle";
import { MESSAGES, translator } from "@/lib/i18n";
import { festerText } from "./fester-text";

// Backlog 688-A: /halle (Anfragen, Zusage, Ablehnen, Frist) auf Deutsch und Englisch; Deutsch bleibt Zeichen für Zeichen.
const stand = vi.hoisted(() => ({ locale: "de" as "de" | "en", aufAnfrage: false, look: false, deadline: null as Date | null, abgelehnt: false }));
vi.mock("@/app/halle/HalleUebersicht", async (orig) => { const m = await orig<typeof import("@/app/halle/HalleUebersicht")>(); return { ...m, HalleUebersicht: m.HalleUebersichtAnsicht }; });
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/locale", async () => { const { translator: tr } = await import("@/lib/i18n"); return { getLocale: async () => stand.locale, getT: async () => ({ locale: stand.locale, t: tr(stand.locale) }) }; });
vi.mock("@/server/session", () => ({ getCurrentUser: async () => ({ id: "b1" }) }));
vi.mock("@/server/venue-access-rules", () => ({ isVenueManager: async () => true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/halle", redirect: () => {}, notFound: () => {} }));
vi.mock("@/server/look-schalter", () => ({ lookAn: async () => stand.look }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => true }));
vi.mock("@/server/venue-session", () => ({ requireVenueManager: async () => ({ id: "b1" }) }));
vi.mock("@/server/turnier-only", () => ({ bereichGesperrt: async () => false }));
vi.mock("@/server/venue-approval", () => ({ myPendingVenues: async () => [{ id: "v9", name: "Halle Neu", status: "rejected", reason: "Adresse fehlt" }, { id: "v8", name: "Halle Alt", status: "requested", reason: null }] }));
vi.mock("@/server/veto", () => ({
  pendingHallInquiries: async () => [{ matchId: "m1", venueId: "v1", venueName: "Halle Nord", startsAt: new Date("2030-01-05T18:00:00Z"), durationMin: 60, home: "Rot", away: "Blau", number: 7, players: 10, deadline: stand.deadline, round: 0 }],
}));
vi.mock("@/server/tournament-confirm", () => ({
  rentText: () => "SERVER-FORMAT",
  listTournamentConfirmations: async () => [{ tournamentId: "t1", name: "Hallencup", venueName: "Halle Nord", startsAt: new Date("2030-02-01T10:00:00Z"), durationMin: 120, teams: 1, rentCents: 16000, due: new Date("2030-01-20T10:00:00Z"), declined: stand.abgelehnt, chargesStarted: false }],
}));
vi.mock("@/server/venue-calendar", () => ({ meineHallenKalender: async () => [{ id: "v1", name: "Halle Nord", aufAnfrage: stand.aufAnfrage }] }));
vi.mock("@/server/venue-reporting", () => ({
  listVenueBookings: async () => ({ venues: [], monat: null, monate: [], standard: [], rows: [] }),
  listVenuePayouts: async () => ({ venues: [], monat: null, monate: [], standard: [], rows: [], totalNetCents: 0 }),
}));
vi.mock("@/server/matchmaking-actions", () => ({ answerHallAction: async () => undefined, declineHallAction: async () => undefined }));
vi.mock("@/server/tournament-confirm-actions", () => ({ confirmTournamentVenueAction: async () => undefined, declineTournamentVenueFormAction: async () => undefined }));

const { default: Seite, generateMetadata } = await import("@/app/halle/page");
const { HallDeclineFields, HallDeclineForm } = await import("@/app/halle/HallDeclineForm");
const { HalleKopf } = await import("@/app/halle/HalleLook");
const render = async (locale: "de" | "en", o: Partial<typeof stand> = {}) => {
  Object.assign(stand, { aufAnfrage: false, look: false, deadline: null, abgelehnt: false }, o, { locale });
  return renderToStaticMarkup((await Seite({ searchParams: Promise.resolve({}) } as never)) as ReactElement);
};
const DEUTSCH = /Meine Halle|Anfrage|Halle ist|Zusage|Turnier|Frist|Minuten|Uhr|Spieler|gegen|Ablehn|Grund|Teams|Hallenmiete|Öffnungszeiten|Mitarbeiter/;

describe("Schlüssel", () => {
  it("Parität und Platzhalter der neuen Schlüssel", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    const neu = (Object.keys(HALLE_DE) as (keyof typeof HALLE_DE)[]).filter((k) => k.startsWith("halle.anfr.") || k.startsWith("halle.frist.") || k.startsWith("halle.ablehnen."));
    expect(neu.length).toBeGreaterThan(40);
    for (const k of neu) {
      expect(HALLE_EN[k].length, k).toBeGreaterThan(0);
      expect(ph(HALLE_EN[k]), k).toBe(ph(HALLE_DE[k]));
      expect(MESSAGES.de[k]).toBe(HALLE_DE[k]);
      expect(MESSAGES.en[k]).toBe(HALLE_EN[k]);
    }
  });
  it("Deutsch gleicht den bisherigen Konstanten Zeichen für Zeichen", () => {
    const de = translator("de");
    expect(de("halle.ablehnen.endgueltig")).toBe(HALL_DECLINE_FINAL_NOTE);
    expect(de("halle.ablehnen.naechster")).toBe(HALL_DECLINE_NEXT);
    for (const c of ["belegt", "wartung", "veranstaltung", "sonstiges"] as const) expect(de(`halle.ablehnen.code.${c}`)).toBe(DECLINE_LABELS[c]);
  });
});

describe("Restzeit der Antwortfrist", () => {
  it("Deutsch wie bisher (ohne Sprache)", () => {
    expect(formatRemaining(30_000)).toBe("weniger als 1 Min.");
    expect(formatRemaining(45 * 60_000)).toBe("45 Min.");
    expect(formatRemaining(3 * 3_600_000)).toBe("3 Std.");
    expect(formatRemaining(3 * 3_600_000 + 20 * 60_000)).toBe("3 Std. 20 Min.");
    expect(replyWindow(new Date(Date.now() + 90 * 60_000), new Date()).remainingText).toMatch(/^1 Std\. 3?\d? ?Min\.|^1 Std\./);
  });
  it("Englisch: h und min", () => {
    expect(formatRemaining(30_000, "en")).toBe("less than 1 min");
    expect(formatRemaining(45 * 60_000, "en")).toBe("45 min");
    expect(formatRemaining(3 * 3_600_000, "en")).toBe("3 h");
    expect(formatRemaining(3 * 3_600_000 + 20 * 60_000, "en")).toBe("3 h 20 min");
    const now = new Date("2030-01-01T10:00:00Z");
    expect(replyWindow(new Date("2030-01-01T13:20:00Z"), now, "en").remainingText).toBe("3 h 20 min");
  });
});

describe("/halle", () => {
  it("Deutsch wie bisher", async () => {
    const m = await render("de", { deadline: new Date("2030-01-05T12:00:00Z") });
    for (const s of ["Meine Halle", "Öffnungszeiten und Sperrzeiten", "Mitarbeiter", "Zwei Teams haben sich auf einen Termin geeinigt.", "Rot gegen Blau · Spiel #7 · 10 Spieler", "60 Minuten", "Antwort bis ", "Halle ist frei", "Halle ist belegt (Grund angeben)", "Die Anfrage wurde abgelehnt: Adresse fehlt. Nach einer Änderung kannst du sie erneut senden.", "Erneut anfragen", "Zusage der Halle", "Hallencup", "1 Team · Hallenmiete 160,00", "Zusage bis ", "Turnier ablehnen (Grund angeben)", "Zusagen"]) expect(m, s).toContain(s);
  });
  it("Englisch: alles übersetzt, Zeit 24 h ohne 'Uhr', Betrag €160.00, Einzahl, kein deutsches Wort", async () => {
    const m = await render("en", { deadline: new Date("2030-01-05T12:00:00Z") });
    for (const s of ["My venue", "Opening hours and closures", "Staff", "Two teams have agreed on a time.", "Rot vs Blau · Game #7 · 10 players", "60 minutes", "Sat 5 Jan, 19:00", "Reply by ", "Venue is free", "Venue is taken (give a reason)", "The request was declined: Adresse fehlt. After a change you can send it again.", "Request again", "Venue confirmation", "1 team · Venue rent €160.00", "Confirm by ", "Decline tournament (give a reason)", "Confirm"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/Uhr|Minuten|Spieler|Zusage|gegen|SERVER-FORMAT/);
    expect(m).not.toMatch(new RegExp(DEUTSCH.source.replace(/\|Anfrage|\|Turnier/g, ""))); // Eigennamen (Hallencup) und Servertext der Ablehnung bleiben
  });
  it("Englisch: Ablehnen-Formulare in Anfrage UND Turnier-Zusage, Frist mit 24-h-Zeit", async () => {
    const m = await render("en", { deadline: new Date("2030-01-05T12:00:00Z") });
    expect(m.split("Reason for declining (required)").length - 1).toBe(2); // Anfragekarte (AnfrageAntwort) und Turnier-Zusage
    expect(m.split("Send decline").length - 1).toBe(2);
    expect(m).toContain('Reply by <time dateTime="2030-01-05T12:00:00.000Z">Sat 5 Jan, 13:00</time>'); // <time> mit dateTime bleibt um den Wert
    expect(await render("de", { deadline: new Date("2030-01-05T12:00:00Z") })).toMatch(/Antwort bis <time dateTime="2030-01-05T12:00:00\.000Z">[^<]+ Uhr<\/time>/);
    expect(m).toContain("Confirm by Sun 20 Jan, 11:00");
    expect(m).not.toMatch(/Grund der Ablehnung|Ablehnung senden|Belegt/);
    const src = readFileSync("src/app/halle/page.tsx", "utf8");
    expect(src).toContain('erfolg={t("halle.anfr.zusage.istAbgelehnt", { name: c.name })} locale={locale}'); // Meldung nach dem Ablehnen: Sprache der Seite
    expect(readFileSync("src/app/halle/AnfrageAntwort.tsx", "utf8")).toContain('erfolg={tr("halle.anfr.erfolgBelegt")} locale={locale}');
  });
  it("Englisch: noch in Frist, abgelaufen, bald, Frist-Hinweis", async () => {
    const soon = await render("en", { deadline: new Date(Date.now() + 30 * 60_000) });
    expect(soon).toMatch(/\(\d+ min left\)/);
    expect(soon).toContain("Deadline ends soon");
    expect(soon).toContain("Status as of loading; the server checks the deadline. Without a reply the venue counts as taken.");
    const weg = await render("en", { deadline: new Date(Date.now() - 60_000) });
    expect(weg).toContain("The reply deadline has passed. The request counts as unanswered.");
    const de = await render("de", { deadline: new Date(Date.now() + 30 * 60_000) });
    expect(de).toMatch(/\(noch \d+ Min\.\)/);
  });
  it("Englisch: wartende Halle, ohne Öffnungszeiten, bereits abgelehntes Turnier", async () => {
    const m = await render("en", { aufAnfrage: true, abgelehnt: true });
    expect(m).toContain("The request is waiting for activation. Until then the venue is not visible and cannot be booked.");
    expect(m).toContain("Next step:");
    expect(m).toContain("Enter the opening hours of Halle Nord. Without hours");
    expect(m).toContain("You have declined this tournament. The decision is final. Ask the organiser to choose the venue again.");
    const de = await render("de", { aufAnfrage: true, abgelehnt: true });
    expect(de).toContain("Trage die Öffnungszeiten von Halle Nord ein.");
    expect(de).toContain("Du hast dieses Turnier abgelehnt. Die Ablehnung ist endgültig. Bitte den Veranstalter, die Halle erneut zu wählen.");
  });
  it("Titel: Meine Halle / My venue", async () => {
    stand.locale = "en";
    expect((await generateMetadata()).title).toBe("My venue");
    stand.locale = "de";
    expect((await generateMetadata()).title).toBe("Meine Halle");
  });
  it("neuer Look: Kopf englisch", async () => {
    const m = await render("en", { look: true });
    expect(m).toContain("My venue");
    expect(m).not.toContain("Meine Halle");
  });
});

describe("Ablehnen-Formular und Kopf", () => {
  const felder = (locale: "de" | "en") => renderToStaticMarkup(createElement(Fragment, null, createElement(HallDeclineFields, { uid: "u1", locale })));
  it("Felder Englisch: Gründe, Legende, Anmerkung, Hinweis", () => {
    const m = felder("en");
    for (const s of ["Reason for declining (required)", "Taken", "Closed or maintenance", "Event", "Other", "Note", "Optional, 3 to 200 characters. Please do not name people.", "Optional"]) expect(m, s).toContain(s);
    expect(m).not.toMatch(/Grund|Belegt|Anmerkung|Zeichen/);
  });
  it("Felder Deutsch wie bisher", () => {
    const m = felder("de");
    for (const s of ["Grund der Ablehnung (Pflicht)", "Belegt", "Geschlossen oder Wartung", "Veranstaltung", "Sonstiges", "Anmerkung", "Optional, 3 bis 200 Zeichen. Bitte keine Namen von Personen."]) expect(m, s).toContain(s);
  });
  it("Absenden-Knopf und Hinweis", () => {
    const m = renderToStaticMarkup(createElement(HallDeclineForm, { action: (async () => ({})) as never, uid: "u", locale: "en", notice: "The decision is final." }));
    expect(m).toContain("Send decline");
    expect(renderToStaticMarkup(createElement(HallDeclineForm, { action: (async () => ({})) as never, uid: "u" }))).toContain("Ablehnung senden");
  });
  it("HalleKopf: Rückweg in der Sprache", () => {
    expect(renderToStaticMarkup(createElement(HalleKopf, { titel: "X", rueckweg: true, locale: "en" }))).toContain("My venue");
    expect(renderToStaticMarkup(createElement(HalleKopf, { titel: "X", rueckweg: true }))).toContain("Meine Halle");
  });
});

describe("Wächter: kein fester deutscher Text", () => {
  for (const f of ["src/app/halle/page.tsx", "src/app/halle/AnfrageAntwort.tsx", "src/app/halle/HallDeclineForm.tsx", "src/app/halle/HalleLook.tsx"]) {
    it(f, () => {
      const funde = festerText(readFileSync(f, "utf8")).filter((x) => !/^Literal: (de|en|data-halle|zusage-turniere|halle\.[a-zA-Z.0-9]*|[a-z]{2,6}-?[0-9]*)$/.test(x));
      expect(funde).toEqual([]);
    });
  }
  it("Gegenprobe: der Wächter schlägt bei festem Text an", () => {
    expect(festerText("export const A = () => <p>Halle ist frei</p>;").length).toBeGreaterThan(0);
  });
});

vi.mock("@/server/venue-access", () => ({ listColleagues: async () => [], MAX_ACCESS_PER_VENUE: 5 }));
vi.mock("@/server/venue-staff-actions", () => ({ inviteColleagueAction: async () => ({}), removeColleagueAction: async () => ({}) }));

describe("Mitarbeiter-Seite im neuen Look: Rückweg in der Sprache der Seite", () => {
  it("EN: 'My venue', DE: 'Meine Halle'", async () => {
    const Seite2 = (await import("@/app/halle/mitarbeiter/page")).default;
    Object.assign(stand, { locale: "en", look: true });
    const en = renderToStaticMarkup((await Seite2()) as ReactElement);
    expect(en).toContain('data-testid="halle-rueckweg"');
    expect(en).toContain(">My venue<");
    expect(en).not.toContain("Meine Halle");
    Object.assign(stand, { locale: "de", look: true });
    expect(renderToStaticMarkup((await Seite2()) as ReactElement)).toContain(">Meine Halle<");
    stand.look = false;
  });
});
