import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { isPlatformAdmin } from "@/lib/roles";
import { defaultCommissionPercent } from "@/server/commission";
import { requireUser } from "@/server/session";
import { requestVenueAction, resubmitVenueAction } from "@/server/venue-request-actions";
import { rejectedVenueForm } from "@/server/venue-resubmit-data";
import { HalleOnboarding } from "./HalleOnboarding";
import { lookAn } from "@/server/look-schalter";
import { HalleKopf } from "@/app/halle/HalleLook";

export const metadata: Metadata = { title: "Halle anmelden", robots: { index: false } };

/**
 * Hallen-Onboarding (Vertrag 013 v3, M2d, AC-25): Schritt für Schritt eine Halle anmelden. Eine neue Seite für einen neuen Ablauf; die Schritte laufen auf DIESER URL (AC-5).
 * Der Server prüft alles (Aktion `requestVenueAction`: Sitzung, gemeinsame Prüfung aus `venue-onboarding.ts`, Rate-Limit, Obergrenze offener Anfragen); die Seite steuert nur die Anzeige.
 * `?erneut=<Halle>`: erneute Anfrage nach einer Ablehnung (nur für die eigene abgelehnte Halle, sonst die normale Anfrage).
 */
export default async function HallRequestPage({ searchParams }: PageProps<"/halle/anfragen">) {
  await connection();
  const user = await requireUser("/halle/anfragen");
  const sp = await searchParams;
  const again = typeof sp.erneut === "string" ? sp.erneut : null;
  const rejected = again ? await rejectedVenueForm(user.id, again) : null; // nur die eigene abgelehnte Halle, sonst die normale Anfrage
  const commission = await defaultCommissionPercent();

  const imLook = await lookAn(); // Neuer Look (Paket L6b, Schalter look_start_enabled, Standard AUS): nur der Kopf ändert sich, Inhalte und Formulare sind dieselben Elemente
  const titel = rejected ? `Halle erneut anmelden: ${rejected.name}` : "Halle anmelden";
  return (
    <section className="mx-auto mt-4 max-w-2xl space-y-4" {...(imLook ? { "data-halle": "" } : {})}>
      {imLook ? <HalleKopf titel={titel} /> : <h1 className="text-2xl font-bold">{titel}</h1>}
      <p className="text-sm text-muted">
        Du betreibst eine Halle und möchtest Spiele und Turniere über Socaz anbieten? In sechs kurzen Schritten sendest du uns die Angaben. Wir prüfen sie und schalten die Halle frei; bis dahin ist sie nicht sichtbar und nicht buchbar.
      </p>
      {isPlatformAdmin(user) ? (
        <p className="card text-sm" data-testid="onboarding-admin-hint">
          Mit einem Admin-Konto kannst du keine Halle anmelden. Melde dich mit einem normalen Konto an oder lege die Halle unter <Link href="/admin/hallen" className="underline">Hallen</Link> an.
        </p>
      ) : (
        <HalleOnboarding
          commissionPercent={commission}
          abschlussAction={rejected ? resubmitVenueAction.bind(null, rejected.id) : requestVenueAction}
          anfangswerte={rejected?.values}
          resubmitVenueId={rejected?.id}
        />
      )}
    </section>
  );
}
