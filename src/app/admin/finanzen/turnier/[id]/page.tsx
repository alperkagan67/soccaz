import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tournaments } from "@/db/schema-league";
import { ActionForm } from "@/components/ActionForm";
import { formatEuro } from "@/lib/money";
import { retryTournamentRefundAction, writeOffTournamentRefundAction } from "@/server/admin-finance-actions";
import { listFailedRefundsOfTournament } from "@/server/payments/refund";
import { requirePermission } from "@/server/session";

export const metadata: Metadata = { title: "Admin: Turnier-Erstattungen" };

// Gescheiterte Erstattungen eines Turniers (nur Admin 1, Berechtigung finance): neu versuchen oder mit Pflichtgrund abschließen. Nur IDs, Beträge und Codes, keine Personendaten.
export default async function TournamentRefundsPage({ params }: PageProps<"/admin/finanzen/turnier/[id]">) {
  const { id } = await params;
  await requirePermission("finance", `/admin/finanzen/turnier/${id}`);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [t] = await db.select({ name: tournaments.name }).from(tournaments).where(eq(tournaments.id, id));
  if (!t) notFound();
  const failed = await listFailedRefundsOfTournament(id);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-muted"><Link href="/admin/finanzen" className="underline">Finanzen</Link> / Turnier</p>
        <h1 className="text-2xl font-bold">{t.name}</h1>
      </header>
      <section className="space-y-2" data-testid="failed-refunds">
        <h2 className="text-lg font-semibold">Fehlgeschlagene Erstattungen</h2>
        <p className="text-sm text-muted">Neu versuchen sendet die Erstattung mit neuem Schlüssel noch einmal (nie doppelt, bei einem Zahlungsstreit nicht möglich). Abschließen ist nur eine Buchungsmarkierung mit Pflichtgrund: Es wird kein Geld bewegt und nichts an Stripe gesendet; der Alarm entfällt.</p>
        {failed.length === 0 ? (
          <p className="card text-muted" data-testid="no-failed-refunds">Keine offene fehlgeschlagene Erstattung.</p>
        ) : (
          <ul className="space-y-2">
            {failed.map((r) => (
              <li key={r.id} className="card space-y-2" data-testid={`failed-refund-${r.id}`}>
                <p className="font-semibold">{formatEuro(r.amountCents)} <span className="text-xs text-muted">Code {r.code ?? "unbekannt"}</span></p>
                <ActionForm action={retryTournamentRefundAction.bind(null, id, r.id)} submit="Erstattung neu versuchen" className="flex items-end gap-2" successText="Erstattung neu angefordert." />
                <ActionForm action={writeOffTournamentRefundAction.bind(null, id, r.id)} submit="Abschließen" className="grid grid-cols-[1fr_auto] items-end gap-2" successText="Abgeschlossen.">
                  <div>
                    <label className="label" htmlFor={`wo-${r.id}`}>Grund zum Abschließen</label>
                    <p className="text-xs text-muted">Keine Namen und keine Gesundheitsdaten eintragen.</p>
                    <input id={`wo-${r.id}`} name="reason" className="field" required minLength={3} maxLength={200} />
                  </div>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
