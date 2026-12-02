import localFont from "next/font/local";

// Zweite Schrift nur für die Musterseite: Zahlen und Überschriften (Barlow Condensed 700 und 800, Latin, SIL Open Font License 1.1, Lizenztext in ./fonts/OFL.txt).
// Aus dem Repository selbst gehostet (next/font/local): kein Abruf bei Build oder Laufzeit, keine Anfrage an Google.
export const anzeige = localFont({
  src: [
    { path: "./fonts/BarlowCondensed-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/BarlowCondensed-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-anzeige",
  display: "swap",
  adjustFontFallback: "Arial", // Ersatzschrift mit angepassten Maßen: kein Umbruchsprung beim Laden
});
