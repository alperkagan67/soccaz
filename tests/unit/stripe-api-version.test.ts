import { readFileSync } from "node:fs";
import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STRIPE_API_VERSION, StripeProvider } from "@/server/payments/stripe";

// Backlog 183: die Stripe-API-Version ist gepinnt (Weg A: der Pin ist die bisher wirksame Version von stripe-node 23.1.0, Laufzeitwirkung null).
// Schritt 2 (Bump auf 23.2.0): die Standardversion der Bibliothek weicht jetzt bewusst vom Pin ab (fest im Test, LIB_DEFAULT_BEKANNT); ein weiterer Wechsel der Bibliothek macht den Test rot und muss neu entschieden werden.
const LIB_DEFAULT_BEKANNT = "2026-11-18.endive";
const libDefault = (Stripe as unknown as { API_VERSION: string }).API_VERSION;

describe("Stripe: gepinnte API-Version", () => {
  it("Abweichung ist BEWUSST (Bump 23.2.0, Weg A): die Bibliothek startet mit 2026-11-18.endive, der Pin bleibt auf 2026-10-28.endive", () => {
    expect(libDefault).toBe(LIB_DEFAULT_BEKANNT); // wechselt die Bibliothek ihre Standardversion erneut (24.x), wird dieser Test rot: bewusst neu entscheiden
    expect(STRIPE_API_VERSION).toBe("2026-10-28.endive");
    expect(STRIPE_API_VERSION).not.toBe(libDefault);
  });

  it("Struktur: new Stripe(...) in stripe.ts bekommt apiVersion aus der Konstante", () => {
    const src = readFileSync("src/server/payments/stripe.ts", "utf8");
    expect(src).toMatch(/new Stripe\(key, \{ apiVersion: STRIPE_API_VERSION as unknown as Stripe\.StripeConfig\["apiVersion"\],/);
    expect(src.match(/new Stripe\(/g)).toHaveLength(1); // keine zweite, ungepinnte Instanz
  });

  it("Verhalten: mit dem Pin sendet stripe-node den Header Stripe-Version (gemocktes HTTP)", async () => {
    const seen: Headers[] = [];
    const fetchFn = vi.fn(async (_url: string, init: { headers: HeadersInit }) => {
      seen.push(new Headers(init.headers));
      return new Response(JSON.stringify({ id: "cus_test", object: "customer" }), { status: 200, headers: { "content-type": "application/json", "request-id": "req_test" } });
    });
    // gleiche Optionen wie im Anbieter, nur das HTTP wird durch ein Fetch-Mock ersetzt (der Pin kommt aus der exportierten Konstante)
    const StripeCtor = Stripe as unknown as new (key: string, opts: object) => Stripe;
    const real = new StripeCtor("sk_test_dummy", { apiVersion: STRIPE_API_VERSION, httpClient: Stripe.createFetchHttpClient(fetchFn as unknown as typeof fetch) });
    await real.customers.create({ email: "a@test.local" });
    expect(seen[0].get("Stripe-Version")).toBe("2026-10-28.endive");
  });

  it("Verhalten (Anbieter selbst): der Provider übergibt apiVersion an den Konstruktor von Stripe", async () => {
    vi.resetModules();
    const ctor = vi.fn();
    vi.doMock("stripe", () => ({ default: class { constructor(key: string, opts: object) { ctor(key, opts); } customers = { create: async () => ({ id: "cus_x" }) }; } }));
    const mod = await import("@/server/payments/stripe");
    const p = new mod.StripeProvider({ secretKey: "sk_test_dummy" });
    await p.createCustomer({ userId: "u", email: "a@test.local", idempotencyKey: "k" });
    expect(ctor).toHaveBeenCalledTimes(1);
    expect(ctor.mock.calls[0][1]).toMatchObject({ apiVersion: mod.STRIPE_API_VERSION, maxNetworkRetries: 2, timeout: 15_000 });
    vi.doUnmock("stripe");
  });
});
