import { Pager } from "@/components/Pager";
import { formatDateTime } from "@/lib/time";
import { ASSIGNABLE_ROLES, ROLE_LABEL, isOwner } from "@/lib/roles";
import Link from "next/link";
import { listUsers } from "@/server/admin";
import { disputeMarks } from "@/server/payments/dispute-admin";
import { adminMetadata } from "@/server/admin-titel";
import { requirePermission } from "@/server/session";
import { ActionButton } from "@/components/ActionButton";
import { setOrganizerAction } from "@/server/tournament-actions";
import { lookAn } from "@/server/look-schalter";
import { NutzerZeileLook } from "../AdminListenLook";
import { UserActions } from "./UserActions";

export const generateMetadata = adminMetadata("admin", "Admin: Nutzer");

export default async function AdminUsers({ searchParams }: PageProps<"/admin/nutzer">) {
  const me = await requirePermission("admin", "/admin/nutzer");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = one(sp.q);
  const role = one(sp.role);
  const banned = one(sp.banned) === "1";
  const page = Number(one(sp.page)) || 1;
  const { rows, hasMore } = await listUsers({ q, role, banned, page });
  const marks = await disputeMarks(rows.map((u) => u.id)); // Zahlungsstreit: nur Markierung, keine automatische Sperre
  const imLook = await lookAn(); // L9 Teil 2: Zeilen im Look (Schalter look_start_enabled, Standard AUS); bei AUS bleibt die Seite Zeichen für Zeichen die bisherige

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Nutzer</h1>
      <form className="card grid grid-cols-2 gap-3" method="get">
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="q">Name oder E-Mail</label>
          <input id="q" name="q" defaultValue={q ?? ""} className="field" />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="role">Rolle</label>
          <select id="role" name="role" defaultValue={role ?? ""} className="field">
            <option value="">Alle</option>
            {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <label className="col-span-2 flex items-center gap-3 text-sm">
          <input type="checkbox" name="banned" value="1" defaultChecked={banned} className="size-5 accent-accent" /> Nur gesperrte
        </label>
        <button className="btn btn-primary col-span-2">Filtern</button>
      </form>

      <p className="text-xs text-muted" data-testid="organizer-revoke-note">Entzug des Veranstalter-Rechts stoppt keine laufenden Turniere; zum Stoppen: Turnier absagen (Admin).</p>

      {rows.length === 0 ? (
        <p className="card text-muted">Keine Nutzer gefunden.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((u) => imLook ? (
            <NutzerZeileLook
              key={u.id}
              testId={`user-${u.email}`}
              name={u.name}
              meta={`${u.email} · ${u.city ?? "–"} · seit ${formatDateTime(u.createdAt)}`}
              profi={Boolean(u.isVerifiedPro)}
              gesperrt={Boolean(u.bannedAt)}
              streit={marks.get(u.id)}
              aktionen={
                <>
                  <UserActions userId={u.id} role={u.role} banned={Boolean(u.bannedAt)} pro={u.isVerifiedPro} isSelf={u.id === me.id} canSetRole={isOwner(me) && !u.isOwner} />
                  <ActionButton action={setOrganizerAction.bind(null, u.id, !u.isOrganizer)} label={u.isOrganizer ? "Veranstalter-Recht entziehen" : "Als Turnier-Veranstalter freischalten"} />
                </>
              }
            />
          ) : (
            <li key={u.id} className="card space-y-2" data-testid={`user-${u.email}`}>
              <div>
                <p className="font-semibold">
                  {u.name}
                  {u.isVerifiedPro && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent-fg">Profi</span>}
                  {u.bannedAt && <span className="ml-2 rounded bg-ink px-1.5 py-0.5 text-xs text-bg">Gesperrt</span>}
                  {marks.get(u.id)?.open ? (
                    <Link href="/admin/zahlungsstreit" className="ml-2 rounded border border-ink px-1.5 py-0.5 text-xs" data-testid="dispute-mark-open">Zahlungsstreit offen ({marks.get(u.id)!.open})</Link>
                  ) : null}
                  {marks.get(u.id)?.lost ? (
                    <Link href="/admin/zahlungsstreit?alle=1" className="ml-2 rounded border border-line px-1.5 py-0.5 text-xs text-muted" data-testid="dispute-mark-lost">Zahlungsstreit verloren ({marks.get(u.id)!.lost})</Link>
                  ) : null}
                </p>
                <p className="text-sm text-muted">{u.email} · {u.city ?? "–"} · seit {formatDateTime(u.createdAt)}</p>
              </div>
              <UserActions userId={u.id} role={u.role} banned={Boolean(u.bannedAt)} pro={u.isVerifiedPro} isSelf={u.id === me.id} canSetRole={isOwner(me) && !u.isOwner} />
              <ActionButton action={setOrganizerAction.bind(null, u.id, !u.isOrganizer)} label={u.isOrganizer ? "Veranstalter-Recht entziehen" : "Als Turnier-Veranstalter freischalten"} />
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/nutzer" params={{ q, role, banned: banned ? "1" : undefined }} page={page} hasMore={hasMore} />
    </div>
  );
}
