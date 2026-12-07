import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

// Sitemap: Datenbanklisten sind deterministisch (neueste zuerst, dann Kennung) und je 5000 begrenzt. Ohne Sortierung fiel ab der Grenze zufällig eine Halle heraus.
const abfragen = vi.hoisted(() => [] as { tabelle: unknown; reihenfolge: unknown[]; grenze: number }[]);
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/profil-sicht", async () => ({ profilIndexierungAn: async () => true, gastSichtbarWhere: () => undefined }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: (tabelle: unknown) => {
        const a = { tabelle, reihenfolge: [] as unknown[], grenze: 0 };
        const q = {
          where: () => q,
          orderBy: (...r: unknown[]) => ((a.reihenfolge = r), q),
          limit: async (n: number) => ((a.grenze = n), abfragen.push(a), []),
        };
        return q;
      },
    }),
  },
}));

import sitemap from "@/app/sitemap";

const text = (x: unknown) => new PgDialect().sqlToQuery(sql`${x as SQL}`).sql;

describe("Sitemap-Listen", () => {
  it("Teams, Hallen und Profile: neueste zuerst, dann Kennung; Grenze je 5000", async () => {
    await sitemap();
    expect(abfragen.map((a) => [a.reihenfolge.map(text), a.grenze])).toEqual(
      ["teams", "venues", "users"].map((t) => [[`"${t}"."created_at" desc`, `"${t}"."id"`], 5000]),
    );
  });
});
