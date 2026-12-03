import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { upsertUser } from "@/server/konto-upsert";
import { cleanup } from "./helpers";

// Backlog 429: Konto zur E-Mail holen oder anlegen (Google). Gleichzeitige erste Anmeldungen: ein Konto, kein Eindeutigkeitsfehler.
const run = randomUUID().slice(0, 8);
const mail = (n: string) => `upsert-${n}-${run}@test.local`;
const alle = (n: string) => db.select().from(users).where(eq(users.email, mail(n)));
afterAll(cleanup);

/** Erzwingt die Verzahnung: Nach der (leeren) Suche legt eine zweite Anmeldung das Konto an, erst dann schreibt die erste. */
async function mitKontoDazwischen<T>(anlegen: () => Promise<unknown>, lauf: () => Promise<T>): Promise<T> {
  const echt = db.select.bind(db);
  let n = 0;
  const spion = vi.spyOn(db, "select").mockImplementation(((...args: Parameters<typeof db.select>) => {
    n += 1;
    if (n !== 1) return echt(...args);
    return {
      from: (t: typeof users) => ({
        where: async (w: Parameters<ReturnType<ReturnType<typeof echt>["from"]>["where"]>[0]) => {
          const leer = await echt(...args).from(t).where(w);
          await anlegen();
          return leer;
        },
      }),
    };
  }) as never);
  try {
    return await lauf();
  } finally {
    spion.mockRestore();
  }
}

describe("upsertUser", () => {
  it("neues Konto: E-Mail klein geschrieben; ein zweiter Aufruf liefert es unverändert", async () => {
    const erst = await upsertUser({ email: mail("a").toUpperCase(), name: "Erst", googleId: `g-a-${run}` });
    expect(erst.email).toBe(mail("a"));
    const wieder = await upsertUser({ email: mail("a"), name: "Anders" });
    expect([wieder.id, wieder.name]).toEqual([erst.id, "Erst"]);
  });

  it("das Konto entsteht zwischen Suche und Anlegen: dasselbe Konto, unverändert, kein Fehler", async () => {
    const r = await mitKontoDazwischen(
      () => db.insert(users).values({ email: mail("b"), name: "Schneller", googleId: `g-b-${run}` }),
      () => upsertUser({ email: mail("b"), name: "Langsamer", googleId: `g-b-${run}` }),
    );
    expect(r.name).toBe("Schneller");
    expect(await alle("b")).toHaveLength(1);
  });

  it("gleichzeitige erste Anmeldungen: genau ein Konto, alle bekommen es", async () => {
    const rs = await Promise.all([1, 2, 3].map(() => upsertUser({ email: mail("c"), name: "Gleich", googleId: `g-c-${run}` })));
    expect(new Set(rs.map((r) => r.id)).size).toBe(1);
    expect(await alle("c")).toHaveLength(1);
  });
});
