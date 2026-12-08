import { beforeEach, describe, expect, it, vi } from "vitest";

// Turnier: wie bei Spielen. Wirft die Abfrage oder lehnt die Verbuchung einen Erfolg ab, ist der Zahlstand ungeklärt und wird gemeldet, nie still übersprungen oder als verbucht geführt.
const zustand = vi.hoisted(() => ({ ergebnisse: [] as unknown[][], retrieve: vi.fn(), cancel: vi.fn(), melden: vi.fn() }));

vi.mock("@/db", () => {
  const kette = () => ({ from: () => ({ where: async () => zustand.ergebnisse.shift() ?? [] }) });
  return { db: { select: kette, transaction: async () => undefined } }; // die Verbuchung ändert hier nichts: wie eine abgelehnte
});
vi.mock("@/server/payments/provider", async (original) => ({ ...(await original<object>()), getPaymentProvider: async () => ({ retrievePaymentIntent: zustand.retrieve, cancelPaymentIntent: zustand.cancel }) }));
vi.mock("@/server/payments/charge", async (original) => ({ ...(await original<object>()), bookChargeFee: async () => "booked" }));
vi.mock("@/server/payments/state-unknown", () => ({ meldeZahlstandUnbekannt: zustand.melden }));

import { reconcileTournamentIntents } from "@/server/payments/tournament-charge";

const zeile = { id: "c1", tournamentId: "t1", userId: "u1", attempt: 1, amountCents: 800, currentPi: "pi_1" };
const gefunden = (status: string) => ({ id: "pi_1", status, amountCents: 800, currency: "eur", customerId: "cus_1", failureCode: null });

beforeEach(() => {
  zustand.ergebnisse = [[]]; // Historie leer
  zustand.retrieve.mockReset();
  zustand.cancel.mockReset();
  zustand.melden.mockReset();
});

describe("Turnier-Abgleich: ungeklärter Zahlstand", () => {
  it("die Abfrage wirft: 'unknown' und gemeldet", async () => {
    const fehler = new TypeError("x");
    zustand.retrieve.mockRejectedValue(fehler);
    expect(await reconcileTournamentIntents(zeile)).toBe("unknown");
    expect(zustand.melden).toHaveBeenCalledWith({ entity: "tournament", id: "t1" }, "c1", fehler);
    expect(zustand.cancel).not.toHaveBeenCalled();
  });
  it("Erfolg, den die Verbuchung ablehnt: 'abweichung' und gemeldet, nie 'booked'", async () => {
    zustand.retrieve.mockResolvedValue(gefunden("succeeded"));
    zustand.ergebnisse = [[], [{ status: "failed" }]];
    expect(await reconcileTournamentIntents(zeile)).toBe("abweichung");
    expect(zustand.melden).toHaveBeenCalledTimes(1);
    expect((zustand.melden.mock.calls[0][2] as Error).name).toBe("VerbuchungAbgelehnt");
  });
  it("Gegenprobe: verbuchter Erfolg ist 'booked', ohne Meldung", async () => {
    zustand.retrieve.mockResolvedValue(gefunden("succeeded"));
    zustand.ergebnisse = [[], [{ status: "succeeded" }]];
    expect(await reconcileTournamentIntents(zeile)).toBe("booked");
    expect(zustand.melden).not.toHaveBeenCalled();
  });
  it("'processing' bleibt 'skip' ohne Meldung", async () => {
    zustand.retrieve.mockResolvedValue(gefunden("processing"));
    expect(await reconcileTournamentIntents(zeile)).toBe("skip");
    expect(zustand.melden).not.toHaveBeenCalled();
  });
  it("Abgleich ohne Abbrechen (Admin-Knopf): offen bleibt offen", async () => {
    zustand.retrieve.mockResolvedValue(gefunden("failed"));
    expect(await reconcileTournamentIntents(zeile, { abbrechen: false })).toBe("open");
    expect(zustand.cancel).not.toHaveBeenCalled();
  });
});
