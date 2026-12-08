import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_SCHLUESSEL_MELDUNG, liveSchluesselVerboten } from "@/lib/startsperre";

// Der Testmodus (PAYMENTS_FAKE=1) hat Vorrang vor dem Anbieter-Schlüssel; ein Live-Schlüssel außerhalb der Produktion verweigert den Start.
// Alle Schlüssel hier sind erfundene Attrappen (zusammengesetzt, damit kein Geheimnis-Scanner anschlägt).
const attrappe = (art: "sk" | "rk", modus: "live" | "test") => [art, modus, "x"].join("_");

beforeEach(() => {
  vi.resetModules(); // der Anbieter wird je Prozess zwischengespeichert
  vi.stubEnv("NEXT_PHASE", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function umgebung(werte: { NODE_ENV: string; PAYMENTS_FAKE: string; STRIPE_SECRET_KEY: string }) {
  for (const [k, v] of Object.entries(werte)) vi.stubEnv(k, v);
}
const anbieter = async () => (await (await import("@/server/payments/provider")).getPaymentProvider()).name;
const anzeige = async () => (await import("@/server/payments")).activeProvider();

describe("Anbieterwahl", () => {
  it.each(["development", "test"])("%s: PAYMENTS_FAKE=1 mit gesetztem Schlüssel ergibt den Fake, nie Stripe", async (modus) => {
    for (const key of [attrappe("sk", "test"), attrappe("sk", "live")]) {
      vi.resetModules();
      umgebung({ NODE_ENV: modus, PAYMENTS_FAKE: "1", STRIPE_SECRET_KEY: key });
      expect(await anbieter()).toBe("fake");
      expect(await anzeige()).toBe("dev");
    }
  });

  it("Schlüssel ohne PAYMENTS_FAKE ergibt Stripe", async () => {
    umgebung({ NODE_ENV: "development", PAYMENTS_FAKE: "", STRIPE_SECRET_KEY: attrappe("sk", "test") });
    expect(await anbieter()).toBe("stripe");
    expect(await anzeige()).toBe("stripe");
  });

  it("Produktion mit PAYMENTS_FAKE=1: harter Fehler, auch mit Schlüssel; die Anzeige nennt keinen Anbieter", async () => {
    umgebung({ NODE_ENV: "production", PAYMENTS_FAKE: "1", STRIPE_SECRET_KEY: attrappe("sk", "live") });
    await expect(anbieter()).rejects.toThrow(/PAYMENTS_FAKE=1 ist in Produktion verboten/);
    expect(await anzeige()).toBeNull();
  });

  it("Live-Schlüssel außerhalb der Produktion ohne PAYMENTS_FAKE: kein Anbieter, die Meldung enthält den Wert nicht", async () => {
    umgebung({ NODE_ENV: "development", PAYMENTS_FAKE: "", STRIPE_SECRET_KEY: attrappe("sk", "live") });
    const fehler = await anbieter().then(
      () => null,
      (e: Error) => e.message,
    );
    expect(fehler).toBe(LIVE_SCHLUESSEL_MELDUNG);
    expect(fehler).not.toContain(attrappe("sk", "live"));
  });

  it("Produktion mit Live-Schlüssel: Stripe", async () => {
    umgebung({ NODE_ENV: "production", PAYMENTS_FAKE: "", STRIPE_SECRET_KEY: attrappe("sk", "live") });
    expect(await anbieter()).toBe("stripe");
  });
});

describe("Startprüfung Anbieter-Schlüssel", () => {
  it("nur das Präfix zählt: Live außerhalb der Produktion verboten, Testschlüssel und Produktion erlaubt", () => {
    for (const art of ["sk", "rk"] as const) {
      expect(liveSchluesselVerboten({ NODE_ENV: "development", STRIPE_SECRET_KEY: attrappe(art, "live") })).toBe(true);
      expect(liveSchluesselVerboten({ NODE_ENV: "test", STRIPE_SECRET_KEY: ` "${attrappe(art, "live")}"` })).toBe(true);
      expect(liveSchluesselVerboten({ STRIPE_SECRET_KEY: attrappe(art, "live") })).toBe(true);
      expect(liveSchluesselVerboten({ NODE_ENV: "development", STRIPE_SECRET_KEY: attrappe(art, "test") })).toBe(false);
      expect(liveSchluesselVerboten({ NODE_ENV: "production", STRIPE_SECRET_KEY: attrappe(art, "live") })).toBe(false);
    }
    expect(liveSchluesselVerboten({ NODE_ENV: "development", STRIPE_SECRET_KEY: "" })).toBe(false);
    expect(liveSchluesselVerboten({ NODE_ENV: "development" })).toBe(false);
  });

  it("register(): Abbruch im Dev-Server mit Live-Schlüssel (auch mit PAYMENTS_FAKE=1), Start mit Testschlüssel und in Produktion mit Live-Schlüssel", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("SENTRY_DSN", "");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENABLE_SCHEDULER", "0");
    vi.stubEnv("TURNIER_ONLY", "0");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { register } = await import("@/instrumentation");

    umgebung({ NODE_ENV: "development", PAYMENTS_FAKE: "1", STRIPE_SECRET_KEY: attrappe("sk", "live") });
    await expect(register()).rejects.toThrow(LIVE_SCHLUESSEL_MELDUNG);
    expect(err.mock.calls.flat().join(" ")).toContain("Live-Schlüssel");
    expect(err.mock.calls.flat().join(" ")).not.toContain(attrappe("sk", "live"));

    umgebung({ NODE_ENV: "development", PAYMENTS_FAKE: "", STRIPE_SECRET_KEY: attrappe("sk", "test") });
    await expect(register()).resolves.toBeUndefined();

    umgebung({ NODE_ENV: "production", PAYMENTS_FAKE: "", STRIPE_SECRET_KEY: attrappe("sk", "live") });
    await expect(register()).resolves.toBeUndefined();
  });
});

describe("Wächter: es gibt keinen zweiten Weg zum Anbieter", () => {
  const quellen = (dir: string): string[] =>
    existsSync(dir)
      ? readdirSync(dir).flatMap((n) => {
          const p = join(dir, n);
          return statSync(p).isDirectory() ? quellen(p) : /\.(ts|tsx|mts|mjs|js)$/.test(n) ? [p.replaceAll("\\", "/")] : [];
        })
      : [];
  const alle = [...quellen("src"), ...quellen("scripts")];
  // Backlog 721e: Quellen EINMAL beim Laden der Datei lesen; im Testfall zählt das Lesen gegen das Zeitlimit und kippt unter Last.
  const INHALT = new Map(alle.map((f) => [f, readFileSync(f, "utf8")]));
  const mit = (muster: RegExp) => alle.filter((f) => muster.test(INHALT.get(f)!)).sort();

  it("die Stripe-Bibliothek wird nur in stripe.ts geladen, StripeProvider nur in provider.ts erzeugt", () => {
    expect(alle.length).toBeGreaterThan(100);
    expect(mit(/(from\s+|require\(|import\()["']stripe["']/)).toEqual(["src/server/payments/stripe.ts"]);
    expect(mit(/new StripeProvider\(/)).toEqual(["src/server/payments/provider.ts"]);
  });
});
