import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alsAnzeige, alsSperrzeit, alsUhrzeit, montagZeiten, parseOeffnungszeiten, parseSperre, werktageUebernommen, WERKTAGE_HINWEIS, WERKTAGE_TASTE } from "@/lib/halle-kalender";

const form = (werte: Record<string, string>) => ({ get: (n: string) => (n in werte ? werte[n] : null) });

describe("parseOeffnungszeiten", () => {
  it("nur Tage mit Haken; Uhrzeiten in Minuten; bis 00:00 heißt Mitternacht", () => {
    const r = parseOeffnungszeiten(form({ "open-1": "on", "von-1": "17:00", "bis-1": "21:30", "open-6": "on", "von-6": "10:00", "bis-6": "00:00", "von-2": "09:00", "bis-2": "10:00" }));
    expect(r).toEqual({ ok: true, zeiten: [{ weekday: 1, opensMin: 1020, closesMin: 1290 }, { weekday: 6, opensMin: 600, closesMin: 1440 }] });
  });
  it("kein Haken: leer (Zeiten auf Anfrage)", () => {
    expect(parseOeffnungszeiten(form({}))).toEqual({ ok: true, zeiten: [] });
  });
  it("Fehler je Feld: fehlende oder ungültige Uhrzeit, Ende nicht nach Beginn", () => {
    const r = parseOeffnungszeiten(form({ "open-1": "on", "von-1": "", "bis-1": "21:00", "open-2": "on", "von-2": "18:00", "bis-2": "17:00", "open-3": "on", "von-3": "25:00", "bis-3": "26:00", "open-4": "on", "von-4": "18:00", "bis-4": "18:00" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["bis-2", "bis-3", "bis-4", "von-1", "von-3"]);
  });
  it("00:00 bis 00:00 ist kein gültiger Zeitraum", () => {
    expect(parseOeffnungszeiten(form({ "open-1": "on", "von-1": "00:00", "bis-1": "00:00" })).ok).toBe(false);
  });
});

describe("parseSperre", () => {
  it("Berliner Ortszeit; Winterzeit UTC+1", () => {
    const r = parseSperre(form({ von: "2030-01-10T10:00", bis: "2030-01-10T12:00" }));
    expect(r.ok && r.von.toISOString()).toBe("2030-01-10T09:00:00.000Z");
  });
  it("Fehler: leer, ungültig, Ende nicht nach Beginn", () => {
    expect(parseSperre(form({}))).toEqual({ ok: false, errors: { von: expect.any(String), bis: expect.any(String) } });
    expect(parseSperre(form({ von: "2030-13-40T10:00", bis: "2030-01-10T12:00" })).ok).toBe(false);
    const r = parseSperre(form({ von: "2030-01-10T12:00", bis: "2030-01-10T12:00" }));
    expect(r.ok).toBe(false);
  });
});

describe("Komfort-Taste: Montag auf Dienstag bis Freitag", () => {
  it("Zeiten von Montag nur bei geöffnetem Montag und gültigem Zeitraum (bis 00:00 heißt Mitternacht)", () => {
    expect(montagZeiten(true, "17:00", "21:30")).toEqual({ von: "17:00", bis: "21:30" });
    expect(montagZeiten(true, "10:00", "00:00")).toEqual({ von: "10:00", bis: "00:00" });
    expect(montagZeiten(false, "17:00", "21:30")).toBeNull();
    for (const [von, bis] of [["", "21:30"], ["17:00", ""], ["21:30", "17:00"], ["17:00", "17:00"], ["00:00", "00:00"], ["25:00", "26:00"], ["abc", "def"]]) {
      expect(montagZeiten(true, von, bis), `${von} bis ${bis}`).toBeNull();
    }
  });
  it("Texte: die Taste und der Hinweis sagen, dass Dienstag bis Freitag ersetzt werden; die Rückmeldung nennt die Zeiten und den nächsten Schritt", () => {
    expect(WERKTAGE_TASTE).toBe("Montagszeiten auf Dienstag bis Freitag übernehmen");
    expect(WERKTAGE_HINWEIS).toMatch(/Ersetzt die Zeiten von Dienstag bis Freitag/);
    expect(WERKTAGE_HINWEIS).toMatch(/Samstag und Sonntag bleiben/);
    expect(werktageUebernommen("17:00", "21:30", "Noch nicht gespeichert.")).toBe("Dienstag bis Freitag haben jetzt die Zeiten von Montag (17:00 bis 21:30). Noch nicht gespeichert.");
  });
});

describe("Anzeige", () => {
  it("Sperrzeit mit Jahr, Berliner Zeit (Winterzeit +1 Stunde)", () => {
    expect(alsSperrzeit(new Date("2030-01-10T09:00:00Z"))).toMatch(/10\.01\.2030, 10:00 Uhr$/);
    expect(alsSperrzeit(new Date("2030-07-10T09:00:00Z"))).toMatch(/10\.07\.2030, 11:00 Uhr$/);
  });
  it("Uhrzeit und 24:00", () => {
    expect(alsUhrzeit(1020)).toBe("17:00");
    expect(alsAnzeige(1440)).toBe("24:00");
    expect(alsUhrzeit(1440)).toBe("00:00"); // fürs Zeitfeld: Mitternacht
  });
});

describe("Seite und Aktionen", () => {
  const lies = (f: string) => readFileSync(f, "utf8");
  it("die Seite prüft den Zugang serverseitig; jede Aktion nimmt die Nutzer-ID aus der Sitzung und keine aus dem Formular", () => {
    expect(lies("src/app/halle/kalender/page.tsx")).toContain('requireVenueManager("/halle/kalender")');
    const a = lies("src/server/venue-calendar-actions.ts");
    expect(a.match(/requireUser\(/g)).toHaveLength(1);
    expect(a).not.toMatch(/formData\.get\(["']userId/);
    expect(a).toContain('"use server"');
  });
});

describe("Vorbelegung ist ein Vorschlag (Backlog 353)", () => {
  const lies = (f: string) => readFileSync(f, "utf8");
  it("istVorschlag trifft nur genau 16:00 bis 22:00; der Hinweis nennt die Zeiten und bittet um Anpassung", async () => {
    const { istVorschlag, VORSCHLAG_HINWEIS, STANDARD_VON, STANDARD_BIS } = await import("@/lib/halle-kalender");
    expect(istVorschlag(STANDARD_VON, STANDARD_BIS)).toBe(true);
    expect(istVorschlag("16:00", "21:45")).toBe(false);
    expect(istVorschlag("", "")).toBe(false);
    expect(VORSCHLAG_HINWEIS).toContain(`${STANDARD_VON} bis ${STANDARD_BIS}`);
    expect(VORSCHLAG_HINWEIS).toContain("Vorschlag");
  });
  it("Kalender und Onboarding zeigen den Hinweis nur bei geöffnetem Tag mit genau den Vorbelegungszeiten", () => {
    expect(lies("src/app/halle/kalender/KalenderForm.tsx")).toContain("t.offen && istVorschlag(t.von, t.bis)");
    expect(lies("src/app/halle/anfragen/HalleOnboarding.tsx")).toContain('p.werte[`open-${n}`] === "on" && istVorschlag(');
  });
});
