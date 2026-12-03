import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cardPaymentsEnabled, paymentsEnabled } from "@/server/settings";
import { KARTE_ZAHLUNGEN_AUS } from "@/server/payments/card-gate";
import { MANDATE_TEXT } from "@/server/payments/card-setup";
import { getStoredCardDisplay } from "@/server/payments/card-status";
import { fakeCardAllowed } from "@/server/payments/mode";
import { listOpenAuthorizations } from "@/server/payments/authorize";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { CardChange } from "../CardChange";
import { EinstellungenUnterseite } from "../EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen: Zahlungskarte" };

export default async function ZahlungsEinstellungenPage() {
  const user = await requireUser("/app/einstellungen/zahlung");
  // Karte ändern (Vertrag 012, M3b AC-5): nur wenn das Kartenmodell eingeschaltet ist; sonst gibt es diese Seite nicht
  if (!(await cardPaymentsEnabled())) redirect("/app/einstellungen");
  const storedCard = await getStoredCardDisplay(user.id);
  const openAuthorizations = await listOpenAuthorizations(user.id); // nur Spiel und Fensterende, nie ein Secret
  // Backlog 257: eine NEUE Karte gibt es nur bei Zahlungen AN. Bei Zahlungen AUS kein Knopf (er endete in einer Sperrmeldung), stattdessen ein erklärender Satz; Karte und offene Freigaben bleiben sichtbar
  const mayChange = await paymentsEnabled();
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
  return (
    <EinstellungenUnterseite look={await lookAn()} titel="Zahlungskarte" testId="account-card">
      {kartenInnen}
    </EinstellungenUnterseite>
  );
}
