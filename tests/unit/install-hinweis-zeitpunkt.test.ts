import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { darfZeigen, imAblauf } from "@/lib/install-hinweis";

// Backlog 378: Installationshinweis erst beim zweiten Besuch oder nach einer sinnvollen Aktion, nie in Anmelden, Willkommen, Einladung oder Assistenten; unten statt über dem Inhalt.
function speicher() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("darfZeigen", () => {
  it("erster Besuch: nein, auch bei mehrfachem Aufruf; zweiter Besuch (neue Sitzung): ja", () => {
    const local = speicher();
    const erste = speicher();
    expect(darfZeigen(local, erste, "")).toBe(false);
    expect(darfZeigen(local, erste, "")).toBe(false); // gleiche Sitzung zählt nicht doppelt
    expect(darfZeigen(local, speicher(), "")).toBe(true);
  });
  it("sinnvolle Aktion (Team beigetreten) zählt schon beim ersten Besuch und bleibt gemerkt", () => {
    const local = speicher();
    const s = speicher();
    expect(darfZeigen(local, s, "?beigetreten=1")).toBe(true);
    expect(darfZeigen(local, s, "")).toBe(true);
  });
  it("ohne Speicher: kein Hinweis", () => {
    const kaputt = { getItem: () => { throw new Error("gesperrt"); }, setItem: () => {} };
    expect(darfZeigen(kaputt, speicher(), "")).toBe(false);
  });
});

describe("imAblauf", () => {
  it("Anmelden, Willkommen, Einladung, Assistenten", () => {
    for (const p of ["/anmelden", "/willkommen", "/einladung/abc", "/spiel/abc", "/app/suche/neu", "/app/privatspiel/neu", "/app/turniere/neu", "/app/turniere/neu/fertig/1", "/app/teams/neu", "/halle/anfragen", "/unter-16"]) expect(imAblauf(p), p).toBe(true);
  });
  it("gewöhnliche Seiten nicht", () => {
    for (const p of ["/", "/app", "/turniere", "/turniere/1", "/teams/x", "/spiele", "/halle", "/anmeldenx"]) expect(imAblauf(p), p).toBe(false);
  });
});

describe("Verdrahtung und Platz", () => {
  it("der Hinweis nutzt beide Regeln und liegt fest unten", () => {
    const f = readFileSync("src/components/InstallHint.tsx", "utf8");
    expect(f).toContain("!imAblauf(pfad ?? \"\")");
    expect(f).toContain("darfZeigen(window.localStorage, window.sessionStorage, window.location.search)");
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(".install-hinweis { position: fixed;");
    expect(css).toContain("body:has([data-install-hinweis]) footer { padding-bottom:");
    expect(css).toContain("body:has([data-page-action]) .install-hinweis { bottom:");
  });
});
