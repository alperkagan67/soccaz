"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@/components/FormBits";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { beitretenMitAbsichtAction, einladungslinkEinfuegenAction, type EinladungslinkErgebnis } from "@/server/einladung-absicht-actions";
import { merkeAktion } from "@/lib/install-hinweis";

/**
 * Zweiter Weg ohne Team: den Einladungslink eines Teams einfügen. Schritt 1 (Server-Aktion): der Link wird geprüft und die Absicht gemerkt (kein Beitritt).
 * Schritt 2: die Person sieht "Du trittst <Team> bei" und bestätigt mit "Beitreten" (Server-Aktion, POST); erst dann ist sie im Team. Fehler: eine neutrale Meldung
 * für ungültig, abgelaufen und aufgelöst. `zurueck` ("privatspiel" oder "spiel.<Token>") steht danach auf der Teamseite als Rückweg.
 */
export function EinladungslinkFeld({ zurueck }: { zurueck: string }) {
  const [state, formAction, pending] = useActionState<EinladungslinkErgebnis | null, FormData>(einladungslinkEinfuegenAction, null);
  const router = useRouter();
  const [beitritt, starten] = useTransition();
  const [fehler, setFehler] = useState<string | null>(null);

  if (state?.ok) {
    const { token, teamName, city, members } = state;
    return (
      <div className="space-y-2" data-testid="einladungslink-bestaetigen">
        <p className="text-sm" data-testid="einladungslink-team">{translate(DEFAULT_LOCALE, "team.einladung.trittBei", { team: teamName })}</p>
        <p className="text-sm text-muted">{city} · {members} Mitglieder</p>
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={beitritt}
          onClick={() =>
            starten(async () => {
              setFehler(null);
              const r = await beitretenMitAbsichtAction(token);
              if (r.ok) {
                merkeAktion(window.localStorage); // sinnvolle Aktion: danach darf der Installationshinweis kommen (Backlog 378)
                router.push(`/teams/${r.teamSlug}?beigetreten=1&zurueck=${encodeURIComponent(zurueck)}`);
              } else setFehler(r.error);
            })
          }
        >
          Beitreten
        </button>
        {fehler && <p className="error" role="alert">{fehler}</p>}
      </div>
    );
  }
  return (
    <form action={formAction} className="space-y-2" data-testid="einladungslink-einfuegen">
      <label className="label" htmlFor="einladungslink-text">Einladungslink eines Teams einfügen</label>
      <input id="einladungslink-text" name="text" type="text" inputMode="url" autoComplete="off" className="field" placeholder="Link vom Captain einfügen" required />
      <SubmitButton pending={pending}>Link prüfen</SubmitButton>
      {state && !state.ok && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
