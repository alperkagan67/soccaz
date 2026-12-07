// 013 M3 PR 5a: "Dein Stand" der Lobby. Eine reine Funktion entscheidet je Rolle und Zustand die Zeile und die EINE Hauptaktion (AC-30: höchstens eine btn-primary je Ansicht).
// Die Knöpfe selbst bleiben in ihren Bausteinen (Handler unverändert); die Seite reicht `aktion` an sie weiter, nur der Besitzer der Hauptaktion ist btn-primary, alle anderen btn-ghost.
// Keine Zahlungs-Rechtsfolge in der Zeile: Preis- und Zusagetexte stehen NUR in zahlungspflicht-texte.ts.
import type { LobbyFehlerFall } from "./lobby-fehler";
import { ZP } from "./zahlungspflicht-texte";

export type LobbyAktion = "anmelden" | "annehmen" | "beitreten" | "ersatz" | "karte" | "freigeben" | "abstimmen" | "vorschlagen" | "bereit" | "final" | "spielort" | "spielseite" | null;

export type LobbyStandInput = {
  /** Wartender (ohne Team) und die Abbuchung hat begonnen: das Feld steht fest, es rückt niemand mehr nach. */
  feldFest?: boolean;
  signedIn: boolean;
  status: string; // lobby | confirmed | cancelled | played | disputed
  active: boolean; // Spiel läuft noch (Lobby/bestätigt, nicht vorbei)
  planning: boolean; // Termin- oder Hallenwahl läuft: nur Captains handeln
  /** Phase der Planung: termin = Uhrzeit wird gewählt, hallen = Hallen werden angefragt, veto = Captains bannen. */
  planningPhase?: "termin" | "hallen" | "veto" | null;
  /** Privatspiel (Vertrag 011 AC-16): keine Terminwahl der Teams und kein Veto; die Halle muss zusagen, der Veranstalter wählt nach einer Absage Halle oder Termin neu. */
  privat?: boolean;
  isCaptain?: boolean; // Captain eines der beiden Teams (darf in der Planung handeln)
  myTurn?: boolean; // im Veto: das eigene Team ist am Zug
  optionCount?: number; // Termin: Zahl der Vorschläge
  myVoted?: boolean; // Termin: das eigene Team hat schon für einen Vorschlag gestimmt
  challengePending: boolean;
  challengeRole: "target" | "challenger" | "viewer";
  participant: boolean;
  hasTeam: boolean;
  ready: boolean;
  canJoin: boolean;
  canJoinAsSubstitute: boolean;
  teamFull: boolean;
  cardOn: boolean; // Kartenmodell für dieses Spiel
  /** Kartenmodell und Preis unbekannt (preisZustand = offen, src/lib/zahlungspflicht.ts): die Letzte Bestätigung ist noch nicht möglich, Dein Stand nennt den Grund statt einer Hauptaktion (Backlog 233, R-T409). */
  priceOpen?: boolean;
  cardReady: boolean;
  /** Kartenzahlung pausiert (lobbyPause): Bereit machen und die Letzte Bestätigung gehen nicht. */
  pausiert?: boolean;
  /** Der Server würde „Bereit“ gerade ablehnen (server/lobby.ts, bereitStand): keine Hauptaktion, den Grund nennt der gesperrte Knopf (Backlog 363). */
  bereitGesperrt?: boolean;
  /** Uhrzeit steht, aber weder Halle noch Ortstext: dieselbe Regel wie der offene Hallenschritt der Schrittanzeige (Backlog 542). */
  halleFehlt?: boolean;
  /** Der Betrachter sieht das Spielort-Feld (Captain bzw. Veranstalter). */
  darfOrtSetzen?: boolean;
  /** Zahlungen AN und Preis über 0 (istZahlungspflichtig): nur dann darf die Zeile ohne Halle die Karte erwähnen. */
  karteVorab?: boolean;
  chargeFailure: LobbyFehlerFall | null; // eigene Abbuchung fehlgeschlagen: Fall (lobby-fehler.ts), sonst null
  minReady: number;
  /** Team, für das der Betrachter die Letzte Bestätigung geben darf (Captain), sonst null. */
  finalTeam: { confirmed: boolean; complete: boolean } | null;
  /** Der Captain des EIGENEN Teams hat die Letzte Bestätigung gegeben (auch für Spieler). */
  eigenesTeamBestaetigt?: boolean;
  /** Beide Captains haben bestätigt; die Lobby bleibt nur noch offen, bis der Rest erledigt ist (lobbyBleibtOffen). */
  beideBestaetigt?: boolean;
};

