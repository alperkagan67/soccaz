// Tests fuer hauptrepo.mjs. Aufruf: node --test .claude/hooks/hauptrepo.test.mjs
// Der Hook laeuft nur mit simulierter Eingabe gegen eine Wegwerf-Ordnerstruktur (Kopie des Hooks in ein Schein-Repo).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const quelle = fileURLToPath(new URL("./hauptrepo.mjs", import.meta.url));
// Ordnernamen mit Leerzeichen, wie auf dem Rechner des Nutzers
const basis = mkdtempSync(join(tmpdir(), "haupt repo "));
const main = join(basis, "Neuer Ordner", "Projekt");
const wt = join(basis, "Neuer Ordner", "worktrees", "feat-x");
const fremd = join(basis, "anderes");
for (const d of [join(main, ".git", "worktrees", "feat-x"), join(main, ".claude", "hooks"), join(main, "scripts"), join(wt, ".claude", "hooks"), join(wt, "scripts"), join(fremd, ".git")]) mkdirSync(d, { recursive: true });
writeFileSync(join(wt, ".git"), `gitdir: ${join(main, ".git", "worktrees", "feat-x").replace(/\\/g, "/")}\n`);
copyFileSync(quelle, join(main, ".claude", "hooks", "hauptrepo.mjs"));
copyFileSync(quelle, join(wt, ".claude", "hooks", "hauptrepo.mjs"));
after(() => rmSync(basis, { recursive: true, force: true }));

const posix = (p) => p.replace(/\\/g, "/");
const M = posix(main);
const W = posix(wt);
const WEG = posix(join(basis, "Neuer Ordner", "worktrees", "entfernt"));

function hook(command, { cwd = main, tool = "Bash", von = main } = {}) {
  const r = spawnSync(process.execPath, [join(von, ".claude", "hooks", "hauptrepo.mjs")], {
    input: JSON.stringify({ tool_name: tool, cwd, tool_input: { command } }),
    encoding: "utf8",
    timeout: 20_000, // ein haengender Hook ist ein Fehler, kein endloser Test
  });
  return { code: r.status, stderr: r.stderr };
}
const blockiert = (command, opts) => {
  const r = hook(command, opts);
  assert.equal(r.code, 2, `nicht blockiert: ${command}`);
  assert.match(r.stderr, /hauptrepo: BLOCKIERT/);
};
const erlaubt = (command, opts) => {
  const r = hook(command, opts);
  assert.equal(r.code, 0, `blockiert: ${command}\n${r.stderr}`);
};

const IM_HAUPTORDNER_GESPERRT = [
  "npm run db:migrate",
  "npm run-script db:migrate",
  "npm run db:push",
  "pnpm db:migrate",
  "yarn run db:push",
  "npx drizzle-kit migrate",
  "npx --yes drizzle-kit push",
  "drizzle-kit push --force",
  "node --env-file=.env.local node_modules/drizzle-kit/bin.cjs migrate",
  "npm exec -- drizzle-kit migrate",
  "pnpm exec drizzle-kit push",
  "node --env-file=.env.local scripts/seed-demo.mjs",
  "npx tsx --env-file=.env.local scripts/seed-frontend.mts",
  "node scripts/staging-seed.mjs --yes",
  "NODE_ENV=development node scripts/seed-demo.mjs",
  "git checkout -b feat/neu",
  "git checkout -B feat/neu origin/main",
  "git checkout feat/andere",
  "git checkout origin/main",
  "git checkout --detach main",
  "git checkout -d",
  "git checkout --orphan leer",
  "git checkout -b feat/neu -- datei.ts",
  "git checkout -f main",
  "git checkout -",
  "git checkout .",
  "git switch feat/andere",
  "git switch -c feat/neu",
  "git switch -C feat/neu main",
  "git switch --create=feat/neu",
  "git switch --detach main",
  "git switch -",
  "git stash branch rettung",
  "gh pr checkout 12",
  "git -c core.autocrlf=false checkout -b x",
  "git status && git checkout -b x",
  "git checkout feat/andere --",
  "git switch -c x 2>&1 | tail -3",
  "git status; git switch -c x",
  "git status | cat\ngit switch -c x",
  "echo $(git checkout -b x)",
  'bash -c "git checkout -b x"',
  "bash <<EOF\ngit switch -c x\nEOF",
  'eval "npm run db:migrate"',
  'powershell -NoProfile -Command "git checkout -b x"',
  'cmd /c "npm run db:migrate"',
  "if true; then git switch -c x; fi",
  "timeout 60 npm run db:migrate",
  "npx drizzle-kit@latest push",
  "npm run db:migrate --prefix .",
];

