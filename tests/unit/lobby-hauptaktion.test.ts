import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LobbyAktionsleiste } from "@/app/lobby/[id]/LobbyAktionsleiste";
import { ganzSichtbar, HAUPTKNOPF, istSichtbar, leeresPflichtfeld, leisteZeigen, lobbyLeiste, leisteSichtbar, scrollWeg, vonKopfzeileGeschnitten } from "@/lib/lobby-hauptaktion";
import type { LobbyAktion } from "@/lib/lobby-stand";

// Feste Aktionsleiste der Lobby am Handy: eine Funktion je Zustand, die Leiste führt nur hin.
const lesen = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

describe("lobbyLeiste: je Zustand", () => {
  const faelle: [Exclude<LobbyAktion, null>, string][] = [
    ["anmelden", "Anmelden"],
    ["annehmen", "Herausforderung annehmen"],
    ["beitreten", "Dem Spiel beitreten"],
    ["ersatz", "Als Einspringer beitreten"],
    ["karte", "Zur Karte"],
    ["freigeben", "Zur Freigabe der Zahlung"],
    ["abstimmen", "Über die Uhrzeit abstimmen"],
    ["vorschlagen", "Uhrzeit vorschlagen"],
    ["bereit", "Bereit machen"],
    ["final", "Zur Bestätigung"],
    ["spielort", "Spielort festlegen"],
    ["spielseite", "Zur Spielseite"],
  ];
  it("jede Aktion aus lobbyStand hat genau eine Beschriftung (die Liste deckt den Typ ab)", () => {
    const typ = lesen("src/lib/lobby-stand.ts").match(/export type LobbyAktion = ([^;]+);/)![1];
    expect([...typ.matchAll(/"([a-z]+)"/g)].map((m) => m[1]).sort()).toEqual(faelle.map(([a]) => a).sort());
    for (const [aktion, text] of faelle) expect(lobbyLeiste(aktion)?.text, aktion).toBe(text);
  });
  it("ohne Hauptaktion (Veto, Halle muss zusagen, Warten, abgesagt) keine Leiste", () => {
    expect(lobbyLeiste(null)).toBeNull();
  });
  it("nur Anmelden und Spielseite sind Links; alles andere führt zum echten Hauptknopf", () => {
    for (const [aktion] of faelle) {
      const l = lobbyLeiste(aktion)!;
      expect(l.alsLink, aktion).toBe(aktion === "anmelden" || aktion === "spielseite");
      if (aktion !== "spielort") expect(l).toMatchObject({ ziel: HAUPTKNOPF, sichtbar: HAUPTKNOPF });
    }
    expect(lobbyLeiste("spielort")).toMatchObject({ ziel: "#spielort", sichtbar: `${HAUPTKNOPF}, #spielort, #spielort select` });
  });
});

describe("Wächter: genau ein Hauptknopf", () => {
  it("bei keinem oder mehreren Hauptknöpfen gibt es keine Leiste; bei genau einem nur, wenn er nicht zu sehen ist", () => {
    expect(leisteZeigen(0, false)).toBe(false);
    expect(leisteZeigen(2, false)).toBe(false);
    expect(leisteZeigen(1, true)).toBe(false);
    expect(leisteZeigen(1, false)).toBe(true);
  });
  it("mit Fokus auf der Leiste bleibt sie trotz sichtbarem Ziel, aber nie bei keinem oder mehreren Hauptknöpfen", () => {
    expect(leisteZeigen(1, true, true)).toBe(true);
    expect(leisteZeigen(0, false, true)).toBe(false);
    expect(leisteZeigen(2, false, true)).toBe(false);
    expect(leisteZeigen(0, true, true)).toBe(false);
  });
});

describe("scrollWeg: Fokus und Knopf zwischen Kopfzeile (57) und Navigation (668)", () => {
  const nach = (top: number, bottom: number) => {
    const weg = scrollWeg(top, bottom, 57, 668);
    return [top - weg, bottom - weg];
  };
  it("passt beides hinein, steht es mittig und ganz im freien Bereich", () => {
    const [t, b] = nach(900, 1200);
    expect(t - 57).toBe(668 - b);
    expect(t).toBeGreaterThan(57);
  });
  it("ist es höher als der freie Bereich, steht der obere Teil knapp unter der Kopfzeile, nie darüber", () => {
    for (const [von, bis] of [[-2, 900], [500, 1110], [1000, 1600]]) expect(nach(von, bis)[0]).toBe(65);
  });
});

