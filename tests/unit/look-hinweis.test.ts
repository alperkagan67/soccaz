import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_STIL } from "@/lib/look-hinweis";

// Look-Hinweis gegen den hellen ersten Frame: der Server setzt das Attribut im ersten HTML (Schalter, kurz gecacht); die Regel greift nur, solange der Lade-Fallback steht;
// im Browser wird nichts gespeichert (Nutzerentscheid 04.12.).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Look-Hinweis: Regel", () => {
  it("wirkt NUR mit gesetztem Attribut am <html> UND stehendem Lade-Fallback (ohne das ändert sich nichts: Seiten ohne Look-Hülle bleiben hell, Look-Seiten tragen ihre eigene Haut)", () => {
    for (const regel of LOOK_HINWEIS_STIL.split("}").filter(Boolean)) expect(regel.startsWith(`html[${LOOK_HINWEIS_ATTRIBUT}]:has([data-laedt])`), regel).toBe(true);
    expect(LOOK_HINWEIS_STIL).toContain("background:#0f1914");
    expect(LOOK_HINWEIS_STIL).toContain("color-scheme:dark");
  });
  it("gleiche Werte wie der Lade-Fallback (eine Farbquelle für den dunklen Grund); der Fallback trägt den Marker data-laedt", () => {
    expect(lesen("src/server/look-laden.ts")).toContain("--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab");
    expect(LOOK_HINWEIS_STIL).toContain("--bg:#0f1914;--ink:#eef4f0;--muted:#a3b5ab");
    expect(lesen("src/app/layout.tsx")).toContain("<p data-laedt ");
  });
  it("statisch: keine Vorlagen-Platzhalter, keine Umgebungs- oder Nutzerwerte, kein Browser-Speicher", () => {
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
    expect(layout.match(/dangerouslySetInnerHTML/g)).toHaveLength(1); // nur die Regel aus einer Konstante, kein Skript
    expect(layout).not.toContain("LOOK_HINWEIS_SKRIPT");
    expect(layout).not.toContain("HinweisAbbau");
    expect(layout).toMatch(/<Suspense fallback=\{null\}>\s*<LadenStil \/>\s*<\/Suspense>/);
    expect(layout).toContain('<body className="min-h-dvh">');
  });
  it("kein Abbau-Skript, keine Frist, kein Merker mehr: die Regel endet von selbst, sobald die Seite da ist", () => {
    expect(existsSync(path.join(root, "src/components/HinweisAbbau.tsx"))).toBe(false);
    expect(existsSync(path.join(root, "src/components/look/LookMerker.tsx"))).toBe(false);
    expect(lesen("src/lib/look-hinweis.ts")).not.toMatch(/hinweisAbbauen|FRIST|MutationObserver/);
  });
  it("der Schalter für das erste HTML ist gecacht (Tag, revalidate UND expire mindestens 5 Minuten: sonst dynamisches Loch im Root-Layout, Build-Fehler), fehlersicher und wird beim Umschalten sofort erneuert", () => {
    const cache = lesen("src/server/look-schalter-cache.ts");
    expect(cache).toContain('"use cache"');
    expect(cache).toContain("cacheTag(LOOK_SCHALTER_TAG)");
    const leben = /cacheLife\(\{ stale: (\d+), revalidate: (\d+), expire: (\d+) \}\)/.exec(cache);
    expect(leben, "cacheLife mit stale, revalidate, expire").not.toBeNull();
    expect(Number(leben![2]), "revalidate >= 300 s (Cache-Components: darunter dynamisches Loch, Build 'Unexpected cache miss')").toBeGreaterThanOrEqual(300);
    expect(Number(leben![1]), "stale >= 300 s (darunter nimmt der Client den Wert nicht aus der App-Shell)").toBeGreaterThanOrEqual(300);
    expect(Number(leben![3]), "expire >= 300 s").toBeGreaterThanOrEqual(300);
    expect(cache).toMatch(/catch \{\s*return false;/);
    expect(cache).toContain('getSetting<boolean>("look_start_enabled", false)');
    expect(lesen("src/server/look-schalter-actions.ts")).toContain("updateTag(LOOK_SCHALTER_TAG)");
  });
  it("kein Look-Baustein schreibt etwas in den Browser-Speicher; der Willkommen-Merker ist weg", () => {
    for (const f of ["src/components/look/LookSeite.tsx", "src/app/willkommen/page.tsx", "src/components/ui/Assistent.tsx"]) expect(lesen(f), f).not.toMatch(/sessionStorage|localStorage|LOOK_HINWEIS/);
    expect(lesen("src/app/willkommen/page.tsx")).not.toContain("LookMerker");
    expect(lesen("src/app/willkommen/page.tsx")).toContain("if (await lookAn()) return <PlayerOnboarding ");
  });
});
