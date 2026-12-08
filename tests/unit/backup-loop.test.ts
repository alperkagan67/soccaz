import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

// scripts/backup-loop.sh: ein gescheiterter oder unvollständiger Dump darf NIE wie eine Sicherung aussehen (sonst spiegelt der Offsite-Lauf ihn und die Rotation räumt die guten weg).
// Das echte Skript läuft mit sh; pg_dump und psql sind Attrappen im PATH.
const SCRIPT = path.resolve("scripts/backup-loop.sh");
const hatSh = !spawnSync("sh", ["-c", "exit 0"]).error;
// Zeitgrenzen nur dieser Datei (Backlog 721): jeder Fall startet Dutzende Prozesse, und unter Last kostet unter Windows ein Prozessstart ein Vielfaches (gemessen: sh 25 ms, unter Last 1,5 s).
// Die 15 s aus vitest.config reichen dann nicht. Ein echter Hänger fällt weiter auf: das Skript wird nach LAUF_GRENZE_MS beendet (Exit null, Test rot). Die Zusicherungen bleiben unverändert.
const LAUF_GRENZE_MS = 90_000;
vi.setConfig({ testTimeout: 2 * LAUF_GRENZE_MS + 10_000 }); // ein Fall ruft das Skript bis zu zweimal auf
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const KOMPLETT = `i=0; while [ $i -lt 400 ]; do echo "INSERT INTO beispiel VALUES ($i, 'abcdefghijklmnopqrstuvwxyz');"; i=$((i+1)); done
printf -- '--\\n-- PostgreSQL database dump complete\\n--\\n\\n\\\\unrestrict abc\\n\\n'`;

function lauf(pgDump: string, env: Record<string, string> = {}, vorher: (backups: string, zwischen: string) => void = () => {}, modus: "once" | "schleife" = "once", extra: { stubs?: Record<string, string>; lebt?: string } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "backup-loop-"));
  dirs.push(root);
  const bin = path.join(root, "bin");
  const backups = path.join(root, "backups");
  mkdirSync(bin);
  mkdirSync(backups);
  const zwischen = path.join(root, "tmp"); // Ablage des ungepackten Dumps: ausserhalb des gespiegelten Ordners
  mkdirSync(zwischen);
  const stub = (name: string, body: string) => {
    writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  stub("pg_dump", pgDump);
  stub("psql", `echo '{"format":1}'`);
  if (modus === "schleife") {
    // genau ein Durchlauf: die Uhr steht auf der Sicherungszeit, das erste sleep danach beendet das Skript hart (ohne EXIT-trap)
    stub("date", 'case "$2" in +%H) echo 03 ;; +%M) echo 30 ;; *) exec /bin/date "$@" ;; esac');
    stub("sleep", "kill -9 $PPID");
  }
  for (const [name, body] of Object.entries(extra.stubs ?? {})) stub(name, body);
  vorher(backups, zwischen);
  // fremder, noch laufender Sicherungslauf: ein echter Prozess, dessen Nummer in seinen Zwischendateien steht
  const fremd = extra.lebt
    ? `/bin/sleep ${LAUF_GRENZE_MS / 1000} >/dev/null 2>&1 & p=$!; : > "$DUMP_TMP/.socaz-${extra.lebt}-$p.sql.part"; : > "$BACKUP_DIR/.socaz-${extra.lebt}-$p.sql.gz.part"; : > "$BACKUP_DIR/socaz-${extra.lebt}.manifest.json"; `
    : "";
  const start = Date.now();
  // PATH erst in der Shell setzen (unter Windows wandelt cd+pwd den Pfad um)
  const r = spawnSync("sh", ["-c", 'PATH="$(cd "$1" && pwd):/usr/bin:/bin:$PATH"; export PATH; BACKUP_DIR="$(cd "$2" && pwd)"; export BACKUP_DIR; DUMP_TMP="$(cd "$4" && pwd)"; export DUMP_TMP; ' + fremd + 'exec sh "$3" $5', "x", bin, backups, SCRIPT, zwischen, modus === "once" ? "once" : ""], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: LAUF_GRENZE_MS,
  });
  // den fremden Prozess wieder beenden (seine Nummer steht im Namen seines Rohdumps)
  for (const f of readdirSync(zwischen)) {
    const pid = extra.lebt && f.startsWith(`.socaz-${extra.lebt}-`) ? /-([0-9]+)[.]sql[.]part$/.exec(f)?.[1] : undefined;
    if (pid) spawnSync("sh", ["-c", `kill ${pid} 2>/dev/null`]);
  }
  return { code: r.status, out: `${r.stdout}${r.stderr}`, files: readdirSync(backups).sort(), backups, zwischen, rest: readdirSync(zwischen).sort(), ms: Date.now() - start };
}

