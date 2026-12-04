import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { savePushSubscription } from "@/server/notifications";
import { cleanup, makeUser } from "./helpers";

// Backlog 447: Eine nicht erlaubte Push-Adresse wird nie gespeichert, eine erlaubte wie bisher.
afterAll(cleanup);

const zeilen = (userId: string) => db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));

describe("savePushSubscription", () => {
  it("fremde Adresse: Fehler, keine Zeile; bekannter Dienst: gespeichert", async () => {
    const u = await makeUser("push447");
    await expect(savePushSubscription(u.id, { endpoint: "https://intern.example/x", p256dh: "p", auth: "a" })).rejects.toThrow("Push-Adresse nicht erlaubt.");
    expect(await zeilen(u.id)).toHaveLength(0);
    const gut = `https://fcm.googleapis.com/fcm/send/${u.id}`;
    await savePushSubscription(u.id, { endpoint: gut, p256dh: "p", auth: "a" });
    expect((await zeilen(u.id)).map((z) => z.endpoint)).toEqual([gut]);
  });
});
