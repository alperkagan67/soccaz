import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { savePushSubscription } from "@/server/notifications";
import { cleanup, makeUser } from "./helpers";

// Backlog 448 (R2): Eine bekannte Push-Adresse wird einem anderen Konto nur zugeschrieben, wenn die Schlüssel zum gespeicherten Abo passen (dasselbe Gerät); wer nur die Adresse kennt, übernimmt nichts.
afterAll(cleanup);

const zeile = async (endpoint: string) => (await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)))[0];

describe("savePushSubscription: bekannte Adresse", () => {
  it("anderes Konto mit anderen Schlüsseln: abgelehnt, Zeile unverändert (Besitzer, Schlüssel)", async () => {
    const a = await makeUser("push448a");
    const b = await makeUser("push448b");
    const endpoint = `https://fcm.googleapis.com/fcm/send/${a.id}`;
    expect(await savePushSubscription(a.id, { endpoint, p256dh: "p-a", auth: "a-a" })).toBe(true);
    expect(await savePushSubscription(b.id, { endpoint, p256dh: "p-x", auth: "a-x" })).toBe(false);
    const z = await zeile(endpoint);
    expect([z.userId, z.p256dh, z.auth]).toEqual([a.id, "p-a", "a-a"]);
  });
  it("anderes Konto mit denselben Schlüsseln (dasselbe Gerät): wird übernommen", async () => {
    const a = await makeUser("push448c");
    const b = await makeUser("push448d");
    const endpoint = `https://fcm.googleapis.com/fcm/send/${b.id}`;
    await savePushSubscription(a.id, { endpoint, p256dh: "p-g", auth: "a-g" });
    expect(await savePushSubscription(b.id, { endpoint, p256dh: "p-g", auth: "a-g" })).toBe(true);
    expect((await zeile(endpoint)).userId).toBe(b.id);
  });
  it("dasselbe Konto darf die Schlüssel erneuern; eine neue Adresse wird einfach gespeichert", async () => {
    const a = await makeUser("push448e");
    const endpoint = `https://fcm.googleapis.com/fcm/send/${a.id}`;
    expect(await savePushSubscription(a.id, { endpoint, p256dh: "p1", auth: "a1" })).toBe(true);
    expect(await savePushSubscription(a.id, { endpoint, p256dh: "p2", auth: "a2" })).toBe(true);
    const z = await zeile(endpoint);
    expect([z.userId, z.p256dh, z.auth]).toEqual([a.id, "p2", "a2"]);
  });
});
