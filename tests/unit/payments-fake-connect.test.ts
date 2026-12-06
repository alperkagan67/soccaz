import { describe, expect, it } from "vitest";
import { FakeProvider } from "@/server/payments/fake";
import { ConnectAccountInvalidError, ConnectAccountMismatchError, ConnectAccountNotReadyError, PaymentIdempotencyError, WebhookSignatureError } from "@/server/payments/provider";
import { connectEvent, expectNoCardData, readyAccount } from "../integration/helpers-connect";

// D-Vorbau (Testplan neustart/d-testplan.md, E1 bis E11, E14): der Fake kann Connect, ohne Konto verhält er sich wie vor Connect (Gegenproben).
// Bewusst nicht hier: E12 (Hauptbuch im Modell "connect" ist Produktcode, kommt mit D4; hier nur die Gebühr-Abfrage), E13 (Startsperre für Live-Schlüssel braucht connect_enabled, kommt mit D1)
// und die E10-Helfer disputeEvents/applicationFeeRefundedEvent (kommen mit D5, sie brauchen den Webhook-Code; bis dahin reicht connectEvent).
const meta = { userId: "u1", matchId: "m1" };
const charge = (extra: object = {}, key = "k1") => ({ customerId: "cus_1", paymentMethodId: "pm_1", amountCents: 800, idempotencyKey: key, metadata: meta, ...extra });
const refund = (pi: string, extra: object = {}, amountCents = 800, key = "r1") => ({ paymentIntentId: pi, amountCents, idempotencyKey: key, metadata: { userId: "u1", chargeId: "c1" }, ...extra });

describe("Fake: Konto (E1 bis E3)", () => {
  it("legt ein Konto an (gleicher Schlüssel = gleiches Konto), Start ohne Freigabe, Link ist eine Attrappe", async () => {
    const p = new FakeProvider();
    const a = await p.createConnectedAccount({ venueId: "v1", idempotencyKey: "k" });
    expect(a.id).toMatch(/^acct_fake_/);
    expect(await p.createConnectedAccount({ venueId: "v1", idempotencyKey: "k" })).toEqual(a);
    expect((await p.createConnectedAccount({ venueId: "v2", idempotencyKey: "k2" })).id).not.toBe(a.id);
    expect(await p.retrieveAccount(a.id)).toEqual({ id: a.id, chargesEnabled: false, detailsSubmitted: false, requirementsDue: ["external_account"], disabledReason: null });
    const { url } = await p.createAccountLink({ accountId: a.id, returnUrl: "https://x.invalid/r", refreshUrl: "https://x.invalid/f" });
    expect(new URL(url).hostname.endsWith(".invalid")).toBe(true);
  });
  it("Gegenprobe: unbekanntes Konto liefert null, Link dafür wirft; Zustand setzen wirkt, getrennt wirft", async () => {
    const p = new FakeProvider();
    expect(await p.retrieveAccount("acct_fake_nope")).toBeNull();
    await expect(p.createAccountLink({ accountId: "acct_fake_nope", returnUrl: "a", refreshUrl: "b" })).rejects.toBeInstanceOf(ConnectAccountNotReadyError);
    expect(() => p.setAccountState("acct_fake_nope", {})).toThrow();
    const id = await readyAccount(p, "v1");
    expect((await p.retrieveAccount(id))?.chargesEnabled).toBe(true);
    p.setAccountState(id, { deauthorized: true });
    await expect(p.retrieveAccount(id)).rejects.toBeInstanceOf(ConnectAccountInvalidError);
  });
});

