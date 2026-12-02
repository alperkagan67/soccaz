"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Hört auf Änderungen (SSE) und lädt die Seite neu. Zusätzlich alle 30 Sekunden als Absicherung. */
/** `verbundenText`: Anzeige bei stehender Verbindung (Standard "● Live"); bei einem noch nicht laufenden oder abgesagten Spiel "● Verbunden", damit sie nicht neben "Geplant" widerspricht. */
export function LiveIndicator({ eventsUrl, verbundenText = "● Live" }: { eventsUrl: string; verbundenText?: string }) {
  const router = useRouter();
  const [online, setOnline] = useState(false);

  useEffect(() => {
    const source = new EventSource(eventsUrl);
    source.onopen = () => setOnline(true);
    source.onerror = () => setOnline(false);
    source.addEventListener("update", () => router.refresh());
    const poll = setInterval(() => router.refresh(), 30_000);
    return () => {
      source.close();
      clearInterval(poll);
    };
  }, [eventsUrl, router]);

  return (
    <span className={`text-sm ${online ? "text-accent-fg" : "text-muted"}`} title={online ? "Live verbunden" : "Verbinde…"}>
      {online ? verbundenText : "○ Verbinde…"}
    </span>
  );
}
