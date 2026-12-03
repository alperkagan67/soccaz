import type { Metadata } from "next";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { DeleteAccountForm } from "../ProfileForm";
import { EinstellungenUnterseite } from "../EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen: Konto löschen" };

export default async function KontoLoeschenPage() {
  await requireUser("/app/einstellungen/konto-loeschen");
  return (
    <EinstellungenUnterseite look={await lookAn()} titel="Konto löschen">
      <DeleteAccountForm />
    </EinstellungenUnterseite>
  );
}
