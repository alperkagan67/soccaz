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

export type EinstellungenEintrag = { href: string; titel: string; text: string };

/** Übersicht der Unterseiten (T7): je Bereich eine Zeile mit Link; im neuen Look als Karten, sonst wie die übrigen Karten der App. */
export function EinstellungenUebersicht({ look, eintraege }: { look: boolean; eintraege: EinstellungenEintrag[] }) {
  return (
    <div className={look ? "mx-auto max-w-2xl space-y-4" : "space-y-4"} data-einstellungen={look ? "" : undefined}>
      {look ? <EinstellungenKopf /> : <h1 className="text-2xl font-bold">Einstellungen</h1>}
      <ul className="space-y-2">
        {eintraege.map((e) => (
          <li key={e.href}>
            <Link href={e.href} className={look ? "lk-karte lk-einst-abschnitt block min-h-11" : "card block min-h-11 hover:border-accent"}>
              <span className={look ? "lk-abschnitt lk-einst-titel block" : "block font-semibold"}>{e.titel}</span>
              <span className={look ? "lk-text block" : "block text-sm text-muted"}>{e.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Rahmen einer Unterseite: Rücklink zur Übersicht, Überschrift, Inhalt (im neuen Look als Karte). */
export function EinstellungenUnterseite({ look, titel, testId, children }: { look: boolean; titel: string; testId?: string; children: ReactNode }) {
  const zurueck = (
    <Link href="/app/einstellungen" className={look ? "lk-textlink inline-flex min-h-11 items-center" : "inline-flex min-h-11 items-center text-sm text-muted underline"} data-testid="einstellungen-zurueck">
      Einstellungen
    </Link>
  );
  if (!look) {
    return (
      <div className="space-y-4">
        {zurueck}
        <h1 className="text-2xl font-bold">{titel}</h1>
        <section className="space-y-2" aria-label={titel} data-testid={testId}>
          {children}
        </section>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4" data-einstellungen>
      <header className="lk-kopf space-y-1">
        {zurueck}
        <h1 className="lk-seitentitel lk-anzeige">{titel}</h1>
      </header>
      <section className="lk-karte lk-einst-abschnitt space-y-3" aria-label={titel} data-testid={testId}>
        {children}
      </section>
    </div>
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
