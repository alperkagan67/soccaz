"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/components/useHydrated";
import { einladungsPfad } from "@/lib/einladungslink";

export type EinladungslinkTexte = { label: string; hint: string; error: string; go: string };

export type EinladungslinkFeldProps = {
  /** Beschriftung, Hinweis, Fehler und Knopf in der gewählten Sprache (der Server reicht sie durch). */
  texte: EinladungslinkTexte;
  /** Zweite erlaubte Herkunft neben der Adresse dieser Seite (z. B. APP_URL: Einladungslinks aus Worker-Apps zeigen auf den Haupt-Port). */
  appUrl?: string | null;
  /** Klassen von außen; ohne Angabe gelten die globalen Klassen der App. Das Feld selbst kennt keine Look-Klassen. */
  className?: string;
  feldClassName?: string;
  knopfClassName?: string;
  hinweisClassName?: string;
  fehlerClassName?: string;
  labelClassName?: string;
};

/**
 * „Ich habe einen Einladungslink“: der Link wird eingefügt und liest nur die Adresse. Das Feld leitet AUSSCHLIESSLICH auf /einladung/<Token> weiter (src/lib/einladungslink.ts, strenges Muster,
 * nie auf ein anderes Ziel); ob der Link gilt, prüft die Einladungsseite auf dem Server wie heute. Nichts wird gespeichert oder gesendet.
 * Zustände: leer (Knopf gesperrt), keine gültige Adresse (Hinweis am Feld mit Beispiel). Beschriftung, Hinweis und Fehler hängen am Feld (Screenreader), Enter sendet.
 */
export function EinladungslinkFeld({ appUrl, className = "space-y-2", feldClassName = "field", knopfClassName = "btn btn-ghost", hinweisClassName = "text-sm text-muted", fehlerClassName = "text-sm font-semibold text-danger", labelClassName = "label", texte }: EinladungslinkFeldProps) {
  const id = useId();
  const router = useRouter();
  const hydriert = useHydrated(); // Klick vor der Hydration wäre ein nativer Versand mit dem Feld in der Adresse (Backlog 224): der Knopf ist bis dahin gesperrt
  const [wert, setWert] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const leer = wert.trim().length === 0;
  // Am Handy liegt der Fehler sonst unter dem Bildschirmrand: Fehler und Knopf rücken (nur wenn nötig) in den sichtbaren Bereich
  useEffect(() => {
    if (fehler) knopf.current?.scrollIntoView({ block: "nearest" });
  }, [fehler]);

  function senden(e: FormEvent) {
    e.preventDefault();
    if (leer) return;
    const pfad = einladungsPfad(wert, [window.location.origin, appUrl]);
    if (!pfad) {
      setFehler(texte.error);
      return;
    }
    setFehler(null);
    router.push(pfad);
  }

  return (
    <form method="post" onSubmit={senden} className={className} noValidate data-testid="einladungslink-feld">
      <label htmlFor={`${id}-link`} className={labelClassName}>{texte.label}</label>
      <input
        id={`${id}-link`}
        name="einladungslink"
        type="text"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={wert}
        onChange={(e) => {
          setWert(e.target.value);
          if (fehler) setFehler(null);
        }}
        className={feldClassName}
        aria-invalid={fehler ? true : undefined}
        aria-describedby={`${id}-hilfe${fehler ? ` ${id}-fehler` : ""}`}
        data-testid="einladungslink-eingabe"
      />
      <p id={`${id}-hilfe`} className={hinweisClassName}>{texte.hint}</p>
      {fehler && (
        <p id={`${id}-fehler`} role="alert" className={fehlerClassName} data-testid="einladungslink-fehler">
          {fehler}
        </p>
      )}
      <button ref={knopf} type="submit" className={knopfClassName} disabled={leer || !hydriert} data-testid="einladungslink-weiter">
        {texte.go}
      </button>
    </form>
  );
}
