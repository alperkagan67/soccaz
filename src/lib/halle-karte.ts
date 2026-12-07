/**
 * Schlüssel einer Anfragekarte auf /halle (Backlog 687). Er enthält die RUNDE: bei einem neuen Termin entsteht eine neue Runde für dieselbe Halle und dasselbe Spiel,
 * und die Karte muss neu aufgebaut werden. Ohne Runde im Schlüssel behielte React die alte Karte samt Zustand (Fehlermeldung im Antwortknopf, „erledigt“, Formular),
 * und nach einer veralteten Antwort stünde dieselbe Meldung doppelt da (Statuszeile und Karte).
 */
export const karteKey = (matchId: string, venueId: string, round: number): string => `${matchId}-${venueId}-r${round}`;
