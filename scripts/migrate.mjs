// Führt alle offenen Datenbank-Migrationen aus (drizzle/). Aufruf: node scripts/migrate.mjs
import "./lib/sicherer-ausgang.mjs"; // zuerst: kein roher Datenbankfehler im Protokoll
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { sichereFehlerzeile } from "./lib/sichere-fehlerzeile.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL fehlt.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  console.log("Migrationen angewendet.");
} catch (error) {
  // Nie der rohe Fehler: er trägt params und detail mit Werten aus der Datenbank, und diese Ausgabe landet im Containerprotokoll
  console.error("Migration fehlgeschlagen:", sichereFehlerzeile(error));
  process.exitCode = 1;
} finally {
  await pool.end();
}
