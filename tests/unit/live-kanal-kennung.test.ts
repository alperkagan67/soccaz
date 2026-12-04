import { describe, expect, it, vi } from "vitest";

// Backlog 457: Der Kanalname kommt aus der Datenbank, nicht aus der Adresse; jede Schreibweise derselben Kennung zählt damit auf dieselbe Grenze je Spiel.
const KENNUNG = ["0a1b2c3d", "4e5f", "4a6b", "8c7d", "9e0f1a2b3c4d"].join("-");
const SCHREIBWEISEN = [KENNUNG, KENNUNG.toUpperCase(), `${KENNUNG.slice(0, 4)}-${KENNUNG.slice(4).replace("-", "")}`];
const kanaele = vi.hoisted(() => [] as string[]);
vi.mock("@/server/sse", () => ({ createMatchStream: (_r: Request, kanal: string) => (kanaele.push(kanal), new Response("ok")) }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => null }));
vi.mock("@/server/turnier-only", () => ({ spielGesperrt: async () => false, bereichGesperrt: async () => false, gesperrteAntwort: () => new Response("gesperrt") }));
vi.mock("@/server/turnier-sicht", () => ({ turnierspielSichtbar: async () => false }));
vi.mock("@/server/lobby", () => ({ getLobby: async () => ({ match: { id: KENNUNG } }), canViewLobby: () => true }));
vi.mock("@/server/results", () => ({ getMatchPage: async () => ({ match: { id: KENNUNG, kind: "public" } }), canViewMatch: () => true }));

const lobby = await import("@/app/api/lobby/[id]/events/route");
const spiel = await import("@/app/api/spiele/[id]/events/route");

describe("Live-Kanal je Spiel", () => {
  it.each([
    ["Lobby", lobby.GET],
    ["Spielseite", spiel.GET],
  ])("%s: abweichende Schreibweise ergibt denselben Kanal", async (_name, GET) => {
    kanaele.length = 0;
    for (const id of SCHREIBWEISEN) await GET(new Request(`http://localhost/x/${id}`), { params: Promise.resolve({ id }) } as never);
    expect(kanaele).toEqual([KENNUNG, KENNUNG, KENNUNG]);
  });
});
