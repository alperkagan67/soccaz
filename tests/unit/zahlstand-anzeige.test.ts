import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { abgleichMeldung, istGeklaert } from "@/lib/zahlstand";

vi.mock("@/server/admin-finance-actions", () => ({ recheckZahlstandAction: async () => ({ ok: true }) }));

import { ZahlstandListe, ZahlstandSpielHinweis } from "@/app/admin/finanzen/ZahlstandListe";

const jetzt = new Date("2026-12-10T18:00:00Z");
const eintrag = (n: string, startsAt: Date, ergebnis?: "go" | "open" | "unknown") => ({ entity: "match" as "match" | "tournament", id: `00000000-0000-4000-8000-00000000000${n}`, titel: `Heim ${n} gegen Gast ${n}`, startsAt, fensterEnde: new Date("2026-12-11T10:00:00Z"), seit: jetzt, abgleich: ergebnis ? { ergebnis, at: jetzt } : null });
const vor = new Date("2026-12-11T18:00:00Z");
const nach = new Date("2026-12-10T15:00:00Z");
const sichtbarerText = (html: string) => html.replace(/<[^>]+>/g, " ");

describe("Meldung nach dem Abfragen", () => {
  it("jedes Ergebnis hat eine Meldung, auch wenn der Eintrag verschwindet", () => {
    expect(abgleichMeldung("booked", false)).toBe("Bezahlt: Die Zahlung ist verbucht.");
    for (const e of ["go", "open"] as const) {
      expect(abgleichMeldung(e, false)).toBe("Nicht bezahlt: Das System ist wieder zuständig.");
      expect(abgleichMeldung(e, true)).toBe("Nicht bezahlt: Bitte entscheide unten.");
    }
    expect(abgleichMeldung("unknown", true)).toContain("Weiter unbekannt");
    expect(abgleichMeldung("skip", true)).toContain("Weiter unbekannt");
    expect(abgleichMeldung("abweichung", true)).toContain("nicht verbuchen");
    expect(abgleichMeldung("<script>", true)).toBeNull();
  });
  it("geklärt ist nur: ab Anstoß und nicht bezahlt", () => {
    expect(istGeklaert(nach, jetzt, "open")).toBe(true);
    expect(istGeklaert(nach, jetzt, "unknown")).toBe(false);
    expect(istGeklaert(vor, jetzt, "go")).toBe(false);
  });
});

describe("Admin-Liste", () => {
  const html = renderToStaticMarkup(createElement(ZahlstandListe, { eintraege: [eintrag("1", vor), eintrag("2", nach, "open")], jetzt }));
  const [ungeklaert, geklaert] = html.split("Stand geklärt – Entscheidung nötig");

  it("geklärte stehen unter eigener Überschrift, mit Link zum Spiel und was zu tun ist", () => {
    expect(ungeklaert).toContain("Heim 1 gegen Gast 1");
    expect(ungeklaert).not.toContain("Heim 2 gegen Gast 2");
    expect(geklaert).toContain("Heim 2 gegen Gast 2");
    expect(geklaert).toContain(`/admin/finanzen/spiel/${eintrag("2", nach).id}`);
    expect(geklaert).toContain("absagen und Gezahltes erstatten");
  });
  it("Teamnamen statt IDs, 'Nachzahlfrist bis', Satz am Knopf, Knopf nicht über die volle Breite", () => {
    expect(sichtbarerText(html)).not.toContain("00000000-");
    expect(html).toContain("Nachzahlfrist bis");
    expect(html).not.toContain("Fensterende");
    expect(html.match(/Fragt nur beim Zahlungsdienst nach und bricht nichts ab\./g)).toHaveLength(2);
    expect(html).toContain("sm:max-w-xs");
    expect(html).toContain("min-h-11");
  });
  it("Turnier-Einträge verlinken zur Turnierseite und sprechen vom Turnier", () => {
    const t = renderToStaticMarkup(createElement(ZahlstandListe, { eintraege: [{ ...eintrag("3", nach, "open"), entity: "tournament", titel: "Winter-Cup" }], jetzt }));
    expect(t).toContain("/admin/finanzen/turnier/00000000-0000-4000-8000-000000000003");
    expect(t).toContain("Turnier Winter-Cup");
    expect(t).toContain("das Turnier stehen lassen");
    expect(t).not.toContain("/admin/finanzen/spiel/");
    expect(t).not.toContain("das Spiel");
  });
  it("Turnier-Finanzseite: Hinweis spricht vom Turnier, nie vom Spiel", () => {
    const t = renderToStaticMarkup(createElement(ZahlstandSpielHinweis, { eintrag: { ...eintrag("3", nach, "go"), entity: "tournament" }, jetzt }));
    expect(t).toContain("das Turnier stehen lassen");
    expect(t).not.toContain("das Spiel");
  });
  it("Eintrag ohne Anstoßzeit (startsAt null): ungeklärt, ohne Datum am Namen, mit Hinweis wie vor dem Start", () => {
    const t = renderToStaticMarkup(createElement(ZahlstandListe, { eintraege: [{ ...eintrag("4", nach, "open"), entity: "tournament", titel: "Ohne-Zeit-Cup", startsAt: null, fensterEnde: null }], jetzt }));
    expect(t).toContain("Turnier Ohne-Zeit-Cup</a>");
    expect(t).not.toContain("Stand geklärt");
    expect(t).toContain("fragt weiter automatisch nach");
    expect(t).not.toContain("Nachzahlfrist bis");
  });
  it("Spielseite: Hinweis ungeklärt bzw. geklärt, sonst nichts", () => {
    const hinweis = (e: ReturnType<typeof eintrag> | undefined) => renderToStaticMarkup(createElement(ZahlstandSpielHinweis, { eintrag: e, jetzt }));
    expect(hinweis(eintrag("1", vor))).toContain("Zahlstand ungeklärt");
    expect(hinweis(eintrag("2", nach, "go"))).toContain("Zahlstand geklärt: nicht bezahlt");
    expect(hinweis(undefined)).toBe("");
  });
});
