"use client";

// Absage eines Spiels mit Abbuchungen durch Admin 1 (Vertrag 012 AC-21): Bestätigungsdialog. Vor dem Absenden steht, wie viel Geld an wen zurückgeht, dass die Erstattung automatisch läuft
// und dass die Absage endgültig ist; dazu der Pflichtgrund.
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { formatEuro } from "@/lib/money";
import type { ActionState } from "@/lib/validation";

export function CancelWithRefund({ amounts, cancelAction }: { amounts: number[]; cancelAction: (reason: string) => Promise<ActionState> }) {
  const total = amounts.reduce((s, a) => s + a, 0);
  const consequence =
    amounts.length === 0
      ? "Es wurde noch nichts abgebucht, es wird nichts erstattet."
      : `Zurück an die Spieler, die gezahlt haben: ${amounts.length} ${amounts.length === 1 ? "Zahlung" : "Zahlungen"} (${amounts.map((a) => formatEuro(a)).join(" + ")}), zusammen ${formatEuro(total)}. Jeder bekommt seinen eigenen Betrag auf seine Karte zurück. Die Gebühr von Stripe bleibt bei Soccaz.`;
  return (
    <ConfirmDialog
      trigger={{ label: "Spiel absagen und erstatten", variant: "danger" }}
      title="Spiel absagen und erstatten?"
      body="Die Absage ist endgültig und lässt sich nicht zurücknehmen. Die Erstattung startet sofort und läuft automatisch; der Grund wird allen Beteiligten angezeigt."
      consequence={consequence}
      confirmLabel="Spiel endgültig absagen und erstatten"
      danger
      field={{ label: "Grund der Absage", minLength: 3, maxLength: 200, hint: "Pflicht, 3 bis 200 Zeichen. Er wird den Beteiligten angezeigt: keine Namen und keine Gesundheitsdaten eintragen." }}
      onConfirmAction={({ value }) => cancelAction(value)}
    />
  );
}
