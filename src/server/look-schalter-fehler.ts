import { DomainError } from "./teams";

/** Der Look-Schalter steht schon im gewünschten Zustand. Die Aktion erneuert trotzdem den Cache (Betrieb: ein Klick auf den aktuellen Zustand holt den Wert aus der Datenbank nach). */
export class SchonImStandError extends DomainError {}
