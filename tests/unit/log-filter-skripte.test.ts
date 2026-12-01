import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { schwaerze } from "@/lib/log-filter";

// Abnahmen zum Log-Filter: Skripte unter scripts/ laufen im Container ohne den App-Filter, ihre Ausgabe ist Containerprotokoll. Dazu: Stacks als Text mit anderem Kopf.
const NAME = "MARKERNAME Mustermann";
const NETZ = 'import "./lib/sicherer-ausgang.mjs";';
// Ohne Netz, mit Grund: kein Datenbankzugriff (ci-gate: Wächter-Datei, nur CI; make-golden-v2: Testwerte) bzw. lokales Entwicklerwerkzeug, das nie im Container läuft (worktree*: eigene Schwärzung).
const OHNE_NETZ = ["ci-gate.mjs", "make-golden-v2.mjs", "worktree.mjs", "worktree.test.mjs", "staging-seed.d.mts"];
// Dürfen ihre Meldung ausgeben, mit Grund: kein Datenbankzugriff und nie im Container (apple-client-secret: eigene Meldungen zur Schlüsseldatei auf dem Betreiber-Rechner; worktree-cleanup: Entwicklerwerkzeug)
const EIGENE_AUSGABE = ["apple-client-secret.mjs", "worktree-cleanup.mjs"];
const BERUEHRT_DB = /from ["']pg["']|require\(["']pg["']\)|import\(["']pg["']\)|drizzle|DATABASE_URL|["'](?:@\/|\.\.\/src\/)(?:db|server)/;

const skripte = readdirSync("scripts").filter((f) => /\.(mjs|mts|ts|js)$/.test(f));
const lib = readdirSync("scripts/lib").filter((f) => /\.(mjs|mts|ts|js)$/.test(f)).map((f) => `lib/${f}`);
const mitDatenbank = skripte.filter((f) => !OHNE_NETZ.includes(f) && BERUEHRT_DB.test(readFileSync(`scripts/${f}`, "utf8")));

/** Stellen, an denen ein gefangener Fehler ungefiltert in eine Ausgabe geht. */
function roheAusgaben(code: string, datei: string): string[] {
  const quelle = ts.createSourceFile(datei, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const funde: string[] = [];
  const istAusgabe = (c: ts.CallExpression) => /^(console\.\w+|process\.(stdout|stderr)\.write|die)$/.test(c.expression.getText(quelle));
  function pruefe(knoten: ts.Node, fehler: Set<string>) {
    if (ts.isCallExpression(knoten) && knoten.expression.getText(quelle) === "sichereFehlerzeile") return; // gefiltert
    if (ts.isPropertyAccessExpression(knoten) && ["code", "name"].includes(knoten.name.text)) return; // Fehlercode und Klasse sind erlaubt
    if (ts.isIdentifier(knoten) && fehler.has(knoten.text) && !(ts.isPropertyAccessExpression(knoten.parent) && knoten.parent.name === knoten)) {
      funde.push(`${datei}:${quelle.getLineAndCharacterOfPosition(knoten.getStart(quelle)).line + 1} ${knoten.parent.getText(quelle).slice(0, 80)}`);
    }
    knoten.forEachChild((k) => pruefe(k, fehler));
  }
  function lauf(knoten: ts.Node, fehler: Set<string>) {
    let innen = fehler;
    if (ts.isCatchClause(knoten) && knoten.variableDeclaration) innen = new Set([...fehler, knoten.variableDeclaration.name.getText(quelle)]);
    if (ts.isCallExpression(knoten) && ts.isPropertyAccessExpression(knoten.expression) && knoten.expression.name.text === "catch") {
      const f = knoten.arguments[0];
      if (f && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && f.parameters[0]) innen = new Set([...fehler, f.parameters[0].name.getText(quelle)]);
      if (f && ts.isPropertyAccessExpression(f) && /^console\./.test(f.getText(quelle))) funde.push(`${datei}: .catch(${f.getText(quelle)})`);
    }
    if (ts.isCallExpression(knoten) && istAusgabe(knoten)) for (const a of knoten.arguments) pruefe(a, innen);
    knoten.forEachChild((k) => lauf(k, innen));
  }
  lauf(quelle, new Set());
  return funde;
}

describe("alle Skripte unter scripts/", () => {
  it("die Datenbank-Skripte sind erkannt (sonst prüft der Rest nichts)", () => {
    for (const f of ["migrate.mjs", "set-owner.mjs", "import-venues.mjs", "close-legacy-games.mjs", "legacy-balance-guard.mjs", "staging-seed.mjs", "db-roles.mjs", "restore-test.mjs"]) expect(mitDatenbank).toContain(f);
  });
  it.each(mitDatenbank)("%s lädt das Netz gegen rohe Fehler als ersten Import", (f) => {
    const erster = readFileSync(`scripts/${f}`, "utf8").split(/\r?\n/).find((l) => /^import[\s"']/.test(l));
    expect(erster, "erster Import").toContain(NETZ);
  });
  it.each([...skripte.filter((f) => !OHNE_NETZ.includes(f) && !EIGENE_AUSGABE.includes(f)), ...lib])("%s gibt keinen gefangenen Fehler ungefiltert aus", (f) => {
    expect(roheAusgaben(readFileSync(`scripts/${f}`, "utf8"), f)).toEqual([]);
  });
  it("die Ausnahmen berühren die Datenbank nicht", () => {
    for (const f of EIGENE_AUSGABE) expect(BERUEHRT_DB.test(readFileSync(`scripts/${f}`, "utf8")), f).toBe(false);
  });
  it("die Prüfung selbst erkennt die rohen Formen", () => {
    for (const roh of ["try{}catch(e){console.error(e)}", "try{}catch(e){console.error(e instanceof Error ? e.message : e)}", "p.catch((err) => console.log(`x ${err}`))", "p.catch(console.error)", "try{}catch(e){process.stderr.write(e.stack)}"]) expect(roheAusgaben(roh, "x.mjs").length, roh).toBeGreaterThan(0);
    expect(roheAusgaben("try{}catch(e){console.error('x', sichereFehlerzeile(e), e.code)}", "x.mjs")).toEqual([]);
  });
});

// Echte Läufe gegen eine scheiternde Datenbank (Attrappe, keine Verbindung)
describe("echter Lauf: kein Wert aus der Datenbank in der Ausgabe", () => {
  const url = "postgres://x@127.0.0.1:5433/soccaz_w4";
  it.each([
    ["migrate.mjs", [], {}],
    ["set-owner.mjs", ["--yes"], { OWNER_EMAIL: ["marker.person", "example.com"].join("@") }],
    ["import-venues.mjs", [], {}],
    ["legacy-balance-guard.mjs", [], {}],
    ["close-legacy-games.mjs", [], {}],
    ["venue-access-report.mjs", [], {}],
    ["report-tournaments-venue-access.mjs", [], {}],
  ])("%s: nur Klasse, Code, Constraint, Tabelle; Ende-Code ungleich 0", (skript, args, env) => {
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(resolve("tests/fixtures/pg-wirft.mjs")).href, `scripts/${skript}`, ...args], {
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "test", DATABASE_URL: url, ...env },
      timeout: 90_000,
    });
    const ausgabe = `${r.stdout}${r.stderr}`;
    expect(r.status, ausgabe).not.toBe(0);
    expect(ausgabe).toContain("code=23505");
    expect(ausgabe).toContain("constraint=users_email_unique");
    expect(ausgabe).not.toMatch(/marker|MARKERNAME|Mustermann/i);
    expect(ausgabe).not.toMatch(/params:|detail|Failed query|Failing row|could not create/i);
  }, 120_000);

  it("eigene Abbruchmeldungen bleiben lesbar (set-owner: unbekanntes Konto; Schutz der Seed-Skripte)", () => {
    const r = spawnSync(process.execPath, ["scripts/close-legacy-games.mjs"], { encoding: "utf8", env: { ...process.env, NODE_ENV: "production", DATABASE_URL: url }, timeout: 90_000 });
    expect(`${r.stdout}${r.stderr}`).toContain("Seed-Skripte laufen nie mit NODE_ENV=production");
  }, 120_000);
});

describe("Stack als Text: jede Kopfform verliert die Meldung", () => {
  const stellen = "\n    at lauf (/app/server.js:1:1)";
  it.each([
    ["pg (name 'error')", `error: invalid input syntax for type uuid: "${NAME}"`],
    ["Node mit Code", `TypeError [ERR_INVALID_ARG_TYPE]: Erhalten ${NAME}`],
    ["mit Vorsatz in derselben Zeile", `Abfrage kaputt: error: Wert "${NAME}" doppelt`],
    ["mehrzeilig", `DrizzleQueryError: erste Zeile\n${NAME}`],
  ])("%s", (_art, kopf) => {
    for (const text of [kopf, `${kopf}${stellen}`]) {
      const out = schwaerze(text);
      expect(out).not.toContain("MARKERNAME");
      expect(out).not.toContain("Mustermann");
      expect(out).toContain("[entfernt]");
    }
    expect(schwaerze(`${kopf}${stellen}`)).toContain(stellen);
  });
  it("eigene Angaben bleiben: gefilterte Fehlerzeile und JSON von onRequestError", () => {
    for (const s of ["DrizzleQueryError code=23505 constraint=users_email_unique", '{"level":"error","error":{"type":"DrizzleQueryError","code":"23505"}}', "[auth][error] CallbackRouteError"]) expect(schwaerze(s)).toBe(s);
  });
  it("Query ohne t= (code und state im Pfad) wird geschwärzt", () => {
    expect(schwaerze("GET /api/auth/callback/google?code=4abcXYZ&state=st4te weiter")).toBe("GET /api/auth/callback/google?[query] weiter");
  });
});
