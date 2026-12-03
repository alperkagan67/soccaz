"use client";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ActionState } from "@/lib/validation";

/** Schalter des neuen Aussehens (nur Admin 1; die Prüfung liegt auf dem Server). Eine Rückfrage nennt die Folge in einem Satz. */
export function LookSchalter({ an, einAction, ausAction }: { an: boolean; einAction: () => Promise<ActionState>; ausAction: () => Promise<ActionState> }) {
  return (
    <section className="card space-y-3" aria-labelledby="look-switch-title" data-testid="look-switch">
      <h2 id="look-switch-title" className="font-semibold">Neues Aussehen</h2>
      <p className="text-sm" data-testid="look-switch-state">
        Die neue dunkle Oberfläche ist <strong>{an ? "EIN" : "AUS"}</strong>.
      </p>
      {an ? (
        <ConfirmDialog
          trigger={{ label: "Neues Aussehen ausschalten" }}
          title="Neues Aussehen ausschalten?"
          body="Alle Besucher sehen ab dem nächsten Seitenaufruf wieder das bisherige Aussehen; der dunkle Ladebildschirm kann noch bis zu 10 Sekunden erscheinen."
          confirmLabel="Für alle ausschalten"
          onConfirmAction={ausAction}
        />
      ) : (
        <ConfirmDialog
          trigger={{ label: "Neues Aussehen einschalten" }}
          title="Neues Aussehen einschalten?"
          body="Alle Besucher sehen ab dem nächsten Seitenaufruf die neue dunkle Oberfläche; der dunkle Ladebildschirm folgt innerhalb von 10 Sekunden."
          confirmLabel="Für alle einschalten"
          onConfirmAction={einAction}
        />
      )}
      <p className="text-xs text-muted">Jede Änderung steht mit Person und Zeit im Protokoll. Zurück geht es jederzeit mit demselben Schalter.</p>
    </section>
  );
}
