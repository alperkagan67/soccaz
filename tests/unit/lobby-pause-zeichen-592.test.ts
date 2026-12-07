import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 592: der Pause-Hinweis ist eine Warnung und trägt dasselbe Zeichen wie StatusBadge (warn), nicht das „■“ für Beendetes.
const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");
const badge = readFileSync("src/components/ui/StatusBadge.tsx", "utf8");

describe("Lobby: Zeichen am Pause-Hinweis", () => {
  const hinweis = seite.slice(seite.indexOf('data-testid="lobby-pause-hinweis"'), seite.indexOf("{LOBBY_PAUSE_TEXT}") + 20);
  it("nutzt das Warnzeichen von StatusBadge, für Vorleseprogramme versteckt, gefolgt vom Text", () => {
    const warn = badge.match(/warn: "([^"]+)"/)![1];
    expect(warn).toBe("▲");
    expect(hinweis).toContain(`<span aria-hidden>${warn} </span>`);
    expect(hinweis).toContain("{LOBBY_PAUSE_TEXT}");
    expect(hinweis).not.toContain("■");
  });
});
