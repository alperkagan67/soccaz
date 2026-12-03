import { begrenzer } from "@/lib/abfrage-limit";

// Backlog 420: Begrenzung für das Prüfen und Annehmen von Einladungslinks, NUR je Konto (keine IP, kein Fingerabdruck). Die Token haben 128 Bit, Raten ist aussichtslos: es geht um Last und Missbrauch.
// Ein gemeinsamer Zähler für alle drei Aktionen. Er liegt im Speicher dieses Prozesses (Neustart setzt ihn zurück, mehrere Instanzen zählen getrennt; docs/BETRIEB.md).
// Die Meldung ist unabhängig davon, ob der Link gültig ist (kein Orakel): geprüft wird VOR dem Nachschlagen des Tokens.
export const EINLADUNG_VERSUCHE_MAX = 20;
export const EINLADUNG_FENSTER_MS = 10 * 60_000;

export const zuVieleEinladungsVersuche = begrenzer(EINLADUNG_VERSUCHE_MAX, EINLADUNG_FENSTER_MS);
