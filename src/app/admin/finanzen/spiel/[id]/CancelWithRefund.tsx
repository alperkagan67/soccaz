"use client";

// Absage eines Spiels mit Abbuchungen durch Admin 1 (Vertrag 012 AC-21): Bestätigungsdialog mit Folge (Betrag, Zahl der Zahlungen) und Pflichtgrund.
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ActionState } from "@/lib/validation";

export function CancelWithRefund({ count, amountText, cancelAction }: { count: number; amountText: string; cancelAction: (reason: string) => Promise<ActionState> }) {
  return (
    <ConfirmDialog
      trigger={{ label: "Spiel absagen und erstatten", variant: "danger" }}
      title="Spiel absagen und erstatten?"
      body="Das Spiel wird abgesagt, alle Beteiligten bekommen den Grund mitgeteilt. Die Absage lässt sich nicht zurücknehmen."
      consequence={count > 0 ? `${count} Zahlung${count === 1 ? "" : "en"}, zusammen ${amountText}, werden auf die Karten erstattet. Die Stripe-Gebühr bleibt bei Soccaz.` : "Es wurde noch nichts abgebucht, es wird nichts erstattet."}
      confirmLabel="Spiel absagen und erstatten"
      danger
      field={{ label: "Grund der Absage", minLength: 3, maxLength: 200, hint: "Pflicht, 3 bis 200 Zeichen. Er wird den Beteiligten angezeigt: keine Namen und keine Gesundheitsdaten eintragen." }}
      onConfirmAction={({ value }) => cancelAction(value)}
    />
  );
}
