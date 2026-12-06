import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { lookAn } from "@/server/look-schalter";
import { Comments } from "@/components/Comments";
import { FormChips, Sparkline } from "@/components/Sparkline";
import { OutcomeChip, StatTile } from "@/components/Stats";
import { BADGES, type BadgeCode } from "@/lib/badges";
import { accentCss } from "@/lib/profile-options";
import { formatDate, formatDateTime } from "@/lib/time";
import { getPlayerProfile, playerSchedule, type ScheduleRow } from "@/server/profiles";
import { spielLink } from "@/lib/benachrichtigungs-ziel";
import { profilIndexierungAn } from "@/server/profil-sicht";
import { GastProfilHinweis } from "./GastProfilHinweis";
import { getCurrentUser } from "@/server/session";
import { getViewerSicht } from "@/server/viewer-sicht";
import { positionAnzeige } from "@/lib/position-anzeige";

// Entscheid t2q (Variante B, ersetzt AC-17 vom 2026-11-24 für gast-sichtbare Profile): Gäste sehen NUR Profile, die die Person für Gäste sichtbar gemacht hat; alle anderen leiten zur Anmeldung (kein Name im HTML, kein Orakel). Suchmaschinen: standardmäßig nie (noindex); `index` nur mit dem Schalter profile_index_enabled UND gast-sichtbarem Profil. Der Name steht im Titel für Angemeldete und für gast-sichtbare Profile; (alt: nie im Head für Gäste oder Suchmaschinen).
export async function generateMetadata({ params }: PageProps<"/spieler/[id]">): Promise<Metadata> {
  const { id } = await params;
  const viewer = await getCurrentUser();
  const nein = { index: false, follow: false };
  if (viewer && viewer.id !== id && (await getViewerSicht()).sicht === "hall") return { title: "Spielerprofil", robots: nein }; // reiner Hallenbetreiber: nie Namen von Spielern
  const p = await getPlayerProfile(id, viewer ? { id: viewer.id, role: viewer.role } : null); // Gast: null, wenn nicht gast-sichtbar (kein Name im Head)
  if (!p || p.hidden) return { title: "Spielerprofil", robots: nein };
  const indexierbar = p.user.profileGuestVisible && p.user.profilePublic && (await profilIndexierungAn());
  return { title: p.user.name, robots: indexierbar ? { index: true, follow: true } : nein };
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-line px-2.5 py-0.5 text-xs">{children}</span>;
}

function UpcomingRow({ m }: { m: ScheduleRow }) {
  return (
    <li>
      <Link href={m.status === "lobby" || m.status === "confirmed" ? spielLink(m.kind, m.matchId) : `/spiele/${m.matchId}`} className="card flex items-center justify-between gap-3 hover:border-accent/50" data-testid="upcoming-match">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {m.teamName} gegen {m.opponentName}
          </span>
          <span className="text-xs text-muted">
            {m.schedulingOpen ? "Termin wird noch gewählt" : `${formatDateTime(m.startsAt)} Uhr`}
            {m.venue ? ` · ${m.venue}` : ""}
            {m.isPrivate ? " · privat" : ""}
          </span>
        </span>
        <span className={`shrink-0 text-xs ${m.status === "confirmed" ? "text-accent-fg" : "text-ink"}`}>{m.status === "confirmed" ? "Bestätigt" : "Wartet auf Spieler"}</span>
      </Link>
    </li>
  );
}

function PastRow({ m }: { m: ScheduleRow }) {
  return (
    <li>
      <Link href={`/spiele/${m.matchId}`} className="card flex items-center justify-between gap-3 hover:border-accent/50" data-testid="past-match">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {m.teamName} {m.goalsFor}:{m.goalsAgainst} {m.opponentName}
          </span>
          <span className="text-xs text-muted">
            {formatDate(m.startsAt)}
            {m.venue ? ` · ${m.venue}` : ""}
            {m.goals > 0 ? ` · ${m.goals} ${m.goals === 1 ? "Tor" : "Tore"}` : ""}
            {m.yellow > 0 ? ` · ${m.yellow}× Gelb` : ""}
            {m.red > 0 ? ` · ${m.red}× Rot` : ""}
            {m.mvp ? " · Spieler des Spiels" : ""}
          </span>
        </span>
        {m.outcome && <OutcomeChip outcome={m.outcome} />}
      </Link>
    </li>
  );
}

