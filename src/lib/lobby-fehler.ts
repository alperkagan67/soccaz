// 013 M3 PR 5b: der Fehlerzustand "Abbuchung fehlgeschlagen" hat je Fall EINEN nächsten Schritt (AC-30, Impeccable-Befund 3).
// abgelaufen: nichts zu tun (das Spiel wird abgesagt, alle bekommen ihr Geld zurück; niemand rückt nach); als Ausweg nur der ruhige Ghost-Link „Andere Spiele suchen“ (keine Hauptaktion, Entscheid t2q 2026-11-24, Pilot-P2). freigabe: die Bank braucht die Freigabe (Hauptaktion "Zahlung freigeben", "andere Karte" nur eingeklappt). karte: Karte ändern.
// Reine Funktion: dieselbe Entscheidung treibt MyActions (Knöpfe) und "Dein Stand" (Zeile und Hauptaktion).
export type LobbyFehlerFall = "abgelaufen" | "freigabe" | "karte";

export function lobbyFehlerFall(f: { expired: boolean; authorize?: boolean }): LobbyFehlerFall {
  if (f.expired) return "abgelaufen";
  return f.authorize ? "freigabe" : "karte";
}

// Nach der Bestätigung beider Captains ist die Spielübersicht die Hauptseite. Dort gibt es keinen Zahlweg: Solange vor dem Anstoß eine gescheiterte
// Abbuchung sichtbar ist (die eigene, oder für Captain/Veranstalter die der Mitspieler; was sichtbar ist, entscheidet card-visibility.ts), bleibt die Lobby.
// Wartende (Platz ohne Team) bleiben in der Lobby: nur dort steht, was für sie gilt (nach der Abbuchung „Das Feld steht fest“, es rückt niemand nach).
// Ebenso: eine offene Freigabe für einen übernommenen Anteil (AC-7) und solange jemand einen Anteil übernehmen kann (AC-13, bis der Countdown abläuft).
// wartendeZuweisen (B1, Erstnutzer 07.12.): Captain/Admin, es gibt Wartende und die Abbuchung hat nicht begonnen: nur in der Lobby kann zugewiesen werden.
export function lobbyBleibtOffen(s: { vorAnstoss: boolean; eigenerFehler: boolean; sichtbareFehler: number; freigabeOffen: boolean; kannUebernehmen: boolean; wartend: boolean; ortAendern?: boolean; wartendeZuweisen?: boolean }): boolean {
  // ortAendern (Backlog 569): „Spielort ändern“ in der Übersicht öffnet die Lobby mit ?ort=1 (nur Captains/Admins, solange nicht abgebucht wird)
  return s.vorAnstoss && (s.eigenerFehler || s.sichtbareFehler > 0 || s.freigabeOffen || s.kannUebernehmen || s.wartend || s.ortAendern === true || s.wartendeZuweisen === true);
}
