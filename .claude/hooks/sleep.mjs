#!/usr/bin/env node
// sleep.mjs - PreToolUse-Hook (Matcher: Bash|PowerShell).
//
// Anlass: Wer mit "sleep 420" im Vordergrund auf die CI wartet, ist taub; Nachrichten von Workern und vom Nutzer bleiben liegen.
// Blockiert werden Befehle, die im VORDERGRUND laenger als 30 Sekunden schlafen:
//   sleep N (Suffixe s m h d, Dezimalzahlen, mehrere Argumente werden addiert, "infinity"), auch in Ketten, Schleifen und Unterbefehlen;
//   Start-Sleep / sleep mit -Seconds, -s, -Milliseconds, -ms, Positionswert; timeout /t N (N ueber 30 oder -1); ping -n N (Schlafersatz, N ueber 31).
// Nicht pruefbare Dauer (sleep $N, sleep "$x") wird blockiert. Erlaubt: run_in_background = true, ein "&" hinter dem Befehl, sleeps bis 30 s.
//
// Ebenso im Vordergrund blockiert (Anlass: "gh pr checks --watch" hielt die Rolle an): gh pr checks --watch, gh run watch, wait-on, tail -f/--follow,
// hc wait ohne --timeout bis 30 s, und until/while-Schleifen mit sleep (auch kurzem). "gh pr merge --auto" und "gh run view --exit-status" warten selbst
// nicht und bleiben erlaubt; eine Warteschleife darum faellt unter die Schleifenregel.
//
// Vor der Suche wird der Befehl vorbereitet: Zitierte Texte und Heredoc-Ruempfe zaehlen nicht (sie sind Daten), Umleitungen werden entfernt.
// Ausgenommen davon, weil sie ausgefuehrt werden: $(...) und der Text hinter bash/sh -c und powershell/pwsh -Command bzw. -c.
//
// Blockieren geht NUR mit EXIT-CODE 2 (Grund auf stderr). Leere oder defekte Eingabe: Exit 0. Interner Fehler: Exit 0 (ein Warte-Hook darf nie die Arbeit sperren).
//
// Bekannte Grenzen (Textsuche, kein Parser), NICHT erkannt: hc run (ohne --bg), hc events, Get-Content -Wait, for-Schleifen mit vielen kurzen sleeps,
// ein Heredoc, das an eine Shell uebergeben wird (bash <<EOF), `...` (Rueckwaerts-Hochkommas), eval, Befehle ueber Variablen oder Skriptdateien,
// sleep in node/python-Einzeilern (setTimeout, time.sleep), Wait-Event.

import { readFileSync } from "node:fs";

const GRENZE = 30; // Sekunden
const BEFEHLSSTELLE = String.raw`(?:^|[;&|(){\n]|(?<![^\s;&|(){])!\s|\b(?:do|then|else|elif|if|while|until|exec|nohup|time|sudo|command|xargs)\s)\s*`;
const PFAD = String.raw`(?:(?:\.{0,2}\/)?(?:[\w.-]+\/)*)`; // /usr/bin/tail, ./node_modules/.bin/wait-on
const MULT = { "": 1, s: 1, m: 60, h: 3600, d: 86400 };

const HINWEIS =
  "Im Vordergrund warten blockiert die Rolle (taub fuer Nachrichten). Richtig: den Befehl mit run_in_background starten und auf die Benachrichtigung warten, " +
  "oder nicht warten und den Stand im naechsten Herzschlag pruefen (z. B. gh pr checks <nr>). Kurze sleeps bis 30 s sind erlaubt.";

