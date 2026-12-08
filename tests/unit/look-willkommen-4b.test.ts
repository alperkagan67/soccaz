import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Paket 4b: Willkommen im Look (Position als Knöpfe, Stadt als Combobox mit Suche) und Teamkontext auf der Anmeldeseite.
const wahl = vi.hoisted(() => ({ zeilen: [] as unknown[], fehler: false, abfragen: 0 }));
vi.mock("@/db", () => {
  const kette = {
    select: () => kette,
    from: () => kette,
    innerJoin: () => kette,
    where: () => {
      wahl.abfragen++;
      if (wahl.fehler) return Promise.reject(new Error("Datenbank nicht erreichbar"));
      return Promise.resolve(wahl.zeilen);
    },
  };
  return { db: kette };
});

import { genauerTreffer, sucheStaedte } from "@/lib/stadt-suche";
import { CITIES, POSITIONS } from "@/lib/validation";
import { einladungKontext } from "@/server/einladung-kontext";

const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";

describe("Suche in der Städteliste", () => {
  it("ohne Unterschied bei Groß-/Kleinschreibung und Umlauten (Koeln, Koln, KÖLN finden Köln; Muenster findet Münster; Dusseldorf und Duesseldorf finden Düsseldorf)", () => {
    for (const e of ["Koeln", "koln", "KÖLN", "köl"]) expect(sucheStaedte(e, CITIES), e).toContain("Köln");
    expect(sucheStaedte("Muenster", CITIES)).toEqual(["Münster"]);
    for (const e of ["Dusseldorf", "Duesseldorf"]) expect(sucheStaedte(e, CITIES), e).toEqual(["Düsseldorf"]);
  });
  it("Städte, die mit der Eingabe beginnen, stehen vor denen, die sie nur enthalten; leere Eingabe = ganze Liste in Listenreihenfolge", () => {
    expect(sucheStaedte("", CITIES)).toEqual([...CITIES]);
    const mitE = sucheStaedte("e", CITIES);
    const ersterNichtAnfang = mitE.findIndex((s) => !/^e/i.test(s));
    const letzterAnfang = mitE.map((s) => /^e/i.test(s)).lastIndexOf(true);
    expect(ersterNichtAnfang === -1 || ersterNichtAnfang > letzterAnfang).toBe(true);
  });
  it("kein Treffer = leere Liste; genauerTreffer liefert nur Listeneinträge, nie den Freitext", () => {
    expect(sucheStaedte("Atlantis", CITIES)).toEqual([]);
    expect(genauerTreffer("Atlantis", CITIES)).toBeUndefined();
    expect(genauerTreffer("  essen ", CITIES)).toBe("Essen");
    expect(genauerTreffer("koeln", CITIES)).toBe("Köln");
    expect(genauerTreffer("", CITIES)).toBeUndefined();
    expect(genauerTreffer("Ess", CITIES), "Teilwort ist kein genauer Treffer").toBeUndefined();
  });
});

describe("Teamkontext auf der Anmeldeseite (Server)", () => {
  beforeEach(() => {
    wahl.zeilen = [];
    wahl.fehler = false;
    wahl.abfragen = 0;
  });
  it("gültiger Link: nur Teamname und Stadt", async () => {
    wahl.zeilen = [{ teamName: "FC Lichtblick", city: "Bottrop" }];
    expect(await einladungKontext(`/einladung/${TOKEN}`)).toEqual({ teamName: "FC Lichtblick", city: "Bottrop" });
    expect(wahl.abfragen).toBe(1);
  });
  it("unbekannt, abgelaufen (die Abfrage filtert) und Datenbankfehler sind IDENTISCH null, mit genau einer Abfrage", async () => {
    wahl.zeilen = [];
    expect(await einladungKontext(`/einladung/${TOKEN}`)).toBeNull();
    wahl.fehler = true;
    expect(await einladungKontext(`/einladung/${TOKEN}`)).toBeNull();
    expect(wahl.abfragen).toBe(2);
  });
  it("kein Muster eines echten Tokens = keine Abfrage (zu kurz, zu lang, fremde Zeichen, anderer Pfad, Protokoll)", async () => {
    for (const next of ["/einladung/zu-kurz", `/einladung/${TOKEN}x`, `/einladung/${TOKEN.slice(1)}!`, "/app", "//evil.example/einladung/" + TOKEN, `https://x.example/einladung/${TOKEN}`, `/einladung/${TOKEN}?a=1`, ""]) {
      expect(await einladungKontext(next), next).toBeNull();
    }
    expect(wahl.abfragen).toBe(0);
  });
  it("das Token wird nirgends ausgegeben (keine Protokollausgabe im Modul), kein users-Import, nur Teamname und Stadt werden gelesen", () => {
    const q = lesen("src/server/einladung-kontext.ts");
    expect(q).not.toMatch(/console\.|logger|log\(/);
    expect(q).not.toMatch(/import \{[^}]*\busers\b[^}]*\} from/); // das Wort steht im Kommentar; geprüft wird der Import
    expect(q).toContain('import { invites, teams } from "@/db/schema";');
    expect(q).toContain("teamName: teams.name, city: teams.city");
    expect(q).toContain("gt(invites.expiresAt, sql`now()`)");
  });
});

