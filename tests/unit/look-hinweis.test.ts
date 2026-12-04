import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { buildCsp } from "@/lib/csp";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_FRIST_MS, LOOK_HINWEIS_SCHLUESSEL, LOOK_HINWEIS_SKRIPT, LOOK_HINWEIS_STIL, hinweisAbbauen, type HinweisUmgebung } from "@/lib/look-hinweis";

// Look-Hinweis gegen den hellen ersten Frame: statisches Skript im <head>, ein Bit im Browser (sessionStorage), nur mit gesetztem Hinweis passiert etwas.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

/** Führt das Skript in einer minimalen Umgebung aus und meldet, welche Attribute am <html> gesetzt wurden. */
function laufen(speicher: { getItem: (k: string) => string | null } | null): string[] {
  const gesetzt: string[] = [];
  const kontext = vm.createContext({
    sessionStorage: speicher,
    document: { documentElement: { setAttribute: (name: string) => gesetzt.push(name) } },
  });
  vm.runInContext(LOOK_HINWEIS_SKRIPT, kontext);
  return gesetzt;
}

describe("Look-Hinweis: Skript", () => {
  it("setzt das Attribut nur bei gesetztem Hinweis (Wert 1), sonst nichts", () => {
    expect(laufen({ getItem: (k) => (k === LOOK_HINWEIS_SCHLUESSEL ? "1" : null) })).toEqual([LOOK_HINWEIS_ATTRIBUT]);
    expect(laufen({ getItem: () => null })).toEqual([]);
    expect(laufen({ getItem: () => "0" })).toEqual([]);
    expect(laufen({ getItem: () => "2" })).toEqual([]);
  });
  it("fehlersicher: gesperrter oder fehlender Speicher wirft nie", () => {
    expect(laufen({ getItem: () => { throw new Error("gesperrt"); } })).toEqual([]);
    expect(laufen(null)).toEqual([]);
  });
  it("statisch: nur Konstanten, keine Vorlagen-Platzhalter, keine Server- oder Nutzerwerte, kein Netz, kein Schreiben in den Speicher", () => {
    expect(LOOK_HINWEIS_SKRIPT).not.toMatch(/\$\{|fetch|XMLHttpRequest|setItem|innerHTML|document\.write|eval|location/);
    const quelle = lesen("src/lib/look-hinweis.ts");
    expect(quelle).not.toMatch(/process\.env|headers\(|cookies\(/);
    expect(LOOK_HINWEIS_SKRIPT.length).toBeLessThan(200);
  });
});

describe("Look-Hinweis: Regel", () => {
  it("wirkt NUR mit gesetztem Attribut am <html> (ohne Hinweis ändert sich nichts) und färbt den Grund dunkel", () => {
    for (const regel of LOOK_HINWEIS_STIL.split("}").filter(Boolean)) expect(regel.startsWith(`html[${LOOK_HINWEIS_ATTRIBUT}]`), regel).toBe(true);
    expect(LOOK_HINWEIS_STIL).toContain("background:#0f1914");
    expect(LOOK_HINWEIS_STIL).toContain("color-scheme:dark");
  });
  it("gleiche Werte wie der Lade-Fallback (eine Farbquelle für den dunklen Grund)", () => {
    expect(lesen("src/server/look-laden.ts")).toContain("--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab");
    expect(LOOK_HINWEIS_STIL).toContain("--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab");
  });
});

describe("Look-Hinweis: Einbau", () => {
  const layout = lesen("src/app/layout.tsx");
  it("layout.tsx: Skript und Regel im <head> aus Konstanten, suppressHydrationWarning am <html>; der übrige Aufbau (Suspense, LadenStil, main) bleibt unverändert", () => {
    expect(layout).toContain("suppressHydrationWarning");
    expect(layout).toContain("<script dangerouslySetInnerHTML={{ __html: LOOK_HINWEIS_SKRIPT }} />");
    expect(layout).toContain("<style dangerouslySetInnerHTML={{ __html: LOOK_HINWEIS_STIL }} />");
    expect(layout.match(/dangerouslySetInnerHTML/g)).toHaveLength(2); // nur diese beiden, beide aus Konstanten
    expect(layout).toMatch(/<Suspense fallback=\{null\}>\s*<LadenStil \/>\s*<\/Suspense>/);
    expect(layout).toContain('<body className="min-h-dvh">');
  });
  it("Willkommen im Look setzt den Hinweis wie LookSeite, nur hinter dem Start-Schalter; der Assistent selbst setzt ihn nicht (Backlog 518)", () => {
    const merker = lesen("src/components/look/LookMerker.tsx");
    expect(merker).toMatch(/try \{\s*sessionStorage\.setItem\(LOOK_HINWEIS_SCHLUESSEL, "1"\)/);
    expect(merker).toContain("removeAttribute(LOOK_HINWEIS_ATTRIBUT)");
    expect(lesen("src/app/willkommen/page.tsx")).toContain("if (await lookAn()) return <><LookMerker /><PlayerOnboarding ");
    expect(lesen("src/app/willkommen/page.tsx").match(/<LookMerker/g)).toHaveLength(1);
    expect(lesen("src/components/ui/Assistent.tsx")).not.toContain("LOOK_HINWEIS");
  });
  it("der Abbau erkennt auch den Fokus-Abschnitt als Marker, nicht den body (Backlog 518)", () => {
    expect(lesen("src/components/HinweisAbbau.tsx")).toContain('"[data-look]:not([data-look-ende]), section[data-fokus-layout]:not([data-fokus-ende])"');
    expect(lesen("src/components/ui/Assistent.tsx")).toMatch(/<section [^>]*data-fokus-layout/);
  });
  it("LookSeite setzt den Hinweis (nur ein Bit, in try/catch)", () => {
    const seite = lesen("src/components/look/LookSeite.tsx");
    expect(seite).toContain('sessionStorage.setItem(LOOK_HINWEIS_SCHLUESSEL, "1")');
    expect(seite).toMatch(/try \{\s*sessionStorage\.setItem/);
  });
  it("die CSP erlaubt das Inline-Skript heute (script-src 'unsafe-inline'); wird sie verschärft (Nonce), muss der Hinweis mit", () => {
    expect(buildCsp(true)).toMatch(/script-src[^;]*'unsafe-inline'/);
  });
});

// Review-Fund: das Attribut darf nicht dauerhaft am <html> stehen bleiben (Client-Navigation, Nicht-Look-Seiten, Schalter AUS); Messung: Weiterleitungen per Client kommen nach dem load-Ereignis (Gnadenfrist).
function umgebung(start: { attribut: boolean; marker: boolean; fertig: boolean }) {
  const zustand = { ...start, geloescht: false, beobachter: null as null | (() => void), loadCb: null as null | (() => void), warteCb: null as null | (() => void), warteMs: 0, aufgeraeumt: 0 };
  const env: HinweisUmgebung = {
    hatAttribut: () => zustand.attribut,
    entferneAttribut: () => {
      zustand.attribut = false;
    },
    lookMarkerDa: () => zustand.marker,
    loescheHinweis: () => {
      zustand.geloescht = true;
    },
    beobachteDokument: (cb) => {
      zustand.beobachter = cb;
      return () => {
        zustand.aufgeraeumt++;
      };
    },
    seiteFertig: () => zustand.fertig,
    beiFertig: (cb) => {
      zustand.loadCb = cb;
      return () => {
        zustand.aufgeraeumt++;
      };
    },
    warte: (cb, ms) => {
      zustand.warteCb = cb;
      zustand.warteMs = ms;
      return () => {
        zustand.aufgeraeumt++;
      };
    },
  };
  return { zustand, env };
}

describe("Look-Hinweis: Abbau", () => {
  it("ohne Attribut passiert nichts (Standard, Schalter AUS)", () => {
    const { zustand, env } = umgebung({ attribut: false, marker: false, fertig: true });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(false);
    expect(zustand.warteCb).toBeNull();
  });
  it("Look-Marker schon da: Attribut weg, Hinweis im Speicher bleibt", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: true, fertig: false });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(false);
  });
  it("Marker kommt später per Stream: das Attribut bleibt bis dahin (dunkler erster Frame) und geht dann weg; Hinweis bleibt", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: false });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.marker = true;
    zustand.beobachter?.();
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(false);
  });
  it("nach dem Laden ohne Marker beginnt die Gnadenfrist (Weiterleitung per Client): das Attribut bleibt, erst nach der Frist Abbau UND Speicher gelöscht", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: false });
    hinweisAbbauen(env);
    zustand.loadCb?.();
    expect(zustand.attribut, "direkt nach load noch dunkel").toBe(true);
    expect(zustand.warteMs).toBe(LOOK_HINWEIS_FRIST_MS);
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(true);
  });
  it("Weiterleitung auf eine Look-Seite innerhalb der Frist: der Marker übernimmt, das Bit bleibt (kein Aufblitzen, nichts gelöscht)", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.marker = true;
    zustand.beobachter?.();
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(false);
    zustand.warteCb?.(); // die Frist läuft danach nicht mehr durch: nichts mehr zu tun
    expect(zustand.geloescht).toBe(false);
  });
  it("Seite schon fertig geladen ohne Marker: Frist startet sofort", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(true);
  });
  it("kommt der Marker genau am Ende der Frist, wird das Bit NICHT gelöscht", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    zustand.marker = true;
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(false);
    expect(zustand.geloescht).toBe(false);
  });
  it("beim Abbau werden Beobachter, Load-Warten und Frist ZUERST getrennt, dann das Attribut abgebaut (kein Rückruf nach dem Abbau)", () => {
    const protokoll: string[] = [];
    let beobachterRueckruf: (() => void) | null = null;
    let markerDa = false;
    hinweisAbbauen({
      hatAttribut: () => true,
      entferneAttribut: () => protokoll.push("attribut-weg"),
      lookMarkerDa: () => markerDa,
      loescheHinweis: () => protokoll.push("hinweis-geloescht"),
      beobachteDokument: (cb) => {
        beobachterRueckruf = cb;
        return () => protokoll.push("beobachter-getrennt");
      },
      seiteFertig: () => false,
      beiFertig: () => () => protokoll.push("load-getrennt"),
      warte: () => () => protokoll.push("frist-getrennt"),
    });
    markerDa = true;
    (beobachterRueckruf as (() => void) | null)?.();
    expect(protokoll).toEqual(["beobachter-getrennt", "load-getrennt", "attribut-weg"]); // die Frist läuft noch nicht (Seite nicht fertig): nur Beobachter und Load-Warten sind aktiv
  });
  it("zweiter Auslöser nach dem Abbau (z. B. Frist nach Marker) tut nichts mehr", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    zustand.marker = true;
    zustand.beobachter?.();
    zustand.warteCb?.();
    expect(zustand.geloescht).toBe(false);
  });
  it("Aufräumen beendet Beobachter und Load-Warten (Frist noch nicht gestartet)", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: false });
    const stop = hinweisAbbauen(env);
    stop();
    expect(zustand.aufgeraeumt).toBe(2);
  });
  it("Aufräumen beendet bei laufender Frist Beobachter und Frist", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    const stop = hinweisAbbauen(env);
    stop();
    expect(zustand.aufgeraeumt).toBe(2);
  });
  it("Einbau: der Abbau steht im Root-Layout (gilt für alle Seiten), LookSeite entfernt das Attribut beim Einhängen, LadenStil bleibt unverändert", () => {
    expect(lesen("src/app/layout.tsx")).toContain("<HinweisAbbau />");
    expect(lesen("src/components/look/LookSeite.tsx")).toContain("removeAttribute(LOOK_HINWEIS_ATTRIBUT)");
    expect(lesen("src/components/LadenStil.tsx")).not.toMatch(/hinweis/i);
  });
});
