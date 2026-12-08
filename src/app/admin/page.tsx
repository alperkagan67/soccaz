import Link from "next/link";
import { formatDateTime } from "@/lib/time";
import { canUser } from "@/lib/roles";
import { getOverview, listDisputed, listStaleMatches } from "@/server/admin";
import { listTournamentsWithFailedRefunds } from "@/server/payments/refund";
import { lookAn } from "@/server/look-schalter";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { AdminUebersichtLook } from "./AdminUebersichtLook";

export const generateMetadata = adminMetadata("dashboard", "Admin");

export default async function AdminHome() {
  const user = await requirePermission("dashboard");
  // gescheiterte Turnier-Erstattungen sind Sache von Admin 1 (Berechtigung finance): Admin 2 sieht sie hier nicht
  const refundTournaments = canUser(user, "finance") ? await listTournamentsWithFailedRefunds() : [];
  const [o, disputed, stale] = await Promise.all([getOverview(), listDisputed(), listStaleMatches()]);
  const stats = [
    ["Nutzer", o.users],
    ["Teams", o.teams],
    ["Offene Spielgesuche", o.openRequests],
    ["Kommende Spiele", o.upcoming],
    ["Laufende Spiele", o.live],
    ["Unzugestellte Meldungen", o.undelivered],
  ] as const;
  const openTasks = disputed.length + stale.length + refundTournaments.length;

  // Neuer Look (L9, Schalter look_start_enabled, Standard AUS): dieselben Daten und Texte, nur anders dargestellt; bei AUS bleibt die Seite Zeichen für Zeichen die bisherige.
  if (await lookAn()) return <AdminUebersichtLook aufgaben={{ disputed, refunds: refundTournaments, stale }} stats={stats} />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Admin</h1>

      <section className="space-y-2" aria-label="Aufgaben">
        <h2 className="text-lg font-semibold">Aufgaben {openTasks > 0 && <span className="ml-1 rounded-full bg-accent px-2 py-0.5 text-xs text-accent-ink">{openTasks}</span>}</h2>
        {openTasks === 0 ? (
          <p className="card text-muted">Nichts zu tun.</p>
        ) : (
          <ul className="space-y-2">
            {disputed.map((d) => (
              <li key={d.matchId}>
                <Link href={`/spiele/${d.matchId}`} className="card block border-ink hover:border-accent">
                  <span className="font-semibold">Streitfall: {d.homeName} gegen {d.awayName}</span>
                  <span className="block text-sm text-muted">
                    {formatDateTime(d.startsAt)} Uhr · gemeldet {d.homeScore ?? "–"}:{d.awayScore ?? "–"}
                    {d.reason ? ` · „${d.reason}“` : ""}
                  </span>
                </Link>
              </li>
            ))}
            {refundTournaments.map((t) => (
              <li key={t.id} data-testid="aufgabe-turnier-erstattung">
                <Link href={`/admin/finanzen/turnier/${t.id}`} className="card block border-ink hover:border-accent">
                  <span className="font-semibold">Erstattung gescheitert: {t.name}</span>
                  <span className="block text-sm text-muted">{t.n === 1 ? "1 Erstattung" : `${t.n} Erstattungen`} an Spieler nicht durchgegangen: neu versuchen oder mit Grund abschließen.</span>
                </Link>
              </li>
            ))}
            {stale.map((s) => (
              <li key={s.matchId}>
                <Link href={`/spiele/${s.matchId}`} className="card block hover:border-accent">
                  <span className="font-semibold">Ohne Ergebnis: {s.homeName} gegen {s.awayName}</span>
                  <span className="block text-sm text-muted">Anstoß {formatDateTime(s.startsAt)} Uhr, seit über 6 Stunden kein Ergebnis gemeldet.</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Zahlen">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {stats.map(([label, value]) => (
            <div key={label} className="card">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="font-heading text-2xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