describe("Fake: Direct Charge (E6) und Klon (E5)", () => {
  it("bucht auf dem Konto mit Provision, merkt beides am Intent und protokolliert es", async () => {
    const p = new FakeProvider();
    const acct = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: acct, applicationFeeCents: 80 }));
    expect(r.status).toBe("succeeded");
    expect((await p.retrievePaymentIntent(r.id, { stripeAccount: acct }))).toMatchObject({ stripeAccount: acct, applicationFeeCents: 80, amountCents: 800 });
    expect(p.calls.find((c) => c.method === "createPaymentIntent")?.args).toMatchObject({ stripeAccount: acct, applicationFeeCents: 80 });
  });
  it("Gegenprobe: ohne Konto exakt wie vor Connect (kein Konto-Feld am Intent, kein Konto im Protokoll)", async () => {
    const p = new FakeProvider();
    const r = await p.createPaymentIntent(charge());
    const intent = await p.retrievePaymentIntent(r.id);
    expect(intent).not.toHaveProperty("stripeAccount");
    expect(p.calls.find((c) => c.method === "createPaymentIntent")?.args).toEqual({ amountCents: 800, idempotencyKey: "k1", metadata: meta, customerId: "cus_1" });
  });
  it("lehnt ab: Konto nicht bereit/unbekannt/getrennt, Provision über Betrag, Provision ohne Konto", async () => {
    const p = new FakeProvider();
    const roh = (await p.createConnectedAccount({ venueId: "v1", idempotencyKey: "k" })).id;
    await expect(p.createPaymentIntent(charge({ stripeAccount: roh, applicationFeeCents: 10 }))).rejects.toBeInstanceOf(ConnectAccountNotReadyError);
    await expect(p.createPaymentIntent(charge({ stripeAccount: "acct_fake_nope" }))).rejects.toBeInstanceOf(ConnectAccountNotReadyError);
    const acct = await readyAccount(p, "v1");
    await expect(p.createPaymentIntent(charge({ stripeAccount: acct, applicationFeeCents: 801 }))).rejects.toThrow();
    await expect(p.createPaymentIntent(charge({ stripeAccount: acct, applicationFeeCents: -1 }))).rejects.toThrow();
    await expect(p.createPaymentIntent(charge({ applicationFeeCents: 10 }))).rejects.toThrow();
    p.setAccountState(acct, { deauthorized: true });
    await expect(p.createPaymentIntent(charge({ stripeAccount: acct }))).rejects.toBeInstanceOf(ConnectAccountInvalidError);
    p.setAccountState(acct, { deauthorized: false, disabledReason: "rejected.fraud" });
    await expect(p.createPaymentIntent(charge({ stripeAccount: acct }))).rejects.toBeInstanceOf(ConnectAccountNotReadyError);
  });
  it("Klon: zeigt dieselbe Anzeige, gehört dem Konto, wird verbraucht (auch bei abgelehnter Karte)", async () => {
    const p = new FakeProvider();
    const acct = await readyAccount(p, "v1");
    p.registerCard({ id: "pm_1", brand: "mastercard", last4: "4444" });
    const klon = await p.clonePaymentMethod({ customerId: "cus_1", paymentMethodId: "pm_1", stripeAccount: acct, idempotencyKey: "c1" });
    expect(await p.retrievePaymentMethod(klon.id)).toEqual({ id: klon.id, brand: "mastercard", last4: "4444" });
    expect(p.wasConsumed(klon.id)).toBe(false);
    p.setChargeOutcome("u1", "declined");
    const r = await p.createPaymentIntent(charge({ paymentMethodId: klon.id, stripeAccount: acct, applicationFeeCents: 80 }));
    expect(r.status).toBe("failed");
    expect(p.wasConsumed(klon.id)).toBe(true);
    const log = JSON.stringify(p.calls.filter((c) => c.method === "clonePaymentMethod" || c.method === "createPaymentIntent"));
    expect(log).not.toContain("pm_1"); // das Original steht nie im Protokoll des Klonens
    expectNoCardData(log.replace(klon.id, "<klon>"));
  });
  it("Klon eines anderen Kontos wird abgelehnt; Klon auf nicht bereitem Konto ebenso", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const b = await readyAccount(p, "v2");
    const klon = await p.clonePaymentMethod({ customerId: "cus_1", paymentMethodId: "pm_1", stripeAccount: a, idempotencyKey: "c1" });
    await expect(p.createPaymentIntent(charge({ paymentMethodId: klon.id, stripeAccount: b }))).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    const roh = (await p.createConnectedAccount({ venueId: "v3", idempotencyKey: "k3" })).id;
    await expect(p.clonePaymentMethod({ customerId: "c", paymentMethodId: "pm", stripeAccount: roh, idempotencyKey: "c2" })).rejects.toBeInstanceOf(ConnectAccountNotReadyError);
  });
  it("gleicher Schlüssel mit anderem Konto ist ein Idempotenz-Konflikt, mit gleichem Konto dieselbe ID", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const b = await readyAccount(p, "v2");
    const r1 = await p.createPaymentIntent(charge({ stripeAccount: a }));
    expect((await p.createPaymentIntent(charge({ stripeAccount: a }))).id).toBe(r1.id);
    await expect(p.createPaymentIntent(charge({ stripeAccount: b }))).rejects.toBeInstanceOf(PaymentIdempotencyError);
    await expect(p.createPaymentIntent(charge())).rejects.toBeInstanceOf(PaymentIdempotencyError); // Konto weg ist auch ein Konflikt
  });
});

