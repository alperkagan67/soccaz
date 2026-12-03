-- Rueckfall zu 0064_venue_access_mehrere: erst den Code zurueckrollen, dann im Wartungsfenster ausfuehren (NICHT vom Migrator ausgefuehrt).
-- Hat eine Halle mehr als einen offenen Zugang (eingeladen oder aktiv), bricht der Rueckfall AB (nichts wird geaendert): der alte Index erlaubt nur einen, ein Zugang ginge sonst verloren. Vorher bewusst klaeren (Zugaenge entziehen). Zweimal hintereinander ausfuehrbar.
-- Danach von Hand: den Eintrag "0064_venue_access_mehrere" aus drizzle.__drizzle_migrations entfernen.
DO $$
DECLARE
  n bigint := 0;
BEGIN
  IF to_regclass('public.venue_access') IS NOT NULL THEN
    EXECUTE 'select count(*) from (select venue_id from public.venue_access where status <> ''revoked'' group by venue_id having count(*) > 1) x' INTO n;
  END IF;
  IF n > 0 THEN
    RAISE EXCEPTION 'Rueckfall 0064 abgebrochen: % Hallen mit mehr als einem offenen Zugang', n;
  END IF;
END
$$;--> statement-breakpoint
DROP INDEX IF EXISTS "venue_access_one_invite_per_venue_email";--> statement-breakpoint
DROP INDEX IF EXISTS "venue_access_one_open_per_venue_user";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "venue_access_one_open_per_venue" ON "venue_access" USING btree ("venue_id") WHERE "venue_access"."status" <> 'revoked';
