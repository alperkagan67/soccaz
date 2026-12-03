import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { kennung } from "@/lib/kennung";

// Backlog 461: Kennungen aus der Eingabe werden vor jedem Vergleich, jeder Sperre und jedem Nachschlagen über kennung() auf die Schreibweise der Datenbank gebracht.
// Der Wächter liest src/server mit dem TypeScript-Parser. Geprüft werden exportierte Funktionen (auch Arrow-Konstanten und `export { … }`):
//  - Kennungs-Parameter (ausser dem ersten, der Person der Sitzung), auch aus zerlegten Objekten,
//  - Kennungs-Felder eines Parameters (`input.teamId`),
// die direkt mit === / !== / == / != verglichen oder in includes/has/get/indexOf nachgeschlagen werden.
// Normalisiert wird mit `const x = kennung(eingabeX)`; der Parameter heisst dann anders.
// Grenzen: keine nicht-exportierten Funktionen, keine Umbenennung in eine Zwischenvariable, kein Datenfluss, keine Sperr- oder Protokollschlüssel.
const ROOT = path.resolve(__dirname, "../..");
const KENNUNG_NAME = /^(?:target\w*Id|\w+TeamId|teamId|requestId|entryId|tournamentMatchId|winnerTeamId|candidateId)$/;
const NACHSCHLAGEN = new Set(["includes", "has", "get", "indexOf"]);
const VERGLEICH = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

/** Begruendete Ausnahmen: Datei#Funktion#Ausdruck. */
const AUSNAHMEN = new Map<string, string>([
  ["server/payments/cover-notify.ts#notifyCoverTaken#targetId", "nur intern aus takeOverAndNotify (cover-flow.ts), das die Kennung vorher mit kennung() normalisiert"],
  ["server/tournament-card.ts#tournamentTeamCardsReady#teamId", "nur intern; Aufrufer geben teamId aus Datenbankzeilen (entry.teamId, released[0].teamId, e.teamId)"],
  ["server/profiles.ts#getTeamProfile#vsTeamId", "Aufrufer (teams/[slug]/page.tsx) gibt die ID eines eigenen Teams aus der Datenbank, keine Eingabe"],
  ["server/stats.ts#castMvpVote#candidateId", "die Wahl wird nur angenommen, wenn die Kennung zeichengenau einer Teilnehmerzeile aus der Datenbank entspricht; eine andere Schreibweise wird abgelehnt (fail-closed)"],
  ["server/privategame.ts#acceptPrivateInvite#teamId", "die folgenden Prüfungen lesen die Captain-Rolle aus der Datenbank (Captain des Heim-Teams wird abgewiesen, sonst niemand Captain von teamId); fail-closed. Bei der nächsten Änderung dort normalisieren"],
]);

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

type Funktion = { name: string; knoten: ts.FunctionLikeDeclaration };

/** Alle exportierten Funktionen einer Datei. */
function exportierte(sf: ts.SourceFile): Funktion[] {
  const alle = new Map<string, ts.FunctionLikeDeclaration>();
  const exportiert = new Set<string>();
  const hatExport = (s: ts.Statement) => ts.canHaveModifiers(s) && !!ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  // Hüllen wie cache(async (…) => …) mitnehmen
  const funktionIn = (e: ts.Expression): ts.FunctionLikeDeclaration | undefined => {
    if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return e;
    if (ts.isCallExpression(e)) for (const a of e.arguments) { const f = funktionIn(a); if (f) return f; }
    return undefined;
  };
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.body) {
      const name = s.name?.text ?? "default";
      alle.set(name, s);
      if (hatExport(s)) exportiert.add(name);
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        const f = d.initializer && funktionIn(d.initializer);
        if (!f || !ts.isIdentifier(d.name)) continue;
        alle.set(d.name.text, f);
        if (hatExport(s)) exportiert.add(d.name.text);
      }
    } else if (ts.isExportDeclaration(s) && !s.moduleSpecifier && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const e of s.exportClause.elements) exportiert.add((e.propertyName ?? e.name).text);
    }
  }
  return [...alle].filter(([name]) => exportiert.has(name)).map(([name, knoten]) => ({ name, knoten }));
}

/** Rohe Eingabe-Kennungen, die in dieser Funktion verglichen oder nachgeschlagen werden. */
function roheNutzung(fn: ts.FunctionLikeDeclaration): string[] {
  const direkt = new Set<string>(); // Namen, die selbst eine Eingabe-Kennung sind
  const objekte = new Set<string>(); // Parameter, deren Felder Eingaben sind
  const zerlegt = (muster: ts.BindingName) => {
    if (ts.isIdentifier(muster)) {
      if (KENNUNG_NAME.test(muster.text)) direkt.add(muster.text);
    } else for (const el of muster.elements) if (ts.isBindingElement(el)) zerlegt(el.name);
  };
  fn.parameters.forEach((p, i) => {
    if (ts.isIdentifier(p.name)) {
      objekte.add(p.name.text);
      if (i > 0) zerlegt(p.name);
    } else zerlegt(p.name);
  });

  const funde = new Set<string>();
  const roh = (e: ts.Expression, verdeckt: Set<string>): string | null => {
    while (ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) e = e.expression;
    if (ts.isIdentifier(e)) return direkt.has(e.text) && !verdeckt.has(e.text) ? e.text : null;
    if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && objekte.has(e.expression.text) && !verdeckt.has(e.expression.text) && KENNUNG_NAME.test(e.name.text)) {
      return `${e.expression.text}.${e.name.text}`;
    }
    return null;
  };
  // Vergleich mit null, undefined oder festem Text ist kein Vergleich zweier Kennungen
  const fest = (e: ts.Expression) => e.kind === ts.SyntaxKind.NullKeyword || ts.isStringLiteralLike(e) || (ts.isIdentifier(e) && e.text === "undefined");
  const gehe = (n: ts.Node, verdeckt: Set<string>) => {
    if (ts.isFunctionLike(n)) {
      const neu = new Set(verdeckt);
      for (const p of n.parameters) if (ts.isIdentifier(p.name)) neu.add(p.name.text); // ein innerer Parameter gleichen Namens ist ein anderer Wert
      verdeckt = neu;
    }
    if (ts.isBinaryExpression(n) && VERGLEICH.has(n.operatorToken.kind) && !fest(n.left) && !fest(n.right)) {
      for (const seite of [n.left, n.right]) {
        const r = roh(seite, verdeckt);
        if (r) funde.add(r);
      }
    }
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && NACHSCHLAGEN.has(n.expression.name.text) && n.arguments.length > 0) {
      const r = roh(n.arguments[0], verdeckt);
      if (r) funde.add(r);
    }
    ts.forEachChild(n, (kind) => gehe(kind, verdeckt));
  };
  if (fn.body) gehe(fn.body, new Set());
  return [...funde];
}