describe("Fake: Konto muss zur Zahlung passen (E7)", () => {
  it("jeder Folgeaufruf mit falschem oder fehlendem Konto wirft, mit richtigem klappt er", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const b = await readyAccount(p, "v2");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    for (const opts of [{ stripeAccount: b }, undefined]) {
      await expect(p.retrievePaymentIntent(r.id, opts)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
      await expect(p.cancelPaymentIntent(r.id, opts)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
      await expect(p.retrieveChargeFee(r.id, opts)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
      await expect(p.retrievePaymentIntentSecret(r.id, opts)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
      await expect(p.createRefund(refund(r.id, opts ?? {}))).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    }
    expect((await p.retrievePaymentIntentSecret(r.id, { stripeAccount: a }))?.clientSecret).toContain("_secret_fake");
    expect(await p.cancelPaymentIntent(r.id, { stripeAccount: a })).toEqual({ status: "canceled" });
  });
  it("Gegenprobe: Zahlung ohne Konto wird mit Konto abgelehnt, ohne Konto wie bisher bedient", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge());
    await expect(p.retrievePaymentIntent(r.id, { stripeAccount: a })).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    await expect(p.createRefund(refund(r.id, { stripeAccount: a }))).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    expect((await p.createRefund(refund(r.id))).status).toBe("succeeded");
    expect((await p.retrievePaymentIntent("pi_unbekannt"))).toBeNull(); // unbekannte IDs wie bisher
  });
  it("Streit: Konto der Streit-Daten muss passen", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    p.setDispute({ id: "dp_1", account: a });
    p.setDispute({ id: "dp_2" });
    expect(await p.retrieveDispute("dp_1", { stripeAccount: a })).toMatchObject({ id: "dp_1" });
    await expect(p.retrieveDispute("dp_1")).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    expect(await p.retrieveDispute("dp_2")).toMatchObject({ id: "dp_2" });
    await expect(p.retrieveDispute("dp_2", { stripeAccount: a })).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    expect(await p.retrieveDispute("dp_none")).toBeNull();
  });
});

