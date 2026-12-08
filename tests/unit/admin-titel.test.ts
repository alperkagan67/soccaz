import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Ohne Recht darf vor der Umleitung kein „Admin: …“ im Tab stehen: der Titel kommt nur mit Berechtigung.
const z = vi.hoisted(() => ({ nutzer: null as null | { role: string; isOwner: boolean } }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => z.nutzer }));

import { adminMetadata } from "@/server/admin-titel";

beforeEach(() => {
  z.nutzer = null;
});

describe("adminMetadata", () => {
  it("Gast und Spieler: kein eigener Titel", async () => {
    expect(await adminMetadata("admin", "Admin: Nutzer")()).toEqual({});
    z.nutzer = { role: "player", isOwner: false };
    expect(await adminMetadata("admin", "Admin: Nutzer")()).toEqual({});
  });
  it("mit Recht: der Titel; Admin 2 ohne Finanzrecht nicht", async () => {
    z.nutzer = { role: "admin", isOwner: false };
    expect(await adminMetadata("admin", "Admin: Nutzer")()).toEqual({ title: "Admin: Nutzer" });
    expect(await adminMetadata("finance", "Admin: Finanzen")()).toEqual({});
  });
});

const seiten = (readdirSync("src/app/admin", { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith("page.tsx"));

describe("alle Admin-Seiten", () => {
  it("es sind Seiten da", () => expect(seiten.length).toBeGreaterThanOrEqual(21));
  for (const f of seiten) {
    it(`${f}: Titel nur mit demselben Recht wie die Seite`, () => {
      const s = readFileSync(`src/app/admin/${f}`, "utf8");
      const recht = /requirePermission\("(\w+)"/.exec(s)?.[1];
      expect(recht).toBeDefined();
      expect(s).not.toMatch(/export const metadata/);
      expect(s).toContain(`export const generateMetadata = adminMetadata("${recht}", `);
    });
  }
});
