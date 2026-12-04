import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { createPost, requestPlayer } from "@/server/freeplayers";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Backlog 449 (R3): Ein Captain kann dieselbe Person über denselben Eintrag nur EINMAL anfragen; ein anderes Team darf, und gleichzeitige Klicks erzeugen genau eine Mitteilung.
afterAll(cleanup);

const tag = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const anfragen = async (spielerId: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, spielerId), eq(notifications.type, "player.request")))).length;

describe("requestPlayer: eine Anfrage je Team und Eintrag", () => {
  it("die zweite Anfrage desselben Teams wird abgewiesen, es kommt keine zweite Mitteilung", async () => {
    const spieler = await makeUser("fp449s");
    const cap = await makeUser("fp449c");
    const team = await makeTeam(cap.id, "Anfrage Eins");
    const post = await createPost(spieler.id, { city: "Essen", day: tag() });
    await requestPlayer(cap.id, post.id, team.id);
    await expect(requestPlayer(cap.id, post.id, team.id)).rejects.toThrow("Euer Team hat diesen Spieler schon angefragt.");
    expect(await anfragen(spieler.id)).toBe(1);
  });
  it("ein anderes Team darf denselben Eintrag anfragen", async () => {
    const spieler = await makeUser("fp449s2");
    const cap1 = await makeUser("fp449c1");
    const cap2 = await makeUser("fp449c2");
    const t1 = await makeTeam(cap1.id, "Anfrage Zwei A");
    const t2 = await makeTeam(cap2.id, "Anfrage Zwei B");
    const post = await createPost(spieler.id, { city: "Essen", day: tag() });
    await requestPlayer(cap1.id, post.id, t1.id);
    await requestPlayer(cap2.id, post.id, t2.id);
    expect(await anfragen(spieler.id)).toBe(2);
  });
  it("zwei gleichzeitige Klicks: genau einer gewinnt, genau eine Mitteilung", async () => {
    const spieler = await makeUser("fp449s3");
    const cap = await makeUser("fp449c3");
    const team = await makeTeam(cap.id, "Anfrage Drei");
    const post = await createPost(spieler.id, { city: "Essen", day: tag() });
    const res = await Promise.allSettled([requestPlayer(cap.id, post.id, team.id), requestPlayer(cap.id, post.id, team.id)]);
    expect(res.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await anfragen(spieler.id)).toBe(1);
  });
  it("kein Captain des Teams: weiter die alte Meldung (die Prüfung steht vor der Begrenzung)", async () => {
    const spieler = await makeUser("fp449s4");
    const fremd = await makeUser("fp449f");
    const cap = await makeUser("fp449c4");
    const team = await makeTeam(cap.id, "Anfrage Vier");
    const post = await createPost(spieler.id, { city: "Essen", day: tag() });
    await expect(requestPlayer(fremd.id, post.id, team.id)).rejects.toThrow("Nur Captains können Spieler anfragen.");
  });
});