// Funde des Security-Reviews zu PR 448
IM_HAUPTORDNER_GESPERRT.push(
  'grep x <<< "$v"\ngit switch -c y',
  'grep x <<< "$v"\nnpm run db:migrate',
  'grep x<<<abc\nnode scripts/seed-demo.mjs',
  'bash <<< "git switch -c y"',
  "(( 1 << 2 ))\ngit switch -c y",
  "node scripts/migrate.mjs",
  "node --env-file=.env.local scripts/migrate.mjs",
  "echo a\nnode ./scripts/migrate.mjs",
  "npm run -s db:migrate",
  "npm run --silent db:migrate",
  "npm run --if-present db:push",
  "npm --loglevel silent run db:migrate",
  "echo a\nnpm run -s db:migrate",
  "env -u FOO npm run db:migrate",
  "sudo -u root git switch -c x",
  "timeout --signal KILL 60 npm run db:migrate",
  "corepack pnpm db:migrate",
  "dotenv -e x -- npm run db:migrate",
  "gh -R o/r pr checkout 12",
);

// Delta-Review zu PR 448: --check hinter dem Skript schaltet nichts ab
IM_HAUPTORDNER_GESPERRT.push(
  "node scripts/migrate.mjs --check",
  "node scripts/seed-demo.mjs --check",
  "node --env-file=.env.local scripts/migrate.mjs -c",
  "node node_modules/drizzle-kit/bin.cjs migrate --check",
  "npx drizzle-kit migrate --check",
  "echo a\nnode scripts/migrate.mjs --check",
  "pnpm -w db:migrate",
  "pnpm -w run db:push",
);

const IM_HAUPTORDNER_ERLAUBT = [
  "node -c scripts/migrate.mjs",
  "node --env-file=.env.local --check scripts/seed-demo.mjs",
  "git status &&\ngit log -1",
  "node scripts/migrate-check.mjs",
  "node --check scripts/seed-demo.mjs",
  'grep x <<< "git switch -c y"',
  "cat <<EOF\ngit switch -c y\nEOF\ngit status",
  "npm run -s lint",
  "git checkout main",
  "git switch main",
  "git switch -q main",
  "git switch main > log.txt 2>&1",
  "git checkout main 2>/dev/null",
  "git checkout main --",
  "git pull --ff-only",
  "git pull --ff-only origin main",
  "git checkout -- src/datei.ts",
  "git checkout origin/main -- docs/x.md",
  "git switch --help",
  "git status",
  "git fetch origin",
  "git branch -D alt",
  "git worktree add ../x",
  "git stash",
  "node scripts/worktree.mjs create feat/x 3 --base origin/main",
  "npm test",
  "npm run dev -- -p 3100",
  "npm run db:generate",
  "npx drizzle-kit generate",
  "cat scripts/seed-demo.mjs",
  "grep -rn 'drizzle-kit migrate' docs",
  'git commit -m "docs: npm run db:migrate und git checkout -b erklaert"',
  "echo 'git switch -c x'",
  "cat <<EOF\ngit checkout -b x\nEOF",
  "node --test tests/unit/seed-guard.test.ts",
  "npx vitest run tests/unit/seed-scripts-guard.test.ts",
  "gh pr view 12",
];

for (const c of IM_HAUPTORDNER_GESPERRT) test(`gesperrt im Hauptordner: ${c}`, () => blockiert(c));
for (const c of IM_HAUPTORDNER_ERLAUBT) test(`erlaubt im Hauptordner: ${c}`, () => erlaubt(c));

const KERN = ["npm run db:migrate", "git checkout -b x", "node scripts/seed-demo.mjs", "npx drizzle-kit push"];

test("im Worktree und in einem fremden Repo ist alles erlaubt, auch wenn der Hook aus dem Worktree stammt", () => {
  for (const c of KERN) {
    erlaubt(c, { cwd: wt });
    erlaubt(c, { cwd: join(wt, "scripts") });
    erlaubt(c, { cwd: wt, von: wt });
    erlaubt(c, { cwd: fremd });
  }
});

