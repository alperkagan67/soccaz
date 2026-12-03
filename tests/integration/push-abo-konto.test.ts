import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { cleanup, makeUser } from "./helpers";

// Push-Abo: Das Konto kommt allein aus der Sitzung; zusätzliche Felder im Objekt des Browsers (userId, id, createdAt) werden ignoriert.
let angemeldet = "";
vi.mock("@/auth", () => ({ auth: async () => (angemeldet ? { user: { id: angemeldet } } : null), signIn: async () => undefined, signOut: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
import { savePushSubscriptionAction } from "@/server/actions";
import { savePushSubscription } from "@/server/notifications";

afterAll(cleanup);

const FREMDE_ID = "00000000-0000-4000-8000-000000000001";
const ALT = new Date("2000-01-01T00:00:00Z");

describe("Push-Abo speichern", () => {
  it("Aktion und Fachfunktion: fremde userId, id und createdAt im Objekt werden ignoriert", async () => {
    const ich = await makeUser("pabo");
    const andere = await makeUser("pabo2");
    angemeldet = ich.id;
    const zusatz = { userId: andere.id, id: FREMDE_ID, createdAt: ALT };
    const eins = `https://fcm.googleapis.com/fcm/send/a-${ich.id}`;
    const zwei = `https://fcm.googleapis.com/fcm/send/b-${ich.id}`;
    await savePushSubscriptionAction({ ...zusatz, endpoint: eins, p256dh: "p", auth: "a" } as never, "Browser");
    await savePushSubscription(ich.id, { ...zusatz, endpoint: zwei, p256dh: "p", auth: "a" } as never);

    const zeilen = await db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, [eins, zwei]));
    expect(zeilen).toHaveLength(2);
    for (const z of zeilen) {
      expect(z.userId).toBe(ich.id);
      expect(z.id).not.toBe(FREMDE_ID);
      expect(z.createdAt.getTime()).toBeGreaterThan(ALT.getTime());
    }
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, andere.id))).toHaveLength(0);
  });
  it("falsche Typen: Fehlermeldung, nichts gespeichert", async () => {
    const ich = await makeUser("pabo3");
    angemeldet = ich.id;
    for (const sub of [null, {}, { endpoint: 1, p256dh: "p", auth: "a" }, { endpoint: "https://fcm.googleapis.com/x", p256dh: { a: 1 }, auth: "a" }]) {
      expect(await savePushSubscriptionAction(sub as never, null)).toEqual({ error: "Ungültiges Push-Abo." });
    }
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, ich.id))).toHaveLength(0);
  });
});
