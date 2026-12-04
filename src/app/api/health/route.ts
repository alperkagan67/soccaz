import { connection } from "next/server";
import { db } from "@/db";

/** Länger darf die Antwort der Datenbank nicht dauern, sonst gilt sie als gestört. */
const ZEITLIMIT_MS = 3_000;

// Läuft schon eine Prüfung (oder wartet sie noch auf eine Verbindung), hängt sich jede weitere an sie an: bei einem Dauerhänger belegt die Zustandsabfrage nie mehr als EINEN Platz im Pool.
let laufend: Promise<boolean> | null = null;

function pruefeDatenbank(): Promise<boolean> {
  if (laufend) return laufend;
  let abgelaufen = false;
  let verwerfen: (() => void) | null = null;
  let melde: (ok: boolean) => void = () => {};
  const antwort = new Promise<boolean>((fertig) => (melde = fertig));
  laufend = antwort;
  const uhr = setTimeout(() => {
    abgelaufen = true;
    melde(false);
    verwerfen?.(); // hängende Abfrage: Verbindung trennen und aus dem Pool nehmen
  }, ZEITLIMIT_MS);
  const ende = (ok: boolean) => {
    clearTimeout(uhr);
    if (laufend === antwort) laufend = null;
    melde(ok);
  };

  const pruefe = async () => {
    const client = await db.$client.connect();
    if (abgelaufen) {
      client.release(); // erst nach Ablauf frei geworden: unbenutzt zurückgeben
      return ende(false);
    }
    const still = () => {}; // ein Verbindungsfehler während der Prüfung kommt über die Abfrage selbst
    let zurueck = false;
    const gib = (kaputt: boolean, ok: boolean) => {
      if (zurueck) return;
      zurueck = true;
      client.removeListener("error", still);
      client.release(kaputt);
      ende(ok);
    };
    client.on("error", still);
    verwerfen = () => gib(true, false);
    try {
      await client.query("select 1");
      gib(false, true);
    } catch {
      gib(true, false);
    }
  };
  void pruefe().catch(() => ende(false));
  return antwort;
}

/** Gesundheitsprüfung für Docker, Uptime Kuma und den Reverse Proxy. Verrät nichts über Interna. */
export async function GET() {
  await connection(); // Cache Components: immer zur Anfragezeit, nie beim Build vorberechnet
  const ok = await pruefeDatenbank();
  return Response.json({ status: ok ? "ok" : "error" }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
