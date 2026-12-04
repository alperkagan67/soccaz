import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Spielseite und Livescore: Schrift mindestens 14 px. (StreamForm kommt separat.)
describe("Spielseite: Schrift mindestens 14 px", () => {
  it.each(["[id]/MatchClient", "[id]/MatchPhotos", "[id]/StreamEmbed", "[id]/page", "page"])("%s ohne 12-px-Stufe", (name) => {
    expect(readFileSync(`src/app/spiele/${name}.tsx`, "utf8")).not.toMatch(/(?<![\w-])text-xs(?![\w-])|text-\[1[0-3](\.[0-9]+)?px\]/);
  });
});
