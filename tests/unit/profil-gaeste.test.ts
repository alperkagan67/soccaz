import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { personRef } from "@/lib/lobby-namen";

// Profil für Gäste sichtbar (Variante B): Anzeige-Regeln ohne Datenbank. Datenbank-Fälle: tests/integration/profil-gaeste.test.ts.
vi.mock("@/server/account-actions", () => ({ updateProfileAction: async () => ({}), deleteAccountAction: async () => ({}) }));
const { ProfileForm } = await import("@/app/app/einstellungen/ProfileForm");

describe("personRef: Name für Gäste nur bei gast-sichtbarer Person", () => {
  it("Gast: Initialen ohne Link; mit Flag Name und Link; Mitglied immer Name; Lobby/Spiel (ohne Flag) unverändert", () => {
    expect(personRef("guest" as never, "u1", "Alex Müller", 0, false, true)).toEqual({ key: "p0", label: "AM", href: null });
    expect(personRef("guest" as never, "u1", "Alex Müller", 0, false, true).href).toBeNull();
    expect(personRef("guest" as never, "u1", "Alex Müller", 0, true, true)).toEqual({ key: "u1", label: "Alex Müller", href: "/spieler/u1" });
    expect(personRef("member", "u1", "Alex Müller", 0, false, true)).toEqual({ key: "u1", label: "Alex Müller", href: "/spieler/u1" });
  });
});

const form = (props: Partial<Parameters<typeof ProfileForm>[0]> = {}) =>
  renderToStaticMarkup(createElement(ProfileForm, { name: "A B", city: "Essen", position: "Angriff", profilePublic: true, inRanglisten: true, gastSichtbar: false, gastEntschieden: false, bio: null, gamer: { nickname: null, accentColor: null, shirtNumber: null, favoriteClub: null, strongFoot: null }, ...props }));

describe("Einstellungen: Wahl 'auch für Gäste sichtbar'", () => {
  it("Bestandskonto ohne Wahl: Frage sichtbar, nichts vorausgewählt, noch kein 18+-Häkchen", () => {
    const m = form();
    expect(m).toContain('data-testid="gast-profil-frage"');
    expect(m).toContain("Möchtest du dein Profil auch für Gäste sichtbar machen?");
    expect(m).not.toMatch(/name="gastProfil" checked="" value="ja"/);
    expect(m).not.toMatch(/name="gastProfil" checked="" value="nein"/);
    expect(m).not.toContain('name="ueber18"');
    expect(m).toContain("Gäste sind Besucher ohne Anmeldung");
  });
  it("mit Wahl: die gespeicherte Wahl ist vorausgewählt, keine Frage mehr", () => {
    expect(form({ gastEntschieden: true, gastSichtbar: false })).toMatch(/checked="" value="nein"/);
    const an = form({ gastEntschieden: true, gastSichtbar: true });
    expect(an).toMatch(/checked="" value="ja"/);
    expect(an).not.toContain("gast-profil-frage");
    expect(an).not.toContain('name="ueber18"'); // schon eingeschaltet: keine erneute Auskunft nötig
  });
  it("das Kästchen 'Für angemeldete Mitglieder sichtbar' (früher 'Öffentliches Profil') bleibt, die Wahl für Gäste ist eine zweite, getrennte", () => {
    expect(form()).toContain('name="profilePublic"');
    expect(form()).toContain('name="gastProfil"');
  });
});

describe("Profilseite: Gast-Pfad (Quelltext)", () => {
  const src = readFileSync("src/app/spieler/[id]/page.tsx", "utf8");
  it("Gäste: Umleitung nur ohne gast-sichtbares Profil; Kommentare und kommende Spiele nur für Angemeldete; Ort der Spiele für Gäste leer", () => {
    expect(src).toContain("if (!viewer && !p) redirect(");
    expect(src).toContain("{!gast && <Comments ");
    expect(src).toContain("playerSchedule(user.id, p.isSelf || viewer?.role === \"admin\", page, gast)"); // die Kürzung macht der Server (4. Argument), nicht die Oberfläche
    expect(src).toMatch(/\{!gast && \(\s*<section className="space-y-2" aria-label="Kommende Spiele">/);
  });
  it("Head: Suchmaschinen nur mit dem Schalter UND gast-sichtbarem Profil, sonst noindex", () => {
    expect(src).toContain("profilIndexierungAn()");
    expect(src).toMatch(/indexierbar \? \{ index: true, follow: true \} : nein/);
    expect(src).toContain("p.user.profileGuestVisible && p.user.profilePublic");
  });
});

describe("Medien-Route: Gäste", () => {
  const route = readFileSync("src/app/api/media/[id]/route.ts", "utf8");
  it("ohne Anmeldung nur getMediaFuerGast (Profilbild gast-sichtbarer Person), Cache kurz", () => {
    expect(route).toContain("await getMediaFuerGast(id)");
    expect(route).toContain('user ? "private, max-age=31536000, immutable" : "private, max-age=300"');
  });
});

describe("Ergebnis-Kürzel im Profil", () => {
  it("S, U, N tragen das Wort (Sieg, Remis, Niederlage) für Screenreader und als Tooltip", async () => {
    const { OutcomeChip } = await import("@/components/Stats");
    for (const [o, wort] of [["W", "Sieg"], ["D", "Remis"], ["L", "Niederlage"]] as const) {
      const m = renderToStaticMarkup(createElement(OutcomeChip, { outcome: o }));
      expect(m, o).toContain(`title="${wort}"`);
      expect(m, o).toContain(`<span class="sr-only">${wort}</span>`);
    }
  });
});

describe("Hinweis auf dem Profil: Bestätigung statt stillem Verschwinden", () => {
  it("bei schon getroffener Wahl (frühere Sitzung) nichts; sonst das Formular mit Fehlermeldung über den Knöpfen (Quelltext-Reihenfolge)", async () => {
    vi.doMock("@/server/account-actions", () => ({ gastProfilWahlAction: async () => ({}), updateProfileAction: async () => ({}), deleteAccountAction: async () => ({}) }));
    const { GastProfilHinweis } = await import("@/app/spieler/[id]/GastProfilHinweis");
    expect(renderToStaticMarkup(createElement(GastProfilHinweis, { entschieden: true }))).toBe("");
    expect(renderToStaticMarkup(createElement(GastProfilHinweis, { entschieden: false }))).toContain('data-testid="gast-profil-hinweis"');
    const src = readFileSync("src/app/spieler/[id]/GastProfilHinweis.tsx", "utf8");
    expect(src.indexOf("state?.error")).toBeLessThan(src.indexOf('name="gastProfil" value="ja"')); // Meldung steht VOR den Knöpfen
    expect(src).toContain("Dein Profil ist jetzt für Gäste sichtbar");
    expect(src).toContain("Du hast Nein gewählt");
  });
});
