import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GESPERRT_KLASSEN } from "@/lib/gesperrt-klassen";

// Erstnutzer-Test PR1 (Mini-Nachlauf, S1): der gesperrte Platzhalter „Bereit machen“ sah aktiv aus. Jeder gesperrte Lobby-Knopf nimmt dieselben Klassen aus EINER Quelle.
const lies = (p: string) => readFileSync(p, "utf8");
describe("gesperrte Lobby-Knöpfe: eine Quelle", () => {
  it("die Klassen dämpfen Füllung, Schrift, Rand (gestrichelt) und Zeiger", () => {
    for (const k of ["disabled:!bg-transparent", "disabled:!text-muted", "disabled:!border-dashed", "disabled:!cursor-not-allowed"]) expect(GESPERRT_KLASSEN).toContain(k);
  });
  it("Platzhalter vor der Hallenwahl, MyActions, Karten-Formular und Letzte Bestätigung nutzen sie; der Platzhalter verweist per aria-describedby auf den Satz darunter", () => {
    const seite = lies("src/app/lobby/[id]/page.tsx");
    expect(seite).toContain("className={`btn btn-ghost w-full ${GESPERRT_KLASSEN}`} disabled aria-describedby=\"bereit-spaeter-grund\"");
    expect(seite).toContain('<p id="bereit-spaeter-grund"');
    for (const f of ["LobbyClient", "CardForm", "FinalConfirm"]) expect(lies(`src/app/lobby/[id]/${f}.tsx`)).toContain("const GESPERRT = GESPERRT_KLASSEN;");
  });
});
