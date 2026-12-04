import { beforeEach, describe, expect, it, vi } from "vitest";
import { HALL_TEXTS } from "@/lib/hall-answer-errors";
import { HallClosedError } from "@/server/hall-answer-error";
import { DomainError } from "@/server/teams";

// Backlog 577: Ist die Anfrage schon beantwortet, nicht mehr offen oder der Zugang weg, wird die Seite NICHT neu geladen. Sonst verschwindet die Karte samt Meldung.
const answerHallRequest = vi.fn(async (..._args: unknown[]): Promise<{ status: "answered" } | { status: "late" }> => ({ status: "answered" }));
const revalidatePath = vi.fn();
vi.mock("@/server/session", () => ({ requireUser: async () => ({ id: "u1" }) }));
vi.mock("@/server/veto", () => ({ answerHallRequest, banHall: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/matchmaking", () => ({ acceptSearch: vi.fn(), joinQueue: vi.fn(), leaveQueue: vi.fn(), setOpenLobbyJoined: vi.fn() }));
vi.mock("@/server/scheduling", () => ({ proposeOption: vi.fn(), voteOption: vi.fn(), withdrawOption: vi.fn() }));
vi.mock("@/server/challenges", () => ({ acceptChallenge: vi.fn(), challengeTeam: vi.fn(), declineChallenge: vi.fn() }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));

const belegt = () => {
  const fd = new FormData();
  fd.set("reasonCode", "belegt");
  return fd;
};

describe("Hallenantwort: die Meldung bleibt sichtbar", () => {
  beforeEach(() => {
    revalidatePath.mockClear();
    answerHallRequest.mockReset();
    answerHallRequest.mockResolvedValue({ status: "answered" });
  });

  const faelle = [
    ["schon beantwortet", new HallClosedError(HALL_TEXTS.alreadyAnswered), HALL_TEXTS.alreadyAnswered],
    ["nicht mehr offen", new HallClosedError(HALL_TEXTS.notOpen), HALL_TEXTS.notOpen],
    ["Zugang entzogen (Prüfung der Anwendung)", new HallClosedError(HALL_TEXTS.noAccess), HALL_TEXTS.noAccess],
    ["Zugang entzogen (Datenbank, EV004)", { code: "EV004", message: "geheim" }, HALL_TEXTS.noAccess],
  ] as const;

  for (const [name, fehler, text] of faelle) {
    it(`${name}: Text bleibt, kein Neuladen (Zusage und Ablehnung)`, async () => {
      const { answerHallAction, declineHallAction } = await import("@/server/matchmaking-actions");
      answerHallRequest.mockRejectedValue(fehler);
      expect((await answerHallAction("m1", "v1", true, 2))?.error).toBe(text);
      expect((await declineHallAction("m1", "v1", 2, undefined, belegt()))?.error).toBe(text);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  }

  it("Erfolg, zu spät und veraltet laden wie bisher neu", async () => {
    const { answerHallAction } = await import("@/server/matchmaking-actions");
    for (const antwort of [
      () => answerHallRequest.mockResolvedValueOnce({ status: "answered" }),
      () => answerHallRequest.mockResolvedValueOnce({ status: "late" }),
      () => answerHallRequest.mockRejectedValueOnce(new DomainError(HALL_TEXTS.stale)),
    ]) {
      revalidatePath.mockClear();
      antwort();
      await answerHallAction("m1", "v1", true, 2);
      expect(revalidatePath).toHaveBeenCalledWith("/halle");
      expect(revalidatePath).toHaveBeenCalledWith("/lobby/m1");
    }
  });
});
