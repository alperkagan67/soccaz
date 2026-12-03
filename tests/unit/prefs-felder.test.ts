import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Härtung savePrefs: nur benannte Felder, Kennung des Kontos zuletzt (Quelltext-Pin).
describe("savePrefs", () => {
  it("übernimmt nur push, email und disabledTypes; die Kennung steht nach den Feldern", () => {
    const q = readFileSync("src/server/notifications.ts", "utf8");
    expect(q).toContain("const felder = { push: prefs.push, email: prefs.email, disabledTypes: prefs.disabledTypes };");
    expect(q).toContain(".values({ ...felder, userId })");
    expect(q).toContain("set: felder");
    expect(q).not.toContain(".values({ userId, ...prefs })");
  });
});