describe("Willkommen im Look: Quelltext", () => {
  it("nur mit look: PlayerOnboarding hat je Oberfläche und je „mit/ohne Einladung“ eine Schrittliste (Auswahlfelder bleiben), die Look-Listen nutzen Combobox und Knopfgruppe", () => {
    const s = lesen("src/app/willkommen/PlayerOnboarding.tsx");
    expect(s).toContain('buildPlayerSteps(look = false, hatEinladung = false, locale: Locale = "de")');
    expect(s).toContain("const STEPS = buildPlayerSteps();");
    expect(s).toContain("const STEPS_EINLADUNG = buildPlayerSteps(false, true);");
    expect(s).toContain("const STEPS_LOOK = buildPlayerSteps(true);");
    expect(s).toContain("const STEPS_LOOK_EINLADUNG = buildPlayerSteps(true, true);");
    expect(s).toContain("const schritte = locale === \"en\" ? STEPS_EN[Number(look)][Number(hatEinladung)] : look ? (hatEinladung ? STEPS_LOOK_EINLADUNG : STEPS_LOOK) : hatEinladung ? STEPS_EINLADUNG : STEPS;");
    expect(s).toContain("<StadtCombobox p={p} staedte={CITIES} locale={locale} />");
    expect(s).toContain("<PositionGruppe p={p} locale={locale} />");
    expect(s).toContain('<select className={FIELD_CONTROL} {...p.feld("city")}>'); // bisheriger Pfad bleibt
    expect(s).toContain('<select className={FIELD_CONTROL} {...p.feld("position")}>');
  });
  it("Position: fünf Knöpfe mit den vorhandenen Werten (Beschriftung aus position-anzeige.ts: Torwart, Sturm = Angriff), nichts vorausgewählt, Pflicht, Radio-Gruppe", () => {
    const s = lesen("src/app/willkommen/PositionGruppe.tsx");
    for (const [wert] of [["Torwart"], ["Abwehr"], ["Mittelfeld"], ["Angriff"], ["Flexibel"]]) {
      expect(s).toContain(`"${wert}"`);
      expect(POSITIONS as readonly string[]).toContain(wert);
    }
    expect(s).toContain('["Torwart", positionAnzeige("Torwart")]');
    expect(s).toContain('["Angriff", positionAnzeige("Angriff")]');
    expect(lesen("src/lib/position-anzeige.ts")).toContain('Torwart: "Torwart", Abwehr: "Abwehr", Mittelfeld: "Mittelfeld", Angriff: "Sturm", Flexibel: "Flexibel"');
    expect(s).toContain('type="radio"');
    expect(s).toContain("checked={gewaehlt === wert}");
    expect(s).toContain('const gewaehlt = p.werte.position ?? "";'); // keine Vorbelegung
    expect(s).toContain('aria-required="true"');
    expect(s).toContain("data-fehler-fokus"); // der Fehler bekommt den Fokus
  });
  it("Stadt: Combobox nach ARIA 1.2 (Rolle, expanded, controls, activedescendant, Listbox/Option), Pfeile, Enter, Esc, kein Freitext", () => {
    const s = lesen("src/app/willkommen/StadtCombobox.tsx");
    for (const t of ['role="combobox"', "aria-expanded={offen}", "aria-controls={listeId}", "aria-activedescendant", 'role="listbox"', 'role="option"', "aria-autocomplete=\"list\"", '"ArrowDown"', '"ArrowUp"', '"Enter"', '"Escape"']) expect(s, t).toContain(t);
    expect(s).toContain('p.setze("city", genau ?? "")'); // nie Freitext: ohne genauen Treffer bleibt der Wert leer
    expect(s).toContain("Bitte wähle eine Stadt aus der Liste.");
    expect(s).toContain('role="status"'); // Anzahl der Treffer für Screenreader
    expect(s).toContain("onMouseDown"); // Auswahl per Zeiger, ohne dass das Feld den Fokus verliert
  });
  it("Server und Prüfung unverändert: Pflichtfeld Position und Stadt aus der Liste kommen aus dem bisherigen Schema", () => {
    const v = lesen("src/lib/validation.ts");
    expect(v).toContain('position: z.enum(POSITIONS, { message: "Bitte wähle eine Position." })');
    expect(v).toMatch(/city: z\.enum\(CITIES/);
    expect(POSITIONS).toEqual(["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"]);
  });
  it("Anmelden: Teamkontext nur mit gültigem Link, im Look-Zweig; Header-Knopf wird über den Look-Marker neutral (Header.tsx bleibt unberührt)", () => {
    const seite = lesen("src/app/anmelden/page.tsx");
    expect(seite).toContain("const einladung = await einladungKontext(next);");
    expect(seite).toContain("<AnmeldenLook einladung={einladung} ");
    expect(seite.indexOf("einladungKontext(next)")).toBeGreaterThan(seite.indexOf("if (await lookAn())")); // nur im Look-Zweig
    const look = lesen("src/app/anmelden/AnmeldenLook.tsx");
    expect(look).toContain("data-look-anmelden");
    expect(look).toContain('data-testid="anmelden-einladung"');
    expect(lesen("src/components/look/look.css")).toContain('header a.btn-primary[href="/anmelden"]');
    expect(lesen("src/components/Header.tsx")).not.toMatch(/data-look/);
  });
  it("Stil nur in der Willkommen-Variante: zentriert am Desktop, Pflichtfeld-Zusatz klein und gedämpft, Aktionsleiste ohne Rechteck", () => {
    const css = lesen("src/app/app/turniere/neu/assistent-look.css");
    const teil = css.slice(css.indexOf("Willkommen, Paket 4b"));
    expect(teil).toContain("@media (min-width: 900px) { .ak-willkommen .ak-raum { grid-template-columns: minmax(0, 40rem); } }");
    expect(teil).toContain(".ak-willkommen .ak-aktionen { background: none; position: static; }");
    expect(teil).toMatch(/font-size: 0\.875rem; font-weight: 500; color: #8a9d92/);
    expect(teil).toContain(".ak-pos:has(> input:checked)");
  });
});

describe("Willkommen 4b, Prüfer-Nachlauf", () => {
  it("Anzeige durchgehend Torwart/Sturm (eine Quelle), gespeichert bleibt Torwart/Angriff; die Kurzzeile nutzt die Beschriftung in beiden Darstellungen (ohne look-Prop)", () => {
    const g = lesen("src/app/willkommen/PositionGruppe.tsx");
    expect(g).toContain("export const positionBeschriftung");
    const o = lesen("src/app/willkommen/PlayerOnboarding.tsx");
    expect(o).toContain('w.position ? wk(locale, positionBeschriftung(w.position)) : ""');
    expect(o).toContain("<Kurzzeile p={p} locale={locale} />");
    expect(g).toContain('p.setze("position", wert)'); // der Wert, nicht die Beschriftung, wird gespeichert
  });
  it("Combobox: Tippen ersetzt die gewählte Stadt (Text beim Fokus markiert), ohne Treffer kein leerer Streifen, Hinweis nach der Wahl weg", () => {
    const s = lesen("src/app/willkommen/StadtCombobox.tsx");
    expect(s).toContain("e.currentTarget.select()");
    expect(s).toContain("(wert && getippt === null)"); // auch bei vorhandenem Fokus markiert ein Klick die gewählte Stadt
    expect(s).toContain("{offen && treffer.length > 0 && (");
    expect(s).toContain("{!wert && (");
    expect(s).toContain('[wert ? null : hilfeId, fehlerText ? fehlerId : null]');
  });
  it("Position: gewählt = Häkchen und dickerer Rahmen (nicht nur Farbe), Raster 3 + 2, Abstand zum Fehler; Willkommen 1440: Kopf auf der Achse des Formulars", () => {
    const css = lesen("src/app/app/turniere/neu/assistent-look.css");
    const teil = css.slice(css.indexOf("Willkommen, Prüfer 4b"));
    expect(teil).toContain(".ak-pos:has(> input:checked)::before { display: block; }");
    expect(teil).toContain(".ak-pos:has(> input:checked) { border-width: 3px; }");
    expect(teil).toContain(".ak-pos:nth-child(n + 4) { grid-column: span 3; }");
    expect(teil).toContain(".ak-pos-gruppe > p.error { margin-top: 1rem; }");
    expect(teil).toContain(".ak-willkommen .ak-kopf .ak-weit { max-width: 43rem; }");
  });
});

describe("Suche: Wortanfänge statt Teilstrings", () => {
  it("„es“ findet Essen, nicht Düsseldorf (Umschrift) und nichts mitten im Wort; „ruhr“ findet Mülheim an der Ruhr (zweites Wort); „dü“ findet Duisburg und Düsseldorf", () => {
    expect(sucheStaedte("Es", CITIES)).toEqual(["Essen"]);
    expect(sucheStaedte("ruhr", CITIES)).toEqual(["Mülheim an der Ruhr"]);
    expect(sucheStaedte("sen", CITIES)).toEqual([]);
    expect(sucheStaedte("dü", CITIES)).toEqual(["Duisburg", "Düsseldorf"]);
  });
});