test("Hauptordner wird auch erkannt: Unterverzeichnis, und mit dem Hook aus einem Worktree", () => {
  for (const c of KERN) {
    blockiert(c, { cwd: join(main, "scripts") });
    blockiert(c, { cwd: main, von: wt });
  }
});

test("cd: vom Worktree in den Hauptordner und zurueck (Pfade mit Leerzeichen)", () => {
  for (const c of KERN) {
    blockiert(`cd "${M}" && ${c}`, { cwd: wt });
    blockiert(`cd "${M}"; ${c}`, { cwd: wt });
    blockiert(`cd '${M}/scripts' && ${c}`, { cwd: wt });
    erlaubt(`cd "${W}" && ${c}`);
    erlaubt(`cd "${W}"; ${c}`);
    erlaubt(`cd "${W}" > /dev/null && ${c}`);
    erlaubt(`cd "${W}" || exit 1; ${c}`);
    erlaubt(`cd "${W}"\n${c}`);
  }
  erlaubt(`cd "${W}" && git branch --show-current && npm run db:migrate`);
  blockiert("cd ../../Projekt && npm run db:migrate", { cwd: join(wt) });
});

test("fehlgeschlagenes cd: der Befehl danach liefe im Hauptordner (Anlass der Regel)", () => {
  blockiert(`cd "${WEG}"; git checkout -b feat/neu`);
  blockiert(`cd "${WEG}" && git status; git checkout -b feat/neu`);
  blockiert(`cd "${WEG}" || echo fehlt; npm run db:migrate`);
  blockiert(`cd "${WEG}"\nnpm run db:migrate`);
  blockiert(`cd "${WEG}" && npm run db:migrate`);
  blockiert('cd "$WORKTREE" && npm run db:migrate');
  blockiert("cd - && npm run db:migrate");
});

test("bedingtes cd und Subshell: das alte Verzeichnis bleibt moeglich bzw. gilt wieder", () => {
  blockiert(`false && cd "${W}"; git checkout -b x`);
  blockiert(`test -d x && cd "${W}"; npm run db:migrate`);
  blockiert(`if test -d x; then cd "${W}"; fi; git checkout -b x`);
  blockiert(`(cd "${W}" && git status); git checkout -b x`);
  blockiert(`echo "$(cd "${W}" && pwd)"; git checkout -b x`);
  blockiert(`cd "${W}" | cat; git checkout -b x`);
  blockiert(`pushd "${W}" && popd && git checkout -b x`);
  erlaubt(`pushd "${W}" && git checkout -b x`);
  erlaubt(`(cd "${W}" && git checkout -b x)`);
});

test("git -C, --git-dir, --work-tree und npm --prefix", () => {
  blockiert(`git -C "${M}" checkout -b x`, { cwd: wt });
  blockiert(`git -C "${M}" switch feat/y`, { cwd: fremd });
  blockiert(`git -C "${M}/.." -C Projekt checkout -b x`, { cwd: wt });
  blockiert(`git --git-dir="${M}/.git" checkout feat/y`, { cwd: fremd });
  blockiert(`git --work-tree "${M}" switch -c x`, { cwd: wt });
  blockiert(`npm --prefix "${M}" run db:migrate`, { cwd: wt });
  blockiert(`pnpm --dir="${M}" db:push`, { cwd: wt });
  erlaubt(`git -C "${W}" checkout -b x`);
  erlaubt(`git -C "${M}" checkout main`, { cwd: wt });
  erlaubt(`git -C "${M}" status`, { cwd: wt });
  erlaubt(`npm --prefix "${W}" run db:migrate`);
});

test("Git-Bash-Pfadform /c/... (nur Windows)", { skip: process.platform !== "win32" }, () => {
  const m = M.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  blockiert(`cd "${m}" && npm run db:migrate`, { cwd: wt });
  blockiert(`git -C "${m}" checkout -b x`, { cwd: wt });
});

