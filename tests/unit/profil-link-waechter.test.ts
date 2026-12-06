import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Erstnutzer C (2026-12-06) und Security-Delta C: jede Liste reicht die Freigabe der Person an personRef (gastSichtbar, profilOffen);
// jeder Link auf /spieler/<fremde Kennung> steht unter einer Bedingung, die die Freigabe prüft (je Knoten, nicht je Datei).
// Die Prüfung läuft über den TypeScript-Parser; `pruefe()` ist die einzige Regel, die Gegenproben unten zeigen, dass sie die alten Fehler findet.

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}
const NORM = (f: string) => f.split(path.sep).join("/");
const alle = (n: ts.Node, fn: (x: ts.Node) => void) => {
  fn(n);
  n.forEachChild((c) => alle(c, fn));
};
const FREIGABE = /\b(profilOffen|gastSichtbar|offen|profilePublic|profileGuestVisible)\b|zeigtProfilfelder/;
const EIGEN = /^(user|viewer|me)\??\.id$/;

/**
 * Ausdrücklich geprüfte Ausnahmen, je Datei und Ausdruck: Moderation (nur Plattform-Admins), die Profilseite selbst (eigene Adresse), die Mitteilung an die Person selbst (Abzeichen)
 * und das Benutzermenü (eigene Kennung). Jede andere Stelle braucht eine Freigabe-Bedingung am Knoten.
 */
const AUSNAHMEN: { datei: string; ausdruck: string; umgebung?: string }[] = [
  { datei: "src/app/admin/moderation/page.tsx", ausdruck: "id" },
  { datei: "src/app/admin/moderation/page.tsx", ausdruck: "c.author_id" },
  { datei: "src/app/spieler/[id]/page.tsx", ausdruck: "id" },
  { datei: "src/server/stats.ts", ausdruck: "b.userId" },
  { datei: "src/components/UserMenu.tsx", ausdruck: "userId" },
  { datei: "src/app/sitemap.ts", ausdruck: "u.id" }, // nur Zeilen aus gastSichtbarWhere() und nur bei eingeschalteter Indexierung
  { datei: "src/app/teams/[slug]/page.tsx", ausdruck: "m.userId", umgebung: "roster.offeneMitglieder" }, // Gäste: Liste enthält serverseitig nur Mitglieder mit Gäste-Freigabe
];

const istFunktion = (n: ts.Node) => ts.isFunctionLike(n) || ts.isSourceFile(n);

function umgebungEnthaelt(knoten: ts.Node, teil: string): boolean {
  for (let n: ts.Node | undefined = knoten; n && !ts.isSourceFile(n); n = n.parent) if (n.getText().length < 600 && n.getText().includes(teil)) return true;
  return false;
}

const verneint = (e: ts.Expression): boolean => {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken;
};

/** Steht der Knoten unter einer Bedingung (`? :`, `&&`, `if`), die eine Freigabe prüft, innerhalb derselben Funktion? */
function unterFreigabe(knoten: ts.Node): boolean {
  for (let n: ts.Node | undefined = knoten; n && !istFunktion(n); n = n.parent) {
    const p: ts.Node | undefined = n.parent;
    if (!p) break;
    if (ts.isConditionalExpression(p) && p.condition !== n && FREIGABE.test(p.condition.getText())) {
      // Zweig "dann": die Freigabe gilt; Zweig "sonst": nur wenn die Bedingung verneint ist (!freigabe ? sonst-Zweig = freigegeben)
      if (p.whenTrue === n && !verneint(p.condition)) return true;
      if (p.whenFalse === n && verneint(p.condition)) return true;
    }
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && p.right === n && FREIGABE.test(p.left.getText()) && !verneint(p.left)) return true;
    if (ts.isIfStatement(p) && p.thenStatement === n && FREIGABE.test(p.expression.getText()) && !verneint(p.expression)) return true;
  }
  return false;
}

