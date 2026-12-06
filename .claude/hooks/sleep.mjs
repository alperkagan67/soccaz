#!/usr/bin/env node
// sleep.mjs - PreToolUse-Hook (Matcher: Bash|PowerShell).
//
// Anlass: Wer mit "sleep 420" im Vordergrund auf die CI wartet, ist taub; Nachrichten von Workern und vom Nutzer bleiben liegen.
// Blockiert werden Befehle, die im VORDERGRUND laenger als 30 Sekunden schlafen:
//   sleep N (Suffixe s m h d, Dezimalzahlen, mehrere Argumente werden addiert, "infinity"), auch in Ketten, Schleifen und Unterbefehlen;
//   Start-Sleep / sleep mit -Seconds, -s, -Milliseconds, -ms, Positionswert; timeout /t N (N ueber 30 oder -1); ping -n N (Schlafersatz, N ueber 31).
// Nicht pruefbare Dauer (sleep $N, sleep "$x") wird blockiert. Erlaubt: run_in_background = true, ein "&" direkt hinter dem sleep, sleeps bis 30 s.
//
// Blockieren geht NUR mit EXIT-CODE 2 (Grund auf stderr). Leere oder defekte Eingabe: Exit 0. Interner Fehler: Exit 0 (ein Warte-Hook darf nie die Arbeit sperren).
//
// Bekannte Grenzen (Textsuche, kein Parser): "sleep" nur an Befehlsstelle (nach Zeilenanfang, ; & | ( ) { oder do/then/else/exec/nohup/time/sudo/command/xargs);
// Schleifen mit vielen kurzen sleeps (for ... sleep 2) sind einzeln erlaubt; sleep in node/python-Einzeilern (setTimeout, time.sleep), Wait-Event und
// Befehle ueber Variablen oder Skriptdateien werden nicht erkannt. Beschreibt ein Text (echo, Commit-Nachricht) "sleep 60" an Befehlsstelle, wird blockiert:
// die Zahl anders schreiben.

// Zusaetzlich (zweite Pruefung unten): gh pr checks --watch, gh run watch, wait-on, tail -f/--follow, hc wait ohne --timeout bis 30 s und
// until/while-Schleifen mit sleep (auch kurzem). "gh pr merge --auto" und "gh run view --exit-status" warten selbst nicht und bleiben erlaubt.
// Nicht erkannt von der zweiten Pruefung: hc run (ohne --bg), hc events, Get-Content -Wait, for-Schleifen, Befehle ueber Variablen oder Skriptdateien.

import { readFileSync } from "node:fs";

const GRENZE = 30; // Sekunden
const BEFEHLSSTELLE = String.raw`(?:^|[;&|(){\n]|\b(?:do|then|else|exec|nohup|time|sudo|command|xargs)\s)\s*`;
const MULT = { "": 1, s: 1, m: 60, h: 3600, d: 86400 };

const HINWEIS =
  "Im Vordergrund warten blockiert die Rolle (taub fuer Nachrichten). Richtig: den Befehl mit run_in_background starten und auf die Benachrichtigung warten, " +
  "oder nicht warten und den Stand im naechsten Herzschlag pruefen (z. B. gh pr checks <nr>). Kurze sleeps bis 30 s sind erlaubt.";

