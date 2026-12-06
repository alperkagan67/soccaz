import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
const { turnierFrischAngelegt } = await import("@/lib/turnier-frisch");

const seite = readFileSync("src/app/turniere/[id]/page.tsx", "utf8").replace(/\r\n/g, "\n");

describe("Turnier angelegt (Backlog 538)", () => {
  it("gilt zehn Minuten nach dem Anlegen, danach nicht mehr", async () => {
    expect(await turnierFrischAngelegt(new Date(Date.now() - 60_000))).toBe(true);
    expect(await turnierFrischAngelegt(new Date(Date.now() - 11 * 60_000))).toBe(false);
  });
  it("die Meldung sieht nur, wer das Turnier angelegt hat, während der Anmeldung (nicht jeder Admin)", () => {
    expect(seite).toContain("const neuAngelegt = user?.id === t.organizerId && inRegistration && (await turnierFrischAngelegt(t.createdAt));");
    expect(seite).not.toMatch(/neuAngelegt = manage/);
    expect(seite).toMatch(/\{neuAngelegt && \(\n\s+<div role="status"[^\n]+data-testid="turnier-neu">\n\s+<p className="font-semibold">Dein Turnier ist angelegt\./);
  });
  it("der Hinweis ohne Zahlungen nennt keinen Knopf, der noch nicht da ist", () => {
    expect(seite).not.toContain("über den Knopf „Anmeldung schließen“");
    expect(seite).toContain("Sobald mindestens 4 Teams komplett sind, erscheint hier der Knopf zum Starten.");
  });
});
