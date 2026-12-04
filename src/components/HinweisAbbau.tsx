"use client";

import { useEffect } from "react";
import { LOOK_HINWEIS_ATTRIBUT, LOOK_HINWEIS_SCHLUESSEL, hinweisAbbauen } from "@/lib/look-hinweis";

/** Räumt den Look-Hinweis nach dem ersten Paint ab (Regeln und Begründung: src/lib/look-hinweis.ts). Rendert nichts. */
export function HinweisAbbau() {
  useEffect(() => {
    const html = document.documentElement;
    return hinweisAbbauen({
      hatAttribut: () => html.hasAttribute(LOOK_HINWEIS_ATTRIBUT),
      entferneAttribut: () => html.removeAttribute(LOOK_HINWEIS_ATTRIBUT),
      // auch der Fokus-Abschnitt der Assistenten ist dunkel (Backlog 518); `section`, weil der body dasselbe Attribut trägt
      lookMarkerDa: () => document.querySelector("[data-look]:not([data-look-ende]), section[data-fokus-layout]:not([data-fokus-ende])") !== null,
      loescheHinweis: () => {
        try {
          sessionStorage.removeItem(LOOK_HINWEIS_SCHLUESSEL);
        } catch {
          /* ohne Speicher nichts zu löschen */
        }
      },
      beobachteDokument: (cb) => {
        const beobachter = new MutationObserver(cb);
        beobachter.observe(document.body, { childList: true, subtree: true });
        return () => beobachter.disconnect();
      },
      seiteFertig: () => document.readyState === "complete",
      beiFertig: (cb) => {
        window.addEventListener("load", cb, { once: true });
        return () => window.removeEventListener("load", cb);
      },
      warte: (cb, ms) => {
        const t = window.setTimeout(cb, ms);
        return () => window.clearTimeout(t);
      },
    });
  }, []);
  return null;
}
