import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Statische Textwächter für die Server-Entwürfe (kein Lauf gegen eine echte Umgebung). Die allgemeinen Regeln für scripts/entwurf prüft backup-entwurf.test.ts mit.
const lies = (f: string) => readFileSync(f, "utf8");
const skript = (n: string) => lies(`scripts/entwurf/${n}.sh.entwurf`);
const code = (t: string) => t.split("\n").filter((l) => !/^\s*#/.test(l));
const ALLE = ["server-vorpruefung", "env-vollstaendig", "update-mit-pruefung", "staging-pruefung"];

describe("Server-Entwürfe: gemeinsame Regeln", () => {
  it.each(ALLE)("%s: Trockenlauf als Standard, set +x, keine Adressen, IPs, Konten, Termine oder Pfade eines Rechners", (n) => {
    const t = skript(n);
    expect(t).toMatch(/^DRY_RUN="\$\{DRY_RUN:-1\}"$/m);
    expect(t).toMatch(/^set \+x/m);
    expect(code(t).join("\n")).not.toMatch(/set -[a-z]*x/);
    expect(t).not.toMatch(/https?:\/\/|\b\d{1,3}(\.\d{1,3}){3}\b|root@|\/home\/|C:\\|\b\d{1,2}\.\d{1,2}\.(20\d\d)?\b/);
  });

  it.each(ALLE)("%s: nichts Zerstörendes", (n) => {
    expect(code(skript(n)).join("\n")).not.toMatch(/\brm\b|\bdown\b|volume\s+rm|system\s+prune|git\s+(reset|clean|checkout|push)|--force(?!-recreate)|\bdropdb\b|\bDROP\b|\bmkfs\b|\bdd\s/);
  });
});

describe("env-vollstaendig: gibt nie einen Wert aus", () => {
  const t = skript("env-vollstaendig");
  it("keine Ausgabezeile nennt Wert, Beispielwert oder eine Zeile der Konfiguration", () => {
    const ausgaben = code(t).flatMap((l) => l.match(/\b(echo|printf)\b[^;]*/g) ?? []);
    expect(ausgaben.length).toBeGreaterThan(4);
    for (const a of ausgaben) expect(a, a).not.toMatch(/\$\{?(wert|beispiel|zeile)\b|\$\(wert_von/);
  });
  it("die Konfiguration wird nie als Ganzes ausgegeben oder eingebunden", () => {
    const c = code(t).join("\n");
    expect(c).not.toMatch(/\b(cat|source|head|tail|grep|sed)\b[^\n]*\$\{?KONFIG/);
    expect(c).not.toMatch(/^\s*\.\s+["']?\$\{?KONFIG/m);
    expect(c).not.toMatch(/\benv\b\s*$|printenv|set -o allexport|set -a\b/m);
  });
  it("im Trockenlauf endet das Skript, bevor die Konfiguration angefasst wird", () => {
    const c = code(t).join("\n");
    expect(c.indexOf('if [ "$DRY_RUN" != "0" ]')).toBeGreaterThan(0);
    expect(c.indexOf('if [ "$DRY_RUN" != "0" ]')).toBeLessThan(c.indexOf('"$KONFIG" ] ||'));
    expect(c.slice(0, c.indexOf('"$KONFIG" ] ||'))).not.toMatch(/(awk|wert_von|hat)\b[^\n]*"\$KONFIG"/);
  });
});

describe("update-mit-pruefung", () => {
  const t = skript("update-mit-pruefung");
  const c = code(t);
  it("alles Ändernde läuft über tu() (im Trockenlauf nur genannt)", () => {
    const aendernd = c.filter((l) => /\$COMPOSE\s+(up|exec)|git pull|\bcurl\b/.test(l));
    expect(aendernd.length).toBe(6);
    for (const l of aendernd) expect(l, l).toMatch(/^tu /);
  });
  it("Reihenfolge: Sicherung, Pull nur vorwärts, Neubau, Caddy, Sicherungsdienst, Gesundheit; Abbruch bei falschem Zweig, lokalen Änderungen oder fehlender Adresse", () => {
    const j = c.join("\n");
    const stellen = ["backup-loop.sh once", "git pull --ff-only", "up -d --build", "--force-recreate caddy", "--force-recreate backup", "/api/health"].map((s) => j.indexOf(s));
    expect(stellen.every((p) => p > 0)).toBe(true);
    expect([...stellen].sort((a, b) => a - b)).toEqual(stellen);
    for (const s of ["nicht auf main", "lokale Aenderungen", "Adresse nicht gesetzt"]) expect(j).toContain(s);
  });
});

describe("server-vorpruefung: Ports", () => {
  const t = skript("server-vorpruefung");
  it("Bindungen nur auf den Rechner selbst zählen nicht; ein Fehler von ss gilt nicht als bestanden; keine Zeilen von ss in der Ausgabe", () => {
    expect(t).toContain('liste="$(ss -ltnH)" || return 1');
    expect(t).toContain("$4 !~ /^(127\\.|\\[::1\\]:)/");
    expect(code(t).join("\n")).not.toMatch(/\bss\b[^\n]*\|\s*(grep|cat|tee)\b|echo[^\n]*\$\{?liste/);
  });
});

describe("update-mit-pruefung: Form der Adresse", () => {
  it("vor jedem Befehl: kein führender Bindestrich, keine Leerzeichen, nur verschlüsselt", () => {
    const j = code(skript("update-mit-pruefung")).join("\n");
    expect(j).toContain("-*|*[[:space:]]*)");
    expect(j).toContain('"${schema}://"?*)');
    expect(j.indexOf("unzulaessige Form")).toBeLessThan(j.indexOf("tu $COMPOSE exec"));
  });
});

describe("staging-pruefung", () => {
  const t = skript("staging-pruefung");
  const c = code(t).join("\n");
  it("ohne Zugangsdaten; nur Statuscodes und ein Antwortkopf, nie Inhalte", () => {
    expect(c).not.toMatch(/\s(-u|--user)\s|BASIC_AUTH|Authorization|--cookie|\.netrc/);
    expect(c).toContain("--output /dev/null");
    expect(c).toContain("*@*");
  });
  it("erwartet Zugangsschutz, offene Zustandsabfrage, abgewiesenen Webhook, geschützten Altpfad und noindex", () => {
    for (const s of ['401 "/"', '401 "/anmelden"', '200 "/api/health"', '400 "/api/stripe/webhook"', '401 "/api/webhooks/stripe"']) expect(c).toContain(s);
    expect(c).toContain("noindex");
  });
  it("im Trockenlauf geht nichts ins Netz: jeder curl-Aufruf steht hinter dem Trockenlauf-Ausstieg", () => {
    const funktion = c.slice(c.indexOf("erwarte() {"), c.indexOf('curl --silent'));
    expect(funktion).toContain('if [ "$DRY_RUN" != "0" ]');
    expect(funktion).toContain("return 0");
    const kopfzeile = c.indexOf('kopf="$(curl');
    expect(c.lastIndexOf("exit 0", kopfzeile)).toBeGreaterThan(c.lastIndexOf('if [ "$DRY_RUN" != "0" ]', kopfzeile));
  });
});

describe("Papier", () => {
  it("verweist auf das Runbook, nennt alle drei Entwürfe und keine Termine", () => {
    const d = lies("docs/design/hetzner-vorbereitung.md");
    expect(d).toContain("go-live-runbook.md");
    for (const n of ALLE) expect(d).toContain(`${n}.sh.entwurf`);
    expect(d).not.toMatch(/\b\d{1,2}\.\d{1,2}\.(20\d\d)?\b|https?:\/\//);
    expect(lies("docs/BETRIEB.md")).toContain("design/hetzner-vorbereitung.md");
    expect(d).toContain("`export NAME=…` wird nicht erkannt");
  });
});
