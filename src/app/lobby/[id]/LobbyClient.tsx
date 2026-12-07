"use client";

import { RUECKBUCHUNG_ZUSATZ_DE } from "@/lib/rueckbuchung-zusatz";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useHydrated } from "@/components/useHydrated";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/i18n";
import { hallenNachStadt } from "@/lib/spielort";
import {
  assignSubstituteAction,
  unassignParticipantAction,
  cancelMatchAction,
  joinAsSubstituteAction,
  joinLobbyAction,
  leaveLobbyAction,
  removeParticipantAction,
  setReadyAction,
  setVenueAction,
} from "@/server/actions";
import { countdownText } from "@/lib/lobby-rules";
import { formatEuro } from "@/lib/money";
import { ZP, betragszeile } from "@/lib/zahlungspflicht-texte";
import { AuthorizeButton } from "./AuthorizeButton";
import { CardForm } from "./CardForm";
import type { LobbyAktion } from "@/lib/lobby-stand";
import { lobbyFehlerFall } from "@/lib/lobby-fehler";
import { GESPERRT_KLASSEN } from "@/lib/gesperrt-klassen";

type Result = { error?: string; needsTopupCents?: number } | undefined;

/** Führt eine Server-Aktion aus und zeigt einen Fehler an. Die Seite wird danach vom Server neu geladen. */
function useRun() {
  const [state, setState] = useState<{ error?: string; needsTopupCents?: number }>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>) => {
    setState({});
    start(async () => {
      const result = await fn();
      setState({ error: result?.error, needsTopupCents: result?.needsTopupCents });
    });
  };
  return { error: state.error, needsTopupCents: state.needsTopupCents, pending, run };
}

function ErrorText({ message, id }: { message?: string; id?: string }) {
  return message ? <p className="error" role="alert" id={id}>{message}</p> : null;
}

