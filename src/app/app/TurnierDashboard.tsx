import Link from "next/link";
import type { ReactNode } from "react";
import { getT } from "@/server/locale";
import { TeamColorDot } from "@/components/TeamColor";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageShell } from "@/components/ui/PageShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";
import { listMyTeams } from "@/server/teams";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { turnierStatusSchluessel } from "./turnier-status";
import { positionText } from "@/lib/position-anzeige";

const TONE = { registration: "info", payment: "info", running: "ok", finished: "neutral", cancelled: "neutral" } as const;

/**
 * Turnier-Variante von /app (TURNIER_ONLY): nur "Meine Turniere" und "Meine Teams", keine Spiele, Herausforderungen und Spielarten.
 * Eine Hauptaktion im Seitenkopf: zu den Turnieren.
 */
export async function TurnierDashboard({ user, hinweis }: { user: { id: string; name: string; position: string | null; city: string | null }; hinweis?: ReactNode }) {
  const [turniere, teams, aus] = await Promise.all([myTournamentsAsPlayerOrOrganizer(user.id), listMyTeams(user.id), zahlungenAus()]);
  const firstName = user.name.split(" ")[0];
  const { t: tr, locale } = await getT();
  const offen = turniere.filter((t) => t.status !== "finished" && t.status !== "cancelled").length;
  return (
    <PageShell width="narrow">
      {hinweis}
      <PageHeader
        standLabel={tr("app.yourStatus")}
        title={tr("app.greeting", { name: firstName })}
        meta={[positionText(user.position, tr), user.city].filter(Boolean).join(" · ")}
        stand={
          <p className="font-semibold" data-testid="turnier-stand">
            {turniere.length === 0 ? tr("app.turnierStand.none") : offen > 0 ? tr(offen === 1 ? "app.turnierStand.one" : "app.turnierStand.many", { n: offen }) : tr("app.turnierStand.done")}
          </p>
        }
        action={{ label: tr("app.toTournaments"), href: "/turniere" }}
      />

      <section className="space-y-3" aria-label={tr("app.myTournaments")} data-testid="my-tournaments">
        <h2 className="text-lg font-semibold">{tr("app.myTournaments")}</h2>
        {turniere.length === 0 ? (
          <p className="card text-muted">{tr("app.turnierEmpty")}</p>
        ) : (
          <ul className="space-y-2">
            {turniere.map((t) => (
              <li key={t.id}>
                <Link href={`/turniere/${t.id}`} className="card flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 hover:border-accent" data-testid="my-tournament">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block text-sm text-muted">{t.startsOn}{t.organizer ? tr("app.organizerSuffix") : ""}</span>
                  </span>
                  <StatusBadge status={TONE[t.status]} label={tr(turnierStatusSchluessel(t.status, aus))} viewer="self" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{tr("app.myTeams")}</h2>
          <LinkButton href="/app/teams/neu" size="sm">{tr("home.createTeam")}</LinkButton>
        </div>
        {teams.length === 0 ? (
          <p className="card text-muted">{tr("app.noTeam")}</p>
        ) : (
          <ul className="space-y-2">
            {teams.map((t) => (
              <li key={t.id}>
                <Link href={`/teams/${t.slug}`} className="card flex min-h-11 items-center justify-between hover:border-accent">
                  <span>
                    <span className="font-semibold"><TeamColorDot color={t.color} slug={t.slug} className="mr-2" />{t.name}</span>
                    <span className="block text-sm text-muted">{t.city}</span>
                  </span>
                  <span className="text-sm text-muted">{t.role === "player" ? tr("app.role.player") : tr("app.role.captain")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav aria-label={tr("app.quick.label")} className="grid grid-cols-3 gap-2 text-sm">
        <Link href={`/spieler/${user.id}`} className="card flex min-h-11 items-center justify-center text-center hover:border-accent">{tr("app.quick.profile")}</Link>
        <Link href="/app/einstellungen" className="card flex min-h-11 items-center justify-center text-center hover:border-accent">{tr("app.quick.settings")}</Link>
        <Link href="/hilfe" className="card flex min-h-11 items-center justify-center text-center hover:border-accent">{tr("app.quick.help")}</Link>
      </nav>
    </PageShell>
  );
}
