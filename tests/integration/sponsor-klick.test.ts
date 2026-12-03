import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { sponsors } from "@/db/schema-league";
import { createSponsor, KLICK_FENSTER_MS, KLICKS_JE_FENSTER, registerClick } from "@/server/sponsors";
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
});
