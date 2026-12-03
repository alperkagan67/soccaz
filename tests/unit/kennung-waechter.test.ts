import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { kennung } from "@/lib/kennung";

// Backlog 461: Kennungen aus der Eingabe werden vor jedem Vergleich, jeder Sperre und jedem Nachschlagen über kennung() auf die Schreibweise der Datenbank gebracht.
// Der Wächter durchsucht src/server: Eine exportierte Funktion, die eine Kennung als Parameter bekommt (ausser dem ersten, der Person der Sitzung), darf diesen Parameter
// nicht direkt mit === / !== vergleichen oder in includes/has/get nachschlagen. Normalisiert wird mit `const x = kennung(eingabeX)`; der Parameter heisst dann anders.
const ROOT = path.resolve(__dirname, "../..");
const KENNUNG_PARAM = /^(?:target\w*Id|\w+TeamId|teamId|requestId|entryId|tournamentMatchId|winnerTeamId|candidateId)$/;

/** Begruendete Ausnahmen: Datei#Funktion#Parameter. */
const AUSNAHMEN = new Map<string, string>([
  ["server/payments/cover-notify.ts#notifyCoverTaken#targetId", "nur intern aus takeOverAndNotify (cover-flow.ts), das die Kennung vorher mit kennung() normalisiert"],
  ["server/tournament-card.ts#tournamentTeamCardsReady#teamId", "nur intern; Aufrufer geben teamId aus Datenbankzeilen (entry.teamId, released[0].teamId, e.teamId)"],
  ["server/profiles.ts#getTeamProfile#vsTeamId", "Aufrufer (teams/[slug]/page.tsx) gibt die ID eines eigenen Teams aus der Datenbank, keine Eingabe"],
  ["server/stats.ts#castMvpVote#candidateId", "die Wahl wird nur angenommen, wenn die Kennung zeichengenau einer Teilnehmerzeile aus der Datenbank entspricht; eine andere Schreibweise wird abgelehnt (fail-closed)"],
]);

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

/** Exportierte Funktionen mit Parametern und Rumpf (Textsuche, reicht fuer den Stil dieses Repos). */
function funktionen(text: string): { name: string; params: string[]; rumpf: string }[] {
  const aus: { name: string; params: string[]; rumpf: string }[] = [];
  for (const m of text.matchAll(/export (?:async )?function (\w+)\s*\(([^)]*)\)/g)) {
    const params = m[2].split(",").map((p) => p.trim().replace(/[?:=][\s\S]*$/, "").trim()).filter(Boolean);
    const auf = text.indexOf("{", m.index! + m[0].length);
    let tiefe = 0;
    let ende = auf;
    for (let i = auf; i < text.length; i++) {
      if (text[i] === "{") tiefe++;
      else if (text[i] === "}" && --tiefe === 0) {
        ende = i;
        break;
      }
    }
    aus.push({ name: m[1], params, rumpf: text.slice(auf, ende) });
  }
  return aus;
}

function pruefe(rel: string, text: string): string[] {
  const funde: string[] = [];
  for (const f of funktionen(text)) {
    for (const p of f.params.slice(1)) {
      if (!KENNUNG_PARAM.test(p)) continue;
      // `typeof x !== "string"` ist eine Typprüfung, kein Vergleich von Kennungen
      const muster = new RegExp(`(?:(?<!typeof )\\b${p}\\s*[!=]==|[!=]==\\s*${p}\\b|\\.(?:includes|has|get)\\(\\s*${p}\\s*\\))`);
      if (muster.test(f.rumpf) && !AUSNAHMEN.has(`${rel}#${f.name}#${p}`)) funde.push(`${rel}#${f.name}#${p}`);
    }
  }
  return funde;
}

function verstoesse(): string[] {
  return dateien(path.join(ROOT, "src/server")).flatMap((datei) => pruefe(path.relative(path.join(ROOT, "src"), datei).replace(/\\/g, "/"), readFileSync(datei, "utf8")));
}

describe("kennung()", () => {
  it("klein, ohne Leerzeichen; sonst null", () => {
    const id = "3F2A7C1E-0000-4000-8000-00000000000A";
    expect(kennung(id)).toBe(id.toLowerCase());
    expect(kennung(`  ${id}\t`)).toBe(id.toLowerCase());
    for (const w of [undefined, null, 42, "", "abc", `${id}x`, "a".repeat(32)]) expect(kennung(w), String(w)).toBeNull();
  });
});

describe("Waechter: Eingabe-Kennungen nur ueber kennung() vergleichen", () => {
  it("keine exportierte Funktion in src/server vergleicht oder sucht mit einer rohen Eingabe-Kennung", () => {
    expect(verstoesse()).toEqual([]);
  });
  it("Gegenprobe: der Wächter erkennt rohe Vergleiche und Nachschlagen", () => {
    const beispiel = [
      "export async function a(userId: string, teamId: string) { if (teamId === userId) return; }",
      "export function b(userId: string, targetUserId: string, extra?: number | null) { return liste.includes(targetUserId); }",
      "export async function c(userId: string, eingabeTeamId: string) { const teamId = kennung(eingabeTeamId); return teamId === userId; }",
      "export function d(userId: string, teamId: string) { if (typeof teamId !== 'string') return; }",
    ].join("\n");
    expect(pruefe("x.ts", beispiel)).toEqual(["x.ts#a#teamId", "x.ts#b#targetUserId"]);
  });
  it("jede Ausnahme verweist auf eine bestehende Funktion", () => {
    for (const k of AUSNAHMEN.keys()) {
      const [datei, fn] = k.split("#");
      expect(readFileSync(path.join(ROOT, "src", datei), "utf8"), k).toMatch(new RegExp(`export (?:async )?function ${fn}\\b`));
    }
  });
});
