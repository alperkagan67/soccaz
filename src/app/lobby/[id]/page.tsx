import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDateTime, formatTime, toBerlinInputValue } from "@/lib/time";
import { formatEuro } from "@/lib/money";
import { bereitSoll, hasFreeSlot, mindestJeTeam } from "@/lib/lobby-rules";
import { lobbyFrist } from "@/server/scheduled";
import { ShareLink } from "@/components/ShareLink";
import { ActionButton } from "@/components/ActionButton";
import { regenerateGameInviteAction, revokeGameInviteAction } from "@/server/privategame-actions";
import { PrivateTools } from "./PrivateTools";
import { getGameInviteToken } from "@/server/privategame";
import { headers } from "next/headers";
import { db } from "@/db";
import { absagegrundFuerBetrachter } from "@/server/payments/hat-gezahlt";
import { getCurrentUser } from "@/server/session";
import { CardLight, CardLightLegend, lightFor, LightLegend, PlayerLight } from "@/components/PlayerLight";
import { zahlungenAus } from "@/server/zahlungen-aus";
import { kartenhinweisAus } from "@/lib/zahlungen-aus";
import { fakeCardAllowed } from "@/server/payments/mode";
import { getCoverView } from "@/server/payments/cover-view";
import { MIN_CHARGE_CENTS } from "@/server/payments/charge-run";
import { DEFAULT_LOCALE, translate } from "@/lib/i18n";
import { cardModeActive, hasChargeRows, isDeadlineModel } from "@/server/wallet";
import { cardPaymentsEnabled } from "@/server/settings";
import { cardView, karteGefragt } from "@/lib/card-view";
import { getCardDisplays, getStoredCardDisplay, getTeamCardsReady } from "@/server/payments/card-status";
import { waitingMayLeave } from "@/server/payments/substitute";
import { hasOpenAuthorization } from "@/server/payments/authorize";
import { audienceFor, canSeeAnyStatus } from "@/lib/card-visibility";
import { chargeFailureText } from "@/lib/charge-failure-text";
import { graceText } from "@/lib/grace";
import { lobbySicht, personRef } from "@/lib/lobby-namen";
import { GESPERRT_KLASSEN } from "@/lib/gesperrt-klassen";
import { lobbyStand, mainTermOption } from "@/lib/lobby-stand";
import { istZahlungspflichtig, preisZustand } from "@/lib/zahlungspflicht";
import { grundUnterKnopf, LOBBY_PAUSE_TEXT, lobbyPause } from "@/lib/lobby-pause";
import { lobbyBleibtOffen, lobbyFehlerFall } from "@/lib/lobby-fehler";
import { isVenueManager } from "@/server/venue-access-rules";
import { MANDATE_TEXT } from "@/server/payments/card-setup";
import { expectedScore } from "@/lib/elo";
import { bereitStand, bestaetigungsStand, canViewLobby, getLobby, ortEingetragenVon, ortNeuBestaetigen } from "@/server/lobby";
import { getT } from "@/server/locale";
import { hallenFuerAuswahl, spielstadtVon } from "@/server/venues";
import { KeinZugang } from "./KeinZugang";
import { getScheduling } from "@/server/scheduling";
import { getHallCheck, getVeto } from "@/server/veto";
import { ChallengePanel } from "./ChallengePanel";
import { VenueBox } from "./VenueBox";
import { FinalConfirm } from "./FinalConfirm";
import { InviteBox } from "@/app/teams/[slug]/InviteBox";
import { VetoPanel } from "./VetoPanel";
import { Steps, type StepDecision } from "./Steps";
import { windowSlots } from "@/lib/matchmaking";
import { SchedulingPanel } from "./SchedulingPanel";
import { PrivateHallSection } from "./PrivateHallSection";
import { LiveIndicator } from "@/components/LiveIndicator";
import { CancelForm, Countdown, MyActions, ParticipantActions, VenueForm } from "./LobbyClient";
import { hatSpielort, privatspielPanelSichtbar } from "@/lib/spielort";
import { lookAn } from "@/server/look-schalter";
import { LobbyKopf, LobbyStand, STATUS_TON_LOBBY } from "./LobbyLook";
import { LobbyAktionsleiste } from "./LobbyAktionsleiste";
import { lobbyLeiste } from "@/lib/lobby-hauptaktion";
import { PHASE_LABEL } from "@/lib/lobby-phase";
import { AbsageNachAbbuchung } from "./AbsageNachAbbuchung";
import { isOwner } from "@/lib/roles";
import { CoverButton, CoverCoveringCard, ReleaseCover } from "./CoverShare";
import { LobbyRoster, ParticipantName } from "./LobbyRoster";
import { LobbyCaptainBarFor } from "./LobbyCaptainBar";
import { fristText } from "@/lib/frist-text";

export const metadata: Metadata = { title: "Lobby", robots: { index: false } };

