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
    expect(melde.mock.calls.every(([t]) => t === "")).toBe(true); // nie ein Text, nur das Leeren
    melde.mockClear();
    const ok = { ok: true };
    expect(await beiErfolg(Promise.resolve(ok), melde, "Danke")).toBe(ok);
    expect(melde.mock.calls.map(([t]) => t)).toEqual(["", "Danke"]);
  });
  it("leert eine frühere Erfolgsmeldung beim nächsten Klick, auch wenn dieser mit einem Fehler endet (H1)", async () => {
    let angezeigt = "";
    const melde = (t: string) => { angezeigt = t; };
    await beiErfolg({ ok: true }, melde, "Danke, die Halle ist als frei gemeldet.");
    expect(angezeigt).toBe("Danke, die Halle ist als frei gemeldet.");
    await beiErfolg({ error: "Diese Anfrage ist schon beantwortet." }, melde, "Danke, die Halle ist als frei gemeldet.");
    expect(angezeigt).toBe(""); // die Meldung widerspricht dem Fehler an der Karte nicht mehr
  });
});

describe("beiErfolg: überlappende Klicks auf zwei Karten", () => {
  it("die spätere Antwort der ersten Karte (ok) überdeckt den Fehler der zweiten nicht", async () => {
    let angezeigt = "";
    const melde = (t: string) => { angezeigt = t; };
    let erste!: (r: { ok: true }) => void;
    const ersteAntwort = new Promise<{ ok: true }>((res) => { erste = res; });
    const p1 = beiErfolg(ersteAntwort, melde, "Danke, die Halle ist als frei gemeldet."); // Klick 1, Antwort kommt später
    const p2 = beiErfolg({ error: "Diese Anfrage ist schon beantwortet." }, melde, "Danke, die Halle ist als frei gemeldet."); // Klick 2, Fehler zuerst
    await p2;
    erste({ ok: true });
    await p1;
    expect(angezeigt).toBe(""); // die veraltete Erfolgsmeldung wird verworfen
  });
  it("ohne Überlappung meldet der Erfolg wie bisher", async () => {
    let angezeigt = "";
    await beiErfolg({ ok: true }, (t) => { angezeigt = t; }, "Danke");
    expect(angezeigt).toBe("Danke");
  });
});

describe("AntwortRahmen", () => {
  it("leerer Status-Bereich vor den Karten, kein Text ohne Meldung", () => {
    const m = renderToStaticMarkup(createElement(AntwortRahmen, null, createElement("p", null, "Karten")));
    expect(m).toBe('<div role="status" data-testid="halle-antwort" tabindex="-1" class="scroll-mt-20 outline-none focus-visible:ring-2 focus-visible:ring-accent-fg"></div><p>Karten</p>');
  });
});

describe("zweimal derselbe Wortlaut", () => {
  it("bekommt eine neue Nummer, und die Nummer ist der key der Meldung (neuer Knoten, wird erneut angesagt)", () => {
    const eins = naechsteMeldung({ text: "", nr: 0 }, "Die Halle ist als belegt gemeldet.");
    const zwei = naechsteMeldung(eins, "Die Halle ist als belegt gemeldet.");
    expect(zwei.text).toBe(eins.text);
    expect(zwei.nr).toBe(eins.nr + 1);
    const f = lies("src/app/halle/Antwort.tsx");
    expect(f).toContain("<p key={nr} className=");
    expect(f).toContain("setStand((alt) => naechsteMeldung(alt, neu, a))");
  });
});

describe("Verdrahtung", () => {
  it("jede Antwort der Halle auf /halle meldet ihren Erfolg", () => {
    const seite = lies("src/app/halle/page.tsx");
    const huelle = lies("src/app/halle/AnfrageAntwort.tsx");
    expect(seite.match(/erfolg=/g)).toHaveLength(2); // Turnier: Zusage und Ablehnung
    expect(huelle.match(/erfolg=/g)).toHaveLength(2); // Spiel: frei und belegt
    expect(seite).toContain("<AnfrageAntwort");
    expect(seite + huelle).not.toMatch(/<ActionButton|<ConfirmDialog/);
    expect(seite).toContain("<AntwortRahmen>");
  });
  it("das Ablehnen-Formular behält vor der Hydration die Server-Aktion selbst (Absenden ohne JavaScript)", () => {
    const f = lies("src/app/halle/HallDeclineForm.tsx");
    expect(f).toContain("useSyncExternalStore(niemals, () => true, () => false)");
    expect(f).toContain("action={bereit && erfolg ? mitMeldung : action}");
  });
});
