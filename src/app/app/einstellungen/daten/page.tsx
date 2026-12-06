import type { Metadata } from "next";
import { requireUser } from "@/server/session";
import { lookAn } from "@/server/look-schalter";
import { EinstellungenUnterseite } from "../EinstellungenLook";

export const metadata: Metadata = { title: "Einstellungen: Meine Daten" };

export default async function DatenEinstellungenPage() {
  await requireUser("/app/einstellungen/daten");
  return (
    <EinstellungenUnterseite look={await lookAn()} titel="Meine Daten">
      <a href="/api/mein-konto/export" className="btn btn-ghost w-full" download>
        Alle meine Daten herunterladen (JSON)
      </a>
    </EinstellungenUnterseite>
  );
}
