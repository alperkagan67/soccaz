import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BESUCHE_SCHLUESSEL, darfZeigen, imAblauf, merkeAktion } from "@/lib/install-hinweis";

// Backlog 378: Installationshinweis erst beim zweiten Besuch oder nach einer sinnvollen Aktion, nie in Anmelden, Willkommen, Einladung oder Assistenten; unten statt über dem Inhalt.
function speicher() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("darfZeigen", () => {
  it("erster Besuch: nein, auch bei mehrfachem Aufruf; zweiter Besuch (neue Sitzung): ja", () => {
    const local = speicher();
    const erste = speicher();
    expect(darfZeigen(local, erste)).toBe(false);
    expect(darfZeigen(local, erste)).toBe(false); // gleiche Sitzung zählt nicht doppelt
    expect(darfZeigen(local, speicher())).toBe(true);
    for (let i = 0; i < 5; i++) darfZeigen(local, speicher());
    expect(local.getItem(BESUCHE_SCHLUESSEL), "der Zähler endet bei 2").toBe("2");
  });
  it("sinnvolle Aktion (Team beigetreten) zählt schon beim ersten Besuch und bleibt gemerkt", () => {
    const local = speicher();
    const s = speicher();
    merkeAktion(local);
    expect(darfZeigen(local, s)).toBe(true);
    expect(darfZeigen(local, s)).toBe(true);
  });
  it("beide Beitrittswege merken die Aktion im Erfolgszweig, vor dem Seitenwechsel", () => {
    for (const p of ["src/app/einladung/EinladungslinkFeld.tsx", "src/app/einladung/[token]/AutoBeitritt.tsx"]) {
      const f = readFileSync(p, "utf8");
      expect(f.indexOf("merkeAktion(window.localStorage)"), p).toBeGreaterThan(f.indexOf("if (r.ok) {"));
      expect(f.indexOf("merkeAktion(window.localStorage)"), p).toBeLessThan(f.search(/router\.(push|replace)\(`\/teams/));
    }
  });
  it("ohne Speicher: kein Hinweis", () => {
    const kaputt = { getItem: () => { throw new Error("gesperrt"); }, setItem: () => {} };
    expect(darfZeigen(kaputt, speicher())).toBe(false);
  });
});

describe("imAblauf", () => {
  it("Anmelden, Willkommen, Einladung, Assistenten", () => {
    for (const p of ["/anmelden", "/willkommen", "/einladung/abc", "/spiel/abc", "/app/suche/neu", "/app/privatspiel/neu", "/app/turniere/neu", "/app/turniere/neu/fertig/1", "/app/teams/neu", "/halle/anfragen", "/unter-16", "/app/einstellungen/konto-loeschen"]) expect(imAblauf(p), p).toBe(true);
  });
  it("gewöhnliche Seiten nicht", () => {
    for (const p of ["/", "/app", "/turniere", "/turniere/1", "/teams/x", "/spiele", "/halle", "/anmeldenx"]) expect(imAblauf(p), p).toBe(false);
  });
});

describe("Verdrahtung und Platz", () => {
  it("beim Schließen wird der Fokus weitergegeben, bevor der Hinweis verschwindet", () => {
    const f = readFileSync("src/components/InstallHint.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(f.indexOf("fokusWeitergeben(karte.current);")).toBeGreaterThan(0);
    expect(f.indexOf("fokusWeitergeben(karte.current);")).toBeLessThan(f.indexOf("setClosed(true);"));
    expect(f).toContain("const ziel = davor.at(-1) ?? main;");
    expect(f).toContain("ziel.focus({ preventScroll: true });");
    expect(f).toContain("<aside ref={karte} ");
  });
  it("neuer Look: der Platz für die untere Leiste steht hinter dem Hinweis, nicht davor", () => {
    const look = readFileSync("src/components/look/look.css", "utf8");
    expect(look).toContain("[data-install-hinweis] { position: relative; margin-top: calc(1rem - 6rem - env(safe-area-inset-bottom)); margin-bottom: calc(6rem + env(safe-area-inset-bottom)); }");
    expect(look).not.toContain(":has([data-install-hinweis])"); // der Wächter (look-ende-waechter) erlaubt am body nur Prüfungen auf sichtbare Look-Seiten
  });
  it("der Hinweis nutzt beide Regeln und steht im Fluss nach dem Seiteninhalt, nie fest darüber", () => {
    const f = readFileSync("src/components/InstallHint.tsx", "utf8");
    expect(f).toContain("!imAblauf(pfad ?? \"\")");
    expect(f).toContain("darfZeigen(window.localStorage, window.sessionStorage)");
    expect(f).not.toMatch(/\bfixed\b|\bsticky\b|install-hinweis /);
    const layout = readFileSync("src/app/layout.tsx", "utf8").replace(/\r\n/g, "\n");
    expect(layout.indexOf("<InstallHintMitStand />"), "nach {children}").toBeGreaterThan(layout.indexOf("{children}\n"));
    expect(readFileSync("src/app/globals.css", "utf8")).not.toMatch(/\.install-hinweis|data-install-hinweis/);
  });
});
