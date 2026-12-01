import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { CallbackRouteError } from "@auth/core/errors";
import * as Sentry from "@sentry/node";
import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_LOGGER, fehlerZeile, installiereLogFilter, schwaerze, sichereArgumente, sicheresArgument, SENTRY_FILTER } from "@/lib/log-filter";

// security-reviewer zu 6c373d4, vier MUSS (alle reproduziert): jede Probe ist hier ein Test.
const NAME = "Renat Geheimmann";
const TOKEN = "tokGEHEIM123";
const COOKIE = "cookieGEHEIM";
const GEHEIM = ["Geheimmann", "Mustergeheim", TOKEN, COOKIE, "0151 2345678"];
const ohne = (text: string) => {
  for (const g of GEHEIM) expect(text, `enthält ${g}`).not.toContain(g);
};
const zeilenFang = () => {
  const zeilen: string[] = [];
  const m = (...a: unknown[]) => void zeilen.push(a.map((x) => (typeof x === "string" ? x : inspect(x, { depth: 8 }))).join(" "));
  return { zeilen, konsole: { log: m, info: m, warn: m, error: m, debug: m, trace: m, dir: m, table: m, group: m, groupCollapsed: m } };
};

async function mitSentry(tu: () => void): Promise<{ alles: string; ereignisse: number }> {
  const gesendet: string[] = [];
  Sentry.init({ dsn: "https://public@example.invalid/1", ...SENTRY_FILTER, transport: () => ({ send: async (e) => (gesendet.push(JSON.stringify(e)), {}), flush: async () => true }) });
  tu();
  await Sentry.flush(5000);
  return { alles: gesendet.join("\n"), ereignisse: gesendet.length };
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
    const { alles, ereignisse } = await mitSentry(() => faelle.forEach((e) => Sentry.captureException(e)));
    expect(ereignisse).toBe(3);
    ohne(alles);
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

describe("MUSS 3: Fremdcode an der Allowlist vorbei", () => {
  it("Sentry schreibt unbehandelte Ablehnungen nicht auf die Konsole (Modus none)", () => {
    expect(readFileSync("src/instrumentation.ts", "utf8")).toMatch(/integrations: \[Sentry\.onUnhandledRejectionIntegration\(\{ mode: "none" \}\)\]/);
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
      JSON.stringify({ cookie: `authjs.session-token=${COOKIE}`, access_token: TOKEN, name: "Erika Mustergeheim" }),
      `__Secure-authjs.session-token=eyJhbGciOi.${COOKIE}`,
      `jwt eyJhbGciOiJIUzI1NiJ9.${COOKIE}.sig`,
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
