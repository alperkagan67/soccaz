import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ART_TEXT,
  felderFuerAktion,
  pruefeArt,
  pruefeTeam,
  pruefeWann,
  pruefeWo,
  SCHRITT_FELDER,
  schrittIds,
  zusammenfassung,
} from "@/lib/suche-assistent";
import { parseBerlinLocal } from "@/lib/time";

const jetzt = new Date("2026-12-10T12:00:00Z");
const staerke = (v: string) => `S${v}`;
const fmt = (d: Date) => d.toISOString().slice(0, 16);

describe("Spiel suchen als Assistent: Schritte und Prüfungen", () => {
  it("der Teamschritt entfällt bei genau einem Captain-Team, sonst steht er vorn", () => {
    expect(schrittIds(1)).toEqual(["art", "wann", "wo", "sicht", "pruefen"]);
    expect(schrittIds(2)[0]).toBe("team");
    expect(schrittIds(3)).toHaveLength(6);
  });

  it("Team und Weg müssen gewählt sein", () => {
    expect(pruefeTeam({ teamId: "a" }, ["a", "b"])).toEqual({});
    expect(pruefeTeam({ teamId: "x" }, ["a", "b"])).toHaveProperty("teamId");
    expect(pruefeTeam({}, ["a"])).toHaveProperty("teamId");
    expect(pruefeArt({ art: "fest" })).toEqual({});
    expect(pruefeArt({ art: "flexibel" })).toEqual({});
    expect(pruefeArt({ art: "egal" })).toHaveProperty("art");
    expect(pruefeArt({})).toHaveProperty("art");
  });

  it("fester Termin: Anstoß Pflicht, vollständig und mindestens 24 Stunden im Voraus", () => {
    expect(pruefeWann({ art: "fest" }, jetzt)).toHaveProperty("startsAt");
    expect(pruefeWann({ art: "fest", startsAt: "kein Datum" }, jetzt)).toHaveProperty("startsAt");
    expect(pruefeWann({ art: "fest", startsAt: "2026-12-11T10:00" }, jetzt)).toHaveProperty("startsAt"); // keine 24 Stunden
    expect(pruefeWann({ art: "fest", startsAt: "2026-12-12T19:00" }, jetzt)).toEqual({});
  });

  it("flexibel: Zeitfenster 1 vollständig, weitere ganz oder gar nicht, Von vor Bis", () => {
    expect(pruefeWann({ art: "flexibel" })).toMatchObject({ day1: expect.any(String), from1: expect.any(String), to1: expect.any(String) });
    expect(pruefeWann({ art: "flexibel", day1: "2026-12-12", from1: "18:00", to1: "20:00" })).toEqual({});
    expect(pruefeWann({ art: "flexibel", day1: "2026-12-12", from1: "20:00", to1: "18:00" })).toHaveProperty("to1");
    // ein halb ausgefülltes zweites Fenster ist ein Fehler, ein leeres nicht
    const eins = { art: "flexibel", day1: "2026-12-12", from1: "18:00", to1: "20:00" };
    expect(pruefeWann({ ...eins, day2: "2026-12-13" })).toMatchObject({ from2: expect.any(String), to2: expect.any(String) });
    expect(pruefeWann({ ...eins, day2: "", from2: "", to2: "" })).toEqual({});
  });

  it("Stadt Pflicht; flexibel: Stärke bis nicht unter von", () => {
    expect(pruefeWo({ art: "fest", city: "Essen" })).toEqual({});
    expect(pruefeWo({ art: "fest", city: "" })).toHaveProperty("city");
    expect(pruefeWo({ art: "flexibel", city: "Essen", wantMin: "4", wantMax: "2" })).toHaveProperty("wantMax");
    expect(pruefeWo({ art: "flexibel", city: "Essen", wantMin: "2", wantMax: "4" })).toEqual({});
    expect(pruefeWo({ art: "flexibel", city: "Essen" })).toEqual({});
  });

  it("jeder Weg schickt nur seine Felder an die bestehende Aktion", () => {
    expect(felderFuerAktion("fest")).toEqual(expect.arrayContaining(["teamId", "startsAt", "strength", "repeatWeeks", "visibility"]));
    expect(felderFuerAktion("fest")).not.toContain("day1");
    expect(felderFuerAktion("flexibel")).toEqual(expect.arrayContaining(["teamId", "day1", "from1", "to1", "wantMin", "wantMax"]));
    expect(felderFuerAktion("flexibel")).not.toContain("startsAt");
    expect(felderFuerAktion("flexibel")).not.toContain("visibility");
    // jedes Feld des Weges gehört zu einem Schritt (sonst ginge es im Entwurf verloren und Serverfehler fänden keinen Schritt)
    const inSchritten = new Set<string>(Object.values(SCHRITT_FELDER).flat());
    for (const art of ["fest", "flexibel"] as const) for (const f of felderFuerAktion(art)) expect(inSchritten.has(f), f).toBe(true);
  });

  it("die Zusammenfassung nennt jede Antwort in Worten mit dem Schritt für „Ändern“", () => {
    const fest = zusammenfassung({ art: "fest", startsAt: "2026-12-12T19:00", durationMin: "90", city: "Essen", strength: "3", repeatWeeks: "2", visibility: "private", note: "Halle B" }, "Team A", staerke, fmt);
    expect(fest.map((z) => z.label)).toEqual(["Team", "Art", "Anstoß", "Stadt", "Gesuchte Stärke", "Wiederholen", "Sichtbar", "Hinweis"]);
    expect(fest.find((z) => z.label === "Anstoß")?.wert).toContain("90 Minuten");
    expect(fest.find((z) => z.label === "Sichtbar")?.wert).toBe("Nur wer den Link bekommt");
    expect(fest.find((z) => z.label === "Gesuchte Stärke")?.schritt).toBe("wo");
    const flex = zusammenfassung({ art: "flexibel", day1: "2026-12-12", from1: "18:00", to1: "20:00", durationMin: "60", city: "Bochum", wantMin: "2", wantMax: "" }, "Team B", staerke, fmt);
    expect(flex.map((z) => z.label)).toEqual(["Team", "Art", "Zeitfenster 1", "Dauer", "Stadt", "Gesuchte Stärke", "Sichtbar"]);
    expect(flex.find((z) => z.label === "Gesuchte Stärke")?.wert).toBe("von S2 bis egal");
    expect(flex.find((z) => z.label === "Zeitfenster 1")?.wert).toBe(`${fmt(parseBerlinLocal("2026-12-12T18:00")!)} bis 20:00 Uhr`); // Datum über die Formatierung der Oberfläche, nicht roh
    expect(flex.find((z) => z.label === "Sichtbar")?.schritt).toBe("sicht");
    expect(ART_TEXT.fest.titel).toBe("Fester Termin");
  });
});

