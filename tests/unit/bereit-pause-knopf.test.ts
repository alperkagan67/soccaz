import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MyActions } from "@/app/lobby/[id]/LobbyClient";
import { LOBBY_PAUSE_KURZ } from "@/lib/lobby-pause";

// Backlog 361/363: Während der Pause weist der Server „Bereit“ ab; die Seite gibt als `sperre` den Kurzsatz, der Knopf ist gesperrt und nennt ihn.
vi.mock("@/server/actions", () => ({}));
vi.mock("@/app/lobby/[id]/AuthorizeButton", () => ({ AuthorizeButton: () => null }));
vi.mock("@/app/lobby/[id]/CardForm", () => ({ CardForm: () => null }));
const KARTE = "Erst Karte hinterlegen, siehe oben.";
const RUECKNAHME = "Wenn du zurücknimmst, kannst du erst wieder bereit werden, wenn die Bezahlung wieder läuft.";
const ohneKarte = { ready: false, mandateText: "Mandat", fake: true, priceCents: 2000, estimateCents: null, estimateFixed: false, stored: null };
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const html = (o: { ready?: boolean; sperre?: string | null; pausiert?: boolean; card?: unknown; karteNoetig?: boolean }) => renderToStaticMarkup(createElement(MyActions, { matchId: "m", mode: "participant", hasTeam: true, ready: o.ready ?? false, sperre: o.sperre, pausiert: o.pausiert, card: o.card as never, karteNoetig: o.karteNoetig, main: "bereit" }));
const knopf = (h: string, text: string) => h.match(new RegExp(`<button[^>]*>${text}</button>`))?.[0] ?? "";

describe("Bereit-Knopf bei pausierter Bezahlung", () => {
  it("gesperrt, darunter der Kurzsatz", () => {
    const h = html({ sperre: LOBBY_PAUSE_KURZ });
    expect(knopf(h, "Ich bin bereit")).toContain('disabled=""');
    expect(h).toContain(LOBBY_PAUSE_KURZ);
  });
  it("ohne Pause: kein Kurzsatz", () => {
    expect(html({})).not.toContain(LOBBY_PAUSE_KURZ);
  });
  it("„Nicht mehr bereit“ bleibt ohne Kurzsatz", () => {
    const h = html({ ready: true, sperre: LOBBY_PAUSE_KURZ });
    expect(knopf(h, "Nicht mehr bereit")).not.toBe("");
    expect(h).not.toContain(LOBBY_PAUSE_KURZ);
  });
});

describe("Bereit-Knopf: fehlende Karte, gesperrte Optik, Rücknahme in der Pause", () => {
  it("Karte fehlt: gesperrt, nicht gefüllt, Kurzgrund mit dem Knopf verbunden", () => {
    const h = html({ card: ohneKarte });
    const b = knopf(h, "Ich bin bereit[^<]*");
    expect(b).toContain('disabled=""');
    expect(b).not.toContain("btn-primary");
    expect(b).toContain('aria-describedby="bereit-grund"');
    expect(h.split(KARTE)).toHaveLength(2);
  });
  it("Server verlangt keine Karte (Preis 0): frei, ohne Grund", () => {
    const h = html({ card: ohneKarte, karteNoetig: false });
    expect(knopf(h, "Ich bin bereit[^<]*")).not.toContain("disabled=");
    expect(h).not.toContain(KARTE);
  });
  it("gesperrt sieht gesperrt aus: ohne Füllung, gedämpft, gestrichelt, Sperr-Cursor", () => {
    const b = knopf(html({ sperre: LOBBY_PAUSE_KURZ }), "Ich bin bereit");
    for (const klasse of ["disabled:!bg-transparent", "disabled:!text-muted", "disabled:!border-dashed", "disabled:!cursor-not-allowed"]) expect(b).toContain(klasse);
  });
  it("Rücknahme-Hinweis nur, wenn bereit UND Pause", () => {
    const h = html({ ready: true, pausiert: true });
    expect(h).toContain(RUECKNAHME);
    expect(knopf(h, "Nicht mehr bereit")).toContain('aria-describedby="ruecknahme-hinweis"');
    expect(html({ ready: true })).not.toContain(RUECKNAHME);
    expect(html({ pausiert: true, sperre: LOBBY_PAUSE_KURZ })).not.toContain(RUECKNAHME);
  });
});
