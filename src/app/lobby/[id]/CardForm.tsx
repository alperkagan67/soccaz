"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Stripe } from "@stripe/stripe-js";
// "/pure": der Standard-Import lädt js.stripe.com schon beim Import (auch im Testmodus); so erst beim ersten Aufruf von loadStripe (Backlog 607)
import { loadStripe } from "@stripe/stripe-js/pure";
import { createCardSetupAction } from "@/server/payments/card-actions";
import { fakeCardReadyAction } from "@/server/payments/fake-card-actions";
import { activateStoredCard } from "./stored-card";
import { ZP } from "@/lib/zahlungspflicht-texte";

// Gesperrt (ohne Häkchen) sieht gesperrt aus; gleiche Klassen wie beim Bereit-Knopf (LobbyClient).
const GESPERRT = "disabled:!bg-transparent disabled:!text-muted disabled:!border-dashed disabled:!border-[var(--control-line)] disabled:!cursor-not-allowed disabled:!filter-none";

let stripePromise: Promise<Stripe | null> | null = null;
/** Der öffentliche Schlüssel kommt nur aus NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (nie im Code). Ohne Schlüssel gibt es kein Formular. */
function getStripe(): Promise<Stripe | null> | null {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!key) return null;
  // Scheitert das Laden (z. B. Netz), nicht merken: das nächste Anzeigen versucht es erneut
  stripePromise ??= loadStripe(key).catch((fehler: unknown) => {
    stripePromise = null;
    throw fehler;
  });
  return stripePromise;
}

/** Nach dem Bestätigen setzt der Webhook den Platz auf "Karte hinterlegt"; die Seite lädt dafür ein paar Mal neu. */
function useRefreshSoon() {
  const router = useRouter();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return () => {
    router.refresh();
    timers.current = [1500, 4000, 8000].map((ms) => setTimeout(() => router.refresh(), ms));
  };
}

function ConfirmStep({ onDone, quiet = false }: { onDone: () => void; quiet?: boolean }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!stripe || !elements) return;
        setBusy(true);
        setError(undefined);
        const result = await stripe.confirmSetup({ elements, redirect: "if_required", confirmParams: { return_url: window.location.href } });
        setBusy(false);
        if (result.error) setError(result.error.message ?? "Die Karte konnte nicht hinterlegt werden.");
        else onDone();
      }}
    >
      <PaymentElement />
      <button className={`btn ${quiet ? "btn-ghost" : "btn-primary"} w-full`} disabled={!stripe || busy} data-testid="card-confirm">{busy ? "Bitte warten…" : "Karte speichern"}</button>
      {error && <p className="error" role="alert" data-testid="card-error">{error}</p>}
    </form>
  );
}

/**
 * Karte hinterlegen (Vertrag 012, AC-1). Zuerst der Mandatstext mit Zustimmung, dann das Stripe-Formular (Stripe Elements: die Karte geht nie über
 * unseren Server). Mit `fake` (nur Tests, PAYMENTS_FAKE=1) gibt es stattdessen den Knopf "Testkarte hinterlegen".
 */
