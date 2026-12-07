import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { HALL_DECLINE_FINAL_NOTE, HALL_DECLINE_NEXT } from "@/lib/hall-decline";
import { karteKey } from "@/lib/halle-karte";
import { replyWindow } from "@/lib/hall-reply-view";
import { formatDateTime } from "@/lib/time";
import { getCurrentUser } from "@/server/session";
import { getT } from "@/server/locale";
import { isVenueManager } from "@/server/venue-access-rules";
import { answerHallAction, declineHallAction } from "@/server/matchmaking-actions";
import { listTournamentConfirmations, rentText } from "@/server/tournament-confirm";
import { confirmTournamentVenueAction, declineTournamentVenueFormAction } from "@/server/tournament-confirm-actions";
import { myPendingVenues } from "@/server/venue-approval";
import { meineHallenKalender } from "@/server/venue-calendar";
import { bereichGesperrt } from "@/server/turnier-only";
import { listVenueBookings, listVenuePayouts } from "@/server/venue-reporting";
import { requireVenueManager } from "@/server/venue-session";
import { pendingHallInquiries } from "@/server/veto";
import { lookAn } from "@/server/look-schalter";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { HalleKopf } from "@/app/halle/HalleLook";
import { AnfrageAntwort } from "./AnfrageAntwort";
import { AntwortRahmen, ZusageDialog } from "./Antwort";
import { HallDeclineForm } from "./HallDeclineForm";
import { HalleUebersicht } from "./HalleUebersicht";

/** Titel nur für Betreiber: ohne Zugang zeigt /halle die 404-Seite, und die trägt dann nicht „Meine Halle“ (Backlog 680 c). */
export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUser();
  const betreiber = user ? await isVenueManager(user.id) : false;
  return { title: betreiber ? "Meine Halle" : "Seite nicht gefunden", robots: { index: false } };
}

/**
 * Für Hallenbetreiber: Welche Teams wollen zu welchem Termin in meine Halle? Frei = bestätigen, belegt = ablehnen (mit Grund).
 * 011 M2b: Look unverändert (Umbau mit 013 M6), nur Inhalt und Verhalten; keine Spielernamen und kein Lobby-Link (AC-5, P8).
 */
