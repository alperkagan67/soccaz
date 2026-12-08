import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { matches } from "@/db/schema";
import { ActionForm } from "@/components/ActionForm";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { matchEntries, matchHeader, matchMoneyOf, playerFinance } from "@/server/finance";
import { cancelWithRefundAction, manualRefundAction, recordExpenseAction, retryRefundAction, writeOffRefundAction } from "@/server/admin-finance-actions";
import { CancelWithRefund } from "./CancelWithRefund";
import { getCancelState, listFailedRefundsOfMatch } from "@/server/payments/refund";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { listZahlstandUnbekannt } from "@/server/payments/state-unknown-admin";
import { ZahlstandSpielHinweis } from "../../ZahlstandListe";

export const generateMetadata = adminMetadata("finance", "Admin: Spiel-Finanzen");

const KIND: Record<string, string> = { topup: "Aufladung", fee: "Gebühr", promo_credit: "Bonus", match_share: "Startgebühr", refund: "Erstattung", venue_cost: "Hallenkosten", adjustment: "Korrektur", chargeback: "Rückbuchung" };

const STATUS: Record<string, string> = { lobby: "Lobby offen", confirmed: "Bestätigt", played: "Gespielt", disputed: "Im Streit", cancelled: "Abgesagt" };
/** Konten des Hauptbuchs in Klartext (nur Anzeige; der Buchungstext bleibt unverändert). */
const KONTO: Record<string, string> = { wallet: "Guthaben", clearing: "Zahlungsdurchlauf", bank: "Bank", revenue: "Einnahmen", venue_cost: "Hallenkosten", fees: "Gebühren", promo: "Bonus", chargeback: "Rückbuchung", tournament: "Turnier", venue_payable: "Schuld an die Halle", commission: "Provision" };

