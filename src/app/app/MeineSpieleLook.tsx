import Link from "next/link";
import { Suspense } from "react";
import { Challenges } from "@/components/Challenges";
import { LookFuss } from "@/components/look/LookFuss";
import { LookKachel, LookKopf, LookMeldung, LookStatus, LookZeile, type LookStatusTon } from "@/components/look/LookBausteine";
import { LookSpielarten } from "@/components/look/LookSpielarten";
import { TeamColorDot } from "@/components/TeamColor";
import { dashboardStand, groupByKind, matchBadge, matchHref } from "@/lib/my-games";
import { profilMeta } from "@/lib/profil-meta";
import { formatDateTime } from "@/lib/time";
import { myMatches } from "@/server/lobby";
import { myCurrent } from "@/server/mygame";
import { myChargeFailures } from "@/server/my-games";
import { myChallenges } from "@/server/requests";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";
import { listMyTeams } from "@/server/teams";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { EINSTIEG_ALT, sucheEinstieg } from "@/lib/suche-einstieg";
import { getT } from "@/server/locale";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { EinladungslinkFeld } from "./EinladungslinkFeld";
import { turnierStatusSchluessel } from "./turnier-status";

const TURNIER_TON: Record<"registration" | "payment" | "running" | "finished" | "cancelled", LookStatusTon> = { registration: "info", payment: "info", running: "ok", finished: "neutral", cancelled: "neutral" };
const tagKurz = (iso: string, locale: "de" | "en"): string => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

type Nutzer = { id: string; name: string; position: string | null; city: string | null };

/**
 * „Meine Spiele“ (/app) im neuen Look (Schalter look_start_enabled). Dieselben Daten, Zweige und Test-IDs wie die bisherige Seite (DashboardPage).
 * Neuling (kein Team, kein Spiel): zwei gleichwertige Wege nebeneinander, „Team gründen“ und „Ich habe einen Einladungslink“; keiner ist die Hauptaktion.
 * Die Hauptaktion steht in der Stand-Karte (nicht als feste Leiste über der Navigation: nichts wird verdeckt).
 */
