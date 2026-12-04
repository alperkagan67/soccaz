import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Backlog 431: Ohne Stream erklärt die zugeklappte Karte den Zustand; mit Stream steht der Satz nicht da.
vi.mock("@/server/stream-actions", () => ({ setStreamAction: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/" }));

const zeige = async (current: string | null) => {
  const { StreamForm } = await import("@/app/spiele/[id]/StreamForm");
  return renderToStaticMarkup(createElement(StreamForm, { matchId: "m", current }));
};

describe("Live-Stream-Karte", () => {
  it("ohne Stream: Erklärung sichtbar in der Zusammenfassung (auch zugeklappt)", async () => {
    const m = await zeige(null);
    const kopf = m.slice(m.indexOf("<summary"), m.indexOf("</summary>"));
    expect(kopf).toContain("Live-Stream eintragen");
    expect(kopf).toContain("Noch kein Live-Stream.");
  }, 60_000);
  it("mit Stream: kein Leerhinweis", async () => {
    expect(await zeige("https://twitch.tv/mein_kanal")).not.toContain("Noch kein Live-Stream");
  }, 60_000);
});