/** Dauer in Sekunden aus den Argumenten eines sleep-Aufrufs; null = nicht pruefbar. */
function sekunden(args) {
  const teile = args
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.replace(/^["']+|["']+$/g, ""));
  let summe = 0;
  for (let i = 0; i < teile.length; i++) {
    const t = teile[i].toLowerCase();
    if (/^-(s|seconds)$/.test(t) || /^-(ms|milliseconds|m)$/.test(t)) {
      const wert = (teile[i + 1] ?? "").replace(/^["']+|["']+$/g, "");
      if (!/^\d+(\.\d+)?$/.test(wert)) return null;
      summe += /^-(s|seconds)$/.test(t) ? Number(wert) : Number(wert) / 1000;
      i++;
      continue;
    }
    if (t.startsWith("-")) continue; // andere Schalter (z. B. --help)
    if (t === "infinity" || t === "inf") return Infinity;
    const m = /^(\d+(?:\.\d+)?|\.\d+)([smhd]?)$/.exec(t);
    if (!m) return null; // Variable, Unterbefehl o. a.: nicht pruefbar
    summe += Number(m[1]) * MULT[m[2]];
  }
  return summe;
}

function pruefe(command) {
  const text = command.replace(/\r/g, "");
  // sleep an Befehlsstelle, Start-Sleep ueberall (auch in powershell -Command "..."); die Argumente reichen bis zum naechsten ; & | ) oder Zeilenende
  const re = new RegExp(`(?:${BEFEHLSSTELLE}sleep|(?<![\\w-])start-sleep)(?![\\w./-])([^;&|)\\n]*)(?=([;&|)\\n]?)(.?))`, "gi"); // Trennzeichen und Folgezeichen nur VORAUSSCHAUEN: der naechste sleep in einer Kette braucht sie als Befehlsstelle
  for (const m of text.matchAll(re)) {
    // Kommentar (" # ...") und Umleitungen (">/dev/null", "2>&1", "< datei") gehoeren nicht zur Dauer
    const args = (m[1] ?? "").replace(/(^|\s)#.*$/s, "").replace(/(^|\s)\d*[<>].*$/s, "").replace(/[<>].*$/s, "");
    const umleitung = /[<>]\s*$/.test(m[1] ?? "") || m[3] === ">"; // "2>&1" und "&>datei" sind keine Hintergrundmarke
    if (m[2] === "&" && m[3] !== "&" && !umleitung) continue; // "sleep 60 &": im Hintergrund der Shell
    if (args.trim() === "") continue;
    const s = sekunden(args);
    if (s === null) return `sleep mit nicht pruefbarer Dauer (Variable oder Ausdruck). ${HINWEIS}`;
    if (s > GRENZE) return `sleep ueber ${GRENZE} s im Vordergrund (${Number.isFinite(s) ? `${s} s` : "endlos"}). ${HINWEIS}`;
  }
  // Windows: timeout /t N
  for (const m of text.matchAll(/(?:^|[;&|(){\n]|\bdo\s)\s*timeout(?:\.exe)?\s+\/t\s+(-?\d+)/gi)) {
    const n = Number(m[1]);
    if (n === -1 || n > GRENZE) return `timeout /t ${n} wartet im Vordergrund. ${HINWEIS}`;
  }
  // Windows: ping als Schlafersatz (n Pings = n-1 Sekunden)
  for (const m of text.matchAll(/(?:^|[;&|(){\n]|\bdo\s)\s*ping(?:\.exe)?\s+(?:[^;&|)\n]*?\s)?-n\s+(\d+)/gi)) {
    if (Number(m[1]) - 1 > GRENZE) return `ping -n ${m[1]} als Warteschleife im Vordergrund. ${HINWEIS}`;
  }
  return null;
}

// ----------------------------------------------------------------------------------------------------------------------------------------------------
// Zweite, getrennte Pruefung: Befehle, die selbst warten oder folgen, und until/while-Schleifen mit sleep. Sie kann nur ZUSAETZLICH sperren;
// die sleep-Pruefung oben bleibt davon unberuehrt. Nur hier zaehlen zitierte Texte, Kommentare, Heredoc-Ruempfe und Umleitungen nicht mit.
// ----------------------------------------------------------------------------------------------------------------------------------------------------

const STELLE = String.raw`(?:^|[;&|(){\n]|(?<![^\s;&|(){])!\s|\b(?:do|then|else|elif|if|while|until|exec|nohup|time|sudo|command|xargs)\s)\s*`;
const VORSPANN = String.raw`(?:[A-Za-z_]\w*=[^\s;&|]*\s+)*(?:timeout\s+(?:-\S+\s+)*\d+[smhd]?\s+)?`; // Umgebungszuweisungen, "timeout N"
const PFAD = String.raw`(?:(?:[A-Za-z]:)?(?:[\w.~-]*[\\/])+)?`; // /usr/bin/tail, ./node_modules/.bin/wait-on, C:\x\tail
const GH_REPO = String.raw`(?:(?:-R|--repo)(?:\s+|=)[^\s;&|]+\s+)?`;
// Zitierter Text hinter diesen Programmen wird ausgefuehrt, mit welchen Schaltern auch immer
const FUEHRT_AUS = /(?:^|[\s;&|({])(?:(?:[A-Za-z]:)?(?:[\w.~-]*[\\/])*)(?:bash|sh|zsh|dash|powershell|pwsh|ssh|cmd|eval|iex|invoke-expression)(?:\.exe)?(?=\s)[^;&|\n]*$/i;

const WARTEBEFEHLE = [
  { name: "gh pr checks --watch", befehl: String.raw`gh(?:\.exe)?\s+${GH_REPO}pr\s+${GH_REPO}checks`, nur: (a) => /(^|\s)--watch(?![\w-])/.test(a) },
  { name: "gh run watch", befehl: String.raw`gh(?:\.exe)?\s+${GH_REPO}run\s+${GH_REPO}watch` },
  { name: "wait-on", befehl: String.raw`(?:npx\s+(?:(?:-y|--yes)\s+)?)?wait-on` },
  { name: "tail -f", befehl: String.raw`tail(?:\.exe)?`, nur: (a) => /(^|\s)(--follow\b|-[A-Za-z0-9]*[fF])/.test(a) },
  // hc wait wartet ohne --timeout 180 s; nur eine kurze Frist bis zur Grenze ist erlaubt
  { name: "hc wait", befehl: String.raw`hc(?:\.exe)?\s+(?:--?[A-Za-z][\w-]*\s+)*wait`, nur: (a) => !(Number(/--timeout[=\s]+(\d+)(?!\S)/.exec(a)?.[1] ?? Infinity) <= GRENZE) && !/(^|\s)(--help|-h)(?!\S)/.test(a) },
];

/** Heredoc- und PowerShell-Here-String-Ruempfe entfernen, aber NUR wenn die Endzeile wirklich vorkommt. */
function ohneRuempfe(text) {
  const zeilen = text.split("\n");
  const aus = [];
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i];
    aus.push(z);
    const hier = /@(["'])\s*$/.exec(z);
    if (hier) {
      const ende = zeilen.findIndex((x, k) => k > i && x.startsWith(`${hier[1]}@`));
      if (ende > 0) {
        aus[aus.length - 1] = `${z.slice(0, hier.index)}_`;
        aus.push(zeilen[ende].slice(2));
        i = ende;
        continue;
      }
    }
    let ab = i;
    for (const m of z.matchAll(/(?<!<)<<(-?)\s*(?:\\([\w.-]+)|'([^']+)'|"([^"]+)"|([A-Za-z_][\w.-]*))/g)) {
      const davor = z.slice(0, m.index);
      if ((davor.split('"').length - 1) % 2 || (davor.split("'").length - 1) % 2) continue; // "<<" in einem Zitat ist kein Heredoc
      const wort = m[2] ?? m[3] ?? m[4] ?? m[5];
      const ende = zeilen.findIndex((x, k) => k > ab && (m[1] === "-" ? x.trim() : x) === wort);
      if (ende < 0) continue; // keine Endzeile: nichts wegwerfen
      ab = ende;
    }
    i = ab;
  }
  return aus.join("\n");
}

/** Index der schliessenden Klammer zu "$(" (i = erstes Zeichen danach); -1 = offen. */
function klammerEnde(t, i) {
  let tiefe = 1;
  for (let j = i; j < t.length; j++) {
    const c = t[j];
    if (c === "'" || c === '"') {
      const k = t.indexOf(c, j + 1);
      if (k > 0) j = k;
    } else if (c === "(") tiefe++;
    else if (c === ")" && --tiefe === 0) return j;
  }
  return -1;
}

/** Zitierte Texte werden zu Platzhaltern, Kommentare fallen weg; ausgefuehrte Teile ($(...), bash -c "...", iex '...') landen in `unter`. */
function ohneZitate(text, unter) {
  let aus = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && /["'\n$;&| \\]/.test(text[i + 1] ?? "")) {
      aus += text[i + 1] === "\n" ? " " : "_"; // sonst bleibt der Rueckstrich stehen (PowerShell-Pfade)
      i++;
    } else if (c === "$" && text[i + 1] === "(") {
      const ende = klammerEnde(text, i + 2);
      if (ende < 0) {
        aus += c;
        continue;
      }
      if (text[i + 2] !== "(") unter.push(text.slice(i + 2, ende)); // $((...)) ist Rechnen
      aus += "$x";
      i = ende;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += c === '"' && text[j] === "\\" ? 2 : 1;
      if (j >= text.length) {
        aus += " "; // ohne Gegenstueck: kein Zitat
        continue;
      }
      const inhalt = text.slice(i + 1, j);
      if (FUEHRT_AUS.test(aus)) unter.push(c === '"' ? inhalt.replace(/\\(["\\$])/g, "$1") : inhalt);
      else if (c === '"') {
        for (let k = inhalt.indexOf("$("); k >= 0; k = inhalt.indexOf("$(", k + 2)) {
          const ende = klammerEnde(inhalt, k + 2);
          if (ende > 0 && inhalt[k + 2] !== "(") unter.push(inhalt.slice(k + 2, ende)); // laeuft auch innerhalb von "..."
        }
      }
      aus += /^[\w$.\-{}]*$/.test(inhalt) ? inhalt : "_";
      i = j;
    } else if (c === "#" && (i === 0 || /[\s;&|(]/.test(text[i - 1]))) {
      const nl = text.indexOf("\n", i);
      i = nl < 0 ? text.length : nl - 1;
    } else aus += c;
  }
  return aus;
}

/** Umleitungen entfernen, damit "&" danach nur noch "im Hintergrund" oder "&&" bedeutet. */
const ohneUmleitungen = (t) =>
  t
    .replace(/\d*>&\d+-?/g, " ")
    .replace(/&>>?\s*[^\s;&|()]+/g, " ")
    .replace(/\d*>>?\|?\s*[^\s;&|()<>]+/g, " ")
    .replace(/\d*<(?![<(])\s*[^\s;&|()<>]+/g, " ");

/** Gruppen, die als Ganzes in den Hintergrund gehen, ausblenden: "( ... ) &" und "{ ...; } &". */
function ohneHintergrundGruppen(text) {
  let t = text;
  for (let i = 0; i < t.length; i++) {
    const zu = t[i];
    if ((zu !== ")" && zu !== "}") || !/^\s*&(?!&)/.test(t.slice(i + 1))) continue;
    const auf = zu === ")" ? "(" : "{";
    let tiefe = 0;
    for (let j = i; j >= 0; j--) {
      if (t[j] === zu) tiefe++;
      else if (t[j] === auf && --tiefe === 0) {
        t = t.slice(0, j) + " ".repeat(i - j + 1) + t.slice(i + 1);
        break;
      }
    }
  }
  return t;
}

/** Alle zu pruefenden Texte: der Befehl selbst und, geschachtelt, seine ausgefuehrten Teile. */
function skripte(command) {
  const aus = [];
  const offen = [command.replace(/\r/g, "")];
  while (offen.length && aus.length < 50) {
    const unter = [];
    aus.push(ohneHintergrundGruppen(ohneUmleitungen(ohneZitate(ohneRuempfe(offen.shift()), unter))));
    offen.push(...unter);
  }
  return aus;
}

/** Aufrufe eines Befehls an Befehlsstelle, die NICHT per "&" in den Hintergrund gehen; liefert die Argumente. */
function* aufrufe(text, befehl) {
  const re = new RegExp(`${STELLE}${VORSPANN}${PFAD}${befehl}(?![\\w./\\\\-])([^;&|)\\n]*)(?=([;&|)\\n]?)(.?))`, "g");
  for (const m of text.matchAll(re)) {
    if (m[2] === "&" && m[3] !== "&") continue;
    yield m[1] ?? "";
  }
}

/** Inhalt der geschweiften Klammer ab Index auf (mit inneren Klammern); liefert [Inhalt, Index danach]. */
function block(text, auf) {
  let tiefe = 0;
  for (let j = auf; j < text.length; j++) {
    if (text[j] === "{") tiefe++;
    else if (text[j] === "}" && --tiefe === 0) return [text.slice(auf + 1, j), j + 1];
  }
  return [text.slice(auf + 1), text.length];
}

/** until/while mit einem sleep darin (Bash und PowerShell). Zaehlschleifen (for) allein bleiben erlaubt. */
function warteschleife(text) {
  const schlaf = new RegExp(`${STELLE}${PFAD}(?:sleep|start-sleep)(?![\\w./-])`, "i");
  const start = /(?:^|[;&|(){\n]|(?<![^\s;&|(){])!\s|\b(?:do|then|else|time|nohup)\s)\s*(?:until|while)\b(?!\s*\()/g;
  for (const m of text.matchAll(start)) {
    const ab = m.index + m[0].length;
    const marken = /(?:^|[;&|(){\n]|\b(?:do|then|else)\s)\s*(do|done)(?![\w-])/g;
    marken.lastIndex = ab;
    let tiefe = 0;
    let ende = null;
    for (let k = marken.exec(text); k; k = marken.exec(text)) {
      if (k[1] === "do") tiefe++;
      else if (--tiefe <= 0) {
        ende = k.index + k[0].length;
        break;
      }
    }
    if (ende === null || /^\s*&(?!&)/.test(text.slice(ende))) continue; // "done &": Hintergrund
    if (schlaf.test(text.slice(ab, ende))) return true;
  }
  // PowerShell: while (...) { ... } und do { ... } while|until, auch mit inneren Klammern
  for (const m of text.matchAll(/(?:^|[;{}\n|])\s*(?:while\s*\([^\n{]*\)|do)\s*\{/gi)) {
    const [inhalt, danach] = block(text, m.index + m[0].length - 1);
    if (/do\s*\{$/i.test(m[0]) && !/^\s*(?:while|until)\b/i.test(text.slice(danach))) continue;
    if (/(?:^|[;{}\n|])\s*(?:start-sleep|sleep)\b/i.test(inhalt)) return true;
  }
  return false;
}

function pruefeWarten(command) {
  for (const text of skripte(command)) {
    for (const w of WARTEBEFEHLE) for (const args of aufrufe(text, w.befehl)) if (!w.nur || w.nur(args)) return `${w.name} wartet im Vordergrund. ${HINWEIS}`;
    if (warteschleife(text)) return `Warteschleife (until/while mit sleep) im Vordergrund. ${HINWEIS}`;
  }
  return null;
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return 0;
  }
  const command = input?.tool_input?.command;
  if (typeof command !== "string" || !command) return 0;
  if (input?.tool_input?.run_in_background === true) return 0;
  let grund = null;
  for (const art of [pruefe, pruefeWarten]) {
    // getrennt abgesichert: ein Fehler in der einen Pruefung schaltet die andere nicht ab
    try {
      grund ??= art(command);
    } catch {
      /* ein Warte-Hook darf nie die Arbeit sperren */
    }
  }
  if (!grund) return 0;
  process.stderr.write(`sleep: BLOCKIERT - ${grund}\n`); // ohne den Befehl: er kann Zugangsdaten enthalten
  return 2;
}

process.exit(main());