/** Findet alle Verstöße einer Quelle: Links auf /spieler/<Kennung> ohne Freigabe-Bedingung (Vorlage, Verkettung, router.push, redirect) und personRef-Aufrufe ohne echte Felder (auch über Alias oder Namespace). */
function pruefe(datei: string, text: string): string[] {
  const quelle = ts.createSourceFile(datei, text, ts.ScriptTarget.Latest, true, datei.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const fehler: string[] = [];
  const name = NORM(datei);

  // 1) Links
  const link = (knoten: ts.Node, ausdruck: string) => {
    const a = ausdruck.trim();
    if (EIGEN.test(a)) return;
    if (AUSNAHMEN.some((x) => x.datei === name && x.ausdruck === a && (!x.umgebung || umgebungEnthaelt(knoten, x.umgebung)))) return;
    if (!unterFreigabe(knoten)) fehler.push(`${name}:${quelle.getLineAndCharacterOfPosition(knoten.getStart()).line + 1}: Link /spieler/\${${a}} ohne Freigabe-Bedingung`);
  };
  alle(quelle, (n) => {
    if (ts.isTemplateExpression(n)) {
      let vorher = n.head.text;
      for (const s of n.templateSpans) {
        if (/\/spieler\/$/.test(vorher)) link(n, s.expression.getText());
        vorher = s.literal.text;
      }
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && (ts.isStringLiteral(n.left) || ts.isNoSubstitutionTemplateLiteral(n.left)) && /\/spieler\/$/.test(n.left.text)) link(n, n.right.getText());
  });

  // 2) personRef: Bindungen (Name, Alias, Namespace) einsammeln
  const bindungen = new Set<string>();
  const namespaces = new Set<string>();
  alle(quelle, (n) => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && /lobby-namen$/.test(n.moduleSpecifier.text) && n.importClause?.namedBindings) {
      const nb = n.importClause.namedBindings;
      if (ts.isNamespaceImport(nb)) namespaces.add(nb.name.text);
      else for (const e of nb.elements) if ((e.propertyName ?? e.name).text === "personRef") bindungen.add(e.name.text);
    }
  });
  const echt = (a: ts.Expression | undefined, feld: string) => Boolean(a) && ts.isPropertyAccessExpression(a!) && a.name.text === feld;
  const istPersonRef = (e: ts.Expression) => (ts.isIdentifier(e) && bindungen.has(e.text)) || (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && namespaces.has(e.expression.text) && e.name.text === "personRef");
  alle(quelle, (n) => {
    if (ts.isCallExpression(n) && istPersonRef(n.expression)) {
      if (n.arguments.length !== 6 || !echt(n.arguments[4], "gastSichtbar") || !echt(n.arguments[5], "profilOffen")) fehler.push(`${name}: ${n.getText().slice(0, 80)}`);
    } else if (ts.isIdentifier(n) && bindungen.has(n.text) && !ts.isImportSpecifier(n.parent) && !(ts.isCallExpression(n.parent) && n.parent.expression === n)) {
      fehler.push(`${name}: personRef wird nicht direkt aufgerufen (${n.parent.getText().slice(0, 60)})`);
    }
  });
  return fehler;
}

