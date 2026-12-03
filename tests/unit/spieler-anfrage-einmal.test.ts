import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 449: Quelltext-Pins; das Verhalten prüft die Integration spieler-anfrage-einmal.test.ts.
describe("requestPlayer", () => {
  it("prüft zuerst die Berechtigung, dann in einer Transaktion unter Sperre die frühere Anfrage; Mitteilung und Protokoll laufen in derselben Transaktion", () => {
    const q = readFileSync("src/server/freeplayers.ts", "utf8");
    const i = q.indexOf("export async function requestPlayer");
    const f = q.slice(i);
    expect(f.indexOf("Nur Captains können Spieler anfragen.")).toBeLessThan(f.indexOf("pg_advisory_xact_lock"));
    expect(f).toContain("Euer Team hat diesen Spieler schon angefragt.");
    expect(f).toContain("}, tx);");
    expect(f).toContain('{ after: { teamId } }, tx);');
    expect(f).toContain("->>'teamId' = ${teamId}");
  });
});