/** Heredoc-Ruempfe entfernen: sie sind Eingabedaten, keine Befehle. */
function ohneHeredocs(text) {
  const zeilen = text.split("\n");
  const aus = [];
  const offen = [];
  for (const z of zeilen) {
    if (offen.length) {
      if ((offen[0].einzug ? z.trim() : z) === offen[0].ende) offen.shift();
      continue;
    }
    aus.push(z);
    for (const m of z.matchAll(/(?<!<)<<(-?)\s*(["']?)([A-Za-z_]\w*)\2/g)) {
      const davor = z.slice(0, m.index);
      if ((davor.split('"').length - 1) % 2 || (davor.split("'").length - 1) % 2) continue; // "<<" in einem Zitat ist kein Heredoc
      offen.push({ einzug: m[1] === "-", ende: m[3] });
    }
  }
  return aus.join("\n");
}

/** Ende der schliessenden Klammer zu einem "$(" ab Index i (Zeichen nach "$("), Anfuehrungszeichen werden uebersprungen; -1 = offen. */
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

/**
 * Zerlegt den Befehl: zitierte Texte werden zu Platzhaltern (einfache Woerter wie "60" oder "$x" bleiben), Kommentare fallen weg.
 * Ausgefuehrte Teile ($(...), bash -c "...", powershell -Command "...") landen in `unter` und werden eigens geprueft.
 */
function vorbereiten(text, unter) {
  let aus = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && i + 1 < text.length) {
      aus += text[i + 1] === "\n" ? " " : "_";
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
        aus += " "; // einzelnes Zeichen ohne Gegenstueck: kein Zitat
        continue;
      }
      const inhalt = text.slice(i + 1, j);
      if (/(?:^|[\s;&|(])(?:(?:[\w./-]*\/)?(?:bash|sh)(?:\.exe)?\s+(?:-\w+\s+)*-\w*c|(?:powershell|pwsh)(?:\.exe)?\s+(?:-\w+\s+(?:Bypass\s+)?)*-(?:command|c))\s*$/i.test(aus)) unter.push(inhalt);
      else if (c === '"') for (let k = inhalt.indexOf("$("); k >= 0; k = inhalt.indexOf("$(", k + 2)) {
        const ende = klammerEnde(inhalt, k + 2);
        if (ende > 0 && inhalt[k + 2] !== "(") unter.push(inhalt.slice(k + 2, ende)); // laeuft auch innerhalb von "..."
      }
      aus += /^[\w$.\-{}]*$/.test(inhalt) ? inhalt : inhalt.includes("$(") ? "$x" : "_";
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

/** Alle zu pruefenden Texte: der Befehl selbst und, geschachtelt, seine ausgefuehrten Teile. */
function skripte(command) {
  const aus = [];
  const offen = [command.replace(/\r/g, "")];
  while (offen.length && aus.length < 50) {
    const unter = [];
    aus.push(ohneUmleitungen(vorbereiten(ohneHeredocs(offen.shift()), unter)));
    offen.push(...unter);
  }
  return aus;
}

/** Dauer in Sekunden aus den Argumenten eines sleep-Aufrufs; null = nicht pruefbar. */
function sekunden(args) {
  const teile = args.trim().split(/\s+/).filter(Boolean);
  let summe = 0;
  for (let i = 0; i < teile.length; i++) {
    const t = teile[i].toLowerCase();
    if (/^-(s|seconds)$/.test(t) || /^-(ms|milliseconds|m)$/.test(t)) {
      const wert = teile[i + 1] ?? "";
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

/** Aufrufe eines Befehls an Befehlsstelle, die NICHT per "&" in den Hintergrund gehen; liefert die Argumente. */
function* aufrufe(text, befehl, flags = "g") {
  const re = new RegExp(`${BEFEHLSSTELLE}${VORSPANN}${PFAD}${befehl}(?![\\w./-])([^;&|)\\n]*)(?=([;&|)\\n]?)(.?))`, flags); // Trennzeichen nur VORAUSSCHAUEN: der naechste Aufruf einer Kette braucht sie
  for (const m of text.matchAll(re)) {
    if (m[2] === "&" && m[3] !== "&") continue; // "befehl &": im Hintergrund der Shell
    yield m[1] ?? "";
  }
}

// Befehle, die selbst warten oder folgen (ohne Ende oder bis zu einem fremden Ereignis). Davor erlaubt: Umgebungszuweisungen und "timeout N".
const VORSPANN = String.raw`(?:[A-Za-z_]\w*=[^\s;&|]*\s+)*(?:timeout\s+(?:-\S+\s+)*\d+[smhd]?\s+)?`;
const WARTEBEFEHLE = [
  { name: "gh pr checks --watch", befehl: String.raw`gh(?:\.exe)?\s+(?:(?:-R|--repo)(?:\s+|=)[^\s;&|]+\s+)?pr\s+(?:(?:-R|--repo)(?:\s+|=)[^\s;&|]+\s+)?checks`, nur: (a) => /(^|\s)--watch(?![\w-])/.test(a) },
  { name: "gh run watch", befehl: String.raw`gh(?:\.exe)?\s+(?:(?:-R|--repo)(?:\s+|=)[^\s;&|]+\s+)?run\s+(?:(?:-R|--repo)(?:\s+|=)[^\s;&|]+\s+)?watch` },
  { name: "wait-on", befehl: String.raw`(?:npx\s+(?:(?:-y|--yes)\s+)?)?wait-on` },
  { name: "tail -f", befehl: "tail", nur: (a) => /(^|\s)(--follow\b|-[A-Za-z0-9]*[fF])/.test(a) },
  // hc wait wartet ohne --timeout 180 s; nur eine kurze Frist bis zur Grenze ist erlaubt
  { name: "hc wait", befehl: String.raw`hc(?:\.exe)?\s+(?:--?[A-Za-z][\w-]*\s+)*wait`, nur: (a) => !(Number(/--timeout[=\s]+(\d+)(?!\S)/.exec(a)?.[1] ?? Infinity) <= GRENZE) && !/(^|\s)(--help|-h)(?!\S)/.test(a) },
];

const SCHLAF = new RegExp(`${BEFEHLSSTELLE}${PFAD}(?:sleep|start-sleep)(?![\\w./-])`, "i");

/** Inhalt der geschweiften Klammer, die bei Index auf beginnt (mit inneren Klammern); liefert [Inhalt, Index danach]. */
function block(text, auf) {
  let tiefe = 0;
  for (let j = auf; j < text.length; j++) {
    if (text[j] === "{") tiefe++;
    else if (text[j] === "}" && --tiefe === 0) return [text.slice(auf + 1, j), j + 1];
  }
  return [text.slice(auf + 1), text.length];
}

/** Warteschleifen: until/while mit einem sleep darin (Bash und PowerShell). Zaehlschleifen (for) allein bleiben erlaubt. */
function warteschleife(text) {
  // Bash: von "until|while" an Befehlsstelle bis zum zugehoerigen "done" (innere Schleifen zaehlen mit); "done &" laeuft im Hintergrund
  const start = /(?:^|[;&|(){\n]|(?<![^\s;&|(){])!\s|\b(?:do|then|else|time|nohup)\s)\s*(?:until|while)\b(?!\s*\()/g;
  for (const m of text.matchAll(start)) {
    const ab = m.index + m[0].length;
    const marken = /(?:^|[;&|(){\n]|\b(?:do|then|else)\s)\s*(do|done)(?![\w-])/g;
    marken.lastIndex = ab;
    let tiefe = 0;
    let ende = null;
    for (let k = marken.exec(text); k; k = marken.exec(text)) {
      marken.lastIndex = k.index + k[0].length - 0;
      if (k[1] === "do") tiefe++;
      else if (--tiefe <= 0) {
        ende = k.index + k[0].length;
        break;
      }
    }
    if (ende === null) continue;
    if (/^\s*&(?!&)/.test(text.slice(ende))) continue;
    if (SCHLAF.test(text.slice(ab, ende))) return true;
  }
  // PowerShell: while (...) { ... } und do { ... } while|until, auch mit inneren Klammern
  for (const m of text.matchAll(/(?:^|[;{}\n|])\s*(?:while\s*\([^\n{]*\)|do)\s*\{/gi)) {
    const [inhalt, danach] = block(text, m.index + m[0].length - 1);
    const istDo = /do\s*\{$/i.test(m[0]);
    if (istDo && !/^\s*(?:while|until)\b/i.test(text.slice(danach))) continue;
    if (/(?:^|[;{}\n|])\s*(?:start-sleep|sleep)\b/i.test(inhalt)) return true;
  }
  return false;
}

function pruefeText(text) {
  for (const w of WARTEBEFEHLE) for (const args of aufrufe(text, w.befehl)) if (!w.nur || w.nur(args)) return `${w.name} wartet im Vordergrund. ${HINWEIS}`;
  if (warteschleife(text)) return `Warteschleife (until/while mit sleep) im Vordergrund. ${HINWEIS}`;
  // sleep an Befehlsstelle, Start-Sleep ueberall
  const re = new RegExp(`(?:${BEFEHLSSTELLE}${PFAD}sleep|(?<![\\w-])start-sleep)(?![\\w./-])([^;&|)\\n]*)(?=([;&|)\\n]?)(.?))`, "gi");
  for (const m of text.matchAll(re)) {
    if (m[2] === "&" && m[3] !== "&") continue; // "sleep 60 &": im Hintergrund der Shell
    const args = m[1] ?? "";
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

function pruefe(command) {
  for (const text of skripte(command)) {
    const grund = pruefeText(text);
    if (grund) return grund;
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
  let grund;
  try {
    grund = pruefe(command);
  } catch {
    return 0;
  }
  if (!grund) return 0;
  process.stderr.write(`sleep: BLOCKIERT - ${grund}\n`); // ohne den Befehl: er kann Zugangsdaten enthalten
  return 2;
}

process.exit(main());