/**
 * Welche Option bekommt "Dafür stimmen" als Hauptaktion? Zuerst die Option, für die das ANDERE Team schon gestimmt hat (eine Zustimmung führt direkt zum Termin), sonst die früheste (die Liste ist nach Uhrzeit sortiert).
 * Hat das eigene Team schon gestimmt oder gibt es keine Option, gibt es keine Hauptoption. Bei mehreren offenen Optionen führt dazu "Dein Stand" mit dem Satz; die übrigen Knöpfe bleiben ruhig.
 */
export function mainTermOption(options: readonly { id: string; votedTeamIds: readonly string[] }[], myTeamId: string | null, otherTeamId: string | null): string | null {
  if (!myTeamId || options.some((o) => o.votedTeamIds.includes(myTeamId))) return null;
  return (otherTeamId ? options.find((o) => o.votedTeamIds.includes(otherTeamId)) : undefined)?.id ?? options[0]?.id ?? null;
}

export type LobbyStand = { zeile: string; aktion: LobbyAktion };

export function lobbyStand(s: LobbyStandInput): LobbyStand {
  if (s.status === "cancelled") return { zeile: "Das Spiel findet nicht statt.", aktion: null };
  if (!s.active) {
    // Backlog 430: ein Ergebnis gibt es nur bei played/disputed; ein Spiel mit vergangenem Termin und Status lobby/confirmed hat (noch) keins
    if (s.status === "lobby" || s.status === "confirmed") return { zeile: "Der Termin ist vorbei. Ein Ergebnis liegt noch nicht vor.", aktion: "spielseite" };
    return { zeile: "Dieses Spiel ist vorbei. Das Ergebnis steht auf der Spielseite.", aktion: "spielseite" };
  }
  if (!s.signedIn) return { zeile: "Du bist nicht angemeldet. Melde dich an, um beizutreten oder dein Team herauszufordern.", aktion: "anmelden" };
  if (s.challengePending) {
    return s.challengeRole === "target"
      ? { zeile: "Dein Team ist herausgefordert. Nächster Schritt: die Herausforderung annehmen.", aktion: "annehmen" }
      : { zeile: "Die Herausforderung wartet auf die Annahme durch das andere Team.", aktion: null };
  }
  if (s.planning && s.privat) {
    if (s.planningPhase === "hallen") return { zeile: "Die Halle muss noch zusagen.", aktion: null };
    return { zeile: s.isCaptain ? "Die Halle hat nicht zugesagt: Wähle im Feld unten Halle oder Termin neu." : "Die Halle hat nicht zugesagt. Der Veranstalter wählt Halle oder Termin neu.", aktion: null };
  }
  if (s.planning) {
    // Impeccable Lauf 2, P1-4: der Captain sieht den Schritt, nicht nur "wartet". Termin: Vorschlag machen ist die Hauptaktion (Zustimmen bleibt ruhig). Veto: Bannen ist je Halle ein ruhiger Knopf, keine orange Hauptaktion.
    // Termin (Lauf 3, P2-1): Zustimmen zu einem Vorschlag ist die Standardaktion; die Stimme ist unverbindlich (kein Geld, keine Zusage, kein Bereit) und bis zur Einigung änderbar; erst wenn beide Teams dieselbe Uhrzeit wählen, steht der Termin und die Hallenanfrage beginnt.
    if (s.isCaptain && s.planningPhase === "termin") {
      if ((s.optionCount ?? 0) === 0) return { zeile: "Nächster Schritt: einen Terminvorschlag machen.", aktion: "vorschlagen" };
      if (s.myVoted) return { zeile: "Du hast gewählt. Wir warten auf das andere Team, bis dahin kannst du deine Wahl ändern.", aktion: null };
      return { zeile: "Nächster Schritt: einem Terminvorschlag zustimmen oder selbst einen machen. Wählt das andere Team dieselbe Uhrzeit, steht der Termin.", aktion: "abstimmen" };
    }
    if (s.isCaptain && s.planningPhase === "veto") return { zeile: s.myTurn ? "Nächster Schritt: eine Halle streichen." : "Das andere Team ist beim Streichen dran.", aktion: null };
    if (s.isCaptain && s.planningPhase === "hallen") return { zeile: "Die Hallen werden angefragt. Danach streicht ihr abwechselnd Hallen.", aktion: null };
    return { zeile: s.participant ? "Die Captains wählen Uhrzeit und Halle. Bereit machen kannst du danach." : "Die Captains wählen Uhrzeit und Halle.", aktion: null };
  }
  // Captain mit komplett bereitem Team bestätigt, auch ohne selbst in der Lobby zu stehen (complete verlangt, dass alle Eingeteilten bereit sind)
  // Ohne Spielort lehnt der Server die Bestätigung ab (569): dann ist der Ort der nächste Schritt (unten)
  if (s.finalTeam && !s.finalTeam.confirmed && s.finalTeam.complete && !(s.halleFehlt && s.darfOrtSetzen)) {
    if (s.pausiert) return { zeile: "Dein Team ist komplett bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.", aktion: null };
    if (s.priceOpen) return { zeile: `Dein Team ist komplett bereit. ${ZP.finalPriceOpen}`, aktion: null }; // keine Hauptaktion, solange der Server die Bestätigung abweist
    return { zeile: "Dein Team ist komplett bereit. Nächster Schritt: die Letzte Bestätigung.", aktion: "final" };
  }
  // Fehlt die Halle, ist der Ort der nächste Schritt dessen, der ihn festlegen darf, auch ohne eigenen Platz oder Team; nur die eigene fehlgeschlagene Abbuchung geht vor
  if (s.halleFehlt && s.darfOrtSetzen && !(s.participant && s.hasTeam && s.chargeFailure)) return { zeile: "Nächster Schritt: Spielort festlegen.", aktion: "spielort" };
  if (!s.participant) {
    if (s.canJoin) return { zeile: "Du bist noch nicht dabei. Nächster Schritt: dem Spiel beitreten.", aktion: "beitreten" };
    if (s.teamFull) return { zeile: "Für dein Team ist kein Platz mehr frei.", aktion: null };
    if (s.canJoinAsSubstitute) return { zeile: "Du bist noch nicht dabei. Nächster Schritt: als Einspringer beitreten.", aktion: "ersatz" };
    return { zeile: "Du schaust zu.", aktion: null };
  }
  // Wartender nach der Abbuchung: das Feld steht fest, es wird nicht mehr zugewiesen (Erstnutzer B1, 07.12.: beide Sätze zugleich waren ein Widerspruch)
  if (!s.hasTeam) return { zeile: s.feldFest ? "Das Feld steht fest. Du hattest keinen Platz, es wird nichts abgebucht." : "Du bist in der Lobby und wartest auf die Zuweisung durch einen Captain.", aktion: null };
  if (s.chargeFailure === "abgelaufen") return { zeile: "Deine Abbuchung ist fehlgeschlagen und das Zeitfenster ist abgelaufen.", aktion: null };
  if (s.chargeFailure === "freigabe") return { zeile: "Deine Abbuchung ist fehlgeschlagen. Nächster Schritt: die Zahlung freigeben.", aktion: "freigeben" };
  if (s.chargeFailure === "karte") return { zeile: "Deine Abbuchung ist fehlgeschlagen. Nächster Schritt: die Karte ändern.", aktion: "karte" };
  // Fehlt die Halle, folgt „Dein Stand“ der Schrittanzeige: alle ohne Ortsrecht erfahren, wer ihn festlegt
  if (s.halleFehlt) {
    const zeile = s.karteVorab && !s.cardReady ? "Die Captains legen den Spielort fest. Du kannst schon deine Karte hinterlegen." : "Die Captains legen den Spielort fest.";
    return { zeile, aktion: s.ready || s.pausiert || s.bereitGesperrt ? null : s.cardOn && !s.cardReady ? "karte" : "bereit" }; // nie ein gesperrter Knopf als Hauptaktion
  }
  if (!s.ready) {
    if (s.pausiert) return { zeile: "Du bist dabei, aber noch nicht bereit. Nächster Schritt: warten, bis die Bezahlung wieder läuft.", aktion: null };
    if (s.bereitGesperrt) return { zeile: "Du bist dabei, aber noch nicht bereit. Bereit machen geht gerade nicht.", aktion: null };
    return s.cardOn && !s.cardReady
      ? { zeile: "Du bist dabei, aber noch nicht bereit. Nächster Schritt: Karte hinterlegen.", aktion: "karte" }
      : { zeile: "Du bist dabei, aber noch nicht bereit. Nächster Schritt: bereit machen.", aktion: "bereit" };
  }
  if (s.beideBestaetigt) return { zeile: "Beide Captains haben bestätigt. Wir warten auf den Abschluss.", aktion: null };
  if (s.finalTeam && !s.finalTeam.confirmed) {
    return { zeile: `Du bist bereit. Du bestätigst das Spiel, sobald dein Team komplett bereit ist (mindestens ${s.minReady} Spieler).`, aktion: null }; // dieser Zweig sieht nur der Captain
  }
  if (s.finalTeam?.confirmed) return { zeile: "Deine Bestätigung liegt vor. Wir warten auf den Captain des anderen Teams.", aktion: null };
  if (s.eigenesTeamBestaetigt) return { zeile: "Dein Captain hat bestätigt. Wir warten auf den Captain des anderen Teams.", aktion: null };
  return { zeile: `Du bist bereit. Dein Captain bestätigt das Spiel, sobald dein Team komplett bereit ist (mindestens ${s.minReady} Spieler).`, aktion: null };
}