/** `trenner`: der Trenner " · " gehört zum Text und erscheint nur, wenn es einen gibt (sonst bliebe er allein am Zeilenende stehen). */
export function Countdown({ startsAtIso, trenner = false }: { startsAtIso: string; trenner?: boolean }) {
  const [text, setText] = useState<string>();
  useEffect(() => {
    const update = () => setText(countdownText(new Date(startsAtIso).getTime() - Date.now()));
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, [startsAtIso]);
  if (!text) return null;
  return <span suppressHydrationWarning>{trenner ? " · " : ""}<span className="text-ink">{text}</span></span>;
}

type MyActionsProps = {
  /** Zahlungen AUS: kein Kartenhinweis beim Beitreten */
  aus?: boolean;
  /** Grund, aus dem „Bereit“ abgelehnt würde (server/lobby.ts, bereitStand). Sperrt nur das Bereit-Werden, nie das Zurücknehmen. */
  sperre?: string | null;
  /** Verlangt der Server vor „Bereit“ eine Karte? (bereitStand; bei Preis 0 nicht). */
  karteNoetig?: boolean;
  /** Kartenzahlung pausiert (lobbyPause): Wer zurücknimmt, kann erst danach wieder bereit werden. */
  pausiert?: boolean;
  /** Noch keine Halle: die Karte ist dann nicht der nächste Schritt, nur schon möglich. */
  halleFehlt?: boolean;
  matchId: string;
  mode: "participant" | "join" | "substitute" | "full" | "guest" | "none";
  ready: boolean;
  hasTeam: boolean;
  /** Die EINE Hauptaktion der Lobby (lobbyStand): nur ihr Knopf ist btn-primary, alle anderen sind ruhig (AC-30). */
  main?: LobbyAktion;
  /** Nur gesetzt, wenn Zahlungen eingeschaltet sind. */
  /** Wie viele Spieler des eigenen Teams haben schon bezahlt? Bereit geht erst, wenn alle bezahlt haben. */
  /** Nur im Kartenmodell (Schalter card_payments_enabled EIN): Karte hinterlegen, Vertrag 012. */
  card?: { ready: boolean; mandateText: string; fake: boolean; priceCents: number | null; estimateCents: number | null; estimateFixed: boolean; stored: { brand: string | null; last4: string } | null; waitlist?: boolean; feldFest?: boolean; canLeave?: boolean; gedeckt?: boolean; freigabeNoetig?: boolean; failure?: { text: string; until: string | null; expired: boolean; authorize?: boolean } | null } | null;
};

// Gesperrt sieht gesperrt aus: ohne Füllung, gedämpfte Schrift, gestrichelter Rand (Schrift ≥ 4,5:1; reine Deckkraft reichte dafür nicht). Gleiche Klassen in CardForm.
const GESPERRT = GESPERRT_KLASSEN;

export function MyActions({ matchId, mode, ready, hasTeam, main = null, card, aus = false, halleFehlt = false, sperre = null, karteNoetig = true, pausiert = false }: MyActionsProps) {
  const { error, pending, run } = useRun();
  const busy = pending ? "opacity-60" : "";
  // Backlog 363: Knopf gesperrt, ruhig, mit genau einem Grund (Serverregel; fehlt nur die Karte, der Verweis auf das Formular darüber)
  const grund = ready ? null : (sperre ?? (karteNoetig && card && !card.ready ? "Erst Karte hinterlegen, siehe oben." : null));
  const fall = card?.failure ? lobbyFehlerFall(card.failure) : null;
  const payable = Boolean(card) && card?.priceCents != null && card.priceCents > 0; // Zahlungspflicht nur im Kartenmodell UND bei einem Preis > 0: kostenlos (0) und noch kein Preis (null) bekommen den schlichten Text, nie die Formel

  return (
    <div className="card space-y-3">
      {mode === "participant" && (
        <>
          {hasTeam ? (
            <>
              {card?.failure && (
                <div className="space-y-3" data-testid="charge-failed">
                  <div role="alert" className="space-y-1">
                    <p className="font-semibold">Abbuchung fehlgeschlagen</p>
                    <p className="text-sm" data-testid="charge-failed-reason">{card.failure.text}</p>
                  </div>
                  {/* EIN nächster Schritt je Fall (lobby-fehler.ts): abgelaufen = keiner (nur der ruhige Link „Andere Spiele suchen“, keine Hauptaktion), Freigabe = Freigabe-Knopf (andere Karte nur eingeklappt), sonst Karte ändern */}
                  {fall === "abgelaufen" && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted" data-testid="charge-failed-expired">Das Zeitfenster ist abgelaufen. Das Spiel wird abgesagt, alle bekommen ihr Geld zurück. {RUECKBUCHUNG_ZUSATZ_DE}</p>
                      {/* ruhiger Ausweg (Ghost, KEINE zweite Hauptaktion; „Dein Stand“ bleibt ohne Aktion): Pilot-P2, Lauf 2 P2-7 */}
                      <Link href="/suche" className="btn btn-ghost" data-testid="charge-failed-search">Andere Spiele suchen</Link>
                    </div>
                  )}
                  {fall === "freigabe" && (
                    <div className="space-y-3" data-testid="authorize-section">
                      <p className="text-sm">Gib sie hier frei{card.failure.until ? ` (${card.failure.until})` : ""}.</p> {/* der Grund ("Die Bank braucht deine Freigabe der Zahlung.") steht schon oben in charge-failed-reason: nicht zweimal */}
                      <AuthorizeButton matchId={matchId} fake={card.fake} quiet={main !== "freigeben"} />
                      <details className="group" data-testid="charge-failed-other-card">
                        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold underline">
                          <span>Stattdessen eine andere Karte hinterlegen</span>
                          <span aria-hidden="true" className="group-open:hidden">+</span>
                          <span aria-hidden="true" className="hidden group-open:inline">−</span>
                        </summary>
                        <div className="pt-3">
                          <CardForm matchId={matchId} mandateText={card.mandateText} fake={card.fake} stored={null} change quiet />
                        </div>
                      </details>
                    </div>
                  )}
                  {fall === "karte" && (
                    <>
                      <p className="text-sm text-muted">Ändere deine Karte, damit die Zahlung klappt.{card.failure.until ? ` Du hast ${card.failure.until} Zeit.` : ""}</p>
                      <CardForm matchId={matchId} mandateText={card.mandateText} fake={card.fake} stored={null} change quiet={main !== "karte"} />
                    </>
                  )}
                  {/* Reihenfolge Status, Knopf, Folgen: der Hauptknopf bleibt in der ersten Ansicht (390x844) */}
                  {fall !== "abgelaufen" && <p className="text-sm text-muted" data-testid="charge-failed-folgen">Klappt die Zahlung nicht rechtzeitig, wird das Spiel abgesagt und alle bekommen ihr Geld zurück. {RUECKBUCHUNG_ZUSATZ_DE}</p>}
                </div>
              )}
              {card && !card.ready && !card.failure && (
                <>
                  <p className="text-sm text-muted" data-testid="card-hint">
                    {payable ? <>{halleFehlt ? "Schon jetzt möglich: " : ""}Karte hinterlegen. {betragszeile(card.estimateCents != null ? formatEuro(card.estimateCents) : null, card.estimateFixed)} Bis dahin wird nichts abgebucht.</> : card.priceCents === 0 ? ZP.gameFree : ZP.priceUnknown}
                  </p>
                  <CardForm matchId={matchId} mandateText={card.mandateText} fake={card.fake} stored={card.stored} quiet={main !== "karte"} showMinHint={payable} />
                </>
              )}
              {card?.freigabeNoetig && (
                <div className="space-y-3" data-testid="uebernahme-freigabe-section">
                  <p className="font-semibold">Zahlung freigeben</p>
                  <p className="text-sm">Deine Bank braucht noch deine Freigabe für den Anteil, den du übernommen hast.</p>
                  <AuthorizeButton matchId={matchId} fake={card.fake} quiet={main !== "freigeben"} />
                </div>
              )}
              {card?.gedeckt && <p className="text-sm text-accent-fg" data-testid="card-covered-text">Dein Anteil wird übernommen. Du kannst dich bereit melden, ohne selbst eine Karte zu hinterlegen.</p>}
              {card?.ready && !card.gedeckt && <p className="text-sm text-accent-fg" data-testid="card-ready-text">Deine Karte ist hinterlegt.{payable ? " Dein Anteil wird zur Frist abgebucht." : ""}</p>}
              {!card?.failure && (
                <>
                <button
                  className={`btn w-full ${!ready && !grund && main === "bereit" ? "btn-primary" : "btn-ghost"} ${grund ? GESPERRT : ""} ${busy}`}
                  disabled={pending || Boolean(grund)}
                  aria-describedby={grund ? "bereit-grund" : ready && pausiert ? "ruecknahme-hinweis" : undefined}
                  onClick={() => run(() => setReadyAction(matchId, !ready))}
                >
                  {ready ? ZP.gameNotReady : payable ? ZP.gameReady : ZP.gameReadyFree}
                </button>
                {grund && <p id="bereit-grund" className="text-sm text-muted" data-testid="bereit-grund">{grund}</p>}
                {ready && pausiert && <p id="ruecknahme-hinweis" className="text-sm text-muted" data-testid="ruecknahme-hinweis">Wenn du zurücknimmst, kannst du erst wieder bereit werden, wenn die Bezahlung wieder läuft.</p>}
                {!ready && payable && <p className="text-sm text-muted" data-testid="ready-amount">{betragszeile(card?.estimateCents != null ? formatEuro(card.estimateCents) : null, Boolean(card?.estimateFixed))}</p>}
                </>
              )}
            </>
          ) : (
            <>
              {!(card?.waitlist && card.feldFest) && <p className="text-sm text-muted">Du wartest auf die Zuweisung durch einen Captain.</p>}
              {/* Warteliste (Entscheid 04.12.): keine Karte nötig, nach der Abbuchung steht das Feld fest und es rückt niemand nach. ENTWURF, Rechtsprüfung wie die übrigen Bezahltexte. */}
              {payable && card?.waitlist && (
                <p className="text-sm text-muted" data-testid="waitlist-card-hint">
                  {card.feldFest
                    ? "Das Feld steht fest: Die Plätze sind vergeben und abgebucht. Du hattest keinen Platz, es wird nichts abgebucht, und es rückt niemand mehr nach."
                    : `Wird dir ein Platz zugewiesen, hinterlegst du danach deine Karte. ${card.canLeave !== false ? "Bis zur Abbuchung kannst du dich abmelden. " : ""}Ab der Abbuchung steht das Feld fest: Dann rückt niemand mehr nach, und du bekommst Bescheid.`}
                </p>
              )}
            </>
          )}
          {(hasTeam || card?.canLeave !== false) && (
            <button className={`btn btn-ghost w-full ${busy}`} disabled={pending} onClick={() => confirm("Wirklich abmelden?") && run(() => leaveLobbyAction(matchId))}>
              Abmelden
            </button>
          )}
        </>
      )}
      {mode === "join" && (
        <button className={`btn ${main === "beitreten" ? "btn-primary" : "btn-ghost"} w-full ${busy}`} disabled={pending} onClick={() => run(() => joinLobbyAction(matchId))}>
          Dem Spiel beitreten
        </button>
      )}
      {mode === "join" && !aus && (
        <p className="text-sm text-muted" data-testid="join-hint">{ZP.hintLater}</p>
      )}
      {mode === "substitute" && (
        <>
          <p className="text-sm text-muted">Dir fehlt ein Team? Spring ein: Du wirst Spieler des Teams, das noch Platz hat (der Captain kann dich wieder entfernen). Geht das gerade nicht, wartest du, bis ein Captain dich zuweist.</p>
          <button className={`btn ${main === "ersatz" ? "btn-primary" : "btn-ghost"} w-full ${busy}`} disabled={pending} onClick={() => run(() => joinAsSubstituteAction(matchId))}>
            Als Einspringer beitreten
          </button>
        </>
      )}
      {mode === "full" && <p className="text-sm text-muted">Dein Team ist voll (5 Spieler plus 1 Ersatz).</p>}
      {mode === "guest" && <p className="text-sm text-muted">Melde dich an, um mitzuspielen.</p>}
      {mode === "none" && <p className="text-sm text-muted">Dieses Spiel nimmt keine weiteren Spieler auf.</p>}
      <ErrorText message={error} />
    </div>
  );
}

