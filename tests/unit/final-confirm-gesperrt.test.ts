import { bereitSoll } from "@/lib/lobby-rules";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Backlog 357/364: „Spiel bestätigen“ wirkt nicht mehr aktiv, wenn der Server ablehnen würde (Pause, Team unvollständig), und nennt genau einen Grund.
vi.mock("@/server/actions", () => ({ finalConfirmAction: Object.assign(async () => ({}), { bind: () => async () => ({}) }) }));

const { FinalConfirm } = await import("@/app/lobby/[id]/FinalConfirm");

const team = (id: string, complete: boolean) => ({ id, name: `Team ${id}`, confirmed: false, ready: complete ? 5 : 3, paid: 0, total: 5, complete });
const html = (o: Record<string, unknown> = {}, vollstaendig = true) =>
  renderToStaticMarkup(createElement(FinalConfirm, { matchId: "m", teams: [team("a", vollstaendig), team("b", true)], myTeamId: "a", paymentsOn: true, minPlayers: 5, payable: false, amountText: null, primary: true, ...o } as never));
const knopf = (m: string) => /<button[^>]*>[^<]*<\/button>/.exec(m)![0];

describe("FinalConfirm", () => {
  it("ohne Sperre: aktiver Knopf ohne Grund, auch wenn die Teamzeile noch nicht komplett ist (der Server entscheidet)", () => {
    for (const v of [true, false]) {
      const m = html({}, v);
      expect(knopf(m)).not.toContain('disabled=""');
      expect(m).not.toContain("final-confirm-grund");
      expect(knopf(m)).toContain("btn-primary");
    }
  });
  it("mit Sperre: gesperrt, ruhiger Stil, genau dieser eine Grund am Knopf", () => {
    for (const grund of ["Noch nicht möglich: Es sind nicht alle in deinem Team bereit und bezahlt.", "Bezahlung ist gerade nicht möglich. Bitte versuche es später noch einmal."]) {
      const m = html({ sperre: grund }, false);
      expect(knopf(m)).toContain('disabled=""');
      expect(knopf(m)).toContain('aria-describedby="final-confirm-grund"');
      expect(knopf(m)).not.toContain("btn-primary");
      for (const klasse of ["disabled:!bg-transparent", "disabled:!text-muted", "disabled:!border-dashed", "disabled:!cursor-not-allowed"]) expect(knopf(m)).toContain(klasse); // sieht gesperrt aus, nicht nur blasser
      expect(knopf(m)).not.toContain("opacity");
      expect(m).toContain(`id="final-confirm-grund" class="text-sm text-muted">${grund}<`);
      expect(m.match(/final-confirm-grund"/g)).toHaveLength(2); // aria-describedby und die eine Zeile
    }
  });
  it("Seite und Aktion nutzen dieselben Sperren; „komplett“ kommt vom Server, nicht aus nachgebauter Logik", () => {
    const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
    const server = readFileSync("src/server/lobby.ts", "utf8");
    expect(seite).toContain("await bestaetigungsStand(match.id, myFinalTeamId)");
    expect(server).toContain("return { komplett: await teamComplete(lesend, matchId, teamId), sperre: (await spielSperre(lesend, match)) ?? (await teamSperre(lesend, match, teamId)) };");
    expect(server).toContain("const amSpiel = await spielSperre(tx, match);");
    expect(server).toContain("const amTeam = await teamSperre(tx, match, admin.teamId);");
    expect(seite).toContain("complete: t.id === myFinalTeamId && teamKomplett");
    expect(seite).not.toContain("ready === list.length && (cardOn");
    expect(seite.match(/sperre=\{sperrText\}/g)).toHaveLength(2);
    expect(seite.match(/lobbyPause\(/g)).toHaveLength(1);
    expect(seite, "im Kartenmodell wird die fehlende Karte genannt wie in der Aktion").toContain('cardOn && payments.priceCents !== 0 ? " oder es fehlt noch eine hinterlegte Karte" : ""');
    expect(seite).not.toContain('" und bezahlt" : ""}.`');
  });
});

describe("Befunde Erstnutzer-Test 357", () => {
  const seite = readFileSync("src/app/lobby/[id]/page.tsx", "utf8");
  it("zu wenige Spieler: eigener Grund aus der Server-Sperre und „Spieler einladen“ als Anker (kein Link mit Token)", () => {
    expect(seite).toContain('sperre.code === "zuwenig" ? `Noch nicht möglich. ${sperre.text}`');
    expect(seite).toContain('? "#spieler-einladen" : null;');
    const block = readFileSync("src/app/lobby/[id]/FinalConfirm.tsx", "utf8");
    expect(block).toContain('{einladenHref && <a href={einladenHref}');
    expect(block).toContain(">Spieler einladen</a>");
  });
  it("eine Zählweise: überall „bereit von bereitSoll(in der Lobby, Mindestzahl)“", () => {
    expect(bereitSoll(1, 5)).toBe(5);
    expect(bereitSoll(8, 5)).toBe(8);
    expect(seite.match(/bereitSoll\(/g)!.length).toBeGreaterThanOrEqual(5);
    expect(seite).not.toMatch(/von \$\{mindest\} Spielern bereit|bereit \{t\.ready\}\/\{mindest\}/);
  });
  it("keine 12-px-Texte an den genannten Stellen; die Lobby zeigt die Frist", () => {
    for (const [datei, text] of [["src/components/ShareLink.tsx", "{hint}</p>"], ["src/components/KickoffCountdown.tsx", "Anstoß in</p>"], ["src/components/KickoffCountdown.tsx", "{p.label}</p>"], ["src/app/lobby/[id]/uebersicht/page.tsx", "Notfall</h2>"]]) {
      const zeile = readFileSync(datei, "utf8").split("\n").find((z) => z.includes(text))!;
      expect(zeile, `${datei}: ${text}`).not.toContain("text-xs");
    }
    expect(seite).toContain('data-testid="lobby-frist"');
    expect(seite).toContain("fristText(frist.frist, match.startsAt)");
    // Der Text nennt, was der Job wirklich verlangt: Halle, im Kartenmodell auch die Karte
    expect(seite).toContain('frist.art === "halle" ? "muss eine Halle zugesagt haben"');
    expect(seite).toContain('cardOn && payments.priceCents !== 0 ? "müssen alle bereit sein und eine Karte hinterlegt haben und beide Captains bestätigt haben"');
    expect(readFileSync("src/server/scheduled.ts", "utf8"), "eine Uhr: die der Datenbank").toContain("dbJetzt: sql<string>`now()`");
  });
});

describe("FinalConfirm: nach der eigenen Bestätigung (Review 361)", () => {
  const WARTET = "Du hast bestätigt. Wir warten auf den Captain des anderen Teams.";
  const BEIDE = "Beide Captains haben bestätigt. Wir warten auf den Abschluss.";
  const stand = (andere: boolean) => html({ teams: [{ ...team("a", true), confirmed: true }, { ...team("b", true), confirmed: andere }] }, true);
  it("nur ich: warten auf den anderen Captain", () => {
    expect(stand(false)).toContain(WARTET);
    expect(stand(false)).not.toContain(BEIDE);
  });
  it("beide: warten nur noch auf den Abschluss", () => {
    expect(stand(true)).toContain(BEIDE);
    expect(stand(true)).not.toContain(WARTET);
  });
});
