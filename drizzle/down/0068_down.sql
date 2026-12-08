-- Rueckfall zu 0068_profil_privat_rangliste: setzt den Standard von users.profile_public zurueck auf true und loescht users.rankings_visible. Erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt).
-- Bestehende Werte von profile_public bleiben unveraendert. Die Wahl "In Ranglisten anzeigen" geht verloren (bei Minderjaehrigen war sie aus: danach waeren sie wieder in den Listen, vorher klaeren). Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den Eintrag "0068_profil_privat_rangliste" aus drizzle.__drizzle_migrations entfernen.
ALTER TABLE "users" ALTER COLUMN "profile_public" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "rankings_visible";
