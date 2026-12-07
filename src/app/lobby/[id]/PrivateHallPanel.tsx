"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SubmitButton } from "@/components/FormBits";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";
import { hallenNachStadt } from "@/lib/spielort";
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
  frist = null,
  locale = DEFAULT_LOCALE,
  fokus = false,
}: {
  matchId: string;
  zustand: PrivateHallZustand;
  halleName: string;
  startsAtInput: string;
  min: string;
  hallen: PrivateHallOption[];
  aktuelleHalleId?: string | null;
  /** Fertig formatierte Frist (fristText): angefragt = Antwortfrist der Halle, abgesagt = Frist für die neue Wahl. */
  frist?: string | null;
  locale?: Locale;
  /** "Spielort ändern" aus der Übersicht (?ort=1): das Feld in den Blick holen und fokussieren */
  fokus?: boolean;
}) {
  const t = translator(locale);
  useEffect(() => {
    if (!fokus) return;
    const feld = document.getElementById("phVenueId");
    feld?.scrollIntoView({ block: "center" });
    feld?.focus();
  }, [fokus]);
  const { state, pending, onSubmit, formAction } = useFormAction(aenderePrivatspielAction.bind(null, matchId));
  const hallenFehler = state?.error === t("spielort.waehleHalle");
  // „Wähle eine Halle.“: Fokus zurück ins Feld (Erstnutzer 569)
  useEffect(() => {
    if (!hallenFehler) return;
    document.getElementById("phVenueId")?.focus();
  }, [state, hallenFehler]);
  const [venueId, setVenueId] = useState(aktuelleHalleId ?? "");
  const gewaehlt = hallen.find((h) => h.id === venueId);
  const spielstadt = hallen.find((h) => h.id === aktuelleHalleId)?.city ?? null;
  const gruppen = hallenNachStadt(hallen, spielstadt);
  const formular = (
    <form action={formAction} onSubmit={onSubmit} id="halle-termin" className="space-y-3" data-testid="private-hall-form">
      <div id="spielort" className="scroll-mt-20">
        <label className="label" htmlFor="phVenueId">{t("spielort.labelHalle")}</label>
        <select id="phVenueId" name="venueId" value={venueId} onChange={(e) => setVenueId(e.target.value)} className="field" aria-invalid={hallenFehler ? true : undefined} aria-describedby={hallenFehler ? "phVenueFehler" : undefined}>
          <option value="" disabled={!halleName}>{halleName ? t("spielort.bleibt", { name: halleName }) : t("spielort.halleWaehlen")}</option>
          {gruppen.eigene.length > 0 && (
            <optgroup label={t("spielort.eigeneStadt", { stadt: spielstadt ?? "" })}>
              {gruppen.eigene.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </optgroup>
          )}
          {gruppen.andere.map((g) => (
            <optgroup key={g.city} label={gruppen.eigene.length > 0 ? `${t("spielort.andereStaedte")}: ${g.city}` : g.city}>
              {g.hallen.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </optgroup>
          ))}
        </select>
        {gewaehlt?.mitZugang && (
          <p className="mt-1 text-sm" role="note" data-testid="private-hall-muss-zusagen">
            Diese Halle muss zusagen. Plane mindestens 2 Stunden bis zum Anstoß ein; bis die Halle antwortet, kann dein Team noch nicht bezahlen.
          </p>
        )}
      </div>
      <p className="text-sm text-muted" data-testid="halle-fehlt">{t("spielort.fehlt")} <Link href="/hallen" className="inline-flex min-h-11 items-center underline">{t("spielort.fehltLink")}</Link></p>
      <div>
        <label className="label" htmlFor="phStartsAt">Anstoß (Datum und Uhrzeit)</label>
        <input id="phStartsAt" name="startsAt" type="datetime-local" min={min} step={900} defaultValue={startsAtInput} className="field" required />
      </div>
      {/* Hauptknopf nur nach der Absage (dann ist die neue Wahl der nächste Schritt); sonst ist das Ändern freiwillig und steht neben der eigentlichen Hauptaktion (AC-30) */}
      <SubmitButton pending={pending} className={zustand === "abgesagt" ? "btn btn-primary w-full" : "btn btn-ghost w-full"}>Halle und Termin speichern</SubmitButton>
      {state?.error && <p className="error" role="alert" id={hallenFehler ? "phVenueFehler" : undefined}>{state.error}</p>}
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
          {frist && (
            <div className="mt-2 space-y-2" data-testid="private-hall-frist">
              <p className="text-sm font-semibold">Die Halle antwortet bis {frist}.</p>
              <a href="#halle-termin" className="btn btn-ghost w-full">Halle oder Termin ändern</a>
            </div>
          )}
        </div>
      )}
      {zustand === "abgesagt" && (
        <div>
          <h2 className="font-semibold">Halle nicht frei</h2>
          <p className="text-sm font-semibold" role="note" data-testid="private-hall-status">
            Die Halle hat nicht zugesagt. Wähle hier eine andere Halle oder einen anderen Termin; danach macht sich dein Team wieder bereit (das „Bereit“ wurde zurückgesetzt). Wählst du nichts Neues, fällt das Spiel aus, es wird nichts abgebucht.
          </p>
          {frist && (
            <div className="mt-2 space-y-2" data-testid="private-hall-frist">
              <p className="text-sm font-semibold">Neuen Termin wählen bis {frist}.</p>
              <a href="#halle-termin" className="btn btn-ghost w-full">Neuen Termin wählen</a>
            </div>
          )}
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
