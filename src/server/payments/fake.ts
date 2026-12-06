import { createHash } from "node:crypto";
import { signStripePayload, verifyStripeSignature } from "@/lib/stripe-signature";
import {
  ConnectAccountInvalidError,
  ConnectAccountMismatchError,
  ConnectAccountNotReadyError,
  PaymentIdempotencyError,
  WebhookSignatureError,
  type CardDisplay,
  type ChargeResult,
  type ConnectAccountState,
  type ConnectOptions,
  type ConnectProvider,
  type FoundIntent,
  type ProviderEvent,
  type RefundResult,
} from "./provider";

/** Steuerbarer Ausgang einer Abbuchung im FakeProvider. "error" wirft (Ergebnis unbekannt). */
export type FakeChargeOutcome = "succeeded" | "declined" | "requires_action" | "processing" | "error" | "idempotency_mismatch";

export const FAKE_WEBHOOK_SECRET = "whsec_fake_for_tests";
/** Signierschlüssel des Connect-Endpunkts im Fake (Vertrag 015): ein ANDERER als der der Plattform, damit die Tests die Trennung beweisen. Bewusst kein Stripe-Muster (kein Geheimnis, nur Testkonstante). */
export const FAKE_CONNECT_SIGNING_KEY = "fake-connect-signing-key-for-tests";
/** Steuerbarer Ausgang einer Erstattung im FakeProvider. insufficient_funds (Hallenkonto ohne Guthaben) und account_invalid (Verbindung getrennt) liefern ein fehlgeschlagenes Ergebnis, keinen Fehler. */
export type FakeRefundOutcome = "succeeded" | "pending" | "failed" | "disputed" | "error" | "insufficient_funds" | "account_invalid";
const short = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 16);

type RefundInput = Parameters<ConnectProvider["createRefund"]>[0];

/** Nur bei Connect-Aufrufen ins Protokoll: ohne Konto bleiben die Einträge in calls exakt wie vor Connect. */
const connectArgs = (input: { stripeAccount?: string; applicationFeeCents?: number; refundApplicationFee?: boolean }) =>
  input.stripeAccount ? { stripeAccount: input.stripeAccount, ...(input.applicationFeeCents !== undefined ? { applicationFeeCents: input.applicationFeeCents } : {}), ...(input.refundApplicationFee !== undefined ? { refundApplicationFee: input.refundApplicationFee } : {}) } : {};

/** Anbieter für Tests und lokale Entwicklung: deterministisch, ohne Netz, ohne Schlüssel. Gleicher idempotencyKey ergibt dieselbe ID. */
export class FakeProvider implements ConnectProvider {
  readonly name = "fake" as const;
  readonly calls: { method: string; args: unknown }[] = [];
  private readonly cards = new Map<string, CardDisplay>();
  private readonly detached = new Set<string>();
  private readonly unusable = new Set<string>();
  private readonly outcomes = new Map<string, FakeChargeOutcome>();
  private readonly fees = new Map<string, number | null>();

  // Connect-Zustand (Vertrag 015). Die Methoden dazu stehen im Abschnitt "Connect" weiter unten; ohne stripeAccount bleibt all das ungenutzt.
  private readonly accounts = new Map<string, { venueId: string; chargesEnabled: boolean; detailsSubmitted: boolean; requirementsDue: string[]; disabledReason: string | null; deauthorized: boolean }>();
  private readonly accountKeys = new Map<string, string>();
  private readonly clones = new Map<string, { account: string; source: string; consumed: boolean }>();
  private readonly keyAccounts = new Map<string, string | null>();
  private chargeGate: Promise<void> | null = null;
  private readonly refundKeyAccounts = new Map<string, string | null>(); // Idempotenzschlüssel einer Erstattung -> Konto (leer = ohne Konto)
  private readonly refundedSoFar = new Map<string, { amount: number; fee: number }>(); // je PaymentIntent: erstatteter Betrag und zurückgegebene Provision (kumuliert)
  private readonly refundCounted = new Set<string>(); // Schlüssel, deren Betrag schon in refundedSoFar zählt (eine Wiederholung zählt nicht doppelt)

  constructor(
    private readonly webhookSecret = FAKE_WEBHOOK_SECRET,
    private readonly connectSigningKey = FAKE_CONNECT_SIGNING_KEY,
  ) {}

