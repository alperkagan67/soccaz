"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@/components/FormBits";
import { einladungslinkEinfuegenAction, type EinladungslinkErgebnis } from "@/server/einladung-absicht-actions";

/**
 * Zweiter Weg ohne Team: den Einladungslink eines Teams einfügen. Die Server-Aktion prüft den Link und merkt die Absicht (tritt nicht bei); danach führt die
 * Einladungsseite den Beitritt aus (eine Bestätigung, kein Schreiben per GET). Fehler: eine neutrale Meldung für ungültig, abgelaufen und aufgelöst.
 */
export function EinladungslinkFeld() {
  const [state, formAction, pending] = useActionState<EinladungslinkErgebnis | null, FormData>(einladungslinkEinfuegenAction, null);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) router.push(`/einladung/${state.token}`);
  }, [state, router]);
  return (
    <form action={formAction} className="space-y-2" data-testid="einladungslink-einfuegen">
      <label className="label" htmlFor="einladungslink-text">Einladungslink eines Teams einfügen</label>
      <input id="einladungslink-text" name="text" type="text" inputMode="url" autoComplete="off" className="field" placeholder="Link vom Captain einfügen" required />
      <SubmitButton pending={pending}>Link prüfen und Team beitreten</SubmitButton>
      {state && !state.ok && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
