// Tests fuer sleep.mjs. Aufruf: node --test .claude/hooks/sleep.test.mjs
// Der Hook laeuft nur mit simulierter Eingabe (stdin), es wird nie wirklich geschlafen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const hookDatei = fileURLToPath(new URL("./sleep.mjs", import.meta.url));

function hook(eingabe, { tool = "Bash" } = {}) {
  const input = typeof eingabe === "string" && eingabe.startsWith("RAW:") ? eingabe.slice(4) : JSON.stringify({ tool_name: tool, tool_input: eingabe });
  const r = spawnSync(process.execPath, [hookDatei], { input, encoding: "utf8", timeout: 20_000 });
  return { code: r.status, stderr: r.stderr };
}
const blockiert = (command, opts) => {
  const r = hook({ command }, opts);
  assert.equal(r.code, 2, `nicht blockiert: ${command}`);
  assert.match(r.stderr, /sleep: BLOCKIERT/);
  assert.match(r.stderr, /run_in_background/, "die Meldung nennt den richtigen Weg");
  assert.match(r.stderr, /Herzschlag/);
};
const erlaubt = (command, opts) => {
  const r = hook({ command }, opts);
  assert.equal(r.code, 0, `blockiert: ${command}\n${r.stderr}`);
};

test("sleep ueber 30 s im Vordergrund ist blockiert", () => {
  for (const c of ["sleep 31", "sleep 60", "sleep 420", "sleep 540", "sleep 30.5", "sleep infinity"]) blockiert(c);
});

test("Grenze: sleep 30 und kurze sleeps sind erlaubt", () => {
  for (const c of ["sleep 30", "sleep 1", "sleep 2", "sleep 0.5", "sleep 29.9", "sleep 15 15"]) erlaubt(c);
});

test("mehrere Argumente und Suffixe werden addiert", () => {
  blockiert("sleep 20 20");
  blockiert("sleep 1m");
  blockiert("sleep 2m 5s");
  blockiert("sleep 1h");
  blockiert("sleep 1d");
  erlaubt("sleep 30s");
  erlaubt("sleep 0.5m");
  blockiert("sleep 0.6m");
});

test("in Ketten, Schleifen und Unterbefehlen", () => {
  blockiert("gh pr checks 12 && sleep 120");
  blockiert("npm test; sleep 90; gh pr view 12");
  blockiert("gh pr checks 12 || sleep 60");
  blockiert("echo a | sleep 60");
  blockiert("for i in 1 2 3; do sleep 60; done");
  blockiert("while true; do gh pr checks 12; sleep 45; done");
  blockiert("x=$(sleep 120; echo ok)");
  blockiert("( sleep 100 )");
  blockiert("echo start\nsleep 100\necho ende");
  blockiert("nohup sleep 100");
  blockiert("timeout 600 sleep 100".replace("timeout 600 ", "exec "));
});

// Verschaerft (Auftrag): until/while mit sleep wartet ohne Ende und ist jetzt gesperrt; die Zaehlschleife (for) bleibt erlaubt.
test("kurze sleeps: Zaehlschleife erlaubt, until/while-Schleife im Vordergrund gesperrt", () => {
  blockiert("until curl -s http://127.0.0.1:3104/anmelden; do sleep 2; done");
  erlaubt("for i in $(seq 1 45); do sleep 2; c=$(curl -s -o /dev/null -w \"%{http_code}\" http://x); [ \"$c\" = 200 ] && break; done");
  blockiert("while ! test -f ready; do sleep 5; done");
});

test("Windows und PowerShell: Start-Sleep, sleep -Seconds, timeout /t, ping", () => {
  blockiert("Start-Sleep -Seconds 60", { tool: "PowerShell" });
  blockiert("start-sleep -s 61", { tool: "PowerShell" });
  blockiert("Start-Sleep 90", { tool: "PowerShell" });
  blockiert("Start-Sleep -Milliseconds 60000", { tool: "PowerShell" });
  blockiert("Get-Date; Start-Sleep -Seconds 120; Get-Date", { tool: "PowerShell" });
  blockiert('powershell -Command "Start-Sleep -Seconds 120"');
  blockiert("sleep -Seconds 120", { tool: "PowerShell" });
  blockiert("timeout /t 60");
  blockiert("timeout /t 60 /nobreak");
  blockiert("timeout /t -1");
  blockiert("ping -n 61 127.0.0.1");
  erlaubt("Start-Sleep -Seconds 5", { tool: "PowerShell" });
  erlaubt("Start-Sleep -Milliseconds 500", { tool: "PowerShell" });
  erlaubt("Start-Sleep 30", { tool: "PowerShell" });
  erlaubt("timeout /t 10");
  erlaubt("ping -n 3 127.0.0.1");
});

