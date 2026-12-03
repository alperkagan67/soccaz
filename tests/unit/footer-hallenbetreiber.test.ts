import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Footer "Für Hallenbetreiber": nie ein Weg in die Seite-nicht-gefunden. Mit eigener Halle auf /halle, sonst (auch als Gast) zur Anmeldung der Halle (Erstnutzer-Test 484, Ziel A).
const stand = vi.hoisted(() => ({ user: null as null | { id: string }, halle: false }));
vi.mock("@/server/suche-assistent", () => ({ sucheAssistentAn: async () => false })); // Schalter AUS: kein Datenbankzugriff im Unit-Test
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("@/server/locale", () => ({ getT: async () => ({ locale: "de", t: (k: string) => k }) }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => stand.user }));
vi.mock("@/server/venue-access-rules", () => ({ isVenueManager: async () => stand.halle }));
vi.mock("@/components/LanguageSwitch", () => ({ LanguageSwitch: () => null }));

const { Footer } = await import("@/components/Footer");
const html = async () => renderToStaticMarkup((await Footer()) as ReactElement);
const ziel = (m: string) => /<a [^>]*href="([^"]+)"[^>]*>Für Hallenbetreiber<\/a>/.exec(m)?.[1];

beforeEach(() => Object.assign(stand, { user: null, halle: false }));

describe("Footer: Für Hallenbetreiber", () => {
  it("Gast und Konto ohne Halle: zur Hallen-Anmeldung", async () => {
    expect(ziel(await html())).toBe("/halle/anfragen");
    stand.user = { id: "u1" };
    expect(ziel(await html())).toBe("/halle/anfragen");
  });
  it("Konto mit Hallenzugang: auf die Hallenseite", async () => {
    stand.user = { id: "u2" };
    stand.halle = true;
    expect(ziel(await html())).toBe("/halle");
  });
});
