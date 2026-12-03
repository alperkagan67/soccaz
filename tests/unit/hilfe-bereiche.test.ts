import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Q } from "@/app/hilfe/Q";
import { frageSichtbar } from "@/lib/hilfe-sichtbar";
import { pfadGesperrt } from "@/lib/turnier-only";
import { zahlungsWorte } from "@/lib/zahlungen-aus";

// Anwaltspaket 4c, Hilfe (docs/recht/entwuerfe-4c.md Abschnitte 4 und 5; kein Rechtstext): Turniere nur K.-o., Profil-Satz,
// gesperrte Bereiche werden in der Betriebsart TURNIER_ONLY nicht beschrieben.
const quelle = readFileSync("src/app/hilfe/page.tsx", "utf8");
const fragen = [...quelle.matchAll(/<Q q="([^"]+)" bereich="([^"]+)">/g)].map((m) => ({ q: m[1], bereich: m[2] }));

afterEach(() => vi.unstubAllEnvs());

describe("Hilfe: jede Frage gehört zu einem Bereich", () => {
  it("jede <Q …> hat ein bereich-Merkmal (offen oder Pfad)", () => {
    const alle = quelle.match(/<Q\s/g) ?? [];
    expect(fragen.length).toBe(alle.length);
    expect(fragen.length).toBeGreaterThan(15);
    for (const f of fragen) expect(f.bereich, f.q).toMatch(/^(offen|\/[a-z0-9/-]*)$/);
  });
  it("Fragen zu Spielsuche, Lobby, Halle und Mitspielern sind gesperrten Pfaden zugeordnet (sonst blieben sie in TURNIER_ONLY stehen)", () => {
    const soll: Record<string, string> = {
      "Wie finde ich einen Gegner?": "/matchmaking",
      "Wo sehe ich, wer gerade einen Gegner sucht?": "/suche",
      "Wer legt Termin und Ort fest?": "/lobby",
      "Was ist die Lobby?": "/lobby",
      "Was ist, wenn bei uns jemand fehlt?": "/mitspieler",
      "Ich springe für ein Team ein. Was passiert?": "/lobby",
      "Wie funktioniert ein Privatspiel?": "/lobby",
      "Ich betreibe eine Halle. Wie melde ich sie an?": "/halle/anfragen",
      "Was sind Ligen, der Profi-Tag und die Stadt-Challenge?": "/ligen",
    };
    for (const [q, b] of Object.entries(soll)) {
      expect(fragen.find((f) => f.q === q)?.bereich, q).toBe(b);
      expect(pfadGesperrt(b), `${q}: ${b} ist in TURNIER_ONLY gesperrt`).toBe(true);
    }
  });
  it("Turniere, Team, Profil und Konto bleiben in TURNIER_ONLY sichtbar (Bereich nicht gesperrt)", () => {
    for (const f of fragen.filter((x) => /Turniere|privates Turnier|Profil|Konto|Socaz\?|anfange|einladen/.test(x.q))) {
      expect(frageSichtbar(f.bereich as "offen", { TURNIER_ONLY: "1" }), f.q).toBe(true);
    }
  });
});

describe("frageSichtbar", () => {
  it("normaler Betrieb: alles sichtbar", () => {
    for (const b of ["offen", "/matchmaking", "/suche", "/lobby", "/halle/anfragen", "/ligen", "/profitag", "/mitspieler", "/turniere"] as const) expect(frageSichtbar(b, {}), b).toBe(true);
    expect(frageSichtbar("/matchmaking", { TURNIER_ONLY: "0" })).toBe(true);
  });
  it("TURNIER_ONLY=1: gesperrte Bereiche fehlen, offene und Turniere bleiben", () => {
    const env = { TURNIER_ONLY: "1" };
    for (const b of ["/matchmaking", "/suche", "/lobby", "/halle/anfragen", "/ligen", "/profitag", "/mitspieler"] as const) expect(frageSichtbar(b, env), b).toBe(false);
    for (const b of ["offen", "/turniere"] as const) expect(frageSichtbar(b, env), b).toBe(true);
  });
});

describe("Frage-Baustein (Rendertest)", () => {
  // eslint-disable-next-line react/no-children-prop -- Q verlangt children; createElement mit Kind-Argument passt nicht zum Typ
  const html = (bereich: "offen" | "/lobby") => renderToStaticMarkup(createElement(Q, { q: "Frage?", bereich, children: createElement("p", null, "Antwort") }));
  it("normal: Frage und Antwort stehen da", () => {
    vi.stubEnv("TURNIER_ONLY", "0");
    expect(html("/lobby")).toContain("Frage?");
    expect(html("/lobby")).toContain("Antwort");
  });
  it("TURNIER_ONLY=1: gesperrter Bereich erzeugt nichts, offene Frage bleibt", () => {
    vi.stubEnv("TURNIER_ONLY", "1");
    expect(html("/lobby")).toBe("");
    expect(html("offen")).toContain("Frage?");
  });
});

describe("Hilfe-Texte", () => {
  const turniere = /<Q q="Wie laufen Turniere\?" bereich="\/turniere">([\s\S]*?)<\/Q>/.exec(quelle)?.[1] ?? "";
  it("Turniere: nur K.-o., kein Liga-, Gruppenmodus und kein Startgeld", () => {
    expect(turniere).toContain("K.-o.-System");
    expect(turniere).toContain("Wer ein Spiel verliert, scheidet aus");
    for (const verboten of [/Gruppenmodus/, /Liga-/, /Startgeld/, /Gruppen/]) expect(turniere).not.toMatch(verboten);
    expect(quelle).not.toMatch(/mit Startgeld/);
    expect(zahlungsWorte(turniere.split("ZAHLUNGEN_AUS_HINWEIS").join(" ")), "kein Zahlungswort (Modus Zahlungen AUS); der Hinweissatz selbst ist erlaubt").toEqual([]);
  });
  it("Profil: privat = nur der Name; Geburtsdatum und E-Mail sehen andere nicht (Entwurf 4c Abschnitt 4)", () => {
    expect(quelle).toContain("dann sehen andere Spieler nur deinen Namen");
    expect(quelle).toContain("Dein Geburtsdatum und deine E-Mail sehen andere Spieler nicht.");
    expect(quelle).not.toContain("sieht niemand");
  });
  it("Profil für Gäste: nur auf ausdrückliche Erlaubnis, der Umfang kommt aus der einen Quelle GAST_SICHT_TEXT, Gäste sehen auf dem Profil weder kommende Spiele noch Ergebnisse (öffentliche Spiele bleiben auf /spiele sichtbar)", () => {
    expect(quelle).toContain("sehen dein Profil nur, wenn du es dafür ausdrücklich erlaubst");
    expect(quelle).toContain("{GAST_SICHT_TEXT}");
    expect(quelle).toContain("Auf deinem Profil sehen Gäste keine kommenden Spiele und keine Ergebnisse");
  });
});