test("PowerShell: Set-Location, Backslash-Pfade, Aufrufoperator", () => {
  const ps = { tool: "PowerShell" };
  const imWt = { tool: "PowerShell", cwd: wt };
  blockiert("npm run db:migrate", ps);
  blockiert("git checkout -b x", ps);
  blockiert(`Set-Location "${main}"; npm run db:migrate`, imWt);
  blockiert(`Set-Location -Path '${main}'; git switch -c x`, imWt);
  blockiert(`cd "${main}\\scripts"; node seed-demo.mjs`, imWt);
  blockiert(`git -C "${main}" checkout -b x`, imWt);
  blockiert(`Set-Location "${WEG}"; git checkout -b x`, ps);
  blockiert('& "npm.cmd" run db:migrate', ps);
  blockiert(`if (Test-Path x) { Set-Location "${wt}" }; git checkout -b x`, ps);
  erlaubt(`Set-Location "${wt}"; npm run db:migrate`, ps);
  erlaubt("npm run db:migrate", imWt);
  erlaubt("git checkout main", ps);
  erlaubt("git commit -m @'\ngit checkout -b x\n'@", ps);
  erlaubt("Get-Content scripts\\seed-demo.mjs", ps);
});

test("PowerShell: Zuweisung vor dem Befehl, Start-Process, Backslash-Pfad zu migrate.mjs", () => {
  const ps = { tool: "PowerShell" };
  for (const c of [
    "$out = npm run db:migrate",
    "$null = git switch -c x",
    "$out=npm run db:migrate",
    "$out= git switch -c x",
    "$out =git switch -c x",
    "[string]$out = npm run -s db:migrate",
    "$a = $b = git switch -c x",
    "Write-Host a\n$out = npm run db:migrate",
    "node .\\scripts\\migrate.mjs",
    "node --env-file=.env.local scripts\\migrate.mjs",
    'Start-Process npm -ArgumentList "run","db:migrate"',
  ]) blockiert(c, ps);
  blockiert(`$null = Set-Location "${main}"; git switch -c x`, { tool: "PowerShell", cwd: wt });
  for (const c of ["$branch = git branch --show-current", "$x = 'npm run db:migrate'", "$env:CI = 1; npm test", "$out = npm run db:migrate-check"]) erlaubt(c, ps);
  erlaubt("$out = npm run db:migrate", { tool: "PowerShell", cwd: wt });
});

test("cd - und der Zweig nach || fuehren zurueck in den Hauptordner", () => {
  blockiert(`cd "${W}" && cd - && git switch -c x`);
  blockiert(`cd "${W}" && cd -\ngit switch -c x`);
  blockiert(`cd "${W}" && true || npm run db:migrate`);
  blockiert(`cd "${W}" || cd "${M}"; npm run db:migrate`);
  erlaubt(`cd "${W}" || exit 1; npm run db:migrate`);
  erlaubt(`cd "${M}" && cd - && git switch -c x`, { cwd: wt });
  blockiert(`(cd "${W}"; true || false); git switch -c x`); // "||" in der Subshell wirkt nicht nach aussen
  blockiert(`(cd "${W}" && cd /); cd -; git switch -c x`);
  erlaubt(`false || (cd "${W}"; git switch -c x)`); // das "||" davor gilt nicht in der Subshell
});

test("Zeilenumbruch nach || oder && setzt die Liste fort", () => {
  blockiert(`cd "${W}" &&\ntrue ||\nnpm run db:migrate`);
  blockiert(`cd "${W}" ||\necho fehlt ||\ngit switch -c x`);
  erlaubt(`cd "${W}" &&\nnpm run db:migrate`);
  erlaubt(`cd "${W}" ||\nexit 1\nnpm run db:migrate`);
});

test("Start-Process mit -WorkingDirectory", () => {
  blockiert(`Start-Process npm -ArgumentList "run","db:migrate" -WorkingDirectory "${main}"`, { tool: "PowerShell", cwd: wt });
  erlaubt(`Start-Process npm -ArgumentList "run","db:migrate" -WorkingDirectory "${wt}"`, { tool: "PowerShell" });
});

test("w1: PowerShell-Parameter vor dem Pfad bei Set-Location", () => {
  const imWt = { tool: "PowerShell", cwd: wt };
  blockiert(`Set-Location -ErrorAction Stop "${main}"; git switch -c x`, imWt);
  blockiert(`Set-Location -ea SilentlyContinue -Path "${main}"; npm run db:migrate`, imWt);
  blockiert(`Set-Location -PassThru -LiteralPath "${main}"; npm run db:migrate`, imWt);
  blockiert(`Set-Location -UnbekannterSchalter wert -Path "${main}"; git switch -c x`, imWt);
  erlaubt(`Set-Location -ErrorAction Stop "${wt}"; npm run db:migrate`, { tool: "PowerShell" });
});