  async createCustomer(input: { userId: string; email: string; idempotencyKey: string }) {
    this.calls.push({ method: "createCustomer", args: { userId: input.userId } });
    return { id: `cus_fake_${short(input.idempotencyKey)}` };
  }

  async createSetupIntent(input: { customerId: string; userId: string; idempotencyKey: string }) {
    this.calls.push({ method: "createSetupIntent", args: { customerId: input.customerId, userId: input.userId } });
    const id = `seti_fake_${short(input.idempotencyKey)}`;
    return { id, clientSecret: `${id}_secret_fake` };
  }

  /** Test-Hilfe: legt fest, was retrievePaymentMethod für diese ID liefert. */
  registerCard(card: CardDisplay) {
    this.cards.set(card.id, card);
  }

  async retrievePaymentMethod(id: string): Promise<CardDisplay> {
    this.calls.push({ method: "retrievePaymentMethod", args: { id } });
    const quelle = this.clones.get(id)?.source ?? id; // Connect: der Klon zeigt dieselbe Anzeige wie die gespeicherte Karte
    const karte = this.cards.get(quelle) ?? { id: quelle, brand: "visa", last4: "4242" };
    return quelle === id ? karte : { ...karte, id };
  }

  async detachPaymentMethod(id: string) {
    this.calls.push({ method: "detachPaymentMethod", args: { id } });
    this.detached.add(id);
  }

  /** Test-Hilfe (M4b): Ausgang von deleteCustomer je Kunde (Standard: ok); "error" wirft einen Netzfehler. Geloeschte Kunden stehen in deletedCustomers. */
  readonly deletedCustomers = new Set<string>();
  private readonly deleteOutcome = new Map<string, "ok" | "error">();
  setDeleteCustomerOutcome(customerId: string | "*", outcome: "ok" | "error") {
    this.deleteOutcome.set(customerId, outcome);
  }
  async deleteCustomer(customerId: string): Promise<void> {
    this.probe("deleteCustomer");
    this.calls.push({ method: "deleteCustomer", args: { customerId } });
    if ((this.deleteOutcome.get(customerId) ?? this.deleteOutcome.get("*")) === "error") throw new Error("Netz weg");
    this.deletedCustomers.add(customerId); // zweiter Aufruf fuer denselben Kunden: weiter Erfolg (idempotent)
  }

  /** Test-Hilfe: macht dieses Zahlungsmittel unbrauchbar (abgelaufen, gelöst) oder wieder nutzbar. */
  setUsable(id: string, usable: boolean) {
    if (usable) this.unusable.delete(id);
    else this.unusable.add(id);
  }

  /** Test-Hilfe: Ausgang der nächsten Abbuchungen je Nutzer (Standard succeeded). */
  setChargeOutcome(userId: string, outcome: FakeChargeOutcome) {
    this.outcomes.set(userId, outcome);
  }

  /** Test-Hilfe: echte Gebühr je PaymentIntent (oder für alle, Standard null = noch nicht verfügbar). */
  setFee(paymentIntentId: string | "*", fee: number | null) {
    this.fees.set(paymentIntentId, fee);
  }

  /** Test-Hilfe: Wird gesetzt, protokolliert der Fake jeden Netzaufruf, der innerhalb einer Datenbanktransaktion passiert. */
  inTransaction: (() => boolean) | null = null;
  readonly violations: string[] = [];
  private probe(method: string) {
    if (this.inTransaction?.()) this.violations.push(method);
  }

