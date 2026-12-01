import { inspect } from "node:util";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { fehlerZeile } from "@/lib/log-filter";
import { cleanup, makeUser } from "./helpers";

// Log-Filter gegen einen ECHTEN Datenbankfehler (doppelte E-Mail): Drizzle trägt die Parameter, Postgres den Wert im detail; nach dem Filter bleibt nur Klasse, Code, Constraint und Stack.
afterAll(async () => {
  await cleanup();
});

describe("echter Unique-Fehler der lokalen Datenbank", () => {
  it("Rohfehler enthält E-Mail und Name, die gefilterte Zeile nicht", async () => {
    const u = await makeUser("logfilter");
    const [{ email }] = await db.select({ email: users.email }).from(users).where(eq(users.id, u.id));
    const name = "Erika Mustergeheim";
    const error = await db.insert(users).values({ email, name }).then(
      () => null,
      (e: unknown) => e,
    );
    const roh = inspect(error, { depth: 5 });
    expect(roh).toContain(email);
    expect(roh).toContain(name);
    const text = fehlerZeile(error);
    expect(text).not.toContain(email);
    expect(text).not.toContain(name);
    expect(text).not.toContain("insert into");
    expect(text).toContain("DrizzleQueryError");
    expect(text).toContain("code=23505");
    expect(text).toMatch(/constraint=\w+/);
  });
});
