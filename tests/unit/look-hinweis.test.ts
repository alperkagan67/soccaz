import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_FRIST_MS, LOOK_HINWEIS_STIL, hinweisAbbauen, type HinweisUmgebung } from "@/lib/look-hinweis";

// Look-Hinweis gegen den hellen ersten Frame: der Server setzt das Attribut im ersten HTML (Schalter, kurz gecacht); im Browser wird nichts gespeichert (Nutzerentscheid 04.12.).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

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
  it("statisch: keine Vorlagen-Platzhalter, keine Umgebungs- oder Nutzerwerte", () => {
    expect(LOOK_HINWEIS_STIL).not.toMatch(/\$\{/);
    expect(lesen("src/lib/look-hinweis.ts")).not.toMatch(/process\.env|headers\(|cookies\(|(session|local)Storage\./);
  });
});

describe("Look-Hinweis: Einbau", () => {
  const layout = lesen("src/app/layout.tsx");
  it("layout.tsx: das Attribut kommt vom Server aus dem gecachten Schalter, die Regel steht im <head>; der übrige Aufbau (Suspense, LadenStil, main) bleibt unverändert", () => {
    expect(layout).toContain("suppressHydrationWarning");
    expect(layout).toContain("const lookHinweis = await lookHinweisAn();");
    expect(layout).toContain('{...(lookHinweis ? { [LOOK_HINWEIS_ATTRIBUT]: "" } : {})}');
    expect(layout).toContain("<style dangerouslySetInnerHTML={{ __html: LOOK_HINWEIS_STIL }} />");
    expect(layout.match(/dangerouslySetInnerHTML/g)).toHaveLength(1); // nur die Regel aus einer Konstante, kein Skript mehr
    expect(layout).not.toContain("LOOK_HINWEIS_SKRIPT");
    expect(layout).toMatch(/<Suspense fallback=\{null\}>\s*<LadenStil \/>\s*<\/Suspense>/);
    expect(layout).toContain('<body className="min-h-dvh">');
  });
  it("der Schalter für das erste HTML ist kurz gecacht (Tag, revalidate 15 s, expire 60 s), fehlersicher und wird beim Umschalten sofort erneuert", () => {
    const cache = lesen("src/server/look-schalter-cache.ts");
    expect(cache).toContain('"use cache"');
    expect(cache).toContain("cacheTag(LOOK_SCHALTER_TAG)");
    expect(cache).toContain("cacheLife({ stale: 15, revalidate: 15, expire: 60 })");
    expect(cache).toMatch(/catch \{\s*return false;/);
    expect(cache).toContain('getSetting<boolean>("look_start_enabled", false)');
    const aktion = lesen("src/server/look-schalter-actions.ts");
    expect(aktion).toContain("updateTag(LOOK_SCHALTER_TAG)");
  });
  it("kein Look-Baustein schreibt etwas in den Browser-Speicher; der Willkommen-Merker ist weg", () => {
    for (const f of ["src/components/look/LookSeite.tsx", "src/components/HinweisAbbau.tsx", "src/app/willkommen/page.tsx", "src/components/ui/Assistent.tsx"]) expect(lesen(f), f).not.toMatch(/sessionStorage|localStorage|LOOK_HINWEIS_SCHLUESSEL/);
    expect(lesen("src/app/willkommen/page.tsx")).not.toContain("LookMerker");
    expect(lesen("src/app/willkommen/page.tsx")).toContain("if (await lookAn()) return <PlayerOnboarding ");
    expect(lesen("src/components/ui/Assistent.tsx")).not.toContain("LOOK_HINWEIS");
  });
  it("der Abbau erkennt auch den Fokus-Abschnitt als Marker, nicht den body (Backlog 518)", () => {
    expect(lesen("src/components/HinweisAbbau.tsx")).toContain('"[data-look]:not([data-look-ende]), section[data-fokus-layout]:not([data-fokus-ende])"');
    expect(lesen("src/components/ui/Assistent.tsx")).toMatch(/<section [^>]*data-fokus-layout/);
  });
});

// Review-Fund: das Attribut darf nicht dauerhaft am <html> stehen bleiben (Client-Navigation, Nicht-Look-Seiten, Schalter AUS); Messung: Weiterleitungen per Client kommen nach dem load-Ereignis (Gnadenfrist).
function umgebung(start: { attribut: boolean; marker: boolean; fertig: boolean }) {
  const zustand = { ...start, beobachter: null as null | (() => void), loadCb: null as null | (() => void), warteCb: null as null | (() => void), warteMs: 0, aufgeraeumt: 0 };
  const env: HinweisUmgebung = {
    hatAttribut: () => zustand.attribut,
    entferneAttribut: () => {
      zustand.attribut = false;
    },
    lookMarkerDa: () => zustand.marker,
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
    expect(zustand.warteCb).toBeNull();
  });
  it("Look-Marker schon da: Attribut weg", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: true, fertig: false });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(false);
  });
  it("Marker kommt später per Stream: das Attribut bleibt bis dahin (dunkler erster Frame) und geht dann weg", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: false });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.marker = true;
    zustand.beobachter?.();
    expect(zustand.attribut).toBe(false);
  });
  it("nach dem Laden ohne Marker beginnt die Gnadenfrist (Weiterleitung per Client): das Attribut bleibt, erst nach der Frist Abbau", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: false });
    hinweisAbbauen(env);
    zustand.loadCb?.();
    expect(zustand.attribut, "direkt nach load noch dunkel").toBe(true);
    expect(zustand.warteMs).toBe(LOOK_HINWEIS_FRIST_MS);
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(false);
  });
  it("Weiterleitung auf eine Look-Seite innerhalb der Frist: der Marker übernimmt (kein Aufblitzen)", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.marker = true;
    zustand.beobachter?.();
    expect(zustand.attribut).toBe(false);
    zustand.warteCb?.(); // die Frist läuft danach nicht mehr durch: nichts mehr zu tun
    expect(zustand.attribut).toBe(false);
  });
  it("Seite schon fertig geladen ohne Marker: Frist startet sofort", () => {
    const { zustand, env } = umgebung({ attribut: true, marker: false, fertig: true });
    hinweisAbbauen(env);
    expect(zustand.attribut).toBe(true);
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(false);
  });
  it("beim Abbau werden Beobachter, Load-Warten und Frist ZUERST getrennt, dann das Attribut abgebaut (kein Rückruf nach dem Abbau)", () => {
    const protokoll: string[] = [];
    let beobachterRueckruf: (() => void) | null = null;
    let markerDa = false;
    hinweisAbbauen({
      hatAttribut: () => true,
      entferneAttribut: () => protokoll.push("attribut-weg"),
      lookMarkerDa: () => markerDa,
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
    zustand.attribut = true; // würde ein zweiter Abbau das Attribut erneut entfernen, wäre es hier wieder weg
    zustand.warteCb?.();
    expect(zustand.attribut).toBe(true);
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
