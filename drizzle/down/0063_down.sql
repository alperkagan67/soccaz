-- Rueckfall zu 0063_hallen_kalender: erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt).
-- Sind schon Oeffnungszeiten oder Sperrzeiten eingetragen, bricht der Rueckfall AB (nichts wird geaendert): diese Angaben gehen sonst verloren und gesperrte Zeiten waeren wieder buchbar. Vorher bewusst klaeren. Ohne Zeilen wird alles zurueckgebaut. Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den Eintrag "0063_hallen_kalender" aus drizzle.__drizzle_migrations entfernen.
DO $$
DECLARE
  n_h bigint := 0;
  n_c bigint := 0;
BEGIN
  IF to_regclass('public.venue_opening_hours') IS NOT NULL THEN
    EXECUTE 'select count(*) from public.venue_opening_hours' INTO n_h;
  END IF;
  IF to_regclass('public.venue_closures') IS NOT NULL THEN
    EXECUTE 'select count(*) from public.venue_closures' INTO n_c;
  END IF;
  IF n_h > 0 OR n_c > 0 THEN
    RAISE EXCEPTION 'Rueckfall 0063 abgebrochen: % Zeilen Oeffnungszeiten und % Sperrzeiten vorhanden', n_h, n_c;
  END IF;
END
$$;--> statement-breakpoint
DROP TABLE IF EXISTS "venue_closures";--> statement-breakpoint
DROP TABLE IF EXISTS "venue_opening_hours";