  async createPaymentIntent(input: Parameters<ConnectProvider["createPaymentIntent"]>[0]): Promise<ChargeResult> {
    this.probe("createPaymentIntent");
    this.calls.push({ method: "createPaymentIntent", args: { amountCents: input.amountCents, idempotencyKey: input.idempotencyKey, metadata: input.metadata, customerId: input.customerId, ...connectArgs(input) } });
    if (this.chargeGate) await this.chargeGate; // Test-Haken (Rennen): wartet, bis holdNextCharge() freigegeben wird
    this.requireValidAccountId(input.stripeAccount);
    const konto = input.stripeAccount;
    if (konto) {
      this.requireReadyAccount(konto);
      const fee = input.applicationFeeCents;
      if (fee !== undefined && (!Number.isInteger(fee) || fee < 0 || fee > input.amountCents)) throw new Error("Ungültige Provision (application_fee_amount)");
      const klon = this.clones.get(input.paymentMethodId);
      if (klon && klon.account !== konto) throw new ConnectAccountMismatchError(); // der Klon gehört einem anderen Konto
    } else if (input.applicationFeeCents !== undefined) {
      throw new Error("Provision ohne Konto"); // Direct Charge braucht ein Konto
    }
    // Idempotenz: derselbe Schlüssel mit einem ANDEREN Konto ist ein Parameterkonflikt (wie bei Stripe), kein unbekannter Ausgang
    if (this.keyAccounts.has(input.idempotencyKey) && this.keyAccounts.get(input.idempotencyKey) !== (konto ?? null)) throw new PaymentIdempotencyError();
    this.keyAccounts.set(input.idempotencyKey, konto ?? null);
    const outcome = this.outcomes.get(input.metadata.userId) ?? "succeeded";
    if (outcome === "error") throw new Error("Netz weg");
    if (outcome === "idempotency_mismatch") throw new PaymentIdempotencyError();
    const id = `pi_fake_${short(input.idempotencyKey)}`; // gleicher Schlüssel, gleicher PaymentIntent (wie bei Stripe)
    const klon = this.clones.get(input.paymentMethodId);
    if (klon) klon.consumed = true; // ein Klon gilt für genau eine Abbuchung, egal wie sie ausgeht
    // Der Fake merkt sich den Zustand, den "Stripe" jetzt haette (fuer retrievePaymentIntent); setIntentStatus ueberschreibt ihn in Tests
    const remember = (status: FoundIntent["status"], failureCode: string | null) => {
      this.intents.set(id, { id, status, amountCents: input.amountCents, currency: "eur", customerId: input.customerId, failureCode, ...(konto ? { stripeAccount: konto, applicationFeeCents: input.applicationFeeCents ?? null } : {}) });
    };
    if (outcome === "succeeded") {
      remember("succeeded", null);
      return { id, status: "succeeded", failureCode: null };
    }
    if (outcome === "processing") {
      remember("processing", null);
      return { id, status: "processing", failureCode: null };
    }
    if (outcome === "requires_action") {
      remember("requires_action", "authentication_required");
      return { id, status: "requires_action", failureCode: "authentication_required" };
    }
    remember("failed", "card_declined");
    return { id, status: "failed", failureCode: "card_declined" };
  }

  /** Test-Hilfe: Ausgang der Erstattungen je Nutzer (Standard succeeded). "error" wirft (unbekannt). */
  private readonly refundOutcomes = new Map<string, FakeRefundOutcome>();
  setRefundOutcome(userId: string, outcome: FakeRefundOutcome) {
    this.refundOutcomes.set(userId, outcome);
  }

  async createRefund(input: RefundInput): Promise<RefundResult> {
    this.probe("createRefund");
    this.calls.push({ method: "createRefund", args: { paymentIntentId: input.paymentIntentId, amountCents: input.amountCents, idempotencyKey: input.idempotencyKey, metadata: input.metadata, ...connectArgs(input) } });
    // Konto zuerst prüfen, auch bei einer Wiederholung (2): gleicher Schlüssel mit anderem Konto ist ein Konflikt, nicht die alte Antwort
    this.requireValidAccountId(input.stripeAccount);
    const gespeichertesKonto = this.intents.get(input.paymentIntentId)?.stripeAccount ?? null;
    if (this.intents.has(input.paymentIntentId) && gespeichertesKonto !== (input.stripeAccount ?? null)) throw new ConnectAccountMismatchError(); // Konto passt nicht zur Zahlung: abgelehnt, der Schlüssel wird nicht belegt
    const bisherigesKonto = this.refundKeyAccounts.get(input.idempotencyKey);
    if (bisherigesKonto !== undefined && bisherigesKonto !== (input.stripeAccount ?? null)) throw new PaymentIdempotencyError();
    this.refundKeyAccounts.set(input.idempotencyKey, input.stripeAccount ?? null);
    const cached = this.replayRefunds ? this.refundReplay.get(input.idempotencyKey) : undefined;
    if (cached) return cached; // Wiederholung mit gleichem Schluessel: Stripe liefert 24 h lang die ALTE Antwort ohne neue Erstattung
    const result = await this.createRefundFresh(input);
    if (this.replayRefunds) this.refundReplay.set(input.idempotencyKey, result);
    if (this.beforeRefundResult) await this.beforeRefundResult(input); // Test-Haken: hier laeuft das Sendefenster (Stripe hat angenommen, unser Ergebnis ist noch nicht verbucht)
    return result;
  }

