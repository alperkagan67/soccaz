// Fehlerausgabe für Skripte, deren Ausgabe im Containerprotokoll landet (ohne Build, reines Node; die App hat src/lib/log-filter.ts). ALLOWLIST: Fehlerklasse, Code, Constraint, Tabelle, Spalte, entlang der cause-Kette.
// Nie message, detail, query, params, where oder der Stack: sie tragen Werte aus der Datenbank (z. B. E-Mail-Adressen beim Anlegen eines Unique-Index auf Bestandsdaten). Wirft nie.
// Einzige Ausnahme: EIGENE Abbruchmeldungen (Feld eigene === true, selbst geschriebener Text ohne Datenbankwerte) erscheinen wie sie sind, damit der Betreiber den Grund sieht.

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,60}$/;
const CODE = /^(?:[0-9A-Z]{5}|[A-Z][A-Z0-9_]{1,48})$/;
const BEZEICHNER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

export function sichereFehlerzeile(error) {
  try {
    const teile = [];
    let e = error;
    for (let tiefe = 0; tiefe < 5 && typeof e === "object" && e !== null; tiefe++, e = e.cause) {
      if (e.eigene === true && typeof e.message === "string") {
        teile.push(e.message);
        continue;
      }
      const art = [e.constructor?.name, e.name].find((n) => typeof n === "string" && NAME.test(n) && n !== "Error" && n !== "Object") ?? "Error";
      const angaben = [["code", CODE], ["constraint", BEZEICHNER], ["table", BEZEICHNER], ["column", BEZEICHNER]]
        .filter(([k, re]) => typeof e[k] === "string" && re.test(e[k]))
        .map(([k]) => `${k}=${e[k]}`);
      teile.push([art, ...angaben].join(" "));
    }
    return teile.join(" | Ursache: ") || `Wert vom Typ ${typeof error}`;
  } catch {
    return "[Filterfehler]";
  }
}