export function VenueForm({ matchId, venue, hallen, spielstadt = null, fokus = false, locale = DEFAULT_LOCALE }: { matchId: string; venue: string; hallen: { id: string; name: string; city: string }[]; spielstadt?: string | null; fokus?: boolean; locale?: Locale }) {
  const t = translator(locale);
  const { error, pending, run } = useRun();
  // Backlog 569: „Spielort ändern“ (?ort=1) landet im Ortsfeld, wie der Link „Spielort festlegen"
  useEffect(() => {
    if (!fokus) return;
    const feld = document.getElementById("venue");
    feld?.scrollIntoView({ block: "center" });
    feld?.focus();
  }, [fokus]);
  // Fehler (z. B. „Wähle eine Halle.“): der Fokus geht zurück ins Feld, nicht auf die Seite (Erstnutzer 569)
  useEffect(() => {
    if (!error) return;
    document.getElementById("venue")?.focus();
  }, [error]);
  const hydrated = useHydrated(); // Klick vor der Hydration wäre ein GET mit dem Feld in der Adresse
  // 569: der Spielort ist eine Halle aus der Liste; ein alter Freitext-Ort bleibt lesbar ("Bisher"), ist aber keine Auswahl
  const gruppen = hallenNachStadt(hallen, spielstadt);
  const idZu = (name: string) => hallen.find((h) => h.name === name)?.id ?? "";
  const [value, setValue] = useState(idZu(venue));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  // Änderungen des anderen Team-Admins live übernehmen, solange hier nicht getippt wird
  const [seenVenue, setSeenVenue] = useState(venue);
  if (venue !== seenVenue) {
    setSeenVenue(venue);
    if (!dirty) setValue(idZu(venue));
  }

  return (
    <form
      method="post"
      aria-busy={!hydrated || undefined}
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(null);
        run(async () => {
          const result = await setVenueAction(matchId, value);
          if (!result?.error) {
            setSaved("Gespeichert.");
            setDirty(false);
          }
          return result;
        });
      }}
    >
      <label className="label" htmlFor="venue">{t("spielort.labelHalle")}</label>
      <div className="flex gap-2">
        <select id="venue" value={value} onChange={(e) => { setValue(e.target.value); setDirty(true); }} className="field scroll-mt-36" data-testid="venue-select" aria-invalid={error ? true : undefined} aria-describedby={error ? "venue-fehler" : undefined}>
          <option value="" disabled>{venue && !idZu(venue) ? t("spielort.bisher", { name: venue }) : t("spielort.halleWaehlen")}</option>
          {gruppen.eigene.length > 0 && (
            <optgroup label={t("spielort.eigeneStadt", { stadt: spielstadt ?? "" })}>
              {gruppen.eigene.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </optgroup>
          )}
          {gruppen.andere.map((g) => (
            <optgroup key={g.city} label={gruppen.eigene.length > 0 ? `${t("spielort.andereStaedte")}: ${g.city}` : g.city}>
              {g.hallen.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </optgroup>
          ))}
        </select>
        <button className="btn btn-ghost" disabled={pending || !hydrated} data-testid="venue-save">{pending ? "…" : "Speichern"}</button>
      </div>
      <p className="text-sm text-muted" data-testid="halle-fehlt">{t("spielort.fehlt")} <Link href="/hallen" className="inline-flex min-h-11 items-center underline">{t("spielort.fehltLink")}</Link></p>
      {saved && !error && <p className="text-sm text-accent-fg" role="status">{saved}</p>}
      <ErrorText message={error} id="venue-fehler" />
    </form>
  );
}

