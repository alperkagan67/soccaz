import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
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

function lauf(pgDump: string, env: Record<string, string> = {}, vorher: (backups: string) => void = () => {}) {
  const root = mkdtempSync(path.join(tmpdir(), "backup-loop-"));
  dirs.push(root);
  const bin = path.join(root, "bin");
  const backups = path.join(root, "backups");
  mkdirSync(bin);
  mkdirSync(backups);
  const stub = (name: string, body: string) => {
    writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  stub("pg_dump", pgDump);
  stub("psql", `echo '{"format":1}'`);
  vorher(backups);
  // PATH erst in der Shell setzen (unter Windows wandelt cd+pwd den Pfad um)
  const r = spawnSync("sh", ["-c", 'PATH="$(cd "$1" && pwd):/usr/bin:/bin:$PATH"; export PATH; BACKUP_DIR="$(cd "$2" && pwd)"; export BACKUP_DIR; exec sh "$3" once', "x", bin, backups, SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 60_000,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, files: readdirSync(backups).sort(), backups };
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

describe("backup-loop.sh: Schleife", () => {
  it("kein 'pg_dump | gzip' (sh meldet dort nur den Status von gzip), und die Schleife übersteht einen Fehlschlag", () => {
    const sh = readFileSync(SCRIPT, "utf8").replace(/^\s*#.*$/gm, "");
    expect(sh).not.toMatch(/pg_dump[^\n]*\|\s*gzip/);
    expect(sh).toContain('do_backup || echo "[backup] naechster Versuch morgen"');
  });
});
