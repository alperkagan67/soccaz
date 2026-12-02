import Image from "next/image";
import Link from "next/link";
import type { Translator } from "@/lib/i18n";

/** Kopf der Startseite im Look: Rasen per CSS (kein Foto), Logo, Titel, EINE Hauptaktion; die anderen Wege sind ruhig. */
export function LookHero({ signedIn, nurTurnier, t }: { signedIn: boolean; nurTurnier: boolean; t: Translator }) {
  return (
    <section className="lk-hero" aria-labelledby="start-titel" data-testid="start-hero">
      <Image src="/brand/socca-logo.jpeg" alt="" width={56} height={56} className="lk-logo" priority />
      <h1 id="start-titel" className="lk-hero-titel lk-anzeige">
        {t("home.title1")}
        <span>{t(nurTurnier ? "home.turnier.title2" : "home.title2")}</span>
      </h1>
      <p className="lk-hero-text">{t(nurTurnier ? "home.turnier.lead" : "home.lead")}</p>
      <div className="lk-reihe">
        <Link href={nurTurnier ? "/turniere" : signedIn ? "/app" : "/anmelden"} className="lk-btn lk-btn-haupt" data-testid="home-main-action">
          {nurTurnier ? t("home.toTournaments") : signedIn ? t("home.continue") : t("home.start")}
        </Link>
        {signedIn && (
          <Link href="/app/teams/neu" className="lk-btn lk-btn-leise">
            {t("home.createTeam")}
          </Link>
        )}
        {!nurTurnier && (
          <Link href="/suche" className="lk-btn lk-btn-leise">
            {t("home.viewRequests")}
          </Link>
        )}
      </div>
      <p className="lk-hero-hinweis" data-testid="start-einladung">Dein Team gibt es schon? Öffne den Einladungslink, den dir dein Team-Admin geschickt hat.</p>
    </section>
  );
}
