import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Backlog 712: Der Seitentitel (Tab) von /suche folgt der Sprache; Deutsch bleibt "Offene Spiele" (Zeichen für Zeichen).
const stand = vi.hoisted(() => ({ locale: "de" as "de" | "en" }));
vi.mock("@/server/locale", () => ({ getLocale: async () => stand.locale }));

vi.mock("@/server/requests", () => ({}));
vi.mock("@/server/session", () => ({}));
vi.mock("@/server/suche-assistent", () => ({}));
vi.mock("@/server/look-schalter", () => ({}));
vi.mock("@/components/LiveIndicator", () => ({ LiveIndicator: () => null }));
vi.mock("@/components/BoardSection", () => ({ BoardSection: () => null }));
vi.mock("@/components/MyGames", () => ({ MyGames: () => null }));
vi.mock("@/components/Challenges", () => ({ Challenges: () => null }));
vi.mock("@/components/look/ListenLook", () => ({ ListenKopf: () => null }));
vi.mock("@/components/ui/DateField", () => ({ DateField: () => null }));

const titel = async () => {
  const mod = (await import("@/app/suche/page")) as { generateMetadata?: () => Promise<{ title?: unknown }> };
  expect(mod.generateMetadata, "generateMetadata fehlt").toBeTypeOf("function");
  return (await mod.generateMetadata!()).title;
};

describe("/suche: Seitentitel", () => {
  beforeEach(() => {
    stand.locale = "de";
  });
  it("Deutsch: 'Offene Spiele' wie bisher", async () => {
    expect(await titel()).toBe("Offene Spiele");
  });
  it("Englisch: 'Open games'", async () => {
    stand.locale = "en";
    expect(await titel()).toBe("Open games");
  });
  it("Quelltext: kein fester Titel mehr, Titel über den Schlüssel nav.requests", () => {
    const q = readFileSync("src/app/suche/page.tsx", "utf8");
    expect(q).not.toContain('export const metadata');
    expect(q).toContain('translate(await getLocale(), "nav.requests")');
  });
});
