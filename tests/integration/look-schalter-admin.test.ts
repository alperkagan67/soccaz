import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";
import { settings } from "@/db/schema-finance";
import { LOOK_SCHALTER, setLookSchalter } from "@/server/look-schalter-admin";
import { lookAn } from "@/server/look-schalter";
import { DomainError } from "@/server/teams";
import { cleanup, makeUser } from "./helpers";

// Look-Schalter durch Admin 1 (Entscheid t2q A): Rechte werden in der Transaktion geprüft, jede Änderung steht mit alt/neu im Protokoll, abgewiesene Versuche ändern nichts.
const akteure: string[] = [];
// Es gibt höchstens einen Admin 1 je Datenbank (Teilindex users_one_owner): ein früherer wird zuvor zu Admin 2.
const nutzer = async (rolle: Parameters<typeof makeUser>[1], tag: string) => {
  if (rolle === "owner") await db.update(users).set({ isOwner: false }).where(eq(users.isOwner, true));
  const u = await makeUser(tag, rolle);
  akteure.push(u.id);
  return u;
};
const wert = async () => (await db.select({ v: settings.value }).from(settings).where(eq(settings.key, LOOK_SCHALTER)))[0]?.v;
const protokoll = async () =>
  akteure.length === 0 ? [] : db.select().from(auditLog).where(and(eq(auditLog.entityId, LOOK_SCHALTER), inArray(auditLog.actorId, akteure))).orderBy(auditLog.at);
const zuruecksetzen = () => db.delete(settings).where(eq(settings.key, LOOK_SCHALTER));

beforeEach(async () => {
  await zuruecksetzen();
});
afterAll(async () => {
  await zuruecksetzen();
  await cleanup();
});

describe("setLookSchalter", () => {
  it("Admin 1 schaltet ein und wieder aus; Protokoll: Akteur, look.on/look.off, nur Schlüssel und alt/neu", async () => {
    const owner = await nutzer("owner", "lookowner");
    expect(await lookAn()).toBe(false);
    await setLookSchalter(owner.id, true);
    expect(await wert()).toBe(true);
    expect(await lookAn()).toBe(true);
    await setLookSchalter(owner.id, false);
    expect(await lookAn()).toBe(false);
    const zeilen = (await protokoll()).filter((z) => z.actorId === owner.id);
    expect(zeilen.map((z) => [z.action, z.entity, z.entityId, z.before, z.after])).toEqual([
      ["look.on", "setting", LOOK_SCHALTER, { value: false }, { value: true }],
      ["look.off", "setting", LOOK_SCHALTER, { value: true }, { value: false }],
    ]);
  });

  it("derselbe Stand noch einmal wird abgewiesen und nicht protokolliert", async () => {
    const owner = await nutzer("owner", "lookowner2");
    await expect(setLookSchalter(owner.id, false)).rejects.toThrow(/schon ausgeschaltet/);
    await setLookSchalter(owner.id, true);
    await expect(setLookSchalter(owner.id, true)).rejects.toThrow(/schon eingeschaltet/);
    expect((await protokoll()).filter((z) => z.actorId === owner.id)).toHaveLength(1);
  });

  it("zwei gleichzeitige Klicks: genau einer gewinnt, eine Protokollzeile", async () => {
    const owner = await nutzer("owner", "lookowner3");
    const res = await Promise.allSettled([setLookSchalter(owner.id, true), setLookSchalter(owner.id, true)]);
    expect(res.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await protokoll()).filter((z) => z.actorId === owner.id)).toHaveLength(1);
  });

  it("Admin 2, Spieler, gesperrter Admin 1 und unbekannte Kennung (Gast) werden abgewiesen; nichts ändert sich", async () => {
    const admin2 = await nutzer("admin", "lookadmin2");
    const spieler = await nutzer("player", "lookspieler");
    const gesperrt = await nutzer("owner", "lookgesperrt");
    await db.update(users).set({ bannedAt: new Date() }).where(eq(users.id, gesperrt.id));
    for (const id of [admin2.id, spieler.id, gesperrt.id, "00000000-0000-0000-0000-000000000000"]) {
      for (const an of [true, false]) {
        const fehler = await setLookSchalter(id, an).then(() => null, (e: unknown) => e);
        expect(fehler).toBeInstanceOf(DomainError);
        expect((fehler as Error).message).toBe("Das darf nur Admin 1.");
      }
    }
    expect(await wert()).toBeUndefined();
    expect((await protokoll()).filter((z) => [admin2.id, spieler.id, gesperrt.id].includes(z.actorId ?? ""))).toEqual([]);
  });
});
