"use client";

// Datum in drei Feldern (Tag, Monat, Jahr) für das Geburtsdatum (Backlog 347, Entscheid Orchestrator): Zifferntastatur, Sprung zum nächsten Feld, Einfügen und
// Tippen eines ganzen Datums in EIN Feld verteilt streng auf die drei Felder (`verteileDatum`), Klartext-Fehler am Feld mit Fokus auf das fehlerhafte Feld,
// Datum in Worten und Unter-16-Hinweis vor dem Absenden. Nach außen bleibt der Wert der ISO-String "JJJJ-MM-TT" (die Prüfung am Server ist unverändert).
// Zugängliche Namen: nur das TAG-Feld heißt "Geburtsdatum, Tag"; Monat und Jahr heißen nur "Monat" und "Jahr" (ein Locator auf "Geburtsdatum" trifft genau ein Feld).
import { useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { datumInWorten, isoAusTeilen, pruefeTeile, teileAusIso, unterSechzehn, verteileDatum, ziffern, type TeilFeld, type Teile } from "@/lib/date-parts";
import { FIELD_CONTROL } from "./Field";

export type DatePartsProps = {
  /** Aktueller Wert als "JJJJ-MM-TT" (leer, solange etwas fehlt). */
  value: string;
  onChangeAction: (iso: string) => void;
  /** Fehler vom Assistenten (nach "Weiter"): dann stehen die Klartext-Fehler und der Fokus-Marker am ersten fehlerhaften Feld. */
  error?: string;
  hint?: string;
};

const REIHE: TeilFeld[] = ["tag", "monat", "jahr"];
const LAENGE: Record<TeilFeld, number> = { tag: 2, monat: 2, jahr: 4 };

export function DateParts({ value, onChangeAction, error, hint }: DatePartsProps) {
  const id = useId();
  const [teile, setTeile] = useState<Teile>(() => teileAusIso(value));
  const refs = { tag: useRef<HTMLInputElement>(null), monat: useRef<HTMLInputElement>(null), jahr: useRef<HTMLInputElement>(null) };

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
  const meldung = error ? (fehler?.text ?? error) : null;
  const worte = fehler === null && isoAusTeilen(teile) !== "" ? datumInWorten(teile) : null;
  const zuJung = worte !== null && unterSechzehn(teile);
  const hinweisId = `${id}-hinweis`;
  const fehlerId = `${id}-fehler`;
  const statusId = `${id}-status`;
  const beschreibung = [hint ? hinweisId : null, meldung ? fehlerId : null, worte ? statusId : null].filter(Boolean).join(" ") || undefined;

  const eingabe = (feld: TeilFeld, beschriftung: string, platzhalter: string, name?: string) => {
    const kaputt = meldung !== null && (fehler ? fehler.feld === feld : feld === "tag");
    return (
      <div className={feld === "jahr" ? "col-span-1" : undefined}>
        <label htmlFor={`${id}-${feld}`} className="text-sm text-muted">
          {beschriftung}
        </label>
        <input
          ref={refs[feld]}
          id={`${id}-${feld}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={feld === "tag" ? "bday-day" : feld === "monat" ? "bday-month" : "bday-year"}
          aria-label={name}
          aria-invalid={kaputt ? true : undefined}
          aria-describedby={beschreibung}
          placeholder={platzhalter}
          className={`${FIELD_CONTROL} text-center`}
          value={teile[feld]}
          onChange={(e) => aendern(feld, e.target.value)}
          onPaste={einfuegen}
          onKeyDown={(e) => taste(feld, e)}
        />
      </div>
    );
  };

  return (
    <fieldset className="space-y-1" data-field="birthDate">
      <input type="hidden" name="birthDate" value={isoAusTeilen(teile)} />{/* derselbe Feldname wie am Server; der Assistent liest den Wert aus seinem Zustand */}
      <legend className="label !mb-0 flex flex-wrap items-baseline gap-x-2">
        <span>Geburtsdatum</span> <span className="text-xs font-semibold text-ink">Pflichtfeld</span>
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
        <p id={fehlerId} role="alert" className="error flex items-start gap-2 text-sm" data-testid="error-birthDate">
          <span aria-hidden>⚠</span>
          <span>{meldung}</span>
        </p>
      )}
      {worte && (
        <p id={statusId} role="status" className="text-sm font-semibold" data-testid="datum-in-worten">
          Geboren am {worte}
        </p>
      )}
      {zuJung && (
        <p className="text-sm text-ink" role="note" data-testid="unter-16-hinweis">
          Socaz ist ab 16. Mit diesem Datum kannst du kein Konto anlegen. Bitte prüfe, ob Tag, Monat und Jahr stimmen.
        </p>
      )}
    </fieldset>
  );
}