export default async function MatchFinancePage({ params }: PageProps<"/admin/finanzen/spiel/[id]">) {
  const { id } = await params;
  await requirePermission("finance", `/admin/finanzen/spiel/${id}`);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound(); // keine gültige ID: 404 statt Datenbankfehler
  const header = await matchHeader(id);
  if (!header) notFound();
  const [players, entries, money, failedRefunds] = await Promise.all([playerFinance(id), matchEntries(id), matchMoneyOf([id]), listFailedRefundsOfMatch(id)]);
  const cancelState = await getCancelState(id);
  const zahlstand = (await listZahlstandUnbekannt()).find((e) => e.id === id);
  const offen = header.status === "lobby" || header.status === "confirmed";
  const abgesagt = header.status === "cancelled";
  // Grund der Absage (Klartext steht allein am Spiel, nie im Protokoll); direkt gelesen, matchHeader bleibt unverändert
  const [absage] = abgesagt ? await db.select({ reason: matches.cancelReason, at: matches.cancelRequestedAt }).from(matches).where(eq(matches.id, id)) : [];
  const erstattungen = players.filter((p) => p.refundedCents > 0);
  const erstattetSumme = erstattungen.reduce((s, p) => s + p.refundedCents, 0);
  const { revenueCents: revenue, costCents: cost } = money.get(id)!; // dieselbe Rechenstelle wie die Spieleliste (Kartenmodell: Einnahmen aus den Hauptbuch-Konten, nicht aus den Spieler-Beträgen)

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-muted"><Link href="/admin/finanzen" className="inline-flex min-h-11 items-center underline">Finanzen</Link> / Spiel</p>
        <h1 className="text-2xl font-bold">{header.home} gegen {header.away}</h1>
        <p className="text-muted">
          {formatDateTime(header.startsAt)} Uhr · Status {STATUS[header.status] ?? header.status}
          {header.priceCents !== null && ` · Hallenpreis ${formatEuro(header.priceCents)}`}
          {header.costCents !== null && !abgesagt && ` · Hallenkosten nach Regel ${formatEuro(header.costCents)} (Sollwert, noch nicht gebucht)`}
          {header.finalShareCents ? ` · Anteil ${formatEuro(header.finalShareCents)}` : " · nicht abgerechnet"}
        </p>
      </header>

      <ZahlstandSpielHinweis eintrag={zahlstand} jetzt={new Date()} absagbar={offen} />

      {abgesagt && (
        <p className="card text-sm" role="status" data-testid="absage-ergebnis">
          <span className="block" data-testid="absage-grund">Grund der Absage: {absage?.reason ? `„${absage.reason}“` : "nicht angegeben"}{absage?.at ? ` (angefordert ${formatDateTime(absage.at)} Uhr)` : ""}</span>
          {erstattungen.length > 0 ? `Spiel abgesagt, ${erstattungen.length} ${erstattungen.length === 1 ? "Erstattung" : "Erstattungen"} veranlasst (${formatEuro(erstattetSumme)}): auf die Karte zurückgezahlt.` : "Spiel abgesagt. Es gab nichts zu erstatten."}
        </p>
      )}

      <dl className="grid grid-cols-3 gap-3 text-center">
        <div className="card"><dt className="text-xs text-muted">Einnahmen</dt><dd className="font-bold">{formatEuro(revenue)}</dd></div>
        <div className="card"><dt className="text-xs text-muted">Hallenkosten</dt><dd className="font-bold">{formatEuro(cost)}</dd></div>
        <div className="card"><dt className="text-xs text-muted">Marge</dt><dd className={`font-bold ${revenue - cost < 0 ? "text-ink" : "text-accent-fg"}`}>{formatEuro(revenue - cost)}</dd></div>
      </dl>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Spieler</h2>
        {players.length === 0 ? (
          <p className="card text-muted">Niemand hat bezahlt.</p>
        ) : (
          <ul className="space-y-2">
            {players.map((p) => (
              <li key={p.userId} className="card space-y-2" data-testid={`player-${p.email}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold">{p.name} <span className="text-xs text-muted">{p.email}</span></span>
                  <span className="text-sm">
                    bezahlt {formatEuro(p.paidCents)} · zurück {formatEuro(p.refundedCents)} · <strong>netto {formatEuro(p.netCents)}</strong>
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {abgesagt ? (p.refundedCents > 0 ? `Spiel abgesagt, ${formatEuro(p.refundedCents)} zurückgezahlt` : "Spiel abgesagt") : p.inLobby ? (p.hasPaidNow ? "In der Lobby, Anteil bezahlt" : "In der Lobby, offen") : "Nicht mehr in der Lobby"}
                  {p.pendingRefundCents > 0 && ` · Erstattung ${formatEuro(p.pendingRefundCents)} offen (früheres Guthaben, von Hand klären)`}
                </p>
                {(p.walletNetCents > 0 || p.cardRefundableCents > 0) && (
                  <>
                  <p className="text-xs text-muted">Nur für einen einzelnen Spieler im Ausnahmefall. Das ganze Spiel absagen und alle erstatten: weiter unten „Spiel absagen und erstatten“.</p>
                  <ActionForm action={manualRefundAction.bind(null, id, p.userId)} submit="Ausnahme-Erstattung buchen" className="grid grid-cols-[1fr_2fr_auto] items-end gap-2" successText="Erstattung angefordert." keepOnSuccess>
                    <div>
                      <label className="label" htmlFor={`amt-${p.userId}`}>Betrag</label>
                      <input id={`amt-${p.userId}`} name="amount" className="field" defaultValue={((p.cardRefundableCents > 0 ? p.cardRefundableCents : p.walletNetCents) / 100).toFixed(2).replace(".", ",")} />
                    </div>
                    <div>
                      <label className="label" htmlFor={`why-${p.userId}`}>Grund</label>
                      <input id={`why-${p.userId}`} name="reason" className="field" required minLength={3} />
                    </div>
                  </ActionForm>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {offen && (
        <section className="card space-y-2" data-testid="cancel-with-refund">
          <h2 className="text-lg font-semibold">Spiel absagen und erstatten</h2>
          {cancelState.requested ? (
            <p className="text-sm" role="status" data-testid="cancel-requested">Die Absage ist angefordert, die Erstattungen laufen. Das Spiel gilt als abgesagt, sobald alle Erstattungen durch sind.</p>
          ) : (
            <>
              <p className="text-sm text-muted">Nur Admin 1. Alle Abbuchungen dieses Spiels gehen auf die Karten zurück, die Stripe-Gebühr bleibt bei Socaz. Ein Captain kann nach der ersten Abbuchung nicht mehr absagen.</p>
              <CancelWithRefund amounts={players.map((p) => p.cardRefundableCents).filter((c) => c > 0)} cancelAction={cancelWithRefundAction.bind(null, id)} />
            </>
          )}
        </section>
      )}

      {failedRefunds.length > 0 && (
        <section className="space-y-2" data-testid="failed-refunds">
          <h2 className="text-lg font-semibold">Fehlgeschlagene Erstattungen</h2>
          <p className="text-sm text-muted">Solange eine Erstattung offen ist, kann das Spiel nicht abgesagt werden. Neu versuchen sendet dieselbe Erstattung noch einmal (nie doppelt). Abschreiben ist nur eine Buchungsmarkierung: es wird kein Geld bewegt und nichts an Stripe gesendet; Grund und Protokoll sind Pflicht.</p>
          <ul className="space-y-2">
            {failedRefunds.map((r) => (
              <li key={r.id} className="card space-y-2" data-testid={`failed-refund-${r.id}`}>
                <p className="font-semibold">{formatEuro(r.amountCents)} <span className="text-xs text-muted">Code {r.code ?? "unbekannt"}</span></p>
                <ActionForm action={retryRefundAction.bind(null, id, r.id)} submit="Erstattung neu versuchen" className="flex items-end gap-2" successText="Erstattung neu angefordert." />
                <ActionForm action={writeOffRefundAction.bind(null, id, r.id)} submit="Abschreiben" className="grid grid-cols-[1fr_auto] items-end gap-2" successText="Abgeschrieben.">
                  <div>
                    <label className="label" htmlFor={`wo-${r.id}`}>Grund zum Abschreiben</label>
                    <input id={`wo-${r.id}`} name="reason" className="field" required minLength={3} maxLength={200} />
                  </div>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Ausgabe zu diesem Spiel</h2>
        <ActionForm action={recordExpenseAction} submit="Ausgabe buchen">
          <input type="hidden" name="matchId" value={id} />
          <input type="hidden" name="kind" value="venue" />
          <div>
            <label className="label" htmlFor="amount">Betrag in Euro</label>
            <input id="amount" name="amount" className="field" required placeholder="80,00" />
          </div>
          <div>
            <label className="label" htmlFor="note">Notiz</label>
            <input id="note" name="note" className="field" placeholder="Hallenmiete Soccerhalle Buer" />
          </div>
          <div>
            <label className="label" htmlFor="receiptUrl">Beleg (Link, optional)</label>
            <input id="receiptUrl" name="receiptUrl" className="field" placeholder="https://" />
          </div>
        </ActionForm>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Buchungen</h2>
        <ul className="space-y-1 text-sm">
          {entries.map((e) => (
            <li key={e.id} className="card flex flex-wrap items-start justify-between gap-x-3 gap-y-1 !p-2">
              <span className="min-w-0 flex-1 break-words">{KIND[e.kind] ?? e.kind}{e.userName ? ` · ${e.userName}` : ""} <span className="text-xs text-muted">({KONTO[e.debit] ?? e.debit} an {KONTO[e.credit] ?? e.credit}{e.reason ? `, ${e.reason}` : ""})</span></span>
              <span className="shrink-0 tabular-nums">{formatEuro(e.amountCents)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
