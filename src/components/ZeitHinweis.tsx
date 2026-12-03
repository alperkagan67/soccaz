"use client";

// Hinweis unter dem Feld "Anstoß" (Vertrag 011 AC-12, Option A): ist zu der gewählten Zeit in der Stadt eine Halle frei? Wenn nicht, steht die nächste freie Zeit mit einem Knopf zum Eintragen da (keine Sackgasse).
// Das Feld bleibt ein normales Formularfeld: der Hinweis liest die Werte der Felder über ihre Ids und schreibt die vorgeschlagene Zeit zurück. Der Server prüft beim Speichern selbst.
import { useEffect, useRef, useState } from "react";
import { formatDateTime, parseBerlinLocal } from "@/lib/time";
import { zeitUebernommen } from "@/lib/zeitwahl";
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
  /** Beschriftung des Knopfes, der das Formular abschickt: nach dem Eintragen steht dort "Jetzt „…“ wählen", damit klar ist, dass noch nichts gespeichert ist. */
  danach: string;
  /** Zusatzerklärung unter der Meldung "keine Halle frei" (zum Beispiel zur Frist der Terminwahl). */
  erklaerung?: string;
};

const wert = (id: string | undefined) => (id ? (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "" : "");

export function ZeitHinweis({ startsAtId, stadt, stadtId, dauerMin, dauerId, danach, erklaerung }: Props) {
  const [antwort, setAntwort] = useState<ZeitHinweisAntwort | null>(null);
  const [genommen, setGenommen] = useState<string | null>(null); // Wert, der gerade über den Knopf eingetragen wurde
  const [doppelt, setDoppelt] = useState(false); // die Fehlerbox des Formulars nennt denselben Text schon: nicht zweimal anzeigen
  const zaehler = useRef(0);
  const textRef = useRef<string | null>(null);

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
      const feld = document.getElementById(startsAtId);
      const erlaubt = feld instanceof HTMLSelectElement ? [...feld.options].map((o) => o.value).filter(Boolean) : undefined; // Auswahlfeld: nur diese Zeiten sind wählbar
      zeitHinweisAction(ort, zeit, dauer, erlaubt)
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

  const ok = antwort && "art" in antwort ? antwort : null;
  const hinweisText = ok?.text ?? null;
  useEffect(() => {
    textRef.current = hinweisText; // die Beobachtung der Fehlerbox liest den aktuellen Text (vor dem Effekt unten)
  }, [hinweisText]);

  // Nach dem Speichern leert das Formular seine Felder (reset): die Rückmeldung "Zeit eingetragen" und der Hinweis gelten dann nicht mehr. Fehlerbox mit demselben Text: Hinweistext ausblenden (der Knopf bleibt).
  useEffect(() => {
    const form = (document.getElementById(startsAtId) as HTMLInputElement | HTMLSelectElement | null)?.form;
    if (!form) return;
    const zuruecksetzen = () => {
      setGenommen(null);
      setAntwort(null);
    };
    const pruefeDoppelt = () => {
      const t = textRef.current;
      setDoppelt(Boolean(t) && [...form.querySelectorAll('[role="alert"]')].some((a) => a.textContent?.includes(t!)));
    };
    form.addEventListener("reset", zuruecksetzen);
    const beobachter = new MutationObserver(pruefeDoppelt);
    beobachter.observe(form, { childList: true, subtree: true, characterData: true });
    pruefeDoppelt();
    return () => {
      form.removeEventListener("reset", zuruecksetzen);
      beobachter.disconnect();
    };
  }, [startsAtId, antwort, hinweisText]);

  const eintragen = (zeit: string) => {
    const feld = document.getElementById(startsAtId) as HTMLInputElement | HTMLSelectElement | null;
    if (!feld) return;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(feld), "value")?.set;
    setter?.call(feld, zeit); // wie eine Eingabe: das Formular und die Prüfung sehen den neuen Wert
    setGenommen(zeit);
    setAntwort(null); // der alte Hinweis gilt nicht mehr
    feld.dispatchEvent(new Event("input", { bubbles: true }));
    feld.dispatchEvent(new Event("change", { bubbles: true }));
    feld.focus(); // der Knopf verschwindet: der Fokus geht in das Feld (nicht ins Leere)
  };

  // Der Bereich steht immer im Dokument (role=status: die Hilfstechnik liest Änderungen genau einmal vor; kein zusätzliches aria-live)
  const naechste = ok?.naechste ? parseBerlinLocal(ok.naechste) : null;
  const uebernommen = genommen !== null && ok?.art !== "keine-halle-frei" && typeof document !== "undefined" && wert(startsAtId) === genommen ? parseBerlinLocal(genommen) : null;
  return (
    <div role="status" data-testid="zeit-hinweis" className="space-y-2 text-sm">
      {uebernommen && (
        <p className="font-semibold" data-testid="zeit-uebernommen">
          <span aria-hidden>✓ </span>
          {zeitUebernommen(`${formatDateTime(uebernommen)} Uhr`, danach)}
        </p>
      )}
      {!uebernommen && !doppelt && ok?.text && (
        <p className={ok.art === "keine-halle-frei" ? "font-semibold" : "text-muted"} data-testid={`zeit-hinweis-${ok.art}`}>
          <span aria-hidden>{ok.art === "keine-halle-frei" ? "■ " : "ℹ "}</span>
          {ok.text}
        </p>
      )}
      {!uebernommen && ok?.art === "keine-halle-frei" && erklaerung && <p className="text-muted">{erklaerung}</p>}
      {!uebernommen && ok?.art === "keine-halle-frei" && ok.naechste && naechste && (
        <button type="button" className="btn btn-ghost" data-testid="zeit-nehmen" onClick={() => eintragen(ok.naechste!)}>
          Diese Zeit eintragen: {formatDateTime(naechste)} Uhr
        </button>
      )}
    </div>
  );
}