describe("Spiel suchen als Assistent: Abschluss leitet nur an die zwei bestehenden Aktionen weiter", () => {
  const createRequestAction = vi.fn(async (_p: unknown, f: FormData) => ({ error: `fest:${[...f.keys()].sort().join(",")}` }));
  const joinQueueAction = vi.fn(async (_p: unknown, f: FormData) => ({ error: `flex:${[...f.keys()].sort().join(",")}` }));
  beforeEach(() => {
    vi.resetModules();
    createRequestAction.mockClear();
    joinQueueAction.mockClear();
    vi.doMock("@/server/actions", () => ({ createRequestAction }));
    vi.doMock("@/server/matchmaking-actions", () => ({ joinQueueAction }));
    vi.doMock("@/server/turnier-only", () => ({ assertBereichOffen: vi.fn(async () => undefined) }));
  });
  const daten = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };

  it("fester Termin: createRequestAction, ohne Zeitfenster-Felder des anderen Weges", async () => {
    const { sucheAssistentAction } = await import("@/server/suche-assistent-actions");
    const r = await sucheAssistentAction(undefined, daten({ art: "fest", teamId: "t", startsAt: "2026-12-12T19:00", durationMin: "60", city: "Essen", strength: "3", repeatWeeks: "1", visibility: "public", note: "", day1: "x", wantMin: "1", boese: "1" }));
    expect(createRequestAction).toHaveBeenCalledTimes(1);
    expect(joinQueueAction).not.toHaveBeenCalled();
    expect(r?.error).toBe("fest:city,durationMin,note,repeatWeeks,startsAt,strength,teamId,visibility");
  });

  it("ein nie berührtes Feld (zum Beispiel der Hinweis) geht leer mit, nicht fehlend (die Aktionen erwarten jedes Feld)", async () => {
    const { sucheAssistentAction } = await import("@/server/suche-assistent-actions");
    await sucheAssistentAction(undefined, daten({ art: "fest", teamId: "t", startsAt: "2026-12-12T19:00" }));
    const gesendet = createRequestAction.mock.calls[0][1] as FormData;
    expect(gesendet.get("note")).toBe("");
    expect(gesendet.get("city")).toBe("");
  });

  it("flexibel: joinQueueAction, ohne Felder des festen Termins; unbekannter Weg wird abgewiesen", async () => {
    const { sucheAssistentAction } = await import("@/server/suche-assistent-actions");
    const r = await sucheAssistentAction(undefined, daten({ art: "flexibel", teamId: "t", city: "Essen", durationMin: "60", day1: "2026-12-12", from1: "18:00", to1: "20:00", wantMin: "1", wantMax: "", startsAt: "x", visibility: "private", note: "n" }));
    expect(joinQueueAction).toHaveBeenCalledTimes(1);
    expect(r?.error).toBe("flex:city,day1,day2,day3,durationMin,from1,from2,from3,note,teamId,to1,to2,to3,wantMax,wantMin");
    const falsch = await sucheAssistentAction(undefined, daten({ art: "egal", teamId: "t" }));
    expect(falsch?.error).toBeTruthy();
    expect(createRequestAction).not.toHaveBeenCalled();
  });
});

