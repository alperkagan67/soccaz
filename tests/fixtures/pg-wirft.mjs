// Nur für Tests (per --import): jede Datenbankabfrage scheitert wie ein Constraint-Fehler mit Werten in message und detail. Es wird keine Verbindung aufgebaut.
import pg from "pg";

const adresse = ["marker.person", "example.com"].join("@");
const wirf = async () => {
  const e = new pg.DatabaseError(`could not create unique index "users_email_unique" (${adresse} MARKERNAME)`, 100, "error");
  Object.assign(e, { code: "23505", detail: `Failing row contains (${adresse}, MARKERNAME Mustermann).`, constraint: "users_email_unique", table: "users" });
  throw e;
};
pg.Pool.prototype.query = wirf;
pg.Pool.prototype.connect = async function () {
  return { query: wirf, release() {} };
};
pg.Pool.prototype.end = async function () {};
pg.Client.prototype.query = wirf;
pg.Client.prototype.connect = async function () {};
pg.Client.prototype.end = async function () {};
