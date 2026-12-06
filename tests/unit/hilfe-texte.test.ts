import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auszeichnen, fettAnzahl, fuelle, istInternerPfad, linkZiele } from "@/lib/hilfe-auszeichnung";
import { HILFE_DE, HILFE_EN, type Absatz, type Frage, type HilfeTexte, type Variante } from "@/lib/hilfe-texte";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

// Hilfe in Deutsch und Englisch (docs/ux/hilfe-de-en.md): gleiche Struktur, gleiche Verweise, keine unsicheren Links, der Modus „Zahlungen AUS“ nennt in beiden Sprachen kein Geld.
const sprachen: Array<[string, HilfeTexte]> = [["de", HILFE_DE], ["en", HILFE_EN]];
const alleFragen = (h: HilfeTexte): Frage[] => h.gruppen.flatMap((g) => g.fragen);
const varianten = (v: Variante): string[] => (typeof v === "string" ? [v] : [v.an, v.aus]);
const texteVon = (f: Frage): string[] => [f.q, ...(f.absaetze ?? []).flatMap((a: Absatz) => varianten(a.text)), ...(f.liste ?? [])];
const platzhalter = (s: string): string[] => [...s.matchAll(/\{([A-Za-z0-9]+)\}/g)].map((m) => m[1]).sort();
const BEKANNT = new Set(["p60", "p90", "anteil12", "hinweis", "gast", "anmeldeweg"]);

describe("Hilfe-Texte: Parität zwischen Deutsch und Englisch", () => {
  it("gleiche Gruppen und Fragen in gleicher Reihenfolge, gleiche Bereiche und Modi", () => {
    expect(HILFE_EN.gruppen.map((g) => [g.id, g.anker ?? "", g.nur ?? ""])).toEqual(HILFE_DE.gruppen.map((g) => [g.id, g.anker ?? "", g.nur ?? ""]));
    for (const [i, g] of HILFE_DE.gruppen.entries()) {
      expect(HILFE_EN.gruppen[i].fragen.map((f) => [f.id, f.bereich]), g.id).toEqual(g.fragen.map((f) => [f.id, f.bereich]));
    }
  });

  it("je Frage gleich viele Absätze und Listenpunkte, gleiche Form (Text oder Zahlungen-AN/AUS), gleiche Nummerierung und Größe", () => {
    const en = alleFragen(HILFE_EN);
    for (const [i, f] of alleFragen(HILFE_DE).entries()) {
      const e = en[i];
      expect(e.absaetze?.length ?? 0, f.id).toBe(f.absaetze?.length ?? 0);
      expect(e.liste?.length ?? 0, f.id).toBe(f.liste?.length ?? 0);
      expect(Boolean(e.geordnet), f.id).toBe(Boolean(f.geordnet));
      (f.absaetze ?? []).forEach((a, k) => {
        expect(typeof e.absaetze![k].text, `${f.id} Absatz ${k}`).toBe(typeof a.text);
        expect(Boolean(e.absaetze![k].klein), `${f.id} Absatz ${k}`).toBe(Boolean(a.klein));
      });
    }
  });

  it("dieselben Linkziele, dieselbe Zahl Hervorhebungen und dieselben Platzhalter je Text", () => {
    const en = alleFragen(HILFE_EN);
    for (const [i, f] of alleFragen(HILFE_DE).entries()) {
      const d = texteVon(f).slice(1); // ohne die Frage selbst
      const e = texteVon(en[i]).slice(1);
      expect(e.length, f.id).toBe(d.length);
      d.forEach((text, k) => {
        expect(linkZiele(e[k]), `${f.id} #${k} Links`).toEqual(linkZiele(text));
        expect(fettAnzahl(e[k]), `${f.id} #${k} fett`).toBe(fettAnzahl(text));
        expect(platzhalter(e[k]), `${f.id} #${k} Platzhalter`).toEqual(platzhalter(text));
      });
    }
    expect(linkZiele(HILFE_EN.einleitung)).toEqual(linkZiele(HILFE_DE.einleitung));
  });
});

