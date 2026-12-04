import Link from "next/link";

/**
 * Backlog 524: Wer angemeldet ist, aber keinen Zugang zu einem privaten Spiel hat, bekommt eine Erklärung statt einer wortlosen Umleitung.
 * Bewusst OHNE Angaben zum Spiel: keine Teamnamen, Nummern, Zeiten oder Orte (die Seite hat darum keine Props).
 */
export function KeinZugang() {
  return (
    <section className="card space-y-3" data-testid="lobby-kein-zugang">
      <h1 className="text-xl font-bold">Diese Lobby ist nicht für dich freigegeben</h1>
      <p className="text-sm text-muted">Nur die Spieler der beiden Teams sehen sie. Bist du neu im Team, bitte deinen Captain um den Einladungslink.</p>
      <Link href="/app" className="btn btn-primary w-full">
        Zu meinen Spielen
      </Link>
      <p className="text-sm">
        <Link href="/teams" className="underline">
          Teams ansehen
        </Link>
      </p>
    </section>
  );
}
