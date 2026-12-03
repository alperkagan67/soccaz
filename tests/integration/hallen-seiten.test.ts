import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { venues } from "@/db/schema-finance";
import { HALLEN_PRO_SEITE, listPublicVenues } from "@/server/venues";

// Backlog 442: seitenweise Liste ohne Lücken und Doppelte; ohne Seite weiterhin alle (Auswahlfelder).
vi.mock("next/server", () => ({ connection: async () => {} }));
const STADT = `Seitenstadt-${Date.now()}`;
afterAll(async () => {
  await db.delete(venues).where(eq(venues.city, STADT));
});

describe("listPublicVenues seitenweise", () => {
  it("Seite 1 und 2 ergeben zusammen die ganze Liste in derselben Reihenfolge; gleiche Namen bleiben eindeutig", async () => {
    const anzahl = HALLEN_PRO_SEITE + 5;
    await db.insert(venues).values(Array.from({ length: anzahl }, () => ({ name: "Gleicher Name", city: STADT })));
    const alle = (await listPublicVenues(STADT)).map((r) => r.id);
    const eins = (await listPublicVenues(STADT, 1)).map((r) => r.id);
    const zwei = (await listPublicVenues(STADT, 2)).map((r) => r.id);
    expect(alle).toHaveLength(anzahl);
    expect(eins).toHaveLength(HALLEN_PRO_SEITE + 1); // eine mehr: es geht weiter
    expect(zwei).toHaveLength(5);
    expect([...eins.slice(0, HALLEN_PRO_SEITE), ...zwei]).toEqual(alle);
    expect(await listPublicVenues(STADT, 3)).toHaveLength(0);
    expect((await listPublicVenues(STADT, -5)).map((r) => r.id)).toEqual(eins); // ungültig = Seite 1
  });
});
