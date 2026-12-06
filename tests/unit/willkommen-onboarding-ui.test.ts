import { readFileSync } from "node:fs";
import path from "node:path";
import { Fragment, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Die Oberfläche der Einstiegsweiche ruft eine Server-Aktion auf; in dieser Quelltext- und Markup-Prüfung wird sie nicht ausgeführt (außerhalb von Next gibt es next/server nicht).
vi.mock("@/server/einladung-absicht-actions", () => ({ einladungslinkEinfuegenAction: async () => ({ error: "x" }) }));

import { PlayerOnboarding, buildPlayerSteps } from "@/app/willkommen/PlayerOnboarding";
import type { SchrittProps } from "@/components/ui/Assistent";
import { serialisiereEntwurf, startZustand, type Werte } from "@/lib/assistent";
import { PLAYER_ONBOARDING_STEPS, validatePlayerStep } from "@/lib/player-onboarding";

// Vertrag 013 Version 3 (AC-26), Paket 4c: Die Oberfläche des Spieler-Onboardings folgt der gemeinsamen Quelle (src/lib/player-onboarding.ts). Auflage: Geburtsdatum, Zustimmung und Rücksprungziel
// gelangen nie in den Entwurf im Browser; das Geburtsdatum steht nie im Klartext in der Kurzzeile. Das Browserverhalten prüft tests/e2e/willkommen-onboarding.spec.ts.
const full: Werte = { name: "Alex", city: "Essen", position: "Angriff", birthDate: "1995-05-05", gastProfil: "mitglieder", terms: "on", next: "/lobby/abc" };
const stepsEinladung = buildPlayerSteps(false, true); // das Ziel ist eine Einladung: ohne Einstiegsweiche (Prüfung gleich validatePlayerStep)
const stepsWeiche = buildPlayerSteps(); // ohne Einladungslink: mit Einstiegsweiche
const props = (werte: Werte, fehler: Record<string, string> = {}): SchrittProps => ({
  werte,
  fehler,
  setze: () => {},
  feld: (name) => ({ name, value: werte[name] ?? "", onChange: () => {} }),
  geheZu: () => {},
});
const markup = (steps: ReturnType<typeof buildPlayerSteps>, index: number, werte: Werte = full, fehler: Record<string, string> = {}) => renderToStaticMarkup(createElement(Fragment, null, steps[index].render(props(werte, fehler))));

describe("Schritte folgen der gemeinsamen Quelle", () => {
  it("gleiche Reihenfolge, Kennungen, Felder und nichtSpeichern wie PLAYER_ONBOARDING_STEPS; die Prüfung je Schritt ist validatePlayerStep", () => {
    expect(stepsEinladung.map((s) => s.id)).toEqual(["spieler", "alter", "start", "abschluss"]);
    expect(stepsEinladung.map((s) => s.id)).toEqual(PLAYER_ONBOARDING_STEPS.map((s) => s.id));
    const bad: Werte = { name: "a", city: "", position: "", birthDate: "2099-01-01", terms: "" };
    stepsEinladung.forEach((s, i) => {
      expect(s.felder, s.id).toEqual(PLAYER_ONBOARDING_STEPS[i].felder);
      expect(s.nichtSpeichern ?? [], s.id).toEqual(PLAYER_ONBOARDING_STEPS[i].nichtSpeichern ?? []);
      expect(s.pruefe?.(bad), s.id).toEqual(validatePlayerStep(s.id as never, bad));
    });
  });

  it("jedes deklarierte Feld (außer next) erscheint im Markup seines Schrittes mit genau diesem Namen (Formular und Server benutzen dieselben Namen)", () => {
    stepsEinladung.forEach((s, i) => {
      const out = markup(stepsEinladung, i);
      for (const f of s.felder.filter((x) => x !== "next")) expect(out, `${s.id}.${f}`).toContain(`name="${f}"`);
    });
  });
});

describe("Auflage: Geburtsdatum, Zustimmung und Rücksprungziel gelangen nie in den Entwurf", () => {
  it("nichtSpeichern = birthDate, terms, next (samt Hilfswerten des Weges); der Entwurf im Browser enthält davon nichts, aber den Rest", () => {
    const nicht = stepsEinladung.flatMap((s) => [...(s.nichtSpeichern ?? [])]).sort();
    expect(nicht).toEqual(["birthDate", "einladungToken", "next", "nextBasis", "terms"]);
    const roh = serialisiereEntwurf({ ...startZustand({ ...full, einladungToken: "geheimesToken1234567", nextBasis: "/lobby/abc" }), schritt: 3 }, stepsEinladung);
    for (const geheim of ["1995-05-05", "birthDate", "terms", "/lobby/abc", "next", "geheimesToken1234567", "einladungToken"]) expect(roh, geheim).not.toContain(geheim);
    expect(roh).toContain("Alex");
    expect(roh).toContain("Essen");
    expect(roh).toContain("Angriff");
  });
});

describe("Inhalt der Schritte", () => {
  it("Schritt 1 Du: Anzeigename (maxlength 40) und alle 15 Städte; Fehler stehen am Feld", () => {
    const out = markup(stepsEinladung, 0, full, { name: "Name fehlt.", city: "Stadt fehlt." });
    expect(out).toContain("Name fehlt.");
    expect(out).toContain("Stadt fehlt.");
    expect(out).toContain('maxLength="40"');
    expect((out.match(/<option /g) ?? []).length).toBe(16); // "Bitte wählen" plus 15 Städte
  });

  it("Schritt 2 Alter (VOR dem Spiel): Datumsfeld mit Hinweis (nur Prüfung, nicht gespeichert), Fehler am Feld", () => {
    const out = markup(stepsEinladung, 1, full, { birthDate: "Bitte gib dein Geburtsdatum an." });
    expect(out).toContain("<fieldset"); // drei Zifferfelder (Backlog 347) statt eines nativen Datumsfelds
    expect(out).toContain('inputMode="numeric"');
    expect(out).not.toContain('type="date"');
    expect(out).toContain("Format: Tag.Monat.Jahr, zum Beispiel 15.03.1990.");
    expect(out).toContain("nur zur Prüfung verwendet und nicht gespeichert");
    expect(out).toContain("Lädst du die Seite neu, gibst du es noch einmal ein");
    expect(out).toContain("Bitte gib dein Geburtsdatum an.");
  });

  it("Schritt 3 Dein Start: genau die fünf Positionen; ab 18 die Wahl „Profil für Gäste“ (nichts vorausgewählt), darunter nur ein Hinweis ohne Altersangabe", () => {
    const out = markup(stepsEinladung, 2, { ...full, gastProfil: "" });
    for (const p of ["Torwart", "Abwehr", "Mittelfeld", "Angriff", "Flexibel"]) expect(out).toContain(`>${p}</option>`);
    expect((out.match(/<option /g) ?? []).length).toBe(6);
    expect(out).toContain('name="gastProfil"');
    expect(out).toContain("Wer darf dein Profil sehen?");
    for (const t of ["Nein, nur ich", "Angemeldete Mitglieder", "Auch Gäste ohne Anmeldung"]) expect(out).toContain(t);
    expect(out).not.toMatch(/name="gastProfil"[^>]*checked/); // nichts vorausgewählt
    const jung = markup(stepsEinladung, 2, { ...full, birthDate: "2010-01-01", gastProfil: "" });
    expect(jung).toContain("Wer darf dein Profil sehen?");
    expect(jung).toContain("Nein, nur ich");
    expect(jung).toContain("Angemeldete Mitglieder");
    expect(jung).not.toContain("Auch Gäste ohne Anmeldung"); // Gäste-Freigabe gibt es nur ab 18
    expect(jung).not.toMatch(/name="gastProfil"[^>]*checked/);
    expect(jung).not.toMatch(/18|Alter|Jahre/); // keine Altersangabe im Hinweis
  });

  it("Schritt 3: die Einstiegsweiche (drei Wege) nur ohne Einladungslink, nichts vorausgewählt, nicht am Server (kein Feld im FormData der Aktion)", () => {
    const mit = markup(stepsWeiche, 2, { ...full, rolle: "" });
    expect(mit).toContain('data-testid="rolle-weiche"');
    for (const t of ["Ich wurde eingeladen", "Ich werde selbst Captain", "Erst mal umschauen"]) expect(mit, t).toContain(t);
    expect(mit).not.toMatch(/name="rolle"[^>]*checked/);
    expect(markup(stepsEinladung, 2)).not.toContain("rolle-weiche"); // das Ziel ist schon eine Einladung: die Rolle ist bekannt
    expect(PLAYER_ONBOARDING_STEPS.flatMap((s) => [...s.felder])).not.toContain("rolle");
    expect(mit).toContain('<fieldset role="radiogroup"');
    // Hinweis „kein Team = keine Spiele“ beim Weg „Erst mal umschauen“
    const umschauen = markup(stepsWeiche, 2, { ...full, rolle: "umschauen" });
    expect(umschauen).toContain('data-testid="rolle-umschauen-hinweis"');
    expect(umschauen).toContain("erst, wenn du in einem Team bist");
    expect(markup(stepsWeiche, 2, { ...full, rolle: "eingeladen" })).toContain('data-testid="einladungslink-pruefen"');
  });

  it("Pflicht der Einstiegsweiche: ohne Wahl ein Fehler, „eingeladen“ ohne geprüften Link ein Fehler (nur ohne Einladungslink; mit Einladung nie)", () => {
    const ok: Werte = { ...full };
    expect(Object.keys(stepsWeiche[2].pruefe?.({ ...ok, rolle: "" }) ?? {})).toEqual(["rolle"]);
    expect(Object.keys(stepsWeiche[2].pruefe?.({ ...ok, rolle: "eingeladen" }) ?? {})).toEqual(["einladungslink"]);
    expect(stepsWeiche[2].pruefe?.({ ...ok, rolle: "eingeladen", einladungToken: "AbCdEfGhIjKlMnOpQrStUv" })).toEqual({});
    expect(stepsWeiche[2].pruefe?.({ ...ok, rolle: "captain" })).toEqual({});
    expect(stepsWeiche[2].pruefe?.({ ...ok, rolle: "umschauen" })).toEqual({});
    expect(stepsEinladung[2].pruefe?.({ ...ok, rolle: "" })).toEqual({});
  });

  it("Kurzzeile statt Zusammenfassung: Name, Stadt, Position, Geburtsdatum eingegeben (nie im Klartext), „Ändern“; ohne Datum (nach dem Neuladen) ein Hinweis auf den Schritt „Alter“", () => {
    const kurz = markup(stepsEinladung, 3);
    expect(kurz).toContain("Alex");
    expect(kurz).toContain("Essen");
    expect(kurz).toContain("Sturm"); // Anzeigewort, auch ohne Look (eine Quelle)
    expect(kurz).toContain("Geburtsdatum eingegeben");
    expect(kurz).toContain('data-testid="onboarding-aendern"');
    expect(kurz).not.toContain("1995");
    expect(kurz).not.toContain("summary-birthdate-missing");
    const ohne = markup(stepsEinladung, 3, { ...full, birthDate: "" });
    expect(ohne).toContain('data-testid="summary-birthdate-missing"');
    expect(ohne).toContain("Schritt „Alter“");
  });

  it("Kurzzeile escaped Eingaben (kein HTML aus Nutzertext)", () => {
    const out = markup(stepsEinladung, 3, { ...full, name: "<script>alert(1)</script>" });
    expect(out).not.toContain("<script>");
  });

  it("Abschluss: Zustimmung mit dem bisherigen Wortlaut, Name terms, Pflichtmarke; ohne Haken nicht angehakt", () => {
    const aus = markup(stepsEinladung, 3, { ...full, terms: "" });
    expect(aus).toContain("Ich akzeptiere die Datenschutzerklärung und die Hausordnung.");
    expect(aus).toContain('name="terms"');
    expect(aus).not.toMatch(/name="terms"[^>]*checked/);
    expect(markup(stepsEinladung, 3, full)).toContain("checked");
  });
});

describe("Baustein und Seite", () => {
  it("die Seite im SSR (vor der Hydration): Schritt 1 von 4 sichtbar, Felder und Weiter gesperrt (Backlog 224), Entwurfsschlüssel eigen", () => {
    const m = renderToStaticMarkup(createElement(PlayerOnboarding, { defaultName: "Alex", next: "/app", userId: "u-1", abschlussAction: async () => undefined }));
    expect(m).toContain("Schritt 1 von 4");
    expect(m).toMatch(/<fieldset[^>]*disabled/);
    expect(m).toContain('data-testid="assistent-laedt"');
    expect(m).toContain('value="Alex"');
  });

  it("Entwurfsschlüssel je Konto: zwei Nutzer im selben Browser teilen sich keinen Entwurf; Version im Schlüssel verwirft Entwürfe des früheren Ablaufs", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const src = readFileSync(path.join(root, "src/app/willkommen/PlayerOnboarding.tsx"), "utf8");
    expect(src).toContain("id={`${PLAYER_ONBOARDING_ID}:${userId}`}");
    expect(readFileSync(path.join(root, "src/lib/player-onboarding.ts"), "utf8")).toContain('PLAYER_ONBOARDING_ID = "spieler-onboarding-v2"');
  });

  it("Quelltext: page.tsx reicht die Server-Aktion als Prop und erkennt eine Einladung im Ziel; das alte einseitige Formular ist weg", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const page = readFileSync(path.join(root, "src/app/willkommen/page.tsx"), "utf8");
    expect(page).toContain("<PlayerOnboarding defaultName={user.appleId !== null && user.name === APPLE_NAME_PLATZHALTER ? \"\" : user.name} next={next} userId={user.id} abschlussAction={completeOnboardingAction}");
    expect(page).toContain("hatEinladung={hatEinladung}");
    expect(page).toContain("const hatEinladung = /^\\/einladung\\/[A-Za-z0-9_-]{22}\\/?$/.test(next);");
    expect(page).not.toContain("OnboardingForm");
    expect(() => readFileSync(path.join(root, "src/app/willkommen/OnboardingForm.tsx"), "utf8")).toThrow();
  });
});
