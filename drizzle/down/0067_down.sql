-- Rueckfall zu 0067_match_request_id_unique: loescht nur den Index matches_request_id_unique (keine Daten). Erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt). Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den zuletzt geschriebenen Eintrag (Migration 0067) aus drizzle.__drizzle_migrations entfernen.
-- Vorher pruefen, ob Doppelte entstanden sind (nur noetig vor einem erneuten Einspielen):
-- select request_id from matches where request_id is not null group by request_id having count(*) > 1;
DROP INDEX IF EXISTS "matches_request_id_unique";