const alteSicherung = (backups: string) => {
  const alt = new Date(Date.now() - 40 * 86_400_000);
  for (const f of ["socaz-20260101-033000.sql.gz", "socaz-20260101-033000.manifest.json"]) {
    writeFileSync(path.join(backups, f), "alt aber gut");
    utimesSync(path.join(backups, f), alt, alt);
  }
};
const ALT = ["socaz-20260101-033000.manifest.json", "socaz-20260101-033000.sql.gz"];

describe.skipIf(!hatSh)("backup-loop.sh once", () => {
  it("guter Dump: Exit 0, gepackte Sicherung mit Manifest, keine Zwischendateien; erst jetzt wird Altes weggeräumt", () => {
    const r = lauf(KOMPLETT, {}, alteSicherung);
    expect(r.code, r.out).toBe(0);
    expect(r.files).toHaveLength(2);
    const [manifest, dump] = r.files;
    expect(manifest).toMatch(/^socaz-\d{8}-\d{6}\.manifest\.json$/);
    expect(dump).toMatch(/^socaz-\d{8}-\d{6}\.sql\.gz$/);
    expect(gunzipSync(readFileSync(path.join(r.backups, dump))).toString()).toContain("-- PostgreSQL database dump complete");
  });

  it.each([
    ["pg_dump bricht sofort ab (falsche Client-Version)", `echo "pg_dump: error: aborting because of server version mismatch" >&2; exit 1`, "pg_dump ist fehlgeschlagen (Exit 1)"],
    ["pg_dump bricht mitten im Dump ab", `${KOMPLETT}\nexit 3`, "pg_dump ist fehlgeschlagen (Exit 3)"],
    ["Dump ohne Ende-Zeile (abgeschnitten, trotzdem Exit 0)", `i=0; while [ $i -lt 600 ]; do echo "INSERT INTO beispiel VALUES ($i, 'abcdefghijklmnopqrstuvwxyz');"; i=$((i+1)); done`, "unvollstaendig"],
    ["Dump viel zu klein", `printf -- '-- PostgreSQL database dump complete\\n'`, "zu klein"],
  ])("%s: Exit ungleich 0, laute Meldung, NICHTS bleibt liegen, alte gute Sicherung bleibt", (_name, pgDump, meldung) => {
    const r = lauf(pgDump, {}, alteSicherung);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toContain("[backup] FEHLGESCHLAGEN");
    expect(r.out).toContain(meldung);
    expect(r.files).toEqual(ALT);
    expect(r.out).not.toMatch(/\[backup\] .*socaz-\d{8}-\d{6}\.sql\.gz \(/);
  });

  it("Reste toter Läufe werden sofort entfernt: Zwischendateien und Manifeste ohne Sicherung (sonst spiegelt sie der Offsite-Lauf); Manifest mit Sicherung bleibt", () => {
    const r = lauf(KOMPLETT, {}, (backups, zwischen) => {
      writeFileSync(path.join(backups, ".socaz-20260101-050000-999999.sql.gz.part"), "rest");
      writeFileSync(path.join(zwischen, ".socaz-20260101-050000-999999.sql.part"), "rest");
      writeFileSync(path.join(backups, "socaz-20260101-050000.manifest.json"), "verwaist");
      writeFileSync(path.join(backups, "socaz-20260101-060000.manifest.json.part"), "halb");
      writeFileSync(path.join(backups, "socaz-20260101-070000.manifest.json"), "hat Sicherung");
      writeFileSync(path.join(backups, "socaz-20260101-070000.sql.gz"), "gut");
    });
    expect(r.code, r.out).toBe(0);
    expect(r.rest).toEqual([]);
    expect(r.files.filter((f) => f.includes("20260101"))).toEqual(["socaz-20260101-070000.manifest.json", "socaz-20260101-070000.sql.gz"]);
  });

  it("das Manifest einer vorhandenen Sicherung bleibt, auch bei umbenannten Dateien (Punkt im Namen) und anderen Formaten", () => {
    const behalten = ["socaz-20260204-000000.vor-pilot", "socaz-20260205-000000", "socaz-20260206-000000"];
    const r = lauf(KOMPLETT, {}, (backups) => {
      for (const [i, endung] of [".sql.gz", ".sql", ".dump"].entries()) {
        writeFileSync(path.join(backups, behalten[i] + endung), "gut");
        writeFileSync(path.join(backups, behalten[i] + ".manifest.json"), "gehoert dazu");
      }
      writeFileSync(path.join(backups, "socaz-20260207-000000.vor-pilot.manifest.json"), "ohne Sicherung");
    });
    expect(r.code, r.out).toBe(0);
    const alt = r.files.filter((f) => /socaz-2026020/.test(f));
    expect(alt).toEqual([behalten[0] + ".manifest.json", behalten[0] + ".sql.gz", behalten[1] + ".manifest.json", behalten[1] + ".sql", behalten[2] + ".dump", behalten[2] + ".manifest.json"]);
  });

  it("einem gleichzeitig laufenden zweiten Lauf wird nichts weggenommen", () => {
    const r = lauf(KOMPLETT, {}, () => {}, "once", { lebt: "20260101-080000" });
    expect(r.code, r.out).toBe(0);
    expect(r.files.filter((f) => f.includes("20260101-080000"))).toHaveLength(2); // Manifest und gepackte Zwischendatei
    expect(r.rest).toHaveLength(1);
  });

  it.each([
    ["Packen scheitert", 'case "$1" in -9) exit 1 ;; *) exec /bin/gzip "$@" ;; esac', "Packen ist fehlgeschlagen"],
    ["gepackte Datei beschädigt", 'case "$1" in -t) exit 1 ;; *) exec /bin/gzip "$@" ;; esac', "gepackte Datei ist beschaedigt"],
  ])("%s: laut, Exit 1, nichts bleibt", (_name, gzip, meldung) => {
    const r = lauf(KOMPLETT, {}, alteSicherung, "once", { stubs: { gzip } });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain(meldung);
    expect(r.files).toEqual(ALT);
    expect(r.rest).toEqual([]);
  });
});

// docker stop: der Container bekommt SIGINT; die Shell muss SOFORT reagieren (nicht erst nach dem laufenden Befehl), das Kind beenden und aufräumen.
describe.skipIf(!hatSh)("backup-loop.sh: Abbruch während eines langen Befehls", () => {
  // Signal erst, NACHDEM die Attrappe zum langen Befehl geworden ist (exec), wie beim echten pg_dump
  const haengt = `p=$PPID; (/bin/sleep 1; kill -INT $p) >/dev/null 2>&1 &
exec /bin/sleep 20`;
  it.each([
    ["pg_dump", `echo "teil von users"
${haengt}`, {}],
    ["gzip", KOMPLETT, { gzip: `case "$1" in -9) ${haengt} ;; *) exec /bin/gzip "$@" ;; esac` }],
    ["psql (Manifest)", KOMPLETT, { psql: haengt }],
  ])("während %s: Ende sofort mit 130, kein Kind läuft weiter, nichts bleibt liegen", (_name, pgDump, stubs) => {
    const r = lauf(pgDump, {}, alteSicherung, "once", { stubs });
    expect(r.code, r.out).toBe(130);
    expect(r.ms).toBeLessThan(10_000); // das Kind (20 s) wurde beendet, nicht abgewartet
    expect(r.files).toEqual(ALT);
    expect(r.rest).toEqual([]);
  });

  it("im Leerlauf (sleep der Schleife): Ende sofort mit 130", () => {
    const r = lauf(KOMPLETT, {}, () => {}, "schleife", { stubs: { date: 'case "$2" in +%H) echo 11 ;; +%M) echo 11 ;; *) exec /bin/date "$@" ;; esac', sleep: haengt } });
    expect(r.code, r.out).toBe(130);
    expect(r.ms).toBeLessThan(10_000);
  });
});

const GEHEIM = "geheim@beispiel.test";
const ENTWEDER = `i=0; while [ $i -lt 400 ]; do echo "INSERT INTO users VALUES ('${GEHEIM}', $i);"; i=$((i+1)); done`;
const inhalte = (dir: string) => readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "latin1")).join(String.fromCharCode(10));