describe("leeresPflichtfeld", () => {
  const feld = (name: string, valueMissing: boolean, sichtbar = true) => ({ name, validity: { valueMissing }, checkVisibility: () => sichtbar, getClientRects: () => ({ length: 1 }) });
  it("nimmt das erste sichtbare leere Pflichtfeld", () => {
    expect(leeresPflichtfeld([feld("a", false), feld("verborgen", true, false), feld("anstoss", true), feld("c", true)])?.name).toBe("anstoss");
  });
  it("ohne leeres Pflichtfeld bleibt es beim Knopf (auch bei Elementen ohne validity wie Links)", () => {
    expect(leeresPflichtfeld([feld("a", false), { name: "link", getClientRects: () => ({ length: 1 }) } as unknown as ReturnType<typeof feld>])).toBeUndefined();
    expect(leeresPflichtfeld([])).toBeUndefined();
  });
  it("die Leiste fragt dafür das Formular des Hauptknopfs", () => {
    expect(lesen("src/app/lobby/[id]/LobbyAktionsleiste.tsx")).toContain('leeresPflichtfeld([...(el.closest("form")');
  });
});

describe("istSichtbar", () => {
  const rects = (length: number) => () => ({ length });
  it("mit checkVisibility gilt dessen Antwort, auch wenn das Element Maße hat (eingeklappt)", () => {
    expect(istSichtbar({ checkVisibility: () => false, getClientRects: rects(1) })).toBe(false);
    expect(istSichtbar({ checkVisibility: () => true, getClientRects: rects(1) })).toBe(true);
  });
  it("ohne checkVisibility (Safari vor 17.4) zählen die Maße, ohne Fehler", () => {
    expect(istSichtbar({ getClientRects: rects(1) })).toBe(true);
    expect(istSichtbar({ getClientRects: rects(0) })).toBe(false);
  });
  it("die Leiste ruft checkVisibility nirgends direkt auf", () => {
    expect(lesen("src/app/lobby/[id]/LobbyAktionsleiste.tsx")).not.toContain("checkVisibility(");
  });
});

describe("ganzSichtbar", () => {
  const r = (top: number, hoehe: number) => ({ top, bottom: top + hoehe, height: hoehe });
  it("nur ganz zwischen Kopfzeile und Navigation", () => {
    expect(ganzSichtbar(r(100, 44), 57, 772)).toBe(true);
    expect(ganzSichtbar(r(750, 44), 57, 772)).toBe(false); // unter dem Mittelknopf
    expect(ganzSichtbar(r(30, 44), 57, 772)).toBe(false); // unter der Kopfzeile
    expect(ganzSichtbar(r(100, 0), 57, 772)).toBe(false);
  });
  it("ein Abschnitt, höher als der freie Bereich, gilt mit seinem Anfang in der oberen Hälfte", () => {
    expect(ganzSichtbar(r(100, 900), 57, 772)).toBe(true);
    expect(ganzSichtbar(r(600, 900), 57, 772)).toBe(false);
  });
});

describe("Leiste", () => {
  const quelle = lesen("src/app/lobby/[id]/LobbyAktionsleiste.tsx");
  it("ohne JavaScript steht keine Leiste im HTML", () => {
    const html = renderToStaticMarkup(createElement(LobbyAktionsleiste, { leiste: lobbyLeiste("bereit")! }));
    expect(html).toBe('<span hidden="" data-testid="lobby-leiste-marke"></span>');
  });
  it("sendet nichts ab, trägt eine eigene Klasse, nur am Handy, mit Namen für Screenreader", () => {
    expect(quelle).not.toMatch(/@\/server\/|action=|type="submit"|<form/);
    expect(quelle).not.toMatch(/className="[^"]*\b(btn-primary|bg-accent)\b/);
    expect(quelle).toContain('aria-label="Nächster Schritt"');
    expect(quelle).toContain("sm:hidden");
    expect(quelle).toContain("env(safe-area-inset-bottom)");
  });
  it("auch die Look-Fußzeile bekommt den Platz, nur am Handy und nur mit Leiste", () => {
    const regel = "body:has([data-look]:not([data-look-ende]):not([style*=\"display: none\"]) [data-look-fuss]:not([style*=\"display: none\"]):not([style*=\"display: none\"] *))[data-lobbyleiste] [data-look-fuss] { padding-bottom: calc(11rem + env(safe-area-inset-bottom)); }";
    expect(lesen("src/components/look/look.css").replace(/\r\n/g, "\n")).toContain(`@media (max-width: 639.98px) {\n  ${regel}\n}`);
  });
  it("Platz unten und zurücktretender Installationshinweis nur am Handy und nur mit Leiste", () => {
    const css = lesen("src/app/globals.css");
    const block = css.slice(css.indexOf(".lobby-leiste-knopf"));
    expect(block).toContain('@media (max-width: 639.98px) {\n  body[data-lobbyleiste] footer { padding-bottom: calc(11rem + env(safe-area-inset-bottom)); }\n  body[data-lobbyleiste] aside[aria-label="App installieren"] { display: none; }');
  });
});

