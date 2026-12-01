import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

// scripts/backup-loop.sh: ein gescheiterter oder unvollständiger Dump darf NIE wie eine Sicherung aussehen (sonst spiegelt der Offsite-Lauf ihn und die Rotation räumt die guten weg).
// Das echte Skript läuft mit sh; pg_dump und psql sind Attrappen im PATH.
const SCRIPT = path.resolve("scripts/backup-loop.sh");
const hatSh = !spawnSync("sh", ["-c", "exit 0"]).error;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const KOMPLETT = `i=0; while [ $i -lt 400 ]; do echo "INSERT INTO beispiel VALUES ($i, 'abcdefghijklmnopqrstuvwxyz');"; i=$((i+1)); done
printf -- '--\\n-- PostgreSQL database dump complete\\n--\\n\\n\\\\unrestrict abc\\n\\n'`;

function lauf(pgDump: string, env: Record<string, string> = {}, vorher: (backups: string, zwischen: string) => void = () => {}, modus: "once" | "schleife" = "once") {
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
  vorher(backups, zwischen);
  // PATH erst in der Shell setzen (unter Windows wandelt cd+pwd den Pfad um)
  const r = spawnSync("sh", ["-c", 'PATH="$(cd "$1" && pwd):/usr/bin:/bin:$PATH"; export PATH; BACKUP_DIR="$(cd "$2" && pwd)"; export BACKUP_DIR; DUMP_TMP="$(cd "$4" && pwd)"; export DUMP_TMP; exec sh "$3" $5', "x", bin, backups, SCRIPT, zwischen, modus === "once" ? "once" : ""], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 60_000,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, files: readdirSync(backups).sort(), backups, zwischen, rest: readdirSync(zwischen).sort() };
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

  it("liegengebliebene Zwischendateien eines abgebrochenen Laufs werden entfernt (der Offsite-Lauf würde sie mitkopieren); frische bleiben", () => {
    const r = lauf(KOMPLETT, {}, (backups) => {
      const alt = new Date(Date.now() - 5 * 3_600_000);
      writeFileSync(path.join(backups, ".socaz-20260101-033000.sql.gz.part"), "rest");
      utimesSync(path.join(backups, ".socaz-20260101-033000.sql.gz.part"), alt, alt);
      writeFileSync(path.join(backups, ".socaz-gerade-eben.sql.part"), "laeuft vielleicht noch");
    });
    expect(r.code, r.out).toBe(0);
    expect(existsSync(path.join(r.backups, ".socaz-20260101-033000.sql.gz.part"))).toBe(false);
    expect(existsSync(path.join(r.backups, ".socaz-gerade-eben.sql.part"))).toBe(true);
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
      const rest = path.join(zwischen, ".socaz-20260101-033000-1.sql.part");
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