describe.skipIf(!hatSh)("backup-loop.sh: ungepackter Dump (Personendaten)", () => {
  it("harter Abbruch (SIGKILL, kein Aufraeumen moeglich): im gespiegelten Ordner liegt kein Klartext; der gespiegelte Ordner bekommt ihn nie", () => {
    const r = lauf(`${ENTWEDER}
kill -9 $PPID`);
    expect(r.code).not.toBe(0);
    expect(inhalte(r.backups)).not.toContain(GEHEIM);
    expect(r.files.filter((f) => f.endsWith(".sql.part") || f.endsWith(".sql.gz"))).toEqual([]);
    expect(r.rest).toHaveLength(1); // der Rohdump liegt ausserhalb
    expect(inhalte(r.zwischen)).toContain(GEHEIM);
  });

  it("Abbruch per Signal: trap raeumt Rohdump, Zwischendatei und Manifest weg", () => {
    const r = lauf(`${ENTWEDER}
kill -TERM $PPID`, {}, alteSicherung);
    expect(r.code, r.out).not.toBe(0);
    expect(r.rest).toEqual([]);
    expect(r.files).toEqual(ALT);
  });

  it("nach Erfolg und nach Fehlschlag bleibt in der Zwischenablage nichts; alte Reste eines harten Abbruchs werden dort entfernt", () => {
    const r = lauf(KOMPLETT, {}, (_b, zwischen) => {
      const rest = path.join(zwischen, ".socaz-20260101-033000-999999.sql.part" /* sicher unbenutzte Prozessnummer: als root im Container lebt PID 1 */);
      writeFileSync(rest, "alter Rohdump");
      const alt = new Date(Date.now() - 5 * 3_600_000);
      utimesSync(rest, alt, alt);
    });
    expect(r.code, r.out).toBe(0);
    expect(r.rest).toEqual([]);
    expect(lauf(`${ENTWEDER}
exit 1`).rest).toEqual([]);
  });

  it.skipIf(process.platform === "win32")("Rechte: Rohdump nur fuer den Besitzer, die fertige Sicherung bleibt fuer den Spiegel-Auftrag lesbar", () => {
    // fd 3 = Kopie der Dump-Ausgabe: /proc/$$/fd/1 traefe in dash die umgelenkte Fehlerausgabe (unter Node ein Socket, 777) statt der Datei
    const r = lauf(`exec 3>&1
stat -L -c 'rechte=%a %F' /proc/self/fd/3 >&2
exec 3>&-
${KOMPLETT}`);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("rechte=600 regular"); // die Datei selbst, nicht eine Pipe
    const dump = r.files.find((f) => f.endsWith(".sql.gz"))!;
    expect(statSync(path.join(r.backups, dump)).mode & 0o044).toBe(0o044);
  });
});

describe.skipIf(!hatSh)("backup-loop.sh: Fehlschlag in der Schleife", () => {
  it("auch ohne Skriptende bleibt nichts liegen (keine Sicherung, kein Manifest, kein Rohdump); alte Sicherung bleibt", () => {
    const r = lauf(`${ENTWEDER}
exit 1`, {}, alteSicherung, "schleife");
    expect(r.out).toContain("[backup] FEHLGESCHLAGEN: pg_dump ist fehlgeschlagen (Exit 1)");
    expect(r.out).toContain("[backup] naechster Versuch morgen");
    expect(r.files).toEqual(ALT);
    expect(r.rest).toEqual([]);
  });
});

describe("backup-loop.sh: Schleife", () => {
  it("kein 'pg_dump | gzip' (sh meldet dort nur den Status von gzip), und die Schleife übersteht einen Fehlschlag", () => {
    const sh = readFileSync(SCRIPT, "utf8").replace(/^\s*#.*$/gm, "");
    expect(sh).not.toMatch(/pg_dump[^\n]*\|\s*gzip/);
    expect(sh).toContain('do_backup || echo "[backup] naechster Versuch morgen"');
  });
});
