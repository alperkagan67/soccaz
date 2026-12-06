import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Dunkler Lade-Fallback (Schalter look_start_enabled): AUS = nichts anders als bisher, AN = nur der Fallback „Lädt…“ wird dunkel, jeder Fehler beim Lesen = AUS.
const zustand = vi.hoisted(() => ({ wert: false as unknown, fehler: false, aufrufe: 0 }));
vi.mock("next/server", () => ({ connection: async () => {} })); // außerhalb einer Anfrage gibt es kein connection(); hier genügt der Platzhalter
vi.mock("@/server/settings", () => ({
  getSetting: async () => {
    zustand.aufrufe++;
    if (zustand.fehler) throw new Error("Datenbank nicht erreichbar");
    return zustand.wert;
  },
}));

import { LadenStil } from "@/components/LadenStil";
import { LADEN_STIL, TTL_MS, lookLadenAn, lookLadenZuruecksetzen } from "@/server/look-laden";

const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("lookLadenAn: Schalter lesen, fehlersicher, kurz zwischengespeichert", () => {
  beforeEach(() => {
    lookLadenZuruecksetzen();
    zustand.wert = false;
    zustand.fehler = false;
    zustand.aufrufe = 0;
  });
  it("nur der Wert true schaltet ein; alles andere (false, \"true\", 1, null) bleibt AUS", async () => {
    for (const [wert, erwartet] of [[true, true], [false, false], ["true", false], [1, false], [null, false]] as const) {
      lookLadenZuruecksetzen();
      zustand.wert = wert;
      expect(await lookLadenAn(), String(wert)).toBe(erwartet);
    }
  });
  it("ein Fehler beim Lesen (Datenbank) ergibt AUS und wirft nie", async () => {
    zustand.fehler = true;
    await expect(lookLadenAn()).resolves.toBe(false);
  });
  it("der Wert wird für kurze Zeit gemerkt (eine Abfrage statt einer je Anfrage) und danach neu gelesen", async () => {
    zustand.wert = true;
    const t0 = 1_000_000;
    expect(await lookLadenAn(t0)).toBe(true);
    zustand.wert = false;
    expect(await lookLadenAn(t0 + TTL_MS - 1)).toBe(true); // noch der gemerkte Wert
    expect(zustand.aufrufe).toBe(1);
    expect(await lookLadenAn(t0 + TTL_MS + 1)).toBe(false); // neu gelesen
    expect(zustand.aufrufe).toBe(2);
  });
});

describe("LadenStil: bei AUS nichts, bei AN genau ein Stil-Element", () => {
  beforeEach(() => {
    lookLadenZuruecksetzen();
    zustand.fehler = false;
  });
  it("AUS: null (kein Element, kein Stil)", async () => {
    zustand.wert = false;
    expect(await LadenStil()).toBeNull();
  });
  it("AN: ein style-Element mit dem Fallback-Stil", async () => {
    zustand.wert = true;
    const el = (await LadenStil()) as { type: string; props: { children: string } } | null;
    expect(el?.type).toBe("style");
    expect(el?.props.children).toBe(LADEN_STIL);
  });
});

describe("Stil und Layout", () => {
  it("die Uhr wird erst NACH connection() gelesen (Cache Components: Date.now() beim Prerender bricht den Build)", () => {
    const q = lesen("src/server/look-laden.ts");
    expect(q).toContain('import { connection } from "next/server";');
    expect(q.indexOf("await connection();")).toBeGreaterThan(-1);
    expect(q.indexOf("await connection();")).toBeLessThan(q.indexOf("Date.now()", q.indexOf("export async function lookLadenAn")));
    expect(q).not.toContain("jetzt: number = Date.now()"); // kein Standardparameter mit Date.now() mehr (der wird beim Prerender ausgewertet)
  });
  it("der Stil wirkt nur auf den Fallback (Element mit data-laedt), setzt nur Variablen und die Farbschema-Angabe, keine fremden Quellen", () => {
    expect(LADEN_STIL.startsWith("html:has([data-laedt]){background:#0f1914;color-scheme:dark}body:has([data-laedt]){")).toBe(true);
    expect(LADEN_STIL).toMatch(/^html:has\(\[data-laedt\]\)\{background:#0f1914;color-scheme:dark\}body:has\(\[data-laedt\]\)\{(--[a-z]+:#[0-9a-f]{6};)+color-scheme:dark\}$/);
    expect(LADEN_STIL).not.toMatch(/@import|url\(|https?:|expression/);
  });
  it("layout.tsx: eigene Suspense-Grenze für LadenStil, der Fallback „Lädt…“ trägt data-laedt, sonst unverändert; kein top-level await im Layout", () => {
    const s = lesen("src/app/layout.tsx");
    expect(s).toMatch(/<Suspense fallback=\{null\}>\s*<LadenStil \/>\s*<\/Suspense>/);
    expect(s).toContain('<Suspense fallback={<p data-laedt className="mx-auto max-w-3xl p-6 text-muted">Lädt…</p>}>');
    expect(s).toContain("export default function RootLayout("); // bleibt synchron: alle dynamischen Zugriffe stehen in Suspense
    expect(s).not.toMatch(/data-look|components\/look|look\.css|look-schalter/);
    expect(s).not.toMatch(/sessionStorage|localStorage|dangerouslySetInnerHTML/); // kein Browser-Speicher, kein Skript im Layout
  });
});
