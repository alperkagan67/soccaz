import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { venues } from "@/db/schema-finance";
import { HALLE_WAEHLEN } from "@/lib/spielort";
import { hallenFuerAuswahl, waehleHalle } from "@/server/venues";
import { cleanup } from "./helpers";

// 569: der Server nimmt als Spielort nur eine aktive, freigegebene Halle aus der Liste; Text, leere oder unbekannte Kennung: „Wähle eine Halle.“
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));
afterAll(async () => {
  await db.delete(venues).where(eq(venues.city, "Spielortstadt"));
  await cleanup();
});

const halle = async (name: string, extra: Partial<typeof venues.$inferInsert> = {}) =>
  (await db.insert(venues).values({ name, city: "Spielortstadt", source: "manual", commissionPercent: "10", ...extra }).returning({ id: venues.id }))[0].id;

describe("waehleHalle", () => {
  it("lehnt Text, leere und unbekannte Kennungen ab", async () => {
    for (const v of ["", null, undefined, "Soccerhalle Buer, Hauptstr. 1", "00000000-0000-4000-8000-000000000000"]) await expect(waehleHalle(v as never)).rejects.toThrow(HALLE_WAEHLEN);
  });
  it("Fehlertext folgt der Sprache (Englisch), Standard Deutsch", async () => {
    await expect(waehleHalle("", "en")).rejects.toThrow("Choose a hall.");
    await expect(waehleHalle("")).rejects.toThrow(HALLE_WAEHLEN);
  });
  it("lehnt eine inaktive oder nicht freigegebene Halle ab, nimmt eine aktive freigegebene", async () => {
    const ok = await halle("Auswahl OK", { active: true, approvalStatus: "approved" });
    const aus = await halle("Auswahl inaktiv", { active: false, approvalStatus: "approved" });
    const offen = await halle("Auswahl offen", { active: false, approvalStatus: "requested" });
    await expect(waehleHalle(aus)).rejects.toThrow(HALLE_WAEHLEN);
    await expect(waehleHalle(offen)).rejects.toThrow(HALLE_WAEHLEN);
    expect(await waehleHalle(ok)).toEqual({ id: ok, name: "Auswahl OK" });
  });
  it("die Auswahlliste enthält nur wählbare Hallen der Stadt", async () => {
    const namen = (await hallenFuerAuswahl("Spielortstadt")).map((h) => h.name);
    expect(namen).toContain("Auswahl OK");
    expect(namen).not.toContain("Auswahl inaktiv");
    expect(namen).not.toContain("Auswahl offen");
  });
});
