import Link from "next/link";
import { Pager } from "@/components/Pager";
import { formatDateTime } from "@/lib/time";
import { listAllMatches } from "@/server/admin";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { canUser } from "@/lib/roles";
import { formatEuro } from "@/lib/money";

export const generateMetadata = adminMetadata("admin", "Admin: Spiele");

const STATUS: Record<string, string> = { lobby: "Lobby", confirmed: "Bestätigt", played: "Gespielt", disputed: "Strittig", cancelled: "Abgesagt" };

export default async function AdminMatches({ searchParams }: PageProps<"/admin/spiele">) {
  const user = await requirePermission("admin", "/admin/spiele");
  const finanzen = canUser(user, "finance"); // Admin 1: Link zu Finanzen und Absage mit Erstattung
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const status = one(sp.status);
  const q = one(sp.q);
  const page = Number(one(sp.page)) || 1;
  const { rows, hasMore } = await listAllMatches({ status, q, page, mitZahlungen: finanzen });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Spiele</h1>
      <form className="card grid grid-cols-2 gap-3" method="get">
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="q">Team</label>
          <input id="q" name="q" defaultValue={q ?? ""} className="field" placeholder="Teamname" />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="field">
            <option value="">Alle</option>
            {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <button className="btn btn-primary col-span-2">Filtern</button>
      </form>

      {rows.length === 0 ? (
        <p className="card text-muted">Keine Spiele gefunden.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((m) => (
            <li key={m.id} className="card flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{m.homeName} <span className="text-muted">gegen</span> {m.awayName}</span>
                <span className="block text-sm text-muted">
                  {formatDateTime(m.startsAt)} Uhr · {STATUS[m.status]} · {m.visibility === "public" ? "öffentlich" : "privat"}
                  {m.venueText ? ` · ${m.venueText}` : ""}
                </span>
                {finanzen && m.payers !== null && <span className="block text-sm" data-testid="zahlungsstatus">{m.payers > 0 ? (m.status === "cancelled" ? `Abgesagt, ${formatEuro(m.refundedCents ?? 0)} von ${formatEuro(m.paidCents ?? 0)} zurückgezahlt` : `Bezahlt: ${m.payers} ${m.payers === 1 ? "Platz" : "Plätze"}, zusammen ${formatEuro(m.paidCents ?? 0)}`) : "Noch nichts abgebucht"}</span>}
              </span>
              <span className="flex gap-2 text-sm">
                <Link href={`/lobby/${m.id}`} className="btn btn-ghost">Lobby</Link>
                <Link href={`/spiele/${m.id}`} className="btn btn-ghost">Spiel</Link>
                {finanzen && m.status !== "played" && <Link href={`/admin/finanzen/spiel/${m.id}`} className="btn btn-ghost" data-testid="finanzen-link">{m.status === "cancelled" ? "Finanzen und Erstattungen" : "Finanzen und Absage mit Erstattung"}</Link>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/spiele" params={{ q, status }} page={page} hasMore={hasMore} />
    </div>
  );
}
