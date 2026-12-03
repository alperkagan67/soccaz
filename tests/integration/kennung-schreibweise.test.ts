import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { postComment } from "@/server/content";
import { createPost, requestPlayer } from "@/server/freeplayers";
import { cleanup, makeTeam, makeUser } from "./helpers";

// Review zum Bündel 447-450: Kennungen zählen nur in der Schreibweise der Datenbank (klein), und die Mitteilung einer Anfrage nutzt die Verbindung der Transaktion (kein Hängen bei vielen gleichzeitigen Anfragen).
afterAll(cleanup);

const tag = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const anfragen = async (spielerId: string) => (await db.select().from(notifications).where(and(eq(notifications.userId, spielerId), eq(notifications.type, "player.request")))).length;

describe("requestPlayer: Großschreibung der Kennung umgeht die Begrenzung nicht", () => {
  it("groß geschriebene Kennungen (Eintrag und Team) zählen wie klein geschriebene: eine Anfrage je Team und Eintrag", async () => {
    const spieler = await makeUser("kw1s");
    const cap = await makeUser("kw1c");
    const team = await makeTeam(cap.id, "Kennung Eins");
    const post = await createPost(spieler.id, { city: "Essen", day: tag() });
    await requestPlayer(cap.id, post.id.toUpperCase(), team.id.toUpperCase()); // erste Anfrage, groß geschrieben
    await expect(requestPlayer(cap.id, post.id, team.id)).rejects.toThrow("Euer Team hat diesen Spieler schon angefragt."); // klein
    await expect(requestPlayer(cap.id, post.id.toUpperCase(), team.id)).rejects.toThrow("Euer Team hat diesen Spieler schon angefragt."); // gemischt
    expect(await anfragen(spieler.id)).toBe(1);
  });
  it("keine gültige Kennung: dieselbe neutrale Meldung, kein Datenbankfehler", async () => {
    const cap = await makeUser("kw2c");
    const team = await makeTeam(cap.id, "Kennung Zwei");
    await expect(requestPlayer(cap.id, "kein-uuid", team.id)).rejects.toThrow("Dieser Eintrag ist nicht mehr offen.");
    await expect(requestPlayer(cap.id, "00000000-0000-0000-0000-000000000000", "x")).rejects.toThrow("Dieser Eintrag ist nicht mehr offen.");
  });
  it("viele gleichzeitige Anfragen (mehr als Verbindungen im Pool): alle laufen durch, keine hängt an einer zweiten Verbindung", async () => {
    const cap = await makeUser("kw3c");
    const team = await makeTeam(cap.id, "Kennung Drei");
    const spieler = await Promise.all(Array.from({ length: 12 }, (_, i) => makeUser(`kw3s${i}`)));
    const posts = await Promise.all(spieler.map((s) => createPost(s.id, { city: "Essen", day: tag() })));
    const res = await Promise.allSettled(posts.map((p) => requestPlayer(cap.id, p.id, team.id)));
    expect(res.map((r) => r.status)).toEqual(Array(12).fill("fulfilled"));
    for (const s of spieler) expect(await anfragen(s.id)).toBe(1);
  }, 60_000);
});

describe("postComment: Kennung des Ziels", () => {
  it("das eigene Profil lässt sich auch mit groß geschriebener Kennung nicht kommentieren", async () => {
    const a = await makeUser("kw4a");
    await expect(postComment(a.id, { targetType: "player", targetId: a.id.toUpperCase(), body: "Ich über mich" })).rejects.toThrow("Du kannst dein eigenes Profil nicht kommentieren.");
  });
});
