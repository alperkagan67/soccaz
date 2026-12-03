import type { Metadata } from "next";
import { cardPaymentsEnabled } from "@/server/settings";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { EinstellungenUebersicht } from "./EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen" };

// Übersicht (T7): die Bereiche liegen auf eigenen Seiten. Die Zahlungskarte nur, wenn das Kartenmodell eingeschaltet ist.
export default async function SettingsPage() {
  await requireUser("/app/einstellungen");
  const cardOn = await cardPaymentsEnabled();
  const eintraege = [
    { href: "/app/einstellungen/profil", titel: "Profil", text: "Name, Stadt, Position, Profilbild und Sichtbarkeit." },
    ...(cardOn ? [{ href: "/app/einstellungen/zahlung", titel: "Zahlungskarte", text: "Gespeicherte Karte und offene Freigaben." }] : []),
    { href: "/app/einstellungen/benachrichtigungen", titel: "Benachrichtigungen", text: "Worüber du per Push und E-Mail informiert wirst." },
    { href: "/app/einstellungen/daten", titel: "Meine Daten", text: "Alle deine Daten herunterladen." },
    { href: "/app/einstellungen/konto-loeschen", titel: "Konto löschen", text: "Dein Konto und deine persönlichen Daten entfernen." },
  ];
  return <EinstellungenUebersicht look={await lookAn()} eintraege={eintraege} />;
}