  /** Test-Hilfe: wird in createRefund nach der Antwort und VOR der Rueckgabe ausgefuehrt (Sendefenster, z. B. ein Webhook mitten im Versand). */
  beforeRefundResult: ((input: { paymentIntentId: string; idempotencyKey: string }) => Promise<void>) | null = null;

  /** Test-Hilfe: Wiederhol-Modus wie Stripe (gleicher Schluessel = gleiche alte Antwort). */
  private replayRefunds = false;
  private readonly refundReplay = new Map<string, RefundResult>();
  setRefundReplay(on: boolean) {
    this.replayRefunds = on;
  }

  private async createRefundFresh(input: RefundInput): Promise<RefundResult> {
    const gespeichert = this.intents.get(input.paymentIntentId)?.stripeAccount ?? null;
    const bekannt = this.intents.has(input.paymentIntentId);
    if (input.stripeAccount) {
      if (bekannt && gespeichert !== input.stripeAccount) throw new ConnectAccountMismatchError(); // das Konto muss zur Zahlung passen
      if (this.accounts.get(input.stripeAccount)?.deauthorized) return { id: "", status: "failed", failureCode: "account_invalid" }; // Verbindung getrennt: kontrolliertes Scheitern
    } else if (gespeichert) {
      throw new ConnectAccountMismatchError(); // eine Zahlung auf einem Konto wird nie ohne dieses Konto erstattet
    }
    const outcome = this.refundOutcomes.get(input.metadata.userId) ?? "succeeded";
    if (outcome === "error") throw new Error("Netz weg");
    const id = `re_fake_${short(input.idempotencyKey)}`;
    if (outcome === "disputed") return { id: "", status: "failed", failureCode: "charge_disputed" };
    if (outcome === "failed") return { id, status: "failed", failureCode: "refund_failed" };
    if (outcome === "insufficient_funds") return { id, status: "failed", failureCode: "balance_insufficient" };
    if (outcome === "account_invalid") return { id: "", status: "failed", failureCode: "account_invalid" };
    const status = outcome === "pending" ? "pending" : "succeeded";
    if (!input.stripeAccount) return { id, status, failureCode: null }; // ohne Konto exakt wie vor Connect
    // Wie Stripe: mehr als der noch erstattbare Rest wird abgelehnt (charge_already_refunded). Eine Wiederholung desselben Schlüssels zählt nicht noch einmal.
    const gezahlt = this.intents.get(input.paymentIntentId)?.amountCents ?? null;
    const schon = this.refundedSoFar.get(input.paymentIntentId)?.amount ?? 0;
    const wiederholung = this.refundCounted.has(input.idempotencyKey);
    if (!wiederholung && gezahlt !== null && schon + input.amountCents > gezahlt) return { id: "", status: "failed", failureCode: "charge_already_refunded" };
    this.refundCounted.add(input.idempotencyKey);
    return { id, status, failureCode: null, applicationFeeRefundCents: input.refundApplicationFee ? this.returnFee(input) : 0 };
  }

  /** Provision anteilig zurück: kumuliert floor(Provision × erstattet / gezahlt), die letzte Erstattung gleicht den Rest aus; nie mehr als eingezogen. */
  private readonly feeByKey = new Map<string, number>(); // gleicher Schlüssel = gleiche Provisionsrückgabe (wie bei Stripe), nie ein zweites Mal gerechnet
  private returnFee(input: RefundInput): number {
    const bekannt = this.feeByKey.get(input.idempotencyKey);
    if (bekannt !== undefined) return bekannt;
    const neu = this.returnFeeNeu(input);
    this.feeByKey.set(input.idempotencyKey, neu);
    return neu;
  }

  private returnFeeNeu(input: RefundInput): number {
    const intent = this.intents.get(input.paymentIntentId);
    const fee = intent?.applicationFeeCents ?? 0;
    const gezahlt = intent?.amountCents ?? 0;
    if (!fee || !gezahlt) return 0;
    const bisher = this.refundedSoFar.get(input.paymentIntentId) ?? { amount: 0, fee: 0 };
    const amount = Math.min(gezahlt, bisher.amount + input.amountCents);
    const kumuliert = Math.min(fee, Math.floor((fee * amount) / gezahlt));
    this.refundedSoFar.set(input.paymentIntentId, { amount, fee: kumuliert });
    return kumuliert - bisher.fee;
  }

