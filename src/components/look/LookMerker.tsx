"use client";

import { useEffect } from "react";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_SCHLUESSEL } from "@/lib/look-hinweis";

/**
 * Für Look-Seiten OHNE die Hülle `LookSeite` (Willkommen im Fokus-Layout, Backlog 518): merkt wie sie, dass die Darstellung der neue Look war, damit der nächste erste Frame dunkel ist.
 * Nur dort einsetzen, wo der Schalter look_start_enabled an ist; Abläufe mit eigenem Schalter (Assistenten) dürfen das Bit nicht setzen. Rendert nichts.
 */
export function LookMerker() {
  useEffect(() => {
    document.documentElement.removeAttribute(LOOK_HINWEIS_ATTRIBUT);
    try {
      sessionStorage.setItem(LOOK_HINWEIS_SCHLUESSEL, "1"); // nur dieser Tab, ein Bit (src/lib/look-hinweis.ts)
    } catch {
      /* ohne Speicher kein Hinweis */
    }
  }, []);
  return null;
}
