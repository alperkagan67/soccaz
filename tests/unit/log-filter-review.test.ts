import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { CallbackRouteError } from "@auth/core/errors";
import * as Sentry from "@sentry/node";
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_LOGGER, fehlerZeile, installiereLogFilter, schwaerze, nurEreignisse, sichereArgumente, sicheresArgument, SENTRY_FILTER, sentryIntegrationen } from "@/lib/log-filter";

// security-reviewer zu 6c373d4, vier MUSS (alle reproduziert): jede Probe ist hier ein Test.
const NAME = "Renat Geheimmann";
// Attrappen aus Teilen zusammengesetzt, damit der Geheimnis-Scan sie nicht für echt hält
const TOKEN = ["tok", "GEHEIM", "123"].join("");
const COOKIE = ["cookie", "GEHEIM"].join("");
const SITZUNG = ["authjs", ".session", "-tok", "en"].join("");
const JWT_KOPF = ["ey", "JhbGciOi", "JIUzI1NiJ9"].join("");
const GEHEIM = ["Geheimmann", "Mustergeheim", TOKEN, COOKIE, "0151 2345678"];
const ohne = (text: string) => {
  for (const g of GEHEIM) expect(text, `enthält ${g}`).not.toContain(g);
};
const zeilenFang = () => {
  const zeilen: string[] = [];
  const m = (...a: unknown[]) => void zeilen.push(a.map((x) => (typeof x === "string" ? x : inspect(x, { depth: 8 }))).join(" "));
  return { zeilen, konsole: { log: m, info: m, warn: m, error: m, debug: m, trace: m, dir: m, table: m, group: m, groupCollapsed: m } };
};

// Wie in der Anwendung, mit gesetztem Release (sonst hinge das Ergebnis an Umgebungsvariablen wie GITHUB_SHA der CI). arten = Typ JEDES gesendeten Pakets.
async function mitSentry(tu: () => void): Promise<{ alles: string; arten: string[] }> {
  const gesendet: unknown[] = [];
  Sentry.init({ dsn: "https://public@example.invalid/1", ...SENTRY_FILTER, integrations: sentryIntegrationen(Sentry), release: "test", transport: () => ({ send: async (e) => (gesendet.push(e), {}), flush: async () => true }) });
  tu();
  await Sentry.flush(5000);
  await Sentry.close();
  const arten = (gesendet as [unknown, [{ type: string }, unknown][]][]).flatMap((e) => e[1].map(([kopf]) => kopf.type));
  return { alles: JSON.stringify(gesendet), arten };
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Sentry.close();
});

describe("MUSS 1: Meldungsinhalt wird nie zur Stack-Stelle bei Sentry", () => {
  it("Name und Token mit 'at ' darin (Sentrys Parser ist nicht verankert), auch mehrzeiliger Freitext", async () => {
    const faelle = [
      new DrizzleQueryError("insert into users (name, token) values ($1,$2)", [NAME, TOKEN], new Error("x")),
      new DrizzleQueryError("update t set reason=$1", [`Absage\nErika Mustergeheim hat abgesagt, Tel 0151 2345678`], new Error("x")),
      new Error(`Monat Privat hat ${NAME} ${TOKEN}\n    at /srv/${TOKEN}.js:1:1`),
    ];
    const { alles, arten } = await mitSentry(() => faelle.forEach((e) => Sentry.captureException(e)));
    ohne(alles);
    expect(arten).toEqual(["event", "event", "event"]);
    expect(alles).toContain('"lineno"'); // echte Stellen bleiben
  });
  it("ohne den ursprünglichen Fehler gibt es keine Stellen und keine Meldung", () => {
    const e = SENTRY_FILTER.beforeSend({ exception: { values: [{ type: "Error", value: NAME, stacktrace: { frames: [{ filename: TOKEN, module: NAME }] } }] }, message: NAME });
    ohne(JSON.stringify(e));
    expect(JSON.stringify(e)).not.toContain("stacktrace");
  });
  it("nachträglich geänderte Meldung: die alten Zeilen gehen nicht als Stelle durch", () => {
    const e = new Error(`alt\n    at /srv/${TOKEN}.js:1:1`);
    void e.stack;
    e.message = "neu";
    ohne(fehlerZeile(e));
  });
});

