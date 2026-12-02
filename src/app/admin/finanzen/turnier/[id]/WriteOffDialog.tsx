"use client";

// Abschließen einer gescheiterten Turnier-Erstattung (nur Admin 1): Bestätigungsdialog mit Folge und Pflichtgrund (ConfirmDialog: Fokusführung, Escape, Fehler im Dialog).
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ActionState } from "@/lib/validation";

export function WriteOffDialog({ kennung, writeOffAction }: { kennung: string; writeOffAction: (reason: string) => Promise<ActionState> }) {
  return (
    <ConfirmDialog
      trigger={{ label: <>Abschließen (kein Geld bewegt)<span className="sr-only"> Erstattung {kennung}</span></>, variant: "secondary" }}
      title={`Erstattung ${kennung} abschließen?`}
      body="Das ist nur eine Buchungsmarkierung: Es wird kein Geld bewegt und nichts an Stripe gesendet."
      consequence="Danach ist kein Neuversuch mehr möglich, und der Alarm entfällt."
      confirmLabel="Erstattung abschließen"
      danger
      field={{ label: "Grund zum Abschließen", minLength: 3, maxLength: 200, hint: "Pflicht, 3 bis 200 Zeichen. Keine Namen und keine Gesundheitsdaten eintragen." }}
      onConfirmAction={({ value }) => writeOffAction(value)}
    />
  );
}
