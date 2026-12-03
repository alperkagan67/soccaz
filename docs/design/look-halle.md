# Halle im neuen Look (Paket L6)

Schalter `look_start_enabled` (Standard AUS): bei AUS bleibt jede Seite unter `/halle` Zeichen für Zeichen die bisherige.

- **Hülle:** `src/app/halle/layout.tsx` setzt `LookHuelle` INNEN um `HallenBereichGate`; die Sperre („Kommt bald“, Zugang) bleibt unverändert. Wirkt auf alle `/halle/*`-Seiten nur bei Schalter AN.
- **Kalender (L6a):** Kopf mit Rückweg „Meine Halle“, je Halle Titel und zwei Karten (Öffnungszeiten, Sperrzeiten). `OeffnungszeitenForm`, `SperrzeitForm`, `RemoveClosure` und alle Texte sind unverändert; in `page.tsx` je einmal als Konstante gebildet, in beiden Darstellungen benutzt (Wächter `look-halle-kalender.test.ts`).
- **Folgt (L6b):** Übersicht, Anfragen, Mitarbeiter.
- **Belege:** e2e-Block „Halle Kalender im Look“ (390 und 1440 px, Kleintexte >= 14 px, Tippflächen 44 px, Kontrast, axe Meldemodus).
