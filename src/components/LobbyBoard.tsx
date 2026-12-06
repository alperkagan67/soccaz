import { positionAnzeige } from "@/lib/position-anzeige";
import Link from "next/link";
import { STRENGTH_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/time";
import type { BoardEntry, BoardMatch, BoardPlayer, BoardSearch, BoardTeam } from "@/server/board";
import { AcceptSearch } from "./AcceptSearch";
import { ChallengeNow } from "./ChallengeNow";
import { LightLegend, PlayerLight } from "./PlayerLight";

type Mine = { id: string; name: string; elo: number; strength: number };

const time = (iso: string) => new Date(iso).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });

function GameNumber({ n }: { n: number }) {
  return (
    <span className="rounded-md bg-accent px-2 py-0.5 font-heading text-sm font-extrabold text-accent-ink" data-testid="game-number">
      #{n}
    </span>
  );
}

function wanted(min: number | null, max: number | null): string {
  if (min === null && max === null) return "egal";
  const lo = min ?? 1;
  const hi = max ?? 5;
  return lo === hi ? `Stufe ${lo} (${STRENGTH_LABELS[lo]})` : `Stufe ${lo} bis ${hi}`;
}

function TeamColumn({ team, players, ready, free, loggedIn, paymentsOn }: { team: BoardTeam; players: BoardPlayer[]; ready: number; free: number; loggedIn: boolean; paymentsOn: boolean }) {
  return (
    <div className="space-y-2" data-testid="board-team">
      <div>
        <Link href={`/teams/${team.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">
          {team.name}
        </Link>
        {team.verified && <span className="ml-2 rounded bg-accent-soft px-1 py-0.5 text-xs text-accent-fg">Verifiziert</span>}
        <p className="text-xs text-muted">
          Elo {team.elo}
          {team.playedMatches === 0 ? " (geschätzt)" : ""} · Stärke {team.strength}/5 · {team.members} Spieler
        </p>
      </div>
      {players.length === 0 ? (
        <p className="text-xs text-muted">Noch niemand in der Lobby.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {players.map((p) => (
            <li key={p.userId} className="flex items-center justify-between gap-2" data-testid="board-player" data-light={p.light ?? undefined}>
              {((loggedIn && p.profilOffen) || (!loggedIn && p.gastSichtbar)) ? (
                <Link href={`/spieler/${p.userId}`} className="flex min-h-11 min-w-0 items-center hover:text-accent-fg">
                  <span className="min-w-0 truncate">
                    {p.name}
                    {p.isSubstitute && <span className="ml-1 text-xs text-muted">Ersatz</span>}
                    {p.isPro && <span className="ml-1 text-xs text-accent-fg">Profi</span>}
                  </span>
                </Link>
              ) : (
                <span className="min-w-0 truncate">{p.name}</span>
              )}
              {p.light !== null && <PlayerLight light={p.light} paymentsOn={paymentsOn} />}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">
        {ready} von {players.length} bereit · {free > 0 ? `noch ${free} ${free === 1 ? "Platz" : "Plätze"} frei` : "voll"}
      </p>
    </div>
  );
}

function MatchCard({ m, mine, shareBase, loggedIn, paymentsOn }: { m: BoardMatch; mine: Mine[]; shareBase: string; loggedIn: boolean; paymentsOn: boolean }) {
  const targetAdmin = m.challengePending && mine.some((t) => t.id === m.away.id);
  const status = m.challengePending ? "Herausforderung: wartet auf Annahme" : m.vetoRunning ? "Hallenwahl läuft" : m.schedulingOpen ? "Termin wird gewählt" : m.confirmed ? "Bestätigt" : "Wartet auf Spieler";
  const tone = m.confirmed ? "text-accent-fg" : "text-ink";
  const url = `${shareBase}/lobby/${m.id}`;
  return (
    <li className="card space-y-3" data-testid="board-entry" data-kind="match">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <GameNumber n={m.number} />
          <span className={`text-sm font-semibold ${tone}`}>{status}</span>
        </span>
        <span className="text-sm text-muted">
          {m.schedulingOpen ? "Termin offen" : `${formatDateTime(m.startsAt)} Uhr`} · {m.durationMin} Min{m.venue ? ` · ${m.venue}` : ""}
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TeamColumn team={m.home} players={m.homePlayers} ready={m.readyHome} free={m.freeHome} loggedIn={loggedIn} paymentsOn={paymentsOn} />
        <TeamColumn team={m.away} players={m.awayPlayers} ready={m.readyAway} free={m.freeAway} loggedIn={loggedIn} paymentsOn={paymentsOn} />
      </div>
      <div aria-label="Siegchance">
        <div className="flex h-2 overflow-hidden rounded-full bg-white/10">
          <div className="bg-accent" style={{ width: `${m.winChanceHome}%` }} />
        </div>
        <p className="mt-1 text-xs text-muted" data-testid="board-win-chance">
          Siegchance nach Elo: {m.home.name} {m.winChanceHome} % · {m.away.name} {100 - m.winChanceHome} %
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {targetAdmin && (
          <Link href={`/lobby/${m.id}`} className="btn btn-ghost text-sm" data-testid="accept-challenge">
            Herausforderung annehmen
          </Link>
        )}
        <Link href={`/lobby/${m.id}`} className="btn btn-ghost text-sm">
          Zur Lobby
        </Link>
        {m.strangers > 0 && <span className="text-xs text-muted">{m.strangers} Ersatzspieler warten auf Zuweisung</span>}
        <a href={`https://wa.me/?text=${encodeURIComponent(`Spiel #${m.number}: ${m.home.name} gegen ${m.away.name} auf Socaz ${url}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-muted underline">
          Teilen
        </a>
      </div>
    </li>
  );
}

function SearchCard({ s, loggedIn, mine, myWaitingTeamIds, shareBase }: { s: BoardSearch; loggedIn: boolean; mine: Mine[]; myWaitingTeamIds: string[]; shareBase: string }) {
  const challenge = s.sub === "challenge";
  const own = myWaitingTeamIds.includes(s.team.id) || (challenge && mine.some((t) => t.id === s.team.id));
  const forMe = challenge && s.target ? mine.some((t) => t.id === s.target!.id) : false;
  const candidates = mine.filter((t) => t.id !== s.team.id);
  const target = s.sub === "queue" ? `${shareBase}/suche#offen` : `${shareBase}/suche/${s.id}`; // Warteschlangen-Einträge stehen auf der Liste (Backlog 422)
  return (
    <li className="card space-y-3" data-testid="board-entry" data-kind="search">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <GameNumber n={s.number} />
          <span className="text-sm font-semibold text-ink">{challenge ? "Herausforderung" : "Gegner gesucht"}</span>
          {own && <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-muted">Euer Team</span>}
        </span>
        <span className="text-sm text-muted">
          {s.startsAt ? `${formatDateTime(s.startsAt)} Uhr` : "Zeit flexibel"} · {s.durationMin} Min · {s.city}
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2" data-testid="board-team">
          <div>
            <Link href={`/teams/${s.team.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">{s.team.name}</Link>
            {s.team.verified && <span className="ml-2 rounded bg-accent-soft px-1 py-0.5 text-xs text-accent-fg">Verifiziert</span>}
            <p className="text-xs text-muted">
              Elo {s.team.elo}
              {s.team.playedMatches === 0 ? " (geschätzt)" : ""} · Stärke {s.team.strength}/5 · {s.team.members} Spieler
            </p>
          </div>
          <ul className="space-y-1 text-sm">
            {s.roster.map((p) => (
              <li key={p.userId} className="flex items-center justify-between gap-2">
                {((loggedIn && p.profilOffen) || (!loggedIn && p.gastSichtbar)) ? <Link href={`/spieler/${p.userId}`} className="flex min-h-11 min-w-0 items-center hover:text-accent-fg"><span className="min-w-0 truncate">{p.name}</span></Link> : <span className="min-w-0 truncate">{p.name}</span>}
                <span className="shrink-0 text-xs text-muted">{[positionAnzeige(p.position), p.elo ? `Elo ${p.elo}` : null, p.isAdmin ? "Admin" : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </div>
        {challenge && s.target ? (
          <div className="space-y-1 rounded-lg border border-dashed border-line p-3 text-sm" data-testid="challenge-target">
            <p className="text-xs text-muted">Herausgefordert wird</p>
            <Link href={`/teams/${s.target.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:text-accent-fg">{s.target.name}</Link>
            <p className="text-xs text-muted">
              Elo {s.target.elo}
              {s.target.playedMatches === 0 ? " (geschätzt)" : ""} · Stärke {s.target.strength}/5 · {s.target.members} Spieler
            </p>
            {s.note && <p className="whitespace-pre-line text-xs">{s.note}</p>}
            <p className="text-xs text-muted">Nur das herausgeforderte Team kann annehmen.</p>
          </div>
        ) : (
        <div className="space-y-2 rounded-lg border border-dashed border-line p-3 text-sm">
          <p className="font-semibold">Gesucht wird ein Gegner</p>
          <dl className="space-y-1 text-xs">
            <div>
              <dt className="text-muted">Gesuchte Spielstärke</dt>
              <dd>{s.sub === "request" ? `${s.wantStrengthMin} von 5 (${STRENGTH_LABELS[s.wantStrengthMin ?? 3]})` : wanted(s.wantStrengthMin, s.wantStrengthMax)}</dd>
            </div>
            {s.windows.length > 0 && (
              <div>
                <dt className="text-muted">Zeitfenster</dt>
                <dd>
                  {s.windows.map((w) => (
                    <span key={w.from} className="block">
                      {formatDateTime(new Date(w.from))} bis {time(w.to)} Uhr
                    </span>
                  ))}
                </dd>
              </div>
            )}
            {s.note && (
              <div>
                <dt className="text-muted">Hinweis</dt>
                <dd className="whitespace-pre-line">{s.note}</dd>
              </div>
            )}
          </dl>
          <p className="text-xs text-muted">Sucht seit {formatDateTime(s.createdAt)} Uhr</p>
        </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {forMe && (
          <Link href={`/suche/${s.id}`} className="btn btn-ghost text-sm" data-testid="accept-challenge">
            Herausforderung annehmen
          </Link>
        )}
        {challenge && !forMe && !own && loggedIn && candidates.length > 0 && <ChallengeNow quiet target={{ id: s.team.id, name: s.team.name }} teams={candidates.map((t) => ({ id: t.id, name: t.name }))} />}
        {challenge && !forMe && !own && !loggedIn && (
          <Link href={`/anmelden?next=${encodeURIComponent(`/app/suche/neu?gegner=${s.team.slug}`)}`} className="btn btn-ghost text-sm">
            Anmelden und {s.team.name} herausfordern
          </Link>
        )}
        {challenge && !forMe && !own && loggedIn && candidates.length === 0 && <span className="text-xs text-muted">Um herauszufordern, brauchst du ein Team, bei dem du Admin bist.</span>}
        {challenge && !forMe && !own && <Link href={`/suche/${s.id}`} className="inline-flex min-h-11 items-center text-sm text-accent-fg underline">Details</Link>}
        {!loggedIn && !challenge && (
          <Link href={`/anmelden?next=${encodeURIComponent(s.sub === "queue" ? "/suche#offen" : `/suche/${s.id}`)}`} className="btn btn-ghost text-sm">
            Anmelden und Team herausfordern
          </Link>
        )}
        {loggedIn && !own && s.sub === "request" && candidates.length > 0 && (
          <Link href={`/suche/${s.id}`} className="btn btn-ghost text-sm">
            Team herausfordern
          </Link>
        )}
        {loggedIn && !own && !challenge && candidates.length === 0 && <span className="text-xs text-muted">Um anzutreten, brauchst du ein Team, bei dem du Admin bist.</span>}
        <a href={`https://wa.me/?text=${encodeURIComponent(`Spiel #${s.number}: ${s.team.name} ${challenge && s.target ? `fordert ${s.target.name} heraus` : "sucht einen Gegner"} auf Socaz ${target}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm text-muted underline">
          Teilen
        </a>
      </div>
      {loggedIn && !own && s.sub === "queue" && candidates.length > 0 && (
        <AcceptSearch quiet entryId={s.id} teams={candidates} opponent={{ name: s.team.name, elo: s.team.elo, wantMin: s.wantStrengthMin, wantMax: s.wantStrengthMax }} label="Team herausfordern" />
      )}
    </li>
  );
}

/** Öffentliche Übersicht aller offenen Lobbys und Suchen mit Spielnummer, Stärke, Spielern und Ampel. */
export function LobbyBoard({ entries, mine, myWaitingTeamIds, loggedIn, shareBase, paymentsOn, leerAktion = null }: { /** Aktion unter dem Leertext (Schalter Spiel suchen AN), sonst keine */ leerAktion?: { href: string; label: string } | null; entries: BoardEntry[]; mine: Mine[]; myWaitingTeamIds: string[]; loggedIn: boolean; shareBase: string; paymentsOn: boolean }) {
  if (entries.length === 0) {
    return (
      <p className="card text-sm text-muted" data-testid="board-empty">
        Gerade ist keine Lobby offen. Mach eine Lobby für dein Team auf, dann erscheint sie hier für alle.
        {leerAktion && (
          <>
            {" "}
            <Link href={leerAktion.href} className="btn btn-ghost mt-3 w-full sm:w-auto" data-testid="board-empty-aktion">{leerAktion.label}</Link>
          </>
        )}
      </p>
    );
  }
  return (
    <div className="space-y-3" data-testid="lobby-board">
      {loggedIn && <LightLegend paymentsOn={paymentsOn} />}
      <ul className="space-y-3">
        {entries.map((e) =>
          e.kind === "match" ? (
            <MatchCard key={`m-${e.id}`} m={e} mine={mine} shareBase={shareBase} loggedIn={loggedIn} paymentsOn={paymentsOn} />
          ) : (
            <SearchCard key={`${e.sub}-${e.id}`} s={e} loggedIn={loggedIn} mine={mine} myWaitingTeamIds={myWaitingTeamIds} shareBase={shareBase} />
          ),
        )}
      </ul>
    </div>
  );
}
