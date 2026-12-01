import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Backlog 154: Rückmeldung nach der Antwort der Halle. Nur ein Erfolg wird gemeldet; der Bereich role="status" steht von Anfang an im Dokument.
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/halle" }));
const { AntwortRahmen, beiErfolg, naechsteMeldung } = await import("@/app/halle/Antwort");
const lies = (f: string) => readFileSync(f, "utf8");

describe("beiErfolg", () => {
  it("meldet nur bei ok und gibt das Ergebnis unverändert weiter", async () => {
    const melde = vi.fn();
    for (const r of [undefined, { error: "Diese Anfrage ist schon beantwortet." }, { fieldErrors: { reason: "x" } }]) {
      expect(await beiErfolg(r, melde, "Danke")).toBe(r);
    }
    expect(melde).not.toHaveBeenCalled();
    const ok = { ok: true };
    expect(await beiErfolg(Promise.resolve(ok), melde, "Danke")).toBe(ok);
    expect(melde).toHaveBeenCalledExactlyOnceWith("Danke");
  });
});

describe("AntwortRahmen", () => {
  it("leerer Status-Bereich vor den Karten, kein Text ohne Meldung", () => {
    const m = renderToStaticMarkup(createElement(AntwortRahmen, null, createElement("p", null, "Karten")));
    expect(m).toBe('<div role="status" data-testid="halle-antwort"></div><p>Karten</p>');
  });
});

describe("zweimal derselbe Wortlaut", () => {
  it("bekommt eine neue Nummer, und die Nummer ist der key der Meldung (neuer Knoten, wird erneut angesagt)", () => {
    const eins = naechsteMeldung({ text: "", nr: 0 }, "Die Halle ist als belegt gemeldet.");
    const zwei = naechsteMeldung(eins, "Die Halle ist als belegt gemeldet.");
    expect(zwei.text).toBe(eins.text);
    expect(zwei.nr).toBe(eins.nr + 1);
    const f = lies("src/app/halle/Antwort.tsx");
    expect(f).toContain("<p key={nr} ");
    expect(f).toContain("setStand((alt) => naechsteMeldung(alt, neu))");
  });
});

describe("Verdrahtung", () => {
  it("jede Antwort der Halle auf /halle meldet ihren Erfolg", () => {
    const seite = lies("src/app/halle/page.tsx");
    expect(seite.match(/erfolg=/g)).toHaveLength(4);
    expect(seite).not.toMatch(/<ActionButton|<ConfirmDialog/);
    expect(seite).toContain("<AntwortRahmen>");
  });
  it("das Ablehnen-Formular behält vor der Hydration die Server-Aktion selbst (Absenden ohne JavaScript)", () => {
    const f = lies("src/app/halle/HallDeclineForm.tsx");
    expect(f).toContain("useSyncExternalStore(niemals, () => true, () => false)");
    expect(f).toContain("action={bereit && erfolg ? mitMeldung : action}");
  });
});
