// Nur Dev/Test (Backlog 569): legt je Stadt eine Testhalle an, damit „Spielort aus der Hallenliste“ lokal wählbar ist. Idempotent. Aufruf: node --env-file=.env.local scripts/seed-testhalle.mjs
import "./lib/sicherer-ausgang.mjs";
import pg from "pg";

const STAEDTE = ["Gelsenkirchen", "Essen", "Bochum", "Dortmund", "Duisburg", "Oberhausen", "Herne", "Recklinghausen", "Bottrop", "Mülheim an der Ruhr", "Düsseldorf", "Köln", "Münster", "Bielefeld", "Andere (NRW)"]; // wie CITIES in src/lib/validation.ts
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
for (const s of STAEDTE) {
  await c.query("insert into venues (name, city, active) select $1, $2, true where not exists (select 1 from venues where name = $1 and city = $2)", [`E2E Testhalle ${s}`, s]);
}
await c.end();
console.log("Testhallen angelegt:", STAEDTE.length);
