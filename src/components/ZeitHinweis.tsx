"use client";

// Hinweis unter dem Feld "Anstoß" (Vertrag 011 AC-12, Option A): ist zu der gewählten Zeit in der Stadt eine Halle frei? Wenn nicht, steht die nächste freie Zeit mit einem Knopf zum Übernehmen da (keine Sackgasse).
// Das Feld bleibt ein normales Formularfeld: der Hinweis liest die Werte der Felder über ihre Ids und schreibt die vorgeschlagene Zeit zurück. Der Server prüft beim Speichern selbst.
import { useEffect, useRef, useState } from "react";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { zeitHinweisAction, type ZeitHinweisAntwort } from "@/server/zeitwahl-actions";

type Props = {
  /** Id des Feldes mit der Zeit (datetime-local oder Auswahl mit denselben Werten). */
  startsAtId: string;
  /** Stadt fest oder aus einem Feld (Id). */
  stadt?: string;
  stadtId?: string;
  /** Dauer fest oder aus einem Feld (Id). */
  dauerMin?: number;
  dauerId?: string;
};

const wert = (id: string | undefined) => (id ? (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "" : "");

export function ZeitHinweis({ startsAtId, stadt, stadtId, dauerMin, dauerId }: Props) {
  const [antwort, setAntwort] = useState<ZeitHinweisAntwort | null>(null);
  const zaehler = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pruefen = () => {
      const zeit = wert(startsAtId);
      const ort = stadt ?? wert(stadtId);
      const dauer = dauerMin ?? Number(wert(dauerId));
      if (!zeit || !ort || !Number.isFinite(dauer) || !parseBerlinLocal(zeit)) {
        setAntwort(null);
        return;
      }
      const nr = ++zaehler.current;
      zeitHinweisAction(ort, zeit, dauer)
        .then((a) => {
          if (nr === zaehler.current) setAntwort(a);
        })
        .catch(() => {
          if (nr === zaehler.current) setAntwort(null); // der Hinweis ist eine Hilfe; die Prüfung beim Speichern bleibt
        });
    };
    const geaendert = () => {
      clearTimeout(timer);
      timer = setTimeout(pruefen, 400);
    };
    const ids = [startsAtId, stadtId, dauerId].filter((x): x is string => Boolean(x));
    const felder = ids.map((id) => document.getElementById(id)).filter((f): f is HTMLElement => Boolean(f));
    for (const f of felder) for (const e of ["input", "change"]) f.addEventListener(e, geaendert);
    geaendert();
    return () => {
      clearTimeout(timer);
      for (const f of felder) for (const e of ["input", "change"]) f.removeEventListener(e, geaendert);
    };
  }, [startsAtId, stadt, stadtId, dauerMin, dauerId]);

  const nehmen = (zeit: string) => {
    const feld = document.getElementById(startsAtId) as HTMLInputElement | null;
    if (!feld) return;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(feld), "value")?.set;
    setter?.call(feld, zeit); // wie eine Eingabe: das Formular und die Prüfung sehen den neuen Wert
    feld.dispatchEvent(new Event("input", { bubbles: true }));
    feld.dispatchEvent(new Event("change", { bubbles: true }));
  };

  // Der Bereich steht immer im Dokument (role=status): Änderungen werden angesagt, ohne den Fokus zu verschieben
  const ok = antwort && "art" in antwort ? antwort : null;
  const naechste = ok?.naechste ? parseBerlinLocal(ok.naechste) : null;
  return (
    <div role="status" aria-live="polite" data-testid="zeit-hinweis" className="space-y-2 text-sm">
      {ok?.text && (
        <p className={ok.art === "keine-halle-frei" ? "font-semibold" : "text-muted"} data-testid={`zeit-hinweis-${ok.art}`}>
          <span aria-hidden>{ok.art === "keine-halle-frei" ? "■ " : "ℹ "}</span>
          {ok.text}
        </p>
      )}
      {ok?.art === "keine-halle-frei" && ok.naechste && naechste && (
        <button type="button" className="btn btn-ghost" data-testid="zeit-nehmen" onClick={() => nehmen(ok.naechste!)}>
          Diese Zeit nehmen: {formatDateTime(naechste)} Uhr
        </button>
      )}
    </div>
  );
}