export async function MeineSpieleLook({ user }: { user: Nutzer }) {
  const [myTeams, games, challenges, current, failures, turniere] = await Promise.all([listMyTeams(user.id), myMatches(user.id), myChallenges(user.id), myCurrent(user.id), myChargeFailures(user.id), myTournamentsAsPlayerOrOrganizer(user.id)]);
  const { t, locale } = await getT();
  const tr = t; // in den Listen unten steht t für das Turnier oder das Team
  const offeneTurniere = turniere.filter((t) => t.status !== "finished" && t.status !== "cancelled").slice(0, 2); // wie auf der Startseite: bis zu zwei laufende oder kommende
  const assistentAn = await sucheAssistentAn();
  const einstieg = sucheEinstieg(assistentAn, true);
  const aus = await zahlungenAus(); // Zahlungen AUS: keine Zahlungsaussage (auch nicht zu alten Abbuchungen)
  const now = new Date();
  const stand = dashboardStand(
    { games: current.games, open: current.open, teamCount: myTeams.length, incoming: challenges.incoming.map((c) => ({ id: c.id, fromTeam: c.fromTeam, toTeam: c.toTeam, startsAt: c.startsAt, href: c.href, deadline: c.href ? c.startsAt : null })), now },
    (d) => formatDateTime(d, locale),
    t,
  );
  const groups = groupByKind(games, now, t);
  const firstName = user.name.split(" ")[0];
  const neuling = myTeams.length === 0 && games.length === 0;
  const einladungTexte = { label: t("app.invite.label"), hint: t("app.invite.hint"), error: t("app.invite.error"), go: t("app.invite.go") };

  return (
    <div className="space-y-6">
      <LookKopf
        standLabel={t("app.yourStatus")}
        titel={t("app.greeting", { name: firstName })}
        meta={profilMeta(user.position, user.city, t)}
        aktion={neuling ? undefined : { ...stand.action, label: t(stand.action.key, stand.action.vars) }}
        stand={neuling ? undefined : (
          <>
            <p className="lk-stand-zeile">{stand.line}</p>
            {stand.detail && <p className="lk-text">{stand.detail}</p>}
            {stand.second && (
              <div className="lk-stand-zweite" data-testid="stand-second">
                <p className="lk-text">{t("app.also", { line: stand.second.line })}</p>
                <Link href={stand.second.action.href} className="lk-btn lk-btn-leise lk-btn-klein">{t(stand.second.action.key, stand.second.action.vars)}</Link>
              </div>
            )}
          </>
        )}
      />

      {!aus && failures.length > 0 && (
        <LookMeldung
          art="error"
          testId="charge-failed-self"
          titel={t("app.chargeFailed.title")}
          grund={t("app.chargeFailed.reason", { number: failures[0].number, more: failures.length > 1 ? t("app.chargeFailed.more", { n: failures.length - 1 }) : "" })}
          aktion={{ label: t("app.chargeFailed.action"), href: `/lobby/${failures[0].matchId}` }}
        />
      )}

      <Challenges incoming={challenges.incoming} outgoing={challenges.outgoing} />

      {offeneTurniere.length > 0 && (
        <section className="space-y-3" aria-label={t("app.myTournaments")} data-testid="my-tournaments">
          <h2 className="lk-abschnitt">{t("app.myTournaments")}</h2>
          <ul className="lk-liste space-y-2">
            {offeneTurniere.map((t) => (
              <li key={t.id}>
                <LookZeile href={`/turniere/${t.id}`} testId="my-tournament" titel={t.name} meta={`${tagKurz(t.startsOn, locale)}${t.organizer ? tr("app.organizerSuffix") : ""}`} status={<LookStatus ton={TURNIER_TON[t.status]} label={tr(turnierStatusSchluessel(t.status, aus))} />} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {neuling && (
        <section className="space-y-3" aria-label={t("app.firstSteps.title")} data-testid="first-steps">
          <h2 className="lk-abschnitt">{t("app.firstSteps.title")}</h2>
          <p className="lk-text">{t("app.look.intro")}</p>
          <div className="lk-raster lk-raster-2">
            <div className="lk-karte lk-wegkarte" data-testid="weg-team-gruenden">
              <h3 className="lk-titel">{t("home.createTeam")}</h3>
              <p className="lk-text">{t("app.look.createText1")}</p>
              <p className="lk-text">{t("app.look.createText2")}</p>
              <div className="lk-reihe lk-wegkarte-unten">
                <Link href="/app/teams/neu" className="lk-btn lk-btn-haupt">{t("home.createTeam")}</Link>
              </div>
            </div>
            <div className="lk-karte lk-wegkarte" data-testid="weg-einladungslink">
              <h3 className="lk-titel">{t("app.inviteHave")}</h3>
              <EinladungslinkFeld
                texte={einladungTexte}
                appUrl={process.env.APP_URL ?? null}
                className="lk-wegkarte-form"
                labelClassName="lk-text lk-block"
                feldClassName="lk-eingabe"
                knopfClassName="lk-btn lk-btn-leise"
                hinweisClassName="lk-text"
                fehlerClassName="lk-fehler"
              />
            </div>
          </div>
          <Link href="/hilfe" className="lk-text lk-link">{t("app.howItWorks")}</Link>
        </section>
      )}

      {!neuling && (
      <section className="space-y-4" aria-label={t("menu.games")} data-testid="my-matches">
        <h2 className="lk-abschnitt">{t("menu.games")}</h2>
        {current.open.length > 0 && (
          <div className="space-y-2" data-testid="my-matches-open">
            <h3 className="lk-unterabschnitt">{t("app.openLobbies")}</h3>
            <ul className="lk-liste space-y-2">
              {current.open.map((o) => (
                <li key={o.id}>
                  <LookZeile href={`/lobby/offen/${o.id}`} testId="my-open-lobby" titel={`#${o.number} ${o.team}`} meta={t("app.lobbyOpenText")} status={<LookStatus ton="info" label={t("app.badgeOpen")} />} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {groups.length === 0 && current.open.length === 0 ? (
          <LookMeldung art="empty" titel={t("app.noGames")} grund={t("app.noGames.reasonLook")} aktion={stand.action?.href === "/suche" ? undefined : { label: t("nav.findGame"), href: "/suche" }} />
        ) : (
          groups.map((group) => (
            <div key={group.kind} className="space-y-2" data-testid={`my-matches-${group.kind}`}>
              <h3 className="lk-unterabschnitt">{group.label}</h3>
              <ul className="lk-liste space-y-2">
                {group.rows.map((g) => {
                  const badge = matchBadge(g, now, t);
                  return (
                    <li key={g.id}>
                      <LookZeile
                        href={matchHref(g, now)}
                        testId="my-match-row"
                        titel={<>{g.homeName} <span className="lk-gedaempft">{t("app.versus")}</span> {g.awayName}</>}
                        meta={t("app.matchMeta", { when: formatDateTime(g.startsAt, locale), min: g.durationMin })}
                        status={<LookStatus ton={badge.tone} label={badge.label} />}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>
      )}

      {!neuling && (
      <section className="space-y-3">
        <div className="lk-abschnitt-zeile">
          <h2 className="lk-abschnitt">{t("app.myTeams")}</h2>
          <Link href="/app/teams/neu" className="lk-btn lk-btn-leise lk-btn-klein">{t("home.createTeam")}</Link>
        </div>
        {myTeams.length === 0 ? (
          <p className="lk-karte lk-text">{t("app.noTeam")}</p>
        ) : (
          <ul className="lk-liste space-y-2">
            {myTeams.map((t) => (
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
      )}

      <LookSpielarten signedIn aus={aus} einstieg={einstieg} t={t} />
      {/* Erstnutzer B4 Befund 1: am Handy gab es auf /app keinen Weg zur Liste der offenen Spiele; nur bei eingeschaltetem „Spiel suchen“ (sonst wie bisher) */}
      {assistentAn && (
        <p className="lk-textlinks">
          <Link href="/suche" className="lk-textlink" data-testid="offene-spiele-link">{t("home.viewRequests")}</Link>
        </p>
      )}

      <nav aria-label={t("app.quick.label")} className="lk-raster lk-kacheln">
        <LookKachel href={`/spieler/${user.id}`}>{t("app.quick.profile")}</LookKachel>
        <LookKachel href="/rangliste">{t("app.quick.ranking")}</LookKachel>
        <LookKachel href="/app/einstellungen">{t("app.quick.settings")}</LookKachel>
        <LookKachel href="/hilfe">{t("app.quick.help")}</LookKachel>
      </nav>
      <Suspense fallback={null}>
        <LookFuss />
      </Suspense>
    </div>
  );
}
