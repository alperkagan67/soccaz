import { readFileSync } from "node:fs";
import { inspect } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { DatabaseError } from "pg-protocol";
import * as NextLog from "next/dist/build/output/log";
import * as Sentry from "@sentry/node";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestError } from "@/instrumentation";
import { fehlerZeile, installiereLogFilter, schwaerze, SENTRY_FILTER, sentryIntegrationen, sichererFehler, sicheresArgument } from "@/lib/log-filter";

// Fehler vor Containerprotokoll und Sentry gefiltert: ECHTER Drizzle-Fehler (DrizzleQueryError mit Postgres-Ursache), echter Next-Logger, echtes Sentry mit abgefangenem Versand.
const MAIL = "erika.geheim@example.com";
const NAME = "Erika Mustergeheim";
// Attrappen aus Teilen zusammengesetzt, damit der Geheimnis-Scan sie nicht für echt hält
const TOKEN = ["tok", "GEHEIM", "12345", "67890"].join("");
const UUID = "0f6c2c1e-1111-4222-8333-444455556666";
const COOKIE = ["authjs", ".session", "-tok", "en=", "cookie", "GEHEIM"].join("");
// Ein Parameter, der wie eine Stack-Zeile aussieht: darf nicht als Stelle durchrutschen
const FALLE = `x\n    at /srv/${MAIL}:1:1`;
const GEHEIM = [MAIL, "erika.geheim", NAME, "Mustergeheim", TOKEN, "cookieGEHEIM", "insert into"];
const ohneGeheimnisse = (text: string) => {
  for (const g of GEHEIM) expect(text, `enthält ${g}`).not.toContain(g);
};

async function echterDrizzleFehler(): Promise<Error> {
  const pg = new DatabaseError(`duplicate key value violates unique constraint "users_email_unique" (${MAIL})`, 100, "error");
  Object.assign(pg, { code: "23505", detail: `Key (email)=(${MAIL}) already exists.`, constraint: "users_email_unique", where: NAME });
  const db = drizzle({ client: { query: async () => Promise.reject(pg) } as never });
  try {
    await db.execute(sql`insert into users (email, name, token, note) values (${MAIL}, ${NAME}, ${TOKEN}, ${FALLE})`);
  } catch (error) {
    return error as Error;
  }
  throw new Error("kein Fehler");
}

describe("Ausgangslage: der echte Fehler trägt die Daten", () => {
  it("message, params und cause enthalten E-Mail, Name und Token", async () => {
    const e = await echterDrizzleFehler();
    const roh = inspect(e, { depth: 5 });
    expect(e.constructor.name).toBe("DrizzleQueryError");
    for (const g of [MAIL, NAME, TOKEN]) expect(roh).toContain(g);
  });
});

describe("Allowlist für Fehler", () => {
  it("nur Klasse, Code, Constraint und Stack-Stellen, auch entlang der cause-Kette", async () => {
    const text = fehlerZeile(await echterDrizzleFehler());
    ohneGeheimnisse(text);
    expect(text).toContain("DrizzleQueryError");
    expect(text).toContain("cause: ");
    expect(text).toContain("code=23505");
    expect(text).toContain("constraint=users_email_unique");
    expect(text).toMatch(/\n\s+at .+:\d+:\d+/); // Stack-Stellen bleiben für die Fehlersuche
  });
  it("Freitext in code, digest, name oder constraint kommt nicht durch; fremde Werte werden nicht ausgegeben", () => {
    const e = Object.assign(new Error(MAIL), { code: MAIL, digest: TOKEN, constraint: `${NAME} x`, name: NAME, extra: TOKEN });
    ohneGeheimnisse(fehlerZeile(e));
    ohneGeheimnisse(JSON.stringify(sichererFehler(MAIL)));
    ohneGeheimnisse(fehlerZeile({ message: MAIL, stack: `Error: ${MAIL}\n    at ${MAIL}` }));
  });
});

describe("onRequestError (Containerprotokoll)", () => {
  afterEach(() => vi.restoreAllMocks());
  it("kein Parameterwert, kein Token aus ?t= oder /einladung/<token>, keine Cookies; Route als Muster", async () => {
    const alt = process.env.SENTRY_DSN;
    delete process.env.SENTRY_DSN;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fehler = Object.assign(await echterDrizzleFehler(), { digest: "1234567890" });
    await onRequestError(fehler, { path: `/einladung/${TOKEN}?t=${TOKEN}`, method: "GET", headers: { cookie: COOKIE } }, { routerKind: "App Router", routePath: "/einladung/[token]", routeType: "render" } as never);
    if (alt !== undefined) process.env.SENTRY_DSN = alt;
    const text = spy.mock.calls.flat().map(String).join("\n");
    ohneGeheimnisse(text);
    const zeile = JSON.parse(text);
    expect(zeile).toMatchObject({ level: "error", digest: "1234567890", method: "GET", route: "/einladung/[token]", type: "render", error: { type: "DrizzleQueryError" } });
    expect(zeile.error.cause).toMatchObject({ code: "23505" });
  });
});

