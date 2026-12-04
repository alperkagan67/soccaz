export type Provider = "dev" | "stripe";

/** Welcher Anbieter ist aktiv? PAYMENTS_FAKE=1 geht immer vor (nie Stripe; in Produktion dann keiner, siehe src/lib/startsperre.ts). Sonst Stripe, sobald ein Schlüssel gesetzt ist. Lokal und in Tests der Entwicklungs-Anbieter. In Produktion ohne Schlüssel: keiner. (012 M6b: Aufladung, Rabattcodes und Checkout sind entfernt; nur diese Anzeige in den Einstellungen bleibt.) */
export function activeProvider(): Provider | null {
  if (process.env.PAYMENTS_FAKE === "1") return process.env.NODE_ENV !== "production" ? "dev" : null;
  if (process.env.STRIPE_SECRET_KEY) return "stripe";
  if (process.env.NODE_ENV !== "production" || process.env.PAYMENTS_DEV_PROVIDER === "1") return "dev";
  return null;
}
