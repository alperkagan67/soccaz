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

// Review 680: die Karte im Zustand „erledigt“ (Mutationen „erledigt && false“ und „onErledigt entfernt“ müssen auffallen).
const { AnfrageAntwort } = await import("@/app/halle/AnfrageAntwort");
const karte = (text: string, art: "closed" | "no-access" | null) =>
  renderToStaticMarkup(
    createElement(AnfrageAntwort, { frei: async () => ({ ok: true }), ablehnen: async () => ({ ok: true }), uid: "m-v", labels, ...(art ? { startErledigt: { art, text } } : {}) }),
  );

describe("AnfrageAntwort", () => {
  it("offene Anfrage: beide Antwortwege sind da, kein Hinweis", () => {
    const m = karte("", null);
    expect(m).toContain("Halle ist frei");
    expect(m).toContain("Halle ist belegt (Grund angeben)");
    expect(m).not.toContain('data-testid="inquiry-erledigt"');
  });
  it.each([
    ["schon beantwortet", HALL_TEXTS.alreadyAnswered, "closed" as const, true],
    ["nicht mehr offen", HALL_TEXTS.notOpen, "closed" as const, true],
    ["Zugang weg", HALL_TEXTS.noAccess, "no-access" as const, false],
  ])("%s: keine Antwortknöpfe, Hinweis mit Text; Knopf 'Liste aktualisieren' nur wo es die Seite noch gibt", (_n, text, art, aktualisieren) => {
    const m = karte(text, art);
    expect(m).not.toContain("Halle ist frei");
    expect(m).not.toContain("Halle ist belegt");
    expect(m).not.toContain("Ablehnung senden");
    expect(m).toContain(text);
    expect(m.includes("Liste aktualisieren")).toBe(aktualisieren);
    expect(m.includes('href="/kontakt"')).toBe(!aktualisieren);
  });
  it("Verdrahtung: beide Antwortwege melden 'erledigt' an die Karte (frei über beiErledigt, ablehnen über onErledigt)", async () => {
    const { readFileSync } = await import("node:fs");
    const q = readFileSync("src/app/halle/AnfrageAntwort.tsx", "utf8");
    expect(q).toContain("beiErledigt(frei(), setErledigt)");
    expect(q).toContain("onErledigt={setErledigt}");
    expect(q).toContain("if (erledigt) {");
    const form = readFileSync("src/app/halle/HallDeclineForm.tsx", "utf8");
    expect(form).toContain("beiErledigt(action(prev, data), onErledigt)");
  });
});

// F1 (Erstnutzer 680): der Fokus liegt nach einer Antwort nie auf BODY, die Meldung ist in Sicht.
describe("Fokus (F1)", () => {
  it("fokussiere: Fokus ohne Sprung, danach 'nearest' in den sichtbaren Bereich; null ist harmlos", async () => {
    const { fokussiere } = await import("@/app/halle/Antwort");
    const el = { focus: vi.fn(), scrollIntoView: vi.fn() };
    fokussiere(el as unknown as HTMLElement);
    expect(el.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(() => fokussiere(null)).not.toThrow();
  });
  it("Verdrahtung: Statuszeile und Karten-Meldung sind fokussierbar (tabIndex -1) und werden bei Meldung/Einblenden fokussiert", async () => {
    const { readFileSync } = await import("node:fs");
    const q = readFileSync("src/app/halle/Antwort.tsx", "utf8");
    expect(q).toMatch(/data-testid="halle-antwort" ref=\{zeile\} tabIndex=\{-1\}/);
    expect(q).toMatch(/data-testid="inquiry-erledigt" ref=\{box\} tabIndex=\{-1\}/);
    expect(q).toContain("if (text) fokussiere(zeile.current)");
    expect(q).toContain("useEffect(() => fokussiere(box.current), [])");
    const m = renderToStaticMarkup(createElement(ErledigtHinweis, { art: "closed" as const, text: HALL_TEXTS.notOpen, labels, onAktualisieren: () => {} }));
    expect(m).toContain('tabindex="-1"');
  });
});

describe("Fokus nach Zusage (Review 680)", () => {
  it("ZusageDialog übergibt die Statuszeile als focusAfterSuccessAction", async () => {
    const { readFileSync } = await import("node:fs");
    const q = readFileSync("src/app/halle/Antwort.tsx", "utf8");
    expect(q).toContain("focusAfterSuccessAction={statuszeile}");
    expect(q).toContain("const statuszeile = useCallback(() => zeile.current, [])");
    expect(q).toContain("<Statuszeile.Provider value={statuszeile}>");
  });
});

describe("F2 (unter der Kopfleiste) und F3 (veraltete Seite)", () => {
  it("F2: beide Fokusziele haben scroll-mt-20 (80 px > Kopfleiste 57 px)", async () => {
    const { readFileSync } = await import("node:fs");
    const q = readFileSync("src/app/halle/Antwort.tsx", "utf8");
    expect(q).toMatch(/data-testid="halle-antwort"[^>]*className="scroll-mt-20 /);
    expect(q).toMatch(/className="scroll-mt-20 [^"]*" data-testid="inquiry-erledigt"/);
  });
  it("F3: eine veraltete Seite meldet den Hinweis an die Statuszeile (art hinweis), ein anderer Fehler nicht", async () => {
    const { beiErfolg } = await import("@/app/halle/Antwort");
    const melde = vi.fn();
    await beiErfolg({ error: HALL_TEXTS.stale }, melde, "erfolg");
    expect(melde).toHaveBeenLastCalledWith(HALL_TEXTS.stale, "hinweis");
    melde.mockClear();
    await beiErfolg({ error: HALL_TEXTS.late }, melde, "erfolg");
    expect(melde).toHaveBeenCalledTimes(1); // nur das Leeren am Anfang
    expect(melde).toHaveBeenCalledWith("");
    melde.mockClear();
    await beiErfolg({ ok: true }, melde, "erfolg");
    expect(melde).toHaveBeenLastCalledWith("erfolg");
  });
  it("F3: Hinweis-Meldung wird mit Warnzeichen und Fehlerstil gerendert, Erfolg mit Haken", async () => {
    const { naechsteMeldung } = await import("@/app/halle/Antwort");
    expect(naechsteMeldung({ text: "", nr: 0 }, "x", "hinweis")).toMatchObject({ art: "hinweis", nr: 1 });
    expect(naechsteMeldung({ text: "", nr: 0 }, "x")).toMatchObject({ art: "ok" });
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/app/halle/Antwort.tsx", "utf8")).toContain('art === "hinweis" ? "card error font-semibold"');
  });
});
