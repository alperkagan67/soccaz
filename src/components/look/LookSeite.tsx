"use client";

import "./look.css";
import { useEffect, useRef, type ReactNode } from "react";
import { anzeige } from "@/app/app/turniere/neu/anzeige-font";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_SCHLUESSEL } from "@/lib/look-hinweis";

/**
 * Hülle im Standard-Gerüst: Kopf, Navigation und Fußzeile der App bleiben, nehmen aber über den Marker `data-look` die dunklen Rasengrün-Werte an (Variablen am body, siehe look.css).
 * Next hält die vorherige Seite beim Wegnavigieren versteckt im Dokument (Activity). Darum trägt der Abschnitt ein Ende-Zeichen (`data-look-ende`), und das CSS wirkt nur,
 * solange ein Abschnitt OHNE dieses Zeichen im Dokument steht. Der Rückfall `data-look-an` am body deckt Browser ohne :has() ab.
 */
export function LookSeite({ children }: { children: ReactNode }) {
  const abschnitt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const a = abschnitt.current;
    a?.removeAttribute("data-look-ende");
    document.body.setAttribute("data-look-an", "");
    document.documentElement.removeAttribute(LOOK_HINWEIS_ATTRIBUT); // der Marker übernimmt; der Hinweis am <html> darf nicht auf Nicht-Look-Seiten stehen bleiben
    try {
      sessionStorage.setItem(LOOK_HINWEIS_SCHLUESSEL, "1"); // Hinweis für den nächsten ersten Frame (src/lib/look-hinweis.ts)
    } catch {
      /* ohne Speicher kein Hinweis */
    }
    return () => {
      a?.setAttribute("data-look-ende", "");
      document.body.removeAttribute("data-look-an");
    };
  }, []);
  return (
    <div ref={abschnitt} className={`look ${anzeige.variable}`} data-look>
      {children}
    </div>
  );
}
