// Schalter der neuen Seite „Spiel suchen“ als Assistent (docs/ux/umbau-suche-assistent.md): Einstellung `suche_assistent_enabled`, Standard AUS.
// Ohne den Schalter bleibt `/app/suche/neu` Zeichen für Zeichen das bisherige Formular. Schreibt nichts.
// Fehlersicher: Footer, Manifest, Startseite und weitere Seiten lesen den Schalter bei jedem Abruf. Schlägt die Abfrage fehl, gilt AUS (das bisherige Verhalten),
// damit eine kaputte Einstellungsabfrage nicht jede Seite kippt.
import { getSetting } from "./settings";

export const sucheAssistentAn = async (): Promise<boolean> => {
  try {
    return (await getSetting<boolean>("suche_assistent_enabled", false)) === true;
  } catch {
    return false;
  }
};
