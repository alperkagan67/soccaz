import { describe, expect, it } from "vitest";
import {
  EIGENE_HALLE,
  anmeldeschluss,
  eigeneHalleOhneKosten,
  hallenKostenCents,
  hallenzeit,
  hallenzeitVorschlag,
  nichtVorMin,
  ordneHallen,
  planDauer,
  pruefeAbschluss,
  pruefeHalle,
  pruefeTeams,
  pruefeZeit,
  type HallenZeile,
} from "@/lib/turnier-assistent";

const zeile = (over: Partial<HallenZeile> = {}): HallenZeile => ({ id: "h1", name: "Halle Eins", city: "Essen", address: "Weg 1", courts: 2, price60Cents: 8000, price90Cents: 11000, ...over });
const MIN = "2027-01-10T12:00";

describe("Turnier-Assistent: welche Hallen erscheinen", () => {
  it("zeigt nur Hallen mit eigenem 60-Minuten-Preis und mindestens zwei Plätzen und nennt für den Rest den Grund", () => {
    const { hallen, ausgeblendet } = ordneHallen([zeile(), zeile({ id: "h2", name: "Ohne Preis", price60Cents: null }), zeile({ id: "h3", name: "Ohne Zahl", courts: null }), zeile({ id: "h4", name: "Ein Platz", courts: 1 }), zeile({ id: "h5", name: "Ohne 90", price90Cents: null })]);
    expect(hallen.map((h) => h.id)).toEqual(["h1", "h5"]);
    expect(ausgeblendet.map((a) => a.name)).toEqual(["Ohne Preis", "Ohne Zahl", "Ein Platz"]);
    expect(ausgeblendet[0].grund).toContain("60 Minuten");
    expect(ausgeblendet[1].grund).toContain("Platzzahl fehlt");
    expect(ausgeblendet[2].grund).toContain("der Spielplan braucht 2");
  });
});

describe("Turnier-Assistent: jede Antwort grenzt die nächste ein", () => {
  it("leitet die Hallenzeit aus Teams, Spielzeit und Puffer ab (auf 15 aufgerundet, 30 bis 720)", () => {
    const w = { maxTeams: "8", matchMinutes: "15", gapMinutes: "5" };
    expect(planDauer(w)).toBe(75);
    expect(hallenzeit(w)).toBe(75);
    expect(hallenzeitVorschlag(76)).toBe(90);
    expect(hallenzeitVorschlag(10)).toBe(30);
    expect(hallenzeitVorschlag(9999)).toBe(720);
    expect(hallenzeit({ ...w, dauer: "120" })).toBe(120);
    expect(hallenzeit({ ...w, dauer: "100000" })).toBe(75); // unsinnige Angabe zählt als Vorschlag
  });

  it("rechnet die Hallenkosten wie der Server: 60-Minuten-Preis mal Zeit", () => {
    expect(hallenKostenCents(8000, 90)).toBe(12000);
    expect(hallenKostenCents(8000, 75)).toBe(10000);
  });

  it("nimmt nur eine Halle der gewählten Stadt an; die eigene Halle braucht Name und Adresse", () => {
    const { hallen } = ordneHallen([zeile()]);
    expect(pruefeHalle({ city: "Essen", venueId: "h1" }, hallen)).toEqual({});
    expect(pruefeHalle({ city: "Bochum", venueId: "h1" }, hallen)).toHaveProperty("venueId");
    expect(pruefeHalle({ city: "Essen", venueId: "" }, hallen)).toHaveProperty("venueId");
    expect(pruefeHalle({ city: "Essen", venueId: EIGENE_HALLE, venueText: " " }, hallen)).toHaveProperty("venueText");
    expect(pruefeHalle({ city: "Essen", venueId: EIGENE_HALLE, venueText: "Sporthalle, Weg 2" }, hallen)).toEqual({});
  });

  it("sagt vorab, wann mit eigener Halle keine Hallenkosten möglich sind", () => {
    expect(eigeneHalleOhneKosten(true, 8000)).toBe(true);
    expect(eigeneHalleOhneKosten(false, 8000)).toBe(false);
    expect(eigeneHalleOhneKosten(false, null)).toBe(true);
  });

  it("prüft Teams, Zeit und Abschluss", () => {
    expect(pruefeTeams({ maxTeams: "8", matchMinutes: "15", gapMinutes: "5" })).toEqual({});
    expect(Object.keys(pruefeTeams({ maxTeams: "3", matchMinutes: "4", gapMinutes: "" }))).toEqual(["maxTeams", "matchMinutes", "gapMinutes"]);
    expect(pruefeTeams({ maxTeams: "16", matchMinutes: "90", gapMinutes: "30" })).toHaveProperty("maxTeams"); // länger als 12 Stunden
    expect(pruefeZeit({ datum: "", uhrzeit: "" }, MIN)).toHaveProperty("datum");
    expect(pruefeZeit({ datum: "2027-01-01", uhrzeit: "10:00" }, MIN)).toHaveProperty("datum");
    expect(pruefeZeit({ datum: "2027-01-30", uhrzeit: "10:00" }, MIN)).toEqual({});

    const jetzt = new Date("2027-01-10T11:00:00Z");
    const w = { name: "Cup", datum: "2027-01-30", uhrzeit: "10:00" };
    expect(anmeldeschluss(w, MIN)).toBe("2027-01-26T10:00"); // Vorschlag: 4 Tage davor
    expect(pruefeAbschluss(w, MIN, jetzt)).toEqual({});
    expect(pruefeAbschluss({ ...w, registrationDeadline: "2027-01-29T10:00" }, MIN, jetzt)).toHaveProperty("registrationDeadline"); // unter 48 Stunden
    expect(pruefeAbschluss({ ...w, name: "x" }, MIN, jetzt)).toHaveProperty("name");
    expect(pruefeAbschluss({ ...w, datum: "2027-01-12" }, MIN, jetzt)).toHaveProperty("registrationDeadline"); // zu nah: kein Vorschlag
  });
});

describe("Turnier-Assistent: Anmeldeschluss nie vor jetzt (nichtVorMin)", () => {
  const min = "2030-05-10T14:15";
  it("davor: auf den frühesten Zeitpunkt gehoben", () => {
    expect(nichtVorMin("2030-05-10T12:00", min)).toBe(min);
    expect(nichtVorMin("2030-05-09T23:45", min)).toBe(min);
    expect(nichtVorMin("2029-12-31T10:00", min)).toBe(min);
  });
  it("gleich oder danach: unverändert", () => {
    expect(nichtVorMin(min, min)).toBe(min);
    expect(nichtVorMin("2030-05-10T14:30", min)).toBe("2030-05-10T14:30");
    expect(nichtVorMin("2030-05-11T00:00", min)).toBe("2030-05-11T00:00");
  });
  it("das Ergebnis behält das Format JJJJ-MM-TTTHH:MM", () => {
    for (const z of ["2030-05-10T12:00", min, "2031-01-02T03:04"]) expect(nichtVorMin(z, min)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });
});
