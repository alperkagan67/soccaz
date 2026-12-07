import Link from "next/link";
import { getT } from "@/server/locale";
import { Suspense } from "react";
import { LookFuss } from "@/components/look/LookFuss";
import { LookKachel, LookKopf, LookStatus, LookZeile, type LookStatusTon } from "@/components/look/LookBausteine";
import { TeamColorDot } from "@/components/TeamColor";
import { myTournamentsAsPlayerOrOrganizer } from "@/server/tournaments";
import { listMyTeams } from "@/server/teams";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { EinladungslinkFeld } from "./EinladungslinkFeld";
import { positionAnzeige } from "@/lib/position-anzeige";

const STATUS = { registration: "Anmeldung läuft", payment: "Zahlung läuft", running: "Läuft", finished: "Beendet", cancelled: "Abgesagt" } as const;
const TON: Record<keyof typeof STATUS, LookStatusTon> = { registration: "info", payment: "info", running: "ok", finished: "neutral", cancelled: "neutral" };

/** „2026-12-11“ als „Fr., 11.12.“ (deutsch, nie die Rohform). */
const tagKurz = (iso: string): string => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

/**
 * Turnier-Variante von /app (TURNIER_ONLY) im neuen Look: nur „Meine Turniere“ und „Meine Teams“, keine Spiele, Herausforderungen und Spielarten.
 * Eine Hauptaktion in der Stand-Karte: zu den Turnieren. Wer noch in keinem Team ist, hat zwei gleichwertige Wege: Team gründen oder Einladungslink einfügen.
 */
export async function TurnierDashboardLook({ user }: { user: { id: string; name: string; position: string | null; city: string | null } }) {
  const [turniere, teams, aus] = await Promise.all([myTournamentsAsPlayerOrOrganizer(user.id), listMyTeams(user.id), zahlungenAus()]);
  const status = aus ? { ...STATUS, payment: "Bereit melden" } : STATUS; // wie die Turnierliste: ohne Zahlungen heißt die Phase „Bereit melden“
  const firstName = user.name.split(" ")[0];
  const { t } = await getT();
  const offen = turniere.filter((t) => t.status !== "finished" && t.status !== "cancelled").length;
  return (
    <div className="space-y-6">
      <LookKopf
        titel={`Hey ${firstName}`}
        meta={[positionAnzeige(user.position), user.city].filter(Boolean).join(" · ")}
        aktion={{ label: "Zu den Turnieren", href: "/turniere" }}
        stand={
          <p className="lk-stand-zeile" data-testid="turnier-stand">
            {turniere.length === 0 ? "Du bist noch in keinem Turnier." : offen > 0 ? `Du bist in ${offen} laufenden oder kommenden Turnier${offen === 1 ? "" : "en"}.` : "Deine Turniere sind beendet."}
          </p>
        }
      />

      <section className="space-y-3" aria-label="Meine Turniere" data-testid="my-tournaments">
        <h2 className="lk-abschnitt">Meine Turniere</h2>
        {turniere.length === 0 ? (
          <p className="lk-karte lk-text">Noch kein Turnier. Auf der Turnierseite meldet der Captain sein Team an, danach trittst du dem Kader bei.</p>
        ) : (
          <ul className="lk-liste space-y-2">
            {turniere.map((t) => (
              <li key={t.id}>
                <LookZeile href={`/turniere/${t.id}`} testId="my-tournament" titel={t.name} meta={`${tagKurz(t.startsOn)}${t.organizer ? " · Du veranstaltest" : ""}`} status={<LookStatus ton={TON[t.status]} label={status[t.status]} />} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="lk-abschnitt-zeile">
          <h2 className="lk-abschnitt">Meine Teams</h2>
          {teams.length > 0 && <Link href="/app/teams/neu" className="lk-btn lk-btn-leise lk-btn-klein">{t("home.createTeam")}</Link>}
        </div>
        {teams.length === 0 ? (
          <div className="lk-raster lk-raster-2" data-testid="first-steps">
            <div className="lk-karte lk-wegkarte" data-testid="weg-team-gruenden">
              <h3 className="lk-titel">{t("home.createTeam")}</h3>
              <p className="lk-text">Du gründest das Team und lädst deine Mitspieler per Link ein.</p>
              <p className="lk-text">Danach meldest du das Team zu einem Turnier an.</p>
              <div className="lk-reihe lk-wegkarte-unten">
                <Link href="/app/teams/neu" className="lk-btn lk-btn-leise">{t("home.createTeam")}</Link>
              </div>
            </div>
            <div className="lk-karte lk-wegkarte" data-testid="weg-einladungslink">
              <h3 className="lk-titel">Ich habe einen Einladungslink</h3>
              <EinladungslinkFeld appUrl={process.env.APP_URL ?? null} className="lk-wegkarte-form" labelClassName="lk-text lk-block" feldClassName="lk-eingabe" knopfClassName="lk-btn lk-btn-leise" hinweisClassName="lk-text" fehlerClassName="lk-fehler" />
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
                  status={<span className="lk-pille">{t.role === "player" ? "Spieler" : "Captain"}</span>}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav aria-label="Schnellzugriff" className="lk-raster lk-kacheln lk-kacheln-3">
        <LookKachel href={`/spieler/${user.id}`}>Mein Profil</LookKachel>
        <LookKachel href="/app/einstellungen">Einstellungen</LookKachel>
        <LookKachel href="/hilfe">Hilfe</LookKachel>
      </nav>
      <Suspense fallback={null}>
        <LookFuss />
      </Suspense>
    </div>
  );
}
