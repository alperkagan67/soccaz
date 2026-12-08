import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tournaments } from "@/db/schema-league";
import { ActionForm } from "@/components/ActionForm";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { WriteOffDialog } from "./WriteOffDialog";
import { retryTournamentRefundAction, writeOffTournamentRefundAction } from "@/server/admin-finance-actions";
import { listFailedRefundsOfTournament, listHandledRefundsOfTournament } from "@/server/payments/refund";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { listZahlstandUnbekannt } from "@/server/payments/state-unknown-admin";
import { ZahlstandSpielHinweis } from "../../ZahlstandListe";

export const generateMetadata = adminMetadata("finance", "Admin: Turnier-Erstattungen");

/** Klartext zum Fehlercode von Stripe (nur technische Gründe, keine Personendaten). */
const BEARBEITET = {
  angefordert: "Neuversuch angefordert. Das Ergebnis folgt, sobald Stripe antwortet.",
  erstattet: "Neuversuch erfolgreich: auf die Karte erstattet.",
  wieder_gescheitert: "Der Neuversuch ist wieder gescheitert (die Erstattung steht oben in der Liste, falls sie noch offen ist).",
  abgeschlossen: "Abgeschlossen: kein Geld bewegt, der Grund ist gespeichert.",
} as const;

const GRUND: Record<string, string> = {
  refund_failed: "Stripe hat die Erstattung abgelehnt.",
  charge_disputed: "Zu dieser Zahlung läuft oder lief ein Zahlungsstreit.",
  expired_or_canceled_card: "Die Karte ist abgelaufen oder gekündigt.",
  lost_or_stolen_card: "Die Karte ist als verloren oder gestohlen gemeldet.",
  insufficient_funds: "Stripe hatte nicht genug Mittel für die Erstattung.",
  idempotency_mismatch: "Stripe hat den Versuch wegen eines Schlüsselkonflikts abgelehnt.",
};

// Gescheiterte Erstattungen eines Turniers (nur Admin 1, Berechtigung finance): neu versuchen oder mit Pflichtgrund abschließen. Nur IDs, Beträge und Codes, keine Personendaten.
export default async function TournamentRefundsPage({ params }: PageProps<"/admin/finanzen/turnier/[id]">) {
  const { id } = await params;
  await requirePermission("finance", `/admin/finanzen/turnier/${id}`);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [t] = await db.select({ name: tournaments.name }).from(tournaments).where(eq(tournaments.id, id));
  if (!t) notFound();
  const [failed, handled] = await Promise.all([listFailedRefundsOfTournament(id), listHandledRefundsOfTournament(id)]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-muted"><Link href="/admin/finanzen" className="inline-flex min-h-11 items-center underline">Finanzen</Link> / Turnier</p>
        <h1 className="text-2xl font-bold">{t.name}</h1>
      </header>

      <ZahlstandSpielHinweis eintrag={(await listZahlstandUnbekannt()).find((e) => e.id === id)} jetzt={new Date()} />
      {handled.length > 0 && (
        <section className="card space-y-1" role="status" aria-label="Zuletzt bearbeitet" data-testid="handled-refunds">
          <h2 className="text-lg font-semibold">Zuletzt bearbeitet</h2>
          <ul className="space-y-1 text-sm">
            {handled.map((h) => (
              <li key={h.id} data-testid={`handled-refund-${h.id}`}>Erstattung {h.id.slice(0, 8)} ({formatEuro(h.amountCents)}): {BEARBEITET[h.art]}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-2" data-testid="failed-refunds">
        <h2 className="text-lg font-semibold">Fehlgeschlagene Erstattungen</h2>
        <p className="text-sm text-muted">Neu versuchen sendet die Erstattung mit neuem Schlüssel noch einmal (nie doppelt). Das Ergebnis steht hier, sobald Stripe antwortet; bleibt der Fall offen, steht er weiter in der Liste. Bei einem Zahlungsstreit ist kein Neuversuch möglich.</p>
        {failed.length === 0 ? (
          <p className="card text-muted" data-testid="no-failed-refunds">Keine offene fehlgeschlagene Erstattung.</p>
        ) : (
          <ul className="space-y-2">
            {failed.map((r) => {
              const kennung = r.id.slice(0, 8);
              const streit = r.code === "charge_disputed";
              return (
                <li key={r.id} className="card space-y-2" data-testid={`failed-refund-${r.id}`}>
                  <p className="font-semibold">Erstattung {kennung}: {formatEuro(r.amountCents)} <span className="text-xs font-normal text-muted">für die Zahlung vom {r.paidAt.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit" })}, angelegt {formatDateTime(r.createdAt)} Uhr</span></p>
                  <p className="text-sm" data-testid="failed-refund-reason">{GRUND[r.code ?? ""] ?? `Unbekannter Grund (Code ${r.code ?? "ohne Angabe"}).`}</p>
                  {streit ? (
                    <p className="text-sm text-muted" data-testid="dispute-hint">Zahlungsstreit heißt: Die Zahlung wurde beim Kartenanbieter angefochten. Das wird im Stripe-Dashboard geklärt, nicht hier. Solange läuft, ist kein Neuversuch möglich; danach kannst du die Erstattung abschließen. Alle Fälle: <Link href="/admin/zahlungsstreit?alle=1" className="underline">Zahlungsstreit, alle anzeigen</Link>.</p>
                  ) : (
                    <ActionForm action={retryTournamentRefundAction.bind(null, id, r.id)} submit="Erstattung neu versuchen" className="flex items-end gap-2" successText="Neuversuch angefordert." />
                  )}
                  <WriteOffDialog kennung={kennung} writeOffAction={writeOffTournamentRefundAction.bind(null, id, r.id)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
