import { describe, expect, it } from "vitest";
import { birthDateError } from "@/lib/player-onboarding";
import { datumInWorten, isoAusTeilen, pruefeTeile, teileAusIso, unterSechzehn, verteileDatum, ziffern } from "@/lib/date-parts";

// Geburtsdatum in drei Teilen (Backlog 347): Verteilen streng, ISO für die UNVERÄNDERTE Prüfung am Server, Klartext-Fehler, Datum in Worten, Unter-16 wie der Server.
const HEUTE = new Date(Date.UTC(2026, 11, 2)); // fester Stichtag für die Tests

describe("verteileDatum (strenge Formate)", () => {
  it.each([
    ["05.05.1995", { tag: "05", monat: "05", jahr: "1995" }],
    ["5.5.1995", { tag: "5", monat: "5", jahr: "1995" }],
    ["05-05-1995", { tag: "05", monat: "05", jahr: "1995" }],
    ["05 05 1995", { tag: "05", monat: "05", jahr: "1995" }],
    ["05051995", { tag: "05", monat: "05", jahr: "1995" }],
    ["1995-05-05", { tag: "05", monat: "05", jahr: "1995" }],
    ["  15.03.1990  ", { tag: "15", monat: "03", jahr: "1990" }],
  ])("%j wird verteilt", (text, erwartet) => {
    expect(verteileDatum(text)).toEqual(erwartet);
  });

  it.each([
    "", "abc", "05.05.95", "5/5/1995", "05.05.1995; drop table", "05.05.1995<script>", "0505199", "050519955", "1995-5", "javascript:alert(1)", "05.05.1995\n05.05.1996", "١٩٩٥-٠٥-٠٥", "05.05.1995 ".repeat(10), "5", "05",
  ])("%j wird NICHT verteilt (null)", (text) => {
    expect(verteileDatum(text)).toBeNull();
  });

  it("wertet nie etwas aus: nur Ziffern mit festen Mustern, überlange und fremde Eingaben ergeben null", () => {
    expect(verteileDatum("a".repeat(5000))).toBeNull();
    expect(verteileDatum("1".repeat(8))).toEqual({ tag: "11", monat: "11", jahr: "1111" }); // formal ein Muster, die Gültigkeit prüft pruefeTeile
    expect(pruefeTeile({ tag: "11", monat: "11", jahr: "1111" }, HEUTE)).not.toBeNull(); // vor 1900
  });
});

describe("ISO für den Server", () => {
  it("setzt zweistellig zusammen und ist leer, solange etwas fehlt", () => {
    expect(isoAusTeilen({ tag: "5", monat: "3", jahr: "1990" })).toBe("1990-03-05");
    expect(isoAusTeilen({ tag: "", monat: "3", jahr: "1990" })).toBe("");
    expect(isoAusTeilen({ tag: "5", monat: "3", jahr: "199" })).toBe("");
  });
  it("Hin und zurück: teileAusIso", () => {
    expect(teileAusIso("1995-05-05")).toEqual({ tag: "05", monat: "05", jahr: "1995" });
    expect(teileAusIso("")).toEqual({ tag: "", monat: "", jahr: "" });
    expect(teileAusIso("05.05.1995")).toEqual({ tag: "", monat: "", jahr: "" });
  });
  it("die Prüfung am Server (birthDateError) bleibt die Wahrheit: was pruefeTeile durchlässt, nimmt der Server an; was er ablehnt, lehnt auch pruefeTeile ab", () => {
    const faelle = [
      { tag: "05", monat: "05", jahr: "1995" }, { tag: "31", monat: "02", jahr: "2000" }, { tag: "29", monat: "02", jahr: "2000" }, { tag: "29", monat: "02", jahr: "1999" },
      { tag: "02", monat: "12", jahr: "2026" }, { tag: "03", monat: "12", jahr: "2026" }, { tag: "01", monat: "01", jahr: "1899" }, { tag: "01", monat: "01", jahr: "1900" },
      { tag: "00", monat: "05", jahr: "1995" }, { tag: "05", monat: "13", jahr: "1995" },
    ];
    for (const t of faelle) {
      const iso = isoAusTeilen(t);
      const server = birthDateError(iso, HEUTE);
      const lokal = pruefeTeile(t, HEUTE);
      expect(lokal === null, JSON.stringify(t)).toBe(server === undefined);
    }
  });
});

describe("Klartext-Fehler und Fokusfeld", () => {
  it.each([
    [{ tag: "", monat: "", jahr: "" }, "tag", /Geburtsdatum an/],
    [{ tag: "", monat: "5", jahr: "1995" }, "tag", /den Tag/],
    [{ tag: "5", monat: "", jahr: "1995" }, "monat", /den Monat/],
    [{ tag: "5", monat: "5", jahr: "" }, "jahr", /das Jahr/],
    [{ tag: "32", monat: "5", jahr: "1995" }, "tag", /zwischen 1 und 31/],
    [{ tag: "5", monat: "13", jahr: "1995" }, "monat", /zwischen 1 und 12/],
    [{ tag: "5", monat: "5", jahr: "95" }, "jahr", /vier Ziffern/],
    [{ tag: "5", monat: "5", jahr: "1899" }, "jahr", /ab 1900/],
    [{ tag: "31", monat: "2", jahr: "2000" }, "tag", /gibt es nicht/],
    [{ tag: "5", monat: "5", jahr: "2027" }, "jahr", /Zukunft/],
  ] as const)("%j -> Fokus %s", (teile, feld, text) => {
    const f = pruefeTeile({ ...teile }, HEUTE);
    expect(f?.feld).toBe(feld);
    expect(f?.text).toMatch(text);
  });
});

describe("Datum in Worten und Unter-16", () => {
  it("nur das Datum in Worten, kein Alter", () => {
    expect(datumInWorten({ tag: "05", monat: "05", jahr: "1995" }, HEUTE)).toBe("5. Mai 1995");
    expect(datumInWorten({ tag: "31", monat: "02", jahr: "2000" }, HEUTE)).toBeNull();
    expect(datumInWorten({ tag: "05", monat: "05", jahr: "1995" }, HEUTE)).not.toMatch(/Jahre alt/);
  });
  it("Unter-16 nach derselben Regel wie der Server (Stichtag Geburtstag genau 16)", () => {
    expect(unterSechzehn({ tag: "02", monat: "12", jahr: "2010" }, HEUTE)).toBe(false); // heute 16 geworden
    expect(unterSechzehn({ tag: "03", monat: "12", jahr: "2010" }, HEUTE)).toBe(true); // morgen 16
    expect(unterSechzehn({ tag: "05", monat: "05", jahr: "1995" }, HEUTE)).toBe(false);
    expect(unterSechzehn({ tag: "05", monat: "05", jahr: "2015" }, HEUTE)).toBe(true);
    expect(unterSechzehn({ tag: "31", monat: "02", jahr: "2015" }, HEUTE)).toBe(false); // ungültiges Datum: kein Unter-16-Hinweis, sondern der Datumsfehler
  });
  it("ziffern entfernt alles außer Ziffern", () => {
    expect(ziffern("0a5-.")).toBe("05");
  });
});
