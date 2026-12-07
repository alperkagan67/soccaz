"use client";

// 011 M2b (Backlog 154): Nach "Zusagen", "Halle ist frei" oder "Ablehnung senden" verschwindet die Karte; die Rückmeldung steht deshalb in einem Bereich ÜBER den Karten, der beim Neuladen der Liste erhalten bleibt.
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ActionButton } from "@/components/ActionButton";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/ConfirmDialog";
import { HALL_TEXTS, erledigteAnfrage } from "@/lib/hall-answer-errors";
import type { ActionState } from "@/lib/validation";

/** art: "ok" = Erfolg (✓), "hinweis" = veraltete Seite (⚠): die Liste ist schon neu, die Meldung steht an der Statuszeile und bekommt den Fokus (F3). */
export type MeldungsArt = "ok" | "hinweis";
const Meldung = createContext<(text: string, art?: MeldungsArt) => void>(() => {});
export const useMeldung = () => useContext(Meldung);
/** Die Statuszeile am Listenkopf (Ziel des Fokus, wenn der öffnende Knopf mit seiner Karte verschwindet). */
const Statuszeile = createContext<() => HTMLElement | null>(() => null);
export const useStatuszeile = () => useContext(Statuszeile);

/** Nummer des letzten Klicks (über alle Karten): nur die Antwort auf den jüngsten Klick darf die Meldung oben setzen. */
let letzterKlick = 0;

/**
 * Meldet nur einen ERFOLG; Fehler zeigen weiter der Knopf, der Dialog oder das Formular selbst. Die Meldung einer früheren Antwort wird mit dem nächsten Klick geleert,
 * damit sie nach einem späteren Fehler an einer Karte nicht stehen bleibt und ihm widerspricht (Nutzerführung H1).
 */
export async function beiErfolg(ergebnis: Promise<ActionState> | ActionState, melde: (text: string, art?: MeldungsArt) => void, text: string): Promise<ActionState> {
  const nr = ++letzterKlick;
  melde("");
  const r = await ergebnis;
  if (!r?.ok && r?.error === HALL_TEXTS.stale && nr === letzterKlick) melde(r.error, "hinweis"); // F3: Seite veraltet, die Karte wird durch die neue ersetzt: die Meldung gehört an die feste Statuszeile
  if (r?.ok && nr === letzterKlick) melde(text); // eine überholte Antwort (spätere Klicks auf andere Karten) meldet nichts mehr: sie würde den Fehler der neueren Karte überdecken
  return r;
}

/** Jede Meldung bekommt eine neue Nummer (als key): auch zweimal derselbe Wortlaut wird neu eingefügt und damit erneut angesagt. */
export type Stand = { text: string; nr: number; art?: MeldungsArt };
export const naechsteMeldung = (alt: Stand, text: string, art: MeldungsArt = "ok"): Stand => ({ text, nr: alt.nr + 1, art });

/** Setzt den Fokus auf ein Element und holt es (nur wenn nötig, `nearest`) in den sichtbaren Bereich: der Fokus liegt nie auf BODY, wenn der geklickte Knopf mit seiner Karte verschwindet (Backlog 680 F1). */
export function fokussiere(el: HTMLElement | null): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" });
}

export function AntwortRahmen({ children }: { children: ReactNode }) {
  const [{ text, nr, art }, setStand] = useState<Stand>({ text: "", nr: 0 });
  const zeile = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (text) fokussiere(zeile.current); // neue Meldung: Fokus und Sicht auf die Statuszeile am Listenkopf
  }, [text, nr]);
  const melde = useCallback((neu: string, a?: MeldungsArt) => setStand((alt) => naechsteMeldung(alt, neu, a)), []);
  const statuszeile = useCallback(() => zeile.current, []);
  return (
    <Meldung.Provider value={melde}>
      <Statuszeile.Provider value={statuszeile}>
      {/* role="status" steht immer im Dokument, damit Vorleseprogramme die neue Meldung ansagen */}
      <div role="status" data-testid="halle-antwort" ref={zeile} tabIndex={-1} className="scroll-mt-20 outline-none focus-visible:ring-2 focus-visible:ring-accent-fg">
        {text && (
          <p key={nr} className={art === "hinweis" ? "card error font-semibold" : "card font-semibold"}>
            <span aria-hidden>{art === "hinweis" ? "⚠ " : "✓ "}</span>
            {text}
          </p>
        )}
      </div>
      {children}
      </Statuszeile.Provider>
    </Meldung.Provider>
  );
}

export function FreiKnopf({ action, erfolg, label, className, pendingText }: { action: () => Promise<ActionState>; erfolg: string; label: string; className?: string; pendingText?: string }) {
  const melde = useMeldung();
  return <ActionButton action={() => beiErfolg(action(), melde, erfolg)} label={label} className={className} pendingText={pendingText} />;
}

export function ZusageDialog({ action, erfolg, ...dialog }: Omit<ConfirmDialogProps, "onConfirmAction"> & { action: () => Promise<ActionState>; erfolg: string }) {
  const melde = useMeldung();
  const statuszeile = useStatuszeile();
  // Nach der Zusage ist die Karte (und damit der öffnende Knopf) weg: der Dialog gibt den Fokus an die Statuszeile (Review 680, Muster VenueRequestList)
  return <ConfirmDialog {...dialog} focusAfterSuccessAction={statuszeile} onConfirmAction={() => beiErfolg(action(), melde, erfolg)} />;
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
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => fokussiere(box.current), []); // der geklickte Knopf ist weg: Fokus auf die Meldung der Karte
  return (
    <div className="scroll-mt-20 space-y-2 outline-none" data-testid="inquiry-erledigt" ref={box} tabIndex={-1}>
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