describe("MUSS 2: der Filter wirft nie und sendet im Fehlerfall nichts", () => {
  const werfend = () => Object.defineProperty(new Error("a"), "constructor", { get: () => { throw new Error(`${NAME} ${TOKEN}`); } });
  const proxy = () => new Proxy({}, { getPrototypeOf: () => { throw new Error(NAME); }, ownKeys: () => { throw new Error(NAME); } });
  it("werfende Getter und Proxys in der Konsole", () => {
    const { zeilen, konsole } = zeilenFang();
    installiereLogFilter(konsole);
    for (const v of [{ get boom(): string { throw new Error(NAME); } }, werfend(), proxy()]) expect(() => konsole.error("x", v)).not.toThrow();
    ohne(zeilen.join("\n"));
    expect(zeilen).toHaveLength(3);
    expect(sicheresArgument(proxy())).toBe("[Filterfehler]");
  });
  it("Sentry: werfender Getter am Fehler, nichts Geheimes", async () => {
    const { alles } = await mitSentry(() => Sentry.captureException(werfend()));
    ohne(alles);
  });
  it("beforeSend gibt null zurück, wenn der Filter selbst wirft", () => {
    expect(SENTRY_FILTER.beforeSend({ get exception(): never { throw new Error(NAME); } })).toBeNull();
  });
});

describe("Sitzungspakete (gehen an beforeSend vorbei)", () => {
  it("auch mit gesetztem Nutzer und Release wird nur das gefilterte Ereignis gesendet, keine E-Mail und keine IP", async () => {
    const { alles, arten } = await mitSentry(() => {
      Sentry.setUser({ email: "erika.mustergeheim@example.com", ip_address: "203.0.113.7" });
      Sentry.captureException(new Error(NAME));
    });
    expect(arten).toEqual(["event"]);
    ohne(alles);
    expect(alles).not.toMatch(/mustergeheim@|203\.0\.113\.7/);
  });
  it("die Anfrage-Sitzungen der Http-Integration sind aus", () => {
    const optionen: object[] = [];
    const liste = sentryIntegrationen({ httpIntegration: (o) => (optionen.push(o), { name: "Http" }), onUnhandledRejectionIntegration: (o) => (optionen.push(o), { name: "OnUnhandledRejection" }) })([{ name: "ProcessSession" }, { name: "Http" }, { name: "OnUnhandledRejection" }, { name: "LinkedErrors" }]);
    expect(liste.map((i) => i.name)).toEqual(["LinkedErrors", "Http", "OnUnhandledRejection"]);
    expect(optionen).toEqual([{ trackIncomingRequestsAsSessions: false }, { mode: "none" }]);
  });
});

describe("nur Ereignis-Pakete verlassen das Programm", () => {
  it("direkte SDK-Aufrufe (check_in, feedback, attachment) und Sitzungen werden im Transport verworfen, das Ereignis geht raus", async () => {
    const roh: unknown[] = [];
    const gesendet: unknown[] = [];
    const sammle = (ziel: unknown[]) => () => ({ send: async (e: never) => (ziel.push(e), {}), flush: async () => true });
    const arten = (liste: unknown[]) => (liste as [unknown, [{ type: string }, unknown][]][]).flatMap((e) => e[1].map(([kopf]) => kopf.type));
    const rufe = () => {
      Sentry.captureCheckIn({ monitorSlug: "job", status: "ok" });
      Sentry.captureFeedback({ message: NAME, email: "erika.mustergeheim@example.com" });
      Sentry.withScope((scope) => {
        scope.addAttachment({ filename: "roh.txt", data: TOKEN });
        Sentry.captureException(new Error(NAME));
      });
    };
    for (const transport of [sammle(roh), nurEreignisse(sammle(gesendet))]) {
      Sentry.init({ dsn: "https://public@example.invalid/1", ...SENTRY_FILTER, integrations: sentryIntegrationen(Sentry), release: "test", transport });
      rufe();
      await Sentry.flush(5000);
      await Sentry.close();
    }
    expect(arten(roh).filter((a) => a !== "event").length, "ohne Schranke gingen andere Typen raus, sonst prüft der Test nichts").toBeGreaterThan(0);
    expect(arten(gesendet)).toEqual(["event"]);
    const alles = JSON.stringify(gesendet);
    ohne(alles);
    expect(alles).not.toContain("mustergeheim@");
  });
  it("Logs und Metriken sind aus, die Anwendung nutzt die Schranke", () => {
    expect(SENTRY_FILTER).toMatchObject({ enableLogs: false, enableMetrics: false, sendClientReports: false });
    expect(readFileSync("src/instrumentation.ts", "utf8")).toMatch(/transport: nurEreignisse\(Sentry\.makeNodeTransport\),/);
  });
});

