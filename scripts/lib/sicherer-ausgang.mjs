// Netz für Datenbank-Skripte: als ERSTEN Import laden (nur für die Wirkung). Ohne ihn druckt Node jeden nicht gefangenen Fehler vollständig (message, detail, params) ins Containerprotokoll.
// Jedes Skript unter scripts/, das die Datenbank berührt, lädt diese Datei (Test tests/unit/log-filter-skripte.test.ts erzwingt es).
import { sichereFehlerzeile } from "./sichere-fehlerzeile.mjs";

const ende = (error) => {
  console.error("Abbruch:", sichereFehlerzeile(error));
  process.exit(1);
};
process.on("uncaughtException", ende);
process.on("unhandledRejection", ende);
