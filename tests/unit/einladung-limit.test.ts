import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EINLADUNG_FENSTER_MS, EINLADUNG_VERSUCHE_MAX, zuVieleEinladungsVersuche } from "@/server/einladung-limit";

// Backlog 420: Zähler je Konto (Verhalten) und die Stellen, an denen er VOR dem Nachschlagen des Tokens greift (Verhalten der Aktionen: Integration einladung-absicht).
describe("Begrenzung für Einladungslinks", () => {
  it("20 Versuche je Konto und 10 Minuten; der 21. wird abgewiesen; nach dem Fenster geht es wieder; andere Konten zählen getrennt", () => {
    expect([EINLADUNG_VERSUCHE_MAX, EINLADUNG_FENSTER_MS]).toEqual([20, 600_000]);
    const t0 = 1_000_000;
    for (let i = 0; i < 20; i++) expect(zuVieleEinladungsVersuche("konto-a", t0 + i)).toBe(false);
    expect(zuVieleEinladungsVersuche("konto-a", t0 + 20)).toBe(true);
    expect(zuVieleEinladungsVersuche("konto-b", t0 + 20)).toBe(false);
    expect(zuVieleEinladungsVersuche("konto-a", t0 + EINLADUNG_FENSTER_MS + 100)).toBe(false);
  });

  it("alle drei Aktionen prüfen den Zähler vor dem Token; er nutzt nur die Kennung des Kontos", () => {
    const stellen = [
      ["src/server/einladung-absicht-actions.ts", "zuVieleEinladungsVersuche(user.id)", "getInvitePreview(token)"],
      ["src/server/actions.ts", "zuVieleEinladungsVersuche(user.id)", "joinWithInvite(user.id, token)"],
      ["src/server/privategame-actions.ts", "zuVieleEinladungsVersuche(user.id)", "acceptPrivateInvite(user.id, token"],
    ];
    for (const [datei, wache, nachschlagen] of stellen) {
      const s = readFileSync(datei, "utf8");
      expect(s.indexOf(wache), datei).toBeGreaterThan(0);
      expect(s.indexOf(wache), datei).toBeLessThan(s.indexOf(nachschlagen));
    }
    expect(readFileSync("src/server/einladung-limit.ts", "utf8")).not.toMatch(/headers\(|x-forwarded|remoteAddress/i);
  });
});
