#!/usr/bin/env node
// hauptrepo.mjs - PreToolUse-Hook (Matcher: Bash|PowerShell), Lehre 34.
//
// Schuetzt den HAUPTORDNER des Repos (das Arbeitsverzeichnis mit dem echten .git-Ordner); Worktrees sind nicht betroffen.
// Blockiert dort: db:migrate, db:push, drizzle-kit migrate/push, scripts/migrate.mjs, Seed-Skripte und jeden Branchwechsel ausser nach main
// (auch -b -B -c -C --detach --orphan, gh pr checkout, git stash branch).
// Erlaubt bleiben: git checkout main, git switch main, git pull --ff-only, git checkout [<ref>] -- <datei>.
//
// Blockieren geht NUR mit EXIT-CODE 2 (Grund auf stderr). Leere oder defekte Eingabe: Exit 0. Interner Fehler: Exit 2.
//
// Arbeitsverzeichnis: cwd aus der Hook-Eingabe, dann cd/pushd/Set-Location im Befehl verfolgt, dazu git -C, --git-dir,
// --work-tree, npm --prefix. Ist unsicher, ob ein cd gelingt (Ziel fehlt, Variable, bedingte Ausfuehrung), gelten ALTES
// und NEUES Verzeichnis als moeglich; es wird blockiert, sobald eines davon der Hauptordner ist.
//
// Bekannte Grenzen (kein vollstaendiger Parser): Befehle ueber Variablen oder git-Aliase, Aufrufe aus node/python-Einzeilern
// oder anderen Skriptdateien (set-owner, import-venues, db-owner, convert-challenges), git pull/merge/rebase/reset/
// symbolic-ref und powershell -EncodedCommand werden nicht erkannt.

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_DEPTH = 6;
const WIN = process.platform === "win32";
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const WRAPPERS = new Set(["sudo", "doas", "env", "command", "builtin", "nohup", "time", "timeout", "exec", "xargs", "nice", "stdbuf", "corepack", "dotenv"]);
const WRAPPER_VALUES = { env: ["-u", "--unset"], sudo: ["-u", "-g"], timeout: ["-s", "--signal", "-k", "--kill-after"], nice: ["-n"], dotenv: ["-e", "-v", "-p"] };
const KEYWORDS = new Set(["if", "then", "else", "elif", "fi", "do", "done", "while", "until", "{", "}", "!"]);
const CD = new Set(["cd", "chdir", "set-location", "sl", "pushd", "push-location"]);
const POPD = new Set(["popd", "pop-location"]);

// ---------------------------------------------------------------- Zerlegung

