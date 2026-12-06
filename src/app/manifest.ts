import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { seitenMeta } from "@/lib/seiten-meta";
import { sucheEinstieg } from "@/lib/suche-einstieg";
import { sucheAssistentAn } from "@/server/suche-assistent";
import { turnierOnlyOn } from "@/lib/turnier-only";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection(); // Laufzeit, nicht Build: sonst gilt TURNIER_ONLY (beim Docker-Build nicht gesetzt) weder für Beschreibung noch für Startmenü-Einträge
  const einstieg = sucheEinstieg(await sucheAssistentAn(), true); // Gast landet über requireUser in der Anmeldung und kommt zurück
  return {
    name: "Socaz – Hallenfußball",
    short_name: "Socaz",
    description: seitenMeta("de").description,
    lang: "de",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f1914",
    theme_color: "#0f1914",
    categories: ["sports", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // TURNIER_ONLY: keine Startmenü-Einträge, die auf "Kommt bald" führen
    shortcuts: turnierOnlyOn()
      ? [
          { name: "Turniere", url: "/turniere" },
          { name: "Mein Bereich", url: "/app" },
        ]
      : [
          { name: einstieg.label, url: einstieg.href },
          { name: "Livescore", url: "/spiele" },
          { name: "Meine Spiele", url: "/app" },
        ],
  };
}