describe("Fake: Erstattung mit Provision (E8) und Fehlerbilder (E9)", () => {
  it("Vollerstattung gibt die ganze Provision zurück, ohne Schalter keine", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    expect(await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }))).toMatchObject({ status: "succeeded", applicationFeeRefundCents: 80 });
    const r2 = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }, "k2"));
    expect(await p.createRefund(refund(r2.id, { stripeAccount: a }, 800, "r2"))).toMatchObject({ applicationFeeRefundCents: 0 });
    expect(p.calls.filter((c) => c.method === "createRefund")[0].args).toMatchObject({ stripeAccount: a, refundApplicationFee: true });
  });
  it("Teilerstattungen: anteilig, kumuliert floor, letzte gleicht aus, nie mehr als eingezogen", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    const teil = async (cents: number, key: string) => (await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }, cents, key))).applicationFeeRefundCents;
    expect(await teil(300, "t1")).toBe(30); // floor(80*300/800)
    expect(await teil(500, "t2")).toBe(50); // Rest, Summe 80
    // über den Betrag hinaus: wie Stripe abgelehnt (kein Erfolg mit 0), der Rest bleibt unberührt
    const zuviel = await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }, 100, "t3"));
    expect(zuviel).toMatchObject({ status: "failed", failureCode: "charge_already_refunded" });
    expect(zuviel).not.toHaveProperty("applicationFeeRefundCents");
    const q = new FakeProvider();
    const b = await readyAccount(q, "v1");
    const r2 = await q.createPaymentIntent(charge({ stripeAccount: b, applicationFeeCents: 99, amountCents: 799 }));
    const t = async (c: number, k: string) => (await q.createRefund({ ...refund(r2.id, { stripeAccount: b, refundApplicationFee: true }, c, k) })).applicationFeeRefundCents ?? 0;
    const summe = (await t(1, "a")) + (await t(400, "b")) + (await t(398, "c"));
    expect(summe).toBe(99);
  });
  it("Fehlerbilder: Konto ohne Guthaben und getrennte Verbindung liefern ein Ergebnis, kein Wurf; error wirft weiter", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    p.setRefundOutcome("u1", "insufficient_funds");
    expect(await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }))).toMatchObject({ status: "failed", failureCode: "balance_insufficient" });
    p.setRefundOutcome("u1", "account_invalid");
    expect(await p.createRefund(refund(r.id, { stripeAccount: a }, 800, "r2"))).toMatchObject({ status: "failed", failureCode: "account_invalid" });
    p.setRefundOutcome("u1", "succeeded");
    p.setAccountState(a, { deauthorized: true });
    expect(await p.createRefund(refund(r.id, { stripeAccount: a }, 800, "r3"))).toMatchObject({ status: "failed", failureCode: "account_invalid" });
    p.setRefundOutcome("u1", "error");
    p.setAccountState(a, { deauthorized: false });
    await expect(p.createRefund(refund(r.id, { stripeAccount: a }, 800, "r4"))).rejects.toThrow("Netz weg");
  });
  it("Gegenprobe: ohne Konto bleiben alle bisherigen Ausgänge und das Ergebnis ohne Provisionsfeld", async () => {
    const p = new FakeProvider();
    const r = await p.createPaymentIntent(charge());
    const ok = await p.createRefund(refund(r.id));
    expect(ok).toEqual({ id: expect.stringMatching(/^re_fake_/), status: "succeeded", failureCode: null });
    expect(ok).not.toHaveProperty("applicationFeeRefundCents");
    for (const [outcome, status, code] of [["pending", "pending", null], ["failed", "failed", "refund_failed"], ["disputed", "failed", "charge_disputed"]] as const) {
      p.setRefundOutcome("u1", outcome);
      expect(await p.createRefund(refund(r.id, {}, 800, `x-${outcome}`))).toMatchObject({ status, failureCode: code });
    }
  });
});