describe("MUSS 3: Fremdcode an der Allowlist vorbei", () => {
  it("Sentry schreibt unbehandelte Ablehnungen nicht auf die Konsole (Modus none)", () => {
    expect(readFileSync("src/instrumentation.ts", "utf8")).toMatch(/integrations: sentryIntegrationen\(Sentry\),/);
  });
  it("ein Stack als Text (reason.stack, auth cause) verliert die Meldung, die Stellen bleiben", () => {
    const e = new Error(["Spieler Erika Mustergeheim mit Code " + TOKEN, "zweite Zeile " + NAME + " nicht gefunden"].join("\n"));
    const text = schwaerze(e.stack!);
    ohne(text);
    expect(text).toMatch(/^Error: \[entfernt\]\n\s+at /);
    ohne(schwaerze("TypeError: " + NAME));
  });
  it("Auth.js mit eigenem Logger: weder Meldung noch Stack-Kopf der Ursache noch Details", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // der echte Zusammenbau des Loggers in Auth.js (nicht exportiert, daher per Pfad)
    const pfad = pathToFileURL(resolve("node_modules/@auth/core/lib/utils/logger.js")).href;
    const { setLogger } = (await import(/* @vite-ignore */ pfad)) as { setLogger: (c: object) => { error: (e: Error) => void; warn: (c: string) => void; debug: (m: string, d: object) => void } };
    const log = setLogger({ logger: AUTH_LOGGER });
    log.error(new CallbackRouteError(new Error(`Konto ${NAME} (sub ${TOKEN}) kaputt`) as never, { provider: "google", sub: TOKEN } as never));
    log.warn("debug-enabled");
    log.debug("x", { token: TOKEN });
    const text = [...spy.mock.calls, ...warn.mock.calls].flat().map(String).join("\n");
    ohne(text);
    expect(text).toContain("[auth][error] CallbackRouteError");
    expect(text).toContain("ursache: Error");
    expect(readFileSync("src/auth.ts", "utf8")).toMatch(/NODE_ENV === "production" \? \{ logger: AUTH_LOGGER \} : \{\}/);
  });
});

describe("MUSS 4: fremde Objekte nach Allowlist, Freitext mit den gemeldeten Lücken", () => {
  it("Objekte ohne Stack: nur Zahlen, Wahrheitswerte, UUIDs und freigegebene Schlüssel", () => {
    const uuid = "0f6c2c1e-1111-4222-8333-444455556666";
    const out = JSON.stringify(sichereArgumente([
      { detail: `Key (name)=(${NAME}) already`, parameters: [NAME, TOKEN], where: NAME },
      { message: `${NAME} fehlt`, values: [TOKEN] },
      { [`${NAME}`]: 1, tournamentId: uuid, stage: "ko:2", slot: 3, ok: false, route: "/einladung/[token]", frei: NAME },
    ]));
    ohne(out);
    expect(out).toContain(uuid);
    expect(out).toContain('"stage":"ko:2"');
    expect(out).toContain('"slot":3');
    expect(out).toContain('"route":"/einladung/[token]"');
  });
  it("Texte: JSON-Schlüssel, Session-Cookie, JWT, kodierte Pfade, t= ohne Fragezeichen", () => {
    for (const s of [
      JSON.stringify({ cookie: `${SITZUNG}=${COOKIE}`, [["access", "tok" + "en"].join("_")]: TOKEN, name: "Erika Mustergeheim" }),
      `__Secure-${SITZUNG}=${JWT_KOPF.slice(0, 10)}.${COOKIE}`,
      `jwt ${JWT_KOPF}.${COOKIE}.sig`,
      `next=%2Feinladung%2F${TOKEN} und /turniere/1%3Ft%3D${TOKEN}`,
      `t=${TOKEN}`,
    ]) ohne(schwaerze(s));
    expect(schwaerze("code=23505 digest=42")).toBe("code=23505 digest=42"); // unsere eigenen Angaben bleiben
  });
  it("'params:' und die Werte als getrennte Argumente; dir und table sind umhüllt", () => {
    const { zeilen, konsole } = zeilenFang();
    installiereLogFilter(konsole);
    konsole.error("query fehlgeschlagen, params:", NAME, [TOKEN]);
    konsole.dir({ frei: NAME });
    konsole.table([{ frei: TOKEN }]);
    ohne(zeilen.join("\n"));
  });
});
