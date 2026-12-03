import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Paket L3: Lobby im Look. Bei Schalter AUS bleibt die Seite Zeichen für Zeichen die bisherige; bei AN ersetzen nur Kopf und „Dein Stand“ die bisherige Darstellung (Panels und Aktionen unberührt).
const root = path.resolve(__dirname, "../..");
const lesen = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Lobby im Look (L3)", () => {
  const seite = lesen("src/app/lobby/[id]/page.tsx");
  const look = lesen("src/app/lobby/[id]/LobbyLook.tsx");

  it("die Weiche steht einmal; Kopf und Stand stehen bei AUS wörtlich wie bisher", () => {
    expect(seite).toContain("const imLook = await lookAn();");
    expect(seite).toContain('data-lobbyseite={imLook ? "" : undefined}');
    expect(seite.match(/\{imLook \? \(/g)).toHaveLength(1);
    for (const t of [
      '<header className="space-y-1">',
      '<details className="text-sm text-muted" data-testid="lobby-erklaerung">', "{erklaerung}",
      '<section className="card space-y-2" aria-label="Dein Stand" data-testid="lobby-stand" data-aktion={stand.aktion ?? "keine"}>',
      '<h2 className="font-semibold">Dein Stand</h2>',
      '{stand.aktion === "anmelden" && <Link href={`/anmelden?next=${encodeURIComponent(`/lobby/${match.id}`)}`} className="btn btn-primary w-full sm:w-auto" data-testid="lobby-stand-anmelden">Anmelden</Link>}',
      '{stand.aktion === "spielseite" && <Link href={`/spiele/${match.id}`} className="btn btn-primary w-full sm:w-auto">Zur Spielseite</Link>}',
      '{zurUebersicht && <Link href={`/lobby/${match.id}/uebersicht`} className="btn btn-ghost w-full sm:w-auto" data-testid="to-overview">Zur Spielübersicht</Link>}',
    ]) expect(seite, t).toContain(t);
  });
  it("Panels, Aktionen und Zahlungszweige bleiben unberührt (alle Panels weiter im Seitenfluss)", () => {
    for (const t of ["<ChallengePanel", "<VetoPanel", "<SchedulingPanel", "<PrivateHallSection", "lobbyPause({", "<CancelForm", "<MyActions"]) expect(seite, t).toContain(t);
    expect(look).not.toMatch(/^import .*(Panel|CardForm|Authorize|CoverShare|FinalConfirm)/m);
  });
  it("die Komposition lädt nichts und entscheidet nichts: keine Server- und Datenbank-Importe", () => {
    expect(look).not.toMatch(/from "@\/server\//);
    expect(look).not.toMatch(/from "@\/db/);
    expect(look).not.toMatch(/getCurrentUser|lobbyStand\(/);
  });
  it("genau EINE Hauptaktion im Kopf-Bereich (Anmelden oder Zur Spielseite), die Zusatzaktion ist ein Textlink", () => {
    expect(look.match(/lk-btn-haupt/g)).toHaveLength(1);
    expect(look).toContain('aktion === "anmelden"');
    expect(look).toContain('aktion === "spielseite"');
    expect(look).toContain('className="lk-textlink" data-testid="to-overview"');
  });
  it("Primärflächen: Umriss nur, wenn die Hauptaktion in Dein Stand steht; Marker nur mit Look", () => {
    const css = lesen("src/components/look/look.css");
    expect(css).toContain(".look [data-lobbyseite]:has(.lk-btn-haupt) .btn-primary");
  });
  it("Server-Logik der Lobby nicht angefasst (Wächter: keine Look-Bezüge in lobby.ts und lobby-*.ts)", () => {
    for (const f of ["src/server/lobby.ts", "src/lib/lobby-stand.ts", "src/lib/lobby-rules.ts"]) expect(lesen(f), f).not.toMatch(/look|LookHuelle|lk-/i);
  });
});
