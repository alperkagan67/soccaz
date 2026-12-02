import Link from "next/link";

/**
 * Statt des Absage-Formulars, sobald für das Spiel abgebucht wurde (Vertrag 012 AC-21): Das Formular würde nur eine Fehlermeldung liefern. Admin 1 bekommt den Weg zur Absage mit
 * Erstattung, alle anderen den Hinweis, wer jetzt absagen kann.
 */
export function AbsageNachAbbuchung({ matchId, istAdmin1 }: { matchId: string; istAdmin1: boolean }) {
  return (
    <section className="card space-y-2" data-testid="absage-nach-abbuchung">
      <h2 className="font-semibold">Spiel absagen</h2>
      <p className="text-sm">Für dieses Spiel wurde schon abgebucht. Absagen und das Geld an die Spieler zurückgeben kann jetzt nur noch der Inhaber von Soccaz (Admin 1).</p>
      {istAdmin1 ? (
        <Link href={`/admin/finanzen/spiel/${matchId}`} className="btn btn-danger w-full sm:w-auto" data-testid="absage-erstatten-link">Spiel absagen und erstatten (Finanzen)</Link>
      ) : (
        <p className="text-sm text-muted">Wende dich bitte an Soccaz: Der Inhaber (Admin 1) sagt das Spiel ab und erstattet alle Zahlungen.</p>
      )}
    </section>
  );
}
