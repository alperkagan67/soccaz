import Link from "next/link";
import type { Translator } from "@/lib/i18n";

/** Spielfeld aus reinem CSS (Linien, Mittelkreis, Strafräume), nur Schmuck: steht in einer eigenen Spalte neben dem Text, nie unter dem Text. */
function Spielfeld() {
  return (
    <div className="lk-spielfeld" aria-hidden>
      <span className="lk-strafraum lk-oben" />
      <span className="lk-strafraum lk-unten" />
      <span className="lk-ball" />
    </div>
  );
}

/** Kopf der Startseite im Look: Rasen per CSS (kein Foto), Titel, EINE Hauptaktion; die anderen Wege sind ruhig. Ab 900 px zweispaltig mit dem Spielfeld rechts. */
export function LookHero({ signedIn, nurTurnier, t }: { signedIn: boolean; nurTurnier: boolean; t: Translator }) {
  // Angemeldet: kompakte Kopfzeile, der Knopf zuerst (kein Werbeblock, kein Einladungs-Hinweis für Neue)
  if (signedIn) {
    return (
      <section className="lk-hero lk-hero-kompakt" aria-labelledby="start-titel" data-testid="start-hero">
        <h1 id="start-titel" className="lk-hero-titel lk-anzeige">
          {t("home.title1")} <span>{t(nurTurnier ? "home.turnier.title2" : "home.title2")}</span>
        </h1>
        <div className="lk-reihe">
          <Link href={nurTurnier ? "/turniere" : "/app"} className="lk-btn lk-btn-haupt" data-testid="home-main-action">
            {nurTurnier ? t("home.toTournaments") : t("home.continue")}
          </Link>
          {!nurTurnier && (
            <Link href="/suche" className="lk-textlink">
              {t("home.viewRequests")}
            </Link>
          )}
        </div>
      </section>
    );
  }
  return (
    <section className="lk-hero" aria-labelledby="start-titel" data-testid="start-hero">
      <div className="lk-hero-spalte">
        <h1 id="start-titel" className="lk-hero-titel lk-anzeige">
          {t("home.title1")}
          <span>{t(nurTurnier ? "home.turnier.title2" : "home.title2")}</span>
        </h1>
        <span className="lk-hero-strich" aria-hidden />
        <p className="lk-hero-text">{t(nurTurnier ? "home.turnier.lead" : "home.lead")}</p>
        <div className="lk-reihe">
          <Link href={nurTurnier ? "/turniere" : signedIn ? "/app" : "/anmelden"} className="lk-btn lk-btn-haupt" data-testid="home-main-action">
            {nurTurnier ? t("home.toTournaments") : signedIn ? t("home.continue") : t("home.start")}
          </Link>
          {!nurTurnier && (
            <Link href="/suche" className="lk-textlink">
              {t("home.viewRequests")}
            </Link>
          )}
        </div>
        <p className="lk-hero-hinweis" data-testid="start-einladung">Dein Team gibt es schon? Öffne den Einladungslink, den dir dein Team-Admin geschickt hat.</p>
      </div>
      <Spielfeld />
    </section>
  );
}