export default async function LobbyPage({ params, searchParams }: PageProps<"/lobby/[id]">) {
  const { id } = await params;
  const ortAendernGewuenscht = (await searchParams).ort === "1"; // Backlog 569: „Spielort ändern“ aus der Übersicht
  const user = await getCurrentUser(); // Öffentliche Lobbys kann jeder ansehen
  const view = await getLobby(id, user ? { id: user.id, role: user.role } : null);
  if (!view) notFound();
  // Turnierspiele haben keine eigene Lobby (Ergebnis auf der Spielseite, Überblick im Turnier). Vor der Zugangsprüfung: sie sind immer privat, wer sie sehen darf, entscheidet die Spielseite
  if (view.match.kind === "tournament") redirect(`/spiele/${view.match.id}`);
  if (!canViewLobby(view)) {
    if (!user) redirect(`/anmelden?next=${encodeURIComponent(`/lobby/${id}`)}`);
    return <KeinZugang />; // Backlog 524: Erklärung unter derselben Adresse, ohne Spieldaten
  }

  const { match, payments, participants, counts, pendingStrangers, active, roster, strength, capacity } = view;
  const isPrivate = match.kind === "private";
  // Privatspiele: ALT = Einzelspieler per Link, Veranstalter teilt ein (Heim-Team ist ein Wegwerf-Team). NEU = zwischen zwei echten Teams (Team-Pflicht): die Spieler treten über ihr Team bei,
  // der Link geht an den Captain des Gegners, solange der Gegner offen ist.
  const altPrivat = isPrivate && match.homeKind === "private";
  const neuPrivat = isPrivate && !altPrivat;
  const gegnerOffen = neuPrivat && match.awayKind === "private";
  const mindest = mindestJeTeam(match); // Mindestzahl bereiter Spieler je Team für dieses Spielformat
  const v = view.viewer ?? { id: "", platformAdmin: false, membershipTeamId: null, adminOf: [] as string[], participant: null, canManage: false, canJoin: false, teamFull: false, canJoinAsSubstitute: false };
  const confirmed = match.status === "confirmed";
  const abgebucht = v.canManage ? await hasChargeRows(db, match.id) : false; // nach der ersten Abbuchung gibt es kein Absage-Formular mehr (nur Admin 1, Finanzbereich)
  // Kartenmodell (Vertrag 012): Schalter card_payments_enabled, Standard AUS = Spiele ohne Kartenpflicht
  const zahlungenAusSeite = await zahlungenAus(); // Zahlungen AUS: kein Bezahl-Text auf der Seite
  const cardSwitchOn = await cardPaymentsEnabled(); // Schalter der Kartenzahlung (nicht das Kartenmodell dieses Spiels), nur für den Pausen-Hinweis
  const abgesagt = match.status === "cancelled";
  const absageGrund = abgesagt ? await absagegrundFuerBetrachter(db, match.id, user?.id ?? null) : null;
  const cardOnRoh = await cardModeActive(db, match);
  const cardOn = cardOnRoh && !abgesagt; // abgesagt: keine Zahlungstexte, Ampel und Karten-Hinweise mehr (ruhige Lobby); pro Spiel: Schalter EIN, Frist-Regel-Spiel und keine bezahlten Plätze aus dem Altmodell
  const kartenAnzeige = karteGefragt(cardOn, payments.priceCents); // Backlog 520: bei 0 € weder Karten-Schritt noch Karten-Anzeigen
  const ohnePreis = payments.priceCents === 0;
  // Sichtbarkeit je Betrachter wird HIER auf dem Server entschieden (Vertrag 012, AC-12/AC-20): Gäste sehen keinen Status je Person, Mitspieler nur die neutrale
  // rote Ampel ohne Grund, nur der Betroffene und der Captain/Veranstalter den echten Status. Der Rohstatus erreicht die Seite nie.
  // "Gast" für Namen = nicht angemeldet; "Gast" für den Zahlstatus je Person = keine Teilnahme (siehe audienceFor in card-visibility.ts)
  const cardViewer = { userId: user?.id ?? null, platformAdmin: v.platformAdmin, adminOf: v.adminOf, isParticipant: Boolean(v.participant) };
  const canSeeLights = canSeeAnyStatus(cardViewer);
  const cardDisplays = cardOn ? await getCardDisplays(match.id, (p) => audienceFor(cardViewer, p)) : {};
  // "Alle haben eine Karte" je Team wird aus dem ROHSTATUS auf dem Server abgeleitet und nur als Ja/Nein weitergegeben (Gäste sehen sonst fälschlich "nicht vollständig")
  const teamCardsReady = cardOn ? await getTeamCardsReady(match.id) : {};
  const storedCard = cardOn && user ? await getStoredCardDisplay(user.id) : null;
  // Eigener Fehlerzustand (nur der Betroffene bekommt ihn, siehe cardDisplayFor): Grund im Klartext; der Rohcode geht nicht an den Browser
  const myDisplay = user ? cardDisplays[user.id] : undefined;
  const nowForWindow = new Date();
  const windowOf = (d: { graceEnd?: string } | undefined) => {
    const end = d?.graceEnd ? new Date(d.graceEnd) : null;
    return { open: end !== null && end.getTime() > nowForWindow.getTime(), until: end !== null && end.getTime() > nowForWindow.getTime() ? graceText(end, nowForWindow) : null };
  };
  const myFailure = myDisplay?.status === "failed" ? { text: chargeFailureText(myDisplay.reason), until: windowOf(myDisplay).until, expired: !windowOf(myDisplay).open, authorize: myDisplay.authorize === true && windowOf(myDisplay).open } : null;
  // Captain/Veranstalter/Admin: wen es betrifft und warum (nur Einträge mit Grund; der Betroffene selbst sieht oben seinen eigenen Block)
  const failedForManager = Object.entries(cardDisplays).filter(([id, d]) => d.status === "failed" && id !== user?.id).map(([id, d]) => ({ userId: id, name: participants.find((p) => p.userId === id)?.name ?? "Spieler", text: chargeFailureText(d.reason), until: windowOf(d).until, authorizing: d.authorize === true }));
  const hasCard = (userId: string) => cardView(cardDisplays[userId]?.status ?? "none").hasCard;
  const assignedCount = participants.filter((p) => p.teamId).length; // (nur noch fuer die Anzeige der Zahl der Eingeteilten)
  // Betrag unter "Ich bin bereit": fest erst mit dem zweiten Bereit (finalShareCents), vorher aktuell
  const estimateFixed = match.finalShareCents !== null && match.finalShareCents !== undefined;
  const estimateCents = cardOn ? (payments.chargeCents ?? null) : null; // EINE Quelle fuer ALLE Betraege der Seite (Knopf, Kosten-Zeile, Anteil uebernehmen): lobby.ts chargeAmount(price, finalShareCents ?? shareToCharge(...))
  const myFinalTeamId = [match.homeId, match.awayId].find((id) => v.adminOf.includes(id)) ?? null; // Team, für das der Betrachter bestätigen darf
  const finalDone = Boolean(match.homeFinalAt && match.awayFinalAt);
  // "Anteil übernehmen" (012 M3c-3b): was wer sieht, entscheidet der SERVER je Betrachter (cover-view.ts, Plan Abschnitt 3 bis 5); die Namen kommen aus der Lobby-Liste
  const cover = cardOn
    ? await getCoverView(match.id, { userId: user?.id ?? null, platformAdmin: v.platformAdmin, adminOf: v.adminOf })
    : { canCover: [] as string[], covering: null as string | null, releasable: false, covered: false, pairs: [] as { targetUserId: string; payerUserId: string }[] };
  const coverPost = estimateCents; // derselbe Betrag wie am Knopf und in der Kosten-Zeile
  const coverAmounts = coverPost !== null ? { own: formatEuro(coverPost), target: formatEuro(coverPost), total: formatEuro(coverPost * 2), estimated: !finalDone } : null;
  const coverMandate = translate(DEFAULT_LOCALE, "cover.mandate.v1.entwurf"); // Entwurf, Rechtstext durch Anwalt
  const seatName = (id: string) => participants.find((p) => p.userId === id)?.name ?? "Mitspieler";
  // Haben beide Captains bestätigt, ist die Spielübersicht die Hauptseite für alle Beteiligten, außer solange hier noch eine gescheiterte Abbuchung offen ist
  const zurUebersicht = finalDone && match.status !== "cancelled" && Boolean(user && (v.participant || v.membershipTeamId || v.platformAdmin));
  // Wartende (Platz ohne Team): keine Karte nötig, nach der Abbuchung steht das Feld fest (kein Nachrücken); Abmelden nur anbieten, wenn es geht
  const wartend = cardOn && Boolean(user && v.participant && !v.participant.teamId);
  const feldFest = wartend ? await hasChargeRows(db, match.id) : false;
  const wartendDarfGehen = wartend ? await waitingMayLeave(match.id, nowForWindow) : true;
  // Offene Freigabe (3-D-Secure) für einen ÜBERNOMMENEN Anteil: nur der Zahler, nur Ja/Nein (nie Daten des Übernommenen); die eigene steht im Fehlerblock
  const payerFreigabe = cardOn && Boolean(user) && !myFailure?.authorize && user ? await hasOpenAuthorization(user.id, match.id) : false;
  if (zurUebersicht && !lobbyBleibtOffen({ vorAnstoss: active, eigenerFehler: myFailure !== null, sichtbareFehler: failedForManager.length, freigabeOffen: payerFreigabe, kannUebernehmen: cover.canCover.length > 0, wartend, ortAendern: ortAendernGewuenscht && v.canManage && !abgebucht, wartendeZuweisen: v.canManage && !abgebucht && pendingStrangers.length > 0 })) redirect(`/lobby/${match.id}/uebersicht`);
  const winChanceHome = Math.round(expectedScore(strength[match.homeId].elo, strength[match.awayId].elo) * 100);
  // Backlog 430: Kopf und Dein Stand aus derselben Phase. 569: „Bestätigt“ heißt im Rohstatus nur „genug Spieler bereit“; vor der Bestätigung beider Captains sagt der Kopf „Teams bereit“
  const status = PHASE_LABEL[view.phase];
  const kopfWort = view.phase === "bestaetigt" && !finalDone ? "Teams bereit" : status.label;
  // Privatspiel (Vertrag 011 AC-16): keine Terminwahl der Teams und kein Veto, Halle und Termin ändert der Veranstalter im Feld PrivateHallSection
  const scheduling = isPrivate ? null : await getScheduling(match);
  const veto = isPrivate ? null : await getVeto(match.id, match.vetoStatus, match.vetoTurnTeamId, match.vetoTurnDeadline);
  const hallCheck = isPrivate ? null : await getHallCheck(match.id, match.vetoStatus); // Privatspiel: kein Hallen-Veto, das Feld Halle und Termin zeigt den Stand
  const pausiert = lobbyPause({ paymentsOn: payments.enabled, cardSwitchOn, deadlineModel: isDeadlineModel(match), hasLegacyMoney: participants.some((p) => p.paidCents > 0), priceCents: payments.priceCents, active }); // eine Quelle: Hinweis und Bestätigung
  const planning = match.status === "lobby" && (match.vetoStatus === "halls" || match.vetoStatus === "running");
  const open = Boolean(scheduling) || planning || (isPrivate && match.schedulingOpen); // Privatspiel nach Absage der Halle: Bezahlen und Bereit bleiben ausgeblendet bis zur Neuwahl
  const challengePending = match.challengeStatus === "pending" && match.status === "lobby";
  const teamIds = [match.homeId, match.awayId];
  const teamLabel = (id: string) => (id === match.homeId ? match.homeName : match.awayName);
  const step: 1 | 2 | 3 | 4 | null = challengePending || match.status === "cancelled" ? null : scheduling ? 1 : planning || (isPrivate && match.schedulingOpen) ? 2 : confirmed ? 4 : active ? 3 : null;
  const decisions: StepDecision[] =
    step === 1 && scheduling
      ? teamIds.map((id) => {
          const o = scheduling.options.find((x) => x.votedTeamIds.includes(id));
          return { teamId: id, teamName: teamLabel(id), done: Boolean(o), text: o ? `Captain wählt ${formatDateTime(o.startsAt)} Uhr` : "Captain hat noch nicht gewählt" };
        })
      : isPrivate && step === 2
        ? [{ teamId: match.homeId, teamName: "Halle", done: false, text: match.schedulingOpen ? "Nicht zugesagt: Halle oder Termin neu wählen" : "Wartet auf die Zusage der Halle" }]
        : step === 2 && veto
        ? teamIds.map((id) => {
            const bans = veto.halls.filter((h) => h.bannedByTeam === id).sort((a, b) => (a.banOrder ?? 0) - (b.banOrder ?? 0));
            const turn = veto.status === "running" && veto.turnTeamId === id;
            return { teamId: id, teamName: teamLabel(id), done: !turn && veto.status === "done", active: turn, text: turn ? `Captain ist dran${bans.length ? `, gestrichen: ${bans.map((b) => b.name).join(", ")}` : ""}` : bans.length ? `Gestrichen: ${bans.map((b) => b.name).join(", ")}` : "Noch keine Halle gestrichen" };
          })
        : step === 2
          ? teamIds.map((id) => ({ teamId: id, teamName: teamLabel(id), done: true, text: "Uhrzeit bestätigt, wartet auf die Hallen" }))
          : step === 3 || step === 4
            ? [{ id: match.homeId, name: match.homeName, ready: counts.readyHome, da: counts.home }, { id: match.awayId, name: match.awayName, ready: counts.readyAway, da: counts.away }].map((t) => ({ teamId: t.id, teamName: t.name, done: t.ready >= bereitSoll(t.da, mindest), text: `${t.ready} von ${bereitSoll(t.da, mindest)} Spielern bereit` }))
            : [];
  const decisionTitle = step === 1 ? "Die Captains stimmen ab. Hier siehst du live, wer schon gewählt hat." : step === 2 ? (isPrivate ? "Die Halle muss zusagen." : "Die Captains streichen abwechselnd Hallen.") : (kartenAnzeige ? "Jedes Team macht seine Spieler bereit (Karte hinterlegt)." : zahlungenAusSeite || ohnePreis ? "Jedes Team macht seine Spieler bereit." : "Jedes Team macht seine Spieler bereit und bezahlt.");
  const slots = scheduling ? windowSlots(scheduling.windows, match.durationMin, new Date()).map((d) => ({ value: toBerlinInputValue(d), label: `${formatTime(d)} Uhr` })) : [];
  const dayText = scheduling && scheduling.windows.length ? scheduling.windows.map((w) => new Date(w.from).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", weekday: "long", day: "2-digit", month: "2-digit" })).filter((d, i, a) => a.indexOf(d) === i).join(" oder ") : null;
  const myAdminTeam = [match.homeId, match.awayId].find((id) => v.adminOf.includes(id)) ?? null;
  const nameOfTeam = (id: string | null) => (id === match.homeId ? match.homeName : id === match.awayId ? match.awayName : "");

  const mode = !active
    ? "none"
    : v.participant
      ? "participant"
      : v.canJoin
        ? "join"
        : v.teamFull
          ? "full"
          : v.canJoinAsSubstitute
            ? "substitute"
            : "none";

  const teamsView = [
    { id: match.homeId, name: match.homeName, slug: match.homeSlug, count: counts.home, ready: counts.readyHome },
    { id: match.awayId, name: match.awayName, slug: match.awaySlug, count: counts.away, ready: counts.readyAway },
  ];
  const canAdminTeam = (teamId: string) => v.platformAdmin || v.adminOf.includes(teamId);
  const assignTargets = teamsView
    .filter((t) => canAdminTeam(t.id) && hasFreeSlot(t.count, capacity))
    .map((t) => ({ teamId: t.id, name: t.name }));

  // AC-17 (Backlog 216): reiner Hallenbetreiber (venue_access, weder Teilnehmer noch Team-Admin noch Plattform-Admin) sieht namenfrei; die Abfrage läuft nur, wenn sie etwas ändern kann
  const mayBeHall = Boolean(user) && !v.participant && v.adminOf.length === 0 && !v.platformAdmin;
  const hallOperator = mayBeHall && user ? await isVenueManager(user.id) : false;
  const sicht = lobbySicht({ userId: user?.id ?? null, hallOperator, participant: Boolean(v.participant), teamAdmin: v.adminOf.length > 0, platformAdmin: v.platformAdmin });
  // „Spiel bestätigen“ (Backlog 357/364): dieselben Prüfungen wie die Aktion finalConfirm (eine Quelle in server/lobby.ts), „komplett“ ebenso
  const { komplett: teamKomplett, sperre } = myFinalTeamId ? await bestaetigungsStand(match.id, myFinalTeamId) : { komplett: false, sperre: null };
  const sperrText = !sperre || sperre.code === "preis" ? null : sperre.code === "zuwenig" ? `Noch nicht möglich. ${sperre.text}` : sperre.code === "ort" ? `Noch nicht möglich. ${sperre.text}` : sperre.code === "team" ? `Noch nicht möglich: Es sind nicht alle in deinem Team bereit${cardOn && payments.priceCents !== 0 ? " oder es fehlt noch eine hinterlegte Karte" : ""}.` : grundUnterKnopf(pausiert, sperre.code, sperre.text);
  // 569: bei Privatspielen ändert das Feld "Halle und Termin" (PrivateHallPanel) den Ort; kein zweites Auswahlfeld
  const panelSichtbar = privatspielPanelSichtbar({ kind: match.kind, status: match.status, homeId: match.homeId, adminOf: v.adminOf }); // der Veranstalter sieht das Feld "Halle und Termin" (PrivateHallSection)
  const ortFeldOffen = !open && !match.venueName && active && v.canManage && !isPrivate;
  const ortHallen = ortFeldOffen ? await hallenFuerAuswahl() : [];
  const ortStadt = ortFeldOffen ? await spielstadtVon(match.id) : null; // 569: Spielort nur aus der Hallenliste
  const ortVon = !open && !match.venueName && hatSpielort(match) ? await ortEingetragenVon(match.id) : null; // 569: wer den Ort eingetragen hat
  const ortGeaendert = active && !open && myFinalTeamId ? await ortNeuBestaetigen(match.id, myFinalTeamId) : null; // 569-Nachtrag
  const finalTeams = [
    { id: match.homeId, name: match.homeName, final: match.homeFinalAt },
    { id: match.awayId, name: match.awayName, final: match.awayFinalAt },
  ].map((t) => {
    const list = participants.filter((p) => p.teamId === t.id);
    const paid = list.filter((p) => p.paid).length;
    const ready = list.filter((p) => p.ready).length;
    return { id: t.id, name: t.name, confirmed: Boolean(t.final), ready, paid, total: bereitSoll(list.length, mindest), complete: t.id === myFinalTeamId && teamKomplett }; // nur für das eigene Team true: das andere Team liegt nie im Payload (auch nicht für Gäste); Regel wie der Server (teamComplete)
  });
  const myFinal = finalTeams.find((t) => t.id === myFinalTeamId);
  const frist = active ? await lobbyFrist(match.id) : null;
  const bereit = user && v.participant?.teamId && !v.participant.ready ? await bereitStand(match.id, user.id) : null; // Backlog 363: Stand und Knopf aus der Prüfung der Aktion
  const bereitGrund = bereit?.grund ? grundUnterKnopf(pausiert, bereit.code ?? "", bereit.grund) : null; // bei Pause steht der ganze Satz schon oben
  const stand = lobbyStand({
    signedIn: Boolean(user),
    status: match.status,
    active,
    planning: open,
    planningPhase: scheduling ? "termin" : planning ? (match.vetoStatus === "running" ? "veto" : "hallen") : null,
    privat: isPrivate,
    isCaptain: v.adminOf.includes(match.homeId) || v.adminOf.includes(match.awayId),
    myTurn: Boolean(veto && veto.status === "running" && myAdminTeam && veto.turnTeamId === myAdminTeam),
    optionCount: scheduling?.options.length ?? 0,
    myVoted: Boolean(scheduling && myAdminTeam && scheduling.options.some((o) => o.votedTeamIds.includes(myAdminTeam))),
    challengePending,
    challengeRole: v.adminOf.includes(match.awayId) ? "target" : v.adminOf.includes(match.homeId) ? "challenger" : "viewer",
    participant: Boolean(v.participant),
    hasTeam: Boolean(v.participant?.teamId),
    feldFest,
    ready: v.participant?.ready ?? false,
    canJoin: v.canJoin,
    canJoinAsSubstitute: v.canJoinAsSubstitute,
    teamFull: v.teamFull,
    cardOn: kartenAnzeige,
    pausiert,
    priceOpen: preisZustand(cardOn, payments.priceCents) === "offen",
    cardReady: hasCard(user?.id ?? "") || cover.covered || bereit?.karteFehlt === false, // verlangt der Server keine Karte (Preis 0), ist der nächste Schritt „bereit machen“
    halleFehlt: active && !open && !hatSpielort(match),
    darfOrtSetzen: v.canManage,
    karteVorab: istZahlungspflichtig(cardOn, payments.priceCents),
    chargeFailure: myFailure ? lobbyFehlerFall(myFailure) : null,
    bereitGesperrt: Boolean(bereitGrund),
    minReady: mindest,
    finalTeam: myFinal ? { confirmed: myFinal.confirmed, complete: myFinal.complete } : null,
    eigenesTeamBestaetigt: finalTeams.some((t) => t.id === v.participant?.teamId && t.confirmed),
    beideBestaetigt: finalTeams.every((t) => t.confirmed),
  });

  const leiste = lobbyLeiste(stand.aktion);
  const imLook = await lookAn();
  // Begriffsverzeichnis 7.1: Kurzsatz einmal am Ort der ersten Begegnung, einklappbar (eine Quelle für beide Darstellungen)
  const erklaerung = (
    <details className="text-sm text-muted" data-testid="lobby-erklaerung">
      <summary className="inline-flex min-h-11 cursor-pointer items-center underline">Was ist das?</summary>
      <p className="pb-2">Die Lobby ist die Seite eures Spiels: Hier klärt ihr Uhrzeit und Halle und meldet euch bereit.</p>
    </details>
  );
  let inviteUrl: string | null = null;
  // Dieselbe Regel wie auf dem Server (canManageInvite): Team-Admin des Heim-Teams oder Plattform-Admin, nicht jeder Admin des Gast-Teams
  const inviteManager = Boolean(isPrivate && user && (v.platformAdmin || v.adminOf.includes(match.homeId)));
  if (inviteManager && user) {
    const token = await getGameInviteToken(user.id, match.id);
    if (token) {
      const h = await headers();
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
      inviteUrl = `${process.env.APP_URL ?? `${proto}://${host}`}/spiel/${token}`;
    }
  }

  // „Spieler einladen“ springt zum vorhandenen Einladen-Block (nur ein Anker auf der Seite, kein Link mit Token)
  const einladenImCaptainBlock = !isPrivate || neuPrivat;
  const einladenHref = sperre?.code === "zuwenig" && (einladenImCaptainBlock ? Boolean(myFinalTeamId && v.adminOf.includes(myFinalTeamId)) : Boolean(inviteUrl)) ? "#spieler-einladen" : null;
  // Die Frist steht einmal (598): während der Planung ganz oben als Satz mit Zeit. Sonst nennt nur die Kurzzeile in „Dein Stand“ die Zeit (erste Ansicht am Handy, neben der Hauptaktion), der Satz darunter nennt die Bedingungen („Bis dahin …“)
  const fristKurz = frist && !open && <p className="text-sm font-semibold leading-5" data-testid="lobby-frist-kurz">Frist: Bis {fristText(frist.frist, match.startsAt)}</p>;
  const fristHinweis = frist && (
    <p className="card text-sm" data-testid="lobby-frist">
      {open ? `Frist: Bis ${fristText(frist.frist, match.startsAt)}` : "Bis dahin"} {frist.art === "halle" ? "muss eine Halle zugesagt haben" : cardOn && payments.priceCents !== 0 ? "müssen alle bereit sein und eine Karte hinterlegt haben und beide Captains bestätigt haben" : "müssen alle bereit sein und beide Captains bestätigt haben"}, sonst fällt das Spiel aus.
      {frist.beitrittEndet ? " Danach kann auch niemand mehr beitreten." : ""}
      {frist.austrittBis ? ` Austreten geht nur bis ${fristText(frist.austrittBis, match.startsAt)}.` : ""}
    </p>
  );

  return (
    <div className="space-y-4" data-lobbyseite={imLook ? "" : undefined}>
      {imLook ? (
        <>
          <LobbyKopf
            nummer={`${isPrivate ? "Privatspiel" : "Spiel"} #${match.number} · ${isPrivate ? "nicht öffentlich, nur per Einladungslink" : "Lobby"}`}
            live={abgesagt ? undefined : <LiveIndicator eventsUrl={`/api/lobby/${match.id}/events`} />}
            erklaerung={erklaerung}
            heim={match.homeName}
            gast={match.awayName}
            meta={<>{scheduling ? `${match.durationMin} Minuten · ${challengePending ? "Wartet auf Annahme" : "Termin wird noch gewählt"}` : `${formatDateTime(match.startsAt)} Uhr · ${match.durationMin} Minuten${match.vetoStatus === "halls" ? " · Hallen werden angefragt" : match.vetoStatus === "running" ? " · Hallenwahl läuft" : ""}`}{active && !open && <Countdown startsAtIso={match.startsAt.toISOString()} trenner />}</>}
            status={kopfWort}
            statusTon={STATUS_TON_LOBBY[view.phase] ?? "info"}
            chance={!isPrivate ? `Spielstärke: ${match.homeName} Elo ${strength[match.homeId].elo}, ${match.awayName} Elo ${strength[match.awayId].elo} · Siegchance ${winChanceHome} % zu ${100 - winChanceHome} %` : undefined}
          />
          {/* Frist dicht unter der Karte: am Handy bleibt die Hauptaktion in der ersten Ansicht */}
          <div className="space-y-1">
            <LobbyStand aktion={stand.aktion ?? null} text={stand.zeile} anmeldenHref={`/anmelden?next=${encodeURIComponent(`/lobby/${match.id}`)}`} spielHref={`/spiele/${match.id}`} uebersichtHref={zurUebersicht ? `/lobby/${match.id}/uebersicht` : undefined} />
            {fristKurz}
          </div>
        </>
      ) : (
        <>
      <header className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted" data-testid="game-number">{isPrivate ? "Privatspiel" : "Spiel"} #{match.number} · {isPrivate ? "nicht öffentlich, nur per Einladungslink" : "Lobby"}</p>
          {!abgesagt && <LiveIndicator eventsUrl={`/api/lobby/${match.id}/events`} />}
        </div>
        {/* Begriffsverzeichnis 7.1: Kurzsatz einmal am Ort der ersten Begegnung, einklappbar */}
        {erklaerung}
        <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold sm:text-3xl" aria-label={`${match.homeName} gegen ${match.awayName}`}>
          <span>{match.homeName}</span>
          <span className="rounded-md bg-accent px-2 py-0.5 font-heading text-lg font-extrabold text-accent-ink" aria-hidden>VS.</span>
          <span>{match.awayName}</span>
        </h1>
        <p className="text-muted">
          {scheduling ? `${match.durationMin} Minuten · ${challengePending ? "Wartet auf Annahme" : "Termin wird noch gewählt"}` : `${formatDateTime(match.startsAt)} Uhr · ${match.durationMin} Minuten${match.vetoStatus === "halls" ? " · Hallen werden angefragt" : match.vetoStatus === "running" ? " · Hallenwahl läuft" : ""}`}
          {active && !open && <Countdown startsAtIso={match.startsAt.toISOString()} trenner />}
        </p>
        <p className={`text-sm font-semibold ${status.tone}`} data-testid="match-status">{kopfWort}</p>
        {!isPrivate && <p className="text-sm text-muted" data-testid="win-chance">
          Spielstärke: {match.homeName} Elo {strength[match.homeId].elo}, {match.awayName} Elo {strength[match.awayId].elo} · Siegchance {winChanceHome} % zu {100 - winChanceHome} %
        </p>}
      </header>

      {zurUebersicht && <Link href={`/lobby/${match.id}/uebersicht`} className="btn btn-ghost w-full sm:w-auto" data-testid="to-overview">Zur Spielübersicht</Link>}

      <section className="card space-y-2" aria-label="Dein Stand" data-testid="lobby-stand" data-aktion={stand.aktion ?? "keine"}>
        <h2 className="font-semibold">Dein Stand</h2>
        <p className="text-sm" data-testid="lobby-stand-text">{stand.zeile}</p>
        {fristKurz}
        {stand.aktion === "anmelden" && <Link href={`/anmelden?next=${encodeURIComponent(`/lobby/${match.id}`)}`} className="btn btn-primary w-full sm:w-auto" data-testid="lobby-stand-anmelden">Anmelden</Link>}
        {stand.aktion === "spielort" && <a href="#venue" className="btn btn-primary w-full sm:w-auto" data-testid="lobby-stand-spielort">Spielort festlegen</a>}
        {stand.aktion === "spielseite" && <Link href={`/spiele/${match.id}`} className="btn btn-primary w-full sm:w-auto">Zur Spielseite</Link>}
      </section>
        </>
      )}

      {pausiert && (
        <p className="card text-sm" role="status" data-testid="lobby-pause-hinweis">
          <span aria-hidden>▲ </span>
          {LOBBY_PAUSE_TEXT}
        </p>
      )}

      {open && fristHinweis}

      {/* Handlungsbereich: die Hauptaktion steht direkt unter Dein Stand (Impeccable Lauf 2, P1-2), im Fluss, keine feste Leiste */}

      {challengePending && (
        <ChallengePanel
          matchId={match.id}
          homeName={match.homeName}
          awayName={match.awayName}
          main={stand.aktion === "annehmen"}
          role={v.adminOf.includes(match.awayId) ? "target" : v.adminOf.includes(match.homeId) ? "challenger" : "viewer"}
          deadlineText={match.schedulingDeadline ? fristText(match.schedulingDeadline, match.startsAt) : "–"}
        />
      )}

      {isPrivate && <PrivateHallSection matchId={match.id} userId={user?.id ?? null} fokus={ortAendernGewuenscht} />}

      {veto && (
        <VetoPanel
          matchId={match.id}
          halls={veto.halls}
          teams={[{ id: match.homeId, name: match.homeName }, { id: match.awayId, name: match.awayName }]}
          turnTeamId={veto.turnTeamId}
          myTeamId={myAdminTeam}
          deadlineText={veto.deadline ? fristText(veto.deadline, match.startsAt) : "–"}
          done={veto.status === "done"}
        />
      )}

      {scheduling && !challengePending && (
        <SchedulingPanel
          matchId={match.id}
          teams={[{ id: match.homeId, name: match.homeName }, { id: match.awayId, name: match.awayName }]}
          myTeamId={myAdminTeam}
          main={stand.aktion === "vorschlagen"}
          mainOptionId={stand.aktion === "abstimmen" ? mainTermOption(scheduling.options, myAdminTeam, myAdminTeam === match.homeId ? match.awayId : match.homeId) : null}
          deadlineText={match.schedulingDeadline ? fristText(match.schedulingDeadline, match.startsAt) : "–"}
          minStart={scheduling.minStart}
          slots={slots}
          dayText={dayText}
          stadt={scheduling.stadt}
          durationMin={match.durationMin}
          options={scheduling.options.map((o) => ({ id: o.id, label: `${formatDateTime(o.startsAt)} Uhr`, proposedBy: o.proposedByTeam ? nameOfTeam(o.proposedByTeam) : "system", proposedByTeamId: o.proposedByTeam, votedTeamIds: o.votedTeamIds }))}
        />
      )}

      {ortGeaendert && (
        <p className="card text-sm text-ink" role="status" data-testid="ort-geaendert">
          Der Ort wurde geändert: {ortGeaendert}. Bitte bestätigen.
        </p>
      )}

      {active && !open && stand.aktion === "final" && (
        <FinalConfirm
          matchId={match.id}
          paymentsOn={payments.enabled && !cardOnRoh}
          minPlayers={mindest}
          payable={istZahlungspflichtig(cardOn, payments.priceCents)}
          priceOpen={preisZustand(cardOn, payments.priceCents) === "offen"}
          amountText={estimateCents !== null ? formatEuro(estimateCents) : null}
          myTeamId={myFinalTeamId}
          primary={stand.aktion === "final"}
          sperre={sperrText} einladenHref={einladenHref}
          teams={finalTeams}
        />
      )}

      {active && !open && (
        <MyActions
          aus={ohnePreis || kartenhinweisAus(zahlungenAusSeite, cardOn)}
          halleFehlt={!hatSpielort(match)}
          matchId={match.id}
          mode={mode}
          ready={v.participant?.ready ?? false}
          hasTeam={Boolean(v.participant?.teamId)}
          main={stand.aktion}
          sperre={bereitGrund}
          pausiert={pausiert}
          karteNoetig={bereit ? bereit.karteFehlt : true}
          card={kartenAnzeige && mode === "participant" ? { ready: hasCard(user?.id ?? "") || cover.covered, gedeckt: cover.covered, freigabeNoetig: payerFreigabe, mandateText: MANDATE_TEXT, fake: fakeCardAllowed(), priceCents: payments.priceCents ?? null, estimateCents, estimateFixed, stored: storedCard, failure: myFailure, waitlist: wartend, feldFest, canLeave: wartendDarfGehen } : null}
        />
      )}

      {!open && fristHinweis}

      <LobbyCaptainBarFor
        role={{ active, canManage: v.canManage, adminTeams: v.adminOf.length, platformAdmin: v.platformAdmin }}
          teams={teamsView.filter((t) => canAdminTeam(t.id)).map((t) => ({ id: t.id, name: t.name, count: bereitSoll(t.count, mindest), ready: t.ready, cardsReady: kartenAnzeige ? teamCardsReady[t.id] === true : null }))}
          failures={failedForManager.map((f) => ({
            ...f,
            step: cover.canCover.includes(f.userId) ? <CoverButton matchId={match.id} targetUserId={f.userId} targetName={f.name} amounts={coverAmounts} mandateText={coverMandate} /> : null,
          }))}
        >
          {einladenImCaptainBlock && (
            <div id="spieler-einladen" className="scroll-mt-20 space-y-3 empty:hidden">
              {teamsView.filter((t) => v.adminOf.includes(t.id) && !(gegnerOffen && t.id === match.awayId)).map((t) => <InviteBox key={t.id} teamId={t.id} teamName={t.name} quiet />)}
            </div>
          )}
      </LobbyCaptainBarFor>

      {isPrivate && inviteUrl && (!neuPrivat || gegnerOffen) && (
        <div id={einladenImCaptainBlock ? undefined : "spieler-einladen"} className="scroll-mt-20">
        <ShareLink url={inviteUrl} title={neuPrivat ? "Link für den Captain des Gegners" : "Einladungslink zum Spiel"} shareText={neuPrivat ? `${match.homeName} lädt dich zu Privatspiel #${match.number} auf Socaz ein: nimm es mit deinem Team an.` : `Privatspiel #${match.number} auf Socaz: komm dazu!`} testId="game-invite" quiet hint={neuPrivat ? "Schick diesen Link an den Captain eines anderen Teams. Er nimmt das Spiel mit seinem vollständigen Team an, danach tragen sich eure Spieler hier in der Lobby ein." : `${participants.length} von ${match.maxPlayers ?? 10} Plätzen belegt. Wer den Link öffnet, meldet sich an oder registriert sich und landet direkt in diesem Spiel.`} />
        </div>
      )}

      {inviteManager && match.status !== "cancelled" && (!neuPrivat || gegnerOffen) && (
        <section className="flex flex-wrap items-center gap-2" data-testid="invite-admin">
          {inviteUrl && <ActionButton action={revokeGameInviteAction.bind(null, match.id)} label="Link zurückziehen" confirm="Der bisherige Link wird sofort ungültig. Wer schon im Spiel ist, bleibt drin." className="btn btn-ghost text-sm" />}
          <ActionButton action={regenerateGameInviteAction.bind(null, match.id)} label={inviteUrl ? "Neuen Link erzeugen" : "Einladungslink erzeugen"} confirm={inviteUrl ? "Der bisherige Link wird ungültig, ein neuer Link wird erzeugt." : undefined} className="btn btn-ghost text-sm" />
          {!inviteUrl && <p className="text-sm text-muted">Es gibt gerade keinen gültigen Einladungslink.</p>}
        </section>
      )}

      {altPrivat && v.canManage && active && <PrivateTools matchId={match.id} waiting={pendingStrangers.length} assigned={participants.filter((p) => p.teamId).length} />}

      {step && <Steps current={step} decisions={decisions} title={decisionTitle} aus={zahlungenAusSeite || ohnePreis} halleOffen={!hatSpielort(match)} captainsOffen={!finalDone} ortFeld={ortFeldOffen} />}

      {hallCheck && (
        <section className="card space-y-2" aria-label="Hallen-Anfrage" data-testid="hall-check">
          <h2 className="font-semibold">Hallen werden angefragt</h2>
          <p className="text-sm text-muted">Der Termin steht. Die Hallen bestätigen, ob sie zu diesem Termin frei sind. Ist eine Halle belegt, scheidet sie aus. Danach folgt das Veto{match.vetoTurnDeadline ? ` (Antwort bis ${fristText(match.vetoTurnDeadline, match.startsAt)})` : ""}.</p>
          <ul className="grid gap-x-4 divide-y divide-line text-sm sm:grid-cols-2 sm:divide-y-0">
            {hallCheck.map((h) => (
              <li key={h.venueId} className="flex items-center justify-between gap-2 py-2" data-testid="hall-request" data-state={h.status}>
                <span>{h.name} <span className="text-sm text-muted">{h.city}</span></span>
                <span className={`text-sm font-semibold ${h.status === "confirmed" ? "text-accent-fg" : h.status === "declined" ? "text-ink" : "text-ink"}`}>
                  {h.status === "confirmed" ? "Frei" : h.status === "declined" ? "Belegt" : h.status === "pending" ? "Wartet auf Antwort" : "Ohne Bestätigung"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {match.status === "lobby" && active && !open && (
        <p className="card text-sm text-muted">
          Das Spiel ist angesetzt{match.venueName || match.venueText ? " und die Halle wird gebucht" : ""}, sobald in beiden Teams mindestens {mindest} bereit sind.
        </p>
      )}

      {abgesagt && (
        <p className="card text-sm text-ink" data-testid="abgesagt-hinweis">
          Dieses Spiel wurde abgesagt.{absageGrund ? ` ${absageGrund}` : ""}
        </p>
      )}

      {ortVon && match.venueText && (
        <p className="card text-sm text-ink" data-testid="spielort-eingetragen">Spielort: {match.venueText} (eingetragen von {ortVon})</p>
      )}
      {!open && match.venueName && <VenueBox name={match.venueName} address={match.venueAddress} city={match.venueCity} when={formatDateTime(match.startsAt)} lat={match.venueLat} lng={match.venueLng} />}
      {ortFeldOffen && (
        <section id="spielort" className="scroll-mt-20 card space-y-2">
          <h2 className="font-semibold">Spielort</h2>
          <VenueForm matchId={match.id} venue={match.venueText ?? ""} hallen={ortHallen} spielstadt={ortStadt} fokus={ortAendernGewuenscht} locale={(await getT()).locale} />
          {(match.homeFinalAt || match.awayFinalAt) && (
            <p className="text-sm text-muted" data-testid="spielort-aenderung-hinweis">Ändert ihr den Ort nach einer Bestätigung, muss das andere Team neu bestätigen; abgebucht wird erst danach.</p>
          )}
        </section>
      )}
      {!open && !match.venueName && !ortFeldOffen && (match.venueText ? <VenueBox name={match.venueText} address={null} city={null} when={formatDateTime(match.startsAt)} lat={null} lng={null} /> : !panelSichtbar && <p id="spielort" tabIndex={-1} className="card scroll-mt-20 text-muted">Spielort noch nicht festgelegt. Die Captains legen den Ort fest.</p>)}

      {payments.priceCents === 0 && cardOn && (
        <section className="card space-y-1 text-sm" aria-label="Kosten" data-testid="free-game">
          <h2 className="font-semibold">Kosten</h2>
          <p>Dieses Spiel ist <strong>kostenlos</strong>. Es wird nichts bezahlt.</p>
        </section>
      )}
      {cardOn && payments.priceCents !== null && payments.priceCents > 0 && (
        <section className="card space-y-1 text-sm" aria-label="Kosten" data-testid="card-costs">
          <h2 className="font-semibold">Kosten</h2>
          <p>
            {match.venueName || match.venueText ? "Halle" : "Preis für"} {match.durationMin} Minuten: <strong>{formatEuro(payments.priceCents)}</strong>, geteilt durch alle Spieler.
          </p>
          <p className="text-muted">
            {v.participant?.teamId && estimateCents !== null ? <>{estimateFixed ? "Dein Anteil" : "Dein Anteil aktuell"}: <strong className="text-ink">{formatEuro(estimateCents)}</strong> (Miete geteilt durch die eingeteilten Spieler, mindestens {formatEuro(MIN_CHARGE_CENTS)} je Abbuchung). </> : null}
            Ändert sich die Spielerzahl, ändert sich der Anteil.{v.participant?.teamId ? " Dein Anteil wird zur Frist von deiner Karte abgebucht; bis dahin wird nichts abgebucht." : null}{/* Wartende: ihr Hinweis steht im Wartebereich (keine Karte, kein Nachrücken) */}
          </p>
        </section>
      )}
      {!cardOnRoh && payments.priceCents === 0 && (
        <section className="card space-y-1 text-sm" aria-label="Kosten" data-testid="free-game">
          <h2 className="font-semibold">Kosten</h2>
          <p>Dieses Spiel ist <strong>kostenlos</strong>. Es wird nichts bezahlt und nichts reserviert.</p>
        </section>
      )}

      {active && open && mode === "participant" && (
        <section className="card space-y-2" data-testid="ready-later">
          {!isPrivate && <button className={`btn btn-ghost w-full ${GESPERRT_KLASSEN}`} disabled aria-describedby="bereit-spaeter-grund" data-testid="bereit-spaeter">Bereit machen</button>}
          <p id="bereit-spaeter-grund" className="text-sm text-muted">{isPrivate ? "Du bist in der Lobby. Bereit machen kannst du, sobald die Halle zugesagt hat." : scheduling ? "Du bist in der Lobby. Bereit machen kannst du, sobald die Captains Uhrzeit und Halle gewählt haben." : "Du bist in der Lobby. Bereit machen kannst du, sobald die Halle feststeht."}</p>
        </section>
      )}

      {(cover.covering || cover.covered || cover.pairs.length > 0) && (
        <section className="card space-y-2" data-testid="cover-status">
          {cover.covering && (
            <CoverCoveringCard>
              <p className="font-semibold">Du übernimmst den Anteil von {seatName(cover.covering)}.</p>
              <p className="text-sm text-muted">
                Zur Frist wird er zusätzlich von deiner Karte abgebucht.{cover.releasable ? " Bis dahin kannst du zurücknehmen." : " Zurücknehmen ist nicht mehr möglich."}
              </p>
              {cover.releasable && <ReleaseCover matchId={match.id} />}
            </CoverCoveringCard>
          )}
          {cover.covered && (
            <p className="font-semibold" data-testid="cover-covered">
              Dein Anteil wird übernommen. Du musst nichts tun.
            </p>
          )}
          {cover.pairs.length > 0 && (
            <ul className="space-y-1 text-sm" data-testid="cover-pairs">
              {cover.pairs.map((c) => (
                <li key={c.targetUserId}>
                  <strong>{seatName(c.payerUserId)}</strong> übernimmt den Anteil von <strong>{seatName(c.targetUserId)}</strong>.
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {canSeeLights && !abgesagt && (kartenAnzeige ? <CardLightLegend /> : <LightLegend paymentsOn={payments.enabled && !ohnePreis && participants.some((p) => p.paid)} />)}
      <div className="grid gap-3 sm:grid-cols-2">
        {teamsView.map((t) => (
          <section key={t.id} className="card space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">
                {altPrivat || (gegnerOffen && t.id === match.awayId) ? t.name : <Link href={`/teams/${t.slug}`} className="inline-flex min-h-11 min-w-11 items-center hover:text-accent-fg">{t.name}</Link>}
              </h2>
              <span className="text-sm text-muted">{isPrivate ? "" : `Elo ${strength[t.id].elo}${strength[t.id].matches === 0 ? " (geschätzt)" : ""} · `}{t.count} von {capacity} · bereit {t.ready}/{bereitSoll(t.count, mindest)}</span>
            </div>
            <ul className="space-y-2 text-sm">
              {participants.filter((p) => p.teamId === t.id).map((p, i) => (
                <li key={personRef(sicht, p.userId, p.name, i, p.gastSichtbar, p.profilOffen).key} className="flex items-center justify-between gap-2">
                  <span>
                    <ParticipantName name={p.name} sicht={sicht} index={i} gastSichtbar={p.gastSichtbar} felderSichtbar={p.felderSichtbar} />
                    {p.isVerifiedPro && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-sm text-accent-fg">Profi</span>}
                    {p.isSubstitute && <span className="ml-2 text-sm text-muted">Ersatz</span>}
                    {p.userId === user?.id && <span className="ml-2 text-sm text-muted">(du)</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    {kartenAnzeige ? (cardDisplays[p.userId] ? <CardLight status={cardDisplays[p.userId].covered && !canAdminTeam(t.id) ? "covered" : cardDisplays[p.userId].status} /> : null) : canSeeLights && !abgesagt ? <PlayerLight light={lightFor(p, confirmed)} paymentsOn={payments.enabled && !ohnePreis && p.paid} showLabel /> : null}
                    {cover.canCover.includes(p.userId) && <CoverButton matchId={match.id} targetUserId={p.userId} targetName={p.name} amounts={coverAmounts} mandateText={coverMandate} />}
                    {active && p.userId !== user?.id && canAdminTeam(t.id) && (
                      <ParticipantActions matchId={match.id} userId={p.userId} canRemove assignTo={[]} canUnassign={altPrivat && !p.ready && !p.paid} />
                    )}
                  </span>
                </li>
              ))}
              {Array.from({ length: Math.max(capacity - t.count, 0) }, (_, i) => (
                <li key={`free-${i}`} className="flex items-center justify-between gap-2 text-muted" data-testid="free-slot">
                  <span>Wartet auf Spieler {t.count + i + 1}</span>
                  <span className="text-sm">frei</span>
                </li>
              ))}
            </ul>
            {(!isPrivate || neuPrivat) && !(gegnerOffen && t.id === match.awayId) && <LobbyRoster teamSlug={t.slug} members={roster[t.id].filter((m) => !participants.some((p) => p.userId === m.userId))} sicht={sicht} />}
          </section>
        ))}
      </div>

      {pendingStrangers.length > 0 && !abgesagt && (
        <section className="card space-y-2">
          <h2 className="font-semibold">{isPrivate ? "Spieler warten auf ihr Team" : "Ersatzspieler warten auf Zuweisung"}</h2>
          {v.canManage && finalTeams.some((ft) => ft.confirmed) && <p className="text-sm text-muted" data-testid="zuweisung-setzt-zurueck">Weist du jemanden zu, müssen beide Captains neu bestätigen.</p>}
          <ul className="space-y-2 text-sm">
            {pendingStrangers.map((p, i) => (
              <li key={personRef(sicht, p.userId, p.name, i, p.gastSichtbar, p.profilOffen).key} className="flex items-center justify-between gap-2">
                <span><ParticipantName name={p.name} sicht={sicht} index={i} gastSichtbar={p.gastSichtbar} felderSichtbar={p.felderSichtbar} />{p.userId === user?.id && <span className="ml-2 text-sm text-muted">(du)</span>}</span>
                {active && v.canManage && p.userId !== user?.id && (
                  <ParticipantActions matchId={match.id} userId={p.userId} canRemove assignTo={assignTargets} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {active && !open && stand.aktion !== "final" && (
        <FinalConfirm
          matchId={match.id}
          paymentsOn={payments.enabled && !cardOnRoh}
          minPlayers={mindest}
          payable={istZahlungspflichtig(cardOn, payments.priceCents)}
          priceOpen={preisZustand(cardOn, payments.priceCents) === "offen"}
          amountText={estimateCents !== null ? formatEuro(estimateCents) : null}
          myTeamId={myFinalTeamId}
          primary={false}
          sperre={sperrText} einladenHref={einladenHref}
          teams={finalTeams}
        />
      )}

      {active && v.canManage && (abgebucht ? <AbsageNachAbbuchung matchId={match.id} istAdmin1={isOwner(user)} /> : <CancelForm matchId={match.id} />)}

      {/* Handy: führt zum Hauptknopf, solange er nicht zu sehen ist. Am ENDE der Seite im DOM, damit Tab die Leiste erreicht (direkt vor dem Knopf verschwände sie beim Heranrücken) */}
      {leiste && <LobbyAktionsleiste leiste={leiste} />}
    </div>
  );
}
