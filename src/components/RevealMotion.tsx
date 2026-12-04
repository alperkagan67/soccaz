"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { decideMotion, revealStarten } from "@/lib/reveal-motion";
import type { Tier } from "@/lib/rating";

// Karten-Aufdecken und Aufstieg (Vertrag 013 v3, AC-20 bis AC-23). Kleinste mögliche Client-Insel: sie bekommt die schon sichtbaren Angaben (Stufe, Richtung) und die Kinder (Server-Markup)
// und setzt nur Klassen/Attribute für das CSS. Ohne JavaScript steht alles im Endzustand da; die Information steht immer auch als Text in den Kindern.
// Animiert wird in globals.css (nur transform und opacity, will-change nur während der Animation).
export function RevealMotion({ afterTier, direction, children }: { afterTier: Tier; direction: "up" | "same" | "down"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const entschieden = useRef<{ key: string; celebrate: boolean } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Einmal je Karte entscheiden: decideMotion speichert die Stufe. Der zweite Lauf (React Strict Mode im Dev) muss dieselbe Antwort bekommen.
    const key = `${afterTier}:${direction}`;
    if (entschieden.current?.key !== key) {
      let storage: Storage | null = null;
      try {
        storage = window.localStorage;
      } catch {
        storage = null; // Speicher gesperrt (privater Modus, blockierte Website-Daten): nie feiern, kein Fehler
      }
      entschieden.current = { key, celebrate: decideMotion(storage, afterTier, direction).celebrate };
    }
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return revealStarten(el, entschieden.current.celebrate, reduced);
  }, [afterTier, direction]);
  return (
    <div ref={ref} data-testid="reveal-motion" className="reveal-motion">
      {children}
    </div>
  );
}
