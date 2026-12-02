"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Bereich, der seitlich gewischt werden kann: nur wenn er wirklich überläuft (am Handy), ist er eine benannte, per Tastatur erreichbare Region (`tabIndex=0`);
 * sonst ist er neutral und hat keinen Tab-Stopp.
 */
export function Wischbereich({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollbar, setScrollbar] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const messen = () => setScrollbar(el.scrollWidth > el.clientWidth + 1);
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} {...(scrollbar ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}>
      {children}
    </div>
  );
}
