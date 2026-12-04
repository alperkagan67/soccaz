import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Testnutzer heißen `<Schlüssel>-<run>@test.local`, und `run` (tests/e2e/helpers.ts) ist für alle Specs desselben Workers gleich. Zwei Specs mit demselben
// Schlüssel benutzen darum dasselbe Konto: die spätere findet es schon eingerichtet vor und scheitert, obwohl jede Spec allein grün ist.
//
// Erfasst werden feste Zeichenketten bei newUser, newUserLook, seedUser, seedUserRole, seedAdmin, seedOwner, setupLobby (ergibt <Schlüssel>a und <Schlüssel>b)
// und bei devLogin mit `<Schlüssel>-${run}@…`; außerdem bei eigenen Helfern einer Spec, die ihren Parameter `key` an diese Funktionen weiterreichen
// (so entstand der Fall, der diesen Test veranlasst hat).
// NICHT erfassbar, hier hilft nur Sorgfalt (eigener Anfang je Datei):
// - zusammengesetzte Schlüssel (`l11n${nummer}`, `${key}adm`): der Wert entsteht erst zur Laufzeit,
// - eigene Helfer mit anderem Parameternamen oder eigener Adressbildung, Pfeilfunktionen, Helfer über mehrere Ebenen und die Helfer-Dateien (z. B. fuelleTeamNachName),
// - Adressen, die als Variable übergeben werden.
const FEST: [RegExp, (k: string) => string[]][] = [
  [/\b(?:newUser|newUserLook)\(\s*[\w.]+,\s*"([\w-]+)"/g, (k) => [k]],
  [/\b(?:seedUser|seedUserRole|seedAdmin|seedOwner)\(\s*"([\w-]+)"/g, (k) => [k]],
  [/\bsetupLobby\(\s*[\w.]+,\s*"([\w-]+)"/g, (k) => [`${k}a`, `${k}b`]],
  [/\bdevLogin\(\s*[\w.]+,\s*`([\w-]+)-\$\{run\}@/g, (k) => [k]],
];

/** Eigene Helfer einer Spec, die ihren Parameter `key` an die Funktionen oben weiterreichen: Name, Stelle des Parameters, angehängte Endungen. */
function eigeneHelfer(text: string): { name: string; stelle: number; endungen: string[] }[] {
  return [...text.matchAll(/\bfunction (\w+)\(([^)]*\bkey: string[^)]*)\)/g)].flatMap((f) => {
    const ende = text.indexOf("\n}", f.index);
    const rumpf = text.slice(f.index + f[0].length, ende < 0 ? undefined : ende);
    const endungen = new Set<string>();
    if (/\bsetupLobby\(\s*[\w.]+,\s*key\b/.test(rumpf)) for (const e of ["a", "b"]) endungen.add(e);
    if (/\b(?:newUser|newUserLook)\(\s*[\w.]+,\s*key\b|\b(?:seedUser|seedUserRole|seedAdmin|seedOwner)\(\s*key\b/.test(rumpf)) endungen.add("");
    for (const m of rumpf.matchAll(/\b(?:(?:newUser|newUserLook)\(\s*[\w.]+,|(?:seedUser|seedUserRole|seedAdmin|seedOwner)\()\s*`\$\{key\}([\w-]*)`/g)) endungen.add(m[1]);
    for (const m of rumpf.matchAll(/\bdevLogin\(\s*[\w.]+,\s*`\$\{key\}([\w-]*)-\$\{run\}@/g)) endungen.add(m[1]);
    const stelle = f[2].split(",").findIndex((x) => /^\s*key: string/.test(x));
    return endungen.size ? [{ name: f[1], stelle, endungen: [...endungen] }] : [];
  });
}

/** Schlüssel -> Specs, die ihn benutzen. */
function verwendungen(specs: Record<string, string>): Map<string, Set<string>> {
  const karte = new Map<string, Set<string>>();
  const merke = (k: string, datei: string) => karte.set(k, (karte.get(k) ?? new Set()).add(datei));
  for (const [datei, text] of Object.entries(specs)) {
    for (const [muster, ergibt] of FEST) for (const treffer of text.matchAll(muster)) for (const k of ergibt(treffer[1])) merke(k, datei);
    for (const h of eigeneHelfer(text))
      for (const aufruf of text.matchAll(new RegExp(`(?<!function )\\b${h.name}\\(([^()\\n]*)`, "g"))) {
        const wert = /^\s*"([\w-]+)"\s*$/.exec(aufruf[1].split(",")[h.stelle] ?? "")?.[1];
        if (wert) for (const e of h.endungen) merke(wert + e, datei);
      }
  }
  return karte;
}
const doppelt = (specs: Record<string, string>) =>
  [...verwendungen(specs)].filter(([, dateien]) => dateien.size > 1).map(([k, dateien]) => `${k}: ${[...dateien].sort().join(", ")}`);

const ORDNER = join("tests", "e2e");
const SPECS = Object.fromEntries(
  readdirSync(ORDNER, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".spec.ts"))
    .map((f) => [f.replaceAll("\\", "/"), readFileSync(join(ORDNER, f), "utf8")]),
);

describe("E2E-Testnutzer", () => {
  it("kein fester Schlüssel wird in zwei Specs benutzt", () => {
    expect(doppelt(SPECS)).toEqual([]);
  });

  it("Gegenprobe: Schlüssel, die ein eigener Helfer weiterreicht", () => {
    const mitHelfer = [
      "async function aufbauen(browser: Browser, key: string) {",
      "  await setupLobby(browser, key);",
      "  await seedOwner(`${key}adm`);",
      "}",
      'await aufbauen(browser, "lg");',
    ].join("\n");
    expect(doppelt({ "x.spec.ts": mitHelfer, "y.spec.ts": 'newUser(a, "lgb"); seedOwner("lgadm")' })).toEqual(["lgb: x.spec.ts, y.spec.ts", "lgadm: x.spec.ts, y.spec.ts"]);
  });

  it("die Suche läuft nicht leer", () => {
    expect(verwendungen(SPECS).size).toBeGreaterThan(300);
  });

  it("Gegenprobe: jede erfasste Schreibweise ergibt eine Kollision", () => {
    expect(doppelt({ "x.spec.ts": 'await setupLobby(browser, "lg");', "y.spec.ts": 'await newUser(a, "lga");' })).toEqual(["lga: x.spec.ts, y.spec.ts"]);
    for (const zeile of ['newUserLook(page, "k1")', 'seedUser("k1")', 'seedUserRole("k1", "admin")', 'seedAdmin("k1")', 'seedOwner("k1")', "devLogin(page, `k1-${run}@test.local`, name)"])
      expect(doppelt({ "x.spec.ts": 'newUser(page, "k1")', "y.spec.ts": zeile }), zeile).toHaveLength(1);
    expect(doppelt({ "x.spec.ts": 'newUser(a, "k1"); newUser(b, "k1")' }), "zweimal in derselben Datei zählt nicht").toEqual([]);
  });
});