test("nicht pruefbare Dauer (Variable) ist blockiert, weil sie beliebig lang sein kann", () => {
  blockiert("sleep $N");
  blockiert('sleep "$WARTEZEIT"');
  blockiert("Start-Sleep -Seconds $n", { tool: "PowerShell" });
});

test("im Hintergrund ist alles erlaubt (run_in_background) und ein & direkt hinter dem sleep", () => {
  for (const command of ["sleep 420", "sleep 60 && gh pr checks 12", "Start-Sleep -Seconds 120", "timeout /t 60"]) {
    const r = hook({ command, run_in_background: true });
    assert.equal(r.code, 0, `im Hintergrund blockiert: ${command}`);
  }
  assert.equal(hook({ command: "sleep 420", run_in_background: false }).code, 2, "run_in_background false zaehlt als Vordergrund");
  erlaubt("sleep 120 &");
  blockiert("sleep 120 && echo ok");
});

test("keine Fehlalarme: Namen, Pfade und andere Befehle", () => {
  for (const c of [
    "git add .claude/hooks/sleep.mjs",
    "node .claude/hooks/sleep.mjs",
    "node --test .claude/hooks/sleep.test.mjs",
    "git switch -c chore/sleep-hook",
    "cat sleep-hook.txt",
    "timeout 590 npx playwright test tests/e2e/a.spec.ts",
    "timeout 300 npm test",
    "hc send t2s 'der Hook sperrt langes Warten'",
    "echo hallo",
    "gh pr checks 12",
    "ls -la",
  ]) erlaubt(c);
});

test("fail-open: kaputte oder leere Eingabe, fehlender Befehl, anderes Werkzeug-Format ergeben Exit 0", () => {
  assert.equal(hook("RAW:").code, 0);
  assert.equal(hook("RAW:kein json").code, 0);
  assert.equal(hook("RAW:{").code, 0);
  assert.equal(hook("RAW:null").code, 0);
  assert.equal(hook({}).code, 0);
  assert.equal(hook({ command: "" }).code, 0);
  assert.equal(hook({ command: 42 }).code, 0);
  assert.equal(hook("RAW:[]").code, 0);
});

test("Umleitungen und Kommentare hinter dem sleep zaehlen nicht zur Dauer", () => {
  erlaubt("sleep 5 >/dev/null");
  erlaubt("sleep 5 > /dev/null 2>&1");
  erlaubt("sleep 5 2>&1");
  erlaubt("sleep 5 # kurz");
  erlaubt("sleep 5 < /dev/null");
  erlaubt("sleep 29 2>/dev/null");
  blockiert("sleep 60 >/dev/null");
  blockiert("sleep 60 # kurz");
  blockiert("sleep 60 2>&1");
  blockiert("sleep 31 > log.txt");
  blockiert("sleep 60 &>/dev/null");
  erlaubt("sleep 5 &>/dev/null");
});

test("die Meldung enthaelt den Befehl nicht (er kann Zugangsdaten enthalten), auch nicht bei nicht pruefbarer Dauer", () => {
  for (const command of ["echo geheim123; sleep 100", "TOKEN=geheim123; sleep $geheim123", "sleep $geheim123", 'sleep "$geheim123"']) {
    const r = hook({ command });
    assert.equal(r.code, 2, command);
    assert.doesNotMatch(r.stderr, /geheim123/, `Befehlstext in der Meldung: ${command}`);
  }
});