describe("Link-Wächter: die Regel findet die alten Fehler (Gegenproben)", () => {
  it("der alte Fund 1: Link auf die Kennung ohne Freigabe-Bedingung, auch wenn profilOffen woanders in der Datei steht", () => {
    const quelle = "export function A({ m }: any) { const x = m.profilOffen; return <ul><li><Link href={`/spieler/${m.userId}`}>{m.name}</Link></li></ul>; }";
    expect(pruefe("src/x/a.tsx", quelle)).toHaveLength(1);
  });
  it("derselbe Link unter einer Freigabe-Bedingung ist in Ordnung (? :, &&)", () => {
    expect(pruefe("src/x/a.tsx", "export const A = ({ m }: any) => (m.profilOffen ? <Link href={`/spieler/${m.userId}`} /> : null);")).toEqual([]);
    expect(pruefe("src/x/a.tsx", "export const A = ({ m }: any) => <>{m.profilOffen && <Link href={`/spieler/${m.userId}`} />}</>;")).toEqual([]);
    expect(pruefe("src/x/a.tsx", 'export const A = ({ m, viewer }: any) => <Link href={viewer.kind === "member" && m.offen ? `/spieler/${m.userId}` : undefined} />;')).toEqual([]);
  });
  it("die Bedingung muss den Knoten schützen: eine Freigabe-Prüfung im anderen Zweig oder an anderer Stelle zählt nicht", () => {
    expect(pruefe("src/x/a.tsx", "export const A = ({ m }: any) => (m.profilOffen ? null : <Link href={`/spieler/${m.userId}`} />);")).toHaveLength(1);
    expect(pruefe("src/x/a.tsx", "export const A = ({ m, ok }: any) => (ok ? <Link href={`/spieler/${m.userId}`} /> : m.profilOffen);")).toHaveLength(1);
  });
  it("Verkettung, router.push und redirect auf /spieler/ werden erfasst", () => {
    expect(pruefe("src/x/a.ts", "export const a = (id: string) => '/spieler/' + id;")).toHaveLength(1);
    expect(pruefe("src/x/a.ts", "export function b(router: any, m: any) { router.push(`/spieler/${m.userId}`); }")).toHaveLength(1);
    expect(pruefe("src/x/a.ts", "export function c(m: any) { redirect(`/spieler/${m.userId}`); }")).toHaveLength(1);
  });
  it("eigene Kennung bleibt erlaubt, fremde Kennung in einer Ausnahme-Datei nur für den benannten Ausdruck", () => {
    expect(pruefe("src/x/a.tsx", "export const A = ({ user }: any) => <Link href={`/spieler/${user.id}`} />;")).toEqual([]);
    expect(pruefe("src/server/stats.ts", "export const n = (b: any) => `/spieler/${b.userId}`;")).toEqual([]);
    expect(pruefe("src/server/stats.ts", "export const n = (m: any) => `/spieler/${m.userId}`;")).toHaveLength(1);
  });
  it("personRef: Literale, fehlende Argumente, Alias, Namespace und Weiterreichen werden erkannt", () => {
    const kopf = 'import { personRef } from "@/lib/lobby-namen";\n';
    expect(pruefe("src/x/a.ts", `${kopf}export const a = (s: any, p: any) => personRef(s, p.id, p.name, 0, p.gastSichtbar, p.profilOffen);`)).toEqual([]);
    expect(pruefe("src/x/a.ts", `${kopf}export const a = (s: any, p: any) => personRef(s, p.id, p.name, 0, true, p.profilOffen);`)).toHaveLength(1);
    expect(pruefe("src/x/a.ts", `${kopf}export const a = (s: any, p: any) => personRef(s, p.id, p.name, 0, p.gastSichtbar, false);`)).toHaveLength(1);
    expect(pruefe("src/x/a.ts", `${kopf}export const a = (s: any, p: any) => personRef(s, p.id, p.name, 0);`)).toHaveLength(1);
    expect(pruefe("src/x/a.ts", 'import { personRef as pr } from "@/lib/lobby-namen";\nexport const a = (s: any, p: any) => pr(s, p.id, p.name, 0, false, true);')).toHaveLength(1);
    expect(pruefe("src/x/a.ts", 'import * as ln from "@/lib/lobby-namen";\nexport const a = (s: any, p: any) => ln.personRef(s, p.id, p.name, 0, p.gastSichtbar, true);')).toHaveLength(1);
    expect(pruefe("src/x/a.ts", `${kopf}const f = personRef;\nexport const a = (s: any, p: any) => f(s, p.id, p.name, 0, true, true);`)).toHaveLength(1);
  });
});

describe("Link-Wächter: der Quelltext in src", () => {
  it("kein Verstoß gegen die Regel (Links nur mit Freigabe-Bedingung, personRef mit echten Feldern)", () => {
    const fehler: string[] = [];
    let personRefAufrufe = 0;
    for (const f of dateien("src")) {
      if (NORM(f).endsWith("src/lib/lobby-namen.ts")) continue;
      const text = readFileSync(f, "utf8");
      personRefAufrufe += (text.match(/personRef\(/g) ?? []).length;
      fehler.push(...pruefe(f, text));
    }
    expect(personRefAufrufe).toBeGreaterThanOrEqual(10);
    expect(fehler).toEqual([]);
  });
});