/** Zerlegt Befehlstext in eine Folge aus {cmd}, {op} und {sub}. ps = PowerShell-Regeln (Backslash ist normales Zeichen). */
function parse(s, ps) {
  let i = 0;
  const len = s.length;
  const docs = []; // Heredocs: { words (Befehl, an dem << stand), body }
  function scan(close, d) {
    if (d > MAX_DEPTH) throw new Error("zu tief verschachtelt");
    const out = [];
    let words = [];
    let word = null;
    let pending = [];
    const endWord = () => {
      if (word !== null) words.push(word);
      word = null;
    };
    const endCmd = (op) => {
      endWord();
      if (words.length) out.push({ cmd: words, heredoc: "" });
      words = [];
      if (op) out.push({ op });
    };
    const substitution = (end) => out.push({ sub: scan(end, d + 1) });
    const esc = ps ? "`" : "\\";
    while (i < len) {
      const c = s[i];
      const n = s[i + 1];
      if (ps && c === "<" && n === "#") {
        const end = s.indexOf("#>", i + 2);
        i = end < 0 ? len : end + 2;
      } else if (ps && c === "@" && (n === "'" || n === '"') && /^\r?\n/.test(s.slice(i + 2, i + 4))) {
        // Here-String: reiner Text
        const end = s.indexOf("\n" + n + "@", i + 2);
        i = end < 0 ? len : end + 3;
        word ??= "";
      } else if (c === "'") {
        word ??= "";
        i++;
        for (;;) {
          while (i < len && s[i] !== "'") word += s[i++];
          i++;
          if (ps && s[i] === "'") word += s[i++];
          else break;
        }
      } else if (c === '"') {
        word ??= "";
        i++;
        while (i < len && s[i] !== '"') {
          if (s[i] === esc && i + 1 < len && (ps || '"\\$`\n'.includes(s[i + 1]))) {
            word += s[i + 1];
            i += 2;
          } else if (s[i] === "$" && s[i + 1] === "(") {
            i += 2;
            substitution(")");
          } else if (!ps && s[i] === "`") {
            i++;
            substitution("`");
          } else word += s[i++];
        }
        i++;
      } else if (c === esc) {
        if (n === "\n") i += 2;
        else if (n === "\r" && s[i + 2] === "\n") i += 3;
        else {
          word = (word ?? "") + (n ?? "");
          i += 2;
        }
      } else if (c === "$" && n === "(") {
        word ??= "";
        i += 2;
        substitution(")");
      } else if (!ps && c === "`") {
        i++;
        if (close === "`") {
          endCmd();
          return out;
        }
        word ??= "";
        substitution("`");
      } else if (c === ")" && close === ")") {
        i++;
        endCmd();
        return out;
      } else if (c === "#" && word === null) {
        while (i < len && s[i] !== "\n") i++;
      } else if (c === "\n") {
        endWord();
        endCmd(!words.length && ["&&", "||", "|"].includes(out[out.length - 1]?.op) ? undefined : ";");
        i++;
        for (const p of pending) {
          // Ohne Schlusszeile (auch "(( 1 << 2 ))") werden die Folgezeilen weiter als Befehle geprueft
          const closed = s.slice(i).split("\n").some((l) => (p.strip ? l.replace(/^\t+/, "") : l).replace(/\r$/, "") === p.delim);
          while (closed && i < len) {
            let j = s.indexOf("\n", i);
            if (j < 0) j = len;
            const line = s.slice(i, j);
            i = Math.min(j + 1, len);
            if ((p.strip ? line.replace(/^\t+/, "") : line).replace(/\r$/, "") === p.delim) break;
            p.body += line + "\n";
          }
        }
        pending = [];
      } else if (c === " " || c === "\t" || c === "\r") {
        endWord();
        i++;
      } else if ((c === "&" && n === "&") || (c === "|" && n === "|")) {
        endCmd(c + n);
        i += 2;
      } else if (c === ">" && n === "&") {
        word = (word ?? "") + ">&";
        i += 2;
      } else if (c === ";" || c === "|" || c === "&" || c === "(" || c === ")" || (ps && (c === "{" || c === "}"))) {
        endCmd(c);
        i++;
      } else if (!ps && s.startsWith("<<<", i)) {
        endWord();
        words.push("<<<");
        i += 3;
      } else if (!ps && c === "<" && n === "<") {
        i += 2;
        const strip = s[i] === "-";
        if (strip) i++;
        while (s[i] === " " || s[i] === "\t") i++;
        let delim = "";
        while (i < len && !/[\s;&|<>()]/.test(s[i])) {
          if (!"'\"\\".includes(s[i])) delim += s[i];
          i++;
        }
        endWord();
        const p = { delim, strip, words, body: "" };
        pending.push(p);
        docs.push(p);
      } else {
        word = (word ?? "") + c;
        i++;
      }
    }
    endCmd();
    return out;
  }
  const tokens = scan(null, 0);
  const attach = (list) => {
    for (const token of list) {
      if (token.sub) attach(token.sub);
      else if (token.cmd) for (const p of docs) if (p.words === token.cmd) token.heredoc += p.body;
    }
  };
  attach(tokens);
  return tokens;
}

// ------------------------------------------------------------ Verzeichnisse

const baseName = (t) => String(t).replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.(exe|cmd|ps1)$/, "");

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

function canonical(p) {
  let r = resolve(p);
  try {
    r = realpathSync.native(r);
  } catch {
    // Pfad fehlt: unveraendert vergleichen
  }
  return WIN ? r.toLowerCase() : r;
}

/** Hauptordner = Arbeitsverzeichnis mit dem .git-ORDNER; liegt der Hook in einem Worktree, wird er aus dessen .git-Datei bestimmt. */
function mainRoot() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const git = join(root, ".git");
  if (isDir(git) || !existsSync(git)) return canonical(root);
  const m = readFileSync(git, "utf8").match(/^gitdir:\s*(.+?)\s*$/m);
  return canonical(m ? resolve(root, m[1], "..", "..", "..") : root);
}

