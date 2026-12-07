import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 583: wer „Spielort festlegen“ folgt, steht im Eingabefeld; alle anderen (nur Hinweis, kein Feld) bekommen den Fokus auf den Hinweis.
const lesen = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const seite = lesen("src/app/lobby/[id]/page.tsx");
const look = lesen("src/app/lobby/[id]/LobbyLook.tsx");

describe("Lobby: Sprungziel Spielort", () => {
  it("die Hauptknöpfe beider Ansichten zeigen auf das Eingabefeld", () => {
    expect(seite).toContain('<a href="#venue" className="btn btn-primary w-full sm:w-auto" data-testid="lobby-stand-spielort">');
    expect(look).toContain('label: "Spielort festlegen", href: "#venue"');
    expect(lesen("src/app/lobby/[id]/LobbyClient.tsx")).toMatch(/<select id="venue" [^\n]*className="field scroll-mt-36"/);
  });
  it("„zum Spielort“ in den Schritten: ins Feld, wenn es eines gibt, sonst zum Hinweis", () => {
    expect(lesen("src/app/lobby/[id]/Steps.tsx")).toContain('href={ortFeld ? "#venue" : "#spielort"}');
    expect(seite).toContain("ortFeld={ortFeldOffen}");
    expect(seite).toContain("const ortFeldOffen = !open && !match.venueName && active && v.canManage && !isPrivate;");
    expect(seite).toContain("{ortFeldOffen && (");
  });
  it("nur der Hinweis ohne Feld nimmt selbst den Fokus an", () => {
    const ziele = [...seite.matchAll(/<(\w+) id="spielort"([^>]*)>/g)];
    expect(ziele.map((z) => [z[1], z[2].includes("tabIndex={-1}")]).sort()).toEqual([["p", true], ["section", false]]);
  });
  it("im neuen Look ist das Sprungziel ein gewöhnlicher Link, kein Next-Link (der setzt keinen Fokus)", () => {
    expect(look).toContain('const HauptZiel = haupt?.href.startsWith("#") ? "a" : Link;');
    expect(look).toContain("<HauptZiel href={haupt.href}");
  });
});
