import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Erstnutzer C (2026-12-06): jede Liste reicht die Freigabe der Person an personRef (gastSichtbar, profilOffen); kein Aufruf darf sie vergessen oder durch ein Literal ersetzen.
// Review F3: Prüfung über den TypeScript-Parser statt über Zeichenfolgen.
function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}
const lesen = (f: string) => ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const alle = (n: ts.Node, fn: (x: ts.Node) => void) => {
  fn(n);
  n.forEachChild((c) => alle(c, fn));
};
const NORM = (f: string) => f.split(path.sep).join("/");

/** Ein Argument ist "echt", wenn es eine Eigenschaft einer Abfragezeile liest (a.b) oder eine Variable ist; Literale und Verknüpfungen mit Literalen nicht. */
const echt = (a: ts.Expression | undefined, feld: string) => Boolean(a) && ts.isPropertyAccessExpression(a!) && a.name.text === feld;

// Ausdrücklich geprüfte Ausnahmen: Moderation (nur Plattform-Admins), die Profilseite selbst und die Mitteilung an die Person selbst (Abzeichen).
const AUSNAHMEN = ["src/app/admin/moderation/page.tsx", "src/app/spieler/[id]/page.tsx", "src/server/stats.ts"];

describe("Link-Wächter: personRef", () => {
  it("5. und 6. Argument jedes personRef-Aufrufs sind die Felder gastSichtbar und profilOffen einer Zeile (keine Literale)", () => {
    const fehler: string[] = [];
    let aufrufe = 0;
    for (const f of dateien("src")) {
      if (NORM(f).endsWith("src/lib/lobby-namen.ts")) continue;
      alle(lesen(f), (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "personRef") {
          aufrufe++;
          if (n.arguments.length !== 6 || !echt(n.arguments[4], "gastSichtbar") || !echt(n.arguments[5], "profilOffen")) fehler.push(`${NORM(f)}: ${n.getText().slice(0, 90)}`);
        }
      });
    }
    expect(aufrufe).toBeGreaterThanOrEqual(10);
    expect(fehler).toEqual([]);
  });

  it("jeder Link auf /spieler/<Kennung> einer fremden Person steht nur in Dateien, die die Freigabe prüfen; eigene Links (user.id) ausgenommen", () => {
    // Erlaubt sind nur Dateien, die profilOffen/gastSichtbar auswerten (Link-Bedingung) oder ausschließlich den eigenen Account verlinken.
    const verstoesse: string[] = [];
    for (const f of dateien("src")) {
      const text = readFileSync(f, "utf8");
      const quelle = lesen(f);
      alle(quelle, (n) => {
        if (!ts.isTemplateExpression(n) && !ts.isNoSubstitutionTemplateLiteral(n)) return;
        const t = n.getText();
        const m = /\/spieler\/\$\{([^}]+)\}/.exec(t);
        if (!m) return;
        const ausdruck = m[1].trim();
        if (/^(user|viewer|me|session\.user)\??\.id$/.test(ausdruck) || ausdruck === "userId" && /UserMenu/.test(f)) return; // eigener Account
        if (AUSNAHMEN.includes(NORM(f))) return;
        const freigabe = /profilOffen|gastSichtbar|\.offen\b|personRef|zeigtProfilfelder/.test(text);
        if (!freigabe) verstoesse.push(`${NORM(f)}: ${t.slice(0, 80)}`);
      });
    }
    expect(verstoesse).toEqual([]);
  });
});
