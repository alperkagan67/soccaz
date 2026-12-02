import { describe, expect, it } from "vitest";
import { berlinAt, courtsRequired, freeAt, freeSlots, peakOccupancy, type VenueState } from "@/lib/venue-slots";

// 2027-03-15 ist ein Montag; Berlin ist dann UTC+1.
const t = (s: string) => new Date(s);
const span = (a: string, b: string) => ({ startsAt: t(a), endsAt: t(b) });
const MONTAG = { weekday: 1, opensMin: 16 * 60, closesMin: 22 * 60 };
const halle = (over: Partial<VenueState> = {}): VenueState => ({ courts: 1, hours: [MONTAG], closures: [], bookings: [], ...over });
const tag = { from: t("2027-03-14T23:00:00Z"), to: t("2027-03-15T23:00:00Z"), durationMin: 60 };
const uhr = (s: VenueState, q: Parameters<typeof freeSlots>[1] = tag) =>
  freeSlots(s, q).map((x) => x.startsAt.toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }));

describe("berlinAt", () => {
  it("Berliner Ortszeit; 1440 ist Mitternacht am Folgetag; Sommerzeit", () => {
    expect(berlinAt("2027-03-15", 16 * 60).toISOString()).toBe("2027-03-15T15:00:00.000Z");
    expect(berlinAt("2027-03-15", 1440).toISOString()).toBe("2027-03-15T23:00:00.000Z");
    expect(berlinAt("2027-07-05", 16 * 60).toISOString()).toBe("2027-07-05T14:00:00.000Z");
  });
});

describe("freie Zeiten", () => {
  it("Raster ab Öffnung, Ende spätestens beim Schließen; 30er Raster", () => {
    expect(uhr(halle())).toEqual(["16:00", "17:00", "18:00", "19:00", "20:00", "21:00"]);
    expect(uhr(halle(), { ...tag, durationMin: 120 })).toEqual(["16:00", "17:00", "18:00", "19:00", "20:00"]);
    expect(uhr(halle({ hours: [{ weekday: 1, opensMin: 20 * 60, closesMin: 21 * 60 + 30 }] }), { ...tag, stepMin: 30 })).toEqual(["20:00", "20:30"]);
  });
  it("ohne Öffnungszeiten: keine Zeiten (auf Anfrage); Wochentag ohne Zeile: geschlossen", () => {
    expect(freeSlots(halle({ hours: [] }), tag)).toEqual([]);
    expect(freeAt(halle({ hours: [] }), span("2027-03-15T16:00:00Z", "2027-03-15T17:00:00Z"))).toEqual({ free: false, reason: "auf-anfrage" });
    expect(freeAt(halle(), span("2027-03-16T16:00:00Z", "2027-03-16T17:00:00Z"))).toEqual({ free: false, reason: "geschlossen" });
  });
  it("vor Öffnung und über das Schließen hinaus: geschlossen", () => {
    for (const [a, b] of [["2027-03-15T14:30:00Z", "2027-03-15T15:30:00Z"], ["2027-03-15T20:30:00Z", "2027-03-15T21:30:00Z"]]) {
      expect(freeAt(halle(), span(a, b))).toEqual({ free: false, reason: "geschlossen" });
    }
    expect(freeAt(halle(), span("2027-03-15T20:00:00Z", "2027-03-15T21:00:00Z")).free).toBe(true);
  });
  it("Sperrzeit: überlappende Zeiten fallen weg, angrenzende bleiben", () => {
    const s = halle({ closures: [span("2027-03-15T17:00:00Z", "2027-03-15T18:30:00Z")] }); // 18:00 bis 19:30 Berlin
    expect(uhr(s)).toEqual(["16:00", "17:00", "20:00", "21:00"]);
    expect(freeAt(s, span("2027-03-15T17:30:00Z", "2027-03-15T18:00:00Z"))).toEqual({ free: false, reason: "gesperrt" });
  });
  it("Plätze: höchste GLEICHZEITIGE Belegung zählt", () => {
    const nacheinander = [
      { ...span("2027-03-15T16:00:00Z", "2027-03-15T17:00:00Z"), courts: 1 },
      { ...span("2027-03-15T17:00:00Z", "2027-03-15T18:00:00Z"), courts: 1 },
    ];
    expect(peakOccupancy(span("2027-03-15T16:00:00Z", "2027-03-15T18:00:00Z"), nacheinander)).toBe(1);
    const zwei = halle({ courts: 2, bookings: nacheinander });
    expect(freeAt(zwei, span("2027-03-15T16:00:00Z", "2027-03-15T18:00:00Z"))).toEqual({ free: true, freeCourts: 1 });
    expect(freeAt(zwei, span("2027-03-15T16:00:00Z", "2027-03-15T18:00:00Z"), 2)).toEqual({ free: false, reason: "belegt" });
    expect(freeAt(halle({ bookings: nacheinander }), span("2027-03-15T16:30:00Z", "2027-03-15T17:30:00Z"))).toEqual({ free: false, reason: "belegt" });
  });
  it("mehr Plätze gewünscht als vorhanden: dann werden alle gebraucht", () => {
    expect(courtsRequired(2, 1)).toBe(1);
    expect(courtsRequired(2, 4)).toBe(2);
    expect(courtsRequired(0, 4)).toBe(1);
    expect(freeAt(halle(), span("2027-03-15T16:00:00Z", "2027-03-15T17:00:00Z"), 2).free).toBe(true);
  });
  it("Beginn nur im Fenster [from, to); unsinnige Angaben ergeben nichts", () => {
    expect(uhr(halle(), { ...tag, from: t("2027-03-15T17:00:00Z"), to: t("2027-03-15T19:00:00Z") })).toEqual(["18:00", "19:00"]);
    expect(freeSlots(halle(), { ...tag, durationMin: 0 })).toEqual([]);
    expect(freeSlots(halle(), { ...tag, stepMin: 0 })).toEqual([]);
    expect(freeSlots(halle(), { ...tag, to: tag.from })).toEqual([]);
  });
  it("Zeitumstellung im Frühjahr: kein Zeitpunkt doppelt", () => {
    const sonntag = halle({ hours: [{ weekday: 7, opensMin: 0, closesMin: 6 * 60 }] });
    const zeiten = freeSlots(sonntag, { from: t("2027-03-27T23:00:00Z"), to: t("2027-03-28T22:00:00Z"), durationMin: 60 }).map((x) => x.startsAt.getTime());
    expect(zeiten.length).toBeGreaterThanOrEqual(4);
    expect(new Set(zeiten).size).toBe(zeiten.length);
  });
});
