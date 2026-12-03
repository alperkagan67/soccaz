import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Rechte-Hinweise (Review zum Bündel 447-450): Kennungen aus der Datenbank und klein geschrieben, befangene Plattform-Admins ohne Knopf (Quelltext-Pins; das Verhalten prüft die Integration kennung-schreibweise.test.ts).
const lies = (p: string) => readFileSync(p, "utf8");

describe("Kommentare: Kennung des Ziels", () => {
  it("targetId wird klein geschrieben, bevor sie geprüft, verglichen oder gespeichert wird", () => {
    const c = lies("src/server/content.ts");
    const f = c.slice(c.indexOf("export async function postComment"));
    expect(f).toContain("const zielId = input.targetId.toLowerCase();");
    expect(f).toContain('zielId === userId.toLowerCase()');
    expect(f).not.toContain("input.targetId,");
    expect(f).not.toMatch(/targetId: input\.targetId/);
  });
});

describe("Nicht erschienen: Schaltflächen für Plattform-Admins", () => {
  it("befangene Plattform-Admins (eigenes Team im Turnierspiel) bekommen nur die Teams, die sie selbst leiten", () => {
    const r = lies("src/server/results.ts");
    expect(r).toContain("noShowAdminTeams: noShowOpen ? (schiedsAdmin ? [match.homeId, match.awayId] : adminOf) : []");
    expect(r).toContain("const schiedsAdmin = platformAdmin && !eigenspiel;");
  });
});

describe("Nicht erschienen: Selbstschutz mit der Kennung aus der Datenbank", () => {
  it("markNoShow vergleicht part.userId mit der Sitzung und schreibt nur Kennungen aus der Datenbank", () => {
    const st = lies("src/server/stats.ts");
    const f = st.slice(st.indexOf("export async function markNoShow"));
    expect(f).toContain("if (part.userId === actorId)");
    expect(f).not.toContain("actorId === userId");
    expect(f).toContain("eq(matchParticipants.userId, part.userId)");
    expect(f).toContain('"match", match.id, { after: { userId: part.userId } }, tx);');
    expect(f).toContain("UUID_KENNUNG.test(userId)");
  });
});
