"use client";

// Stadt im Willkommen (Look): Auswahlfeld mit Suche beim Tippen (Nutzerentscheid 302), nach dem ARIA-1.2-Muster „Combobox mit Listbox“. Kein Freitext: gespeichert wird nur ein Eintrag aus `CITIES`;
// die Eingabe ohne Treffer bleibt ohne Wert und bekommt den Fehler am Feld. Tastatur: Pfeile bewegen, Enter wählt, Esc schließt, Tab verlässt das Feld (ein genauer Treffer wird übernommen).
import { useId, useMemo, useRef, useState } from "react";
import { genauerTreffer, sucheStaedte } from "@/lib/stadt-suche";
import type { SchrittProps } from "@/components/ui/Assistent";
import { wk } from "@/lib/i18n-willkommen";
import type { Locale } from "@/lib/i18n";

export function StadtCombobox({ p, staedte, locale = "de" }: { p: SchrittProps; staedte: readonly string[]; locale?: Locale }) {
  const id = "field-city";
  const listeId = `${useId()}-liste`;
  const wert = p.werte.city ?? "";
  // Angezeigt wird die getippte Eingabe; ohne Eingabe (null) der gewählte Wert (auch ein wiederhergestellter Entwurf von außen).
  const [getippt, setGetippt] = useState<string | null>(null);
  const text = getippt ?? wert;
  const setText = setGetippt;
  const [offen, setOffen] = useState(false);
  const [aktiv, setAktiv] = useState(-1);
  const [ohneTreffer, setOhneTreffer] = useState(false);
  const eingabe = useRef<HTMLInputElement>(null);
  const frischFokussiert = useRef(false); // der erste Mausklick ins Feld markiert den Text, damit Tippen ihn ERSETZT (nicht anhängt)
  const treffer = useMemo(() => sucheStaedte(offen && text !== wert ? text : "", staedte), [offen, text, wert, staedte]);

  const waehle = (stadt: string) => {
    p.setze("city", stadt);
    setGetippt(null);
    setOffen(false);
    setAktiv(-1);
    setOhneTreffer(false);
    setTimeout(() => eingabe.current?.select(), 0); // nach der Wahl ist der Text markiert: weiteres Tippen ersetzt ihn
  };

  // Öffnen: ist schon eine Stadt gewählt und nichts getippt, steht in der ungefilterten Liste GENAU diese als aktiver Eintrag
  const oeffne = () => {
    setOffen(true);
    setAktiv(wert && getippt === null ? staedte.indexOf(wert) : -1);
  };

  const fehlerText = p.fehler.city ?? (ohneTreffer ? wk(locale, "Bitte wähle eine Stadt aus der Liste.") : undefined);
  const fehlerId = `${id}-error`;
  const hilfeId = `${id}-hilfe`;

  return (
    <div className="ak-combo" data-field="city">
      <label htmlFor={id} className="label !mb-0">
        <span>{wk(locale, "Stadt")}</span> <span>{wk(locale, "Pflichtfeld")}</span>
      </label>
      <div className="ak-combo-feld">
        <input
          ref={eingabe}
          id={id}
          name="city"
          type="text"
          role="combobox"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="done"
          className="field ui-focus w-full min-w-0 max-w-full text-base"
          value={text}
          aria-required="true"
          aria-autocomplete="list"
          aria-expanded={offen}
          aria-controls={listeId}
          aria-activedescendant={offen && aktiv >= 0 ? `${listeId}-${aktiv}` : undefined}
          aria-invalid={fehlerText ? true : undefined}
          aria-describedby={[wert ? null : hilfeId, fehlerText ? fehlerId : null].filter(Boolean).join(" ") || undefined}
          placeholder={wk(locale, "Stadt eingeben oder wählen")}
          onFocus={(e) => {
            oeffne();
            frischFokussiert.current = true;
            e.currentTarget.select(); // nach einer Auswahl ersetzt neues Tippen die Stadt
          }}
          onMouseUp={(e) => {
            // Steht eine gewählte Stadt im Feld (auch bei schon vorhandenem Fokus, z. B. nach Enter), markiert jeder Klick den Text: Tippen ERSETZT ihn; sonst hebt der Mausklick die Markierung auf
            if (frischFokussiert.current || (wert && getippt === null)) {
              e.preventDefault();
              e.currentTarget.select();
            }
            frischFokussiert.current = false;
          }}
          onClick={oeffne}
          onChange={(e) => {
            const neu = e.target.value;
            setText(neu);
            setOffen(true);
            setAktiv(-1);
            setOhneTreffer(false);
            const genau = genauerTreffer(neu, staedte);
            p.setze("city", genau ?? ""); // nie Freitext: ohne genauen Treffer bleibt der Wert leer
          }}
          onBlur={() => {
            const genau = genauerTreffer(text, staedte);
            if (genau) waehle(genau);
            else {
              setOffen(false);
              setAktiv(-1);
              setOhneTreffer(text.trim() !== "" && !wert);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOffen(true);
              setAktiv((a) => (treffer.length === 0 ? -1 : (a + 1) % treffer.length));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setOffen(true);
              setAktiv((a) => (treffer.length === 0 ? -1 : (a <= 0 ? treffer.length - 1 : a - 1)));
            } else if (e.key === "Enter") {
              if (offen && treffer.length > 0) {
                e.preventDefault(); // Enter wählt hier, es sendet nicht das Formular
                waehle(aktiv >= 0 ? treffer[aktiv] : treffer.length === 1 ? treffer[0] : (genauerTreffer(text, staedte) ?? treffer[0]));
              }
            } else if (e.key === "Escape" && offen) {
              e.preventDefault();
              e.stopPropagation();
              setOffen(false);
              setAktiv(-1);
            }
          }}
        />
        {offen && treffer.length > 0 && (
          <ul id={listeId} role="listbox" aria-label={wk(locale, "Städte")} className="ak-combo-liste">
            {treffer.map((s, i) => (
              <li
                key={s}
                id={`${listeId}-${i}`}
                role="option"
                aria-selected={s === wert}
                data-aktiv={i === aktiv ? "" : undefined}
                className="ak-combo-option"
                onMouseDown={(e) => {
                  e.preventDefault(); // das Feld behält den Fokus, bis gewählt ist
                  waehle(s);
                }}
              >
                {s}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {offen ? (treffer.length === 0 ? wk(locale, "Keine Stadt gefunden.") : treffer.length === 1 ? wk(locale, "1 Stadt gefunden.") : wk(locale, "{n} Städte gefunden.", { n: treffer.length })) : ""}
      </p>
      {offen && treffer.length === 0 && <p className="ak-combo-leer">{wk(locale, "Keine Stadt gefunden. Prüfe die Schreibweise.")}</p>}
      {!wert && (
        <p id={hilfeId} className="text-sm text-muted">
          {wk(locale, "Tippe, um zu suchen, oder wähle aus der Liste.")}
        </p>
      )}
      {fehlerText && (
        <p id={fehlerId} role="alert" className="error flex items-start gap-2 text-sm" data-testid="error-city">
          <span aria-hidden>⚠</span>
          <span>{fehlerText}</span>
        </p>
      )}
    </div>
  );
}
