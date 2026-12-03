import { afterEach, describe, expect, it, vi } from "vitest";
import { liveVerbindung, wiederholNachMs } from "@/lib/live-verbindung";
import { STREAM_GRENZEN, verbindungsZaehler } from "@/lib/stream-grenze";

// Backlog 457: Obergrenze gleichzeitiger Live-Verbindungen (SSE) und das Verhalten des Browsers bei Ablehnung.
const abbestellt = vi.fn();
const abo = vi.hoisted(() => ({ warte: null as null | Promise<void>, fehler: false }));
vi.mock("@/server/realtime", () => ({
  ALL_MATCHES: "*",
  subscribeToLobby: async () => {
    if (abo.warte) await abo.warte;
    if (abo.fehler) throw new Error("kein Horchen");
    return abbestellt;
  },
}));

const { createMatchStream, streamZaehler } = await import("@/server/sse");

const anfrage = () => {
  const ac = new AbortController();
  return { ac, request: new Request("http://localhost/live", { signal: ac.signal }) };
};
const ruhe = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  abo.warte = null;
  abo.fehler = false;
  abbestellt.mockClear();
});

describe("Zähler", () => {
  const grenzen = { gesamt: 4, anonym: 2, jeKonto: 2, jeKanal: 3, anonymJeKanal: 3 };

  it("je Konto, je Spiel, anonym und insgesamt begrenzt; Freigabe zählt genau einmal", () => {
    const z = verbindungsZaehler(grenzen);
    const a = z.belege("k1", "s1");
    expect(typeof a).toBe("function");
    expect(typeof z.belege("k1", "s2")).toBe("function");
    expect(z.belege("k1", "s3")).toBe("konto");
    (a as () => void)();
    (a as () => void)(); // doppelt: kein zweiter Platz
    expect(z.offen()).toBe(1);
    expect(typeof z.belege("k1", "s3")).toBe("function");
    expect(z.belege("k1", "s4")).toBe("konto");

    const k = verbindungsZaehler(grenzen);
    for (const konto of ["a", "b", "c"]) expect(typeof k.belege(konto, "voll")).toBe("function");
    expect(k.belege("d", "voll")).toBe("kanal");
    expect(typeof k.belege("d", null)).toBe("function"); // Übersicht ohne Grenze je Spiel
    expect(k.belege("e", "anderes")).toBe("gesamt");
  });

  it("ohne Anmeldung bleibt Platz für Angemeldete", () => {
    const z = verbindungsZaehler(grenzen);
    z.belege(null, "s1");
    z.belege(null, "s2");
    expect(z.belege(null, "s3")).toBe("gesamt");
    expect(typeof z.belege("k1", "s3")).toBe("function");
  });

  it("je Spiel bleibt ohne Anmeldung Platz für Angemeldete", () => {
    const z = verbindungsZaehler({ gesamt: 10, anonym: 10, jeKonto: 5, jeKanal: 3, anonymJeKanal: 2 });
    const erste = z.belege(null, "s1") as () => void;
    z.belege(null, "s1");
    expect(z.belege(null, "s1")).toBe("kanal");
    expect(typeof z.belege("k1", "s1")).toBe("function");
    expect(z.belege("k2", "s1")).toBe("kanal"); // die Grenze je Spiel gilt für alle
    expect(typeof z.belege(null, "s2")).toBe("function"); // anderes Spiel unberührt
    erste();
    expect(typeof z.belege(null, "s1")).toBe("function");
    expect(STREAM_GRENZEN.anonymJeKanal).toBeLessThan(STREAM_GRENZEN.jeKanal);
  });

  it("nach der Freigabe aller Verbindungen bleibt nichts gespeichert", () => {
    const z = verbindungsZaehler(grenzen);
    const frei = [z.belege("k1", "s1"), z.belege(null, "s2")] as (() => void)[];
    frei.forEach((f) => f());
    expect(z.offen()).toBe(0);
    expect(z.schluessel()).toBe(0);
  });
});