export function ParticipantActions({
  matchId,
  userId,
  canRemove,
  assignTo,
  canUnassign = false,
}: {
  matchId: string;
  userId: string;
  canRemove: boolean;
  assignTo: { teamId: string; name: string }[];
  canUnassign?: boolean;
}) {
  const { error, pending, run } = useRun();
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {assignTo.map((t) => (
        <button key={t.teamId} className="btn btn-ghost text-sm" disabled={pending} onClick={() => run(() => assignSubstituteAction(matchId, userId, t.teamId))}>
          Zu {t.name}
        </button>
      ))}
      {canUnassign && (
        <button className="btn btn-ghost text-sm" disabled={pending} onClick={() => run(() => unassignParticipantAction(matchId, userId))}>
          In den Wartebereich
        </button>
      )}
      {canRemove && (
        <button className="btn btn-danger text-sm" disabled={pending} aria-label="Spieler entfernen" onClick={() => confirm("Spieler entfernen?") && run(() => removeParticipantAction(matchId, userId))}>
          Entfernen
        </button>
      )}
      <ErrorText message={error} />
    </span>
  );
}

export function CancelForm({ matchId }: { matchId: string }) {
  const { error, pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  if (!open) {
    return <button className="btn btn-danger w-full" onClick={() => setOpen(true)}>Spiel absagen</button>;
  }
  return (
    <form
      method="post"
      className="card space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => cancelMatchAction(matchId, reason));
      }}
    >
      <label className="label" htmlFor="reason">Grund der Absage (alle Teilnehmer sehen ihn)</label>
      <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} required minLength={3} className="field" />
      <div className="flex gap-2">
        <button className="btn btn-danger flex-1" disabled={pending}>{pending ? "Bitte warten…" : "Endgültig absagen"}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Zurück</button>
      </div>
      <ErrorText message={error} />
    </form>
  );
}
