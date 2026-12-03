import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, users } from "@/db/schema";
import { deleteAccount } from "@/server/account";
import { setBanned, setRole } from "@/server/admin";
import { cleanup, makeUser } from "./helpers";

// Vertrag 009 M1, E1b (docs/design/009-m1-plan.md 3.1, 3.2): Rollen vergibt nur Admin 1; Admin 1 ist geschützt (nicht sperrbar, Rolle nicht änderbar, nicht löschbar).
beforeEach(cleanup);
afterAll(cleanup);

const roleOf = async (id: string) => (await db.select({ role: users.role, isOwner: users.isOwner, bannedAt: users.bannedAt }).from(users).where(eq(users.id, id)))[0];

describe("setRole: nur Admin 1", () => {
  it("Admin 1 vergibt eine Rolle", async () => {
    const owner = await makeUser("rl1", "owner");
    const p = await makeUser("rl2", "player");
    await setRole(owner.id, p.id, "admin");
    expect((await roleOf(p.id)).role).toBe("admin");
    await setRole(owner.id, p.id, "player");
    expect((await roleOf(p.id)).role).toBe("player");
  });

  it("entfallene Teilrollen werden nicht mehr vergeben (moderator, finance, booking)", async () => {
    const owner = await makeUser("rl1b", "owner");
    const p = await makeUser("rl2b", "player");
    for (const role of ["moderator", "finance", "booking"] as const) {
      await expect(setRole(owner.id, p.id, role)).rejects.toThrow(/gibt es nicht mehr/);
    }
    expect((await roleOf(p.id)).role).toBe("player");
  });

  it("Admin 2 (role admin ohne is_owner) wird abgelehnt, nichts geändert", async () => {
    await makeUser("rl3", "owner");
    const admin2 = await makeUser("rl4", "admin");
    const p = await makeUser("rl5", "player");
    await expect(setRole(admin2.id, p.id, "admin")).rejects.toThrow(/Nur Admin 1/);
    expect((await roleOf(p.id)).role).toBe("player");
  });

  it("Rolle von Admin 1 lässt sich nicht ändern (auch nicht von einem anderen Admin 1-Konto: es gibt nur eines)", async () => {
    const owner = await makeUser("rl6", "owner");
    const admin2 = await makeUser("rl7", "admin");
    await expect(setRole(admin2.id, owner.id, "player")).rejects.toThrow(/Nur Admin 1/);
    // Admin 1 setzt Admin 1 (sich selbst) auf player: abgelehnt mit dem Hinweis auf den Betreiber-Schritt (nicht erst vom CHECK der Datenbank, R-T199)
    await expect(setRole(owner.id, owner.id, "player")).rejects.toThrow(/Admin 1.*Betreiber-Schritt/);
    await expect(setRole(owner.id, owner.id, "admin")).rejects.toThrow(/Betreiber-Schritt/);
    expect(await roleOf(owner.id)).toMatchObject({ role: "admin", isOwner: true });
  });
});

describe("Schutz von Admin 1", () => {
  it("nicht sperrbar", async () => {
    const owner = await makeUser("rl8", "owner");
    const admin2 = await makeUser("rl9", "admin");
    await expect(setBanned(admin2.id, owner.id, true, "Test")).rejects.toThrow(/Plattform-Admins/);
    expect((await roleOf(owner.id)).bannedAt).toBeNull();
  });

  it("Konto-Löschung wird abgelehnt (Admin-Rolle)", async () => {
    const owner = await makeUser("rl10", "owner");
    await expect(deleteAccount(owner.id)).rejects.toThrow(/Admin-Rolle/);
    expect(await roleOf(owner.id)).toMatchObject({ role: "admin", isOwner: true });
  });
});

describe("Sperren und Aufheben mit Begründung (Vertrag 009 AC-8, Backlog 281)", () => {
  const protokoll = (userId: string) => db.select({ action: auditLog.action, after: auditLog.after }).from(auditLog).where(eq(auditLog.entityId, userId)).orderBy(auditLog.at);

  it("beide Richtungen verlangen 3 bis 200 Zeichen; abgewiesene Versuche ändern nichts und stehen nicht im Protokoll", async () => {
    const admin = await makeUser("sp281a", "admin");
    const u = await makeUser("sp281u");
    const schlecht = ["", "  ", "ab", String.fromCharCode(0, 7, 0, 7), "x".repeat(201), undefined as unknown as string];
    for (const grund of schlecht) await expect(setBanned(admin.id, u.id, true, grund)).rejects.toThrow(/3 bis 200/);
    expect((await roleOf(u.id)).bannedAt).toBeNull();
    await setBanned(admin.id, u.id, true, "Beleidigung");
    for (const grund of schlecht) await expect(setBanned(admin.id, u.id, false, grund)).rejects.toThrow(/3 bis 200/);
    expect((await roleOf(u.id)).bannedAt).not.toBeNull();
    expect((await protokoll(u.id)).map((z) => z.action)).toEqual(["user.ban"]);
  });

  it("der Grund steht beim Sperren und beim Aufheben im Protokoll, ohne Steuerzeichen; 200 Zeichen sind erlaubt", async () => {
    const admin = await makeUser("sp281b", "admin");
    const u = await makeUser("sp281v");
    await setBanned(admin.id, u.id, true, "x".repeat(200));
    await setBanned(admin.id, u.id, false, "  ok" + String.fromCharCode(7) + "!  ");
    expect((await roleOf(u.id)).bannedAt).toBeNull();
    expect((await protokoll(u.id)).map((z) => [z.action, (z.after as { reason: string }).reason])).toEqual([
      ["user.ban", "x".repeat(200)],
      ["user.unban", "ok !"],
    ]);
  });
});