/** Funde einer Datei als Datei#Funktion#Ausdruck, ohne Ausnahmen. */
function pruefe(rel: string, text: string): string[] {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true);
  return exportierte(sf).flatMap((f) => roheNutzung(f.knoten).map((a) => `${rel}#${f.name}#${a}`));
}

const quellen = dateien(path.join(ROOT, "src/server")).map((datei) => ({ rel: path.relative(path.join(ROOT, "src"), datei).replace(/\\/g, "/"), text: readFileSync(datei, "utf8") }));
const alleFunde = quellen.flatMap((q) => pruefe(q.rel, q.text));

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
    expect(alleFunde.filter((f) => !AUSNAHMEN.has(f))).toEqual([]);
  });

  it("der Wächter liest wirklich: viele exportierte Funktionen, jede Ausnahme trifft noch zu", () => {
    const anzahl = quellen.reduce((n, q) => n + exportierte(ts.createSourceFile(q.rel, q.text, ts.ScriptTarget.Latest, true)).length, 0);
    expect(anzahl).toBeGreaterThan(400);
    expect([...AUSNAHMEN.keys()].filter((k) => !alleFunde.includes(k))).toEqual([]);
  });
});

// Gegenprobe je Erkennungsart: eine Funktion wird in eine Kopie einer echten Datei eingeschleust und muss auffallen.
describe("Gegenprobe: eingeschleuste Funktionen fallen auf", () => {
  const echt = quellen.find((q) => q.rel === "server/lobby.ts")!;
  const neu = (code: string) => {
    const vorher = pruefe(echt.rel, echt.text);
    return pruefe(echt.rel, `${echt.text}\n${code}\n`).filter((f) => !vorher.includes(f)).map((f) => f.slice(echt.rel.length + 1));
  };

  it.each([
    ["Parameter", "export async function x(userId: string, teamId: string) { return teamId === userId; }", ["x#teamId"]],
    ["Rückgabetyp mit Klammern", "export async function x(userId: string, teamId: string): Promise<{ ok: boolean }> { return { ok: teamId !== userId }; }", ["x#teamId"]],
    ["Vorgabewert vor der Kennung", "export function x(userId: string, now = new Date(), targetUserId = '') { return targetUserId == userId; }", ["x#targetUserId"]],
    ["Arrow-Export", "export const x = async (userId: string, entryId: string) => entryId === userId;", ["x#entryId"]],
    ["umhüllter Arrow-Export", "export const x = cache(async (userId: string, requestId: string) => requestId === userId);", ["x#requestId"]],
    ["nachträglicher Export", "function x(userId: string, teamId: string) { return teamId === userId; }\nexport { x };", ["x#teamId"]],
    ["Objektfeld", "export function x(userId: string, input: { teamId: string }) { return input.teamId === userId; }", ["x#input.teamId"]],
    ["Objektfeld im ersten Parameter", "export function x(input: { targetUserId: string; me: string }) { return input.targetUserId !== input.me; }", ["x#input.targetUserId"]],
    ["zerlegter Parameter", "export function x(userId: string, { teamId }: { teamId: string }) { return teamId === userId; }", ["x#teamId"]],
    ["includes", "export function x(userId: string, teamId: string) { return [userId].includes(teamId); }", ["x#teamId"]],
    ["has und get", "export function x(m: Map<string, 1>, teamId: string, input: { entryId: string }) { return m.has(teamId) || m.get(input.entryId!); }", ["x#teamId", "x#input.entryId"]],
    ["indexOf in innerer Funktion", "export function x(userId: string, teamId: string) { return [1].map(() => [userId].indexOf(teamId)); }", ["x#teamId"]],
  ])("%s", (_art, code, erwartet) => {
    expect(neu(code)).toEqual(erwartet);
  });

  it.each([
    ["normalisiert", "export function x(userId: string, eingabeTeamId: string) { const teamId = kennung(eingabeTeamId); return teamId === userId; }"],
    ["Typprüfung", "export function x(userId: string, teamId: string) { return typeof teamId !== 'string'; }"],
    ["null, undefined, fester Text", "export function x(userId: string, teamId?: string | null) { return teamId === null || teamId === undefined || teamId === ''; }"],
    ["innerer Parameter gleichen Namens", "export function x(userId: string, teamId: string) { return [userId].some((teamId) => teamId === userId); }"],
    ["Person der Sitzung", "export function x(teamId: string) { return teamId === 'a'; }"],
    ["nicht exportiert", "function x(userId: string, teamId: string) { return teamId === userId; }"],
  ])("kein Fehlalarm: %s", (_art, code) => {
    expect(neu(code)).toEqual([]);
  });
});
