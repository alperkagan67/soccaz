"use client";

import "./look.css";
import { useEffect, useRef, type ReactNode } from "react";
import { anzeige } from "@/app/app/turniere/neu/anzeige-font";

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
