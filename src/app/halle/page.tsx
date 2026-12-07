import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { karteKey } from "@/lib/halle-karte";
import { replyWindow } from "@/lib/hall-reply-view";
import { formatEuro } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { getCurrentUser } from "@/server/session";
import { getT } from "@/server/locale";
import { isVenueManager } from "@/server/venue-access-rules";
import { answerHallAction, declineHallAction } from "@/server/matchmaking-actions";
import { listTournamentConfirmations } from "@/server/tournament-confirm";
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
  const { t } = await getT();
  const user = await getCurrentUser();
  const betreiber = user ? await isVenueManager(user.id) : false;
  return { title: betreiber ? t("halle.anfr.title") : t("halle.anfr.nichtGefunden"), robots: { index: false } };
}

/**
 * Für Hallenbetreiber: Welche Teams wollen zu welchem Termin in meine Halle? Frei = bestätigen, belegt = ablehnen (mit Grund).
 * 011 M2b: Look unverändert (Umbau mit 013 M6), nur Inhalt und Verhalten; keine Spielernamen und kein Lobby-Link (AC-5, P8).
 */
export default async function HallInquiriesPage({ searchParams }: PageProps<"/halle">) {
  await connection(); // die Restzeit hängt an der aktuellen Zeit (Cache Components)
  const now = new Date();
  const user = await requireVenueManager("/halle");
  const { t, locale } = await getT();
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
      {imLook ? <HalleKopf titel={t("halle.anfr.title")} /> : <h1 className="text-2xl font-bold">{t("halle.anfr.title")}</h1>}
      <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/halle/kalender" className="underline inline-flex min-h-11 items-center" data-testid="kalender-link">
          {t("halle.anfr.kalenderLink")}
        </Link>
        <Link href="/halle/mitarbeiter" className="underline inline-flex min-h-11 items-center" data-testid="mitarbeiter-link">
          {t("halle.mitarbeiter.title")}
        </Link>
      </p>
      {ohneZeiten.length > 0 && (
        <p className="card text-sm" data-testid="zeiten-aufforderung">
          <strong>{t("halle.anfr.zeiten.schritt")}</strong> {t("halle.anfr.zeiten.text", { wer: ohneZeiten.length === 1 ? t("halle.anfr.zeiten.von", { name: ohneZeiten[0].name }) : t("halle.anfr.zeiten.deiner") })}{" "}
          <Link href="/halle/kalender" className="underline inline-flex min-h-11 items-center" data-testid="zeiten-link">
            {t("halle.anfr.zeiten.link")}
          </Link>
        </p>
      )}
      <AntwortRahmen>
      {pendingVenues.map((v) => (
        <p key={v.id} className="card text-sm" data-testid={`venue-${v.status}`}>
          <strong>{v.name}:</strong> {v.status === "requested" ? t("halle.anfr.venue.requested") : t("halle.anfr.venue.rejected", { reason: v.reason ?? "", erneut: ohneSpiele ? "" : t("halle.anfr.venue.erneutHinweis") })}
          {v.status === "rejected" && !ohneSpiele && (
            <>
              {" "}
              <Link href={`/halle/anfragen?erneut=${v.id}`} className="underline inline-flex min-h-11 items-center" data-testid="venue-resubmit">{t("halle.anfr.venue.erneut")}</Link>
            </>
          )}
        </p>
      ))}
      {!ohneSpiele && (
        <>
          <p className="text-sm text-muted">{t("halle.anfr.lead")}</p>
          {inquiries.length === 0 ? (
            <p className="card text-muted" data-testid="no-inquiries">{t("halle.anfr.keine")}</p>
          ) : (
            <ul className="space-y-3">
              {inquiries.map((q) => {
                const uid = `${q.matchId}-${q.venueId}`;
                const window = replyWindow(q.deadline, now, locale);
                return (
                  <li key={karteKey(q.matchId, q.venueId, q.round)} className="card space-y-2" data-testid="inquiry">
                    <h2 className="font-semibold">{q.venueName}</h2>
                    <p className="text-sm">
                      <time dateTime={q.startsAt.toISOString()}>{t("halle.uebersicht.uhr", { zeit: formatDateTime(q.startsAt, locale) })}</time> · {t("halle.uebersicht.minuten", { n: q.durationMin })}
                      <span className="block text-muted">{t("halle.anfr.gegen", { home: q.home, away: q.away })}{q.number ? t("halle.anfr.spielNr", { n: q.number }) : ""} · {t(q.players === 1 ? "halle.uebersicht.einSpieler" : "halle.uebersicht.spieler", { n: q.players })}</span>
                    </p>
                    {q.deadline && window.state !== "expired" && (
                      <p className="text-sm" data-testid="inquiry-deadline">
                        {t("halle.anfr.antwortBis")}<time dateTime={q.deadline.toISOString()}>{t("halle.uebersicht.uhr", { zeit: formatDateTime(q.deadline, locale) })}</time>
                        {window.remainingText ? t("halle.anfr.noch", { rest: window.remainingText }) : ""}
                        {window.state === "soon" && <strong className="ml-2 whitespace-nowrap"><span aria-hidden>⏱</span> {t("halle.anfr.bald")}</strong>}
                        <span className="block text-xs text-muted">{t("halle.anfr.stand")}</span>
                      </p>
                    )}
                    {window.state === "expired" ? (
                      <p className="text-sm" data-testid="inquiry-expired">
                        <span aria-hidden>■ </span>{t("halle.anfr.abgelaufen")}
                      </p>
                    ) : (
                      <AnfrageAntwort
                        frei={answerHallAction.bind(null, q.matchId, q.venueId, true, q.round)}
                        ablehnen={declineHallAction.bind(null, q.matchId, q.venueId, q.round)}
                        uid={uid}
                        labels={erledigtTexte}
                        locale={locale}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {ohneSpiele && confirmations.length === 0 && <p className="card text-muted" data-testid="keine-zusagen">{t("halle.anfr.keineZusagen")}</p>}
      {confirmations.length > 0 && (
        <section className="space-y-3" aria-labelledby="zusage-turniere" data-testid="tournament-confirmations">
          <h2 id="zusage-turniere" className="text-lg font-semibold">{t("halle.anfr.zusage.titel")}</h2>
          <p className="text-sm text-muted">{t("halle.anfr.zusage.lead")}</p>
          <ul className="space-y-3">
            {confirmations.map((c) => (
              <li key={c.tournamentId} className="card space-y-2" data-testid="tournament-confirmation" data-declined={c.declined ? "ja" : undefined}>
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm">
                  {c.startsAt ? `${t("halle.uebersicht.uhr", { zeit: formatDateTime(c.startsAt, locale) })} · ` : ""}{t("halle.uebersicht.minuten", { n: c.durationMin })}
                  <span className="block text-muted">{t(c.teams === 1 ? "halle.uebersicht.team" : "halle.uebersicht.teams", { n: c.teams })}{c.rentCents !== null ? ` · ${t("halle.uebersicht.miete", { betrag: formatEuro(c.rentCents, locale) })}` : ""} · {c.venueName}</span>
                  {c.due && <span className="block text-xs text-muted">{t("halle.anfr.zusage.bis", { zeit: formatDateTime(c.due, locale) })}</span>}
                </p>
                {c.declined ? (
                  <p className="text-sm" data-testid="tournament-declined-note">
                    <span aria-hidden>■ </span>{t("halle.anfr.zusage.abgelehnt")} {t("halle.ablehnen.endgueltig")} {t("halle.ablehnen.naechster")}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-start gap-2">
                    <ZusageDialog
                      trigger={{ label: t("halle.anfr.zusage.knopf"), variant: "primary" }}
                      title={t("halle.anfr.zusage.frage", { name: c.name })}
                      body={t("halle.anfr.zusage.body")}
                      confirmLabel={t("halle.anfr.zusage.knopf")}
                      cancelLabel={t("ui.cancel")}
                      action={confirmTournamentVenueAction.bind(null, c.tournamentId)}
                      erfolg={t("halle.anfr.zusage.danke", { name: c.name })}
                    />
                    {c.chargesStarted ? (
                      <p className="text-sm text-muted" data-testid="tournament-decline-locked">{t("halle.anfr.zusage.gesperrt")}</p>
                    ) : (
                      <details className="w-full" data-testid="tournament-decline">
                        <summary className="btn btn-ghost ui-focus !min-h-11 !px-4 cursor-pointer list-none text-sm">{t("halle.anfr.zusage.ablehnen")}</summary>
                        <div className="mt-2">
                          <HallDeclineForm action={declineTournamentVenueFormAction.bind(null, c.tournamentId)} uid={`t-${c.tournamentId}`} notice={t("halle.ablehnen.endgueltig")} erfolg={t("halle.anfr.zusage.istAbgelehnt", { name: c.name })} locale={locale} />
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