describe("Fake: Testtreue zu Stripe (Review D-Vorbau)", () => {
  it("leeres Konto wird überall abgelehnt statt als 'kein Konto' gebucht; Gegenprobe: undefined ist kein Konto", async () => {
    const p = new FakeProvider();
    const r = await p.createPaymentIntent(charge());
    await expect(p.createPaymentIntent(charge({ stripeAccount: "" }, "k2"))).rejects.toThrow("leer");
    await expect(p.createRefund(refund(r.id, { stripeAccount: "" }))).rejects.toThrow("leer");
    for (const lauf of [() => p.retrievePaymentIntent(r.id, { stripeAccount: "" }), () => p.cancelPaymentIntent(r.id, { stripeAccount: "" }), () => p.retrieveChargeFee(r.id, { stripeAccount: "" }), () => p.retrievePaymentIntentSecret(r.id, { stripeAccount: "" }), () => p.retrieveDispute("dp_1", { stripeAccount: "" })]) await expect(lauf()).rejects.toThrow("leer");
    expect((await p.retrievePaymentIntent(r.id, { stripeAccount: undefined }))?.id).toBe(r.id);
    expect((await p.createRefund(refund(r.id, { stripeAccount: undefined }))).status).toBe("succeeded");
  });
  it("Wiederholung mit Wiederhol-Modus: gleicher Schlüssel mit anderem Konto ist ein Konflikt, nicht die alte Antwort; gleiches Konto liefert die alte Antwort", async () => {
    const p = new FakeProvider();
    p.setRefundReplay(true);
    const a = await readyAccount(p, "v1");
    const b = await readyAccount(p, "v2");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    const erste = await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }));
    expect(await p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }))).toEqual(erste); // Gegenprobe: gleiche Anfrage, alte Antwort
    // Schlüssel der ersten Erstattung (r1) mit einer Zahlung auf Konto b bzw. ohne Konto: Konflikt, nicht die alte Antwort
    const rb = await p.createPaymentIntent(charge({ stripeAccount: b }, "kb"));
    await expect(p.createRefund(refund(rb.id, { stripeAccount: b }))).rejects.toBeInstanceOf(PaymentIdempotencyError);
    const ro = await p.createPaymentIntent(charge({}, "ko"));
    await expect(p.createRefund(refund(ro.id, {}))).rejects.toBeInstanceOf(PaymentIdempotencyError); // Konto weg ebenso
    await expect(p.createRefund(refund(r.id, { stripeAccount: b }))).rejects.toBeInstanceOf(ConnectAccountMismatchError); // falsches Konto zur Zahlung bleibt ein Mismatch
  });
});

describe("Fake: Über-Erstattung und Gebühr (Review D-Vorbau)", () => {
  it("lehnt eine Erstattung über den erstattbaren Rest ab; Gegenprobe: genau der Rest geht, eine Wiederholung zählt nicht doppelt", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    const erst = (cents: number, key: string) => p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }, cents, key));
    expect((await erst(900, "z1")).failureCode).toBe("charge_already_refunded"); // schon die erste ist zu groß
    expect((await erst(500, "z2")).status).toBe("succeeded");
    expect((await erst(500, "z3")).failureCode).toBe("charge_already_refunded"); // nur 300 übrig
    expect((await erst(500, "z2")).status).toBe("succeeded"); // Wiederholung von z2 (gleicher Schlüssel): kein zweites Mal gezählt
    expect((await erst(300, "z4")).status).toBe("succeeded"); // genau der Rest
    expect((await erst(1, "z5")).failureCode).toBe("charge_already_refunded");
  });
  it("Gegenprobe: ohne Konto bleibt das Verhalten wie vor Connect (keine Prüfung des Rests)", async () => {
    const p = new FakeProvider();
    const r = await p.createPaymentIntent(charge());
    expect((await p.createRefund(refund(r.id, {}, 800, "a1"))).status).toBe("succeeded");
    expect((await p.createRefund(refund(r.id, {}, 800, "a2"))).status).toBe("succeeded");
  });
  it("gleicher Schlüssel zweimal (ohne Wiederhol-Modus) gibt dieselbe Provision zurück, ohne die Basis zu verschieben", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    const erst = (cents: number, key: string) => p.createRefund(refund(r.id, { stripeAccount: a, refundApplicationFee: true }, cents, key));
    expect((await erst(300, "w1")).applicationFeeRefundCents).toBe(30);
    expect((await erst(300, "w1")).applicationFeeRefundCents).toBe(30); // Wiederholung: gleich
    expect((await erst(500, "w2")).applicationFeeRefundCents).toBe(50); // Basis unverändert: Summe genau 80
  });
  it("E12: die Gebühr einer Zahlung auf dem Konto kommt mit dem richtigen Konto, ohne oder mit falschem Konto nicht", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const b = await readyAccount(p, "v2");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    expect(await p.retrieveChargeFee(r.id, { stripeAccount: a })).toBeNull(); // noch nicht verfügbar (Standard)
    p.setFee(r.id, 31);
    expect(await p.retrieveChargeFee(r.id, { stripeAccount: a })).toBe(31);
    await expect(p.retrieveChargeFee(r.id, { stripeAccount: b })).rejects.toBeInstanceOf(ConnectAccountMismatchError);
    await expect(p.retrieveChargeFee(r.id)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
  });
});

