import { EventEmitter } from "node:events";
import { createServer, type Socket } from "node:net";
import { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { poolOptionen } from "@/db/pool-optionen";

// Backlog 35: Der Haupt-Pool wartet nicht mehr unbegrenzt auf eine Verbindung.
const STANDARD = { max: 10, connectionTimeoutMillis: 10_000 };

describe("poolOptionen", () => {
  it("ohne Angaben: Standard", () => {
    expect(poolOptionen({})).toEqual(STANDARD);
  });
  it("gültige Werte gelten, auch an den Grenzen und mit Leerraum", () => {
    expect(poolOptionen({ DB_POOL_MAX: "1", DB_POOL_TIMEOUT_MS: "100" })).toEqual({ max: 1, connectionTimeoutMillis: 100 });
    expect(poolOptionen({ DB_POOL_MAX: " 100 ", DB_POOL_TIMEOUT_MS: "600000" })).toEqual({ max: 100, connectionTimeoutMillis: 600_000 });
  });
  it.each(["", " ", "0", "-1", "abc", "5s", "2.5", "1e3", "0x10", "Infinity"])("ungültig %j: Standard", (w) => {
    expect(poolOptionen({ DB_POOL_MAX: w, DB_POOL_TIMEOUT_MS: w })).toEqual(STANDARD);
  });
  it("Wartezeit unter 100 ms: Standard", () => {
    for (const w of ["1", "99"]) expect(poolOptionen({ DB_POOL_TIMEOUT_MS: w }).connectionTimeoutMillis).toBe(10_000);
  });
  it("über der Obergrenze: Standard", () => {
    expect(poolOptionen({ DB_POOL_MAX: "101", DB_POOL_TIMEOUT_MS: "600001" })).toEqual(STANDARD);
  });
});

describe("Haupt-Pool", () => {
  it("bekommt die Grenzen (Standard)", async () => {
    // unabhängig von der Umgebung des Aufrufers und von einem schon angelegten Pool
    vi.stubEnv("DB_POOL_MAX", "");
    vi.stubEnv("DB_POOL_TIMEOUT_MS", "");
    (globalThis as { pool?: unknown }).pool = undefined;
    vi.resetModules();
    const { db } = await import("@/db");
    expect((db as unknown as { $client: { options: object } }).$client.options).toMatchObject(STANDARD);
    vi.unstubAllEnvs();
  });
});

describe("Zeitüberschreitung beim Verbinden", () => {
  it("die Fehlermeldung nennt weder Adresse noch Zugangsdaten", async () => {
    // Server, der die Verbindung annimmt und nie antwortet
    const offen: Socket[] = [];
    const server = createServer((s) => offen.push(s));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as { port: number };
    const wort = ["geheim", "wort"].join("");
    const pool = new Pool({ connectionString: `postgres://kontoname:${wort}@127.0.0.1:${port}/dbname`, ...poolOptionen({ DB_POOL_TIMEOUT_MS: "200" }) });
    try {
      const fehler = (await pool.query("select 1").then(() => null, (e: Error) => e))!;
      expect(fehler.message).toBe("Connection terminated due to connection timeout");
      const alles = `${fehler.message}\n${fehler.stack}\n${JSON.stringify(fehler)}`;
      for (const teil of [wort, "kontoname", "dbname", "127.0.0.1", String(port)]) expect(alles).not.toContain(teil);
    } finally {
      await pool.end().catch(() => null);
      offen.forEach((s) => s.destroy());
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});

describe("voller Pool", () => {
  it("die zweite Anfrage endet nach der Wartezeit; Meldung ohne Verbindungsdaten", async () => {
    // Attrappe statt Datenbank: die Verbindung steht sofort und bleibt belegt
    class Verbunden extends EventEmitter {
      connect(cb: (e?: Error) => void) { cb(); }
      end(cb?: () => void) { cb?.(); }
    }
    const wort = ["geheim", "wort"].join("");
    const pool = new Pool({ Client: Verbunden, host: "datenbank.invalid", user: "kontoname", password: wort, database: "dbname", ...poolOptionen({ DB_POOL_MAX: "1", DB_POOL_TIMEOUT_MS: "100" }) } as never);
    const belegt = await pool.connect();
    const fehler = (await pool.connect().then(() => null, (e: Error) => e))!;
    expect(fehler.message).toBe("timeout exceeded when trying to connect");
    for (const teil of [wort, "kontoname", "dbname", "datenbank.invalid"]) expect(`${fehler.stack}
${JSON.stringify(fehler)}`).not.toContain(teil);
    belegt.release();
    await pool.end();
  });
});
