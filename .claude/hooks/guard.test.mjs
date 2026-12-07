// Tests fuer guard.mjs. Aufruf: node --test .claude/hooks/guard.test.mjs
import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("./guard.mjs", import.meta.url));

function run(input) {
  const r = spawnSync(process.execPath, [guard], { input, encoding: "utf8" });
  return { code: r.status, stderr: r.stderr };
}
const runCmd = (command) => run(JSON.stringify({ tool_name: "Bash", tool_input: { command } }));

const forbidden = [
  "rm -rf node_modules",
  "rm -r -f build",
  "rm -fr /tmp/x",
  "Remove-Item -Recurse -Force .\\dist",
  'bash -c "rm -rf dist"',
  "sh -c 'rm -rf dist'",
  "cd x && git push --force origin feat/x",
  "git push -f origin feat/x",
  "git push --force-with-lease origin feat/x",
  "git push origin +feat/x",
  "git push origin main",
  "git push origin HEAD:main",
  'bash -c "git push origin main"',
  'psql -c "DROP TABLE users"',
  'psql -c "TRUNCATE TABLE games"',
  "npx drizzle-kit push --url postgres://u:p@db.example.com:5432/soccaz",
  "npx prisma db push --schema prod",
];

const allowed = [
  "git push origin feat/x",
  "git push -u origin feat/loop-e1",
  "git status",
  "git log --oneline -3",
  "npm test",
  "rm notes.txt",
  "rm -f notes.txt",
  "git switch main",
  "git pull --ff-only origin main",
  "npx drizzle-kit push --url postgres://u:p@localhost:5433/soccaz_w1",
  "cat drizzle/0001_migration.sql # DROP TABLE old_table",
  "ls -la",
];

for (const cmd of forbidden) {
  test(`blockiert (Exit 2): ${cmd}`, () => {
    const r = runCmd(cmd);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /guard: BLOCKIERT/);
  });
}

for (const cmd of allowed) {
  test(`erlaubt (Exit 0): ${cmd}`, () => {
    assert.equal(runCmd(cmd).code, 0);
  });
}

test("leere Eingabe: Exit 0", () => assert.equal(run("").code, 0));
test("defektes JSON: Exit 0", () => assert.equal(run("{kaputt").code, 0));
test("JSON ohne command: Exit 0", () => assert.equal(run(JSON.stringify({ tool_input: {} })).code, 0));

// ---- Review-Fixes (Runde 1) ----

// 1) Text, der Muster nur ERWAEHNT, ist erlaubt (Quotes, Heredocs, echo/grep/cat/gh).
const mentionOnly = [
  'git commit -m "remove recursive deletes, rm -rf docs"',
  'git commit -m "docs: erklaert git push --force"',
  "git commit -F - <<EOF\nFix: dokumentiert git push --force-with-lease und rm -rf\nEOF",
  'echo "git push --force" > notes.txt',
  'grep -rn "rm -rf" docs',
  "cat <<EOF\nrm -rf x\nEOF",
  `gh pr create --title "t" --body "$(cat <<'EOF'\nEs gibt kein 'git push --force' und kein rm -rf, don't worry\nEOF\n)"`,
  "printf '%s' 'psql -c DROP TABLE users'",
  'echo "DROP TABLE users" # nur Text',
];
for (const cmd of mentionOnly) {
  test(`erlaubt (nur erwaehnt): ${cmd.split("\n")[0]}`, () => assert.equal(runCmd(cmd).code, 0));
}

// ... aber als Befehl ausgewertet bleibt es verboten.
const evaluated = [
  'eval "rm -rf x"',
  "echo $(rm -rf x)",
  "echo `rm -rf x`",
  'echo "$(git push --force origin feat/x)"',
  "bash -c \"sh -c 'rm -rf x'\"",
  "bash <<EOF\nrm -rf x\nEOF",
  'powershell -NoProfile -Command "Remove-Item -Recurse -Force dist"',
  "psql <<EOF\nDROP TABLE users;\nEOF",
];
for (const cmd of evaluated) {
  test(`blockiert (ausgewertet): ${cmd.split("\n")[0]}`, () => assert.equal(runCmd(cmd).code, 2));
}