describe("createMatchStream", () => {
  it("über der Grenze je Konto: 429 mit Retry-After, ohne den Zähler zu erhöhen", async () => {
    const offen = Array.from({ length: STREAM_GRENZEN.jeKonto }, () => anfrage());
    for (const a of offen) expect(createMatchStream(a.request, "m1", "viele").status).toBe(200);
    const zuViel = createMatchStream(anfrage().request, "m1", "viele");
    expect(zuViel.status).toBe(429);
    expect(Number(zuViel.headers.get("retry-after"))).toBeGreaterThan(0);
    await ruhe();
    expect(streamZaehler().offen()).toBe(STREAM_GRENZEN.jeKonto);
    offen.forEach((a) => a.ac.abort());
    await ruhe();
    expect(streamZaehler().offen()).toBe(0);
    expect(abbestellt).toHaveBeenCalledTimes(STREAM_GRENZEN.jeKonto);
  });

  it("Abbruch durch den Leser (cancel) gibt den Platz frei", async () => {
    const res = createMatchStream(anfrage().request, "m1", null);
    await ruhe();
    await res.body!.cancel();
    expect(streamZaehler().offen()).toBe(0);
    expect(abbestellt).toHaveBeenCalledTimes(1);
  });

  it.each(["abort", "cancel"] as const)("%s, während das Abonnieren noch läuft: Platz frei, kein hängender Zuhörer", async (art) => {
    let weiter = () => {};
    abo.warte = new Promise<void>((r) => (weiter = r));
    const a = anfrage();
    const res = createMatchStream(a.request, "m1", "konto");
    if (art === "abort") a.ac.abort();
    else await res.body!.cancel();
    weiter();
    await ruhe();
    expect(streamZaehler().offen()).toBe(0);
    expect(abbestellt).toHaveBeenCalledTimes(1);
  });

  it("schon vor dem Start abgebrochen: Platz frei", async () => {
    const a = anfrage();
    a.ac.abort();
    createMatchStream(a.request, "m1", null);
    await ruhe();
    expect(streamZaehler().offen()).toBe(0);
  });

  it("Fehler beim Abonnieren: Platz frei", async () => {
    abo.fehler = true;
    const res = createMatchStream(anfrage().request, "m1", null);
    await expect(res.text()).rejects.toThrow("kein Horchen");
    expect(streamZaehler().offen()).toBe(0);
  });
});

describe("Browser: erneut verbinden mit wachsendem Abstand", () => {
  class Quelle {
    static alle: Quelle[] = [];
    readyState = 0;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    geschlossen = false;
    constructor(readonly url: string) {
      Quelle.alle.push(this);
    }
    addEventListener() {}
    close() {
      this.geschlossen = true;
    }
    abgelehnt() {
      this.readyState = 2;
      this.onerror?.();
    }
  }

  it("Abstände wachsen bis fünf Minuten, mit Streuung", () => {
    expect([0, 1, 2, 3, 4, 9].map((n) => wiederholNachMs(n, 0))).toEqual([30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
    expect(wiederholNachMs(0, 1)).toBeGreaterThan(30_000);
  });

  it("nach Ablehnung genau ein neuer Versuch je Abstand; beim Verlassen der Seite keiner mehr", () => {
    vi.useFakeTimers();
    Quelle.alle = [];
    const online: boolean[] = [];
    const beenden = liveVerbindung("/live", { online: (o) => online.push(o), update: () => {} }, Quelle as unknown as typeof EventSource, () => 0);
    Quelle.alle[0].abgelehnt();
    Quelle.alle[0].abgelehnt();
    vi.advanceTimersByTime(29_999);
    expect(Quelle.alle).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(Quelle.alle).toHaveLength(2);
    Quelle.alle[1].abgelehnt();
    vi.advanceTimersByTime(59_999);
    expect(Quelle.alle).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(Quelle.alle).toHaveLength(3);
    Quelle.alle[2].abgelehnt();
    beenden();
    vi.advanceTimersByTime(600_000);
    expect(Quelle.alle).toHaveLength(3);
    expect(online.every((o) => !o)).toBe(true);
    vi.useRealTimers();
  });

  it("bei einer gewöhnlichen Unterbrechung verbindet der Browser selbst (kein zweiter Versuch)", () => {
    vi.useFakeTimers();
    Quelle.alle = [];
    const beenden = liveVerbindung("/live", { online: () => {}, update: () => {} }, Quelle as unknown as typeof EventSource);
    Quelle.alle[0].onerror?.(); // readyState 0: EventSource versucht es selbst
    vi.advanceTimersByTime(600_000);
    expect(Quelle.alle).toHaveLength(1);
    beenden();
    expect(Quelle.alle[0].geschlossen).toBe(true);
    vi.useRealTimers();
  });
});
