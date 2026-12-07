import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HALL_TEXTS, erledigteAnfrage } from "@/lib/hall-answer-errors";
import { MESSAGES } from "@/lib/i18n";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/halle" }));
const { ErledigtHinweis, beiErledigt } = await import("@/app/halle/Antwort");

// Backlog 680 (Erstnutzer 577/581): (a) keine Bitte um Neuladen nach weicher Aktualisierung, (b) nächster Schritt bei erledigter Anfrage, Knöpfe weg, (c) Titel siehe e2e.
describe("Texte (a, b)", () => {
  it("veraltet: keine Bitte, die Seite neu zu laden; sagt, dass die Liste aktualisiert ist", () => {
    expect(HALL_TEXTS.stale).not.toMatch(/lade die Seite neu/i);
    expect(HALL_TEXTS.stale).toContain("Die Liste ist jetzt aktualisiert");
  });
  it("schon beantwortet und nicht mehr offen: 'Du musst nichts weiter tun.'", () => {
    expect(HALL_TEXTS.alreadyAnswered).toBe("Diese Anfrage ist schon beantwortet. Du musst nichts weiter tun.");
    expect(HALL_TEXTS.notOpen).toBe("Diese Anfrage ist nicht mehr offen. Du musst nichts weiter tun.");
  });
  it("erledigteAnfrage erkennt genau die drei Fälle, sonst null", () => {
    expect(erledigteAnfrage(HALL_TEXTS.alreadyAnswered)).toBe("closed");
    expect(erledigteAnfrage(HALL_TEXTS.notOpen)).toBe("closed");
    expect(erledigteAnfrage(HALL_TEXTS.noAccess)).toBe("no-access");
    for (const x of [HALL_TEXTS.stale, HALL_TEXTS.late, HALL_TEXTS.technical, "", undefined]) expect(erledigteAnfrage(x)).toBeNull();
  });
});

const labels = { aktualisieren: "Liste aktualisieren", aktualisiert: "Die Liste ist aktualisiert.", irrtumVor: "Wenn das ein Irrtum ist,", irrtumLink: "schreib uns." };
describe("ErledigtHinweis (b)", () => {
  it("erledigt: Meldung als Hinweis (role=alert) und Knopf 'Liste aktualisieren'", () => {
    const m = renderToStaticMarkup(createElement(ErledigtHinweis, { art: "closed" as const, text: HALL_TEXTS.alreadyAnswered, labels, onAktualisieren: () => {} }));
    expect(m).toContain('role="alert"');
    expect(m).toContain(HALL_TEXTS.alreadyAnswered);
    expect(m).toContain("Liste aktualisieren");
    expect(m).not.toContain("/kontakt");
  });
  it("Zugang weg: Meldung, Satz und Link auf /kontakt (Tippfläche mindestens 44 px), kein Aktualisieren-Knopf", () => {
    const m = renderToStaticMarkup(createElement(ErledigtHinweis, { art: "no-access" as const, text: HALL_TEXTS.noAccess, labels, onAktualisieren: () => {} }));
    expect(m).toContain(HALL_TEXTS.noAccess);
    expect(m).toContain("Wenn das ein Irrtum ist,");
    expect(m).toMatch(/<a [^>]*class="[^"]*min-h-11[^"]*"[^>]*href="\/kontakt"[^>]*>schreib uns\.<\/a>/);
    expect(m).not.toContain("Liste aktualisieren");
  });
});

describe("beiErledigt", () => {
  it("meldet den Fall der Anfrage und gibt das Ergebnis unverändert weiter", async () => {
    const setze = vi.fn();
    const r = { error: HALL_TEXTS.notOpen };
    expect(await beiErledigt(Promise.resolve(r), setze)).toBe(r);
    expect(setze).toHaveBeenCalledExactlyOnceWith({ art: "closed", text: HALL_TEXTS.notOpen });
    setze.mockClear();
    await beiErledigt({ error: HALL_TEXTS.stale }, setze);
    await beiErledigt({ ok: true }, setze);
    expect(setze).not.toHaveBeenCalled();
  });
});

describe("i18n (Deutsch und Englisch)", () => {
  it("neue Schlüssel sind in beiden Sprachen vorhanden", () => {
    for (const key of ["halle.liste.aktualisieren", "halle.liste.aktualisiert", "halle.zugang.irrtumVor", "halle.zugang.irrtumLink"] as const) {
      expect(MESSAGES.de[key].length).toBeGreaterThan(0);
      expect(MESSAGES.en[key].length).toBeGreaterThan(0);
    }
    expect(MESSAGES.de["halle.zugang.irrtumVor"]).toBe("Wenn das ein Irrtum ist,");
    expect(MESSAGES.de["halle.zugang.irrtumLink"]).toBe("schreib uns.");
  });
});
