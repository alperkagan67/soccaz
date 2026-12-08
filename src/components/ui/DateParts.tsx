"use client";

// Datum in drei Feldern (Tag, Monat, Jahr) für das Geburtsdatum (Backlog 347, Entscheid Orchestrator): Zifferntastatur, Sprung zum nächsten Feld, Einfügen und
// Tippen eines ganzen Datums in EIN Feld verteilt streng auf die drei Felder (`verteileDatum`), Klartext-Fehler am Feld mit Fokus auf das fehlerhafte Feld,
// Datum in Worten und Unter-16-Hinweis vor dem Absenden. Nach außen bleibt der Wert der ISO-String "JJJJ-MM-TT" (die Prüfung am Server ist unverändert).
// Zugängliche Namen: nur das TAG-Feld heißt "Geburtsdatum, Tag"; Monat und Jahr heißen nur "Monat" und "Jahr" (ein Locator auf "Geburtsdatum" trifft genau ein Feld).
// Handy: Fehler, Datum in Worten und Hinweis scrollen in Sicht, ohne von der festen unteren Navigation verdeckt zu werden (scroll-padding-bottom der Seite gilt dafür).
import { useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { datumInWorten, isoAusTeilen, pruefeTeile, teileAusIso, unterSechzehn, verteileDatum, ziffern, type TeilFeld, type Teile } from "@/lib/date-parts";
import { FIELD_CONTROL } from "./Field";
import { wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

export type DatePartsProps = {
  /** Aktueller Wert als "JJJJ-MM-TT" (leer, solange etwas fehlt). */
  value: string;
  onChangeAction: (iso: string) => void;
  /** Fehler vom Assistenten (nach "Weiter"): dann stehen die Klartext-Fehler und der Fokus-Marker am ersten fehlerhaften Feld. */
  error?: string;
  hint?: string;
  /** Sprache (Standard Deutsch); `hint` und `error` liefert der Aufrufer schon in dieser Sprache. */
  locale?: Locale;
};

const REIHE: TeilFeld[] = ["tag", "monat", "jahr"];
const LAENGE: Record<TeilFeld, number> = { tag: 2, monat: 2, jahr: 4 };

export function DateParts({ value, onChangeAction, error, hint, locale = "de" }: DatePartsProps) {
  const id = useId();
  const [teile, setTeile] = useState<Teile>(() => teileAusIso(value));
  const refs = { tag: useRef<HTMLInputElement>(null), monat: useRef<HTMLInputElement>(null), jahr: useRef<HTMLInputElement>(null) };
  const meldungRef = useRef<HTMLParagraphElement>(null);
  const hinweisRef = useRef<HTMLParagraphElement>(null);

  const uebernehmen = (neu: Teile) => {
    setTeile(neu);
    onChangeAction(isoAusTeilen(neu));
  };
  const verteilen = (text: string): boolean => {
    const v = verteileDatum(text);
    if (!v) return false;
    uebernehmen(v);
    refs.jahr.current?.focus();
    return true;
  };
  const aendern = (feld: TeilFeld, roh: string) => {
    if (verteilen(roh)) return; // ein ganzes Datum in einem Feld (Einfügen, Autofill, Testhilfe)
    const neu = ziffern(roh).slice(0, LAENGE[feld]);
    uebernehmen({ ...teile, [feld]: neu });
    const naechstes = REIHE[REIHE.indexOf(feld) + 1];
    if (naechstes && neu.length === LAENGE[feld]) refs[naechstes].current?.focus();
  };
  const einfuegen = (e: ClipboardEvent<HTMLInputElement>) => {
    if (verteilen(e.clipboardData.getData("text"))) e.preventDefault();
  };
  const taste = (feld: TeilFeld, e: KeyboardEvent<HTMLInputElement>) => {
    const vorher = REIHE[REIHE.indexOf(feld) - 1];
    if (e.key === "Backspace" && teile[feld] === "" && vorher) {
      e.preventDefault();
      refs[vorher].current?.focus();
    }
  };

  const fehler = error ? pruefeTeile(teile) : null;
  const meldung = error ? wk(locale, fehler?.text ?? error) : null;
  const deutsch = fehler === null && isoAusTeilen(teile) !== "" ? datumInWorten(teile) : null;
  const worte = deutsch !== null && locale === "en" ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoAusTeilen(teile)}T00:00:00Z`)) : deutsch;
  const zuJung = worte !== null && unterSechzehn(teile);
  const zeigeHinweis = zuJung && meldung === null; // mit Fehlermeldung (Weiter geblockt) steht der Grund schon dort, nicht doppelt
  const fehlerFeld: TeilFeld | null = meldung === null ? null : fehler ? fehler.feld : zuJung ? "jahr" : "tag";

  // Handy: die Meldung und der Hinweis kommen in Sicht (die feste untere Navigation verdeckt sie sonst, scroll-padding-bottom der Seite hält Abstand)
  useEffect(() => {
    (meldungRef.current ?? hinweisRef.current)?.scrollIntoView({ block: "nearest" });
  }, [meldung, zeigeHinweis]);

  const hinweisId = `${id}-hinweis`;
  const fehlerId = `${id}-fehler`;
  const statusId = `${id}-status`;
  const beschreibung = [hint ? hinweisId : null, meldung ? fehlerId : null, worte ? statusId : null].filter(Boolean).join(" ") || undefined;

  const eingabe = (feld: TeilFeld, beschriftung: string, platzhalter: string, name?: string) => (
    <div>
      <label htmlFor={`${id}-${feld}`} className="text-sm text-muted">
        {wk(locale, beschriftung)}
      </label>
      <input
        ref={refs[feld]}
        id={`${id}-${feld}`}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete={feld === "tag" ? "bday-day" : feld === "monat" ? "bday-month" : "bday-year"}
        aria-label={name ? wk(locale, name) : undefined}
        aria-invalid={fehlerFeld === feld ? true : undefined}
        aria-describedby={beschreibung}
        placeholder={wk(locale, platzhalter)}
        className={`${FIELD_CONTROL} text-center aria-invalid:!border-2 aria-invalid:!border-ink`}
        value={teile[feld]}
        onChange={(e) => aendern(feld, e.target.value)}
        onPaste={einfuegen}
        onKeyDown={(e) => taste(feld, e)}
      />
    </div>
  );

  return (
    <fieldset className="scroll-mb-24 space-y-1" data-field="birthDate">
      <input type="hidden" name="birthDate" value={isoAusTeilen(teile)} />
      <legend className="label !mb-1">
        {wk(locale, "Geburtsdatum")}{" "}
        <span className="ml-1 text-xs font-semibold text-ink">{wk(locale, "Pflichtfeld")}</span>
      </legend>
      <div className="grid grid-cols-[1fr_1fr_1.6fr] gap-2">
        {eingabe("tag", "Tag", "TT", "Geburtsdatum, Tag")}
        {eingabe("monat", "Monat", "MM")}
        {eingabe("jahr", "Jahr", "JJJJ")}
      </div>
      {hint && (
        <p id={hinweisId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {meldung && (
        <p ref={meldungRef} id={fehlerId} role="alert" className="error scroll-mb-24 flex items-start gap-2 text-sm" data-testid="error-birthDate">
          <span aria-hidden>⚠</span>
          <span>{meldung}</span>
        </p>
      )}
      {worte && (
        <p id={statusId} role="status" className="pb-2 pt-2 text-sm font-semibold" data-testid="datum-in-worten">
          {wk(locale, "Geboren am {datum}", { datum: worte })}
        </p>
      )}
      {zeigeHinweis && (
        <p ref={hinweisRef} className="scroll-mb-24 pb-2 text-sm text-ink" role="note" data-testid="unter-16-hinweis">
          {wk(locale, "Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen.")}
        </p>
      )}
    </fieldset>
  );
}
