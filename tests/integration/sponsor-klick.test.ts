import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { sponsors } from "@/db/schema-league";
import { createSponsor, KLICK_FENSTER_MS, KLICK_SPEICHER_MAX, KLICKS_JE_FENSTER, klickSpeicherGroesse, registerClick } from "@/server/sponsors";
import { cleanup, makeUser } from "./helpers";

// Sponsoren-Klicks: gezählt wird nur bis zur Grenze je Fenster; darüber wird weitergeleitet, aber nicht gezählt. Danach zählt es wieder.
afterAll(async () => {
  await cleanup();
});

describe("registerClick begrenzt", () => {
  it("bis zur Grenze gezählt, darüber nur weitergeleitet, im nächsten Fenster wieder gezählt", async () => {
    const admin = await makeUser("sklick", "admin");
    const s = await createSponsor(admin.id, { name: "Klick Sponsor", url: "https://example.com", kind: "sponsor" });
    const t0 = Date.now();
    for (let i = 0; i < KLICKS_JE_FENSTER + 5; i++) expect(await registerClick(s.id, t0 + i)).toBe("https://example.com/");
    const klicks = async () => (await db.select({ c: sponsors.clicks }).from(sponsors).where(eq(sponsors.id, s.id)))[0].c;
    expect(await klicks()).toBe(KLICKS_JE_FENSTER);
    expect(await registerClick(s.id, t0 + KLICK_FENSTER_MS + 10)).toBe("https://example.com/");
    expect(await klicks()).toBe(KLICKS_JE_FENSTER + 1);
    await db.delete(sponsors).where(eq(sponsors.id, s.id));
    expect(await registerClick(s.id, t0 + 1)).toBeNull(); // über der Grenze: unbekannt bleibt unbekannt
  });

  it("erfundene Kennungen hinterlassen keinen Eintrag im Speicher", async () => {
    const vorher = klickSpeicherGroesse();
    for (let i = 0; i < 50; i++) expect(await registerClick(crypto.randomUUID())).toBeNull();
    for (const kaputt of ["", "abc", "x".repeat(36), "--------------------------------------"]) expect(await registerClick(kaputt)).toBeNull();
    expect(klickSpeicherGroesse()).toBe(vorher);
  });

  it("Großschreibung der Kennung: derselbe Eintrag wie klein geschrieben", async () => {
    const admin = await makeUser("sklick2", "admin");
    const s = await createSponsor(admin.id, { name: "Klick Gross", url: "https://example.org", kind: "sponsor" });
    const t0 = Date.now();
    for (let i = 0; i < KLICKS_JE_FENSTER; i++) await registerClick(i % 2 ? s.id : s.id.toUpperCase(), t0 + i);
    expect(await registerClick(s.id.toUpperCase(), t0 + 100)).toBe("https://example.org/");
    expect((await db.select({ c: sponsors.clicks }).from(sponsors).where(eq(sponsors.id, s.id)))[0].c).toBe(KLICKS_JE_FENSTER);
    await db.delete(sponsors).where(eq(sponsors.id, s.id)); // cleanup() räumt Sponsoren nicht auf
  });
});

describe("Speicher hart gedeckelt", () => {
  it(`höchstens ${KLICK_SPEICHER_MAX} gemerkte Sponsoren`, async () => {
    const admin = await makeUser("sklick3", "admin");
    const ids: string[] = [];
    for (let i = 0; i < KLICK_SPEICHER_MAX + 5; i++) ids.push((await createSponsor(admin.id, { name: `Deckel ${i}`, url: "https://example.net", kind: "sponsor" })).id);
    for (const id of ids) await registerClick(id);
    expect(klickSpeicherGroesse()).toBe(KLICK_SPEICHER_MAX);
    await db.delete(sponsors).where(inArray(sponsors.id, ids));
  });
});