  /** Test-Hilfe: PaymentIntents, die die Suche zu Spiel und Nutzer liefert (z. B. ein Treffer, obwohl unsere Anfrage als Netzfehler endete). */
  private readonly found = new Map<string, FoundIntent[]>();
  setFound(matchId: string, userId: string, list: FoundIntent[]) {
    this.found.set(`${matchId}:${userId}`, list);
  }

  /** Test-Hilfe: Zustand eines PaymentIntents bei "Stripe" (retrieve). Von uns angelegte PaymentIntents kennt der Fake mit dem Ausgang der Anlage; unbekannte IDs liefern null. */
  private readonly intents = new Map<string, FoundIntent>();
  setIntentStatus(id: string, status: FoundIntent["status"], extra: Partial<FoundIntent> = {}) {
    this.intents.set(id, { id, status, amountCents: 800, currency: "eur", customerId: null, failureCode: null, ...extra });
  }

  /** Test-Hilfe: das Fake-Secret eines PaymentIntents ist 'pi_..._secret_fake'; Zustand wie bei retrievePaymentIntent. */
  async retrievePaymentIntentSecret(paymentIntentId: string, opts?: ConnectOptions): Promise<{ intent: FoundIntent; clientSecret: string } | null> {
    this.probe("retrievePaymentIntentSecret");
    this.calls.push({ method: "retrievePaymentIntentSecret", args: { paymentIntentId, ...connectArgs(opts ?? {}) } });
    this.requireMatchingAccount(paymentIntentId, opts);
    const intent = this.intents.get(paymentIntentId);
    return intent ? { intent, clientSecret: `${paymentIntentId}_secret_fake` } : null;
  }

  /** Test-Hilfe (M4a): ein Streit-Objekt, das retrieveDispute liefert (wie bei Stripe samt Balance-Transactions). */
  private readonly disputes = new Map<string, Record<string, unknown>>();
  setDispute(dispute: Record<string, unknown> & { id: string }) {
    this.disputes.set(dispute.id, dispute);
  }
  async retrieveDispute(disputeId: string, opts?: ConnectOptions): Promise<Record<string, unknown> | null> {
    this.probe("retrieveDispute");
    this.calls.push({ method: "retrieveDispute", args: { disputeId, ...connectArgs(opts ?? {}) } });
    this.requireValidAccountId(opts?.stripeAccount);
    const streit = this.disputes.get(disputeId) ?? null;
    const konto = typeof streit?.account === "string" ? streit.account : null;
    if (streit && (konto ?? null) !== (opts?.stripeAccount ?? null)) throw new ConnectAccountMismatchError();
    return streit;
  }

  async retrievePaymentIntent(paymentIntentId: string, opts?: ConnectOptions): Promise<FoundIntent | null> {
    this.probe("retrievePaymentIntent");
    this.calls.push({ method: "retrievePaymentIntent", args: { paymentIntentId, ...connectArgs(opts ?? {}) } });
    this.requireMatchingAccount(paymentIntentId, opts);
    return this.intents.get(paymentIntentId) ?? null;
  }

  /** Test-Hilfe: Ergebnis von cancelPaymentIntent je PaymentIntent (Standard: canceled); "error" wirft einen Netzfehler. */
  private readonly cancelOutcome = new Map<string, "canceled" | "succeeded" | "other" | "error">();
  setCancelOutcome(paymentIntentId: string, outcome: "canceled" | "succeeded" | "other" | "error") {
    this.cancelOutcome.set(paymentIntentId, outcome);
  }

  async cancelPaymentIntent(paymentIntentId: string, opts?: ConnectOptions): Promise<{ status: "canceled" | "succeeded" | "other" }> {
    this.probe("cancelPaymentIntent");
    this.calls.push({ method: "cancelPaymentIntent", args: { paymentIntentId, ...connectArgs(opts ?? {}) } });
    this.requireMatchingAccount(paymentIntentId, opts);
    const outcome = this.cancelOutcome.get(paymentIntentId) ?? "canceled";
    if (outcome === "error") throw new Error("Netzfehler (Test)");
    return { status: outcome };
  }

  async findPaymentIntents(input: { matchId: string; userId: string }): Promise<FoundIntent[]> {
    this.probe("findPaymentIntents");
    this.calls.push({ method: "findPaymentIntents", args: input });
    return this.found.get(`${input.matchId}:${input.userId}`) ?? [];
  }

