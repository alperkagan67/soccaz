"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Stripe } from "@stripe/stripe-js";
// "/pure": der Standard-Import lädt js.stripe.com schon beim Import (auch im Testmodus); so erst beim ersten Aufruf von loadStripe (Backlog 607)
import { loadStripe } from "@stripe/stripe-js/pure";
import { createAuthorizationAction, createTournamentAuthorizationAction } from "@/server/payments/authorize-actions";
import { fakeAuthorizeAction, fakeAuthorizeTournamentAction } from "@/server/payments/fake-card-actions";
import { ZP } from "@/lib/zahlungspflicht-texte";

let stripePromise: Promise<Stripe | null> | null = null;
/** Der öffentliche Schlüssel kommt nur aus NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (nie im Code). */
function getStripe(): Promise<Stripe | null> | null {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!key) return null;
  // Scheitert das Laden (z. B. Netz beim Anzeigen), nicht merken: der Klick versucht es erneut
  stripePromise ??= loadStripe(key).catch((fehler: unknown) => {
    stripePromise = null;
    throw fehler;
  });
  return stripePromise;
}

/**
 * "Zahlung freigeben" (Vertrag 012, M3c-1c, AC-7): Die Bank verlangt eine Freigabe (3-D-Secure). Die Server-Aktion liefert NUR dem Betroffenen das clientSecret seines offenen Versuchs;
 * Stripe.js (handleNextAction) schliesst die Pruefung ab. Das Ergebnis im Browser bucht NICHTS: gebucht wird allein ueber den Webhook; die Seite laedt danach neu. Das Secret
 * liegt nur im Speicher dieser Funktion (kein State, kein Log, keine URL). Mit `fake` (nur Tests) gibt es stattdessen zwei Knoepfe, die ein Fake-Webhook-Ereignis ausloesen.
 */
export function AuthorizeButton({ matchId, target, fake, quiet = false }: ({ matchId: string; target?: undefined } | { matchId?: undefined; target: { tournamentId: string } }) & { fake: boolean; quiet?: boolean }) {
  const main = quiet ? "btn btn-ghost" : "btn btn-primary"; // quiet: ein anderer Knopf ist die Hauptaktion (AC-30)
  const tournamentId = target?.tournamentId;
  const router = useRouter();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Stripe.js schon beim Anzeigen laden, damit die Freigabe der Bank beim Klick nicht wartet; im Testmodus nie
  useEffect(() => {
    if (!fake) void getStripe()?.catch(() => {}); // ein Ladefehler zeigt sich beim Klick
  }, [fake]);

  const refreshSoon = () => {
    router.refresh();
    timers.current.forEach(clearTimeout); // fruehere Timer aufraeumen, sonst ueberschreibt der naechste Klick sie (Timer liefen unkontrolliert weiter)
    timers.current = [1500, 4000, 8000].map((ms) => setTimeout(() => router.refresh(), ms));
  };

  async function startFake(outcome: "ok" | "fail") {
    setBusy(true);
    setError(undefined);
    try {
      const r = tournamentId ? await fakeAuthorizeTournamentAction(tournamentId, outcome) : await fakeAuthorizeAction(matchId ?? "", outcome);
      if (r.error) setError(r.error);
      else refreshSoon();
    } catch {
      setError("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const stripe = await getStripe();
      if (!stripe) {
        setError("Die Kartenzahlung ist gerade nicht verfügbar.");
        return;
      }
      const res = tournamentId ? await createTournamentAuthorizationAction(tournamentId) : await createAuthorizationAction(matchId ?? "");
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const result = await stripe.handleNextAction({ clientSecret: res.clientSecret });
      if (result.error) setError("Die Freigabe hat nicht geklappt. Du kannst es noch einmal versuchen oder deine Karte ändern.");
      refreshSoon(); // gebucht wird erst, wenn der Webhook eintrifft; die Seite laedt dafuer ein paar Mal neu
    } catch {
      setError("Das hat gerade nicht geklappt. Bitte versuche es noch einmal."); // bewusst ohne Fehlerobjekt: dort koennte ein Secret stehen
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2" data-testid="authorize">
      {fake ? (
        <>
          <button className={`${main} w-full`} disabled={busy} onClick={() => startFake("ok")} data-testid="authorize-fake">
            {busy ? "Bitte warten…" : "Zahlung freigeben (Test)"}
          </button>
          <button className="btn btn-ghost w-full" disabled={busy} onClick={() => startFake("fail")} data-testid="authorize-fake-fail">
            Freigabe scheitern lassen (Test)
          </button>
        </>
      ) : (
        <button className={`${main} w-full`} disabled={busy} onClick={start} data-testid="authorize-start">
          {busy ? "Bitte warten…" : ZP.authorize}
        </button>
      )}
      {error && (
        <p className="error" role="alert" data-testid="authorize-error">
          {error}
        </p>
      )}
    </div>
  );
}