describe("Hilfe-Texte: Sicherheit und Vollständigkeit", () => {
  for (const [name, h] of sprachen) {
    it(`${name}: nur interne Linkziele, nur bekannte Platzhalter, keine rohen Auszeichnungsreste`, () => {
      const texte = [h.einleitung, h.titel, ...h.gruppen.map((g) => g.titel), ...h.gruppen.flatMap((g) => g.fragen.flatMap(texteVon))];
      for (const t of texte) {
        for (const href of linkZiele(t)) expect(istInternerPfad(href), `${name}: ${href}`).toBe(true);
        for (const ph of platzhalter(t)) expect(BEKANNT.has(ph), `${name}: Platzhalter ${ph}`).toBe(true);
        const rest = auszeichnen(t).filter((x) => x.art === "text").map((x) => x.text).join("");
        expect(rest, `${name}: Rest in „${t.slice(0, 40)}“`).not.toMatch(/\*\*|\]\(|<[a-z]/i);
      }
    });
    it(`${name}: im Modus Zahlungen AUS steht kein Geld im Text (Abschnitt Geld und Zahlung fehlt, die Varianten sind frei von Zahlungswörtern)`, () => {
      // Fragen, Gruppentitel und Absätze aller im Modus AUS sichtbaren Gruppen. Ausgenommen ist nur die Gruppe „gebuehrAus“ (Titel und Frage): Sie IST die Antwort auf die Gebührenfrage
      // („Teilnahme und Gebühr“ / „Participation and fees“, „Was kostet die Teilnahme?“) und sagt, dass alles kostenlos ist; ihre Absätze werden trotzdem geprüft.
      const sichtbar = h.gruppen.filter((g) => g.nur !== "an");
      const texte = sichtbar.flatMap((g) => [...(g.id === "gebuehrAus" ? [] : [g.titel]), ...g.fragen.flatMap((f) => [...(g.id === "gebuehrAus" ? [] : [f.q]), ...(f.absaetze ?? []).flatMap((x) => (typeof x.text === "string" ? [x.text] : [x.text.aus])), ...(f.liste ?? [])])]);
      const ohneHinweis = texte.map((t) => t.replace("{hinweis}", "")).join(" ");
      if (name === "de") expect(zahlungsWorte(ohneHinweis)).toEqual([]);
      else expect(ohneHinweis).not.toMatch(/(pay|paid|payment|charged|price|prices|refund|refunded|card|fee|fees|cost|costs|€|euro)/i);
    });
  }

  it("Englische Wortwahl nach Entscheid t2q: open games, venue selection, substitute players; kein „Team-Admin“", () => {
    const en = JSON.stringify(HILFE_EN);
    for (const w of ["Open games", "venue selection", "substitute players", "Captain", "waiting area"]) expect(en, w).toContain(w);
    expect(en).not.toMatch(/Team-Admin|venue vote|Hallenwahl|captains?|waiting list/); // Captain als Rollenname immer groß (wie die Oberfläche)
    expect(JSON.stringify(HILFE_DE)).not.toContain("Team-Admin");
  });

  it("die deutschen Platzhaltertexte kommen aus den einen Quellen; die englischen haben dieselbe Zahl Aufzählungspunkte und Sätze", async () => {
    const { GAST_SICHT_TEXT } = await import("@/lib/profil-gast");
    const { ZAHLUNGEN_AUS_HINWEIS } = await import("@/lib/zahlungen-aus");
    expect(HILFE_DE.gastSicht).toBe(GAST_SICHT_TEXT);
    expect(HILFE_DE.hinweis).toBe(ZAHLUNGEN_AUS_HINWEIS);
    const posten = (x: string) => x.split(/, | und | and /).length;
    expect(posten(HILFE_EN.gastSicht)).toBe(posten(HILFE_DE.gastSicht));
    expect(HILFE_EN.hinweis.split(". ").length).toBe(HILFE_DE.hinweis.split(". ").length);
    expect(HILFE_EN.hinweis).toContain("Socaz");
  });

  it("fuelle setzt bekannte Platzhalter ein und lässt unbekannte stehen", () => {
    expect(fuelle("Bei 12 Spielern {anteil12}, {x}", { anteil12: "5,00 €" })).toBe("Bei 12 Spielern 5,00 €, {x}");
  });

  it("die Datei enthält keine Team-Admin-Schreibweise und importiert nur den Bereichstyp", () => {
    const quelle = readFileSync("src/lib/hilfe-texte.ts", "utf8");
    expect(quelle).not.toMatch(/Team-Admin/);
    expect(quelle).toContain('import type { HilfeBereich } from "./hilfe-sichtbar";');
  });
});

// Backlog 428: „Wie fange ich an?“ nennt die Anmeldewege je Schalter der Apple-Anmeldung (wie die Datenschutzerklärung), in beiden Sprachen.
describe("Anmeldewege in 'Wie fange ich an?' (Apple-Schalter)", () => {
  const anfang = (h: HilfeTexte) => alleFragen(h).find((f) => f.id === "anfangen")!;
  it("beide Sprachen: erster Schritt nutzt {anmeldeweg}, kein fest eingetragener Google-Weg", () => {
    for (const [name, h] of sprachen) {
      expect(anfang(h).liste![0], name).toContain("{anmeldeweg}");
      expect(anfang(h).liste![0], name).not.toMatch(/Google/);
    }
  });
  it("ohne Apple nur Google, mit Apple Google und Apple (de und en)", () => {
    expect(fuelle(anfang(HILFE_DE).liste![0], { anmeldeweg: HILFE_DE.anmeldeweg.ohneApple })).toBe("Mit Google anmelden (kein Passwort).");
    expect(fuelle(anfang(HILFE_DE).liste![0], { anmeldeweg: HILFE_DE.anmeldeweg.mitApple })).toBe("Mit Google oder Apple anmelden (kein Passwort).");
    expect(fuelle(anfang(HILFE_EN).liste![0], { anmeldeweg: HILFE_EN.anmeldeweg.ohneApple })).toBe("Sign in with Google (no password).");
    expect(fuelle(anfang(HILFE_EN).liste![0], { anmeldeweg: HILFE_EN.anmeldeweg.mitApple })).toBe("Sign in with Google or Apple (no password).");
  });
  it("Wächter: die Seite wählt den Weg über appleLoginAktiv (dieselbe Quelle wie die Datenschutzerklärung)", () => {
    const seite = readFileSync("src/app/hilfe/page.tsx", "utf8");
    expect(seite).toContain('import { appleLoginAktiv } from "@/lib/legal";');
    expect(seite).toContain("anmeldeweg: appleLoginAktiv() ? h.anmeldeweg.mitApple : h.anmeldeweg.ohneApple");
    expect(readFileSync("src/app/datenschutz/page.tsx", "utf8")).toContain("appleLoginAktiv()");
  });
});
