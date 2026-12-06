import { describe, expect, it } from "vitest";
import { StripeProvider } from "@/server/payments/stripe";
import { ConnectNotImplementedError, PaymentsUnavailableError } from "@/server/payments/provider";

describe("StripeProvider: Fail-Closed für Connect (bis D1)", () => {
  const p = new StripeProvider({}); // ohne Schlüssel: ein Netzaufruf wäre PaymentsUnavailableError, der Wächter greift davor
  const meta = { userId: "u1" };
  const charge = { customerId: "c", paymentMethodId: "pm", amountCents: 800, idempotencyKey: "k", metadata: meta };
  const refund = { paymentIntentId: "pi_abc", amountCents: 800, idempotencyKey: "r", metadata: { userId: "u1", chargeId: "c1" } };

  it("verweigert Konto und Provision bei jedem Aufruf, vor dem Schlüssel", async () => {
    await expect(p.createPaymentIntent({ ...charge, stripeAccount: "acct_x" })).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.createPaymentIntent({ ...charge, applicationFeeCents: 80 })).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.createRefund({ ...refund, stripeAccount: "acct_x" })).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.createRefund({ ...refund, refundApplicationFee: true })).rejects.toBeInstanceOf(ConnectNotImplementedError);
    const opts = { stripeAccount: "acct_x" };
    await expect(p.retrievePaymentIntent("pi", opts)).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.cancelPaymentIntent("pi", opts)).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.retrieveChargeFee("pi", opts)).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.retrievePaymentIntentSecret("pi", opts)).rejects.toBeInstanceOf(ConnectNotImplementedError);
    await expect(p.retrieveDispute("dp", opts)).rejects.toBeInstanceOf(ConnectNotImplementedError);
  });

  it("Gegenprobe: ohne Konto läuft der bisherige Weg (hier: kein Schlüssel, also PaymentsUnavailableError statt des Wächters)", async () => {
    const vorher = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    try {
      for (const lauf of [() => p.createPaymentIntent(charge), () => p.createRefund(refund), () => p.retrievePaymentIntent("pi_abc"), () => p.cancelPaymentIntent("pi_abc"), () => p.retrieveChargeFee("pi_abc"), () => p.retrieveDispute("dp_abc")]) {
        const fehler = await lauf().then(() => null, (e: unknown) => e);
        expect(fehler).not.toBeInstanceOf(ConnectNotImplementedError);
        expect(fehler).toBeInstanceOf(PaymentsUnavailableError);
      }
    } finally {
      if (vorher !== undefined) process.env.STRIPE_SECRET_KEY = vorher;
    }
  });
});