test("mehrere sleeps in einer Kette werden einzeln geprueft (Trennzeichen werden nicht verbraucht)", () => {
  blockiert("sleep 5; sleep 40");
  blockiert("sleep 5 && sleep 50");
  blockiert("sleep 5\nsleep 50");
  blockiert("sleep 5 || sleep 50");
  blockiert("sleep 5 | sleep 50");
  blockiert("sleep 1; sleep 1; sleep 100");
  blockiert("(sleep 2); (sleep 100)");
  blockiert("sleep 5 & sleep 100");
  erlaubt("sleep 5; sleep 5");
  erlaubt("sleep 5 && sleep 5 && sleep 5");
  erlaubt("sleep 5\nsleep 5");
  erlaubt("sleep 20 & sleep 20");
});

// ---- Zweite Pruefung: Warte-Befehle und Warteschleifen (die sleep-Pruefung oben ist unveraendert) ----
const NL = String.fromCharCode(10);
const BS = String.fromCharCode(92);
const imHintergrundErlaubt = (c) => assert.equal(hook({ command: c, run_in_background: true }).code, 0, `im Hintergrund blockiert: ${c}`);
const gesperrtNurImVordergrund = (befehle, opts) => {
  for (const c of befehle) {
    blockiert(c, opts);
    imHintergrundErlaubt(c);
  }
};

for (const [name, befehle] of [
  ["gh pr checks --watch", ["gh pr checks 12 --watch", "gh pr checks --watch", "gh pr checks 12 --fail-fast --watch --interval 10", "cd x && gh pr checks 12 --watch", "GH_PAGER= gh pr checks 12 --watch", "timeout 600 gh pr checks 12 --watch", "gh pr checks $(gh pr view --json number -q .number) --watch", "gh pr checks 12 2>&1 --watch", "gh -R o/r pr checks 12 --watch", "gh pr -R o/r checks 12 --watch"]],
  ["gh run watch", ["gh run watch", "gh run watch 123 --exit-status", "gh pr view 12; gh run watch 123", "gh --repo=o/r run watch", "if gh run watch 123; then echo ok; fi", "if ! gh run watch 123 --exit-status; then echo rot; fi", "! gh run watch 123", "if true; then :; elif gh pr checks 12 --watch; then :; fi", "while gh run watch; do break; done", "gh run watch &>log", "gh run watch > log 2>&1"]],
  ["wait-on", ["npx wait-on http://127.0.0.1:3104", "npx --yes wait-on tcp:3104", "wait-on file:ready", "./node_modules/.bin/wait-on x"]],
  ["tail -f", ["tail -f dev.log", "tail -F dev.log", "tail -fn 20 dev.log", "tail -n 20 -f dev.log", "tail --follow dev.log", "echo x; tail -f dev.log | grep Fehler", "/usr/bin/tail -f dev.log", `C:${BS}tools${BS}tail.exe -f dev.log`, "x=1; ! tail -f dev.log"]],
  ["hc wait", ["hc wait t38", "hc wait --output fertig t38", "hc wait t38 --timeout 600", "hc wait --children any", "hc.exe wait t38", "hc --json wait t38"]],
]) {
  test(`${name}: im Vordergrund blockiert, im Hintergrund erlaubt`, () => gesperrtNurImVordergrund(befehle));
}

test("until/while mit sleep: Bash und PowerShell, auch verschachtelt und mit inneren Klammern", () => {
  gesperrtNurImVordergrund([
    "until curl -s http://127.0.0.1:3104/anmelden; do sleep 2; done",
    `until gh pr view 12 --json state | grep -q MERGED${NL}do${NL}  sleep 20${NL}done`,
    "cd x && while true; do date; sleep 1; done",
    "until a; do for i in 1 2; do echo $i; done; sleep 2; done",
    "while true; do while read -r z; do echo $z; done < f; sleep 3; done",
    "until x; do sleep 2; done &>log",
    "until x; do sleep 2; done > log 2>&1",
  ]);
  gesperrtNurImVordergrund(["while (-not (Test-Path ready)) { Start-Sleep -Seconds 2 }", "do { Start-Sleep 5 } until (Test-Path ready)", "while ($true) { if (Test-Path ready) { break }; Start-Sleep 2 }", "do { try { Get-Item x } catch { }; Start-Sleep 2 } while ($true)"], { tool: "PowerShell" });
});