test("w1: PowerShell-Blockkommentar mit Apostroph verschluckt nichts", () => {
  const ps = { tool: "PowerShell" };
  blockiert("<# don't #>\ngit switch -c x", ps);
  blockiert("<#\n Zeile mit ' und \"\n#>\nnpm run db:migrate", ps);
  erlaubt("<# git switch -c x #>\ngit status", ps);
});

test("w1: node --run, npm exec -c und npx -c", () => {
  blockiert("node --run db:migrate");
  blockiert("node --env-file=.env.local --run=db:push");
  blockiert('npm exec -c "drizzle-kit migrate"');
  blockiert('npm exec --call="drizzle-kit push"');
  blockiert('npx -c "drizzle-kit migrate"');
  blockiert('npx --yes --call "git switch -c x"');
  erlaubt("node --run lint");
  erlaubt('npx -c "drizzle-kit generate"');
  erlaubt("node --run db:migrate", { cwd: wt });
});

const schnell = (fn) => {
  const t = Date.now();
  fn();
  assert.ok(Date.now() - t < 8000, "zu langsam: " + (Date.now() - t) + " ms");
};

test("w1: viele cd auf fehlende Ziele: kein Haenger, der Befehl danach bleibt gesperrt", () => {
  const viele = Array.from({ length: 40 }, (_, i) => "cd fehlt" + i).join("; ");
  schnell(() => blockiert(viele + "; git switch -c x"));
  schnell(() => erlaubt(viele + "; git status"));
  schnell(() => blockiert(viele + "; git switch -c x", { cwd: wt })); // zu viele Moeglichkeiten: unsicher, also gesperrt
  schnell(() => erlaubt(viele + `; cd "${W}" && git switch -c x`));
});

test("w1: sehr lange Befehlsfolgen laufen in begrenzter Zeit", () => {
  schnell(() => blockiert("echo a;".repeat(4000) + "git switch -c x"));
  schnell(() => blockiert("(( 1 << 2 ))\n".repeat(1000) + "git switch -c x"));
});

test("die Sperrmeldung wiederholt den Befehl nicht (keine Zugangsdaten im Protokoll)", () => {
  const r = hook("DATABASE_URL=postgres://u:geheim123@db.example/x npm run db:migrate");
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.stderr, /geheim123|db\.example/);
});

test("leere oder defekte Eingabe: Exit 0; zu tiefe Verschachtelung: Exit 2", () => {
  const roh = (input) => spawnSync(process.execPath, [join(main, ".claude", "hooks", "hauptrepo.mjs")], { input, encoding: "utf8" }).status;
  assert.equal(roh(""), 0);
  assert.equal(roh("{kaputt"), 0);
  assert.equal(roh(JSON.stringify({ tool_input: {} })), 0);
  blockiert("echo " + "$(".repeat(300) + "echo hi" + ")".repeat(300));
});

test("settings.json: genau die drei PreToolUse-Hooks mit Matcher und Befehl, Skripte vorhanden, Sperren unveraendert", () => {
  const s = JSON.parse(readFileSync(new URL("../settings.json", import.meta.url), "utf8"));
  const befehl = (name) => `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${name}"`;
  assert.deepEqual(s.hooks.PreToolUse, [
    { matcher: "Bash", hooks: [{ type: "command", command: befehl("guard.mjs") }] },
    { matcher: "Bash|PowerShell", hooks: [{ type: "command", command: befehl("hauptrepo.mjs") }] },
    { matcher: "Bash|PowerShell", hooks: [{ type: "command", command: befehl("sleep.mjs") }] },
  ]);
  // ein eingetragener Hook ohne Skript wuerde nichts sperren
  for (const name of ["guard.mjs", "hauptrepo.mjs", "sleep.mjs"]) assert.ok(readFileSync(new URL(`./${name}`, import.meta.url), "utf8").length > 0, name);
  assert.deepEqual(s.permissions.deny, [
    "Bash(git push --force*)",
    "Bash(git push -f*)",
    "Bash(git push * --force*)",
    "Bash(git push origin main*)",
    "Bash(git reset --hard*)",
    "Bash(git clean -f*)",
    "Bash(rm -rf*)",
    "Read(./.env*)",
    "Read(**/.env.local)",
  ]);
});
