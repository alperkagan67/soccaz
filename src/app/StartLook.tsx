import Link from "next/link";
import { getCurrentUser } from "@/server/session";
import { Suspense } from "react";
import { BoardSection } from "@/components/BoardSection";
import { LookHero } from "@/components/look/LookHero";
import { LookSchritte } from "@/components/look/LookSchritte";
import { LookFuss } from "@/components/look/LookFuss";
import { LookTurnierbaum } from "@/components/look/LookTurnierbaum";
import { LookSpielarten } from "@/components/look/LookSpielarten";
import { EINSTIEG_ALT, type SucheEinstieg } from "@/lib/suche-einstieg";
import { MyGames } from "@/components/MyGames";
import type { Translator } from "@/lib/i18n";
import { listBoard } from "@/server/board";
import { activeSponsors } from "@/server/sponsors";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";

const STATUS = { registration: "Anmeldung läuft", payment: "Zahlung läuft", running: "Läuft", finished: "Beendet", cancelled: "Abgesagt" } as const;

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

/** Ladezustand im Look: Karten statt nacktem Text (kein Layoutsprung, keine Bewegung). */
function Laden({ n = 1, hoch = false }: { n?: number; hoch?: boolean }) {
  return (
    <div className="lk-laden" role="status" aria-label="Lädt">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={hoch ? "lk-karte lk-laden-karte lk-laden-hoch" : "lk-karte lk-laden-karte"} />
      ))}
    </div>
  );
}

/** Offene Spiele: bei leerem Brett eine echte Karte mit Knopf, sonst die bisherige Liste. */
async function OffeneLobbys({ t, einstieg }: { t: Translator; einstieg: SucheEinstieg }) {
  const eintraege = await listBoard({}, (await getCurrentUser())?.id ?? null);
  return (
    <section className="space-y-3">
      <h2 className="lk-abschnitt">{t("home.openRequests")}</h2>
      {eintraege.length === 0 ? (
        <div className="lk-karte lk-leer" data-testid="home-no-requests">
          <span className="lk-leer-zahl lk-anzeige" aria-hidden>0</span>
          <div className="lk-leer-inhalt">
            <h3 className="lk-titel">Gerade ist keine Lobby offen</h3>
            <p className="lk-text">{t(einstieg.label === EINSTIEG_ALT.label ? "home.noRequests" : "home.noRequestsSuche")}</p>
            <div className="lk-reihe">
              <Link href={einstieg.href} className="lk-btn lk-btn-leise">{einstieg.label}</Link>
            </div>
          </div>
        </div>
      ) : (
        <BoardSection limit={6} />
      )}
    </section>
  );
}

/** Startseite im neuen Look (Schalter look_start_enabled). Dieselben Daten, Zweige und Test-IDs wie die bisherige Seite: Gast, angemeldet, Turnier-Betrieb, Zahlungen AUS. */
export function StartLook({ user, t, aus, nurTurnier, einstieg = EINSTIEG_ALT }: { user: { id: string; onboardedAt: Date | null; name?: string | null } | null; t: Translator; aus: boolean; nurTurnier: boolean; einstieg?: SucheEinstieg }) {
  return (
    <div className="lk-breit space-y-8">
      {user?.onboardedAt && !nurTurnier && <MyGames userId={user.id} />}
      {user && (
        <Suspense fallback={null}>
          <MeineTurniere userId={user.id} aus={aus} />
        </Suspense>
      )}
      <LookHero signedIn={Boolean(user)} nurTurnier={nurTurnier} t={t} vorname={user?.name?.split(" ")[0]} />
      <LookSpielarten signedIn={Boolean(user)} aus={aus} nurTurnier={nurTurnier} t={t} einstieg={einstieg} />
      <LookTurnierbaum />
      <Suspense fallback={<Laden n={3} hoch />}>
        <LookSchritte nurTurnier={nurTurnier} />
      </Suspense>
      {!nurTurnier && (
        <Suspense fallback={<Laden />}>
          <OffeneLobbys t={t} einstieg={einstieg} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <Partner t={t} />
      </Suspense>
      <Suspense fallback={null}>
        <LookFuss />
      </Suspense>
    </div>
  );
}
