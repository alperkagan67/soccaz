import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Erstnutzer-Test 569 (Auflagen 1 bis 3): Hallenfeld und Fehler sind für Tastatur und Screenreader erreichbar; Link zur Hallenliste hat 44 px Trefferfläche.
const lesen = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const client = lesen("src/app/lobby/[id]/LobbyClient.tsx");
const venueForm = client.slice(client.indexOf("export function VenueForm"), client.indexOf("export function ParticipantActions"));
const panel = lesen("src/app/lobby/[id]/PrivateHallPanel.tsx");
const formular = lesen("src/app/app/privatspiel/neu/PrivateGameForm.tsx");

describe("Spielort-Feld: Fehler und Rückmeldung", () => {
  it("Lobby-Hallenfeld: nach einem Fehler Fokus aufs Feld, aria-invalid und aria-describedby auf den Fehlertext", () => {
    expect(venueForm).toMatch(/useEffect\(\(\) => \{\s*if \(!error\) return;[\s\S]*?\.focus\(\)/);
    expect(venueForm).toContain("aria-invalid={error ? true : undefined}");
    expect(venueForm).toContain('aria-describedby={error ? "venue-fehler" : undefined}');
    expect(venueForm).toContain('<ErrorText message={error} id="venue-fehler" />');
  });
  it("Panel: gleiche Regel für den Fehler „Wähle eine Halle.“", () => {
    expect(panel).toMatch(/useEffect\(\(\) => \{\s*if \(!hallenFehler\) return;[\s\S]*?\.focus\(\)/);
    // jedes Ergebnis der Aktion ist ein neues Objekt: derselbe Fehler zweimal holt den Fokus erneut zurück
    expect(panel).toContain("}, [state, hallenFehler]);");
    expect(panel).toContain("aria-invalid={hallenFehler ? true : undefined}");
    expect(panel).toContain('aria-describedby={hallenFehler ? "phVenueFehler" : undefined}');
  });
  it("„Gespeichert.“ wird angesagt (role=status)", () => {
    expect(venueForm).toMatch(/\{saved && !error && <p className="text-sm text-accent-fg" role="status">\{saved\}<\/p>\}/);
  });
});

describe("Link „Halle fehlt“ zur Hallenliste", () => {
  it("in allen drei Stellen mindestens 44 px hoch", () => {
    for (const [name, s] of [["Lobby", venueForm], ["Panel", panel], ["Formular", formular]] as const) expect(s, name).toContain('<Link href="/hallen" className="inline-flex min-h-11 items-center underline">');
  });
});

describe("Erstnutzer 569 Auflage 4 und 5", () => {
  const seite = lesen("src/app/lobby/[id]/page.tsx");
  it("alter Freitext-Ort eines Privatspiels bleibt für alle sichtbar, auch für den Veranstalter mit dem Panel (VenueBox)", () => {
    const zeile = seite.split("\n").find((z) => z.includes("!open && !match.venueName && !ortFeldOffen &&"))!;
    expect(zeile).toBeTruthy();
    expect(zeile).toMatch(/\(match\.venueText \? <VenueBox name=\{match\.venueText\}[^\n]*: !panelSichtbar && <p id="spielort"/);
  });
  it("Übersicht: Hinweis beschreibt die Folge einer Änderung, nicht einen laufenden Zustand", () => {
    const u = lesen("src/app/lobby/[id]/uebersicht/page.tsx");
    expect(u).toContain("Ändert ihr den Ort, muss das andere Team ihn neu bestätigen. Abgebucht wird erst danach.");
    expect(u).not.toContain("Das andere Team muss den neuen Ort bestätigen.");
  });
});
