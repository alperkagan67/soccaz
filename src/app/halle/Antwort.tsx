"use client";

// 011 M2b (Backlog 154): Nach "Zusagen", "Halle ist frei" oder "Ablehnung senden" verschwindet die Karte; die Rückmeldung steht deshalb in einem Bereich ÜBER den Karten, der beim Neuladen der Liste erhalten bleibt.
import Link from "next/link";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { ActionButton } from "@/components/ActionButton";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/ConfirmDialog";
import { erledigteAnfrage } from "@/lib/hall-answer-errors";
import type { ActionState } from "@/lib/validation";

const Meldung = createContext<(text: string) => void>(() => {});
export const useMeldung = () => useContext(Meldung);

/** Nummer des letzten Klicks (über alle Karten): nur die Antwort auf den jüngsten Klick darf die Meldung oben setzen. */
let letzterKlick = 0;

/**
 * Meldet nur einen ERFOLG; Fehler zeigen weiter der Knopf, der Dialog oder das Formular selbst. Die Meldung einer früheren Antwort wird mit dem nächsten Klick geleert,
 * damit sie nach einem späteren Fehler an einer Karte nicht stehen bleibt und ihm widerspricht (Nutzerführung H1).
 */
export async function beiErfolg(ergebnis: Promise<ActionState> | ActionState, melde: (text: string) => void, text: string): Promise<ActionState> {
  const nr = ++letzterKlick;
  melde("");
  const r = await ergebnis;
  if (r?.ok && nr === letzterKlick) melde(text); // eine überholte Antwort (spätere Klicks auf andere Karten) meldet nichts mehr: sie würde den Fehler der neueren Karte überdecken
  return r;
}

/** Jede Meldung bekommt eine neue Nummer (als key): auch zweimal derselbe Wortlaut wird neu eingefügt und damit erneut angesagt. */
export type Stand = { text: string; nr: number };
export const naechsteMeldung = (alt: Stand, text: string): Stand => ({ text, nr: alt.nr + 1 });

export function AntwortRahmen({ children }: { children: ReactNode }) {
  const [{ text, nr }, setStand] = useState<Stand>({ text: "", nr: 0 });
  const melde = useCallback((neu: string) => setStand((alt) => naechsteMeldung(alt, neu)), []);
  return (
    <Meldung.Provider value={melde}>
      {/* role="status" steht immer im Dokument, damit Vorleseprogramme die neue Meldung ansagen */}
      <div role="status" data-testid="halle-antwort">
        {text && (
          <p key={nr} className="card font-semibold">
            <span aria-hidden>✓ </span>
            {text}
          </p>
        )}
      </div>
      {children}
    </Meldung.Provider>
  );
}

export function FreiKnopf({ action, erfolg, label, className }: { action: () => Promise<ActionState>; erfolg: string; label: string; className?: string }) {
  const melde = useMeldung();
  return <ActionButton action={() => beiErfolg(action(), melde, erfolg)} label={label} className={className} />;
}

export function ZusageDialog({ action, erfolg, ...dialog }: Omit<ConfirmDialogProps, "onConfirmAction"> & { action: () => Promise<ActionState>; erfolg: string }) {
  const melde = useMeldung();
  return <ConfirmDialog {...dialog} onConfirmAction={() => beiErfolg(action(), melde, erfolg)} />;
}

/** Erledigte Anfrage (Backlog 680): beantwortet, nicht mehr offen oder Zugang weg. Die Karte zeigt dann nur noch die Meldung mit dem nächsten Schritt. */
export type Erledigt = { art: "closed" | "no-access"; text: string };

/** Merkt sich, wenn die Antwort sagt, dass die Anfrage erledigt ist; das Ergebnis geht unverändert weiter. */
export async function beiErledigt(ergebnis: Promise<ActionState> | ActionState, setze: (e: Erledigt) => void): Promise<ActionState> {
  const r = await ergebnis;
  const art = erledigteAnfrage(r?.error);
  if (art && r?.error) setze({ art, text: r.error });
  return r;
}

export type ErledigtLabels = { aktualisieren: string; aktualisiert: string; irrtumVor: string; irrtumLink: string };

export function ErledigtHinweis({ art, text, labels, onAktualisieren }: Erledigt & { labels: ErledigtLabels; onAktualisieren: () => void }) {
  return (
    <div className="space-y-2" data-testid="inquiry-erledigt">
      <p role="alert" className="error flex items-start gap-2 text-sm">
        <span aria-hidden>⚠</span>
        <span>{text}</span>
      </p>
      {art === "closed" ? (
        <button type="button" className="btn btn-primary !min-h-11 !px-4 text-sm" onClick={onAktualisieren} data-testid="liste-aktualisieren">
          {labels.aktualisieren}
        </button>
      ) : (
        <p className="text-sm">
          {labels.irrtumVor}{" "}
          <Link href="/kontakt" className="ui-focus inline-flex min-h-11 items-center underline">
            {labels.irrtumLink}
          </Link>
        </p>
      )}
    </div>
  );
}
