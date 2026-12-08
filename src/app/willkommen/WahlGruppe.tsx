"use client";

// Auswahl in einer Gruppe echter Radio-Eingaben (Pfeiltasten, Screenreader „Gruppe, Option, 1 von n“), nichts vorausgewählt, ein Klick, Pflichtfeld: eine Quelle für „Profil für Gäste“ und „Einstieg“
// im Schritt „Dein Start“. Im Look (Fokus-Layout des Assistenten) als Knöpfe (ak-pos), sonst als einfache Liste mit mindestens 44 px Tippfläche.
import type { ReactNode } from "react";
import { wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

export type WahlOption = readonly [wert: string, beschriftung: string];

export function WahlGruppe({
  name,
  legende,
  hinweis,
  optionen,
  wert,
  onWahl,
  fehler,
  look,
  breit = false,
  locale = "de",
}: {
  locale?: Locale;
  name: string;
  legende: ReactNode;
  hinweis?: ReactNode;
  optionen: readonly WahlOption[];
  wert: string;
  onWahl: (wert: string) => void;
  fehler?: string;
  look: boolean;
  /** Im Look: jede Option über die ganze Zeile (längere Beschriftungen, z. B. drei Wege). */
  breit?: boolean;
}) {
  const fehlerId = `field-${name}-error`;
  return (
    <fieldset
      role="radiogroup"
      className={look ? "ak-pos-gruppe" : "min-w-0 space-y-2 border-0 p-0"}
      data-field={name}
      aria-required="true"
      aria-invalid={fehler ? true : undefined}
      aria-describedby={fehler ? fehlerId : undefined}
    >
      <legend className="label">
        {legende} <span>{wk(locale, "Pflichtfeld")}</span>
      </legend>
      {hinweis ? <p className="mb-2 text-sm text-muted">{hinweis}</p> : null}
      <div className={look ? (breit ? "ak-pos-raster ak-pos-breit" : "ak-pos-raster") : "space-y-2"}>
        {optionen.map(([w, beschriftung], i) => (
          <label key={w} className={look ? "ak-pos" : "flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border border-line px-3 py-2"}>
            <input
              type="radio"
              name={name}
              value={w}
              checked={wert === w}
              onChange={() => onWahl(w)}
              required
              className={look ? undefined : "h-5 w-5 ui-focus"}
              {...(fehler && i === 0 ? { "data-fehler-fokus": true } : {})}
            />
            <span>{beschriftung}</span>
          </label>
        ))}
      </div>
      {fehler && (
        <p id={fehlerId} role="alert" className="error flex items-start gap-2 text-sm" data-testid={`error-${name}`}>
          <span aria-hidden>⚠</span>
          <span>{fehler}</span>
        </p>
      )}
    </fieldset>
  );
}
