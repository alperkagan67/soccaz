import type { Metadata } from "next";
import Link from "next/link";
import { Challenges } from "@/components/Challenges";
import { GameModes } from "@/components/GameModes";
import { TeamColorDot } from "@/components/TeamColor";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageShell } from "@/components/ui/PageShell";
import { StateMessage } from "@/components/ui/StateMessage";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { dashboardStand, groupByKind, matchBadge, matchHref } from "@/lib/my-games";
import { formatDateTime } from "@/lib/time";
import { myMatches } from "@/server/lobby";
import { myCurrent } from "@/server/mygame";
import { myChargeFailures } from "@/server/my-games";
import { myChallenges } from "@/server/requests";
import { requireUser } from "@/server/session";
import { gesperrtFuerNutzer } from "@/lib/turnier-only";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { sucheEinstieg } from "@/lib/suche-einstieg";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { getT } from "@/server/locale";
import { TurnierDashboard } from "./TurnierDashboard";
import type { Translator } from "@/lib/i18n";
import { LookSeite } from "@/components/look/LookSeite";
import { lookAn } from "@/server/look-schalter";
import { MeineSpieleLook } from "./MeineSpieleLook";
import { TurnierDashboardLook } from "./TurnierDashboardLook";
import { listMyTeams } from "@/server/teams";
import { profilMeta } from "@/lib/profil-meta";

export const metadata: Metadata = { title: "Meine Spiele" };