  async retrieveChargeFee(paymentIntentId: string, opts?: ConnectOptions): Promise<number | null> {
    this.probe("retrieveChargeFee");
    this.calls.push({ method: "retrieveChargeFee", args: { paymentIntentId, ...connectArgs(opts ?? {}) } });
    this.requireMatchingAccount(paymentIntentId, opts);
    return this.fees.has(paymentIntentId) ? (this.fees.get(paymentIntentId) ?? null) : (this.fees.get("*") ?? null);
  }

  async isPaymentMethodUsable(id: string, customerId: string) {
    this.calls.push({ method: "isPaymentMethodUsable", args: { id, customerId } });
    return !this.unusable.has(id) && !this.detached.has(id);
  }

  // ---------------------------------------------------------------------------------------------
  // Connect (Vertrag 015, nur Test-Infrastruktur): Konten, Klone, Webhook mit eigenem Schlüssel. Ohne stripeAccount ändert nichts davon das bisherige Verhalten.
  // ---------------------------------------------------------------------------------------------

  async createConnectedAccount(input: { venueId: string; idempotencyKey: string }): Promise<{ id: string }> {
    this.probe("createConnectedAccount");
    this.calls.push({ method: "createConnectedAccount", args: { venueId: input.venueId } });
    const id = this.accountKeys.get(input.idempotencyKey) ?? `acct_fake_${short(input.idempotencyKey)}`; // gleicher Schlüssel, gleiches Konto
    this.accountKeys.set(input.idempotencyKey, id);
    if (!this.accounts.has(id)) this.accounts.set(id, { venueId: input.venueId, chargesEnabled: false, detailsSubmitted: false, requirementsDue: ["external_account"], disabledReason: null, deauthorized: false });
    return { id };
  }

  async createAccountLink(input: { accountId: string; returnUrl: string; refreshUrl: string }): Promise<{ url: string }> {
    this.probe("createAccountLink");
    this.calls.push({ method: "createAccountLink", args: { accountId: input.accountId } });
    if (!this.accounts.has(input.accountId)) throw new ConnectAccountNotReadyError();
    return { url: `https://connect.fake.invalid/onboarding/${input.accountId}` }; // Attrappe: .invalid ist nie auflösbar, es geht nie ein Netzaufruf hinaus
  }

  async retrieveAccount(accountId: string): Promise<ConnectAccountState | null> {
    this.probe("retrieveAccount");
    this.calls.push({ method: "retrieveAccount", args: { accountId } });
    const a = this.accounts.get(accountId);
    if (!a) return null;
    if (a.deauthorized) throw new ConnectAccountInvalidError();
    return { id: accountId, chargesEnabled: a.chargesEnabled, detailsSubmitted: a.detailsSubmitted, requirementsDue: [...a.requirementsDue], disabledReason: a.disabledReason };
  }

  /** Test-Hilfe: setzt den Stand eines Kontos (Onboarding fertig, gesperrt, getrennt). deauthorized: alle Folgeaufrufe mit diesem Konto scheitern wie bei Stripe nach der Trennung. */
  setAccountState(accountId: string, state: { chargesEnabled?: boolean; detailsSubmitted?: boolean; requirementsDue?: string[]; disabledReason?: string | null; deauthorized?: boolean }) {
    const a = this.accounts.get(accountId);
    if (!a) throw new Error(`Unbekanntes Fake-Konto ${accountId}`);
    Object.assign(a, state);
  }

  async clonePaymentMethod(input: { customerId: string; paymentMethodId: string; stripeAccount: string; idempotencyKey: string }): Promise<{ id: string }> {
    this.probe("clonePaymentMethod");
    this.calls.push({ method: "clonePaymentMethod", args: { customerId: input.customerId, stripeAccount: input.stripeAccount } }); // nie die Karten-ID des Originals ins Protokoll tragen müssen: nur Kunde und Konto
    this.requireReadyAccount(input.stripeAccount);
    const id = `pm_fake_clone_${short(input.idempotencyKey)}`;
    if (!this.clones.has(id)) this.clones.set(id, { account: input.stripeAccount, source: input.paymentMethodId, consumed: false });
    return { id };
  }

  /** Test-Hilfe: wurde der Klon durch eine Abbuchung verbraucht? */
  wasConsumed(cloneId: string) {
    return this.clones.get(cloneId)?.consumed === true;
  }