// 2) git rm ist kein rm
for (const cmd of ["git rm -r src/old", "git rm -rf --cached x", "git -C sub rm -r dir"]) {
  test(`erlaubt (git rm): ${cmd}`, () => assert.equal(runCmd(cmd).code, 0));
}

// 3) Umgehung per Backslash / Pfad / Quotes
for (const cmd of [String.raw`\rm -rf x`, "/bin/rm -rf x", '"rm" -rf x', "sudo rm -r -f x", "ls | xargs rm -rf"]) {
  test(`blockiert (rm-Umweg): ${cmd}`, () => assert.equal(runCmd(cmd).code, 2));
}

// 4) git push --mirror / --all
for (const cmd of ["git push --mirror", "git push --all", "git push origin --all", "git push --mirror origin"]) {
  test(`blockiert (push mirror/all): ${cmd}`, () => {
    const r = runCmd(cmd);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /--mirror|--all/);
  });
}
test("erlaubt: Branch mit all im Namen", () => assert.equal(runCmd("git push origin feat/all-in-one").code, 0));

// ---- Review-Fixes 2 (Runde 3) ----

// S1) fail-closed bei internem Fehler / extremer Tiefe (kein Crash mit Exit 1)
test("S1: 5000x $( rm -rf x 5000x ) => Exit 2 (kein Crash)", () => {
  const cmd = "echo " + "$(".repeat(5000) + "rm -rf x" + ")".repeat(5000);
  const r = runCmd(cmd);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /blockiert/);
});
test("S1: 300x $( harmlos verschachtelt => Exit 2 (zu tief, fail-closed)", () => {
  assert.equal(runCmd("echo " + "$(".repeat(300) + "echo hi" + ")".repeat(300)).code, 2);
});
test("S1: 3x $( harmlos verschachtelt => Exit 0", () => {
  assert.equal(runCmd("echo $(echo $(echo $(echo hi)))").code, 0);
});
test("S1: leere/defekte Eingabe bleibt Exit 0", () => {
  assert.equal(run("").code, 0);
  assert.equal(run("nicht json").code, 0);
});

// R4) Tiefenueberschreitung wird nie stillschweigend erlaubt
function nest(n, inner) {
  let c = inner;
  for (let i = 0; i < n; i++) c = `bash -c ${JSON.stringify(c)}`;
  return c;
}
test("R4: 3-fach bash -c mit rm -rf => Exit 2", () => assert.equal(runCmd(nest(3, "rm -rf x")).code, 2));
test("R4: 6-fach bash -c mit rm -rf => Exit 2", () => {
  const r = runCmd(nest(6, "rm -rf x"));
  assert.equal(r.code, 2);
  assert.match(r.stderr, /verschachtelt|BLOCKIERT/);
});
test("R4: 10-fach bash -c mit rm -rf => Exit 2", () => assert.equal(runCmd(nest(10, "rm -rf x")).code, 2));
test("R4: 3-fach bash -c harmlos => Exit 0", () => assert.equal(runCmd(nest(3, "echo hi")).code, 0));

// R1) Shell-Schluesselwoerter / Gruppen
for (const cmd of [
  "if true; then rm -rf x; fi",
  "{ rm -rf x; }",
  "for f in a b; do rm -rf $f; done",
  "while true; do git push --force origin feat/x; done",
  "! rm -rf x",
]) {
  test(`R1 blockiert: ${cmd}`, () => assert.equal(runCmd(cmd).code, 2));
}
for (const cmd of ["if true; then echo ok; fi", "{ git status; }", "for f in a b; do echo $f; done", "if git diff --quiet; then rm notes.txt; fi"]) {
  test(`R1 erlaubt: ${cmd}`, () => assert.equal(runCmd(cmd).code, 0));
}

