"use client";

// 011 M2b (Backlog 154): Nach "Zusagen", "Halle ist frei" oder "Ablehnung senden" verschwindet die Karte; die Rückmeldung steht deshalb in einem Bereich ÜBER den Karten, der beim Neuladen der Liste erhalten bleibt.
import { createContext, useContext, useState, type ReactNode } from "react";
import { ActionButton } from "@/components/ActionButton";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/ConfirmDialog";
import type { ActionState } from "@/lib/validation";

const Meldung = createContext<(text: string) => void>(() => {});
export const useMeldung = () => useContext(Meldung);

/** Meldet nur einen ERFOLG; Fehler zeigen weiter der Knopf, der Dialog oder das Formular selbst. */
export async function beiErfolg(ergebnis: Promise<ActionState> | ActionState, melde: (text: string) => void, text: string): Promise<ActionState> {
  const r = await ergebnis;
  if (r?.ok) melde(text);
  return r;
}

export function AntwortRahmen({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  return (
    <Meldung.Provider value={setText}>
      {/* role="status" steht immer im Dokument, damit Vorleseprogramme die neue Meldung ansagen */}
      <div role="status" data-testid="halle-antwort">
        {text && (
          <p className="card font-semibold">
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
