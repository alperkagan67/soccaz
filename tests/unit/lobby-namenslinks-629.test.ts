import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Lobby: Namenslinks gut zu treffen (Backlog 629)", () => {
  it("Teamname und Spielername haben mindestens 44 x 44 px Tippfläche", () => {
    for (const [datei, ziel] of [
      ["src/app/lobby/[id]/page.tsx", "<Link href={`/teams/${t.slug}`}"],
      ["src/app/lobby/[id]/LobbyRoster.tsx", "<Link href={`/spieler/${m.userId}`}"],
    ]) {
      const quelle = readFileSync(datei, "utf8");
      expect(quelle, datei).toContain(`${ziel} className="inline-flex min-h-11 min-w-11 items-center hover:text-accent-fg">`);
    }
  });
});