// R2) find -exec
for (const cmd of [
  "find . -name x -exec rm -rf {} +",
  String.raw`find . -exec rm -r {} \;`,
  "find . -execdir sh -c 'rm -rf \"$1\"' _ {} ';'",
]) {
  test(`R2 blockiert: ${cmd}`, () => assert.equal(runCmd(cmd).code, 2));
}
for (const cmd of ["find . -name x -exec echo {} +", String.raw`find . -name '*.log' -exec rm {} \;`, "find . -name x"]) {
  test(`R2 erlaubt: ${cmd}`, () => assert.equal(runCmd(cmd).code, 0));
}

// ------------------------------------------- Ausnahme: Backup-Repo des Wissensordners
// Echte temporaere git-Repos mit gesetzter Remote-URL; nur der Hook laeuft, es wird nie gepusht.

const WISSEN_URL = "https://github.com/alperkagan67/aga-os-wissen.git";
const FREMD_URL = "https://github.com/alperkagan67/soccaz.git";
const tmp = mkdtempSync(join(tmpdir(), "guard-")).replaceAll("\\", "/");
after(() => rmSync(tmp, { recursive: true, force: true }));

function repo(name, url, extra = []) {
  const dir = `${tmp}/${name}`;
  const git = (...a) => assert.equal(spawnSync("git", a).status, 0, a.join(" "));
  git("init", "-q", dir);
  git("-C", dir, "remote", "add", "origin", url);
  for (const [k, v] of extra) git("-C", dir, "config", "--add", k, v);
  return dir;
}
const wissen = repo("mit leer zeichen", WISSEN_URL);
const wissenSsh = repo("wissen-ssh", "git@github.com:alperkagan67/aga-os-wissen.git");
const socaz = repo("socaz", FREMD_URL);
const pushurl = repo("pushurl", WISSEN_URL, [["remote.origin.pushurl", FREMD_URL]]);
const zweiZiele = repo("zwei", WISSEN_URL, [["remote.origin.pushurl", WISSEN_URL], ["remote.origin.pushurl", FREMD_URL]]);
const umgeleitet = repo("umgeleitet", WISSEN_URL, [[`url.${FREMD_URL}.pushInsteadOf`, WISSEN_URL]]);
const aehnlich = repo("aehnlich", "https://github.com/alperkagan67/aga-os-wissen-x.git");

const runIn = (cwd, command) => run(JSON.stringify({ tool_name: "Bash", cwd, tool_input: { command } }));
const q = (dir) => `"${dir}"`;

const erlaubt = [
  [wissen, "git push"],
  [wissen, "git push -u origin main"],
  [wissen, "git push origin HEAD:main"],
  [wissen, "git push origin main"],
  [wissenSsh, "git push -u origin main"],
  [socaz, `cd ${q(wissen)} && git push -u origin main`],
  [socaz, `git -C ${q(wissen)} push -u origin main`],
  [wissen, 'git add -A && git commit -m "Notizen" && git push -u origin main'],
  [socaz, "git push"],
  [socaz, "git push -u origin feat/x"],
];

const gesperrt = [
  [socaz, "git push origin main"],
  [socaz, "git push -u origin main"],
  [aehnlich, "git push -u origin main"],
  [wissen, "git push --force"],
  [wissen, "git push -f origin main"],
  [wissen, "git push --force-with-lease"],
  [wissen, "git push origin +main"],
  [wissen, "git push --delete origin x"],
  [wissen, "git push -d origin x"],
  [wissen, "git push origin :x"],
  [wissen, "git push --prune origin"],
  [wissen, "git push --tags"],
  [wissen, "git push --mirror"],
  [socaz, `cd ${q(wissen)} && git -C ${q(socaz)} push origin main`],
  [socaz, `cd ${q(wissen)} && cd ${q(socaz)} && git push`],
  [socaz, `cd ${q(wissen)} && cd ${q(socaz)} && git push -u origin main`],
  [wissen, `git push ${FREMD_URL} main`],
  [wissen, "git push other main"],
  [pushurl, "git push"],
  [pushurl, "git push -u origin main"],
  [zweiZiele, "git push -u origin main"],
  [umgeleitet, "git push -u origin main"],
  [socaz, `D=${q(wissen)}; cd $D && git push -u origin main`],
  [wissen, 'cd "$(pwd)" && git push -u origin main'],
  [wissen, "cd `pwd` && git push -u origin main"],
  [wissen, "(git push -u origin main)"],
  [wissen, 'eval "git push -u origin main"'],
  [wissen, 'bash -c "git push -u origin main"'],
  [wissen, "pushd . && git push -u origin main"],
  [wissen, "./sync.sh && git push -u origin main"],
  [socaz, `cd ${q(wissen)}; git push -u origin main`],
  [socaz, `cd ${q(wissen)} || git push -u origin main`],
  [wissen, `git remote set-url origin ${FREMD_URL} && git push -u origin main`],
  [wissen, `git -c remote.origin.pushurl=${FREMD_URL} push -u origin main`],
  [wissen, `GIT_DIR=${q(socaz + "/.git")} git push -u origin main`],
  [wissen, `git -C ${q(socaz)} add -A && git push -u origin main`],
  [wissen, "git commit --amend --no-edit && git push"],
  [`${tmp}/fehlt`, "git push -u origin main"],
];