describe("Spiel suchen als Assistent: Schalter AUS bleibt der alte Weg (Wächter)", () => {
  const quelle = readFileSync("src/app/app/suche/neu/page.tsx", "utf8");
  it("der Assistent steht nur hinter dem Schalter und nur mit Captain-Team", () => {
    expect(quelle).toMatch(/teams\.length > 0 && \(await sucheAssistentAn\(\)\)/);
  });
  it("der Seitentitel bleibt bei AUS der bisherige, bei AN neutral", () => {
    expect(quelle).toContain("(await sucheAssistentAn()) ? \"Spiel suchen\" : \"Spiel mit festem Termin suchen\"");
  });
  it("das bisherige Formular und seine Texte stehen unverändert da", () => {
    for (const teil of [
      '<h1 className="text-2xl font-bold">Spiel mit festem Termin suchen</h1>',
      'Du brauchst ein Team, bei dem du Captain bist.',
      '<RequestForm teams={teams} min={min} aus={await zahlungenAus()} />',
      'redirect(`/teams/${encodeURIComponent(opponent)}`)',
    ]) expect(quelle, teil).toContain(teil);
  });
  it("der Schalter heißt suche_assistent_enabled und steht AUS", () => {
    expect(readFileSync("src/server/suche-assistent.ts", "utf8")).toContain('getSetting<boolean>("suche_assistent_enabled", false)');
  });
});

describe("Spiel suchen als Assistent: der Schalter ist fehlersicher", () => {
  it("schlägt die Einstellungsabfrage fehl, gilt AUS (kein Absturz der Seiten); sonst der gespeicherte Wert", async () => {
    vi.resetModules();
    let antwort: unknown = true;
    let wirft = false;
    vi.doMock("@/server/settings", () => ({ getSetting: async () => { if (wirft) throw new Error("db weg"); return antwort; } }));
    const { sucheAssistentAn } = await import("@/server/suche-assistent");
    expect(await sucheAssistentAn()).toBe(true);
    antwort = false;
    expect(await sucheAssistentAn()).toBe(false);
    antwort = "ja"; // nur ein echtes true schaltet ein
    expect(await sucheAssistentAn()).toBe(false);
    wirft = true;
    expect(await sucheAssistentAn()).toBe(false);
  });
});
