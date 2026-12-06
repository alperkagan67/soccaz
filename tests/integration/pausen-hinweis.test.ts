import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { setCardSwitch } from "@/server/payment-switch";
import { setSetting } from "@/server/settings";
import { cleanup, makeUser } from "./helpers";

// Backlog 273: Der Hinweis "lange Pause" rechnet nur mit der Datenbankuhr. Die App-Uhr wird dafür absichtlich verstellt.
const DAY = 86_400_000;

beforeEach(async () => {
  await setSetting(null, "card_payments_enabled", true);
  await setSetting(null, "payments_enabled", false);
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  await setSetting(null, "card_payments_enabled", false);
  await setSetting(null, "payments_enabled", false);
  await cleanup();
});

let ownerUser: Awaited<ReturnType<typeof makeUser>> | null = null;
const owner = async () => (ownerUser ??= await makeUser("ph1", "owner"));
const shiftAppClock = (ms: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });

/** Pause, deren Beginn laut Datenbank `age` zurückliegt; das Wiedereinschalten läuft mit verstellter App-Uhr. Liefert den Text an einen neuen Admin 2. */
async function resumeAfter(tag: string, age: string, appClockOffset: number) {
  const o = await owner();
  const admin2 = await makeUser(tag, "admin");
  await setCardSwitch(o.id, false, "Notabschaltung wegen Stoerung", true);
  await db.execute(sql`update settings set updated_at = now() - ${age}::interval where key = 'card_payments_enabled'`);
  shiftAppClock(appClockOffset);
  await setCardSwitch(o.id, true, "Stoerung behoben, alles geprueft", true);
  vi.useRealTimers();
  const rows = await db.select().from(notifications).where(eq(notifications.userId, admin2.id));
  return rows.map((n) => n.body).find((b) => b?.startsWith("Die Kartenzahlung wurde eingeschaltet")) ?? "";
}

describe("Hinweis 'lange Pause': eine Zeitquelle", () => {
  it("genau 20 Tage Pause ergeben 20 Tage, auch wenn die App-Uhr nachgeht", async () => {
    expect(await resumeAfter("ph2", "20 days", -DAY)).toMatch(/Die Pause dauerte 20 Tage/);
  });

  it("unter 14 Tagen gibt es keinen Hinweis, auch wenn die App-Uhr vorgeht", async () => {
    const body = await resumeAfter("ph3", "13 days 23 hours", 2 * DAY);
    expect(body).not.toBe("");
    expect(body).not.toMatch(/Lange Pause/);
  });

  it("der Beginn der Pause wird mit der Datenbankuhr gespeichert", async () => {
    const o = await owner();
    shiftAppClock(-30 * DAY);
    await setCardSwitch(o.id, false, "Notabschaltung wegen Stoerung", true);
    vi.useRealTimers();
    const res = await db.execute<{ age: number }>(sql`select abs(extract(epoch from now() - updated_at))::float8 as age from settings where key = 'card_payments_enabled'`);
    expect(res.rows[0].age).toBeLessThan(60);
  });
});
