import Link from "next/link";
import { BoardSection } from "@/components/BoardSection";
import { LookHero } from "@/components/look/LookHero";
import { LookSchritte } from "@/components/look/LookSchritte";
import { LookSpielarten } from "@/components/look/LookSpielarten";
import { MyGames } from "@/components/MyGames";
import type { Translator } from "@/lib/i18n";
import { activeSponsors } from "@/server/sponsors";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";

const STATUS = { registration: "Anmeldung offen", payment: "Zahlung läuft", running: "Läuft", finished: "Beendet", cancelled: "Abgesagt" } as const;

/** „2026-12-11“ als „Fr., 11.12.“ (deutsch, nie die Rohform). */
const tagKurz = (iso: string): string => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/** Meine Turniere: bis zu zwei laufende oder kommende Turniere der angemeldeten Person (nur Anzeige, gleiche Lesefunktion wie in „Meine Spiele“ im Turnier-Betrieb). */
async function MeineTurniere({ userId, aus }: { userId: string; aus: boolean }) {
  const alle = await myTournamentsAsPlayerOrOrganizer(userId);
  const offen = alle.filter((x) => x.status !== "finished" && x.status !== "cancelled").slice(0, 2);
  if (offen.length === 0) return null;
  const status = aus ? { ...STATUS, payment: "Bereit melden" } : STATUS; // wie die Turnierliste: ohne Zahlungen heißt die Phase „Bereit melden“
  return (
    <section className="space-y-3" aria-label="Meine Turniere" data-testid="home-my-tournaments">
      <h2 className="lk-abschnitt">Meine Turniere</h2>
      <ul className="lk-liste space-y-2">
        {offen.map((x) => (
          <li key={x.id}>
            <Link href={`/turniere/${x.id}`} className="lk-karte lk-karte-link lk-zeile lk-karte-turnier" data-testid="home-my-tournament">
              <span className="min-w-0 flex-1 basis-48">
                <span className="lk-zeile-name">{x.name}</span>
                <span className="lk-zeile-meta">{tagKurz(x.startsOn)}{x.organizer ? " · Du veranstaltest" : ""}</span>
              </span>
              <span className="lk-pille">{status[x.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Partner({ t }: { t: Translator }) {
  const list = await activeSponsors("sponsor");
  if (list.length === 0) return null;
  return (
    <section className="space-y-2" aria-label={t("home.partners")}>
      <h2 className="lk-abschnitt">{t("home.partners")}</h2>
      <ul className="lk-liste lk-reihe">
        {list.map((s) => (
          <li key={s.id}>
            <a href={`/api/sponsor/${s.id}`} rel="sponsored noopener" target="_blank" className="lk-karte lk-karte-link">
              <span className="lk-titel lk-block">{s.name}</span>
              {s.tagline && <span className="lk-text lk-block">{s.tagline}</span>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Startseite im neuen Look (Schalter look_start_enabled). Dieselben Daten, Zweige und Test-IDs wie die bisherige Seite: Gast, angemeldet, Turnier-Betrieb, Zahlungen AUS. */
export function StartLook({ user, t, aus, nurTurnier }: { user: { id: string; onboardedAt: Date | null } | null; t: Translator; aus: boolean; nurTurnier: boolean }) {
  return (
    <div className="space-y-8">
      {user?.onboardedAt && !nurTurnier && <MyGames userId={user.id} />}
      {user && <MeineTurniere userId={user.id} aus={aus} />}
      <LookHero signedIn={Boolean(user)} nurTurnier={nurTurnier} t={t} />
      <LookSpielarten signedIn={Boolean(user)} aus={aus} nurTurnier={nurTurnier} t={t} />
      <LookSchritte nurTurnier={nurTurnier} />
      {!nurTurnier && (
        <section className="space-y-3">
          <h2 className="lk-abschnitt">{t("home.openRequests")}</h2>
          <BoardSection limit={6} />
        </section>
      )}
      <Partner t={t} />
    </div>
  );
}