// 013 M3 PR 4: „Meine Spiele“ (/app). Reihenfolge: Dein Stand mit der EINEN Hauptaktion im Seitenkopf, Fehlerzustand (eigene fehlgeschlagene Abbuchung), aktuelle Spiele, Herausforderungen,
// Meine Spiele nach Spielart gruppiert (Zeile mit Zustandswort), Meine Teams. Kein Kontostand (AC-14). Alle Test-IDs bleiben (AC-5).
/** Admin-Seite ohne Recht (session.ts): was ist los, warum, nächster Schritt. */
function keineBerechtigung(t: Translator) {
  return (
    <div data-testid="keine-berechtigung">
      <StateMessage kind="forbidden" title={t("app.keineBerechtigung")} reason={t("app.keineBerechtigung.grund")} action={{ label: t("app.keineBerechtigung.weiter"), href: "/app" }} />
    </div>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/app">) {
  const user = await requireUser("/app");
  // Nach „Lobby schließen“ (Schalter Spiel suchen AN) landet man hier: ein kurzer Hinweis, nur dieser eine feste Wert (kein frei gewählter Text)
  const sp = await searchParams;
  const hinweis =
    sp.hinweis === "keine-berechtigung" ? keineBerechtigung((await getT()).t)
    : sp.lobby === "geschlossen" ? <p role="status" className="card text-sm" data-testid="lobby-geschlossen">Lobby geschlossen. Euer Team sucht keinen Gegner mehr.</p>
    : null;
  // Neuer Look (Schalter look_start_enabled, Standard AUS, derselbe wie auf der Startseite): ohne ihn bleibt alles darunter wie bisher
  if (await lookAn()) return <LookSeite>{hinweis}{gesperrtFuerNutzer(user) ? <TurnierDashboardLook user={user} /> : <MeineSpieleLook user={user} />}</LookSeite>;
  if (gesperrtFuerNutzer(user)) return <TurnierDashboard user={user} hinweis={hinweis} />; // TURNIER_ONLY: nur Meine Turniere und Meine Teams, keine Spiele/Herausforderungen
  const [myTeams, games, challenges, current, failures] = await Promise.all([listMyTeams(user.id), myMatches(user.id), myChallenges(user.id), myCurrent(user.id), myChargeFailures(user.id)]);
  const { t } = await getT();
  const einstieg = sucheEinstieg(await sucheAssistentAn(), true);
  const aus = await zahlungenAus(); // Zahlungen AUS: keine Zahlungsaussage auf /app (auch nicht zu alten Abbuchungen)
  const now = new Date();
  const stand = dashboardStand({ games: current.games, open: current.open, teamCount: myTeams.length, incoming: challenges.incoming.map((c) => ({ id: c.id, fromTeam: c.fromTeam, toTeam: c.toTeam, startsAt: c.startsAt, href: c.href, deadline: c.href ? c.startsAt : null })), now }, formatDateTime); // Frist: bei Lobby-Herausforderungen ist startsAt die Antwortfrist der wartenden Lobby (requests.ts: deadline ?? Anstoß), bei Spielsuchen der angefragte Anstoß und damit keine Antwortfrist
  const groups = groupByKind(games, now);
  const firstName = user.name.split(" ")[0];

  return (
    <PageShell width="narrow">
      {hinweis}
      <PageHeader
        title={`Hey ${firstName}`}
        meta={profilMeta(user.position, user.city)}
        stand={
          <>
            <p className="font-semibold">{stand.line}</p>
            {stand.detail && <p className="text-muted">{stand.detail}</p>}
            {stand.second && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2" data-testid="stand-second">
                <p className="text-muted">Außerdem: {stand.second.line}</p>
                <LinkButton href={stand.second.action.href} size="sm">{t(stand.second.action.key, stand.second.action.vars)}</LinkButton>
              </div>
            )}
          </>
        }
        action={{ ...stand.action, label: t(stand.action.key, stand.action.vars) }}
      />

      {!aus && failures.length > 0 && (
        <div data-testid="charge-failed-self">
          <StateMessage
            kind="error"
            title="Abbuchung fehlgeschlagen"
            reason={`Für dein Spiel #${failures[0].number}${failures.length > 1 ? ` und ${failures.length - 1} weitere` : ""} konnte deine Karte nicht belastet werden: ändere die Karte oder gib die Zahlung bei deiner Bank frei.`}
            action={{ label: "Karte in der Lobby ändern", href: `/lobby/${failures[0].matchId}` }}
          />
        </div>
      )}

      <Challenges incoming={challenges.incoming} outgoing={challenges.outgoing} />

      {myTeams.length === 0 && games.length === 0 && (
        <section className="card space-y-3" aria-label="So startest du" data-testid="first-steps">
          <h2 className="font-semibold">So startest du</h2>
          <p className="text-sm text-muted">Spiele und Turniere gibt es mit einem Team.</p>
          <ol className="space-y-2 text-sm text-muted">
            <li><strong className="text-ink">1. Team gründen</strong> oder den Einladungslink deines Teams öffnen.</li>
            <li><strong className="text-ink">2. Mitspieler einladen</strong> (Link per WhatsApp).</li>
            <li><strong className="text-ink">3. {einstieg.label}</strong> und auf ein Team warten, das antritt.</li>
          </ol>
          <LinkButton href="/hilfe">Wie funktioniert das?</LinkButton>
        </section>
      )}

      <section className="space-y-4" aria-label="Meine Spiele" data-testid="my-matches">
        <h2 className="text-lg font-semibold">Meine Spiele</h2>
        {current.open.length > 0 && (
          <div className="space-y-2" data-testid="my-matches-open">
            <h3 className="text-sm font-semibold text-muted">Offene Spiele deiner Teams</h3>
            <ul className="space-y-2">
              {current.open.map((o) => (
                <li key={o.id}>
                  <Link href={`/lobby/offen/${o.id}`} className="card flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 hover:border-accent" data-testid="my-open-lobby">
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block truncate font-semibold">#{o.number} {o.team}</span>
                      <span className="block text-sm text-muted">Eure Lobby ist offen und wartet auf einen Gegner</span>
                    </span>
                    <StatusBadge status="info" label="Offen" viewer="self" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {groups.length === 0 && current.open.length === 0 ? (
          <StateMessage kind="empty" title="Noch keine Spiele" reason="Such einen Gegner oder nimm eine Spielsuche an." action={{ label: t("nav.findGame"), href: "/suche" }} />
        ) : (
          groups.map((group) => (
            <div key={group.kind} className="space-y-2" data-testid={`my-matches-${group.kind}`}>
              <h3 className="text-sm font-semibold text-muted">{group.label}</h3>
              <ul className="space-y-2">
                {group.rows.map((g) => {
                  const badge = matchBadge(g, now);
                  return (
                    <li key={g.id}>
                      <Link href={matchHref(g, now)} className="card flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 hover:border-accent" data-testid="my-match-row">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block truncate font-semibold">{g.homeName} <span className="text-muted">gegen</span> {g.awayName}</span>
                          <span className="block text-sm text-muted">{formatDateTime(g.startsAt)} Uhr · {g.durationMin} Min</span>
                        </span>
                        <StatusBadge status={badge.tone} label={badge.label} viewer="self" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Meine Teams</h2>
          <LinkButton href="/app/teams/neu" size="sm">{t("home.createTeam")}</LinkButton>
        </div>
        {myTeams.length === 0 ? (
          <p className="card text-muted">Du bist noch in keinem Team. Gründe eins oder öffne einen Einladungslink, den dir dein Captain schickt.</p>
        ) : (
          <ul className="space-y-2">
            {myTeams.map((team) => (
              <li key={team.id}>
                <Link href={`/teams/${team.slug}`} className="card flex min-h-11 items-center justify-between hover:border-accent">
                  <span>
                    <span className="font-semibold"><TeamColorDot color={team.color} slug={team.slug} className="mr-2" />{team.name}</span>
                    <span className="block text-sm text-muted">{team.city}</span>
                  </span>
                  <span className="text-sm text-muted">{team.role === "admin" ? "Captain" : "Spieler"}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <GameModes signedIn quiet aus={aus} einstieg={einstieg} t={t} />

      <nav aria-label="Schnellzugriff" className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Link href={`/spieler/${user.id}`} className="card flex min-h-11 items-center justify-center text-center hover:border-accent">Mein Profil</Link>
        <Link href="/rangliste" className="card flex min-h-11 items-center justify-center text-center hover:border-accent">Rangliste</Link>
        <Link href="/app/einstellungen" className="card flex min-h-11 items-center justify-center text-center hover:border-accent">Einstellungen</Link>
        <Link href="/hilfe" className="card flex min-h-11 items-center justify-center text-center hover:border-accent">Hilfe</Link>
      </nav>
    </PageShell>
  );
}
