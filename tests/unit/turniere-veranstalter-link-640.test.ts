import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 640: „So wirst du Veranstalter“ war als Link im Satz nur 38 px hoch (Mindestmaß 44 px). Der Link steht jetzt in einer eigenen Zeile mit 44 px Mindesthöhe.
describe("Link „So wirst du Veranstalter“ auf /turniere", () => {
  const quelle = readFileSync("src/app/turniere/page.tsx", "utf8");
  const zeile = quelle.split("\n").find((z) => z.includes("So wirst du Veranstalter")) ?? "";

  it("der Link hat mindestens 44 px Höhe und zeigt auf /kontakt", () => {
    expect(zeile).toContain('href="/kontakt"');
    expect(zeile).toMatch(/\bmin-h-11\b/);
    expect(zeile).toMatch(/\binline-flex\b/);
  });

  it("Gegenprobe: eine kleinere Mindesthöhe oder ein Link ohne Mindesthöhe würde erkannt", () => {
    const ok = (z: string) => /\bmin-h-11\b/.test(z) && /\binline-flex\b/.test(z);
    expect(ok('<Link className="text-accent-fg underline">')).toBe(false);
    expect(ok('<Link className="inline-flex min-h-9 items-center">')).toBe(false);
    expect(ok('<Link className="inline-flex min-h-11 items-center">')).toBe(true);
  });
});
