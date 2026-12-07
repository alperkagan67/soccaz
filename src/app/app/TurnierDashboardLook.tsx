import Link from "next/link";
import { getT } from "@/server/locale";
import { Suspense } from "react";
import { LookFuss } from "@/components/look/LookFuss";
import { LookKachel, LookKopf, LookStatus, LookZeile, type LookStatusTon } from "@/components/look/LookBausteine";
import { TeamColorDot } from "@/components/TeamColor";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";
import { listMyTeams } from "@/server/teams";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { turnierStatusSchluessel } from "./turnier-status";
import { EinladungslinkFeld } from "./EinladungslinkFeld";
import { positionText } from "@/lib/position-anzeige";

const TON: Record<"registration" | "payment" | "running" | "finished" | "cancelled", LookStatusTon> = { registration: "info", payment: "info", running: "ok", finished: "neutral", cancelled: "neutral" };

/** „2026-12-11“ als „Fr., 11.12.“ (deutsch, nie die Rohform). */
const tagKurz = (iso: string, locale: "de" | "en"): string => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/**
 * Turnier-Variante von /app (TURNIER_ONLY) im neuen Look: nur „Meine Turniere“ und „Meine Teams“, keine Spiele, Herausforderungen und Spielarten.
 * Eine Hauptaktion in der Stand-Karte: zu den Turnieren. Wer noch in keinem Team ist, hat zwei gleichwertige Wege: Team gründen oder Einladungslink einfügen.
 */
export async function TurnierDashboardLook({ user }: { user: { id: string; name: string; position: string | null; city: string | null } }) {
  const [turniere, teams, aus] = await Promise.all([myTournamentsAsPlayerOrOrganizer(user.id), listMyTeams(user.id), zahlungenAus()]);
  const firstName = user.name.split(" ")[0];
  const { t: tr, locale } = await getT();
  const offen = turniere.filter((t) => t.status !== "finished" && t.status !== "cancelled").length;
  return (
    <div className="space-y-6">
      <LookKopf
        standLabel={tr("app.yourStatus")}
        titel={tr("app.greeting", { name: firstName })}
        meta={[positionText(user.position, tr), user.city].filter(Boolean).join(" · ")}
        aktion={{ label: tr("app.toTournaments"), href: "/turniere" }}
        stand={
          <p className="lk-stand-zeile" data-testid="turnier-stand">
            {turniere.length === 0 ? tr("app.turnierStand.none") : offen > 0 ? tr(offen === 1 ? "app.turnierStand.one" : "app.turnierStand.many", { n: offen }) : tr("app.turnierStand.done")}
          </p>
        }
      />

      <section className="space-y-3" aria-label={tr("app.myTournaments")} data-testid="my-tournaments">
        <h2 className="lk-abschnitt">{tr("app.myTournaments")}</h2>
        {turniere.length === 0 ? (
          <p className="lk-karte lk-text">{tr("app.turnierEmpty")}</p>
        ) : (
          <ul className="lk-liste space-y-2">
            {turniere.map((t) => (
              <li key={t.id}>
                <LookZeile href={`/turniere/${t.id}`} testId="my-tournament" titel={t.name} meta={`${tagKurz(t.startsOn, locale)}${t.organizer ? tr("app.organizerSuffix") : ""}`} status={<LookStatus ton={TON[t.status]} label={tr(turnierStatusSchluessel(t.status, aus))} />} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="lk-abschnitt-zeile">
          <h2 className="lk-abschnitt">{tr("app.myTeams")}</h2>
          {teams.length > 0 && <Link href="/app/teams/neu" className="lk-btn lk-btn-leise lk-btn-klein">{tr("home.createTeam")}</Link>}
        </div>
        {teams.length === 0 ? (
          <div className="lk-raster lk-raster-2" data-testid="first-steps">
            <div className="lk-karte lk-wegkarte" data-testid="weg-team-gruenden">
              <h3 className="lk-titel">{tr("home.createTeam")}</h3>
              <p className="lk-text">{tr("app.look.createText1")}</p>
              <p className="lk-text">{tr("app.look.createTextTurnier")}</p>
              <div className="lk-reihe lk-wegkarte-unten">
                <Link href="/app/teams/neu" className="lk-btn lk-btn-leise">{tr("home.createTeam")}</Link>
              </div>
            </div>
            <div className="lk-karte lk-wegkarte" data-testid="weg-einladungslink">
              <h3 className="lk-titel">{tr("app.inviteHave")}</h3>
              <EinladungslinkFeld texte={{ label: tr("app.invite.label"), hint: tr("app.invite.hint"), error: tr("app.invite.error"), go: tr("app.invite.go") }} appUrl={process.env.APP_URL ?? null} className="lk-wegkarte-form" labelClassName="lk-text lk-block" feldClassName="lk-eingabe" knopfClassName="lk-btn lk-btn-leise" hinweisClassName="lk-text" fehlerClassName="lk-fehler" />
            </div>
          </div>
        ) : (
          <ul className="lk-liste space-y-2">
            {teams.map((t) => (
              <li key={t.id}>
                <LookZeile
                  href={`/teams/${t.slug}`}
                  titel={<><TeamColorDot color={t.color} slug={t.slug} className="mr-2" />{t.name}</>}
                  meta={t.city}
                  status={<span className="lk-pille">{t.role === "player" ? tr("app.role.player") : tr("app.role.captain")}</span>}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav aria-label={tr("app.quick.label")} className="lk-raster lk-kacheln lk-kacheln-3">
        <LookKachel href={`/spieler/${user.id}`}>{tr("app.quick.profile")}</LookKachel>
        <LookKachel href="/app/einstellungen">{tr("app.quick.settings")}</LookKachel>
        <LookKachel href="/hilfe">{tr("app.quick.help")}</LookKachel>
      </nav>
      <Suspense fallback={null}>
        <LookFuss />
      </Suspense>
    </div>
  );
}
