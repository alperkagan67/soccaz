import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { kontoFolgen, type KontoFolgen } from "@/server/konto-folgen";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { DeleteAccountForm } from "../ProfileForm";
import { EinstellungenUnterseite } from "../EinstellungenLook";
import { KontoFolgenListe } from "./KontoFolgenListe";

export const metadata: Metadata = { title: "Einstellungen: Konto löschen" };

export default async function KontoLoeschenPage() {
  const user = await requireUser("/app/einstellungen/konto-loeschen");
  // Die Vorschau darf das Löschen nie verhindern: scheitert sie, steht das Formular trotzdem da (die Löschung prüft selbst). Protokoll ohne Personenbezug.
  let folgen: KontoFolgen | null = null;
  try {
    folgen = await kontoFolgen(user.id);
  } catch (error) {
    unstable_rethrow(error); // Steuersignale von Next nicht schlucken
    console.error("konto-folgen: Vorschau nicht verfügbar", error instanceof Error ? error.name : "unbekannt");
  }
  return (
    <EinstellungenUnterseite look={await lookAn()} titel="Konto löschen">
      <KontoFolgenListe folgen={folgen} />
      <DeleteAccountForm />
    </EinstellungenUnterseite>
  );
}
