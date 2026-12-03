import { Suspense } from "react";
import { KontoHinweis } from "@/components/KontoHinweis";
import { LookFuss } from "@/components/look/LookFuss";
import { initialen } from "@/components/look/initialen";
import type { EinladungKontext } from "@/server/einladung-kontext";
import { LookMeldung } from "@/components/look/LookBausteine";
import { getT } from "@/server/locale";

export type AnmeldenLookProps = {
  gesperrt: boolean;
  fehler: string;
  hatGoogle: boolean;
  hatApple: boolean;
  istDev: boolean;
  /** Server-Aktionen: bleiben in page.tsx (Auth-Logik), diese Datei zeigt nur die Oberfläche. */
  googleAktion: () => Promise<void>;
  appleAktion: () => Promise<void>;
  devAktion: (formData: FormData) => Promise<void>;
  /** Wer über einen Einladungslink kommt, sieht, zu welchem Team (nur Name und Stadt eines gültigen Links, sonst nichts). */
  einladung?: EinladungKontext | null;
};

/**
 * „Anmelden“ im neuen Look (Schalter look_start_enabled). Dieselben Zustände, Texte (i18n) und Aktionen wie die bisherige Seite: gesperrt, Apple-Fehler, Google nicht eingerichtet, mit und ohne Apple, Dev-Login.
 * Eine Hauptaktion: „Mit Google anmelden“; Apple ist gleichwertig ruhig. Gäste kommen von der Startseite („Jetzt starten“) und gehen nach der Anmeldung weiter zu „Willkommen“.
 */
export async function AnmeldenLook({ gesperrt, fehler, hatGoogle, hatApple, istDev, googleAktion, appleAktion, devAktion, einladung = null }: AnmeldenLookProps) {
  const { t } = await getT();
  return (
    <div className="space-y-6" data-look-anmelden>
      <section className="lk-schmal space-y-4" data-testid="anmelden-look">
        <h1 className="lk-seitentitel lk-anzeige">{t("signin.title")}</h1>
        {gesperrt && <LookMeldung art="error" titel="Konto gesperrt" grund={t("signin.banned")} />}
        {fehler === "apple_email" && <LookMeldung art="error" titel="Anmeldung nicht möglich" grund={t("signin.appleEmail")} />}
        {fehler === "apple_keine_email" && <LookMeldung art="error" titel="Anmeldung nicht möglich" grund={t("signin.appleKeineEmail")} />}
        {einladung && (
          <div className="lk-karte lk-wappenzeile" data-testid="anmelden-einladung">
            <span className="lk-wappen lk-anzeige" aria-hidden>{initialen(einladung.teamName)}</span>
            <p className="lk-text">
              Du wurdest zu <strong className="lk-stark">{einladung.teamName}</strong> ({einladung.city}) eingeladen. Melde dich an, danach richtest du dein Konto ein und trittst dem Team bei.
            </p>
          </div>
        )}
        <p className="lk-text">{t(hatApple ? "signin.leadApple" : "signin.lead")}</p>

        {hatGoogle ? (
          <form action={googleAktion}>
            <button className="lk-btn lk-btn-haupt lk-btn-gross lk-voll">{t("signin.google")}</button>
          </form>
        ) : (
          <p className="lk-karte lk-text">
            {istDev ? "Google-Login ist hier nicht eingerichtet. Zum Ausprobieren melde dich unten mit dem Dev-Login an." : t("signin.unavailable")}
          </p>
        )}

        {hatApple && (
          <form action={appleAktion}>
            <button className="lk-btn lk-btn-leise lk-btn-gross lk-voll">{t("signin.apple")}</button>
          </form>
        )}

        <KontoHinweis />

        {istDev && (
          <form className="lk-karte lk-weg-formular" action={devAktion}>
            <p className="lk-titel">Dev-Login (nur lokal)</p>
            <div className="space-y-1">
              <label className="lk-text lk-block" htmlFor="email">E-Mail</label>
              <input id="email" name="email" type="email" required defaultValue="dev@soccav2.local" className="lk-eingabe" />
            </div>
            <div className="space-y-1">
              <label className="lk-text lk-block" htmlFor="name">Name</label>
              <input id="name" name="name" defaultValue="Dev User" className="lk-eingabe" />
            </div>
            {/* ohne Google ist der Dev-Login die einzige Anmeldung und damit die Hauptaktion (orange, groß); mit Google bleibt er leise */}
            <button className={hatGoogle ? "lk-btn lk-btn-leise lk-btn-gross lk-voll" : "lk-btn lk-btn-haupt lk-btn-gross lk-voll"}>Als Dev-Nutzer anmelden</button>
          </form>
        )}
      </section>
      <Suspense fallback={null}>
        <LookFuss kompakt />
      </Suspense>
    </div>
  );
}
