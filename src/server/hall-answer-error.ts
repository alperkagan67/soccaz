import { DomainError } from "./teams";

/**
 * Die Anfrage ist für diesen Betreiber erledigt (beantwortet, nicht mehr offen, Zugang weg). Ein Neuladen würde die Karte samt Meldung entfernen,
 * darum lädt die Aktion in diesem Fall nicht neu (Backlog 577).
 */
export class HallClosedError extends DomainError {}
