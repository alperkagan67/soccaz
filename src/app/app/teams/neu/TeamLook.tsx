import Link from "next/link";

// Paket L4a: Kopf von „Team gründen“ im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: das Formular (Felder, Prüfung, Server-Aktion) ist die bestehende TeamForm
// und wird von der Seite eingebettet; hier steht nur der Rahmen: Titel, ein Satz zum Weiterweg, Rückweg zum Ziel, EINE Hauptaktion (der Knopf im Formular).
export function TeamGruendenKopf({ zurueck }: { zurueck?: string }) {
  return (
    <header className="lk-kopf space-y-3" data-testid="team-gruenden-kopf">
      <div className="space-y-1">
        <h1 className="lk-seitentitel lk-anzeige">Team gründen</h1>
        <p className="lk-text">Danach lädst du deine Spieler per Link ein.</p>
      </div>
      {zurueck ? (
        <div className="lk-textlinks">
          <Link href={zurueck} className="lk-textlink" data-testid="team-gruenden-zurueck">Zurück, ohne ein Team zu gründen</Link>
        </div>
      ) : null}
    </header>
  );
}

/** Rahmen für das eingebettete Formular: eine ruhige Karte, kein Rahmen in der Karte. */
export function TeamGruendenKarte({ children }: { children: React.ReactNode }) {
  return (
    <section className="lk-karte lk-formkarte" aria-label="Angaben zum Team" data-testid="team-gruenden-karte">
      {children}
    </section>
  );
}
