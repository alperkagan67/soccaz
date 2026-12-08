import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { pruefeTeile } from "@/lib/date-parts";
import { translate } from "@/lib/i18n";
import { BIRTH_DATE_INVALID, BIRTH_DATE_MISSING, EINLADUNGSLINK_FEHLER, GAST_PROFIL_FEHLER, ROLLE_FEHLER } from "@/lib/player-onboarding";
import { onboardingSchema } from "@/lib/validation";

vi.mock("@/server/einladung-absicht-actions", () => ({ einladungslinkEinfuegenAction: async () => ({ error: "x" }) }));
const { buildPlayerSteps } = await import("@/app/willkommen/PlayerOnboarding");
const { wk } = await import("@/lib/i18n-willkommen");

// Backlog 724b: Willkommen folgt der Sprache; Deutsch bleibt wie bisher, gespeicherte Werte bleiben deutsch.
const werte: Record<string, string> = { name: "Kim", city: "Köln", position: "Angriff", birthDate: "1990-03-15", rolle: "captain", einladungTeam: "FC Test", nextBasis: "/app/turniere/neu" };
const p = () => ({ werte, fehler: {}, setze: () => {}, feld: (name: string) => ({ name, value: werte[name] ?? "", onChange: () => {} }), geheZu: () => {} });
const DEUTSCH = /[äöüÄÖÜß]|\b(und|der|die|das|du|dein|deine|Bitte|Pflichtfeld|Stadt|Wer|Nein|Ich|Tag|Monat|Jahr)\b/g;

const html = (locale: "de" | "en", look: boolean) =>
  buildPlayerSteps(look, false, locale)
    .map((s) => `${s.titel} ${s.beschreibung} ${renderToStaticMarkup(s.render(p() as never) as Parameters<typeof renderToStaticMarkup>[0])}`)
    .join(" ");
/** Sichtbarer Text und zugängliche Namen: ohne technische Attribute (value bleibt deutsch) und ohne Städtenamen. */
const sichtbar = (s: string) => s.replace(/ (value|class|id|name|data-[a-z-]+|for|href)="[^"]*"/g, "").replace(/<option[^>]*>[^<]*<\/option>/g, "").replace(/Köln/g, "");

describe.each([false, true])("Willkommen auf Englisch (look=%s)", (look) => {
  it("alle vier Schritte ohne deutsche Wörter", () => {
    const en = sichtbar(html("en", look));
    expect(en.match(DEUTSCH)).toBeNull();
    expect(en).toContain("Who can see your profile?");
  });
  it("Deutsch wie bisher (Standard)", () => {
    const de = html("de", look);
    expect(de).toContain("Wer darf dein Profil sehen?");
    expect(de).toContain("Du trittst FC Test bei.");
    expect(buildPlayerSteps(look).map((s) => s.titel)).toEqual(["Du", "Alter", "Dein Start", "Los geht's"]);
  });
  it("gespeicherte Werte bleiben deutsch", () => {
    expect(html("en", look)).toContain('value="Angriff"');
  });
});

describe("Fehlertexte", () => {
  it("jede Prüfmeldung hat eine englische Fassung", () => {
    const schema = onboardingSchema.safeParse({ name: "", city: "", position: "", birthDate: "", terms: "" });
    const teile = [["", "", ""], ["", "1", "1990"], ["1", "", "1990"], ["1", "1", ""], ["40", "1", "1990"], ["1", "13", "1990"], ["1", "1", "90"], ["1", "1", "1800"], ["31", "2", "1990"], ["1", "1", "2999"]].map(([tag, monat, jahr]) => pruefeTeile({ tag, monat, jahr })!.text);
    const alle = [...schema.error!.issues.map((i) => i.message), ...teile, BIRTH_DATE_MISSING, BIRTH_DATE_INVALID, ROLLE_FEHLER, EINLADUNGSLINK_FEHLER, GAST_PROFIL_FEHLER, translate("de", "team.einladung.ungueltig"), translate("de", "team.einladung.zuViele")];
    for (const text of alle) {
      expect(wk("en", text), text).not.toBe(text);
      expect(wk("de", text)).toBe(text);
    }
  });
  it("pruefe liefert sie in der gewählten Sprache", () => {
    expect((buildPlayerSteps(false, false, "en")[0].pruefe!({}) as Record<string, string>).city).toBe("Please choose a city.");
    expect((buildPlayerSteps()[0].pruefe!({}) as Record<string, string>).city).toBe("Bitte wähle eine Stadt.");
  });
});
