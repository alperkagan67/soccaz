import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Backlog 679: Die untere Hauptnavigation (BottomNav) und die Ungelesen-Zahl an der Glocke (unread-badge) haben mindestens 14 px (text-sm statt text-xs).
const nav = readFileSync("src/components/BottomNav.tsx", "utf8");
const kopf = readFileSync("src/components/Header.tsx", "utf8");
const klein = (z: string): boolean => /\btext-xs\b|\btext-\[(?:[0-9]|1[0-3])px\]/.test(z);
const zeilen = (t: string, muster: string): string[] => t.split("\n").filter((z) => z.includes(muster));

describe("Untere Hauptnavigation: 14 px", () => {
  it("kein Eintrag und kein Mittelknopf hat text-xs", () => {
    const treffer = nav.split("\n").map((z, i) => [i + 1, z] as const).filter(([, z]) => klein(z)).map(([n]) => n);
    expect(treffer).toEqual([]);
  });
  it("die Einträge (Link mit min-h-14) und der Mittelknopf setzen text-sm", () => {
    const eintraege = zeilen(nav, "min-h-14");
    expect(eintraege.length).toBe(2); // normaler Eintrag und Mittelknopf
    for (const z of eintraege) expect(z, z).toContain("text-sm");
  });
});

describe("Ungelesen-Zahl an der Glocke: 14 px", () => {
  const badge = zeilen(kopf, 'data-testid="unread-badge"');
  it("die Zahl hat text-sm und kein text-xs", () => {
    expect(badge.length).toBe(1);
    expect(klein(badge[0]), badge[0]).toBe(false);
    expect(badge[0]).toContain("text-sm");
  });
  it("die Zahl bleibt lesbar breit (min-w mindestens 5 = 20 px) und kappt bei 9+", () => {
    expect(badge[0]).toMatch(/\bmin-w-(?:5|6|7)\b/);
    expect(kopf).toMatch(/9\+/);
  });
});

describe("Gegenprobe", () => {
  it("text-xs und feste Schrift unter 14 px werden erkannt", () => {
    expect(klein('<a className="flex text-xs">')).toBe(true);
    expect(klein('<a className="text-[11px]">')).toBe(true);
    expect(klein('<a className="flex text-sm">')).toBe(false);
  });
});
