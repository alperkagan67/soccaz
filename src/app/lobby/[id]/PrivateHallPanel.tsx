"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { aenderePrivatspielAction } from "@/server/privategame-actions";

export type PrivateHallOption = { id: string; name: string; city: string; mitZugang: boolean };
/** angefragt = die Halle muss noch zusagen; abgesagt = keine Zusage, der Veranstalter wählt neu; steht = Halle und Termin stehen, Änderung bleibt möglich. */
export type PrivateHallZustand = "angefragt" | "abgesagt" | "steht";

/**
 * Privatspiel an einer Halle (Vertrag 011 AC-16, AC-19): Status der Hallenanfrage und der EINE Weg des Veranstalters, Halle und/oder Termin zu ändern
 * (kein Abstimmen). Nur der Veranstalter sieht das Feld (die Rechteprüfung läuft zusätzlich im Server, aenderePrivatspiel).
 */
export function PrivateHallPanel({
  matchId,
  zustand,
  halleName,
  startsAtInput,
  min,
  hallen,
  aktuelleHalleId = null,
}: {
  matchId: string;
  zustand: PrivateHallZustand;
  halleName: string;
  startsAtInput: string;
  min: string;
  hallen: PrivateHallOption[];
  aktuelleHalleId?: string | null;
}) {
  const { state, pending, onSubmit, formAction } = useFormAction(aenderePrivatspielAction.bind(null, matchId));
  const [venueId, setVenueId] = useState(aktuelleHalleId ?? "");
  const gewaehlt = hallen.find((h) => h.id === venueId);
  const formular = (
    <form action={formAction} onSubmit={onSubmit} className="space-y-3" data-testid="private-hall-form">
      <div>
        <label className="label" htmlFor="phVenueId">Halle</label>
        <select id="phVenueId" name="venueId" value={venueId} onChange={(e) => setVenueId(e.target.value)} className="field">
          <option value="">Keine aus der Liste, ich trage die Halle selbst ein</option>
          {hallen.map((h) => (
            <option key={h.id} value={h.id}>{h.name} ({h.city})</option>
          ))}
        </select>
        {gewaehlt?.mitZugang && (
          <p className="mt-1 text-sm" role="note" data-testid="private-hall-muss-zusagen">
            Diese Halle muss zusagen. Plane mindestens 2 Stunden bis zum Anstoß ein; bis die Halle antwortet, kann dein Team noch nicht bezahlen.
          </p>
        )}
      </div>
      {!venueId && (
        <div>
          <label className="label" htmlFor="phVenueText">Halle und Adresse</label>
          <input id="phVenueText" name="venueText" className="field" maxLength={120} defaultValue={halleName} required />
        </div>
      )}
      <div>
        <label className="label" htmlFor="phStartsAt">Anstoß (Datum und Uhrzeit)</label>
        <input id="phStartsAt" name="startsAt" type="datetime-local" min={min} step={900} defaultValue={startsAtInput} className="field" required />
      </div>
      <SubmitButton pending={pending}>Halle und Termin speichern</SubmitButton>
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && !state.error && <p className="text-sm" role="status">Gespeichert. Danach macht sich dein Team wieder bereit.</p>}
    </form>
  );
  return (
    <section className="card space-y-3" aria-label="Halle und Termin" data-testid="private-hall" data-zustand={zustand}>
      {zustand === "angefragt" && (
        <div>
          <h2 className="font-semibold">Halle angefragt</h2>
          <p className="text-sm" data-testid="private-hall-status">
            {halleName} muss noch zusagen. Bis die Halle antwortet, ist Bezahlen und „Bereit“ gesperrt. Du kannst Halle oder Termin ändern.
          </p>
        </div>
      )}
      {zustand === "abgesagt" && (
        <div>
          <h2 className="font-semibold">Halle nicht frei</h2>
          <p className="text-sm font-semibold" role="note" data-testid="private-hall-status">
            <span aria-hidden>■ </span>
            Die Halle hat nicht zugesagt. Wähle hier eine andere Halle oder einen anderen Termin; danach macht sich dein Team wieder bereit (das „Bereit“ wurde zurückgesetzt). Wählst du nichts Neues, fällt das Spiel aus, es wird nichts abgebucht.
          </p>
        </div>
      )}
      {zustand === "steht" ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-sm underline" data-testid="private-hall-aendern">Halle oder Termin ändern</summary>
          <div className="pt-2">{formular}</div>
        </details>
      ) : (
        formular
      )}
    </section>
  );
}
