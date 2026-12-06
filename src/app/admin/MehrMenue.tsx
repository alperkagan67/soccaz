"use client";

import { useEffect, useRef, type ReactNode } from "react";

// L9 Teil 2: Aktionen einer Person hinter „Mehr“. Am Handy zugeklappt (eine ruhige Zeile), ab 1024 px immer offen (die Aktionen stehen in einer Reihe).
// Reine Darstellung: der Inhalt (Rolle, Profi-Badge, Sperren, Veranstalter-Recht) kommt unverändert von der Seite; das Menü entscheidet nichts über Rechte.
export function MehrMenue({ children, label = "Mehr" }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const setze = () => {
      if (ref.current) ref.current.open = mq.matches;
    };
    setze();
    mq.addEventListener("change", setze);
    return () => mq.removeEventListener("change", setze);
  }, []);
  return (
    <details ref={ref} className="lk-admin-mehr">
      <summary className="lk-admin-mehr-knopf">{label}</summary>
      <div className="lk-admin-aktionen">{children}</div>
    </details>
  );
}