export default async function HallInquiriesPage({ searchParams }: PageProps<"/halle">) {
  await connection(); // die Restzeit hängt an der aktuellen Zeit (Cache Components)
  const now = new Date();
  const user = await requireVenueManager("/halle");
  const { t } = await getT();
  const erledigtTexte = { aktualisieren: t("halle.liste.aktualisieren"), aktualisiert: t("halle.liste.aktualisiert"), irrtumVor: t("halle.zugang.irrtumVor"), irrtumLink: t("halle.zugang.irrtumLink") };
  // TURNIER_ONLY: Spielanfragen und Hallen-Onboarding sind gesperrt (die Aktionen prüfen das selbst). Sie werden ausgeblendet, damit die Halle nicht in eine Sackgasse klickt; die Zusage zu Turnieren bleibt.
  const ohneSpiele = await bereichGesperrt();
  const inquiries = ohneSpiele ? [] : await pendingHallInquiries(user.id);
  const pendingVenues = await myPendingVenues(user.id); // Hallen-Anfragen ohne Freischaltung (013 v3 AC-31)
  const ohneZeiten = (await meineHallenKalender(user.id)).filter((h) => h.aufAnfrage); // Hallen ohne Öffnungszeiten: "Zeiten auf Anfrage"
  const confirmations = await listTournamentConfirmations(user.id); // Turniere, die auf die Zusage der Halle warten (M5-7b, namenfrei)
  const sp = await searchParams;
  const monat = typeof sp.monat === "string" ? sp.monat : null; // Form prüft venue-reporting; Ungültiges ergibt die Standardansicht
  const [buchungen, auszahlungen] = await Promise.all([listVenueBookings(user.id, { monat, now }), listVenuePayouts(user.id, { monat, now })]); // 011 AC-5, nur eigene Hallen
  const imLook = await lookAn(); // Neuer Look (Paket L6b, Schalter look_start_enabled, Standard AUS): nur der Kopf ändert sich, Inhalte und Formulare sind dieselben Elemente
  return (
    <section className="mx-auto mt-4 max-w-2xl space-y-4" {...(imLook ? { "data-halle": "" } : {})}>
      {imLook ? <HalleKopf titel="Meine Halle" /> : <h1 className="text-2xl font-bold">Meine Halle</h1>}
      <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/halle/kalender" className="underline inline-flex min-h-11 items-center" data-testid="kalender-link">
          Öffnungszeiten und Sperrzeiten
        </Link>
        <Link href="/halle/mitarbeiter" className="underline inline-flex min-h-11 items-center" data-testid="mitarbeiter-link">
          Mitarbeiter
        </Link>
      </p>
      {ohneZeiten.length > 0 && (
        <p className="card text-sm" data-testid="zeiten-aufforderung">
          <strong>Nächster Schritt:</strong> Trage die Öffnungszeiten {ohneZeiten.length === 1 ? `von ${ohneZeiten[0].name}` : "deiner Hallen"} ein. Ohne Zeiten können Spieler die Halle nicht zu festen Zeiten wählen (Zeiten auf Anfrage).{" "}
          <Link href="/halle/kalender" className="underline inline-flex min-h-11 items-center" data-testid="zeiten-link">
            Öffnungszeiten eintragen
          </Link>
        </p>
      )}
      <AntwortRahmen>
      {pendingVenues.map((v) => (
        <p key={v.id} className="card text-sm" data-testid={`venue-${v.status}`}>
          <strong>{v.name}:</strong> {v.status === "requested" ? "Die Anfrage wartet auf Freischaltung. Bis dahin ist die Halle nicht sichtbar und nicht buchbar." : `Die Anfrage wurde abgelehnt: ${v.reason}.${ohneSpiele ? "" : " Nach einer Änderung kannst du sie erneut senden."}`}
          {v.status === "rejected" && !ohneSpiele && (
            <>
              {" "}
              <Link href={`/halle/anfragen?erneut=${v.id}`} className="underline inline-flex min-h-11 items-center" data-testid="venue-resubmit">Erneut anfragen</Link>
            </>
          )}
        </p>
      ))}
      {!ohneSpiele && (
        <>
          <p className="text-sm text-muted">Zwei Teams haben sich auf einen Termin geeinigt. Bestätige, wenn die Halle dann frei ist, oder lehne ab, wenn sie belegt ist. Die Teams wählen danach unter allen freien Hallen.</p>
          {inquiries.length === 0 ? (
            <p className="card text-muted" data-testid="no-inquiries">Keine offenen Anfragen. Wir benachrichtigen dich, sobald ein Team deine Halle anfragt.</p>
          ) : (
            <ul className="space-y-3">
              {inquiries.map((q) => {
                const uid = `${q.matchId}-${q.venueId}`;
                const window = replyWindow(q.deadline, now);
                return (
                  <li key={karteKey(q.matchId, q.venueId, q.round)} className="card space-y-2" data-testid="inquiry">
                    <h2 className="font-semibold">{q.venueName}</h2>
                    <p className="text-sm">
                      <time dateTime={q.startsAt.toISOString()}>{formatDateTime(q.startsAt)} Uhr</time> · {q.durationMin} Minuten
                      <span className="block text-muted">{q.home} gegen {q.away}{q.number ? ` · Spiel #${q.number}` : ""} · {q.players} Spieler</span>
                    </p>
                    {q.deadline && window.state !== "expired" && (
                      <p className="text-sm" data-testid="inquiry-deadline">
                        Antwort bis <time dateTime={q.deadline.toISOString()}>{formatDateTime(q.deadline)} Uhr</time>
                        {window.remainingText ? ` (noch ${window.remainingText})` : ""}
                        {window.state === "soon" && <strong className="ml-2 whitespace-nowrap"><span aria-hidden>⏱</span> Frist läuft bald ab</strong>}
                        <span className="block text-xs text-muted">Stand beim Laden, der Server prüft die Frist. Ohne Antwort gilt die Halle als belegt.</span>
                      </p>
                    )}
                    {window.state === "expired" ? (
                      <p className="text-sm" data-testid="inquiry-expired">
                        <span aria-hidden>■ </span>Die Antwortfrist ist abgelaufen. Die Anfrage gilt als nicht beantwortet.
                      </p>
                    ) : (
                      <AnfrageAntwort
                        frei={answerHallAction.bind(null, q.matchId, q.venueId, true, q.round)}
                        ablehnen={declineHallAction.bind(null, q.matchId, q.venueId, q.round)}
                        uid={uid}
                        labels={erledigtTexte}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {ohneSpiele && confirmations.length === 0 && <p className="card text-muted" data-testid="keine-zusagen">Gerade fehlt für kein Turnier die Zusage deiner Halle.</p>}
      {confirmations.length > 0 && (
        <section className="space-y-3" aria-labelledby="zusage-turniere" data-testid="tournament-confirmations">
          <h2 id="zusage-turniere" className="text-lg font-semibold">Zusage der Halle</h2>
          <p className="text-sm text-muted">Für diese Turniere fehlt die Zusage der Halle. Ohne Zusage wird nichts abgebucht, und das Turnier fällt zur Frist aus. Du sagst ein Turnier im Namen der Halle zu oder lehnst es mit Grund ab.</p>
          <ul className="space-y-3">
            {confirmations.map((c) => (
              <li key={c.tournamentId} className="card space-y-2" data-testid="tournament-confirmation" data-declined={c.declined ? "ja" : undefined}>
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm">
                  {c.startsAt ? `${formatDateTime(c.startsAt)} Uhr · ` : ""}{c.durationMin} Minuten
                  <span className="block text-muted">{c.teams} Teams{c.rentCents !== null ? ` · Hallenmiete ${rentText(c.rentCents)}` : ""} · {c.venueName}</span>
                  {c.due && <span className="block text-xs text-muted">Zusage bis {formatDateTime(c.due)} Uhr, sonst fällt das Turnier aus.</span>}
                </p>
                {c.declined ? (
                  <p className="text-sm" data-testid="tournament-declined-note">
                    <span aria-hidden>■ </span>Du hast dieses Turnier abgelehnt. {HALL_DECLINE_FINAL_NOTE} {HALL_DECLINE_NEXT}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-start gap-2">
                    <ZusageDialog
                      trigger={{ label: "Zusagen", variant: "primary" }}
                      title={`${c.name} zusagen?`}
                      body="Die Zusage ist verbindlich und lässt sich nicht rückgängig machen. Du sagst das Turnier im Namen der Halle zu."
                      confirmLabel="Zusagen"
                      action={confirmTournamentVenueAction.bind(null, c.tournamentId)}
                      erfolg={`Danke, du hast ${c.name} zugesagt.`}
                    />
                    {c.chargesStarted ? (
                      <p className="text-sm text-muted" data-testid="tournament-decline-locked">Die Abbuchung hat begonnen: Ablehnen ist nicht mehr möglich.</p>
                    ) : (
                      <details className="w-full" data-testid="tournament-decline">
                        <summary className="btn btn-ghost ui-focus !min-h-11 !px-4 cursor-pointer list-none text-sm">Turnier ablehnen (Grund angeben)</summary>
                        <div className="mt-2">
                          <HallDeclineForm action={declineTournamentVenueFormAction.bind(null, c.tournamentId)} uid={`t-${c.tournamentId}`} notice={HALL_DECLINE_FINAL_NOTE} erfolg={`${c.name} ist abgelehnt.`} />
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <HalleUebersicht buchungen={buchungen} auszahlungen={auszahlungen} aus={await zahlungenAus()} />
      </AntwortRahmen>
    </section>
  );
}
