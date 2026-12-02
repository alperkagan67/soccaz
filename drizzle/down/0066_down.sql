-- Rueckfall zu 0066_audit_index: loescht nur den Index audit_actor_action_at_idx (keine Daten). Erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt). Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den Eintrag "0066_audit_index" aus drizzle.__drizzle_migrations entfernen.
DROP INDEX IF EXISTS "audit_actor_action_at_idx";
