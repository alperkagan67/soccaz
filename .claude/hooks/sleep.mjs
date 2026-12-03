#!/usr/bin/env node
// sleep.mjs - PreToolUse-Hook (Matcher: Bash|PowerShell).
//
// Anlass: Wer mit "sleep 420" im Vordergrund auf die CI wartet, ist taub; Nachrichten von Workern und vom Nutzer bleiben liegen.
// Blockiert werden Befehle, die im VORDERGRUND laenger als 30 Sekunden schlafen:
//   sleep N (Suffixe s m h d, Dezimalzahlen, mehrere Argumente werden addiert, "infinity"), auch in Ketten, Schleifen und Unterbefehlen;
//   Start-Sleep / sleep mit -Seconds, -s, -Milliseconds, -ms, Positionswert; timeout /t N (N ueber 30 oder -1); ping -n N (Schlafersatz, N ueber 31).
// Nicht pruefbare Dauer (sleep $N, sleep "$x") wird blockiert. Erlaubt: run_in_background = true, ein "&" direkt hinter dem sleep, sleeps bis 30 s.
//
// Ebenso im Vordergrund blockiert (Anlass: "gh pr checks --watch" hielt die Rolle an): gh pr checks --watch, gh run watch, wait-on, tail -f/--follow,
// hc wait ohne --timeout bis 30 s, und until/while-Schleifen mit sleep (auch kurzem). "gh pr merge --auto" und "gh run view --exit-status" warten selbst
// nicht und bleiben erlaubt; eine Warteschleife darum faellt unter die Schleifenregel. Nicht erkannt: hc run (ohne --bg), hc events, Get-Content -Wait,
// for-Schleifen mit vielen kurzen sleeps.
//
// Blockieren geht NUR mit EXIT-CODE 2 (Grund auf stderr). Leere oder defekte Eingabe: Exit 0. Interner Fehler: Exit 0 (ein Warte-Hook darf nie die Arbeit sperren).
//
// Bekannte Grenzen (Textsuche, kein Parser): "sleep" nur an Befehlsstelle (nach Zeilenanfang, ; & | ( ) { oder do/then/else/exec/nohup/time/sudo/command/xargs);
// Schleifen mit vielen kurzen sleeps (for ... sleep 2) sind einzeln erlaubt; sleep in node/python-Einzeilern (setTimeout, time.sleep), Wait-Event und
// Befehle ueber Variablen oder Skriptdateien werden nicht erkannt. Beschreibt ein Text (echo, Commit-Nachricht) "sleep 60" an Befehlsstelle, wird blockiert:
// die Zahl anders schreiben.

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

// Befehle, die selbst warten oder folgen (ohne Ende oder bis zu einem fremden Ereignis). Davor erlaubt: Umgebungszuweisungen und "timeout N".
const VORSPANN = String.raw`(?:[A-Za-z_]\w*=[^\s;&|]*\s+)*(?:timeout\s+(?:-\S+\s+)*\d+[smhd]?\s+)?`;
const WARTEBEFEHLE = [
  { name: "gh pr checks --watch", befehl: String.raw`gh\s+pr\s+checks`, nur: (a) => /(^|\s)--watch(?![\w-])/.test(a) },
  { name: "gh run watch", befehl: String.raw`gh\s+run\s+watch` },
  { name: "wait-on", befehl: String.raw`(?:npx\s+(?:(?:-y|--yes)\s+)?)?wait-on` },
  { name: "tail -f", befehl: "tail", nur: (a) => /(^|\s)(--follow\b|-[A-Za-z0-9]*[fF])/.test(a) },
  // hc wait wartet ohne --timeout 180 s; nur eine kurze Frist bis zur Grenze ist erlaubt
  { name: "hc wait", befehl: String.raw`hc(?:\.exe)?\s+wait`, nur: (a) => !(Number(/--timeout[=\s]+(\d+)(?!\S)/.exec(a)?.[1] ?? Infinity) <= GRENZE) && !/(^|\s)(--help|-h)(?!\S)/.test(a) },
];

function wartebefehl(text) {
  for (const w of WARTEBEFEHLE) {
    const re = new RegExp(`${BEFEHLSSTELLE}${VORSPANN}${w.befehl}(?![\\w./-])([^;&|)\\n]*)(?=([;&|)\\n]?)(.?))`, "g");
    for (const m of text.matchAll(re)) {
      const umleitung = /[<>]\s*$/.test(m[1] ?? "") || m[3] === ">";
      if (m[2] === "&" && m[3] !== "&" && !umleitung) continue; // im Hintergrund der Shell
      const args = (m[1] ?? "").replace(/(^|\s)#.*$/s, "");
      if (!w.nur || w.nur(args)) return w.name;
    }
  }
  return null;
}

/** Warteschleifen: until/while mit einem sleep darin (Bash und PowerShell). Zaehlschleifen (for) bleiben erlaubt. */
function warteschleife(text) {
  const schlaf = new RegExp(`${BEFEHLSSTELLE}(?:sleep|start-sleep)(?![\\w./-])`, "i");
  // Bash: von "until|while" an Befehlsstelle bis zum naechsten "done"; "done &" laeuft im Hintergrund
  for (const m of text.matchAll(/(?:^|[;&|(){\n]|\b(?:do|then|else|time|nohup)\s)\s*(?:until|while)\b(?!\s*\()([\s\S]*?)(?:^|[;&\n])\s*done\b([^;&|\n]*(?:&(?!&))?)/g)) {
    if (/(?<![<>])&\s*$/.test(m[2])) continue;
    if (schlaf.test(m[1])) return true;
  }
  // PowerShell: while (...) { ... Start-Sleep ... } und do { ... Start-Sleep ... } while|until
  return /(?:^|[;{}\n])\s*while\s*\([^\n{]*\)\s*\{[^}]*\b(?:start-sleep|sleep)\b/i.test(text) || /(?:^|[;{}\n])\s*do\s*\{[^}]*\bstart-sleep\b[^}]*\}\s*(?:while|until)\b/i.test(text);
}

function pruefe(command) {
  const text = command.replace(/\r/g, "");
  const wb = wartebefehl(text);
  if (wb) return `${wb} wartet im Vordergrund. ${HINWEIS}`;
  if (warteschleife(text)) return `Warteschleife (until/while mit sleep) im Vordergrund. ${HINWEIS}`;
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
