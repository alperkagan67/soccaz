"use client";

import { useState } from "react";
import { FieldError, SubmitButton } from "@/components/FormBits";
import { useFormAction } from "@/components/useFormAction";
import { CITIES } from "@/lib/validation";
import { createPrivateGameAction } from "@/server/privategame-actions";
import { ZP } from "@/lib/zahlungspflicht-texte";
import { PRIVATSPIEL_KOSTENLOS } from "@/lib/privatspiel-kostenlos";

export type HalleOption = { id: string; name: string; city: string; mitZugang: boolean };

export function PrivateGameForm({ min, defaultCity, aus = false, hallen = [] }: { min: string; defaultCity: string | null; aus?: boolean; hallen?: HalleOption[] }) {
  const { state, pending, onSubmit, formAction } = useFormAction(createPrivateGameAction);
  const [rentMode, setRentMode] = useState<"" | "amount" | "free">(""); // bewusst keine Vorauswahl: Miete oder "kostenlos" muss gewählt werden
  const [city, setCity] = useState<string>(defaultCity ?? CITIES[0]);
  const [venueId, setVenueId] = useState("");
  const hier = hallen.filter((h) => h.city === city);
  const gewaehlt = hier.find((h) => h.id === venueId);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={formAction} onSubmit={onSubmit} className="card space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="startsAt">Anstoß (Datum und Uhrzeit)</label>
          <input id="startsAt" name="startsAt" type="datetime-local" min={min} step={900} className="field" required />
        </div>
        <div>
          <label className="label" htmlFor="durationMin">Dauer</label>
          <select id="durationMin" name="durationMin" defaultValue="60" className="field">
            <option value="60">60 Minuten</option>
            <option value="90">90 Minuten</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="city">Stadt</label>
          <select id="city" name="city" value={city} onChange={(e) => { setCity(e.target.value); setVenueId(""); }} className="field">
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="maxPlayers">Spieler insgesamt</label>
          <input id="maxPlayers" name="maxPlayers" type="number" min={4} max={22} step={2} defaultValue={10} className="field" required />
        </div>
      </div>
      {hier.length > 0 && (
        <div>
          <label className="label" htmlFor="venueId">Halle aus der Liste (freiwillig)</label>
          <select id="venueId" name="venueId" value={venueId} onChange={(e) => setVenueId(e.target.value)} className="field">
            <option value="">Keine, ich trage die Halle selbst ein</option>
            {hier.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          {gewaehlt?.mitZugang && (
            <p className="mt-1 text-sm" role="note" data-testid="halle-muss-zusagen">
              Diese Halle muss zusagen. Plane mindestens 2 Stunden bis zum Anstoß ein; bis die Halle antwortet, kann dein Team noch nicht bezahlen.
            </p>
          )}
        </div>
      )}
      {!venueId && (
        <div>
          <label className="label" htmlFor="venueText">Halle und Adresse</label>
          <input id="venueText" name="venueText" className="field" maxLength={120} required placeholder="Soccerhalle Buer, Hauptstr. 1" />
        </div>
      )}
      {aus ? (
        <div data-testid="private-free">
          <input type="hidden" name="rentMode" value="free" />
          <p className="text-sm">{PRIVATSPIEL_KOSTENLOS}</p>
        </div>
      ) : (
        <fieldset>
          <legend className="label">Hallenmiete (Pflicht)</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm" htmlFor="rentModeAmount">
              <input id="rentModeAmount" type="radio" name="rentMode" value="amount" checked={rentMode === "amount"} onChange={() => setRentMode("amount")} required />
              Miete als Betrag
            </label>
            <label className="flex items-center gap-2 text-sm" htmlFor="rentModeFree">
              <input id="rentModeFree" type="radio" name="rentMode" value="free" checked={rentMode === "free"} onChange={() => setRentMode("free")} required />
              Kostenlos (0 €)
            </label>
          </div>
          <div className="mt-2">
            <label className="label" htmlFor="rent">Hallenmiete in Euro</label>
            <input id="rent" name="rent" inputMode="decimal" className="field" placeholder="z. B. 120 oder 95,50 (höchstens 1.000)" disabled={rentMode !== "amount"} required={rentMode === "amount"} />
          </div>
          <p className="mt-1 text-xs text-muted">Die Miete wird durch die Zahl der Spieler geteilt. Jeder zahlt seinen Anteil selbst; bei „kostenlos“ zahlt niemand.</p>
          <FieldError message={fe.rent} />
        </fieldset>
      )}
      <SubmitButton pending={pending}>Privatspiel anlegen</SubmitButton>
      {!aus && <p className="text-xs text-muted" data-testid="organizer-hint">{ZP.hintOrganizer}</p>}
      {state?.error && !Object.keys(fe).length && <p className="error" role="alert">{state.error}</p>}
    </form>
  );
}
