import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket 5b-2a: Turnierseite im Look. Bei Schalter AUS bleibt die Seite Zeichen für Zeichen die bisherige; bei AN ersetzen nur Kopf, Veranstalter-Bereich (zugeklappt) und die leere Teamliste die bisherige Darstellung.
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Turnierseite im Look (5b-2a)", () => {
  const seite = lesen("src/app/turniere/[id]/page.tsx");
  const look = lesen("src/app/turniere/[id]/TurnierLook.tsx");

  it("die neutrale Seite bei ungültigem Link bleibt wörtlich (Wächter turnier-token) und die Hülle steht einmal", () => {
    expect(seite).toContain("if (!data) return <EinladungUngueltig />;");
    expect(seite.match(/<LookHuelle>/g)).toHaveLength(1);
  });
  it("die Weiche steht an einer Stelle je Teil; die bisherigen Darstellungen stehen wörtlich im Zweig für AUS", () => {
    expect(seite).toContain("const imLook = await lookAn();");
    expect(seite).toContain('data-turnierseite={imLook ? "" : undefined}');
    for (const t of [
      '<header className="space-y-1">',
      '<h1 className="text-3xl font-bold" data-testid="tournament-name">{t.name}</h1>',
      '<p className="card text-sm text-muted">Noch kein Team angemeldet.</p>',
      '<h2 className="font-semibold">Veranstalter</h2>',
      "{t.status === \"cancelled\" && !imLook && (",
      "{!user && (inRegistration || inPayment) && !(inRegistration && data.deadlinePassed) && (", // bisheriger Block wörtlich, im Look als {!imLook && (…)}
    ]) expect(seite, t).toContain(t);
  });
  it("Veranstalter-Bereich: im Look ein zugeklapptes details mit Anker, sonst das bisherige section", () => {
    for (const t of ["{!imLook && (", "<NoTeamHint locale={await getLocale()}", "<RegisterForm", "{!imLook && ablauf}", "{imLook && ablauf}", "const regFormular =", "const teamHinweis ="]) expect(seite, t).toContain(t); // AUS: an der bisherigen Stelle; Look: Formular im Kopf, Ablauf unter der Lobby
    expect(seite).toContain('const OrganizerBox = imLook ? "details" : "section";');
    expect(seite).toContain('id={imLook ? "veranstalter" : undefined}');
    expect(seite).not.toMatch(/<details[^>]* open/);
  });
  it("genau EINE Hauptaktion je Rolle: ein einziges lk-btn-haupt im Kopf; das Anmeldeformular und der Team-Hinweis sind dann selbst die Aktion (keine zweite)", () => {
    expect(look.match(/lk-btn-haupt/g)).toHaveLength(1);
    expect(seite).toContain("zeigtAnmeldung || zeigtTeamHinweis");
    for (const t of ["Anmelden und mitmachen", "Turnier verwalten", "Kader ansehen", "Spielplan ansehen"]) expect(seite, t).toContain(t);
  });
  it("die Komposition lädt nichts und entscheidet nichts: keine Server- und Datenbank-Importe, nur übergebene Texte", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/viewer|isOrganizer|getCurrentUser/);
  });
  it("Druck und Live-Tafel bleiben unberührt (kein Look-Bezug)", () => {
    expect(lesen("src/app/turniere/[id]/druck/page.tsx")).not.toContain("LookHuelle");
    expect(lesen("src/app/turniere/[id]/BoardClock.tsx")).not.toMatch(/lk-|LookSeite/);
  });
});