/** Absoluter Pfad aus einer Angabe im Befehl; null = nicht bestimmbar (Variable, "cd -" ...). */
function toPath(from, raw) {
  let p = raw.replace(/^(~|\$HOME|\$\{HOME\}|\$env:USERPROFILE)(?=$|[\\/])/i, () => homedir());
  if (p === "-" || /[$`*?]|%\w+%/.test(p)) return null;
  if (WIN) p = p.replace(/^\/(?:cygdrive\/)?([a-zA-Z])(?=$|\/)/, (_, d) => `${d.toUpperCase()}:/`);
  return resolve(from, p);
}

function inMain(dir, root) {
  let p = resolve(dir);
  for (;;) {
    if (existsSync(join(p, ".git"))) return canonical(p) === root && isDir(join(p, ".git"));
    const parent = dirname(p);
    if (parent === p) return false;
    p = parent;
  }
}

const MAX_DIRS = 32;
/** Zu viele Moeglichkeiten: als unsicher behandeln, also den Hauptordner annehmen. */
const begrenzt = (dirs, root) => (dirs.size > MAX_DIRS ? new Set([root]) : dirs);

/** Moegliche Verzeichnisse nach einem cd: gelingt es sicher, nur das Ziel; sonst altes und neues. */
function changeDir(dirs, target) {
  const out = new Set();
  for (const d of dirs) {
    const t = toPath(d, target);
    if (t === null) out.add(d);
    else if (isDir(t)) out.add(t);
    else out.add(d).add(t);
  }
  return out;
}

const apply = (dirs, raw) => (raw === undefined ? dirs : new Set([...dirs].map((d) => toPath(d, raw) ?? d)));

// ------------------------------------------------------------------ Pruefung

const HINT = "Im Hauptordner gesperrt. Im Worktree arbeiten (cd <Worktree> && <Befehl>, Pfad woertlich statt als Variable; neu: node scripts/worktree.mjs create).";
const QUIET = new Set(["-q", "--quiet", "--progress", "--no-progress"]);
/** Argumente ohne Umleitungen (2>&1, >log, > log): sie gehoeren nicht zum Befehl. */
function ohneUmleitung(args) {
  const out = [];
  for (let k = 0; k < args.length; k++) {
    if (/^(\d|&)?(>>?|<|<<<)$/.test(args[k])) k++;
    else if (!/^(\d|&)?(>|<)/.test(args[k])) out.push(args[k]);
  }
  return out;
}
const MIGRATE_FILE = /^migrate\.(mjs|cjs|js|mts|ts)$/i; // migrate-check.mjs bleibt erlaubt
const SEED_FILE = /(^|[-_.])seed([-_.].*)?\.(mjs|cjs|js|mts|ts)$/i;

function checkGit(args, dirs, root) {
  let k = 0;
  let gitDir;
  let at = dirs;
  for (; k < args.length; k++) {
    const a = args[k];
    if (a === "-C") at = apply(at, args[++k]);
    else if (a === "--work-tree") at = apply(at, args[++k]);
    else if (a.startsWith("--work-tree=")) at = apply(at, a.slice(12));
    else if (a === "--git-dir") gitDir = args[++k];
    else if (a.startsWith("--git-dir=")) gitDir = a.slice(10);
    else if (a === "-c" || a === "--namespace") k++;
    else if (!a.startsWith("-")) break;
  }
  const sub = args[k];
  const rest = ohneUmleitung(args.slice(k + 1));
  const isSwitch =
    sub === "switch" || sub === "checkout" || (sub === "stash" && rest[0] === "branch");
  if (!isSwitch) return null;
  const main =
    [...at].some((d) => inMain(d, root)) ||
    (gitDir !== undefined && [...at].some((d) => toPath(d, gitDir) !== null && canonical(toPath(d, gitDir)) === canonical(join(root, ".git"))));
  if (!main) return null;
  if (rest.includes("-h") || rest.includes("--help")) return null;
  const blocked = `Branchwechsel (git ${sub}). ${HINT} Erlaubt: git checkout main, git switch main, git checkout -- <datei>.`;
  if (sub === "stash") return blocked;
  const dashes = rest.indexOf("--");
  // "git checkout <branch> --" ohne Datei ist ein Branchwechsel
  if (sub === "checkout" && dashes >= 0 && dashes < rest.length - 1) {
    return rest.slice(0, dashes).some((a) => /^(-[a-zA-Z]*[bBd][a-zA-Z]*|--orphan.*|--detach)$/.test(a)) ? blocked : null;
  }
  const flags = rest.filter((a) => a.startsWith("-") && a !== "--" && !QUIET.has(a));
  const positional = rest.filter((a) => !a.startsWith("-"));
  return flags.length === 0 && positional.length === 1 && positional[0] === "main" ? null : blocked;
}

function checkDrizzle(args, dirs, root) {
  if (!args.some((a) => a === "migrate" || a === "push")) return null;
  return [...dirs].some((d) => inMain(d, root)) ? `drizzle-kit migrate/push. ${HINT}` : null;
}

function checkScript(args, dirs, root) {
  // "node --check <skript>" prueft nur die Syntax; nach dem Skriptnamen gehoert der Schalter dem Skript und schaltet nichts ab
  const script = args.findIndex((a) => !a.startsWith("-"));
  if (args.slice(0, script < 0 ? args.length : script).some((a) => a === "--check" || a === "-c")) return null;
  const run = args.findIndex((a) => a === "--run" || a.startsWith("--run="));
  if (run >= 0) {
    const name = args[run] === "--run" ? args[run + 1] : args[run].slice(6);
    return /^db:(migrate|push)$|seed/i.test(name ?? "") && [...dirs].some((d) => inMain(d, root)) ? `Skript ${name} (Datenbank). ${HINT}` : null;
  }
  const drizzle = args.findIndex((a) => /(^|[\\/])drizzle-kit([\\/]|$)/.test(a));
  if (drizzle >= 0) return checkDrizzle(args.slice(drizzle + 1), dirs, root);
  for (const a of args) {
    const file = a.replace(/\\/g, "/").split("/").pop();
    if (a.startsWith("-") || /\.test\.|(^|[\\/])tests[\\/]/.test(a)) continue;
    if (MIGRATE_FILE.test(file) && [...dirs].some((d) => inMain(d, root))) return `Migrations-Skript. ${HINT}`;
    if (!SEED_FILE.test(file)) continue;
    if ([...dirs].some((d) => inMain(d, root))) return `Seed-Skript. ${HINT}`;
  }
  return null;
}

/** "-c <text>" / "--call=<text>" bei npm exec und npx: der Text laeuft in einer Shell. */
function shellCall(args) {
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (a === "-c" || a === "--call") return args[k + 1] ?? "";
    if (a.startsWith("--call=")) return a.slice(7);
    if (!a.startsWith("-")) return undefined;
  }
  return undefined;
}

function checkPackageManager(name, args, dirs, root) {
  let at = dirs;
  const rest = [];
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (a === "--prefix" || a === "--dir" || a === "--cwd" || (a === "-C" && rest.length === 0)) at = apply(at, args[++k]);
    else if (/^--(prefix|dir|cwd)=/.test(a)) at = apply(at, a.slice(a.indexOf("=") + 1));
    else if (a === "--loglevel" || (name === "npm" && (a === "--workspace" || a === "-w"))) k++;
    else if (a === "--") continue;
    else if (a.startsWith("-") && rest.length === 0) continue;
    else rest.push(a);
  }
  const [first, ...more] = rest;
  if (first === undefined) return null;
  if (first === "exec" || first === "x" || first === "dlx") {
    const call = shellCall(more);
    if (call !== undefined) return run(call, false, new Set(at), root, 1);
  }
  if (first === "exec" || first === "x" || first === "dlx") return checkWords(more.filter((a) => a !== "--"), "", { dirs: at, root, ps: false, depth: 1 });
  if (baseName(first) === "drizzle-kit") return checkDrizzle(more, at, root);
  const isRun = ["run", "run-script", "rum", "urn"].includes(first);
  const script = isRun ? more.find((a) => !a.startsWith("-")) : name === "npm" ? undefined : first;
  if (script !== undefined && /^db:(migrate|push)$|seed/i.test(script) && [...at].some((d) => inMain(d, root))) {
    return `Skript ${script} (Datenbank). ${HINT}`;
  }
  return null;
}

/** PowerShell: "$x = befehl", "$x=befehl", "[string]$x += befehl" -> nur der Befehl. */
function ohneZuweisung(words) {
  let w = words;
  for (;;) {
      const m = w[0]?.match(/^(?:\[[^\]]*\])?\$[\w:{}.]+(?:([-+*\/]|\?\?)?=(.*))?$/s);
    if (!m) return w;
    let tail = m[2];
    let next = w.slice(1);
    if (tail === undefined) {
      const eq = next[0]?.match(/^(?:[-+*\/]|\?\?)?=(.*)$/s);
      if (!eq) return w;
      tail = eq[1];
      next = next.slice(1);
    }
    w = tail ? [tail, ...next] : next;
  }
}

/** Ein einfacher Befehl (Woerter) in den moeglichen Verzeichnissen ctx.dirs. */
function checkWords(words, heredoc, ctx) {
  let k = 0;
  while (k < words.length) {
    if (/^[A-Za-z_]\w*=/.test(words[k]) || KEYWORDS.has(words[k]) || words[k] === ".") k++;
    else if (WRAPPERS.has(baseName(words[k]))) {
      const wrapper = baseName(words[k]);
      k++;
      while (k < words.length && (words[k].startsWith("-") || /^\d+(\.\d+)?[smhd]?$/.test(words[k]) || /^[A-Za-z_]\w*=/.test(words[k]))) {
        k += WRAPPER_VALUES[wrapper]?.includes(words[k]) ? 2 : 1;
      }
    } else break;
  }
  if (k >= words.length) return null;
  const name = baseName(words[k]);
  const args = words.slice(k + 1);
  const { dirs, root, depth } = ctx;
  const nested = (text, ps) => run(text, ps, new Set(dirs), root, depth + 1);

  if (name === "git") return checkGit(args, dirs, root);
  if (name === "start-process" || name === "saps" || name === "start") {
    const at = args.findIndex((a) => /^-wo[a-z]*$/i.test(a));
    const rest = at < 0 ? args : args.filter((_, i) => i !== at && i !== at + 1);
    const inner = rest.filter((a) => !/^-/.test(a)).flatMap((a) => a.split(/[,\s]+/)).filter(Boolean);
    return inner.length ? checkWords(inner, "", { ...ctx, dirs: at < 0 ? dirs : apply(dirs, args[at + 1]), depth: depth + 1 }) : null;
  }
  if (name === "gh") {
    if (args[0] === "-R" || args[0] === "--repo") args.splice(0, 2);
    const co = (args[0] === "pr" && args[1] === "checkout") || args[0] === "co";
    return co && [...dirs].some((d) => inMain(d, root)) ? `Branchwechsel (gh pr checkout). ${HINT}` : null;
  }
  if (name === "npm" || name === "pnpm" || name === "yarn" || name === "bun") return checkPackageManager(name, args, dirs, root);
  if (name === "npx" || name === "bunx") {
    const call = shellCall(args);
    if (call !== undefined) return nested(call, false);
    let a = 0;
    while (a < args.length && args[a].startsWith("-")) a += args[a] === "-p" || args[a] === "--package" ? 2 : 1;
    return checkWords(args.slice(a), "", ctx);
  }
  if (name === "drizzle-kit" || name.startsWith("drizzle-kit@")) return checkDrizzle(args, dirs, root);
  if (name === "node" || name === "tsx" || name === "ts-node") return checkScript(args, dirs, root);
  if (SEED_FILE.test(name)) return checkScript([words[k]], dirs, root);
  if (SHELLS.has(name)) {
    const c = args.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
    if (c >= 0 && args[c + 1] !== undefined) return nested(args[c + 1], false);
    const h = args.indexOf("<<<");
    if (h >= 0 && args[h + 1] !== undefined) return nested(args[h + 1], false);
    return heredoc ? nested(heredoc, false) : null;
  }
  if (name === "eval" || name === "invoke-expression" || name === "iex") return nested(args.join(" "), ctx.ps);
  if (name === "powershell" || name === "pwsh") {
    const c = args.findIndex((a) => /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i.test(a));
    return c >= 0 ? nested(args.slice(c + 1).join(" "), true) : null;
  }
  if (name === "cmd") {
    const c = args.findIndex((a) => /^\/\/?c$/i.test(a));
    return c >= 0 ? nested(args.slice(c + 1).join(" "), true) : null;
  }
  return null;
}

/** Laeuft die Befehlsfolge ab und verfolgt dabei die moeglichen Arbeitsverzeichnisse. */
function walk(tokens, start, ctx) {
  const union = (a, b) => begrenzt(new Set([...a, ...b]), ctx.root);
  let dirs = start;
  let listStart = start;
  let conditional = false;
  let previous = ";";
  let before = null; // Verzeichnisse vor dem letzten cd (fuer "cd -")
  let beforeOr = null; // Stand vor "||": dessen Zweig kann auch ohne gelungenes cd laufen
  const subshells = [];
  const pushed = [];
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    if (token.sub) {
      const r = walk(token.sub, new Set(dirs), ctx);
      if (r) return r;
    } else if (token.op) {
      const op = token.op;
      if (op === "||") {
        beforeOr ??= dirs;
        dirs = union(listStart, dirs);
      } else if (op === ";" || op === "&") {
        if (beforeOr) dirs = conditional ? union(beforeOr, dirs) : beforeOr;
        beforeOr = null;
        if (conditional) dirs = union(listStart, dirs);
        listStart = dirs;
        conditional = false;
      } else if (op === "(") {
        subshells.push({ dirs, listStart, conditional, beforeOr, before });
        listStart = dirs;
        beforeOr = null;
        conditional = false;
      } else if (op === ")") {
        const s = subshells.pop();
        if (s) ({ dirs, listStart, conditional, beforeOr, before } = s);
      } else if (op === "{" || op === "}") conditional = true;
      previous = op;
    } else {
      const words = ctx.ps ? ohneZuweisung(token.cmd) : token.cmd;
      let k = 0;
      while (k < words.length && (KEYWORDS.has(words[k]) || /^[A-Za-z_]\w*=/.test(words[k]) || words[k] === "builtin" || words[k] === "command")) {
        if (["then", "else", "elif", "do"].includes(words[k])) conditional = true;
        k++;
      }
      const name = k < words.length ? baseName(words[k]) : "";
      if (CD.has(name) || name === "cd.." || POPD.has(name)) {
        let u = t + 1;
        while (u < tokens.length && !tokens[u].op) u++;
        const next = tokens[u]?.op;
        if (previous === "&&" || previous === "||") conditional = true;
        if (previous === "|" || next === "|" || next === "&") continue; // eigene Subshell: wirkt nicht weiter
        if (words[k + 1] === "-") [dirs, before] = [before ?? union(dirs, start), dirs];
        else if (POPD.has(name)) dirs = pushed.pop() ?? union(dirs, listStart);
        else {
          const all = ohneUmleitung(words.slice(k + 1));
          const named = all.findIndex((a) => /^-(path|literalpath|lp|pspath)$/i.test(a));
          // Parameter mit Wert ueberspringen, sonstige Schalter fallen weg ("-" allein = vorheriges Verzeichnis)
          const args =
            named >= 0
              ? [all[named + 1]]
              : all.filter((a, i) => !/^(-[A-Za-z]+(:.*)?|--|\/d)$/.test(a) && !/^-(erroraction|ea|warningaction|wa|errorvariable|ev|stackname)$/i.test(all[i - 1] ?? ""));
          if (name === "pushd" || name === "push-location") pushed.push(dirs);
          before = dirs;
          dirs = begrenzt(changeDir(dirs, name === "cd.." ? ".." : (args[0] ?? "~")), ctx.root);
        }
      } else {
        const r = checkWords(words, token.heredoc, { ...ctx, dirs });
        if (r) return r;
      }
    }
  }
  return null;
}

function run(text, ps, dirs, root, depth = 0) {
  if (depth > MAX_DEPTH) throw new Error("zu tief verschachtelt");
  return walk(parse(String(text), ps), dirs, { root, ps, depth });
}

// --------------------------------------------------------------------- main

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return 0;
  }
  const command = input?.tool_input?.command;
  if (typeof command !== "string" || !command) return 0;
  let reason;
  try {
    const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : process.cwd();
    reason = run(command, input.tool_name === "PowerShell", new Set([resolve(cwd)]), mainRoot());
  } catch {
    reason = "interner Fehler oder zu tiefe Verschachtelung beim Pruefen, Befehl blockiert.";
  }
  if (!reason) return 0;
  process.stderr.write(`hauptrepo: BLOCKIERT - ${reason}\n`); // ohne den Befehl: er kann Zugangsdaten enthalten
  return 2;
}

process.exit(main());