describe("Fake: Connect-Webhook mit eigenem Schlüssel (E4, E10)", () => {
  it("liest ein signiertes Ereignis mit Konto; Plattform- und Connect-Schlüssel sind getrennt", () => {
    const p = new FakeProvider();
    const e = connectEvent(p, "account.updated", { id: "acct_fake_1", charges_enabled: true }, "acct_fake_1", { created: 1700000000 });
    expect(p.constructConnectWebhookEvent(e.rawBody, e.signature)).toEqual({ id: e.id, type: "account.updated", object: { id: "acct_fake_1", charges_enabled: true }, created: 1700000000, account: "acct_fake_1" });
    expect(() => p.constructWebhookEvent(e.rawBody, e.signature)).toThrow(WebhookSignatureError); // am Plattform-Endpunkt ungültig
    const plattform = p.signEvent({ id: "evt_1", type: "charge.dispute.created", object: {} }, Math.floor(Date.now() / 1000));
    expect(() => p.constructConnectWebhookEvent(plattform.rawBody, plattform.signature)).toThrow(WebhookSignatureError); // und umgekehrt
  });
  it("lehnt fehlende, falsche, alte und kaputte Signaturen ab; Gegenprobe: das Plattform-Ereignis hat kein Konto", () => {
    const p = new FakeProvider();
    const e = connectEvent(p, "account.updated", {}, "acct_fake_1");
    expect(() => p.constructConnectWebhookEvent(e.rawBody, null)).toThrow(WebhookSignatureError);
    expect(() => p.constructConnectWebhookEvent(e.rawBody + " ", e.signature)).toThrow(WebhookSignatureError);
    const alt = connectEvent(p, "account.updated", {}, "acct_fake_1", { timestamp: Math.floor(Date.now() / 1000) - 3600 });
    expect(() => p.constructConnectWebhookEvent(alt.rawBody, alt.signature)).toThrow(WebhookSignatureError);
    const roh = p.signEvent({ id: "evt_2", type: "payment_intent.succeeded", object: {} }, Math.floor(Date.now() / 1000));
    expect(p.constructWebhookEvent(roh.rawBody, roh.signature)).not.toHaveProperty("account");
  });
  it("Rückbuchungs-Ereignisse tragen das Konto; die Ereignis-ID trägt das Aufräum-Präfix", () => {
    const p = new FakeProvider();
    const e = connectEvent(p, "application_fee.refunded", { id: "fee_1", amount_refunded: 80 }, "acct_fake_1");
    expect(e.id).toMatch(/^evt_cn_/);
    expect(p.constructConnectWebhookEvent(e.rawBody, e.signature).account).toBe("acct_fake_1");
  });
});

describe("Fake: Rennen und 3-D Secure (E11, E14)", () => {
  it("holdNextCharge hält die Abbuchung bis release", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    const { release } = p.holdNextCharge();
    let fertig = false;
    const lauf = p.createPaymentIntent(charge({ stripeAccount: a })).then((r) => ((fertig = true), r));
    await new Promise((r) => setTimeout(r, 20));
    expect(fertig).toBe(false);
    release();
    expect((await lauf).status).toBe("succeeded");
    expect((await p.createPaymentIntent(charge({ stripeAccount: a }, "k9"))).status).toBe("succeeded"); // Gegenprobe: danach keine Sperre mehr
  });
  it("3-D Secure auf dem Konto: requires_action, Secret nur mit passendem Konto", async () => {
    const p = new FakeProvider();
    const a = await readyAccount(p, "v1");
    p.setChargeOutcome("u1", "requires_action");
    const r = await p.createPaymentIntent(charge({ stripeAccount: a, applicationFeeCents: 80 }));
    expect(r).toMatchObject({ status: "requires_action", failureCode: "authentication_required" });
    expect((await p.retrievePaymentIntentSecret(r.id, { stripeAccount: a }))?.intent).toMatchObject({ status: "requires_action", stripeAccount: a });
    await expect(p.retrievePaymentIntentSecret(r.id)).rejects.toBeInstanceOf(ConnectAccountMismatchError);
  });
});