export default async function PlayerPage({ params, searchParams }: PageProps<"/spieler/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number(typeof sp.seite === "string" ? sp.seite : 1) || 1);
  const viewer = await getCurrentUser();
  // Reiner Hallenbetreiber (kein Mitgliedsbezug): nie Spielername oder -daten, serverseitig (Security-Delta C); das eigene Profil bleibt erreichbar
  if (viewer && viewer.id !== id && (await getViewerSicht()).sicht === "hall") {
    return (
      <div className="space-y-2" data-testid="profil-nicht-sichtbar">
        <h1 className="text-3xl font-bold">Spielerprofil</h1>
        <p className="text-muted">Dieses Profil ist nicht sichtbar.</p>
      </div>
    );
  }
  const p = await getPlayerProfile(id, viewer ? { id: viewer.id, role: viewer.role } : null);
  // Gäste: nur gast-sichtbare Profile; sonst (auch bei unbekannter Kennung) Anmeldung mit Rücksprung, kein Name im ausgelieferten HTML
  if (!viewer && !p) redirect(`/anmelden?next=${encodeURIComponent(`/spieler/${id}`)}`);
  if (!p) notFound();
  if (p.hidden) {
    return (
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">{p.name}</h1>
        <p className="text-muted">Dieses Profil ist nicht öffentlich.</p>
      </div>
    );
  }
  const { user, stats, gamer } = p;
  const accent = accentCss(gamer.accentColor);
  const gast = !viewer;
  // Gäste (Nutzerentscheid K11): keine Spiele, weder kommende noch vergangene; das entscheidet der Server (playerSchedule, 4. Argument)
  const schedule = await playerSchedule(user.id, p.isSelf || viewer?.role === "admin", page, gast);
  const imLook = await lookAn(); // Neuer Look (Paket L7b, Schalter look_start_enabled, Standard AUS): nur die Gestaltung ändert sich (Attribut am Seitenrahmen), Inhalt, Panels und Aktionen sind unverändert

  return (
    <div className="space-y-6" {...(imLook ? { "data-spielerseite": "" } : {})}>
      <header
        className="space-y-3 rounded-2xl border border-line p-5"
        style={{ borderTop: `4px solid ${accent}`, background: `linear-gradient(135deg, color-mix(in srgb, ${accent} 16%, transparent), transparent 60%)` }}
        data-testid="gamer-card"
      >
        <div className="flex items-center gap-4">
          {user.avatarUrl ? (
            <Image src={user.avatarUrl} alt={`Profilbild von ${user.name}`} width={96} height={96} unoptimized className="size-24 rounded-full object-cover" style={{ boxShadow: `0 0 0 3px ${accent}` }} />
          ) : (
            <div className="grid size-24 shrink-0 place-items-center rounded-full bg-panel2 font-heading text-4xl font-bold" style={{ boxShadow: `0 0 0 3px ${accent}` }} aria-hidden>
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-3xl font-bold leading-tight">
              {user.name}
              {user.isVerifiedPro && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 align-middle text-xs text-accent-fg">Profi</span>}
            </h1>
            {gamer.nickname && (
              <p className="text-lg font-semibold" style={{ color: accent }} data-testid="nickname">
                „{gamer.nickname}“
              </p>
            )}
            <p className="text-sm text-muted">
              {[user.city, positionAnzeige(user.position)].filter(Boolean).join(" · ") || "Keine Angaben"}
              {!gast && user.createdAt && ` · dabei seit ${formatDate(user.createdAt)}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {gamer.shirtNumber && <Chip>Nr. {gamer.shirtNumber}</Chip>}
          {gamer.strongFoot && <Chip>Starker Fuß: {gamer.strongFoot}</Chip>}
          {gamer.favoriteClub && <Chip>Lieblingsverein: {gamer.favoriteClub}</Chip>}
          {stats.matches > 0 && <Chip>Elo {stats.elo}</Chip>}
          {p.cityRank && (
            <Chip>
              Platz {p.cityRank}
              {user.city ? ` in ${user.city}` : ""}
            </Chip>
          )}
        </div>
        {p.bio && (
          <p className="whitespace-pre-line text-sm" data-testid="bio">
            {p.bio}
          </p>
        )}
        {!gast && <FormChips form={p.form} />}
        {p.isSelf && !user.profilePublic && (
          <p className="text-sm text-accent-fg">
            Dein Profil ist privat – nur du siehst diese Seite. Dein Name steht trotzdem in Teams, Lobbys und Ergebnissen.{" "}
            <Link href="/app/einstellungen/profil" className="underline">In den Einstellungen freigeben</Link>
          </p>
        )}
        {p.isSelf && user.profilePublic && <GastProfilHinweis entschieden={Boolean(user.profileGuestDecidedAt)} />}
        {p.isSelf && (
          <Link href="/app/einstellungen/profil" className="btn btn-ghost !px-3 text-sm">
            Profil bearbeiten
          </Link>
        )}
      </header>

      <section aria-label="Statistik" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {/* Gäste (K11): Spiele, Siege (mit Unentschieden und Niederlagen), Tore und Spielstärke; Wortlaut der Wahl: GAST_SICHT_TEXT */}
        <StatTile label="Spiele" value={stats.matches} />
        <StatTile label="Siege" value={stats.wins} hint={`${stats.draws} Remis · ${stats.losses} Niederlagen`} />
        <StatTile label="Tore" value={stats.goals} />
        {!gast && <StatTile label="Spieler des Spiels" value={stats.mvps} />}
        <StatTile label="Spielstärke (Elo)" value={stats.matches > 0 ? stats.elo : "–"} hint={p.cityRank ? `Platz ${p.cityRank}${user.city ? ` in ${user.city}` : ""}` : "Rang ab 5 Spielen"} />
        {!gast && (
          <>
            <StatTile label="Gelbe Karten" value={stats.yellowCards} />
            <StatTile label="Rote Karten" value={stats.redCards} />
            <StatTile label="Siegesserie" value={stats.winStreak} />
            <StatTile label="Siegquote" value={p.winRate === null ? "–" : `${p.winRate} %`} />
            <StatTile label="Tore pro Spiel" value={p.goalsPerGame ?? "–"} />
          </>
        )}
      </section>

      {!gast && <Sparkline values={p.eloHistory} label="Elo-Verlauf" />}

      {p.reliability !== undefined && (
        <section className="card text-sm" data-testid="reliability">
          <span className="font-semibold">Zuverlässigkeit: </span>
          {p.reliability === null ? "noch zu wenige Spiele" : `${p.reliability} %`}
          <span className="block text-xs text-muted">Nur für dich, Captains und die Plattform sichtbar.</span>
        </section>
      )}

      {!gast && (
      <section className="space-y-2" aria-label="Kommende Spiele">
        <h2 className="text-lg font-semibold">Kommende Spiele ({schedule.upcoming.length})</h2>
        {schedule.upcoming.length === 0 ? (
          <p className="text-sm text-muted">{p.isSelf ? "Nichts geplant. Biete ein Spiel an und such dir einen Gegner." : "Keine kommenden öffentlichen Spiele."}</p>
        ) : (
          <ul className="space-y-2">
            {schedule.upcoming.map((m) => (
              <UpcomingRow key={m.matchId} m={m} />
            ))}
          </ul>
        )}
      </section>
      )}

      {!gast && (
      <section className="space-y-2" aria-label="Spielverlauf">
        <h2 className="text-lg font-semibold">Spielverlauf</h2>
        {schedule.past.length === 0 ? (
          <p className="text-sm text-muted">Noch keine gespielten Spiele.</p>
        ) : (
          <ul className="space-y-2">
            {schedule.past.map((m) => (
              <PastRow key={m.matchId} m={m} />
            ))}
          </ul>
        )}
        {(page > 1 || schedule.hasMorePast) && (
          <div className="flex items-center justify-between text-sm">
            {page > 1 ? (
              <Link href={`/spieler/${user.id}?seite=${page - 1}`} className="btn btn-ghost">
                Neuere
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted">Seite {page}</span>
            {schedule.hasMorePast ? (
              <Link href={`/spieler/${user.id}?seite=${page + 1}`} className="btn btn-ghost">
                Ältere
              </Link>
            ) : (
              <span />
            )}
          </div>
        )}
      </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Abzeichen</h2>
        {p.badges.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Abzeichen.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {p.badges.map((b) => {
              const def = BADGES[b.code as BadgeCode];
              return (
                <li key={b.code} title={def?.description} className="rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-sm text-accent-fg">
                  {def?.name ?? b.code}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Teams</h2>
        {p.teams.length === 0 ? (
          <p className="text-sm text-muted">In keinem Team.</p>
        ) : (
          <ul className="space-y-2">
            {p.teams.map((t) => (
              <li key={t.id}>
                <Link href={`/teams/${t.slug}`} className="card flex items-center justify-between hover:border-accent/50">
                  <span className="font-semibold">{t.name}</span>
                  {t.role === "admin" && <span className="text-xs text-muted">Captain</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!gast && <Comments targetType="player" targetId={user.id} path={`/spieler/${user.id}`} title="Kommentare" canWrite={!p.isSelf} />}
    </div>
  );
}