describe("vonKopfzeileGeschnitten (PR1, CI L8: echter Knopf lugt unter der Kopfzeile hervor)", () => {
  const r = (top: number, bottom: number) => ({ top, bottom, height: bottom - top });
  it("Knopf 48 bis 92 bei Kopfzeile bis 80: nach oben abgeschnitten, unten sichtbar (keine Leiste, nie beides)", () => {
    expect(vonKopfzeileGeschnitten(r(48, 92), 80)).toBe(true);
  });
  it("Knopf ganz über der Kopfzeile, ganz im freien Bereich oder unten im Bild: nicht (Leiste darf stehen, unten deckt sie den Knopf)", () => {
    expect(vonKopfzeileGeschnitten(r(20, 60), 80)).toBe(false);
    expect(vonKopfzeileGeschnitten(r(200, 244), 80)).toBe(false);
    expect(vonKopfzeileGeschnitten(r(765, 810), 80)).toBe(false);
  });
  it("Maß 0 zählt nie", () => {
    expect(vonKopfzeileGeschnitten(r(70, 70), 80)).toBe(false);
  });
});

describe("leisteSichtbar: die ganze Entscheidung aus Maßen (PR1, Delta-Review)", () => {
  const r = (top: number, bottom: number) => ({ top, bottom, height: bottom - top });
  const OBEN = 80;
  const UNTEN = 772;
  it("Normalfälle: Knopf ganz im freien Bereich = keine Leiste; Knopf unter der Navigation oder über der Kopfzeile = Leiste", () => {
    expect(leisteSichtbar([r(300, 344)], [r(300, 344)], OBEN, UNTEN)).toBe(false);
    expect(leisteSichtbar([r(800, 844)], [r(800, 844)], OBEN, UNTEN)).toBe(true);
    expect(leisteSichtbar([r(10, 54)], [r(10, 54)], OBEN, UNTEN)).toBe(true);
  });
  it("Kopfzeilen-Fall: Knopf 48 bis 92 (unten sichtbar) = keine Leiste, nie beides; Aufruf der Regel ist hier festgenagelt", () => {
    expect(leisteSichtbar([r(48, 92)], [r(48, 92)], OBEN, UNTEN)).toBe(false);
  });
  it("Knopf unten teilweise im Bild (765 bis 810): Leiste steht (deckt Knopf und Streifen)", () => {
    expect(leisteSichtbar([r(765, 810)], [r(765, 810)], OBEN, UNTEN)).toBe(true);
  });
  it("Spielort: Feld unter der Kopfzeile abgeschnitten (nur Innenabstand sichtbar) gilt NICHT als sichtbar; die Leiste führt hin", () => {
    const feld = r(40, 100);
    const knopf = r(500, 544); // Knopf des Zustands, hier ganz im Bild; Gegenprobe unten ohne ihn
    expect(leisteSichtbar([r(900, 944)], [r(900, 944), feld], OBEN, UNTEN)).toBe(true);
    expect(leisteSichtbar([knopf], [knopf, feld], OBEN, UNTEN)).toBe(false);
  });
  it("Genau ein Hauptknopf nötig; Fokus hält die Leiste", () => {
    expect(leisteSichtbar([], [], OBEN, UNTEN)).toBe(false);
    expect(leisteSichtbar([r(300, 344), r(400, 444)], [], OBEN, UNTEN)).toBe(false);
    expect(leisteSichtbar([r(300, 344)], [r(300, 344)], OBEN, UNTEN, true)).toBe(true);
  });
  it("die Komponente ruft die Entscheidung nur über leisteSichtbar auf: jedes setZeigen( ist setZeigen(leisteSichtbar( und es steht keine eigene Logik daneben", () => {
    const q = lesen("src/app/lobby/[id]/LobbyAktionsleiste.tsx");
    const aufrufe = q.match(/setZeigen[(]/g) ?? [];
    expect(aufrufe.length, "genau ein setZeigen-Aufruf").toBe(1);
    // die GANZE Anweisung, nicht nur der Anfang: sonst bliebe „setZeigen(leisteSichtbar(…) || knoepfe.length === 0)“ grün
    expect(q).toContain("setZeigen(leisteSichtbar(knoepfe.map((e) => e.getBoundingClientRect()), ziele.map((e) => e.getBoundingClientRect()), oben, unten, fokussiert));");
    for (const eigene of ["ganzSichtbar", "vonKopfzeileGeschnitten", "leisteZeigen"]) expect(q, eigene + " nur in lobby-hauptaktion.ts").not.toContain(eigene);
  });
});