test("im Hintergrund der Shell: &, auch nach Umleitungen und fuer Gruppen", () => {
  for (const c of ["gh run watch 123 &", "gh run watch > log 2>&1 &", "tail -f dev.log >log 2>&1 &", "npx wait-on x &>log &", "until x; do sleep 2; done &", "until x; do sleep 2; done > log 2>&1 &", "(until x; do sleep 2; done) &", "(until x; do sleep 2; done) > log 2>&1 &", "{ gh run watch; echo fertig; } &", "{ until x; do sleep 2; done; } &"]) erlaubt(c);
  blockiert("(until x; do sleep 2; done) && echo ok");
  blockiert("(echo a) & gh run watch");
});

test("ausgefuehrte Zitate werden geprueft, mit welchen Schaltern auch immer", () => {
  for (const c of ["bash -c 'gh run watch 123'", "bash -euo pipefail -c 'until x; do sleep 2; done'", "/usr/bin/bash -lc 'tail -f x'", "sh -c 'npx wait-on x'", "ssh host 'tail -f /var/log/x'", "eval 'gh run watch'", 'echo "Stand: $(gh run watch 123)"']) blockiert(c);
  for (const c of ['powershell "gh run watch"', 'powershell -NoProfile "while ($true) { Start-Sleep 2 }"', "Invoke-Expression 'gh run watch'", "iex 'tail -f x'", `C:${BS}Windows${BS}System32${BS}WindowsPowerShell${BS}v1.0${BS}powershell.exe -Command "gh run watch"`]) blockiert(c, { tool: "PowerShell" });
  erlaubt("bash -c 'echo hallo'");
});

test("zitierte Texte, Heredoc-Ruempfe und Here-Strings sind Daten", () => {
  for (const c of [
    "grep -E 'a|wait-on' package.json",
    "grep -E \"x|tail -f\" datei",
    "hc send t3j 'Regel: nie; gh run watch (auch nicht tail -f)'",
    "git commit -m 'Hook: sperrt auch; gh pr checks --watch'",
    `git commit -m "Betreff${NL}${NL}tail -f ist gesperrt"`,
    `cat > probe.sh <<'EOF'${NL}until curl x; do sleep 2; done${NL}tail -f log${NL}EOF`,
    `node - <<EOF${NL}gh run watch${NL}EOF${NL}echo fertig`,
    `cat <<-ENDE > x.md${NL}\tnpx wait-on x${NL}\tENDE`,
    `cat <<${BS}EOF > x${NL}tail -f y${NL}EOF`,
    `cat <<'END-OF' > x${NL}gh run watch${NL}END-OF`,
    "printf '%s' 'tail -f' # gh run watch",
  ]) erlaubt(c);
  erlaubt(`$text = @'${NL}gh run watch${NL}tail -f x${NL}'@${NL}Write-Output $text`, { tool: "PowerShell" });
});

test("ein vermeintlicher Heredoc ohne Endzeile verwirft nichts; daneben wird weiter geprueft", () => {
  for (const c of [
    `echo a <<NIE${NL}gh run watch`,
    `x=$((1<<y))${NL}tail -f x`,
    `echo "siehe <<ENDE"${NL}gh run watch${NL}ENDE`,
    `grep '<<EOF' datei${NL}gh run watch`,
    `cat <<'EOF' > x${NL}nur Text${NL}EOF${NL}tail -f x`,
    "echo 'harmlos'; gh run watch",
    `echo don${BS}'t; gh run watch`,
  ]) blockiert(c);
});

test("aehnliche harmlose Befehle bleiben erlaubt", () => {
  for (const c of ["gh pr checks 12", "gh pr checks 12 --web", "gh -R o/r pr checks 12", "gh pr merge 12 --auto --squash --delete-branch", "gh run view 123 --exit-status", "gh run list --limit 5", "tail -n 20 dev.log", "tail -20 datei-f", "cat -f x | tail -5", "hc wait t38 --timeout 30", "hc wait --help", "hc --json read t38", "git commit -m 'Hook sperrt gh pr checks --watch'", "grep -n 'wait-on' package.json", "while read -r z; do echo \"$z\"; done < datei", "while read -r z; do echo \"$z\"; done < datei; sleep 3"]) erlaubt(c);
  erlaubt("while ($i -lt 3) { Write-Output @{ a = 1 }; $i++ }", { tool: "PowerShell" });
});
