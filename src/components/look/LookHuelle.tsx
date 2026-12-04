import type { ReactNode } from "react";
import { lookAn } from "@/server/look-schalter";
import { LookFuss } from "./LookFuss";
import { LookSeite } from "./LookSeite";

/**
 * Hülle für ganze Bereiche (Segment-Layouts, Paket 5a): die Seiten darunter bleiben Zeichen für Zeichen wie bisher, nehmen aber bei eingeschaltetem Schalter (look_start_enabled) die dunkle
 * Rasengrün-Haut an (Variablen am body, Fundament) und bekommen die kompakte Look-Fußzeile (die bisherige Fußzeile wird dann ausgeblendet). Schalter AUS (Standard): die Kinder kommen
 * unverändert zurück, ohne Hülle, Marker und Stil.
 * Die Fußzeile hat absichtlich KEINE eigene Ladegrenze (Backlog 633): Wechselt jemand die Seite, bevor so ein Abschnitt bedienbar ist, versteckt React ihn und er blieb versteckt.
 */
export async function LookHuelle({ children }: { children: ReactNode }) {
  if (!(await lookAn())) return <>{children}</>;
  return (
    <LookSeite>
      {children}
      <LookFuss kompakt />
    </LookSeite>
  );
}