describe("Konsolenfilter (auch für Next.js und Bibliotheken)", () => {
  function fang() {
    const zeilen: string[] = [];
    const m = (...a: unknown[]) => void zeilen.push(a.map((x) => (typeof x === "string" ? x : inspect(x, { depth: 6 }))).join(" "));
    return { zeilen, konsole: { log: m, info: m, warn: m, error: m, debug: m, trace: m } };
  }
  it("Fehlerobjekte, Texte und Objekte werden entschärft; doppelt installiert wirkt einmal", async () => {
    const { zeilen, konsole } = fang();
    installiereLogFilter(konsole);
    const einmal = konsole.error;
    installiereLogFilter(konsole);
    expect(konsole.error).toBe(einmal);
    const e = await echterDrizzleFehler();
    konsole.error("Einlösen fehlgeschlagen", e);
    konsole.warn(String(e));
    konsole.log(`GET /einladung/${TOKEN} und /turniere/1?t=${TOKEN} für ${MAIL}`);
    konsole.info({ email: MAIL, name: NAME, token: TOKEN, cookie: COOKIE, matchId: UUID, fehler: e, liste: [MAIL] });
    konsole.debug(`cookie: ${COOKIE}`);
    const text = zeilen.join("\n");
    ohneGeheimnisse(text);
    expect(text).toContain("Einlösen fehlgeschlagen");
    expect(text).toContain(UUID); // unkritische Angaben bleiben
    expect(text).toContain("/einladung/[token]");
  });
  it("der echte Next-Logger gibt nichts Geheimes mehr aus", async () => {
    const { zeilen, konsole } = fang();
    const vorher = { ...console };
    Object.assign(console, konsole);
    try {
      installiereLogFilter();
      NextLog.error(await echterDrizzleFehler());
      NextLog.warn(`Fehler bei ${MAIL}`);
    } finally {
      Object.assign(console, vorher);
    }
    expect(zeilen.length).toBe(2);
    ohneGeheimnisse(zeilen.join("\n"));
    expect(zeilen[0]).toContain("DrizzleQueryError");
  });
  it("Muster für freien Text", () => {
    expect(schwaerze(`Failed query: select 1\nparams: ${MAIL},${TOKEN}`)).toBe("Failed query: [entfernt]");
    expect(schwaerze(`Key (email)=(${MAIL}) already exists.`)).toBe("Key [entfernt] already exists.");
    expect(schwaerze(`a ${encodeURIComponent(MAIL)} b`)).toBe("a [email] b");
    expect(schwaerze(`Authorization: Bearer ${TOKEN}`)).not.toContain(TOKEN);
    expect(schwaerze("Wirklich? Ja.")).toBe("Wirklich? Ja.");
    expect(sicheresArgument(7)).toBe(7);
  });
  it("lange Eingaben bleiben schnell und hinterlassen keine halbe Adresse", () => {
    const t = Date.now();
    for (const s of ["a".repeat(100_000), "a@".repeat(50_000), `${"x ".repeat(3995)}${MAIL}`]) ohneGeheimnisse(schwaerze(s));
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe("Sentry: Ereignis nur aus der Allowlist (echter Client, Versand abgefangen)", () => {
  afterEach(async () => {
    await Sentry.close();
  });
  it("kein Parameterwert, keine Anfrage, kein Nutzer, keine Breadcrumbs; Klasse, Code, Route und digest bleiben", async () => {
    const gesendet: string[] = [];
    Sentry.init({
      dsn: "https://public@example.invalid/1",
      ...SENTRY_FILTER,
      integrations: sentryIntegrationen(Sentry),
      release: "test",
      transport: () => ({ send: async (envelope) => (gesendet.push(JSON.stringify(envelope)), {}), flush: async () => true }),
    });
    const fehler = await echterDrizzleFehler();
    Sentry.withScope((scope) => {
      scope.setUser({ email: MAIL, username: NAME });
      scope.addBreadcrumb({ message: `GET /einladung/${TOKEN}`, data: { cookie: COOKIE } });
      scope.setContext("anfrage", { url: `/turniere/1?t=${TOKEN}`, headers: { cookie: COOKIE } });
      scope.setSDKProcessingMetadata({ normalizedRequest: { url: `https://x/einladung/${TOKEN}?t=${TOKEN}`, query_string: `t=${TOKEN}`, headers: { cookie: COOKIE }, cookies: { s: "cookieGEHEIM" }, data: MAIL } });
      scope.setExtra("roh", MAIL);
      scope.setTag("frei", NAME);
      Sentry.captureException(fehler, { tags: { route: "/einladung/[token]", routeType: "render", method: "POST" }, extra: { digest: "42" } });
    });
    Sentry.captureMessage(`Meldung mit ${MAIL}`);
    await Sentry.flush(5000);
    const alles = gesendet.join("\n");
    expect(gesendet.length).toBeGreaterThan(0);
    ohneGeheimnisse(alles);
    expect(alles).toContain("DrizzleQueryError");
    expect(alles).toContain('"code":"23505"');
    expect(alles).toContain('"route":"/einladung/[token]"');
    expect(alles).toContain('"digest":"42"');
  });
});

describe("Verdrahtung", () => {
  const src = (f: string) => readFileSync(f, "utf8");
  it("instrumentation: Konsolenfilter in Produktion vor allem anderen, Sentry mit der Allowlist; nirgends mehr der rohe Fehler", () => {
    const i = src("src/instrumentation.ts");
    expect(i).toMatch(/NEXT_RUNTIME !== "nodejs"\) return;[\s\S]{0,300}if \(process\.env\.NODE_ENV === "production"\) installiereLogFilter\(\);/);
    expect(i).toMatch(/\.\.\.SENTRY_FILTER,/);
    expect(i).toMatch(/integrations: sentryIntegrationen\(Sentry\),/);
    expect(i).not.toMatch(/err\.message|request\.path/);
    expect(src("src/server/scheduler.ts")).toMatch(/console\.error\("\[scheduler\]", fehlerZeile\(error\)\)/);
    expect(src("src/auth.ts")).toMatch(/fehlerZeile\(e\)/);
  });
});