export function CardForm({ matchId, mandateText, fake, stored, change = false, onFake, quiet = false, showMinHint = true }: { matchId?: string; onFake?: () => Promise<{ error?: string }>; mandateText: string; fake: boolean; stored?: { brand: string | null; last4: string } | null; change?: boolean; quiet?: boolean; /** Hinweis zum Mindestbetrag; bei einem kostenlosen Spiel (Preis 0) nie: dort wird nichts abgebucht und nichts angehoben (charge-run.ts) */ showMinHint?: boolean }) {
  const refreshSoon = useRefreshSoon();
  const [accepted, setAccepted] = useState(false);
  const [clientSecret, setClientSecret] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const stripe = fake ? null : getStripe(); // im Testmodus nie Stripe.js laden; sonst wie bisher schon beim Anzeigen
  stripe?.catch(() => {}); // ohne gemountetes Formular wartet niemand auf das Versprechen

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      if (fake && onFake) {
        const r = await onFake(); // Turnier (012 M5-3): Testkarte ohne Platz in einem Spiel
        if (r.error) setError(r.error);
        else {
          setDone(true);
          refreshSoon();
        }
      } else if (fake && matchId === undefined) {
        setError("Im Testmodus gibt es die Testkarte nur in der Lobby."); // im Konto ohne Spiel gibt es keinen Platz, den die Testkarte bereit machen könnte
      } else if (fake && matchId !== undefined) {
        const r = await fakeCardReadyAction(matchId);
        if (r.error) setError(r.error);
        else {
          setDone(true);
          refreshSoon();
        }
      } else {
        const r = await createCardSetupAction({ matchId, mandateAccepted: accepted });
        if (r.ok) setClientSecret(r.clientSecret);
        else setError(r.error);
      }
    } catch {
      setError("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    } finally {
      setBusy(false);
    }
  }

  const [useNew, setUseNew] = useState(false);
  /** Wechsel zum Formular für eine neue Karte: die Zustimmung gilt je Mandat-Schritt und wird zurückgesetzt, der Spieler muss sie dort neu geben. */
  function switchToNewCard() {
    setAccepted(false);
    setUseNew(true);
  }
  const showStored = Boolean(stored) && !useNew;

  async function useStored() {
    setBusy(true);
    setError(undefined);
    try {
      if (matchId === undefined) return; // die gespeicherte Karte gilt je Platz in einer Lobby
      const r = await activateStoredCard({ matchId, mandateAccepted: accepted });
      if (r.ok) {
        setDone(true);
        refreshSoon();
      } else {
        setError(r.error);
        if (r.needsNewCard) switchToNewCard(); // gespeicherte Karte unbrauchbar: neues Formular anbieten
      }
    } catch {
      setError("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p className="text-sm text-muted" role="status">Karte wird gespeichert…</p>;
  if (!fake && !stripe) return <p className="text-sm text-muted" data-testid="card-unavailable">Die Kartenzahlung ist gerade nicht verfügbar.</p>;

  if (showStored && stored) {
    return (
      <div className="space-y-3" data-testid="card-stored">
        <p className="text-sm">Gespeicherte Karte: <strong>{stored.brand ? `${stored.brand} ` : ""}•••• {stored.last4}</strong></p>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm" htmlFor="card-mandate-stored">
          <input id="card-mandate-stored" type="checkbox" className="mt-0.5 size-6 shrink-0" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span data-testid="card-mandate">{mandateText}</span>
        </label>
        {showMinHint && <p className="text-sm text-muted" data-testid="card-min-hint">{ZP.cardMinHint}</p>}
        <button className={`btn ${quiet ? "btn-ghost" : "btn-primary"} w-full`} disabled={busy || !accepted} onClick={useStored} data-testid="card-use-stored">{busy ? "Bitte warten…" : ZP.cardUseStored}</button>
        <button type="button" className="btn btn-ghost w-full" onClick={switchToNewCard}>{ZP.cardOther}</button>
        {error && <p className="error" role="alert" data-testid="card-error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="card-form">
      {clientSecret && stripe ? (
        <Elements stripe={stripe} options={{ clientSecret, appearance: { theme: "night" } }}>
          <ConfirmStep quiet={quiet} onDone={() => { setDone(true); refreshSoon(); }} />
        </Elements>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm" htmlFor="card-mandate">
            <input id="card-mandate" type="checkbox" className="mt-0.5 size-6 shrink-0" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            <span data-testid="card-mandate">{mandateText}</span>
          </label>
          {showMinHint && <p className="text-sm text-muted" data-testid="card-min-hint">{ZP.cardMinHint}</p>}
          <button className={`btn ${quiet ? "btn-ghost" : "btn-primary"} w-full ${accepted ? "" : GESPERRT}`} disabled={busy || !accepted} onClick={start} data-testid={fake ? "card-fake" : "card-start"}>
            {busy ? "Bitte warten…" : fake ? (change ? "Testkarte ändern" : "Testkarte hinterlegen") : change ? ZP.cardChange : ZP.cardSave}
          </button>
        </>
      )}
      {error && <p className="error" role="alert" data-testid="card-error">{error}</p>}
    </div>
  );
}
