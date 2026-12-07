"use client";

// Position im Willkommen (Look): fünf Knöpfe statt Auswahlfeld, nichts vorausgewählt, ein Klick, Pflichtfeld (Nutzerentscheid 302). Technisch eine Gruppe echter Radio-Eingaben (Pfeiltasten, Screenreader:
// „Position, Gruppe, Tor, 1 von 5“). Gespeichert werden die vorhandenen Werte (POSITIONS in src/lib/validation.ts); „Tor“ und „Sturm“ sind nur die Beschriftung von Torwart und Angriff.
import type { SchrittProps } from "@/components/ui/Assistent";
import { positionAnzeige } from "@/lib/position-anzeige";
import { wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

const OPTIONEN = [
  ["Torwart", positionAnzeige("Torwart")],
  ["Abwehr", positionAnzeige("Abwehr")],
  ["Mittelfeld", positionAnzeige("Mittelfeld")],
  ["Angriff", positionAnzeige("Angriff")],
  ["Flexibel", positionAnzeige("Flexibel")],
] as const;

/** Anzeigebeschriftung zum gespeicherten Wert (nur Anzeige: gespeichert wird weiter Torwart/Angriff). */
export const positionBeschriftung = (wert: string): string => positionAnzeige(wert);

export function PositionGruppe({ p, locale = "de" }: { p: SchrittProps; locale?: Locale }) {
  const gewaehlt = p.werte.position ?? "";
  const fehler = p.fehler.position;
  const fehlerId = "field-position-error";
  return (
    <fieldset role="radiogroup" className="ak-pos-gruppe" data-field="position" aria-required="true" aria-invalid={fehler ? true : undefined} aria-describedby={fehler ? fehlerId : undefined}>
      <legend className="label">
        {wk(locale, "Position")} <span>{wk(locale, "Pflichtfeld")}</span>
      </legend>
      <div className="ak-pos-raster">
        {OPTIONEN.map(([wert, beschriftung], i) => (
          <label key={wert} className="ak-pos">
            <input
              type="radio"
              name="position"
              value={wert}
              checked={gewaehlt === wert}
              onChange={() => p.setze("position", wert)}
              required
              {...(fehler && i === 0 ? { "data-fehler-fokus": true } : {})}
            />
            <span>{wk(locale, beschriftung)}</span>
          </label>
        ))}
      </div>
      {fehler && (
        <p id={fehlerId} role="alert" className="error flex items-start gap-2 text-sm" data-testid="error-position">
          <span aria-hidden>⚠</span>
          <span>{fehler}</span>
        </p>
      )}
    </fieldset>
  );
}
