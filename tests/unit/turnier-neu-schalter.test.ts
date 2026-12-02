import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

// Schalter turnier_assistent_enabled: AUS = bisheriges Formular (TournamentForm), AN = Assistent (TurnierAssistent). Die Seite wird als Funktion aufgerufen, geprüft wird der gelieferte Elementbaum.
const zustand = vi.hoisted(() => ({ an: false, user: { id: "u1", isOrganizer: true, role: "user", city: "Bottrop" } as Record<string, unknown> }));

vi.mock("@/server/session", () => ({ requireUser: async () => zustand.user }));
vi.mock("@/server/turnier-assistent", () => ({ assistentAn: async () => zustand.an, hallenFuerAssistent: async () => ({ hallen: [], ausgeblendet: [] }) }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/server/pricing", () => ({ priceFor: async () => ({ priceCents: 8000 }) }));
vi.mock("@/server/tournaments", () => ({ commissionPercent: async () => 10 }));
vi.mock("@/server/settings", () => ({ getSetting: async () => "", cardPaymentsEnabled: async () => false }));
vi.mock("@/server/zahlungen-aus", () => ({ zahlungenAus: async () => false }));
vi.mock("@/server/tournament-venue", () => ({ listPartnerVenueOptions: async () => [] }));
vi.mock("@/app/app/turniere/neu/TurnierAssistent", () => ({ TurnierAssistent: function TurnierAssistent() { return null; } }));
vi.mock("@/app/app/turniere/neu/TournamentForm", () => ({ TournamentForm: function TournamentForm() { return null; } }));

import NewTournamentPage from "@/app/app/turniere/neu/page";

/** Alle Komponentennamen im Elementbaum (Funktionskomponenten). */
function namen(knoten: ReactNode, aus: string[] = []): string[] {
  if (!knoten || typeof knoten !== "object") return aus;
  if (Array.isArray(knoten)) {
    knoten.forEach((k) => namen(k, aus));
    return aus;
  }
  const el = knoten as { type?: unknown; props?: { children?: ReactNode } };
  if (typeof el.type === "function") aus.push((el.type as { name: string }).name);
  namen(el.props?.children, aus);
  return aus;
}

describe("Seite „Turnier anlegen“ und der Schalter turnier_assistent_enabled", () => {
  beforeEach(() => {
    zustand.an = false;
    zustand.user = { id: "u1", isOrganizer: true, role: "user", city: "Bottrop" };
  });
  it("AUS (Standard): das bisherige Formular, kein Assistent", async () => {
    const gefunden = namen(await NewTournamentPage());
    expect(gefunden).toContain("TournamentForm");
    expect(gefunden).not.toContain("TurnierAssistent");
  });
  it("AN: der Assistent, nicht das bisherige Formular", async () => {
    zustand.an = true;
    const gefunden = namen(await NewTournamentPage());
    expect(gefunden).toContain("TurnierAssistent");
    expect(gefunden).not.toContain("TournamentForm");
  });
  it("AN, aber kein freigeschalteter Veranstalter: weder Assistent noch Formular (nur der Hinweis)", async () => {
    zustand.an = true;
    zustand.user = { id: "u2", isOrganizer: false, role: "user", city: null };
    const gefunden = namen(await NewTournamentPage());
    expect(gefunden).not.toContain("TurnierAssistent");
    expect(gefunden).not.toContain("TournamentForm");
  });
});
