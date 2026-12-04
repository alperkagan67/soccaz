-- Rueckfall zu 0067_match_request_id_unique: loescht nur den Index matches_request_id_unique (keine Daten). Erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt). Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den Eintrag "0067_match_request_id_unique" aus drizzle.__drizzle_migrations entfernen.
DROP INDEX IF EXISTS "matches_request_id_unique";