  /** Test-Hilfe (Rennen): die NÄCHSTE Abbuchung wartet in createPaymentIntent, bis release() aufgerufen wird; so laufen zwei Läufe wirklich gleichzeitig. */
  holdNextCharge(): { release: () => void } {
    let release!: () => void;
    this.chargeGate = new Promise<void>((resolve) => {
      release = () => {
        this.chargeGate = null;
        resolve();
      };
    });
    return { release };
  }

  constructConnectWebhookEvent(rawBody: string, signature: string | null): ProviderEvent {
    if (!verifyStripeSignature(rawBody, signature, this.connectSigningKey)) throw new WebhookSignatureError();
    let e: { id?: unknown; type?: unknown; created?: unknown; account?: unknown; data?: { object?: unknown } };
    try {
      e = JSON.parse(rawBody);
    } catch {
      throw new WebhookSignatureError();
    }
    if (typeof e.id !== "string" || typeof e.type !== "string") throw new WebhookSignatureError();
    return { id: e.id, type: e.type, object: (e.data?.object ?? {}) as Record<string, unknown>, created: typeof e.created === "number" ? e.created : undefined, account: typeof e.account === "string" ? e.account : undefined };
  }

  /** Test-Hilfe: ein mit dem Connect-Schlüssel signiertes Ereignis eines verbundenen Kontos (roher Body und Header), wie von Stripe. */
  signConnectEvent(event: { id: string; type: string; object: Record<string, unknown>; created?: number }, account: string, timestamp?: number) {
    const rawBody = JSON.stringify({ id: event.id, type: event.type, created: event.created, account, data: { object: event.object } });
    return { rawBody, signature: signStripePayload(rawBody, this.connectSigningKey, timestamp) };
  }

  private requireReadyAccount(accountId: string) {
    const a = this.accounts.get(accountId);
    if (!a) throw new ConnectAccountNotReadyError();
    if (a.deauthorized) throw new ConnectAccountInvalidError();
    if (!a.chargesEnabled || a.disabledReason) throw new ConnectAccountNotReadyError();
  }

  /** Das Konto der Anfrage muss zum Konto der gespeicherten Zahlung passen (beide leer = Zahlung ohne Konto, wie bisher). Unbekannte IDs prüft der Fake nicht (wie bisher: null). */
  /** Wie Stripe (und der Wächter im StripeProvider): ein gesetztes, aber leeres Konto ist ungültig, nie "kein Konto". */
  private requireValidAccountId(account: string | undefined) {
    if (account !== undefined && account === "") throw new Error("Ungültiges Konto (leer)");
  }

  private requireMatchingAccount(paymentIntentId: string, opts?: ConnectOptions) {
    this.requireValidAccountId(opts?.stripeAccount);
    const intent = this.intents.get(paymentIntentId);
    if (opts?.stripeAccount && this.accounts.get(opts.stripeAccount)?.deauthorized) throw new ConnectAccountInvalidError();
    if (!intent) return;
    if ((intent.stripeAccount ?? null) !== (opts?.stripeAccount ?? null)) throw new ConnectAccountMismatchError();
  }

  wasDetached(id: string) {
    return this.detached.has(id);
  }

  constructWebhookEvent(rawBody: string, signature: string | null): ProviderEvent {
    if (!verifyStripeSignature(rawBody, signature, this.webhookSecret)) throw new WebhookSignatureError();
    let e: { id?: unknown; type?: unknown; created?: unknown; data?: { object?: unknown } };
    try {
      e = JSON.parse(rawBody);
    } catch {
      throw new WebhookSignatureError();
    }
    if (typeof e.id !== "string" || typeof e.type !== "string") throw new WebhookSignatureError();
    return { id: e.id, type: e.type, object: (e.data?.object ?? {}) as Record<string, unknown>, created: typeof e.created === "number" ? e.created : undefined };
  }

  /** Test-Hilfe: ein signiertes Ereignis (roher Body und Header) wie von Stripe. */
  signEvent(event: { id: string; type: string; object: Record<string, unknown>; created?: number }, timestamp?: number) {
    const rawBody = JSON.stringify({ id: event.id, type: event.type, created: event.created, data: { object: event.object } });
    return { rawBody, signature: signStripePayload(rawBody, this.webhookSecret, timestamp) };
  }
}
