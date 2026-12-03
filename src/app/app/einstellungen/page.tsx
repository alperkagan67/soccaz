import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ImageUpload } from "@/components/ImageUpload";
import { getPrefs } from "@/server/notifications";
import { cardPaymentsEnabled, paymentsEnabled } from "@/server/settings";
import { KARTE_ZAHLUNGEN_AUS } from "@/server/payments/card-gate";
import { MANDATE_TEXT } from "@/server/payments/card-setup";
import { getStoredCardDisplay } from "@/server/payments/card-status";
import { fakeCardAllowed } from "@/server/payments/mode";
import { listOpenAuthorizations } from "@/server/payments/authorize";
import { requireUser } from "@/server/session";
import { DeleteAccountForm, ProfileForm } from "./ProfileForm";
import { PrefsForm } from "./PrefsForm";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { PushToggle } from "./PushToggle";
import { pushEingerichtet, pushSchluessel } from "@/lib/push-eingerichtet";
import { CardChange } from "./CardChange";
import { lookAn } from "@/server/look-schalter";
import { EinstellungenAbschnitt, EinstellungenKopf, ProfilKopf } from "./EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen" };

export default async function SettingsPage() {
  const user = await requireUser("/app/einstellungen");
  const prefs = await getPrefs(user.id);
  // Karte ändern (Vertrag 012, M3b AC-5): nur wenn das Kartenmodell eingeschaltet ist
  const cardOn = await cardPaymentsEnabled();
  const storedCard = cardOn ? await getStoredCardDisplay(user.id) : null;
  const openAuthorizations = cardOn ? await listOpenAuthorizations(user.id) : []; // nur Spiel und Fensterende, nie ein Secret
  // Backlog 257: eine NEUE Karte gibt es nur bei Zahlungen AN. Bei Zahlungen AUS kein Knopf (er endete in einer Sperrmeldung), stattdessen ein erklärender Satz; Karte und offene Freigaben bleiben sichtbar.
  const mayChange = cardOn && (await paymentsEnabled());

  const profilForm = <ProfileForm name={user.name} city={user.city ?? null} position={user.position ?? null} profilePublic={user.profilePublic} gastSichtbar={user.profileGuestVisible} gastEntschieden={user.profileGuestDecidedAt !== null} bio={user.bio ?? null} gamer={{ nickname: user.nickname ?? null, accentColor: user.accentColor ?? null, shirtNumber: user.shirtNumber ?? null, favoriteClub: user.favoriteClub ?? null, strongFoot: user.strongFoot ?? null }} />;
  const pushToggle = <PushToggle vapidPublicKey={pushSchluessel()} />;
  const prefsForm = <PrefsForm push={prefs.push} email={prefs.email} disabledTypes={prefs.disabledTypes} aus={await zahlungenAus()} pushDa={pushEingerichtet()} />;
  const loeschenForm = <DeleteAccountForm />;
  const kartenInnen = (
    <>
      <p className="text-sm text-muted" data-testid="account-card-current">
        {storedCard ? <>Gespeicherte Karte: <strong>{storedCard.brand ? `${storedCard.brand} ` : ""}•••• {storedCard.last4}</strong></> : "Keine Karte gespeichert."}
      </p>
      {mayChange ? (
        <>
          <p className="text-sm text-muted">Mit „Karte ändern“ ersetzt du die gespeicherte Karte. Die alte wird gelöscht. Es wird nichts abgebucht.</p>
          <CardChange mandateText={MANDATE_TEXT} fake={fakeCardAllowed()} />
        </>
      ) : (
        <p className="text-sm" data-testid="account-card-pausiert">{KARTE_ZAHLUNGEN_AUS}</p>
      )}
      {openAuthorizations.length > 0 && (
        <div className="space-y-1" data-testid="open-authorizations">
          <h3 className="text-sm font-semibold">Offene Freigaben</h3>
          <ul className="space-y-1 text-sm">
            {openAuthorizations.map((a) => (
              <li key={a.matchId}>
                <Link href={`/lobby/${a.matchId}`} className="text-accent-fg underline">
                  Zahlung freigeben ({a.until})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  // Neuer Look (Paket L4b, Schalter look_start_enabled, Standard AUS): nur der Rahmen (Kopf, Karten) wird anders dargestellt; Formulare, Texte und Server-Aktionen sind dieselben Elemente
  if (await lookAn()) {
    return (
      <div className="mx-auto max-w-2xl space-y-4" data-einstellungen>
        <EinstellungenKopf />
        <EinstellungenAbschnitt titel="Profil" testId="einst-profil">
          <ProfilKopf
            bild={
              user.avatarUrl ? (
                <Image src={user.avatarUrl} alt="Dein Profilbild" width={64} height={64} unoptimized className="size-16 rounded-full object-cover" />
              ) : (
                <div className="grid size-16 place-items-center rounded-full bg-panel2 text-xl font-bold text-muted" aria-hidden>
                  {user.name.slice(0, 1).toUpperCase()}
                </div>
              )
            }
            aktion={<ImageUpload kind="avatar" refId={user.id} label="Profilbild ändern" />}
            profilHref={`/spieler/${user.id}`}
          />
          {profilForm}
        </EinstellungenAbschnitt>
        {cardOn && (
          <EinstellungenAbschnitt titel="Zahlungskarte" testId="account-card" label="Zahlungskarte">
            {kartenInnen}
          </EinstellungenAbschnitt>
        )}
        <EinstellungenAbschnitt titel="Benachrichtigungen">
          {pushToggle}
          {prefsForm}
        </EinstellungenAbschnitt>
        <EinstellungenAbschnitt titel="Deine Daten">
          <a href="/api/mein-konto/export" className="btn btn-ghost w-full" download>
            Alle meine Daten herunterladen (JSON)
          </a>
          <details className="space-y-2">
            <summary className="cursor-pointer text-sm text-ink">Konto löschen</summary>
            <div className="mt-2">{loeschenForm}</div>
          </details>
        </EinstellungenAbschnitt>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Einstellungen</h1>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Profil</h2>
        <div className="flex items-center gap-4">
          {user.avatarUrl ? (
            <Image src={user.avatarUrl} alt="Dein Profilbild" width={64} height={64} unoptimized className="size-16 rounded-full object-cover" />
          ) : (
            <div className="grid size-16 place-items-center rounded-full bg-panel2 text-xl font-bold text-muted" aria-hidden>
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="space-y-1">
            <ImageUpload kind="avatar" refId={user.id} label="Profilbild ändern" />
            <Link href={`/spieler/${user.id}`} className="block text-sm text-accent-fg underline">
              Mein Profil ansehen
            </Link>
          </div>
        </div>
        {profilForm}
      </section>

      {cardOn && (
        <section className="space-y-2" aria-label="Zahlungskarte" data-testid="account-card">
          <h2 className="text-lg font-semibold">Zahlungskarte</h2>
          {kartenInnen}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Benachrichtigungen</h2>
        {pushToggle}
        {prefsForm}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Deine Daten</h2>
        <a href="/api/mein-konto/export" className="btn btn-ghost w-full" download>
          Alle meine Daten herunterladen (JSON)
        </a>
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm text-ink">Konto löschen</summary>
          <div className="mt-2">
            {loeschenForm}
          </div>
        </details>
      </section>
    </div>
  );
}
