import Link from "next/link";
import type { ReactNode } from "react";

// Paket L4b: Einstellungen im neuen Look (Schalter look_start_enabled, Standard AUS). Reine Darstellung: Texte, Formulare (ProfileForm, PrefsForm, PushToggle, CardChange, DeleteAccountForm) und alle Server-Aktionen
// kommen unverändert aus der Seite und werden hier nur in Karten gerahmt. Hier wird nichts geladen und nichts entschieden.

export function EinstellungenKopf() {
  return (
    <header className="lk-kopf space-y-1" data-testid="einstellungen-kopf">
      <h1 className="lk-seitentitel lk-anzeige">Einstellungen</h1>
      <p className="lk-text">Profil, Benachrichtigungen und deine Daten.</p>
    </header>
  );
}

/** Abschnitt als Karte mit Titel; `aufklappbar` zeigt ihn zugeklappt mit Hinweis (zum Beispiel „Konto löschen“). */
export function EinstellungenAbschnitt({ titel, testId, children, label }: { titel: string; testId?: string; children: ReactNode; label?: string }) {
  return (
    <section className="lk-karte lk-einst-abschnitt space-y-3" aria-label={label ?? titel} data-testid={testId}>
      <h2 className="lk-abschnitt lk-einst-titel">{titel}</h2>
      {children}
    </section>
  );
}

/** Profilbild-Zeile: Bild oder Anfangsbuchstabe, daneben die Bild-Aktion der Seite und der Link zum eigenen Profil. */
export function ProfilKopf({ bild, aktion, profilHref }: { bild: ReactNode; aktion: ReactNode; profilHref: string }) {
  return (
    <div className="lk-einst-profil">
      {bild}
      <div className="lk-einst-profil-text">
        {aktion}
        <Link href={profilHref} className="lk-textlink" data-testid="einstellungen-profil-link">Mein Profil ansehen</Link>
      </div>
    </div>
  );
}