// Form ohne Ziel: git waehlt Remote und Refspecs aus der Config.
const mitConfig = (name, k, v) => repo(name, WISSEN_URL, [[k, v]]);
function aufBranch(name, key, value) {
  const dir = repo(name, WISSEN_URL);
  assert.equal(spawnSync("git", ["-C", dir, "symbolic-ref", "HEAD", "refs/heads/main"]).status, 0);
  assert.equal(spawnSync("git", ["-C", dir, "config", key, value]).status, 0);
  return dir;
}
erlaubt.push([aufBranch("remote-origin", "branch.main.remote", "origin"), "git push"]);
erlaubt.push([mitConfig("mirror-aus", "remote.origin.mirror", "false"), "git push"]);

gesperrt.push(
  [aufBranch("br-pushremote", "branch.main.pushRemote", "other"), "git push"],
  [aufBranch("br-remote", "branch.main.remote", "other"), "git push"],
  [mitConfig("pushdefault", "remote.pushDefault", "other"), "git push"],
  [mitConfig("refspec", "remote.origin.push", "+refs/heads/*:refs/heads/*"), "git push"],
  [mitConfig("mirror", "remote.origin.mirror", "true"), "git push"],
  [socaz, "cd C:x && git push -u origin main"],
  [wissen, "cd C: && git push -u origin main"],
  [wissen, `git -C ${q(wissen)} -C ${q(socaz)} push -u origin main`],
  [wissen, `git --git-dir=${q(socaz + "/.git")} push -u origin main`],
  [wissen, "env git push -u origin main"],
  [wissen, "command git push -u origin main"],
  [wissen, "git push --all"],
);

const lose = repo("loser-head", WISSEN_URL);
for (const a of [["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "x"], ["checkout", "-q", "--detach"]]) {
  assert.equal(spawnSync("git", ["-C", lose, ...a]).status, 0, a.join(" "));
}
erlaubt.push([mitConfig("default-simple", "push.default", "simple"), "git push"]);
gesperrt.push(
  [lose, "git push"],
  [mitConfig("default-matching", "push.default", "matching"), "git push"],
  [mitConfig("default-nothing", "push.default", "nothing"), "git push"],
);

for (const [cwd, cmd] of erlaubt) {
  test(`Wissen erlaubt: ${cmd.replaceAll(tmp, "<tmp>")} [${cwd.slice(tmp.length + 1)}]`, () => {
    assert.equal(runIn(cwd, cmd).code, 0);
  });
}
for (const [cwd, cmd] of gesperrt) {
  test(`Wissen gesperrt: ${cmd.replaceAll(tmp, "<tmp>")} [${cwd.slice(tmp.length + 1)}]`, () => {
    const r = runIn(cwd, cmd);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /guard: BLOCKIERT/);
  });
}
test("ohne cwd in der Hook-Eingabe keine Ausnahme", () => {
  assert.equal(runCmd("git push -u origin main").code, 2);
});
