import { createServer, type Server, type Socket } from "node:net";
import { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

// Betrieb: /api/health antwortet auch bei hängender Datenbank (503) und lässt dabei keine Verbindung im Pool liegen. Gegen Attrappen-Server, ohne Datenbank.
type Art = "gesund" | "abfrage-haengt" | "anmeldung-haengt" | "fehler";

const meldung = (typ: string, inhalt: Buffer) => {
  const kopf = Buffer.alloc(5);
  kopf.write(typ, 0);
  kopf.writeInt32BE(inhalt.length + 4, 1);
  return Buffer.concat([kopf, inhalt]);
};
const BEREIT = meldung("Z", Buffer.from("I"));

const offen: { server: Server; sockets: Set<Socket>; pool: Pool }[] = [];
afterEach(async () => {
  for (const { server, sockets, pool } of offen.splice(0)) {
    for (const s of sockets) s.destroy();
    await Promise.race([pool.end(), new Promise((r) => setTimeout(r, 500))]);
    server.close();
  }
  vi.resetModules();
});

/** Minimaler Postgres-Ersatz: Anmeldung gelingt (außer „anmeldung-haengt“), Abfragen je nach Art. */
async function aufbau(art: Art, max = 10) {
  const sockets = new Set<Socket>();
  let verbindungen = 0;
  const stand = { art };
  const server = createServer((s) => {
    verbindungen++;
    sockets.add(s);
    s.on("error", () => {});
    s.on("close", () => sockets.delete(s));
    let angemeldet = false;
    s.on("data", (d) => {
      if (stand.art === "anmeldung-haengt") return;
      if (!angemeldet) {
        angemeldet = true;
        s.write(Buffer.concat([meldung("R", Buffer.alloc(4)), BEREIT]));
        return;
      }
      if (d[0] !== "Q".charCodeAt(0)) return;
      if (stand.art === "gesund") s.write(Buffer.concat([meldung("C", Buffer.from("SELECT 0\0")), BEREIT]));
      if (stand.art === "fehler") s.write(Buffer.concat([meldung("E", Buffer.from("SERROR\0C57P03\0Mgeheimer-wortlaut\0\0")), BEREIT]));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const pool = new Pool({ host: "127.0.0.1", port, user: "x", database: "x", max });
  pool.on("error", () => {});
  offen.push({ server, sockets, pool });
  vi.doMock("@/db", () => ({ db: { $client: pool } }));
  vi.doMock("next/server", () => ({ connection: async () => {} }));
  const { GET } = await import("@/app/api/health/route");
  const rufe = async () => {
    const t0 = Date.now();
    const antwort = await GET();
    return { status: antwort.status, body: await antwort.text(), cache: antwort.headers.get("cache-control"), ms: Date.now() - t0 };
  };
  return { pool, rufe, stand, sockets, verbindungen: () => verbindungen };
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("/api/health", () => {
  it("gesund: 200 ok, Verbindung bleibt wiederverwendbar", async () => {
    const t = await aufbau("gesund");
    expect(await t.rufe()).toMatchObject({ status: 200, body: '{"status":"ok"}', cache: "no-store" });
    expect(await t.rufe()).toMatchObject({ status: 200 });
    expect(t.verbindungen()).toBe(1);
    expect([t.pool.totalCount, t.pool.idleCount]).toEqual([1, 1]);
  });

  it("Fehler der Datenbank: 503 ohne Interna, die Verbindung wird verworfen", async () => {
    const t = await aufbau("fehler");
    const a = await t.rufe();
    expect(a).toMatchObject({ status: 503, body: '{"status":"error"}', cache: "no-store" });
    expect(a.ms).toBeLessThan(2_000);
    await warte(100);
    expect(t.pool.totalCount).toBe(0);
  });

  it("hängende Abfrage: nach etwa 3 s 503, Verbindung getrennt und aus dem Pool; auch bei Dauerhänger nie mehr als eine; danach wieder 200", async () => {
    const t = await aufbau("abfrage-haengt");
    for (let runde = 1; runde <= 2; runde++) {
      const antworten = await Promise.all([t.rufe(), t.rufe(), t.rufe()]);
      for (const a of antworten) expect(a).toMatchObject({ status: 503, body: '{"status":"error"}' });
      expect(antworten[0].ms).toBeGreaterThanOrEqual(2_900);
      expect(antworten[0].ms).toBeLessThan(4_500);
      expect(t.verbindungen()).toBe(runde); // drei gleichzeitige Anfragen, eine Verbindung
      await warte(100);
      expect(t.pool.totalCount).toBe(0);
      expect(t.sockets.size).toBe(0);
    }
    t.stand.art = "gesund";
    expect(await t.rufe()).toMatchObject({ status: 200 });
  }, 20_000);

  it("keine Verbindung zu bekommen: 503, und weitere Anfragen stellen sich nicht zusätzlich an", async () => {
    const t = await aufbau("anmeldung-haengt", 1);
    expect(await t.rufe()).toMatchObject({ status: 503, body: '{"status":"error"}' });
    const zweite = await t.rufe();
    expect(zweite.status).toBe(503);
    expect(zweite.ms).toBeLessThan(500);
    expect(t.verbindungen()).toBe(1);
    expect(t.pool.waitingCount).toBe(0);
  }, 20_000);
});
