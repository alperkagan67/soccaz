import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Backlog 397: Spielfotos eines privaten Turnierspiels brauchen den Einladungslink-Prüfwert (?t=) an der Bild-Adresse, sonst sieht ihn nur die Mitgliedschaft; ohne Prüfwert bleibt die Adresse unverändert.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ImageUpload", () => ({ ImageUpload: () => null }));
import { MatchPhotos, fotoUrl } from "@/app/spiele/[id]/MatchPhotos";

const id = "11111111-1111-4111-8111-111111111111";
const html = (token?: string | null) => renderToStaticMarkup(createElement(MatchPhotos, { matchId: "m", photos: [{ id, mine: false }], canUpload: false, canModerate: false, token }));

describe("Spielfotos: Einladungslink-Prüfwert an der Bild-Adresse", () => {
  it("ohne Prüfwert: /api/media/<id> wie bisher", () => {
    expect(fotoUrl(id)).toBe(`/api/media/${id}`);
    const h = html();
    expect(h).toContain(`href="/api/media/${id}"`);
    expect(h).not.toContain("?t=");
  });
  it("mit Prüfwert: ?t=<kodiert> an Link UND Bild", () => {
    const h = html("ab/c+d");
    expect(fotoUrl(id, "ab/c+d")).toBe(`/api/media/${id}?t=ab%2Fc%2Bd`);
    expect(h).toContain(`href="/api/media/${id}?t=ab%2Fc%2Bd"`);
    expect(h).toMatch(/src="[^"]*api%2Fmedia%2F[^"]*%3Ft%3Dab%252Fc%252Bd"|src="\/api\/media\/[^"]*\?t=ab%2Fc%2Bd"/);
  });
});
