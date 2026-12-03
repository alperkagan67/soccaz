import type { Metadata } from "next";
import { translate } from "@/lib/i18n";
import { getLocale } from "@/server/locale";
import { getPrefs } from "@/server/notifications";
import { requireUser } from "@/server/session";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { lookAn } from "@/server/look-schalter";
import { pushEingerichtet, pushSchluessel } from "@/lib/push-eingerichtet";
import { PrefsForm } from "../PrefsForm";
import { PushToggle } from "../PushToggle";
import { EinstellungenUnterseite } from "../EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen: Benachrichtigungen" };

export default async function BenachrichtigungsEinstellungenPage() {
  const user = await requireUser("/app/einstellungen/benachrichtigungen");
  const prefs = await getPrefs(user.id);
  const prefsForm = <PrefsForm push={prefs.push} email={prefs.email} disabledTypes={prefs.disabledTypes} aus={await zahlungenAus()} pushDa={pushEingerichtet()} submitLabel={translate(await getLocale(), "settings.savePrefs")} />;
  return (
    <EinstellungenUnterseite look={await lookAn()} titel="Benachrichtigungen">
      <PushToggle vapidPublicKey={pushSchluessel()} />
      {prefsForm}
    </EinstellungenUnterseite>
  );
}
